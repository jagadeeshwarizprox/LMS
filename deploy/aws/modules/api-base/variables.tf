variable "name_prefix" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "secret_recovery_days" {
  description = "Days a deleted secret can be recovered. 0 deletes immediately (dev only)."
  type        = number
  default     = 7
}

variable "allow_ses_send" {
  description = "Grant the task ses:SendEmail (only if mail is moved to Amazon SES later)."
  type        = bool
  default     = false
}
