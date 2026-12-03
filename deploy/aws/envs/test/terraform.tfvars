# test: the same shape as prod, smaller. Used for acceptance checks, load tests
# (loadtest/run.sh) and rehearsing a production deploy. Data here is disposable.

project     = "zacademy"
environment = "test"
region      = "ap-south-1"

# ---- domain
domain_name      = "test.lms.example.com"
create_dns       = true
hosted_zone_name = "example.com"

# ---- network: private subnets with NAT, as in prod, so the Atlas allow-list is one IP
enable_nat_gateway = true

# ---- API
# image_tag and api_desired_count are written to image.auto.tfvars by scripts/deploy-api.sh;
# until the first deploy the defaults apply (tag "latest", 0 tasks)
api_task_cpu         = 1024
api_task_memory      = 2048
api_use_fargate_spot = false
# one task at a time: the LMS must never run two API instances, even during a deploy
# (nightly jobs and the content sheet sync would run twice). A deploy has a short outage.
api_deployment_minimum_healthy_percent = 0
api_deployment_maximum_percent         = 100
log_retention_days                     = 14

app_environment = {
  BOOTSTRAP_EMAIL     = "superadmin@example.com"
  BOOTSTRAP_NAME      = "Super admin"
  MAIL_ENABLED        = "false"
  MAIL_FROM           = "no-reply@example.com"
  SMTP_HOST           = ""
  SMTP_PORT           = "587"
  SMTP_USER           = ""
  SMTP_AUTH           = "true"
  SMTP_TLS            = "true"
  VIDEO_PROVIDER      = "YOUTUBE"
  CF_CUSTOMER_CODE    = ""
  CF_STREAM_KEY_ID    = ""
  LMS_WALKTHROUGH_URL = ""
  JWT_TTL_MINUTES     = "720"
}

# ---- database: Atlas M2/M5 shared tier, or a copy of prod for a load test
mongodb_mode = "external"

# ---- AI: on only while testing AI features; stop the instance between runs
ai_enabled       = false
ai_instance_type = "g4dn.xlarge"
ai_model         = "llama3.1"

# ---- operations
alert_email         = ""
monthly_budget_usd  = 150
efs_backups         = false
deletion_protection = false

# ---- GitHub Actions: the repository whose workflow builds and publishes this environment
github_repository = "jagadeeshwarizprox/LMS"
# GitHub sends this repository's OIDC subject with its numeric ids
# (repo:jagadeeshwarizprox@293755240/LMS@1358991860:environment:<env>); not secrets
github_owner_id      = "293755240"
github_repository_id = "1358991860"
