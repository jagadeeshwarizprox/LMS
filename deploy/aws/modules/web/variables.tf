variable "name_prefix" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "app_subnet_ids" {
  type = list(string)
}

variable "assign_public_ip" {
  type = bool
}

variable "cluster_arn" {
  type = string
}

variable "alb_security_group_id" {
  type = string
}

variable "target_group_arn" {
  type = string
}

variable "execution_role_arn" {
  description = "The API's execution role: pulls from ECR and writes logs, which is all the site needs."
  type        = string
}

variable "image_tag" {
  type    = string
  default = "latest"
}

variable "desired_count" {
  description = "0 until the first site image is pushed."
  type        = number
  default     = 0
}

variable "cpu_architecture" {
  type    = string
  default = "X86_64"
}

variable "use_fargate_spot" {
  type    = bool
  default = false
}

variable "log_retention_days" {
  type    = number
  default = 30
}

variable "ecr_force_delete" {
  type    = bool
  default = false
}
