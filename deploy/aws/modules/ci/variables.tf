variable "name_prefix" {
  type = string
}

variable "github_repository" {
  description = "owner/name of the repository whose workflow publishes this environment."
  type        = string
}

variable "github_environment" {
  description = "GitHub environment name the workflow job runs in (dev, test or prod)."
  type        = string
}

variable "ecr_repository_arn" {
  type = string
}

variable "web_bucket_arn" {
  type = string
}

variable "distribution_arn" {
  type = string
}
