output "connection_string_srv" {
  description = "mongodb+srv://... without credentials. Add the user, password and database to build MONGODB_URI."
  value       = mongodbatlas_advanced_cluster.this.connection_strings[0].standard_srv
}

output "mongodb_uri_template" {
  description = "Fill in <PASSWORD> and store as MONGODB_URI with scripts/set-secrets.sh."
  value       = replace(mongodbatlas_advanced_cluster.this.connection_strings[0].standard_srv, "mongodb+srv://", "mongodb+srv://${var.db_username}:<PASSWORD>@")
}

output "project_id" {
  value = mongodbatlas_project.this.id
}
