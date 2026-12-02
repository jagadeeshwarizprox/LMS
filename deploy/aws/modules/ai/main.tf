# AI: one EC2 instance running Ollama with the LMS model, reachable only from the
# API task on port 11434. This keeps the "private model, learner work never leaves
# the account" promise: no third-party AI API is called.
#
# llama3.1 (8B) answers a teach-back inside the API's 20 s timeout only on a GPU, so
# prod uses a g4dn.xlarge (16 GB T4). CPU instances work for a small model such as
# llama3.2:3b, or for dev where AI is usually left off (the app falls back to rules).
#
# No SSH key: operators use Session Manager (aws ssm start-session).

locals {
  gpu_families = ["g4dn", "g5", "g6", "g6e", "p3", "p4d"]
  is_gpu       = contains(local.gpu_families, split(".", var.instance_type)[0])
}

# Amazon's own AMIs, looked up by name so the id never has to be hardcoded.
# Only the one that applies is read, so a parameter missing in a region cannot
# break a plan that does not need it.
data "aws_ssm_parameter" "al2023" {
  count = var.ami_id == "" && !local.is_gpu ? 1 : 0

  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
}

# Deep Learning Base AMI: Amazon Linux 2023 with the NVIDIA driver already installed
data "aws_ssm_parameter" "dl_base" {
  count = var.ami_id == "" && local.is_gpu ? 1 : 0

  name = "/aws/service/deeplearning/ami/x86_64/base-oss-nvidia-driver-gpu-amazon-linux-2023/latest/ami-id"
}

locals {
  ami_id = var.ami_id != "" ? var.ami_id : (local.is_gpu ? data.aws_ssm_parameter.dl_base[0].value : data.aws_ssm_parameter.al2023[0].value)
}

# ---------------------------------------------------------------- identity
data "aws_iam_policy_document" "ec2_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "ollama" {
  name               = "${var.name_prefix}-ollama"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.ollama.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_role_policy_attachment" "cloudwatch_agent" {
  role       = aws_iam_role.ollama.name
  policy_arn = "arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy"
}

resource "aws_iam_instance_profile" "ollama" {
  name = "${var.name_prefix}-ollama"
  role = aws_iam_role.ollama.name
}

# ---------------------------------------------------------------- network
resource "aws_security_group" "ollama" {
  name        = "${var.name_prefix}-ollama"
  description = "Ollama: 11434 from the API task only"
  vpc_id      = var.vpc_id

  tags = { Name = "${var.name_prefix}-ollama" }
}

resource "aws_vpc_security_group_ingress_rule" "from_api" {
  security_group_id            = aws_security_group.ollama.id
  description                  = "Ollama API from the LMS API task"
  from_port                    = 11434
  to_port                      = 11434
  ip_protocol                  = "tcp"
  referenced_security_group_id = var.api_security_group_id
}

resource "aws_vpc_security_group_egress_rule" "all" {
  security_group_id = aws_security_group.ollama.id
  description       = "Model download, package updates, SSM"
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"
}

# ---------------------------------------------------------------- instance
resource "aws_instance" "ollama" {
  ami                         = local.ami_id
  instance_type               = var.instance_type
  subnet_id                   = var.subnet_id
  vpc_security_group_ids      = [aws_security_group.ollama.id]
  iam_instance_profile        = aws_iam_instance_profile.ollama.name
  associate_public_ip_address = var.assign_public_ip

  metadata_options {
    http_tokens   = "required" # IMDSv2 only
    http_endpoint = "enabled"
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.root_volume_gb
    encrypted             = true
    delete_on_termination = true
  }

  user_data = templatefile("${path.module}/user_data.sh.tftpl", {
    model = var.model
  })

  user_data_replace_on_change = true

  tags = { Name = "${var.name_prefix}-ollama" }

  lifecycle {
    # a newer "latest" AMI must not replace a working model server on its own
    ignore_changes = [ami]
  }
}
