variable "name_prefix" {
  description = "Prefix for resource names, e.g. zacademy-prod."
  type        = string
}

variable "region" {
  description = "AWS region (for the S3 gateway endpoint service name)."
  type        = string
}

variable "vpc_cidr" {
  description = "CIDR of the VPC. /16 gives room for /24 subnets."
  type        = string
  default     = "10.20.0.0/16"
}

variable "enable_nat_gateway" {
  description = "true: private subnets reach the internet through one NAT gateway and the API runs privately. false (dev): no NAT, the API runs in a public subnet with a public IP and no inbound rule."
  type        = bool
  default     = true
}
