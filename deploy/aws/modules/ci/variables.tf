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

variable "ecr_repository_arns" {
  description = "The API's repository and, without CloudFront, the site's."
  type        = list(string)
}

variable "web_bucket_arn" {
  description = "Empty when the site runs as a container instead of S3 + CloudFront."
  type        = string
  default     = ""
}

variable "distribution_arn" {
  type    = string
  default = ""
}

variable "github_owner_id" {
  description = "Numeric id of the repository owner, for GitHub's id-based OIDC subject. Empty = classic subject only."
  type        = string
  default     = ""
}

variable "github_repository_id" {
  description = "Numeric id of the repository, for GitHub's id-based OIDC subject."
  type        = string
  default     = ""
}
