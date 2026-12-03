output "site_url" {
  description = "Where people open the LMS."
  value       = module.api.site_url
}

output "api_url" {
  description = "The API's own address (the same as site_url without a domain)."
  value       = local.use_domain ? "https://${local.api_domain_name}" : module.api.site_url
}

output "cloudfront_domain_name" {
  description = "CNAME target for domain_name when DNS is not in Route 53."
  value       = local.use_domain ? module.frontend[0].distribution_domain_name : ""
}

output "alb_dns_name" {
  description = "CNAME target for the API hostname when DNS is not in Route 53."
  value       = module.api.alb_dns_name
}

output "certificate_validation_records" {
  description = "Only when create_dns = false: CNAMEs to create at your DNS provider."
  value = {
    site = local.use_domain ? module.frontend[0].certificate_validation_records : []
    api  = module.api.certificate_validation_records
  }
}

output "web_bucket" {
  description = "Where scripts/deploy-frontend.sh uploads the build."
  value       = local.use_domain ? module.frontend[0].bucket_name : ""
}

output "cloudfront_distribution_id" {
  value = local.use_domain ? module.frontend[0].distribution_id : ""
}

output "web_ecr_repository_url" {
  description = "Where the site image goes when the site runs as a container (no domain)."
  value       = local.use_domain ? "" : module.web[0].ecr_repository_url
}

output "web_service_name" {
  value = local.use_domain ? "" : module.web[0].service_name
}

output "ecr_repository_url" {
  description = "Where scripts/deploy-api.sh pushes the image."
  value       = module.api.ecr_repository_url
}

output "ecs_cluster_name" {
  value = module.api.cluster_name
}

output "ecs_service_name" {
  value = module.api.service_name
}

output "api_secret_name" {
  description = "Secrets Manager secret that scripts/set-secrets.sh fills."
  value       = module.api_base.secret_name
}

output "api_log_group" {
  value = module.api.log_group_name
}

output "efs_file_system_id" {
  value = module.efs.file_system_id
}

output "nat_public_ip" {
  description = "Outbound IP of the API. Allow-list it in MongoDB Atlas (empty when NAT is off)."
  value       = module.network.nat_public_ip
}

output "ollama_url" {
  value = local.ollama_url
}

output "ollama_instance_id" {
  value = var.ai_enabled ? module.ai[0].instance_id : ""
}

output "documentdb_connection_template" {
  value     = var.mongodb_mode == "documentdb" ? module.documentdb[0].connection_string_template : ""
  sensitive = true
}

output "alerts_topic_arn" {
  value = module.monitoring.alerts_topic_arn
}

output "region" {
  value = var.region
}

output "environment" {
  value = var.environment
}

# ---- values for the GitHub environment of the same name (Settings → Environments → variables)
output "github_environment_variables" {
  description = "Copy these into the GitHub environment's variables (none of them is a secret)."
  value = {
    AWS_ROLE_ARN               = var.github_repository != "" ? module.ci[0].role_arn : ""
    AWS_REGION                 = var.region
    ECR_REPOSITORY_URL         = module.api.ecr_repository_url
    WEB_BUCKET                 = local.use_domain ? module.frontend[0].bucket_name : ""
    CLOUDFRONT_DISTRIBUTION_ID = local.use_domain ? module.frontend[0].distribution_id : ""
    WEB_ECR_REPOSITORY_URL     = local.use_domain ? "" : module.web[0].ecr_repository_url
    SITE_URL                   = module.api.site_url
    IMAGE_PLATFORM             = var.api_cpu_architecture == "ARM64" ? "linux/arm64" : "linux/amd64"
  }
}
