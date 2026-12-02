environment   = "test"
atlas_org_id  = "REPLACE_WITH_ATLAS_ORG_ID"
instance_size = "M2"
# terraform -chdir=../envs/test output -raw nat_public_ip
allowed_cidrs = ["203.0.113.10/32"]
