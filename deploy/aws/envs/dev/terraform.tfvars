# dev: cheapest shape that still runs the whole LMS end to end.
# No NAT gateway, Fargate Spot, no AI instance, no deletion protection.

project     = "zacademy"
environment = "dev"
region      = "ap-south-1"

# ---- no domain for dev: no CloudFront, no certificates, no DNS records.
# The LMS answers over plain HTTP on the load balancer's own AWS address
# (terraform output site_url), which also becomes LMS_BASE_URL and CORS_ORIGINS.
domain_name = ""
create_dns  = false

# ---- network
enable_nat_gateway = false

# ---- API
# image_tag and api_desired_count are written to image.auto.tfvars by scripts/deploy-api.sh;
# until the first deploy the defaults apply (tag "latest", 0 tasks)
api_task_cpu                           = 512
api_task_memory                        = 1024
api_use_fargate_spot                   = true
api_deployment_minimum_healthy_percent = 0
api_deployment_maximum_percent         = 100
log_retention_days                     = 7

# plain settings from .env.example; secrets go through scripts/set-secrets.sh
app_environment = {
  BOOTSTRAP_EMAIL     = "john@gmail.com"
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

# ---- database: Atlas M0 (free) or a dev Mongo; the URI goes in the secret
mongodb_mode = "external"

# ---- AI: off in dev; the app falls back to rules
ai_enabled = false

# ---- operations
alert_email         = ""
monthly_budget_usd  = 60
efs_backups         = false
deletion_protection = false

# ---- GitHub Actions: the repository whose workflow builds and publishes this environment
github_repository = "jagadeeshwarizprox/LMS"
# GitHub sends this repository's OIDC subject with its numeric ids
# (repo:jagadeeshwarizprox@293755240/LMS@1358991860:environment:<env>); not secrets
github_owner_id      = "293755240"
github_repository_id = "1358991860"
