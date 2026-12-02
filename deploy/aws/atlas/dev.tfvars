environment   = "dev"
atlas_org_id  = "REPLACE_WITH_ATLAS_ORG_ID"
instance_size = "M0"
# dev runs without NAT, so its outbound IP changes; a strong password and TLS are the guard
allowed_cidrs = ["0.0.0.0/0"]
