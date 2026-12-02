# 3. Deployment, step by step

Everything below is run from your machine (Windows: Git Bash, as for `verify.sh`) with this folder checked out next to the LMS repository. Replace `example.com` with your domain. Nothing is created in AWS before step 7, and step 7 shows its plan first.

Commands are shown for **dev**; test and prod are the same with the folder name changed. Do dev first, end to end, before touching prod.

## Step 1. AWS account and IAM

1. Sign in to the AWS account that will own the LMS. Turn on MFA for the root user and stop using it.
2. Create an IAM user (or an Identity Center user) for deployment, e.g. `lms-deployer`, with the managed policy **AdministratorAccess** for the first build. After the environments exist, narrow it to the services in use (EC2/VPC, ECS, ECR, ELB, S3, CloudFront, ACM, Route 53, EFS, Secrets Manager, CloudWatch, SNS, Budgets, IAM for the roles in this repo, DynamoDB and S3 for state).
3. Create an access key for that user (console → IAM → user → Security credentials → Create access key → CLI). Keep it in a password manager; it is pasted once in step 3.
4. Activate the cost allocation tags `Project` and `Environment` (Billing → Cost allocation tags) so the budget filter and the cost explorer can split dev/test/prod. Tags take about 24 hours to appear in billing.
5. If the domain is not in Route 53 yet: either create a hosted zone for it and point the registrar's name servers at it (recommended, `create_dns = true`), or keep it where it is and set `create_dns = false` (step 11 then has two manual CNAMEs per environment).
6. Optional, for GitHub Actions: create an IAM OIDC identity provider for `token.actions.githubusercontent.com` and a role trusted by your repository, with the same permissions as the deployer. Its ARN becomes the `AWS_ROLE_ARN` secret in `.github/workflows/deploy.yml`.

## Step 2. Install Terraform

- Windows: `winget install HashiCorp.Terraform` (or download the zip from terraform.io and put `terraform.exe` on the PATH).
- macOS: `brew install hashicorp/tap/terraform`.
- Check: `terraform version` → 1.6 or newer.

Also needed: Docker Desktop (with Buildx, included), Node 20, Java 17 + Maven (only for `mvn clean package` checks; the image build runs Maven inside Docker), and for the data move MongoDB Database Tools (`mongodump`, `mongorestore`).

## Step 3. Configure the AWS CLI

```bash
# install: winget install Amazon.AWSCLI   |   brew install awscli
aws configure --profile lms
#   AWS Access Key ID:     <from step 1>
#   AWS Secret Access Key: <from step 1>
#   Default region name:   ap-south-1
#   Default output format: json
export AWS_PROFILE=lms          # PowerShell: $env:AWS_PROFILE = "lms"
aws sts get-caller-identity     # prints the account id; note it for step 4
```

## Step 4. terraform init

**4a. State storage, once per account**

```bash
cd bootstrap
terraform init
terraform apply -var="project=zacademy" -var="region=ap-south-1"
terraform output      # state_bucket = zacademy-tfstate-<account id>, lock_table = zacademy-tfstate-lock
```

Commit `bootstrap/terraform.tfstate` (it only records the bucket and table) or keep it somewhere safe.

**4b. Fill in the environment**

In `envs/dev/backend.tf` replace `REPLACE_WITH_ACCOUNT_ID` with the account id. In `envs/dev/terraform.tfvars` set:

- `domain_name`, `hosted_zone_name`, `create_dns`
- `app_environment`: `BOOTSTRAP_EMAIL`, `MAIL_FROM`, SMTP host/user, `VIDEO_PROVIDER` — the same values you have in Railway's variables today, minus the secrets
- `alert_email`, `monthly_budget_usd`

Then:

```bash
cd envs/dev
terraform init        # downloads the AWS provider, connects to the S3 state
```

## Step 5. terraform validate

```bash
terraform fmt -check -recursive ../..   # formatting
terraform validate                      # syntax, types, references, provider schema
```

Both must print no errors. (`validate` needs the provider from step 4, which is why it comes after `init`.)

## Step 6. terraform plan

```bash
terraform plan -out=dev.tfplan
```

Read the summary line: for a fresh dev it is about **60 resources to add, 0 to change, 0 to destroy**. Anything "to destroy" on a later run deserves a second look before step 7. Nothing has been created yet.

## Step 7. terraform apply (first time: no running task)

```bash
terraform apply dev.tfplan
```

Takes 10–15 minutes (CloudFront is the slow one). The ECS service is created with `desired_count = 0`: the infrastructure exists, no container runs yet, because there is no image and no secret values. At the end `terraform output` lists the bucket, ECR repository, secret name, hostnames and, for prod/test, the NAT IP.

If `create_dns = false`: now create the CNAME records from `terraform output certificate_validation_records` at your DNS provider, wait for both certificates to become *Issued* in the ACM console (one in ap-south-1, one in us-east-1), and run `terraform apply` once more.

## Step 8. Database and secrets

**8a. Database**

