# MongoDB Atlas on AWS (recommended database). A separate root so the main
# environments need no Atlas credentials, and so an account that already has an
# Atlas cluster can skip this entirely and just put its URI in the secret.
#
# One cluster per environment:
#   terraform init
#   terraform apply -var-file=dev.tfvars      (M0, free)
#   terraform apply -var-file=prod.tfvars     (M10, backups, allow-list = NAT IP)
#
# Credentials come from the shell, never from files:
#   export MONGODB_ATLAS_PUBLIC_KEY=...   MONGODB_ATLAS_PRIVATE_KEY=...
#   export TF_VAR_db_password=...

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    mongodbatlas = {
      source  = "mongodb/mongodbatlas"
      version = "~> 1.33"
    }
  }

  # same bucket as the AWS environments, its own key per environment (see backend.hcl.example)
  backend "s3" {}
}

provider "mongodbatlas" {}

locals {
  name = "${var.project}-${var.environment}"
  # M0/M2/M5 are shared ("tenant") tiers; M10 and above are dedicated
  shared_tier = contains(["M0", "M2", "M5"], var.instance_size)
}

resource "mongodbatlas_project" "this" {
  name   = local.name
  org_id = var.atlas_org_id
}

resource "mongodbatlas_advanced_cluster" "this" {
  project_id   = mongodbatlas_project.this.id
  name         = local.name
  cluster_type = "REPLICASET"

  # same major version as the mongo:7 image in docker-compose.yml
  mongo_db_major_version = "7.0"

  backup_enabled = local.shared_tier ? false : true

  replication_specs {
    region_configs {
      provider_name         = local.shared_tier ? "TENANT" : "AWS"
      backing_provider_name = local.shared_tier ? "AWS" : null
      region_name           = var.atlas_region
      priority              = 7

      electable_specs {
        instance_size = var.instance_size
        node_count    = local.shared_tier ? null : 3
      }
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "mongodbatlas_database_user" "lms" {
  project_id         = mongodbatlas_project.this.id
  username           = var.db_username
  password           = var.db_password
  auth_database_name = "admin"

  roles {
    role_name     = "readWrite"
    database_name = "pib_lms"
  }

  scopes {
    name = mongodbatlas_advanced_cluster.this.name
    type = "CLUSTER"
  }
}

# Who may connect: the environment's NAT IP, plus any operator addresses.
resource "mongodbatlas_project_ip_access_list" "allowed" {
  for_each = toset(var.allowed_cidrs)

  project_id = mongodbatlas_project.this.id
  cidr_block = each.value
  comment    = "${local.name} allow-list"
}
