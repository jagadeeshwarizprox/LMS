output "alerts_topic_arn" {
  description = "Empty when alert_email is not set (no topic is created)."
  value       = local.alerts_enabled ? aws_sns_topic.alerts[0].arn : ""
}