- *Atlas (recommended)*: create an Atlas organisation and API key (Organization → Access Manager → API keys, role Organization Project Creator), then

  ```bash
  cd ../../atlas
  cp backend.hcl.example backend.hcl        # set bucket/account id, key = atlas/dev/terraform.tfstate
  export MONGODB_ATLAS_PUBLIC_KEY=... MONGODB_ATLAS_PRIVATE_KEY=...
  export TF_VAR_db_password="$(openssl rand -base64 24)"   # keep it in the password manager
  terraform init -backend-config=backend.hcl
  terraform apply -var-file=dev.tfvars      # M0 free tier; prod.tfvars: M10 with the NAT IP from envs/prod output
  terraform output mongodb_uri_template     # mongodb+srv://lms:<PASSWORD>@.../  → add  pib_lms?retryWrites=true&w=majority&maxPoolSize=100&minPoolSize=10
  ```

  For prod/test put the environment's `nat_public_ip` (as `/32`) in `allowed_cidrs`. For an existing Atlas cluster skip this and use its URI.
- *DocumentDB*: set `mongodb_mode = "documentdb"` in the tfvars, `export TF_VAR_docdb_master_password=...`, re-run steps 6–7, and read `terraform output documentdb_connection_template`. Add Amazon's CA bundle to the JVM truststore in `backend/Dockerfile` before building the image (see docs/02, 2.2).

**8b. Secrets**

```bash
cd ../envs/dev
../../scripts/set-secrets.sh dev
#   JWT_SECRET            → openssl rand -base64 48   (a NEW one; do not reuse the Railway value)
#   MONGODB_URI           → from 8a
#   BOOTSTRAP_PASSWORD    → first super admin (only used when the database is empty)
#   SMTP_PASSWORD         → or empty while MAIL_ENABLED=false
#   CF_STREAM_PRIVATE_KEY → empty unless VIDEO_PROVIDER=CLOUDFLARE_STREAM
```

## Step 9. Build and deploy the Spring Boot backend

```bash
export LMS_DIR=/path/to/pib-lms           # the checkout with backend/ and frontend/
../../scripts/deploy-api.sh dev           # builds backend/Dockerfile, pushes to ECR, applies image tag + desired_count 1, waits, checks /api/health
```

First run takes 5–10 minutes (Maven inside Docker). On success it prints the health JSON, and `envs/dev/image.auto.tfvars` records the tag (commit it). To watch the container start: `aws logs tail "$(terraform output -raw api_log_group)" --follow`.

## Step 10. Build and deploy the React frontend

```bash
../../scripts/deploy-frontend.sh dev      # npm ci, VITE_API_BASE=/api npm run build, s3 sync, CloudFront invalidation
```

## Step 11. Domain and HTTPS

With `create_dns = true` everything was done in step 7: `dev.lms.<domain>` → CloudFront, `api.dev.lms.<domain>` → load balancer, both certificates issued and validated automatically.

With `create_dns = false`: at your DNS provider create `dev.lms.<domain>` as a CNAME to `terraform output cloudfront_domain_name`, and `api.dev.lms.<domain>` as a CNAME to `terraform output alb_dns_name` (the validation CNAMEs were created after step 7).

Check: `curl -sI https://dev.lms.<domain>/ | head -1` → `HTTP/2 200`; `curl -s https://dev.lms.<domain>/api/health` → `{"status":"up","service":"pib-lms"}`.

## Step 12. Test the complete LMS

```bash
../../scripts/smoke-test.sh dev           # shell, deep link, API health (both paths), 401 on a protected route, HTTP→HTTPS, ECS status, last log lines
```

Then open `https://dev.lms.<domain>/staff`, sign in with `BOOTSTRAP_EMAIL` / `BOOTSTRAP_PASSWORD`, change the password, and walk the checklist in docs/04-verification.md.

## Moving the existing data (prod only, with your approval)

Nothing above touches the Railway database or files. When dev and test are green and you are ready to cut over:

1. Announce a maintenance window; stop or pause the Railway API so no writes land during the copy.
2. **Database**: `SOURCE_URI=<Railway Mongo URI> TARGET_URI=<Atlas prod URI> scripts/migrate-mongo.sh` — dumps to a local archive, then restores. The source is never modified; the archive is your fallback.
3. **Uploaded files** (`/data/files` on the Railway volume → EFS): in a Railway shell, `tar -czf /tmp/files.tgz -C /data/files .` and upload it to a temporary S3 bucket (`aws s3 cp`, with a short-lived key). Then from your machine: `URL=$(aws s3 presign s3://<tmp-bucket>/files.tgz --expires-in 3600)` and inside the running prod task (needs the AWS Session Manager plugin installed locally) `aws ecs execute-command --cluster <cluster> --task <task id> --container api --interactive --command "/bin/sh"`, then `cd /data/files && curl -fsSL "$URL" | tar -xz`. The storage keys in Mongo are the file names on disk, so nothing else changes. Delete the temporary bucket afterwards.
4. Deploy prod (steps 9–10 with `prod`), run the smoke test and the checklist with real accounts.
5. Switch DNS for `lms.<domain>` from Railway to the CloudFront record (with `create_dns = true` the record already exists; the cut-over is lowering the TTL on the old record the day before, then changing it).
6. Keep Railway running read-only for a week, then decommission it; rotate any credential that ever lived in Railway's variables.

## Every later release

```bash
export LMS_DIR=/path/to/pib-lms
scripts/deploy-api.sh test && scripts/deploy-frontend.sh test && scripts/smoke-test.sh test
scripts/deploy-api.sh prod && scripts/deploy-frontend.sh prod && scripts/smoke-test.sh prod
```

Infrastructure changes (a bigger task, a new alarm) are edits to `terraform.tfvars` or the modules, followed by `terraform plan` and `terraform apply` in each environment, dev first.
