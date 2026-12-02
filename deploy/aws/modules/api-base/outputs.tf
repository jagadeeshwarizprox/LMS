output "security_group_id" {
  value = aws_security_group.api.id
}

output "execution_role_arn" {
  value = aws_iam_role.execution.arn
}

output "task_role_arn" {
  value = aws_iam_role.task.arn
}

output "task_role_name" {
  value = aws_iam_role.task.name
}

output "secret_arn" {
  value = aws_secretsmanager_secret.api.arn
}

output "secret_name" {
  value = aws_secretsmanager_secret.api.name
}
