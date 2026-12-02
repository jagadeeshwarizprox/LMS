environment   = "prod"
atlas_org_id  = "REPLACE_WITH_ATLAS_ORG_ID"
instance_size = "M10"
# terraform -chdir=../envs/prod output -raw nat_public_ip, plus the office address if needed
allowed_cidrs = ["203.0.113.20/32"]
