# 6. Deploying from Windows, with builds on GitHub Actions

Use this instead of docs/03 steps 2, 3, 8b, 9, 10 and 12 when the admin machine is Windows
without WSL or Docker. Terraform runs in PowerShell on the laptop; the Docker image and the
React build run on GitHub's Linux machines.

| Where | What | Can change infrastructure? |
|---|---|---|
| Laptop, PowerShell | `terraform plan` / `apply`, secrets, putting an image into service | Yes, always after a plan you read |
| GitHub Actions (`.github/workflows/aws-publish.yml`) | Build the API image → ECR; build the site → S3 + CloudFront; smoke test | No. Its role can only push to one ECR repository, one bucket and one distribution |

No AWS key is stored in GitHub. The workflow signs in with GitHub's OIDC token to the
environment's `<project>-<env>-github-ci` role (modules/ci), which trusts only this repository
running in the GitHub environment of the same name.

All commands are PowerShell, run from the repository root unless a `cd` says otherwise.

## A. Tools (once)

```powershell
winget install HashiCorp.Terraform      # then open a NEW PowerShell window
terraform version                       # 1.6 or newer
aws --version                           # AWS CLI v2 (already installed)
```

## B. AWS access for the laptop (once)

In the console, as an admin user with MFA (not root): IAM → Users → your deploy user →
Security credentials → Create access key → "Command Line Interface". Then:

```powershell
aws configure --profile lms             # key id, secret key, region ap-south-1, output json
$env:AWS_PROFILE = "lms"                # in every new PowerShell window before terraform/aws
aws sts get-caller-identity             # shows the account id: needed in step D
```

The key stays in `%USERPROFILE%\.aws\credentials`. Never paste it anywhere else.

## C. State storage and the GitHub sign-in provider (once per account)

```powershell
cd deploy\aws\bootstrap
terraform init
terraform plan -out bootstrap.tfplan    # 7 to add: bucket + 4 settings, lock table, GitHub OIDC provider
terraform apply bootstrap.tfplan
terraform output
```

If the account already has a GitHub OIDC provider, plan with
`-var create_github_oidc_provider=false` instead. `bootstrap/terraform.tfstate` is not
committed (`.gitignore`); keep a copy somewhere safe.

## D. The dev environment

1. `envs\dev\backend.tf`: replace `REPLACE_WITH_ACCOUNT_ID` with the account id.
2. `envs\dev\terraform.tfvars`: `domain_name`, `hosted_zone_name`, `create_dns`,
   `BOOTSTRAP_EMAIL`, `MAIL_FROM`, `alert_email`. `github_repository` is already set.
3. Then:

```powershell
cd deploy\aws\envs\dev
terraform init
terraform validate
terraform plan -out dev.tfplan          # read it: about 60-70 to add, 0 to change, 0 to destroy
terraform apply dev.tfplan              # 10-15 minutes; the API service starts with 0 tasks
```

With `create_dns = false`: create the records from `terraform output certificate_validation_records`
at the DNS provider, wait for both certificates to show *Issued* in ACM (ap-south-1 and
us-east-1), and run plan/apply once more.

## E. Database (Atlas)

Create the Atlas organisation API key (docs/03, 8a). Then in PowerShell:

```powershell
cd deploy\aws\atlas
Copy-Item backend.hcl.example backend.hcl            # set the bucket (account id) and key atlas/dev/terraform.tfstate
$env:MONGODB_ATLAS_PUBLIC_KEY  = Read-Host "Atlas public key"
$env:MONGODB_ATLAS_PRIVATE_KEY = (New-Object PSCredential "x", (Read-Host -AsSecureString "Atlas private key")).GetNetworkCredential().Password
# hex, not base64: it goes inside a connection string, where + / = would have to be escaped
$b = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
$env:TF_VAR_db_password = -join ($b | ForEach-Object { $_.ToString("x2") })
terraform init -backend-config=backend.hcl
terraform plan -var-file=dev.tfvars -out atlas-dev.tfplan
terraform apply atlas-dev.tfplan
terraform output mongodb_uri_template
```

Keep `$env:TF_VAR_db_password` in your password manager before closing the window. The
`MONGODB_URI` for step F is the template with `<PASSWORD>` replaced and
`pib_lms?retryWrites=true&w=majority&maxPoolSize=100&minPoolSize=10` appended. Close the
window afterwards so the variables are gone.

## F. Secrets

```powershell
cd deploy\aws
.\scripts\windows\set-secrets.ps1 -Env dev
#   JWT_SECRET            type: generate
#   MONGODB_URI           from step E
#   BOOTSTRAP_PASSWORD    the first super admin's first password
#   SMTP_PASSWORD         empty while MAIL_ENABLED=false
#   CF_STREAM_PRIVATE_KEY empty unless VIDEO_PROVIDER=CLOUDFLARE_STREAM
```

If scripts are blocked: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or run
`Unblock-File .\scripts\windows\*.ps1` once.

## G. Connect GitHub (once per environment)

```powershell
cd deploy\aws\envs\dev
terraform output github_environment_variables
```

GitHub → the repository → Settings → Environments → New environment `dev` → under
**Environment variables** add each name and value printed above (they are not secrets).
For `prod`, also tick **Required reviewers**.

The workflow file must be on the default branch before it can be run.

## H. Publish (every release)

GitHub → Actions → **AWS publish** → Run workflow → environment `dev`, parts `both`.
It builds the API image (tag = first 7 characters of the commit), pushes it, builds and
uploads the site, and checks the site answers. Its summary prints the next command.

## I. Put the API image into service (every API release)

```powershell
cd deploy\aws
.\scripts\windows\roll-api.ps1 -Env dev -Tag <tag from the workflow summary>
```

It shows the Terraform plan, applies only after you type `yes`, waits for ECS, and calls
`/api/health`. Then commit `envs\dev\image.auto.tfvars`.

With one task per environment and `minimum_healthy_percent = 0`, a deploy stops the old
task before the new one starts: expect a short outage, so roll prod outside teaching hours.

## J. Check

Open `https://<domain>/staff`, sign in with `BOOTSTRAP_EMAIL` and the bootstrap password,
change it, then walk docs/04-verification.md. Run the workflow again with parts
`frontend` to repeat the outside checks at any time.

Test and prod: the same steps with `test` / `prod`, after dev is fully green.
