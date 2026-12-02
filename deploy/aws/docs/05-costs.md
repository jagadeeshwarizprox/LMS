# 5. Costs and requirements

On-demand prices, Mumbai (ap-south-1), USD per month at 730 hours, rounded. AWS publishes per-second prices; Mumbai is a few percent above the US figures used for the arithmetic below. Treat the totals as ±15% and confirm in the AWS Pricing Calculator before approving.

## Per component

| Component | Sizing | Approx. USD / month | Notes |
|---|---|---|---|
| Fargate API task, 0.5 vCPU / 1 GB (dev) | Spot | 6–8 | on-demand would be ~18 |
| Fargate API task, 1 vCPU / 2 GB (test) | on-demand | 35–40 | |
| Fargate API task, 2 vCPU / 4 GB (prod) | on-demand | 70–80 | ARM64 is ~20% less if the image is built for arm64 |
| Application Load Balancer | one per env | 18–25 | 0.0239/h plus capacity units; idle in dev ≈ 18 |
| NAT gateway (test, prod) | one per env | 35–45 | ~0.05/h plus ~0.05 per GB processed; Mongo and SMTP traffic is small |
| CloudFront | site + API through it | 0–10 | first 1 TB out and 10 M requests per month are free, always |
| S3 (frontend build) | < 1 GB | < 1 | |
| EFS Standard | 50 GB of recordings | 15–20 | ~0.33 per GB-month; files idle 90 days drop to ~0.03 per GB |
| EFS elastic throughput | reads of recordings | 0.03–0.04 per GB read | 1,000 learners watching 1 GB each ≈ 30–40 |
| EFS backups (prod) | daily, 35-day retention | ~0.05 per GB | 50 GB ≈ 3 |
| Data transfer out | recordings and API responses to learners | ~0.11 per GB after the free tier | through CloudFront: 1 TB free, then 0.109 per GB in India; YouTube-hosted course videos cost nothing here |
| Secrets Manager | 1 secret per env | 0.5 | |
| CloudWatch | logs 1–5 GB, 7 alarms, Container Insights | 3–12 | |
| Route 53 | hosted zone + queries | 1 | |
| ECR | images | 1 | |
| AWS Backup, SNS, Budgets | | < 1 | |
| **MongoDB Atlas** M0 / M2 / M5 / M10 | dev / test / test / prod | 0 / 9 / 25 / ~60 | M10 in AWS Mumbai ≈ 0.08/h, includes continuous backup |
| *DocumentDB alternative* db.t4g.medium | 1 instance | ~60 + storage/IO | plus 0.10 per GB-month and 0.20 per million IOs |
| **Ollama g4dn.xlarge** (GPU, 16 GB) | 24 × 7 | 440–480 | ~0.6/h in Mumbai. 8 hours a day on a schedule ≈ 150; a 1-year Savings Plan ≈ 35–40% off |
| Ollama on CPU (c6i.2xlarge) | small model only | ~200 | llama3.1 8B does not answer inside the 20 s timeout on CPU |
| Terraform state | S3 + DynamoDB | < 1 | |

## Per environment

| | dev | test | prod (AI off) | prod (AI 24×7) |
|---|---|---|---|---|
| Compute, LB, network | 25–35 | 95–115 | 125–150 | 125–150 |
| Database | 0 | 9–25 | 60 | 60 |
| Files, logs, DNS, misc | 5–10 | 10–15 | 30–60 | 30–60 |
| AI | 0 | 0 (hourly when switched on) | 0 | 440–480 |
| **Total** | **≈ 35–45** | **≈ 115–155** | **≈ 215–270** | **≈ 655–750** |

Three environments with prod AI running all day: roughly **800–950 USD a month**. Without the GPU, or with it on an 8-hour schedule: **450–550**. Data transfer is the variable that grows with recordings watched; CloudFront's free terabyte covers a small cohort.

Comparison point: the single 4 vCPU / 8 GB server in DEPLOY.md costs 40–80 USD a month on any VPS but gives one environment, no managed backups, no CDN and nobody to patch it.

## Where the money goes, and how to cut it

1. **GPU instance** (two thirds of prod). Options: stop it outside teaching hours with an EventBridge Scheduler rule (not included, 10 lines of Terraform); buy a 1-year Compute Savings Plan once usage is known; or run a smaller model (`llama3.2:3b`) on a cheaper GPU and re-check teach-back quality.
2. **NAT gateways** (one per non-dev env). Needed for a fixed outbound IP (Atlas allow-list) and private subnets. Test can run without it between test cycles (`enable_nat_gateway = false`, allow-list `0.0.0.0/0` on the test cluster only).
3. **Idle environments**. `terraform destroy` in `envs/test` removes everything but the state; re-creating takes 15 minutes. Dev on Fargate Spot with the task at 0 outside working hours costs only the load balancer.
4. **Load balancers**. One per environment is the fixed floor (~18). A shared ALB across environments is possible but mixes blast radius; not recommended.

## One-off and recurring requirements

- An AWS account with a payment method; cost allocation tags activated; MFA on root.
- A domain in Route 53 (or CNAME access at the registrar); each environment gets a subdomain.
- A MongoDB Atlas organisation (free) and API key, or the decision to use DocumentDB.
- Tools on the deploying machine: Terraform ≥ 1.6, AWS CLI v2, Docker Desktop, Node 20, Git Bash; MongoDB Database Tools for the data move.
- Time: first dev build about 2 hours including DNS; test and prod about 1 hour each; data move 1–2 hours in a maintenance window.
- Quotas: a fresh account allows 5 VPCs, 20 ALBs, and may need a request to launch a `g4dn.xlarge` (service quota "Running On-Demand G and VT instances", ask for 4 vCPUs) — request it in week one, it takes a day or two.
- Ongoing: `terraform plan` before any change, image rebuild for each release, monthly look at the Cost Explorer by `Environment` tag, quarterly review of alarms and backups.
