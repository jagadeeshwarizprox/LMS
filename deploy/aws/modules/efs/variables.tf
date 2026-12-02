variable "name_prefix" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "subnet_ids" {
  description = "Subnets the API task runs in; one mount target per subnet."
  type        = list(string)
}

variable "api_security_group_id" {
  description = "Security group of the API task, the only client allowed on NFS."
  type        = string
}

variable "api_task_role_arn" {
  description = "IAM role of the API task, the only principal allowed to mount."
  type        = string
}

variable "enable_backups" {
  description = "Daily AWS Backup of the file system (35-day retention, the EFS default plan)."
  type        = bool
  default     = true
}
