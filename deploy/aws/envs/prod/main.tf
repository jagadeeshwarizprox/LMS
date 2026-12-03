# One LMS environment, assembled from the modules in ../../modules.
#
# dev, test and prod each have a copy of this file with their own backend.tf and
# terraform.tfvars; the three main.tf files are identical by design (diff them
# before changing one).

locals {
  name_prefix = "${var.project}-${var.environment}"
  # no domain (dev for now): no CloudFront, no certificates, no DNS. The site runs as a
  # container behind the load balancer and both are reached on its own AWS address.
  use_domain      = var.domain_name != ""
  api_domain_name = var.api_domain_name != "" ? var.api_domain_name : (local.use_domain ? "api.${var.domain_name}" : "")
  hosted_zone_id  = var.create_dns && local.use_domain ? data.aws_route53_zone.this[0].zone_id : ""
  ollama_url      = var.ai_enabled ? module.ai[0].ollama_url : ""
}

data "aws_route53_zone" "this" {
  count = var.create_dns && local.use_domain ? 1 : 0

  name         = var.hosted_zone_name
  private_zone = false
}

# ---------------------------------------------------------------- network
module "network" {
  source = "../../modules/network"

  name_prefix        = local.name_prefix
  region             = var.region
  vpc_cidr           = var.vpc_cidr
  enable_nat_gateway = var.enable_nat_gateway
}

# ---------------------------------------------------------------- API identity and perimeter
module "api_base" {
  source = "../../modules/api-base"

  name_prefix          = local.name_prefix
  vpc_id               = module.network.vpc_id
  secret_recovery_days = var.environment == "prod" ? 30 : 0
}

# ---------------------------------------------------------------- files (FILES_DIR)
module "efs" {
  source = "../../modules/efs"

  name_prefix           = local.name_prefix
  vpc_id                = module.network.vpc_id
  subnet_ids            = module.network.app_subnet_ids
  api_security_group_id = module.api_base.security_group_id
  api_task_role_arn     = module.api_base.task_role_arn
  enable_backups        = var.efs_backups
}

# ---------------------------------------------------------------- AI model server (optional)
module "ai" {
  source = "../../modules/ai"
  count  = var.ai_enabled ? 1 : 0

  name_prefix           = local.name_prefix
  vpc_id                = module.network.vpc_id
  subnet_id             = module.network.app_subnet_ids[0]
  assign_public_ip      = module.network.app_assign_public_ip
  api_security_group_id = module.api_base.security_group_id
  instance_type         = var.ai_instance_type
  model                 = var.ai_model
  ami_id                = var.ai_ami_id
}

# ---------------------------------------------------------------- database (optional, all-AWS alternative)
module "documentdb" {
  source = "../../modules/documentdb"
  count  = var.mongodb_mode == "documentdb" ? 1 : 0

  name_prefix           = local.name_prefix
  vpc_id                = module.network.vpc_id
  subnet_ids            = module.network.private_subnet_ids
  api_security_group_id = module.api_base.security_group_id
  master_password       = var.docdb_master_password
  instance_class        = var.docdb_instance_class
  instance_count        = var.docdb_instance_count
  deletion_protection   = var.deletion_protection
}

# ---------------------------------------------------------------- API on ECS Fargate
module "api" {
  source = "../../modules/api"

  name_prefix           = local.name_prefix
  vpc_id                = module.network.vpc_id
  public_subnet_ids     = module.network.public_subnet_ids
  app_subnet_ids        = module.network.app_subnet_ids
  assign_public_ip      = module.network.app_assign_public_ip
  api_security_group_id = module.api_base.security_group_id
  execution_role_arn    = module.api_base.execution_role_arn
  task_role_arn         = module.api_base.task_role_arn
  secret_arn            = module.api_base.secret_arn
  efs_file_system_id    = module.efs.file_system_id
  efs_access_point_id   = module.efs.access_point_id

