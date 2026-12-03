# prod: private subnets, NAT, 2 vCPU / 4 GB API (JVM heap 3 GB), GPU model server,
# zero-downtime deploys, backups and deletion protection on.

project     = "zacademy"
environment = "prod"
region      = "ap-south-1"

# ---- domain
domain_name      = "lms.example.com"
create_dns       = true
hosted_zone_name = "example.com"

# ---- network
enable_nat_gateway = true

# ---- API (4 vCPU / 8 GB was the single-server minimum in DEPLOY.md with Mongo on the
# same box; with Mongo and the model elsewhere, 2 vCPU / 4 GB is the starting point.
# Confirm with loadtest/run.sh against test before go-live and raise if needed.)
# image_tag and api_desired_count are written to image.auto.tfvars by scripts/deploy-api.sh;
# until the first deploy the defaults apply (tag "latest", 0 tasks)
api_task_cpu         = 2048
api_task_memory      = 4096
api_use_fargate_spot = false
# one task at a time: the LMS must never run two API instances, even during a deploy
# (nightly jobs and the content sheet sync would run twice). A deploy has a short outage.
api_deployment_minimum_healthy_percent = 0
api_deployment_maximum_percent         = 100
log_retention_days                     = 90

app_environment = {
  BOOTSTRAP_EMAIL     = "superadmin@example.com"
  BOOTSTRAP_NAME      = "Super admin"
  MAIL_ENABLED        = "true"
  MAIL_FROM           = "no-reply@example.com"
  SMTP_HOST           = "smtp.example.com"
  SMTP_PORT           = "587"
  SMTP_USER           = "smtp-user"
  SMTP_AUTH           = "true"
  SMTP_TLS            = "true"
  VIDEO_PROVIDER      = "YOUTUBE"
  CF_CUSTOMER_CODE    = ""
  CF_STREAM_KEY_ID    = ""
  LMS_WALKTHROUGH_URL = ""
  JWT_TTL_MINUTES     = "720"
}

# ---- database: MongoDB Atlas M10 in AWS ap-south-1 (see ../../atlas), URI in the secret
mongodb_mode = "external"

# ---- AI: GPU instance, llama3.1 as today
ai_enabled       = true
ai_instance_type = "g4dn.xlarge"
ai_model         = "llama3.1"

# ---- operations
alert_email         = "ops@example.com"
monthly_budget_usd  = 600
efs_backups         = true
deletion_protection = true

# ---- GitHub Actions: the repository whose workflow builds and publishes this environment
github_repository = "jagadeeshwarizprox/LMS"
# GitHub sends this repository's OIDC subject with its numeric ids
# (repo:jagadeeshwarizprox@293755240/LMS@1358991860:environment:<env>); not secrets
github_owner_id      = "293755240"
github_repository_id = "1358991860"
