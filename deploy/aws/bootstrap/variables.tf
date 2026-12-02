variable "project" {
  description = "Short project name used in resource names (lowercase, letters, digits, hyphens)."
  type        = string
  default     = "zacademy"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,20}$", var.project))
    error_message = "project must be lowercase letters, digits and hyphens, 2 to 21 characters."
  }
}

variable "region" {
  description = "AWS region that holds the state bucket and lock table."
  type        = string
  default     = "ap-south-1"
}

variable "create_github_oidc_provider" {
  description = "Create the account's GitHub Actions OIDC provider (false if one already exists)."
  type        = bool
  default     = true
}
