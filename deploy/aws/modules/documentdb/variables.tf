variable "name_prefix" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "subnet_ids" {
  description = "Private subnets for the cluster (two AZs)."
  type        = list(string)
}

variable "api_security_group_id" {
  type = string
}

variable "master_username" {
  type    = string
  default = "lmsadmin"
}

variable "master_password" {
  description = "Set through TF_VAR_docdb_master_password in the shell, never in a file."
  type        = string
  sensitive   = true
}

variable "instance_class" {
  description = "db.t4g.medium is the smallest; db.r6g.large for 1,000 concurrent users."
  type        = string
  default     = "db.t4g.medium"
}

variable "instance_count" {
  type    = number
  default = 1
}

variable "backup_retention_days" {
  type    = number
  default = 7
}

variable "deletion_protection" {
  type    = bool
  default = true
}
