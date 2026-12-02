# EFS: the disk behind FILES_DIR (/data/files). The API's LocalDiskStorage keeps
# working unchanged, recordings keep being range-streamed from a file, and the bytes
# outlive any container restart or redeploy. Mounted into the Fargate task over TLS,
# through an access point that pins the path and the owner.

resource "aws_efs_file_system" "files" {
  creation_token = "${var.name_prefix}-files"
  encrypted      = true

  # Elastic throughput: no burst credits to run out of when many learners stream
  # recordings at once; billed per GB read and written.
  throughput_mode = "elastic"

  # files not opened for 90 days move to the cheaper tier, and come back on first read
  lifecycle_policy {
    transition_to_ia = "AFTER_90_DAYS"
  }

  lifecycle_policy {
    transition_to_primary_storage_class = "AFTER_1_ACCESS"
  }

  tags = { Name = "${var.name_prefix}-files" }
}

resource "aws_efs_backup_policy" "files" {
  file_system_id = aws_efs_file_system.files.id

  backup_policy {
    status = var.enable_backups ? "ENABLED" : "DISABLED"
  }
}

resource "aws_security_group" "efs" {
  name        = "${var.name_prefix}-efs"
  description = "NFS from the API task only"
  vpc_id      = var.vpc_id

  tags = { Name = "${var.name_prefix}-efs" }
}

resource "aws_vpc_security_group_ingress_rule" "efs_from_api" {
  security_group_id            = aws_security_group.efs.id
  description                  = "NFS from the API"
  from_port                    = 2049
  to_port                      = 2049
  ip_protocol                  = "tcp"
  referenced_security_group_id = var.api_security_group_id
}

resource "aws_efs_mount_target" "files" {
  count = length(var.subnet_ids)

  file_system_id  = aws_efs_file_system.files.id
  subnet_id       = var.subnet_ids[count.index]
  security_groups = [aws_security_group.efs.id]
}

# The task sees only /lms-files on the file system, as uid/gid 1000
resource "aws_efs_access_point" "files" {
  file_system_id = aws_efs_file_system.files.id

  posix_user {
    uid = 1000
    gid = 1000
  }

  root_directory {
    path = "/lms-files"

    creation_info {
      owner_uid   = 1000
      owner_gid   = 1000
      permissions = "0775"
    }
  }

  tags = { Name = "${var.name_prefix}-files-ap" }
}

# IAM-authorised mounts only, and only through the access point
resource "aws_efs_file_system_policy" "files" {
  file_system_id = aws_efs_file_system.files.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AllowApiTaskThroughAccessPoint"
        Effect = "Allow"
        Principal = {
          AWS = var.api_task_role_arn
        }
        Action = [
          "elasticfilesystem:ClientMount",
          "elasticfilesystem:ClientWrite"
        ]
        Resource = aws_efs_file_system.files.arn
        Condition = {
          StringEquals = {
            "elasticfilesystem:AccessPointArn" = aws_efs_access_point.files.arn
          }
        }
      },
      {
        Sid       = "DenyUnencryptedTransport"
        Effect    = "Deny"
        Principal = { AWS = "*" }
        Action    = "*"
        Resource  = aws_efs_file_system.files.arn
        Condition = {
          Bool = { "aws:SecureTransport" = "false" }
        }
      }
    ]
  })
}
