output "bucket_name" {
  value = aws_s3_bucket.web.bucket
}

output "distribution_id" {
  value = aws_cloudfront_distribution.web.id
}

output "distribution_domain_name" {
  description = "CNAME target when DNS is managed outside Route 53."
  value       = aws_cloudfront_distribution.web.domain_name
}

output "certificate_validation_records" {
  description = "When create_dns is false: create these CNAME records at your DNS provider to validate the certificate."
  value = [
    for dvo in aws_acm_certificate.web.domain_validation_options : {
      name  = dvo.resource_record_name
      type  = dvo.resource_record_type
      value = dvo.resource_record_value
    }
  ]
}

output "bucket_arn" {
  value = aws_s3_bucket.web.arn
}

output "distribution_arn" {
  value = aws_cloudfront_distribution.web.arn
}
