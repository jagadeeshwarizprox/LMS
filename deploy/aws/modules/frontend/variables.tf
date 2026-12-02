variable "name_prefix" {
  type = string
}

variable "domain_name" {
  description = "Public hostname of the LMS, e.g. lms.example.com."
  type        = string
}

variable "api_domain_name" {
  description = "Hostname of the API load balancer, e.g. api.lms.example.com. CloudFront forwards /api/* here over HTTPS."
  type        = string
}

variable "create_dns" {
  description = "Create Route 53 records and validate the certificate automatically. false when the domain is managed elsewhere."
  type        = bool
}

variable "hosted_zone_id" {
  description = "Route 53 hosted zone id (required when create_dns is true)."
  type        = string
  default     = ""
}

variable "price_class" {
  description = "PriceClass_200 covers India, Asia, Europe and the Americas; PriceClass_All adds the rest."
  type        = string
  default     = "PriceClass_200"
}

variable "api_origin_read_timeout" {
  description = "Seconds CloudFront waits for the API to answer. 60 needs no quota; up to 120 after a quota request."
  type        = number
  default     = 60
}

variable "web_acl_arn" {
  description = "Optional AWS WAF web ACL ARN (must be a CLOUDFRONT scope ACL in us-east-1). Empty for none."
  type        = string
  default     = ""
}
