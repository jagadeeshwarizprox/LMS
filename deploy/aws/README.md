# zAcademy LMS on AWS, with Terraform

Infrastructure as code for the ProITBridge / zAcademy LMS (React + Vite frontend, Spring Boot 3.3 / Java 17 backend, MongoDB), one folder per environment, nothing created until `terraform apply` is confirmed.

Read in order:

1. `docs/01-terraform-explained.md` – what Terraform is and what it does here
2. `docs/02-architecture.md` – what the code needs, the AWS services chosen and why, the three environments
3. `docs/03-deployment-steps.md` – the twelve steps, from AWS account to a tested LMS, plus the data move
4. `docs/04-verification.md` – the sign-off checklist
5. `docs/05-costs.md` – monthly costs per component and per environment, and the requirements
6. `docs/06-windows-and-github-actions.md` – **the path in use**: Terraform in PowerShell on Windows, image and site built by GitHub Actions

## Layout

```
bootstrap/        S3 bucket + DynamoDB table for Terraform state (run once per account)
modules/
  network/        VPC, public/private subnets, NAT gateway (optional), S3 endpoint
  api-base/       API security group, IAM execution + task roles, the Secrets Manager secret
  efs/            the /data/files disk: EFS, access point, mount targets, backups, policy
  api/            ECR, CloudWatch logs, ALB + certificate + DNS, ECS cluster, task, service
  frontend/       S3 bucket, CloudFront (site + /api/* to the ALB), certificate, DNS, SPA router
  ai/             Ollama on EC2 (GPU in prod), reachable only from the API
  documentdb/     Amazon DocumentDB, optional alternative to Atlas
  monitoring/     SNS topic, CloudWatch alarms, error-line filter, AWS Budgets
envs/
  dev/  test/  prod/   identical main.tf; own backend.tf (state key) and terraform.tfvars
atlas/            MongoDB Atlas project, cluster, user and allow-list (separate root, optional)
scripts/
  set-secrets.sh      write JWT_SECRET, MONGODB_URI, ... into Secrets Manager (values never touch disk or state)
  deploy-api.sh       build backend/Dockerfile → ECR → roll the ECS service → health check
  deploy-frontend.sh  npm run build → S3 → CloudFront invalidation
  migrate-mongo.sh    mongodump from the current database, mongorestore to the new one (asks first)
  smoke-test.sh       external checks after a deploy
  windows/set-secrets.ps1   the same as set-secrets.sh, for Windows PowerShell
  windows/roll-api.ps1      put an image GitHub pushed into service: plan, type yes, apply, health check
modules/ci/       per-environment role GitHub Actions assumes: push image, upload site, invalidate; nothing else
../../.github/workflows/aws-publish.yml   builds on GitHub, publishes, never runs Terraform
```

## Quick start (dev)

```bash
cd bootstrap && terraform init && terraform apply            # once per account
cd ../envs/dev                                               # edit backend.tf (account id) and terraform.tfvars (domain, mail)
terraform init && terraform validate && terraform plan -out=dev.tfplan
terraform apply dev.tfplan                                   # infrastructure, 0 running tasks
../../scripts/set-secrets.sh dev                             # JWT secret, Mongo URI, bootstrap password
LMS_DIR=/path/to/pib-lms ../../scripts/deploy-api.sh dev     # image → ECR → 1 task
LMS_DIR=/path/to/pib-lms ../../scripts/deploy-frontend.sh dev
../../scripts/smoke-test.sh dev
```

## Rules kept throughout

- No credentials or secrets in any file: secrets live in Secrets Manager (written by `set-secrets.sh`), passwords for Atlas/DocumentDB come from `TF_VAR_*` shell variables, AWS access comes from the CLI profile or an OIDC role.
- No change to LMS business logic. The app's own `Dockerfile`s are used unchanged; all configuration is the environment variables the app already reads.
- Nothing is deleted or migrated automatically. `migrate-mongo.sh` only copies, only after "yes"; the Railway deployment stays until you switch DNS.
- One API task per environment, as the application assumes, also during a deploy (minimum healthy 0 %, maximum 100 %).
- Nothing is applied without a plan someone read: `deploy-api.sh` and `roll-api.ps1` both stop for a typed yes, and GitHub Actions has no rights to change infrastructure.

## Validation status

`terraform fmt` is clean and every file parses; every variable, local, module output and resource reference was cross-checked (45 files, 0 findings), and the Atlas root validates against the MongoDB Atlas provider. Since 2 December 2026: `terraform validate` passes against the real providers (AWS ~> 5.80, Atlas) in bootstrap, envs/dev, envs/test, envs/prod and atlas (run with `init -backend=false`, no account). `terraform plan` against a real account has not run yet.
