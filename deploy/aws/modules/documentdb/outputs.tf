output "endpoint" {
  value = aws_docdb_cluster.this.endpoint
}

output "port" {
  value = aws_docdb_cluster.this.port
}

output "connection_string_template" {
  description = "Fill in the password, then store the result as MONGODB_URI in the secret."
  value       = "mongodb://${var.master_username}:<PASSWORD>@${aws_docdb_cluster.this.endpoint}:${aws_docdb_cluster.this.port}/pib_lms?tls=true&replicaSet=rs0&readPreference=secondaryPreferred&retryWrites=false&maxPoolSize=100&minPoolSize=10"
}

output "security_group_id" {
  value = aws_security_group.docdb.id
}
