variable "project" {
  type    = string
  default = "zacademy"
}

variable "environment" {
  type = string
}

variable "atlas_org_id" {
  description = "Atlas organisation id (Organization settings in the Atlas UI)."
  type        = string
}

variable "atlas_region" {
  description = "Atlas spelling of the AWS region: AP_SOUTH_1 is Mumbai."
  type        = string
  default     = "AP_SOUTH_1"
}

variable "instance_size" {
  description = "M0 (free, dev), M2/M5 (shared, test), M10 or larger (dedicated, prod)."
  type        = string
  default     = "M10"
}

variable "db_username" {
  type    = string
  default = "lms"
}

variable "db_password" {
  description = "TF_VAR_db_password in the shell. Never in a file."
  type        = string
  sensitive   = true
}

variable "allowed_cidrs" {
  description = "CIDRs allowed to connect: the environment's NAT IP as /32 (terraform output nat_public_ip), plus operator addresses. 0.0.0.0/0 only for dev without NAT."
  type        = list(string)
}
