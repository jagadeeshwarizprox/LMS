# Remote state for this environment. The bucket and table come from ../../bootstrap
# (terraform output). Each environment has its own key, so dev, test and prod never
# share state and cannot touch each other's resources.
terraform {
  backend "s3" {
    bucket         = "zacademy-tfstate-REPLACE_WITH_ACCOUNT_ID"
    key            = "lms/test/terraform.tfstate"
    region         = "ap-south-1"
    dynamodb_table = "zacademy-tfstate-lock"
    encrypt        = true
  }
}
