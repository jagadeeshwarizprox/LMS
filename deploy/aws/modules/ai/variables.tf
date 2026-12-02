variable "name_prefix" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "subnet_id" {
  description = "Subnet for the instance (private with NAT, public without)."
  type        = string
}

variable "assign_public_ip" {
  description = "true only when there is no NAT gateway; the security group still allows no inbound from the internet."
  type        = bool
  default     = false
}

variable "api_security_group_id" {
  type = string
}

variable "instance_type" {
  description = "g4dn.xlarge (GPU, llama3.1 8B in seconds) for prod; a CPU type only for small models or tests."
  type        = string
  default     = "g4dn.xlarge"
}

variable "model" {
  description = "Ollama model to pull; must match OLLAMA_MODEL on the API."
  type        = string
  default     = "llama3.1"
}

variable "root_volume_gb" {
  type    = number
  default = 100
}

variable "ami_id" {
  description = "Override the AMI (empty = Amazon's current AL2023 or Deep Learning Base AMI by instance family)."
  type        = string
  default     = ""
}
