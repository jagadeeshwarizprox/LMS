output "ecr_repository_url" {
  value = aws_ecr_repository.api.repository_url
}

output "cluster_name" {
  value = aws_ecs_cluster.this.name
}

output "service_name" {
  value = aws_ecs_service.api.name
}

output "task_definition_arn" {
  value = aws_ecs_task_definition.api.arn
}

output "alb_dns_name" {
  description = "CNAME target for the API hostname when DNS is managed outside Route 53."
  value       = aws_lb.api.dns_name
}

output "alb_arn_suffix" {
  value = aws_lb.api.arn_suffix
}

output "target_group_arn_suffix" {
  value = aws_lb_target_group.api.arn_suffix
}

output "alb_security_group_id" {
  value = aws_security_group.alb.id
}

output "log_group_name" {
  value = aws_cloudwatch_log_group.api.name
}

output "certificate_validation_records" {
  description = "When create_dns is false: CNAME records to create at your DNS provider for the API certificate."
  value = local.https ? [
    for dvo in aws_acm_certificate.api[0].domain_validation_options : {
      name  = dvo.resource_record_name
      type  = dvo.resource_record_type
      value = dvo.resource_record_value
    }
  ] : []
}

output "ecr_repository_arn" {
  value = aws_ecr_repository.api.arn
}

output "cluster_arn" {
  value = aws_ecs_cluster.this.arn
}

output "web_target_group_arn" {
  value = var.web_enabled ? aws_lb_target_group.web[0].arn : ""
}

output "site_url" {
  description = "Where people open the LMS: https://<domain>, or http://<load balancer address> without one."
  value       = local.site_url
}
