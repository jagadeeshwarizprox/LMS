# 2. What the code needs, and the AWS architecture

## 2.1 Findings from the codebase

Read from the repository as pushed (commit `e8a0a99`, "Content sheet" on top of Version 5):

**Backend** (`backend/`, Spring Boot 3.3.4, Java 17, Maven)

- One container, listens on `PORT` (8080), health at `GET /api/health` (public, returns `{"status":"up"}`). `backend/Dockerfile` already builds a runnable image with a health check; it is used as is.
- Every setting is an environment variable, listed in `.env.example`. Secret ones: `JWT_SECRET` (must be 32+ bytes; the app refuses a default secret once `LMS_BASE_URL` is not localhost), `MONGODB_URI`, `BOOTSTRAP_PASSWORD`, `SMTP_PASSWORD`, `CF_STREAM_PRIVATE_KEY`.
- **Single instance by design** (DEPLOY.md, CLAUDE.md): files on local disk, login-guard counters in memory, nightly jobs at 00:05, 01:15, 02:30, 03:40 and a 60 s poller. Two copies would run the jobs twice. The ECS service therefore runs exactly one task (`desired_count` is validated to 0 or 1).
- **Files**: `FileService` → `StorageProvider` → `LocalDiskStorage` writes under `FILES_DIR` with random keys. Uploaded session recordings (up to 500 MB) are streamed back by `VideoController` as a `FileSystemResource` so the player can seek (HTTP range). An S3 provider is "one class away" but would lose range streaming through the grant model, so this phase keeps a real disk: **EFS mounted at `/data/files`, no code change**.
- **Uploads**: Spring multipart limit 530 MB, spooled to disk past 1 MB. The task gets 30 GB ephemeral storage; the load balancer idle timeout is raised to 600 s (the nginx template uses the same number).
- **Mongo**: Spring Data MongoDB, `auto-index-creation`, `@Indexed`/TTL indexes, `$group` aggregations, regex queries. No transactions, no text search, no change streams. Pool size comes from the URI (`maxPoolSize=100`).
- **AI**: `OllamaService` calls `OLLAMA_URL/api/generate` with a 20 s timeout; `AI_ENABLED=false` or an unreachable Ollama falls back to rules, nobody is blocked. llama3.1 (8B) answers inside 20 s only on a GPU.
- **Outbound calls** the API makes: Mongo, SMTP (`SMTP_HOST:587`), Ollama, and `LinkFetcher` (content sheet; https only, private addresses refused). Everything else (YouTube, Drive) is loaded by the browser.
- **Client IP** is read from `X-Forwarded-For` (first entry) for login limits and anomaly rules; `forward-headers-strategy: framework` handles `X-Forwarded-Proto`. Both are set by the load balancer and CloudFront.

**Frontend** (`frontend/`, React 18, Vite 5)

- `npm run build` produces static files in `dist/`; assets are content-hashed. `api/client.js` uses `VITE_API_BASE` or `/api`, adds the token and `X-Device-Id`. Today nginx serves the files and proxies `/api/` to the API (same origin, no CORS in play). The AWS layout keeps that: CloudFront serves `dist/` and forwards `/api/*` to the load balancer under the same hostname.

**Local dev and Docker Compose** are untouched; nothing here changes how the team runs the LMS on a laptop.

## 2.2 The architecture

```
 browser ──HTTPS──▶ CloudFront (lms.example.com)
                     │  /            ──▶ S3 bucket (React build, private, OAC)
                     │  /api/*       ──▶ api.lms.example.com
                     ▼
            Application Load Balancer (public subnets, ACM certificate)
                     │ :8080
                     ▼
            ECS Fargate service, 1 task, Spring Boot (private subnets)
              ├── /data/files  ──▶ EFS (encrypted, backed up)
              ├── MONGODB_URI  ──▶ MongoDB Atlas (AWS Mumbai) via NAT   [or DocumentDB in-VPC]
              ├── OLLAMA_URL   ──▶ EC2 g4dn.xlarge, Ollama, :11434 from the API only
              ├── SMTP, links  ──▶ internet via NAT gateway
              └── secrets      ◀── Secrets Manager (read at task start)
            CloudWatch Logs + alarms ──▶ SNS email;  AWS Budgets
```

### Services and why each one

