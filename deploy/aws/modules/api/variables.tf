variable "name_prefix" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "public_subnet_ids" {
  description = "Where the load balancer lives."
  type        = list(string)
}

variable "app_subnet_ids" {
  description = "Where the API task runs (private with NAT, public without)."
  type        = list(string)
}

variable "assign_public_ip" {
  description = "true only when there is no NAT gateway (dev)."
  type        = bool
}

variable "api_security_group_id" {
  type = string
}

variable "execution_role_arn" {
  type = string
}

variable "task_role_arn" {
  type = string
}

variable "secret_arn" {
  description = "Secrets Manager secret holding JWT_SECRET, MONGODB_URI, BOOTSTRAP_PASSWORD, SMTP_PASSWORD, CF_STREAM_PRIVATE_KEY as JSON keys."
  type        = string
}

variable "efs_file_system_id" {
  type = string
}

variable "efs_access_point_id" {
  type = string
}

variable "domain_name" {
  description = "Public site hostname; becomes LMS_BASE_URL and CORS_ORIGINS."
  type        = string
}

variable "api_domain_name" {
  description = "Hostname of the load balancer, e.g. api.lms.example.com."
  type        = string
}

variable "create_dns" {
  type = bool
}

variable "hosted_zone_id" {
  type    = string
  default = ""
}

variable "image_tag" {
  description = "Tag of the image in ECR to run. scripts/deploy-api.sh pushes git-sha tags."
  type        = string
  default     = "latest"
}

variable "desired_count" {
  description = "Number of API tasks. Keep at 1 (the app assumes one instance). 0 before the first image is pushed."
  type        = number
  default     = 1

  validation {
    condition     = var.desired_count >= 0 && var.desired_count <= 1
    error_message = "The LMS assumes one API instance (local files, in-memory state, nightly jobs). desired_count must be 0 or 1."
  }
}

variable "task_cpu" {
  description = "Fargate CPU units: 1024 = 1 vCPU."
  type        = number
  default     = 1024
}

variable "task_memory" {
  description = "Fargate memory in MiB. The JVM heap is 75% of this (JAVA_OPTS)."
  type        = number
  default     = 2048
}

variable "cpu_architecture" {
  description = "X86_64 or ARM64 (ARM is about 20% cheaper; the image must be built for linux/arm64)."
  type        = string
  default     = "X86_64"

  validation {
    condition     = contains(["X86_64", "ARM64"], var.cpu_architecture)
    error_message = "cpu_architecture must be X86_64 or ARM64."
  }
}

variable "java_opts" {
  type    = string
  default = "-XX:MaxRAMPercentage=75 -XX:InitialRAMPercentage=50 -XX:+UseG1GC -XX:MaxGCPauseMillis=200 -XX:+ExitOnOutOfMemoryError"
}

variable "tomcat_max_threads" {
  type    = number
  default = 200
}

variable "use_fargate_spot" {
  description = "Run on Fargate Spot (up to 70% cheaper, can be interrupted). dev/test only."
  type        = bool
  default     = false
}

variable "deployment_minimum_healthy_percent" {
  description = "100 with maximum 200: a new task starts before the old one stops (about a minute with two tasks). 0 with maximum 100: never two tasks, about a minute of downtime per deploy."
  type        = number
  default     = 100
}

variable "deployment_maximum_percent" {
  type    = number
  default = 200
}

variable "ollama_url" {
  description = "Base URL of the Ollama instance, e.g. http://10.20.10.5:11434. Empty disables AI (AI_ENABLED=false)."
  type        = string
  default     = ""
}

variable "ollama_model" {
  type    = string
  default = "llama3.1"
}

variable "app_environment" {
  description = "Extra plain environment variables for the API (MAIL_*, SMTP_HOST, VIDEO_PROVIDER, BOOTSTRAP_EMAIL, ...). Never put secrets here."
  type        = map(string)
  default     = {}
}

variable "log_retention_days" {
  type    = number
  default = 30
}

variable "container_insights" {
  type    = bool
  default = true
}

variable "deletion_protection" {
  description = "Protect the load balancer from terraform destroy (prod)."
  type        = bool
  default     = false
}

variable "ecr_force_delete" {
  description = "Allow terraform destroy to delete the repository with images in it (dev/test)."
  type        = bool
  default     = false
}

variable "web_enabled" {
  description = "Create the target group and routing for the site container (used when there is no domain and no CloudFront)."
  type        = bool
  default     = false
}
