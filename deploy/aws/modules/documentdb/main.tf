# Amazon DocumentDB: the all-AWS alternative to MongoDB Atlas (see docs/02-architecture.md
# for the trade-off). MongoDB 5.0 API compatible, inside the VPC, reachable from the
# API task only.
#
# Two things the application needs when this is used (both documented, neither is
# business logic):
#   1. the connection string must carry  tls=true&retryWrites=false
#   2. the JVM must trust Amazon's RDS/DocumentDB certificate bundle (a Dockerfile step)

resource "aws_docdb_subnet_group" "this" {
  name       = "${var.name_prefix}-docdb"
  subnet_ids = var.subnet_ids

  tags = { Name = "${var.name_prefix}-docdb" }
}

resource "aws_security_group" "docdb" {
  name        = "${var.name_prefix}-docdb"
  description = "DocumentDB: 27017 from the API task only"
  vpc_id      = var.vpc_id

  tags = { Name = "${var.name_prefix}-docdb" }
}

resource "aws_vpc_security_group_ingress_rule" "from_api" {
  security_group_id            = aws_security_group.docdb.id
  description                  = "MongoDB wire protocol from the API"
  from_port                    = 27017
  to_port                      = 27017
  ip_protocol                  = "tcp"
  referenced_security_group_id = var.api_security_group_id
}

resource "aws_docdb_cluster_parameter_group" "this" {
  family = "docdb5.0"
  name   = "${var.name_prefix}-docdb"

  parameter {
    name  = "tls"
    value = "enabled"
  }

  parameter {
    name  = "audit_logs"
    value = "enabled"
  }
}

resource "aws_docdb_cluster" "this" {
  cluster_identifier              = "${var.name_prefix}-docdb"
  engine                          = "docdb"
  engine_version                  = "5.0.0"
  master_username                 = var.master_username
  master_password                 = var.master_password
  db_subnet_group_name            = aws_docdb_subnet_group.this.name
  vpc_security_group_ids          = [aws_security_group.docdb.id]
  db_cluster_parameter_group_name = aws_docdb_cluster_parameter_group.this.name
  storage_encrypted               = true
  backup_retention_period         = var.backup_retention_days
  preferred_backup_window         = "20:00-21:00" # 01:30-02:30 IST, before the nightly LMS jobs
  deletion_protection             = var.deletion_protection
  skip_final_snapshot             = !var.deletion_protection
  final_snapshot_identifier       = var.deletion_protection ? "${var.name_prefix}-docdb-final" : null
  enabled_cloudwatch_logs_exports = ["audit"]
  apply_immediately               = !var.deletion_protection

  tags = { Name = "${var.name_prefix}-docdb" }
}

resource "aws_docdb_cluster_instance" "this" {
  count = var.instance_count

  identifier         = "${var.name_prefix}-docdb-${count.index + 1}"
  cluster_identifier = aws_docdb_cluster.this.id
  instance_class     = var.instance_class

  tags = { Name = "${var.name_prefix}-docdb-${count.index + 1}" }
}
