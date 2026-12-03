# The role GitHub Actions assumes to publish one environment.
#
# It can push images to this environment's ECR repositories and, when the site is on
# S3 + CloudFront, write that bucket and invalidate that distribution. Nothing else: it cannot touch
# Terraform state, ECS, IAM, secrets or any other environment, so every infrastructure
# change (including which image runs) still goes through a plan someone approves.
#
# Trust is limited to jobs in one repository that run in the GitHub environment of the
# same name (the workflow's `environment:`), so a prod reviewer rule in GitHub gates prod.

data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

locals {
  # GitHub sends the subject either as repo:<owner>/<repo>:environment:<env>, or (newer
  # repositories) with the immutable ids: repo:<owner>@<owner_id>/<repo>@<repo_id>:environment:<env>.
  # Both are accepted, each matched exactly; no wildcard, so no other account can match.
  owner = split("/", var.github_repository)[0]
  repo  = split("/", var.github_repository)[1]
  subjects = concat(
    ["repo:${var.github_repository}:environment:${var.github_environment}"],
    var.github_owner_id != "" && var.github_repository_id != "" ? [
      "repo:${local.owner}@${var.github_owner_id}/${local.repo}@${var.github_repository_id}:environment:${var.github_environment}"
    ] : []
  )
}

resource "aws_iam_role" "ci" {
  name                 = "${var.name_prefix}-github-ci"
  max_session_duration = 3600

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = data.aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = local.subjects
        }
      }
    }]
  })
}

locals {
  # the site is either files in a bucket behind CloudFront, or an image in its own ECR
  # repository; only the parts that exist get a statement
  site_on_s3 = var.web_bucket_arn != ""

  statements = concat(
    [
      {
        Sid      = "EcrLogin"
        Effect   = "Allow"
        Action   = ["ecr:GetAuthorizationToken"]
        Resource = "*"
      },
      {
        Sid    = "EcrPush"
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer",
          "ecr:InitiateLayerUpload", "ecr:UploadLayerPart", "ecr:CompleteLayerUpload",
          "ecr:PutImage", "ecr:DescribeImages"
        ]
        Resource = var.ecr_repository_arns
      }
    ],
    local.site_on_s3 ? [
      {
        Sid      = "WebBucketList"
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = var.web_bucket_arn
      },
      {
        Sid      = "WebBucketObjects"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "${var.web_bucket_arn}/*"
      },
      {
        Sid      = "Invalidate"
        Effect   = "Allow"
        Action   = ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation"]
        Resource = var.distribution_arn
      }
    ] : []
  )
}

resource "aws_iam_role_policy" "publish" {
  name = "publish"
  role = aws_iam_role.ci.id

  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = local.statements
  })
}