| Need | Service | Why this one (and not the alternatives) |
|---|---|---|
| Frontend hosting | **S3 + CloudFront** | Static files need no server. CloudFront gives HTTPS on the domain, HTTP/2 and /3, caching of the hashed assets, and 1 TB a month of transfer in the free tier. A CloudFront Function rewrites paths without a file extension to `index.html` so React Router deep links work, without turning API 404s into 200s. Alternative: keep the nginx container on ECS; works, costs a second task and a target group for no gain. |
| API calls same-origin | **CloudFront behaviour `/api/*` → ALB** | Keeps `VITE_API_BASE=/api` and `CORS_ORIGINS` exactly as today. CloudFront accepts request bodies up to 64 GB, so 500 MB recording uploads pass; the origin read timeout is set to 60 s (120 after a quota request). The API also has its own hostname (`api.<domain>`) because CloudFront needs a certificate match on the origin, and for direct checks. Recording playback through CloudFront also counts toward the free transfer tier instead of paying load-balancer egress from the first byte. |
| Backend compute | **ECS Fargate, 1 task** | Runs the existing Docker image with no servers to patch. Rolling deploy with circuit breaker and automatic rollback; the health check is the app's own `/api/health`. ECS Exec gives a shell inside the task when needed. Alternatives: App Runner cannot mount EFS, so recordings would need code changes; EC2 with Docker Compose is a lift-and-shift that leaves patching, disk and restarts to you; EKS is far more than one container needs. |
| Load balancer | **Application Load Balancer** | TLS termination with an ACM certificate, health checks, `X-Forwarded-For`, 600 s idle timeout for long uploads. |
| Files and recordings | **EFS** (elastic throughput, encrypted, access point, AWS Backup daily) | A POSIX disk, so `LocalDiskStorage` and range streaming work unchanged and the bytes survive every redeploy. Infrequent-access tiering after 90 days keeps old recordings cheap. S3 remains the right move later if recordings grow large (the `StorageProvider` interface is ready for it). |
| Database | **MongoDB Atlas, AWS ap-south-1** (recommended) | The LMS runs on Mongo 7 today; Atlas is the same engine, managed, with continuous backup from M10, a free M0 for dev, and a Terraform provider. It lives in AWS Mumbai so latency is in-region; the API reaches it through the NAT gateway's fixed IP, which is the only address on the Atlas allow-list. Nothing in the app changes except the URI. |
| Database, all-AWS option | **Amazon DocumentDB 5.0** (module included, off by default) | Inside the VPC, no third party. It implements the MongoDB 5.0 API, not Mongo 7; the queries the LMS uses (find, `$group`, regex, TTL indexes) are supported, but it must be tested with the real app before relying on it, it needs `retryWrites=false` in the URI and Amazon's CA bundle in the JVM truststore (a Dockerfile line), and its smallest instance costs about what an Atlas M10 does. |
| AI model | **EC2 g4dn.xlarge with Ollama** (prod) | Keeps the "private model, learner work never leaves the account" promise: the model runs inside the VPC, port 11434 open only to the API's security group, no SSH (Session Manager), NVIDIA driver from Amazon's Deep Learning Base AMI, model pulled on first boot. In dev the instance is not created and `AI_ENABLED=false`, which the app handles. Amazon Bedrock would be cheaper per call but is a third-party-hosted model, which contradicts the product's positioning. |
| Secrets | **Secrets Manager**, one secret with JSON keys | The task definition references keys by name; ECS injects them as environment variables at start. The values never appear in Terraform files, state, logs or the console task definition. |
| Network | **VPC, 2 AZs, public + private subnets, 1 NAT gateway, S3 gateway endpoint** | Load balancer public; API, EFS, Ollama, DocumentDB private. One NAT gateway because there is one API task; dev switches it off and runs the task with a public IP (no inbound rule) to save about 40 USD a month. |
| Domain and HTTPS | **Route 53 + ACM** | Certificates are free and renew themselves; DNS validation is automatic when the zone is in Route 53. If the domain stays elsewhere, set `create_dns=false` and the outputs list the CNAMEs to create. |
| Security | Security groups per tier, IAM roles per task, encrypted disks and buckets, TLS everywhere, IMDSv2, no public database, no SSH, ECR image scanning, optional WAF on CloudFront | Each component can talk only to the next one in the diagram. |
| Monitoring | **CloudWatch Logs (30–90 days), Container Insights, alarms → SNS email, log metric filter on `ERROR`, AWS Budgets** | Alarms: no healthy task, 5xx burst, p95 over 2 s, CPU/memory over 85%, error-line burst, Ollama status check. The budget mails at 80% forecast and 100% actual. |
| State | **S3 bucket (versioned, encrypted) + DynamoDB lock** | One bucket, one key per environment (`lms/dev`, `lms/test`, `lms/prod`, `atlas/*`). |

## 2.3 Three environments

Same modules, same `main.tf`, different `terraform.tfvars` and state keys. Nothing is shared between them: three VPCs, three secrets, three databases, three hostnames.

| | dev | test | prod |
|---|---|---|---|
| Hostname | `dev.lms.<domain>` | `test.lms.<domain>` | `lms.<domain>` |
| Network | public subnet, no NAT | private + NAT | private + NAT |
| API task | 0.5 vCPU / 1 GB, Fargate Spot, stop-then-start deploys | 1 vCPU / 2 GB | 2 vCPU / 4 GB (JVM heap 3 GB), zero-downtime deploys |
| Database | Atlas M0 (free) | Atlas M2/M5, or a copy of prod for load tests | Atlas M10, continuous backup |
| AI | off (`AI_ENABLED=false`) | off; switch on only while testing AI | g4dn.xlarge, llama3.1 |
| EFS backups | off | off | daily |
| Log retention | 7 days | 14 days | 90 days |
| Deletion protection | no | no | yes (load balancer, DocumentDB, state bucket) |
| Budget mail | 60 USD | 150 USD | 600 USD |

Promotion path: a change is applied to dev, then test (where `loadtest/run.sh` can run against the test hostname), then prod, each with its own `plan` and `apply`.

## 2.4 What is deliberately not changed

- No LMS business logic. The only application-side settings are the environment variables the app already reads.
- No data is migrated by Terraform. `scripts/migrate-mongo.sh` copies the database only when you run it, and only after an explicit "yes"; uploaded files are copied with `aws s3`/`rsync` through a one-off task described in the steps.
- The Railway deployment keeps running until the AWS one is verified; the cut-over is a DNS change you make.
