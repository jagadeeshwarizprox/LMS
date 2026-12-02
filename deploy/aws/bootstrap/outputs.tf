output "state_bucket" {
  description = "Put this in envs/<env>/backend.tf as the bucket."
  value       = aws_s3_bucket.state.bucket
}

output "lock_table" {
  description = "Put this in envs/<env>/backend.tf as dynamodb_table."
  value       = aws_dynamodb_table.lock.name
}

output "region" {
  value = var.region
}

output "github_oidc_provider_arn" {
  value = var.create_github_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : ""
}
