# ---------------------------------------------------------------- identity
variable "project" {
  description = "Short project name used in every resource name."
  type        = string
  default     = "zacademy"
}

variable "environment" {
  description = "dev, test or prod."
  type        = string

  validation {
    condition     = contains(["dev", "test", "prod"], var.environment)
    error_message = "environment must be dev, test or prod."
  }
}

variable "region" {
  type    = string
  default = "ap-south-1"
}

# ---------------------------------------------------------------- domain
variable "domain_name" {
  description = "Public site hostname, e.g. lms.example.com. Empty = no domain: no CloudFront, certificates or DNS; the LMS answers on the load balancer's own AWS address over HTTP."
  type        = string
  default     = ""
}

variable "api_domain_name" {
  description = "Hostname for the API load balancer. Empty: api.<domain_name>."
  type        = string
  default     = ""
}

variable "create_dns" {
  description = "true: the domain is in Route 53 in this account and records are created automatically. false: you create CNAMEs yourself from the outputs."
  type        = bool
  default     = true
}

variable "hosted_zone_name" {
  description = "Route 53 hosted zone that contains domain_name, e.g. example.com. Used when create_dns is true."
  type        = string
  default     = ""
}

# ---------------------------------------------------------------- network
variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
}

variable "enable_nat_gateway" {
  description = "Private subnets with a NAT gateway (prod/test). false in dev saves about 35 USD a month."
  type        = bool
  default     = true
}

# ---------------------------------------------------------------- API sizing
variable "image_tag" {
  description = "ECR image tag to run; scripts/deploy-api.sh passes the git sha."
  type        = string
  default     = "latest"
}

variable "api_desired_count" {
  description = "0 until the first image is pushed; scripts/deploy-api.sh sets 1 in image.auto.tfvars."
  type        = number
  default     = 0
}

variable "api_task_cpu" {
  type    = number
  default = 1024
}

variable "api_task_memory" {
  type    = number
  default = 2048
}

variable "api_cpu_architecture" {
  type    = string
  default = "X86_64"
}

variable "api_use_fargate_spot" {
  type    = bool
  default = false
}

variable "api_deployment_minimum_healthy_percent" {
  type    = number
  default = 100
}

variable "api_deployment_maximum_percent" {
  type    = number
  default = 200
}

variable "app_environment" {
  description = "Plain (non-secret) environment variables for the API: MAIL_*, SMTP_*, VIDEO_PROVIDER, BOOTSTRAP_EMAIL, ... See .env.example in the LMS repo."
  type        = map(string)
  default     = {}
}

variable "log_retention_days" {
  type    = number
  default = 30
}

# ---------------------------------------------------------------- database
variable "mongodb_mode" {
  description = "external: MongoDB Atlas or any URI you provide (recommended). documentdb: Amazon DocumentDB in this VPC."
  type        = string
  default     = "external"

  validation {
    condition     = contains(["external", "documentdb"], var.mongodb_mode)
    error_message = "mongodb_mode must be external or documentdb."
  }
}

variable "docdb_instance_class" {
  type    = string
  default = "db.t4g.medium"
}

variable "docdb_instance_count" {
  type    = number
  default = 1
}

variable "docdb_master_password" {
  description = "Only for mongodb_mode = documentdb. Pass as TF_VAR_docdb_master_password; never write it in a file."
  type        = string
  default     = ""
  sensitive   = true
}

# ---------------------------------------------------------------- AI
variable "ai_enabled" {
  description = "Create the Ollama instance and switch the API's AI features on."
  type        = bool
  default     = false
}

variable "ai_instance_type" {
  type    = string
  default = "g4dn.xlarge"
}

variable "ai_model" {
  type    = string
  default = "llama3.1"
}

variable "ai_ami_id" {
  description = "Override the Ollama instance AMI. Empty: Amazon's current AL2023 (CPU) or Deep Learning Base GPU AMI."
  type        = string
  default     = ""
}

# ---------------------------------------------------------------- operations
variable "alert_email" {
  description = "Receives CloudWatch alarms and budget mails."
  type        = string
  default     = ""
}

variable "monthly_budget_usd" {
  type    = number
  default = 0
}

variable "efs_backups" {
  type    = bool
  default = true
}

variable "deletion_protection" {
  description = "Protect the load balancer (and DocumentDB) from destroy. true in prod."
  type        = bool
  default     = false
}

variable "cloudfront_price_class" {
  type    = string
  default = "PriceClass_200"
}

variable "web_acl_arn" {
  description = "Optional AWS WAF (CloudFront scope) web ACL to put in front of the site and API."
  type        = string
  default     = ""
}

variable "github_repository" {
  description = "owner/name of the GitHub repository allowed to publish this environment; empty = no CI role."
  type        = string
  default     = ""
}

variable "web_image_tag" {
  description = "Site image tag when the site runs as a container (no domain); written to image.auto.tfvars by roll-api.ps1."
  type        = string
  default     = "latest"
}

variable "web_desired_count" {
  description = "0 until the first site image is pushed."
  type        = number
  default     = 0
}

variable "github_owner_id" {
  description = "Numeric GitHub id of the repository owner (GitHub's id-based OIDC subject). Not a secret."
  type        = string
  default     = ""
}

variable "github_repository_id" {
  description = "Numeric GitHub id of the repository. Not a secret."
  type        = string
  default     = ""
}
