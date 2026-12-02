# 1. Terraform, in plain terms

## What Terraform is

Terraform is a tool that creates cloud infrastructure from text files. Instead of clicking through the AWS console to make a network, a load balancer, a container service and a storage disk, you describe each of them in files (ending in `.tf`), and Terraform makes the AWS API calls that bring them into existence.

Three ideas carry everything else:

| Idea | Meaning for the LMS |
|---|---|
| **Declarative** | The files say *what should exist* (one VPC, one API service with 2 vCPU, one EFS disk), not *how to click*. Terraform works out the order and the API calls. |
| **State** | Terraform keeps a record of what it created (the state file, stored in S3 here). On the next run it compares the files with the state and changes only the difference. Running it twice changes nothing. |
| **Plan before apply** | `terraform plan` prints exactly what would be created, changed or destroyed. Nothing happens until `terraform apply` is confirmed. This is the approval gate you asked for. |

## Why we need it

| Without Terraform | With Terraform |
|---|---|
| Infrastructure is built by hand in the console; nobody can say exactly what exists or why | Every resource is in a file, reviewed and versioned in Git like the LMS code |
| Dev, test and prod drift apart | The three environments are built from the same modules with different settings |
| A mistake is found by looking around | A mistake is found in the plan output before it is applied |
| Rebuilding after an incident takes days | `terraform apply` rebuilds the whole environment in about 20 minutes |
| Costs grow from forgotten resources | `terraform destroy` removes an environment completely; the budget alarm catches the rest |

## What Terraform does and does not do for the LMS

Terraform's job is the **infrastructure**: the network, the load balancer, the container service, the file system, the certificate, DNS, IAM roles, the secret container, alarms. It is run when the infrastructure changes, which is rarely.

Terraform does **not** build or deploy the application. The LMS code is unchanged: the backend is built by its own `backend/Dockerfile`, the frontend by `npm run build`. Two small scripts push each build into the infrastructure Terraform made (`scripts/deploy-api.sh`, `scripts/deploy-frontend.sh`). They are run on every release, which is often.

Terraform also never holds a secret. It creates an empty Secrets Manager secret; the values (JWT secret, Mongo URI, SMTP password) are written by `scripts/set-secrets.sh` straight into AWS and read by the container at start.

## How Terraform connects to AWS

Terraform uses the AWS provider plugin, which calls the AWS APIs with the credentials of whoever runs it: the AWS CLI profile on your machine (step 3 of the deployment) or an IAM role in GitHub Actions. The person running Terraform needs permission to create the resources; the resources themselves get only the narrow IAM roles defined in the files.

The sequence on every run is the same: `init` (download the provider, connect to the state bucket), `validate` (syntax and references), `plan` (show the diff), `apply` (make it so).

## Which LMS components need AWS infrastructure

From the code (`docker-compose.yml`, `.env.example`, `backend/Dockerfile`, `frontend/Dockerfile`, `application.yml`):

| Component in the code | What it needs | AWS service chosen |
|---|---|---|
| React/Vite build (`frontend/dist`, static files) | A place to serve HTML/JS/CSS over HTTPS on the LMS domain | S3 bucket + CloudFront |
| nginx `/api/` proxy (same-origin API calls) | The browser must reach the API under the same hostname at `/api` | CloudFront path rule `/api/*` → load balancer |
| Spring Boot JAR in a container, port 8080, `/api/health` | Somewhere to run one container with 2 vCPU / 4 GB, restart on failure, roll on deploy | ECS Fargate (one task) behind an Application Load Balancer |
| MongoDB 7 (`MONGODB_URI`) | A Mongo 7 database with backups | MongoDB Atlas on AWS Mumbai (recommended) or Amazon DocumentDB |
| `FILES_DIR=/data/files` (`LocalDiskStorage`, range-streamed recordings) | A persistent disk mounted at `/data/files` | Amazon EFS |
| `OLLAMA_URL` (llama3.1, 20 s timeout, optional) | A GPU machine inside the network running Ollama | EC2 g4dn.xlarge in a private subnet (prod), off in dev |
| `JWT_SECRET`, `MONGODB_URI`, passwords | Secret storage the container can read, nothing else can | AWS Secrets Manager |
| SMTP, content-sheet link fetching, model download | Outbound internet from a private network | NAT gateway (prod/test); public IP without inbound (dev) |
| `LMS_BASE_URL`, `CORS_ORIGINS` (https) | A domain, a certificate, DNS | Route 53 + AWS Certificate Manager |
| Logs to stdout, nightly jobs, one instance | Log retention, alarms when the one task is down | CloudWatch Logs, alarms, SNS email, AWS Budgets |
