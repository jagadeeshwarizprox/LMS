# 7. How the dev environment was built: the full story

A step-by-step record of how the zAcademy LMS went from "runs on Railway" to "dev runs on
AWS", in the order it happened: what we did, why, what went wrong and how it was fixed.
Read it top to bottom once; afterwards use the headings to jump around.

> No secrets are written here. Passwords, access keys and the database connection string
> live only in your password manager and in AWS Secrets Manager.

---

## Contents

1. [Where we started](#1-where-we-started)
2. [The ideas you need first](#2-the-ideas-you-need-first)
3. [The plan we chose](#3-the-plan-we-chose)
4. [Getting a machine to deploy from](#4-getting-a-machine-to-deploy-from)
5. [Preparing the Terraform project in the repo](#5-preparing-the-terraform-project-in-the-repo)
6. [AWS access for your IAM user](#6-aws-access-for-your-iam-user)
7. [Bootstrap: where Terraform keeps its memory](#7-bootstrap-where-terraform-keeps-its-memory)
8. [Reshaping dev: no domain, no CloudFront, no SNS](#8-reshaping-dev-no-domain-no-cloudfront-no-sns)
9. [Building dev: the 64 resources](#9-building-dev-the-64-resources)
10. [The database: MongoDB Atlas](#10-the-database-mongodb-atlas)
11. [Secrets](#11-secrets)
12. [GitHub Actions: building the images](#12-github-actions-building-the-images)
13. [Putting the images into service](#13-putting-the-images-into-service)
14. [A friendly name: dev.zacademy.zprox.ai](#14-a-friendly-name-devzacademyzproxai)
15. [Where things stand now](#15-where-things-stand-now)
16. [Everyday operations](#16-everyday-operations)
17. [Problems we hit, and their fixes](#17-problems-we-hit-and-their-fixes)
18. [What is still open](#18-what-is-still-open)
19. [Commit history](#19-commit-history)
20. [Glossary](#20-glossary)

---

## 1. Where we started

- **The LMS**: a React + Vite frontend, a Spring Boot (Java 17) backend, MongoDB. It runs on
  **Railway**: an API container, an nginx container serving the site, a Mongo service and a
  disk volume for uploaded files.
- **The goal**: run it on **AWS** instead, built with **Terraform** so the whole setup is
  written down as code, repeatable, and reviewable before anything changes.
- **What we were handed**: `zAcademy-AWS-Terraform.zip` (66 files) and a handoff note
  describing an AWS design, plus a list of rules:
  - nothing is created in AWS without your approval of a **plan**,
  - no secret ever goes into a file, a commit or a chat,
  - the LMS runs as **one API instance** (it keeps files on disk, some state in memory, and
    runs nightly jobs; two copies would run the jobs twice),
  - no application code changes for deployment,
  - dev → test → prod, each separate.
- Railway was **not touched** at any point. It still serves your current users.

---

## 2. The ideas you need first

### Terraform in five commands

| Command | What it does | Changes AWS? |
|---|---|---|
| `terraform init` | Downloads the AWS "provider" (the plugin that talks to AWS) and connects to where the state is kept | No |
| `terraform validate` | Checks the code is well-formed: types, references, names | No |
| `terraform plan -out x.tfplan` | Compares the code with what exists and writes down exactly what would be added, changed or destroyed | No |
| `terraform apply x.tfplan` | Does exactly what that saved plan says, nothing else | **Yes** |
| `terraform output` | Prints values Terraform recorded (addresses, names) | No |

**The safety rule we kept throughout:** always `plan -out`, read the plan's summary line
(`N to add, N to change, N to destroy`), and only then `apply` *that saved plan*. If the
world changed in between, Terraform refuses ("Saved plan is stale") instead of guessing.

### State
Terraform remembers what it created in a **state file**. For a team, state must live
somewhere shared and safe, and two people must not change it at once. We keep it in an
**S3 bucket** with a **DynamoDB lock table** (section 7). State and plan files can contain
sensitive values, so Git ignores them.

### The AWS pieces used in dev

| Piece | Plain meaning |
|---|---|
| **VPC, subnets** | A private network in AWS, split across two data centres (availability zones) |
| **ALB** (Application Load Balancer) | The public front door; receives web requests and sends them to the right container |
| **ECS Fargate** | Runs containers without managing servers |
| **ECR** | A private store for container images |
| **EFS** | A network disk; holds uploaded files at `/data/files`, survives redeploys |
| **Secrets Manager** | An encrypted vault for passwords and keys |
| **IAM role** | A set of permissions that a service (not a person) can use |
| **OIDC** | A way for GitHub to prove "I am this repo, running this job" to AWS, so no AWS key is stored in GitHub |
| **CloudWatch** | Logs and alarms |
| **MongoDB Atlas** | MongoDB run by MongoDB Inc., here on AWS in Mumbai |

---

## 3. The plan we chose

The original design (handoff) for every environment:

```
browser ─HTTPS─▶ CloudFront ─▶ S3 (website files)
                    └─ /api/* ─▶ Load balancer ─▶ ECS Fargate: 1 API task ─▶ EFS, Atlas
```

What we decided along the way, for **dev**:

| Decision | Why |
|---|---|
| Region **ap-south-1 (Mumbai)** | Close to the users |
| Database **MongoDB Atlas, free M0** | Same Mongo engine as today, no cost for dev |
| **No domain, no CloudFront, no Route 53, no certificates** in dev for now | Your choice; keeps dev simple and cheaper. Test/prod keep the full design |
| **No SNS / email alerts** in dev | Your choice; alarms still exist and are visible in CloudWatch |
| **Windows + GitHub Actions** as the way to deploy | WSL/Docker could not be installed on the laptop (section 4) |

The dev shape we ended up with:

```
browser ─HTTP─▶ Load balancer (one AWS address, + dev.zacademy.zprox.ai via GoDaddy CNAME)
                  ├── /api/*  ─▶ ECS: API task (Spring Boot)  ─▶ EFS (/data/files), Atlas
                  └── the rest ─▶ ECS: web task (nginx, the site)
```

---

## 4. Getting a machine to deploy from

The project's scripts are Linux shell scripts and the API image is built with Docker.

1. **First try: WSL (Ubuntu inside Windows).** `wsl --install` failed with
   *"The component store has been corrupted" (error 14098)*.
2. **Repair attempt:** `DISM /RestoreHealth` and `sfc /scannow` both reported success, but the
   Windows log still showed damaged **Hyper-V / Containers** components, which WSL 2 and
   Docker Desktop both need. Fixing that would mean a Windows repair install.
3. **We also tested Git Bash** (already installed): it silently rewrites arguments such as
   `/api` into `C:/Program Files/Git/api`, which would have built the site with a broken API
   address. So the Linux scripts could not be trusted on this laptop as-is.
4. **Decision: no WSL needed.** Split the work:
   - **Laptop, Windows PowerShell:** Terraform (plan/apply), secrets, putting images into
     service. Terraform runs natively on Windows (`winget install HashiCorp.Terraform`).
   - **GitHub Actions** (GitHub's own Linux machines): build the Docker images and push them
     to AWS.

---

## 5. Preparing the Terraform project in the repo

The zip was placed in the repo at **`deploy/aws/`** and adjusted:

| Change | Why |
|---|---|
| `.gitignore` for `.terraform/`, `*.tfplan`, `*.tfpl`, `*.tfstate*`, `atlas/backend.hcl` | Plans and state can contain sensitive values; never commit them |
| `.gitattributes` forcing Unix line endings on `.sh`, `.tf`, `.tftpl`… | With Windows' `core.autocrlf=true`, scripts would have been checked out with Windows endings and failed on Linux |
| `deploy-api.sh`: removed `-auto-approve` | Nothing may be applied without a human reading the plan |
| test/prod deploy **0 % / 100 %** (was 100 % / 200 %) | 200 % briefly ran two API tasks during a deploy, breaking the one-instance rule. Cost: a short outage per deploy |
| ECR repositories **IMMUTABLE** | A pushed image tag can never be overwritten, so the image a plan approved is the image that runs |
| New **`modules/ci`** + GitHub **OIDC provider** in `bootstrap` | GitHub signs in to AWS with short-lived tokens; the role can only push images to this environment's repositories. No AWS keys in GitHub |
| New **`.github/workflows/aws-publish.yml`** | Builds and pushes images on GitHub. Manual trigger only; it never runs Terraform |
| New **`scripts/windows/set-secrets.ps1`** and **`roll-api.ps1`** | PowerShell versions of the secret and "put into service" steps |
| New **`docs/06-windows-and-github-actions.md`** | The Windows + GitHub step-by-step |

**Checks before the first commit:** `terraform validate` against the real AWS and Atlas
providers (the handoff had never been able to run this), a scan of all 75 files for
credentials or state (none), and a review that the workflow cannot create infrastructure.

---

## 6. AWS access for your IAM user

Terraform acts as **your IAM user** (`jagadeeshwari-zpx1004`, account `257719178759`).

### The deployer policy
`deploy/aws/iam/lms-deployer-policy.json`, attached by the admin. In short:

- full access to the services the project builds (EC2/VPC, ECS, load balancing, EFS,
  CloudFront, ACM, Route 53, CloudWatch, Budgets);
- **limited to names starting `zacademy-`** for S3, DynamoDB, Secrets Manager, ECR and IAM;
- IAM: create only `zacademy-*` roles, attach only three named AWS policies, hand roles only
  to ECS and EC2, create the GitHub sign-in provider;
- manage your own access keys.

`sns:*` was later removed (no alert emails for now).

### What went wrong while attaching it
1. **Inline policy limit (2,048 characters).** The admin first pasted it as an inline policy
   on the user; ours is about 3,650. Fix: create it as a **customer managed policy**
   (limit 6,144), under IAM → Policies.
2. **"The selected policies exceed this account's quota."** A user can have at most 10
   managed policies attached. Options were a group, freeing a slot, or merging into an
   existing customer managed policy. It ended up attached directly as `lms-deployer`.
3. **Still "AccessDenied" right after.** IAM changes take a short while to apply. We tested
   with a harmless read (`aws iam get-role --role-name zacademy-attach-test`):
   `NoSuchEntity` means "allowed to look, nothing there", so the policy was in effect.

### The access key incident
The secret access key was pasted into the chat once. It was treated as exposed: the key
was **deleted**, a new one created, and the CLI reconfigured. Rule since then: only ARNs,
plan summaries and error messages are shared; never keys, passwords or connection strings.

### Setting up the CLI (every new PowerShell window needs the last line)
```powershell
aws configure --profile lms          # key id + secret typed only here; region ap-south-1
$env:AWS_PROFILE = "lms"             # per window
aws sts get-caller-identity --query Arn --output text
```

---

## 7. Bootstrap: where Terraform keeps its memory

```powershell
cd deploy\aws\bootstrap
terraform init
terraform plan -out bootstrap.tfplan     # 7 to add
terraform apply bootstrap.tfplan
```

Created (once per AWS account):

| Resource | Purpose |
|---|---|
| S3 bucket `zacademy-tfstate-257719178759` (+ versioning, encryption, public-access block, HTTPS-only policy) | Holds the state of dev, test and prod, each under its own key |
| DynamoDB table `zacademy-tfstate-lock` | Stops two people changing the same environment at once |
| GitHub OIDC provider | Lets GitHub Actions sign in to AWS without keys |

The first apply created 6 of 7: the GitHub provider failed with AccessDenied until the
policy was attached (section 6). Re-running plan/apply added only the missing one. A typo
(`bootstrap.tfpl` vs `bootstrap.tfplan`) applied an old, stale plan once; Terraform refused,
as it should. `*.tfpl` was added to `.gitignore` afterwards.

**Keep `deploy\aws\bootstrap\terraform.tfstate` safe outside the repo** (Git ignores it).

---

## 8. Reshaping dev: no domain, no CloudFront, no SNS

The original code always created CloudFront, certificates, DNS records and an SNS topic. For
dev you wanted none of those, so the code was changed **without changing test or prod**:

- **Domain optional.** `domain_name = ""` now means: no CloudFront, no ACM certificates, no
  Route 53, HTTP only on the load balancer's own AWS address.
- **New `modules/web`.** Without CloudFront the site needs a home: it runs the repo's
  existing `frontend/Dockerfile` (nginx) unchanged, as a second small ECS service. The load
  balancer sends `/api/*` to the API and everything else to the site, just like nginx did
  on Railway.
- **Alerts optional.** The SNS topic and its email subscription exist only when
  `alert_email` is set; the CloudWatch alarms are always created.
- **A real bug fixed** in the original project: the AI server's alarm counted on a value
  that only exists after apply, so the first prod plan with AI on would have failed.
- The three `envs/*/main.tf` files stay identical; only `terraform.tfvars` differs.

**How it was checked without touching AWS:** `terraform fmt`, `terraform validate`, and
`terraform test` with a **mock AWS provider** that plans each environment with fake data and
asserts its shape (dev: no CloudFront/ACM/DNS/SNS, site as a container, HTTP; test/prod:
CloudFront and HTTPS, no site container).

dev's settings (`envs/dev/terraform.tfvars`): no domain, `create_dns = false`, Fargate Spot
(cheaper, can be interrupted), no NAT gateway, no AI, no alert email, account id in
`backend.tf`, `BOOTSTRAP_EMAIL` set.

---

## 9. Building dev: the 64 resources

```powershell
$env:AWS_PROFILE = "lms"
cd deploy\aws\envs\dev
terraform init
terraform validate
terraform plan -out dev.tfplan      # Plan: 64 to add, 0 to change, 0 to destroy
terraform apply dev.tfplan          # about 5 minutes
```

| Group | Count | What |
|---|---|---|
| Network | 14 | VPC, 2 public + 2 private subnets, internet gateway, route tables, free S3 endpoint, locked default security group. No NAT gateway |
| Load balancer + API | 16 | Load balancer (HTTP 80), `/api/*` rule, 2 target groups, security groups, ECR `zacademy-dev-api`, ECS cluster, API task definition + service (0 tasks), log group |
| Site container | 9 | ECR `zacademy-dev-web`, task definition + service (0 tasks), security group + rules, log group |
| Roles + secret | 8 | `zacademy-dev-api-execution` (start containers, read the secret), `zacademy-dev-api-task` (mount EFS), API security group, empty secret `zacademy-dev/api` |
| File storage | 8 | Encrypted EFS, 2 mount targets, access point, security group, HTTPS-only policy, backups off |
| Monitoring | 7 | 6 CloudWatch alarms + 1 "ERROR lines" filter; no SNS |
| GitHub publishing | 2 | Role `zacademy-dev-github-ci` + its policy (push to the two dev repositories only) |

The only message was a harmless warning: `dynamodb_table` is deprecated in newer Terraform
(still works; to be updated).

Output that matters: `site_url = http://zacademy-dev-api-1315494399.ap-south-1.elb.amazonaws.com`.

---

## 10. The database: MongoDB Atlas

Done in the Atlas website (simpler than Terraform for dev, no Atlas API keys needed):

1. Project `zacademy-dev`; cluster **M0 (free), AWS, Mumbai**.
2. Database user `lms` with a generated password, role *read and write any database*.
3. Network access `0.0.0.0/0`: dev's containers have no fixed IP. The strong password and
   TLS protect it. Prod will allow only its fixed NAT IP.
4. Connection string built in Notepad (never pasted anywhere else):
   `mongodb+srv://lms:<password>@<cluster host>/pib_lms?retryWrites=true&w=majority`.
   `/pib_lms` is the database name the LMS uses.

---

## 11. Secrets

```powershell
$env:AWS_PROFILE = "lms"
cd deploy\aws
.\scripts\windows\set-secrets.ps1 -Env dev
```

| Key | Value |
|---|---|
| `JWT_SECRET` | Enter = a new random 64-character secret |
| `MONGODB_URI` | the Atlas string (input hidden) |
| `BOOTSTRAP_PASSWORD` | first password for the first super admin (changed on first sign-in) |
| `SMTP_PASSWORD`, `CF_STREAM_PRIVATE_KEY` | empty (mail off, YouTube videos) |

The script stores all five as one encrypted secret, `zacademy-dev/api`. Values are hidden
while typed, never put on a command line, and the temporary file is deleted.

Two hiccups, both fixed in the script: a new PowerShell window had no `AWS_PROFILE` (the
script now says so plainly), and an empty `JWT_SECRET` was refused (it is now generated).

---

## 12. GitHub Actions: building the images

### The GitHub environment
In the same repo, **Settings → Environments → `dev`**, six variables (none secret):
`AWS_ROLE_ARN`, `AWS_REGION`, `ECR_REPOSITORY_URL`, `WEB_ECR_REPOSITORY_URL`, `SITE_URL`,
`IMAGE_PLATFORM`. An "environment" is just a named set of settings inside the repo; the AWS
role trusts only jobs that run in the environment called `dev`.

### The sign-in problem
Runs failed with **"Not authorized to perform sts:AssumeRoleWithWebIdentity"**: AWS refused
GitHub's identity. A diagnostic step (prints only the identity claims, never the token)
showed why. GitHub now sends the identity **with numeric ids**:

```
sent:     repo:jagadeeshwarizprox@293755240/LMS@1358991860:environment:dev
expected: repo:jagadeeshwarizprox/LMS:environment:dev
```

Fix: the role accepts **both exact values** (no wildcard, so no other account can match).
Plan was `0 to add, 1 to change, 0 to destroy` (the role's trust, in place). The next run
was green.

### What a run does (Actions → AWS publish → Run workflow, `dev`, `both`)
1. Checks the environment's variables.
2. Signs in to AWS with OIDC.
3. Builds the API image from `backend/Dockerfile` and pushes it as `<7-char commit>`.
4. Builds the site image from `frontend/Dockerfile` and pushes it with the same tag.
5. Prints the next command. **Nothing is running yet at this point.**

---

## 13. Putting the images into service

```powershell
$env:AWS_PROFILE = "lms"
cd deploy\aws
.\scripts\windows\roll-api.ps1 -Env dev -Tag dde83c8 -Parts both
```

What the script does:
1. Checks both images exist in ECR.
2. Writes `envs/dev/image.auto.tfvars` (image tags, and 1 task each).
3. Runs `terraform plan` and shows it; expected `2 to add, 2 to change, 2 to destroy`
   (new task definitions replacing old ones, services updated in place).
4. Applies **only after you type `yes`**; otherwise it puts the file back.
5. Waits for ECS to report both services stable, then checks `/api/health` and the site.

One bug was found and fixed here: Windows PowerShell 5.1 splits an unquoted
`-out=roll.tfplan` at the dot, so Terraform said "Too many command line arguments". The
argument is now quoted.

After success, `image.auto.tfvars` was committed: it records what runs in dev
(`dde83c8` for both).

**Checked from outside:** `/api/health` 200 `{"status":"up"}`, `/` 200 (page title
"ProITBridge LMS"), `/staff` 200, a protected API without login 401.

---

## 14. A friendly name: dev.zacademy.zprox.ai

- **No fixed IP exists** for an AWS load balancer; its IPs change, so an A record would
  break. (A fixed IP would need AWS Global Accelerator, about $18–25 a month extra.)
- Instead, in GoDaddy: **CNAME** `dev.zacademy` → `zacademy-dev-api-1315494399.ap-south-1.elb.amazonaws.com`.
  (The "invalid data" error comes from entering the full name, a URL with `http://`, or
  choosing type A.)
- Checked: the name resolves through Google and Cloudflare DNS, and `/`, `/api/health` and
  `/staff` all answer 200.

Still **HTTP only**, and the app still calls itself by the AWS address in links it makes.
Both change when dev gets `domain_name = "dev.zacademy.zprox.ai"` (HTTPS with a free
certificate, a few more GoDaddy records).

---

## 15. Where things stand now

| Item | State |
|---|---|
| Dev address | `http://dev.zacademy.zprox.ai` (and the AWS address) |
| Running | API `dde83c8` (1 task) + site `dde83c8` (1 task), Fargate Spot |
| Database | Atlas M0, Mumbai, database `pib_lms` (empty except the first super admin) |
| Files | EFS at `/data/files` |
| Secrets | `zacademy-dev/api` (5 keys) |
| Alarms | 6 CloudWatch alarms, no emails |
| Cost | about $35–45 a month for dev |
| test / prod | not built |
| Railway | untouched, still live |

---

## 16. Everyday operations

### Release a new version to dev
1. Push code to `main`.
2. GitHub → Actions → **AWS publish** → Run workflow → `dev`, `both`.
3. `.\scripts\windows\roll-api.ps1 -Env dev -Tag <tag from the summary> -Parts both`,
   read the plan, type `yes`.
4. Commit `deploy\aws\envs\dev\image.auto.tfvars`.

### Change a secret
`.\scripts\windows\set-secrets.ps1 -Env dev` (Enter keeps a value), then roll the API again
(a running task reads secrets only when it starts).

### Look at logs
```powershell
aws logs tail /lms/zacademy-dev/api --region ap-south-1 --since 30m
aws logs tail /lms/zacademy-dev/web --region ap-south-1 --since 30m
```

### Pause dev to save money
Set `api_desired_count` and `web_desired_count` to `0` in `image.auto.tfvars`, plan, apply.
The load balancer still costs about $20 a month while it exists.

### Never
- paste keys, passwords or the Mongo string into chats, files or commits;
- `terraform apply` without reading a saved plan;
- raise the API above 1 task.

---

## 17. Problems we hit, and their fixes

| Problem | Cause | Fix |
|---|---|---|
| WSL install: error 14098 | Damaged Windows Hyper-V components | Skipped WSL: Windows + GitHub Actions |
| Git Bash turns `/api` into `C:/Program Files/Git/api` | MSYS path conversion | Don't run the bash scripts in Git Bash on this laptop |
| `python3` opens the Microsoft Store | Windows placeholder | PowerShell scripts instead |
| Secret key pasted in chat | Human slip | Key deleted, new key, rule: never share keys |
| Policy over 2,048 characters | Inline policy limit | Customer managed policy (6,144) |
| "Exceeds this account's quota" | 10 managed policies per user | Attach via group / free a slot / merge |
| AccessDenied right after attaching | IAM propagation delay | Wait a minute, test with a harmless read |
| "Saved plan is stale" | Applied an old plan (`.tfpl` typo) | Always apply the plan you just made |
| SNS removed from the policy | Choice | SNS topic made optional in code |
| No domain / CloudFront wanted | Choice | Domain optional, site as a container (`modules/web`) |
| `terraform output` failed in a new window | `AWS_PROFILE` not set | Script now explains; set it in each window |
| `JWT_SECRET` refused | Left empty | Empty now generates a random one |
| GitHub sign-in refused | GitHub sends id-based identity | Role trusts both exact identities |
| "Too many command line arguments" | PowerShell 5.1 splits `-out=roll.tfplan` | Quoted the argument |
| GoDaddy "invalid data" | Full name / URL / wrong type | CNAME, name `dev.zacademy`, bare hostname |
| No IP for GoDaddy | Load balancers have no fixed IP | CNAME (or Global Accelerator, paid) |

---

## 18. What is still open

- Walk through the app with `docs/04-verification.md`, and run the content sheet Phase 1
  test on dev (empty database, safe).
- Turn on **MFA** for your IAM user.
- **HTTPS for dev**: set `domain_name = "dev.zacademy.zprox.ai"` and add the GoDaddy records
  Terraform prints.
- Tidy-ups: GitHub actions on Node.js 20 (deprecated), Terraform's `dynamodb_table` lock
  setting (deprecated), the test environment's Atlas tier (`M2` is retired).
- Content sheet: Save / Sync now can wait up to 120 s for the sheet, longer than CloudFront's
  60 s (matters for test/prod, not dev); its link check can be bypassed with DNS rebinding.
- **test, then prod**: each with its own plan; prod needs a domain, a NAT gateway (fixed IP
  for Atlas), and the data move from Railway, each a separate decision.

---

## 19. Commit history

| Commit | What |
|---|---|
| `8ecfc84` | Terraform project added at `deploy/aws`, Windows + GitHub Actions path, fixes |
| `897da7f` | dev without a domain: site container, optional alerts, Ollama alarm fix, deployer policy |
| `dde83c8` | Workflow prints the OIDC identity claims (diagnostic) |
| `d922c60` | CI role accepts GitHub's id-based identity |
| `8099de8` | Same fix with the roll script's quoting fix; first dev deploy recorded |

The dated summaries are in `CHANGES-2026-12-02.md` at the repo root.

---

## 20. Glossary

| Term | Meaning |
|---|---|
| **Plan** | Terraform's written list of what it would change. Nothing changes until you apply it |
| **Apply** | Carrying out a plan in AWS |
| **State** | Terraform's record of what it created (kept in the S3 bucket) |
| **Module** | A reusable folder of Terraform code (`modules/api`, `modules/web`…) |
| **tfvars** | The settings file for one environment (`envs/dev/terraform.tfvars`) |
| **Task** | One running copy of a container in ECS |
| **Service** | Keeps the right number of tasks running and attached to the load balancer |
| **Task definition** | The recipe for a task: image, CPU, memory, settings |
| **Image tag** | The label of one built image; here the 7-character Git commit |
| **Fargate Spot** | Cheaper Fargate capacity AWS can reclaim; fine for dev |
| **Target group** | The set of tasks a load balancer sends a kind of request to |
| **CNAME** | A DNS record that points one name at another name |
| **OIDC** | Short-lived identity tokens; how GitHub signs in to AWS without keys |
| **IAM policy** | A JSON list of what an identity may do |
| **Customer managed policy** | A policy your organisation created and can edit (vs AWS managed) |
| **ARN** | AWS's full unique name for anything, e.g. `arn:aws:iam::…:role/…` |
