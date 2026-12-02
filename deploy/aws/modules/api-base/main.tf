# API base: the identity and the perimeter of the API task, created before anything
# that has to refer to them (EFS allows this security group; Ollama and DocumentDB
# allow this security group; the task definition uses these roles and this secret).
#
# Kept apart from the ECS service so there is no circular dependency between the
# task (which mounts EFS and points at Ollama) and the things that must trust the
# task first.

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

# ---------------------------------------------------------------- security group
resource "aws_security_group" "api" {
  name        = "${var.name_prefix}-api"
  description = "API task: HTTP from the load balancer only"
  vpc_id      = var.vpc_id

  tags = { Name = "${var.name_prefix}-api" }
}

resource "aws_vpc_security_group_egress_rule" "api_all" {
  security_group_id = aws_security_group.api.id
  description       = "Outbound: Mongo, SMTP, Ollama, EFS, content-sheet links"
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"
}

# ---------------------------------------------------------------- secret
# One secret, several keys. The task reads each key by name (see the api module).
# Terraform creates the container only; the values are written by scripts/set-secrets.sh
# and never pass through Terraform or its state.
resource "aws_secretsmanager_secret" "api" {
  name                    = "${var.name_prefix}/api"
  description             = "LMS API secrets: JWT_SECRET, MONGODB_URI, BOOTSTRAP_PASSWORD, SMTP_PASSWORD, CF_STREAM_PRIVATE_KEY"
  recovery_window_in_days = var.secret_recovery_days

  tags = { Name = "${var.name_prefix}-api" }
}

# ---------------------------------------------------------------- execution role
# What ECS itself needs to start the container: pull the image, write logs, read the secret.
data "aws_iam_policy_document" "ecs_tasks_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_iam_role" "execution" {
  name               = "${var.name_prefix}-api-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json
}

resource "aws_iam_role_policy_attachment" "execution_managed" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

data "aws_iam_policy_document" "execution_secrets" {
  statement {
    sid       = "ReadApiSecret"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.api.arn]
  }
}

resource "aws_iam_role_policy" "execution_secrets" {
  name   = "read-api-secret"
  role   = aws_iam_role.execution.id
  policy = data.aws_iam_policy_document.execution_secrets.json
}

# ---------------------------------------------------------------- task role
# What the running application may do. Today: mount its EFS files, and open an
# ECS Exec shell for an operator. Nothing else: the app talks to Mongo, SMTP and
# Ollama with its own credentials, not with AWS permissions.
resource "aws_iam_role" "task" {
  name               = "${var.name_prefix}-api-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json
}

data "aws_iam_policy_document" "task" {
  statement {
    sid = "EfsClient"
    actions = [
      "elasticfilesystem:ClientMount",
      "elasticfilesystem:ClientWrite"
    ]
    resources = ["arn:aws:elasticfilesystem:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:file-system/*"]
  }

  # ECS Exec (aws ecs execute-command): a shell inside the running task for diagnosis
  statement {
    sid = "EcsExec"
    actions = [
      "ssmmessages:CreateControlChannel",
      "ssmmessages:CreateDataChannel",
      "ssmmessages:OpenControlChannel",
      "ssmmessages:OpenDataChannel"
    ]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "task" {
  name   = "api-task"
  role   = aws_iam_role.task.id
  policy = data.aws_iam_policy_document.task.json
}

# Optional: let the app send mail through Amazon SES with the task's own identity
# (MAIL via SMTP credentials is the default; this is for a later SES integration).
resource "aws_iam_role_policy" "task_ses" {
  count = var.allow_ses_send ? 1 : 0

  name = "api-task-ses"
  role = aws_iam_role.task.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["ses:SendEmail", "ses:SendRawEmail"]
        Resource = "*"
      }
    ]
  })
}
