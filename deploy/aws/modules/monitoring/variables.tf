variable "name_prefix" {
  type = string
}

variable "environment" {
  description = "dev, test or prod; matches the Environment tag for the budget filter."
  type        = string
}

variable "alert_email" {
  description = "Address that receives alarms and budget mails. Empty: alarms exist but nobody is subscribed."
  type        = string
  default     = ""
}

variable "alb_arn_suffix" {
  type = string
}

variable "target_group_arn_suffix" {
  type = string
}

variable "cluster_name" {
  type = string
}

variable "service_name" {
  type = string
}

variable "log_group_name" {
  type = string
}

variable "ollama_instance_id" {
  description = "Instance id of the Ollama server; empty when AI is off."
  type        = string
  default     = ""
}

variable "monthly_budget_usd" {
  description = "Monthly cost ceiling for this environment; 0 disables the budget."
  type        = number
  default     = 0
}

variable "ollama_enabled" {
  description = "Whether the Ollama instance exists (ai_enabled); decides the alarm's count."
  type        = bool
  default     = false
}
