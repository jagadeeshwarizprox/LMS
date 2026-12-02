output "file_system_id" {
  value = aws_efs_file_system.files.id
}

output "file_system_arn" {
  value = aws_efs_file_system.files.arn
}

output "access_point_id" {
  value = aws_efs_access_point.files.id
}

output "access_point_arn" {
  value = aws_efs_access_point.files.arn
}

output "security_group_id" {
  value = aws_security_group.efs.id
}

output "mount_target_ids" {
  value = aws_efs_mount_target.files[*].id
}