  domain_name     = var.domain_name
  api_domain_name = local.api_domain_name
  create_dns      = var.create_dns
  hosted_zone_id  = local.hosted_zone_id

  image_tag                          = var.image_tag
  desired_count                      = var.api_desired_count
  task_cpu                           = var.api_task_cpu
  task_memory                        = var.api_task_memory
  cpu_architecture                   = var.api_cpu_architecture
  use_fargate_spot                   = var.api_use_fargate_spot
  deployment_minimum_healthy_percent = var.api_deployment_minimum_healthy_percent
  deployment_maximum_percent         = var.api_deployment_maximum_percent
  ollama_url                         = local.ollama_url
  ollama_model                       = var.ai_model
  app_environment                    = var.app_environment
  log_retention_days                 = var.log_retention_days
  deletion_protection                = var.deletion_protection
  ecr_force_delete                   = var.environment != "prod"
  web_enabled                        = !local.use_domain

  # the task must be able to mount before it starts
  depends_on = [module.efs]
}

# ---------------------------------------------------------------- frontend on S3 + CloudFront (with a domain)
module "frontend" {
  source = "../../modules/frontend"
  count  = local.use_domain ? 1 : 0

  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }

  name_prefix     = local.name_prefix
  domain_name     = var.domain_name
  api_domain_name = local.api_domain_name
  create_dns      = var.create_dns
  hosted_zone_id  = local.hosted_zone_id
  price_class     = var.cloudfront_price_class
  web_acl_arn     = var.web_acl_arn
}

# ---------------------------------------------------------------- frontend as a container (no domain)
module "web" {
  source = "../../modules/web"
  count  = local.use_domain ? 0 : 1

  name_prefix           = local.name_prefix
  vpc_id                = module.network.vpc_id
  app_subnet_ids        = module.network.app_subnet_ids
  assign_public_ip      = module.network.app_assign_public_ip
  cluster_arn           = module.api.cluster_arn
  alb_security_group_id = module.api.alb_security_group_id
  target_group_arn      = module.api.web_target_group_arn
  execution_role_arn    = module.api_base.execution_role_arn
  image_tag             = var.web_image_tag
  desired_count         = var.web_desired_count
  cpu_architecture      = var.api_cpu_architecture
  use_fargate_spot      = var.api_use_fargate_spot
  log_retention_days    = var.log_retention_days
  ecr_force_delete      = var.environment != "prod"
}

# ---------------------------------------------------------------- alarms and budget
module "monitoring" {
  source = "../../modules/monitoring"

  name_prefix             = local.name_prefix
  environment             = var.environment
  alert_email             = var.alert_email
  alb_arn_suffix          = module.api.alb_arn_suffix
  target_group_arn_suffix = module.api.target_group_arn_suffix
  cluster_name            = module.api.cluster_name
  service_name            = module.api.service_name
  log_group_name          = module.api.log_group_name
  ollama_enabled          = var.ai_enabled
  ollama_instance_id      = var.ai_enabled ? module.ai[0].instance_id : ""
  monthly_budget_usd      = var.monthly_budget_usd
}

# ---------------------------------------------------------------- GitHub Actions publishing role
# Only when github_repository is set. Builds run on GitHub; this role lets them push the
# image and the site for this environment and nothing more (see modules/ci).
module "ci" {
  source = "../../modules/ci"
  count  = var.github_repository != "" ? 1 : 0

  name_prefix          = local.name_prefix
  github_repository    = var.github_repository
  github_environment   = var.environment
  github_owner_id      = var.github_owner_id
  github_repository_id = var.github_repository_id
  ecr_repository_arns  = concat([module.api.ecr_repository_arn], local.use_domain ? [] : [module.web[0].ecr_repository_arn])
  web_bucket_arn       = local.use_domain ? module.frontend[0].bucket_arn : ""
  distribution_arn     = local.use_domain ? module.frontend[0].distribution_arn : ""
}
