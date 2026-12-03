# API: the Spring Boot container on ECS Fargate behind an application load balancer.
#
# One task (the LMS assumes a single API instance: local files, in-memory state,
# nightly jobs). The image is the existing backend/Dockerfile, pushed to ECR by
# scripts/deploy-api.sh. Every setting from .env.example is either an environment
# variable here or a key in the Secrets Manager secret.

data "aws_region" "current" {}

# ---------------------------------------------------------------- image registry
resource "aws_ecr_repository" "api" {
  name = "${var.name_prefix}-api"
  # a tag, once pushed, can never point at different contents: the image a plan approved
  # is the image that runs, even after a task restart, whoever can push to this repository
  image_tag_mutability = "IMMUTABLE"
  force_delete         = var.ecr_force_delete

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "AES256"
  }
}

resource "aws_ecr_lifecycle_policy" "api" {
  repository = aws_ecr_repository.api.name

  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Keep the last 15 images"
        selection = {
          tagStatus   = "any"
          countType   = "imageCountMoreThan"
          countNumber = 15
        }
        action = { type = "expire" }
      }
    ]
  })
}

# ---------------------------------------------------------------- logs
resource "aws_cloudwatch_log_group" "api" {
  name              = "/lms/${var.name_prefix}/api"
  retention_in_days = var.log_retention_days
}

# ---------------------------------------------------------------- load balancer
resource "aws_security_group" "alb" {
  name        = "${var.name_prefix}-alb"
  description = "Public HTTPS in, API out"
  vpc_id      = var.vpc_id

  tags = { Name = "${var.name_prefix}-alb" }
}

# Two shapes. With a domain: HTTPS with an ACM certificate, port 80 redirects to it, and
# CloudFront (modules/frontend) serves the site. Without one (dev, for now): plain HTTP on
# the load balancer's own AWS hostname, /api/* to the API and everything else to the web
# container (modules/web). No certificate is possible without a domain you own.
locals {
  https = var.domain_name != ""
}

resource "aws_vpc_security_group_ingress_rule" "alb_https" {
  count = local.https ? 1 : 0

  security_group_id = aws_security_group.alb.id
  description       = "HTTPS"
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
  cidr_ipv4         = "0.0.0.0/0"
}

resource "aws_vpc_security_group_ingress_rule" "alb_http" {
  security_group_id = aws_security_group.alb.id
  description       = local.https ? "HTTP, redirected to HTTPS" : "HTTP"
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
  cidr_ipv4         = "0.0.0.0/0"
}

resource "aws_vpc_security_group_egress_rule" "alb_to_api" {
  security_group_id            = aws_security_group.alb.id
  description                  = "To the API task"
  from_port                    = 8080
  to_port                      = 8080
  ip_protocol                  = "tcp"
  referenced_security_group_id = var.api_security_group_id
}

# the API accepts 8080 from the load balancer and nothing else
resource "aws_vpc_security_group_ingress_rule" "api_from_alb" {
  security_group_id            = var.api_security_group_id
  description                  = "HTTP from the load balancer"
  from_port                    = 8080
  to_port                      = 8080
  ip_protocol                  = "tcp"
  referenced_security_group_id = aws_security_group.alb.id
}

resource "aws_lb" "api" {
  name               = substr("${var.name_prefix}-api", 0, 32)
  load_balancer_type = "application"
  internal           = false
  security_groups    = [aws_security_group.alb.id]
  subnets            = var.public_subnet_ids

  # a 500 MB recording on a slow uplink takes longer than the 60 s default
  idle_timeout               = 600
  drop_invalid_header_fields = true
  enable_deletion_protection = var.deletion_protection

  tags = { Name = "${var.name_prefix}-api" }
}

resource "aws_lb_target_group" "api" {
  name        = substr("${var.name_prefix}-api", 0, 32)
  port        = 8080
  protocol    = "HTTP"
  target_type = "ip"
  vpc_id      = var.vpc_id

  deregistration_delay = 30

  health_check {
    path                = "/api/health"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  lifecycle {
    create_before_destroy = true
  }
}

# Only with no domain: the site container behind the same load balancer
resource "aws_lb_target_group" "web" {
  count = var.web_enabled ? 1 : 0

  name        = substr("${var.name_prefix}-web", 0, 32)
  port        = 8080
  protocol    = "HTTP"
  target_type = "ip"
  vpc_id      = var.vpc_id

  deregistration_delay = 15

  health_check {
    path                = "/"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  lifecycle {
    create_before_destroy = true
  }
}

# Regional certificate for the API hostname (the load balancer's own TLS)
resource "aws_acm_certificate" "api" {
  count = local.https ? 1 : 0

  domain_name       = var.api_domain_name
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }

  tags = { Name = "${var.name_prefix}-api" }
}

resource "aws_route53_record" "api_cert_validation" {
  for_each = var.create_dns && local.https ? {
    for dvo in aws_acm_certificate.api[0].domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      record = dvo.resource_record_value
      type   = dvo.resource_record_type
    }
  } : {}

  zone_id         = var.hosted_zone_id
  name            = each.value.name
  type            = each.value.type
  ttl             = 60
  records         = [each.value.record]
  allow_overwrite = true
}

resource "aws_acm_certificate_validation" "api" {
  count = var.create_dns && local.https ? 1 : 0

  certificate_arn         = aws_acm_certificate.api[0].arn
  validation_record_fqdns = [for r in aws_route53_record.api_cert_validation : r.fqdn]
}

resource "aws_lb_listener" "https" {
  count = local.https ? 1 : 0

  load_balancer_arn = aws_lb.api.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.create_dns ? aws_acm_certificate_validation.api[0].certificate_arn : aws_acm_certificate.api[0].arn

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }
}

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.api.arn
  port              = 80
  protocol          = "HTTP"

  # with a domain: redirect to HTTPS. Without: serve, the site by default
  default_action {
    type             = local.https ? "redirect" : "forward"
    target_group_arn = local.https ? null : (var.web_enabled ? aws_lb_target_group.web[0].arn : aws_lb_target_group.api.arn)

    dynamic "redirect" {
      for_each = local.https ? [1] : []
      content {
        port        = "443"
        protocol    = "HTTPS"
        status_code = "HTTP_301"
      }
    }
  }
}

# Without a domain, the API's paths go to the API and the rest falls to the site
resource "aws_lb_listener_rule" "api_paths" {
  count = !local.https && var.web_enabled ? 1 : 0

  listener_arn = aws_lb_listener.http.arn
  priority     = 10

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }

  condition {
    path_pattern {
      values = ["/api/*"]
    }
  }
}

resource "aws_route53_record" "api" {
  count = var.create_dns && local.https ? 1 : 0

  zone_id = var.hosted_zone_id
  name    = var.api_domain_name
  type    = "A"

  alias {
    name                   = aws_lb.api.dns_name
    zone_id                = aws_lb.api.zone_id
    evaluate_target_health = true
  }
}

# ---------------------------------------------------------------- ECS
resource "aws_ecs_cluster" "this" {
  name = "${var.name_prefix}-cluster"

  setting {
    name  = "containerInsights"
    value = var.container_insights ? "enabled" : "disabled"
  }
}

resource "aws_ecs_cluster_capacity_providers" "this" {
  cluster_name       = aws_ecs_cluster.this.name
  capacity_providers = ["FARGATE", "FARGATE_SPOT"]

  default_capacity_provider_strategy {
    capacity_provider = "FARGATE"
    weight            = 1
  }
}

locals {
  image = "${aws_ecr_repository.api.repository_url}:${var.image_tag}"

  # where people open the LMS: the domain, or the load balancer's own address
  site_url = local.https ? "https://${var.domain_name}" : "http://${aws_lb.api.dns_name}"

  # Plain settings. Secrets are below, never here.
  environment = merge(
    {
      PORT                    = "8080"
      FILES_PROVIDER          = "LOCAL"
      FILES_DIR               = "/data/files"
      JAVA_OPTS               = var.java_opts
      TOMCAT_MAX_THREADS      = tostring(var.tomcat_max_threads)
      TOMCAT_ACCEPT_COUNT     = "200"
      LMS_BASE_URL            = local.site_url
      CORS_ORIGINS            = local.site_url
      AI_ENABLED              = var.ollama_url != "" ? "true" : "false"
      OLLAMA_URL              = var.ollama_url != "" ? var.ollama_url : "http://localhost:11434"
      OLLAMA_MODEL            = var.ollama_model
      OLLAMA_TIMEOUT          = "20"
      FILES_MAX_BYTES         = "26214400"
      FILES_VIDEO_MAX_BYTES   = "524288000"
      UPLOAD_MAX_FILE_SIZE    = "520MB"
      UPLOAD_MAX_REQUEST_SIZE = "530MB"
    },
    var.app_environment
  )

  # Keys inside the one Secrets Manager secret, mapped to the variables the app reads
  secret_keys = ["JWT_SECRET", "MONGODB_URI", "BOOTSTRAP_PASSWORD", "SMTP_PASSWORD", "CF_STREAM_PRIVATE_KEY"]

  container = {
    name      = "api"
    image     = local.image
    essential = true

    portMappings = [{ containerPort = 8080, protocol = "tcp" }]

    environment = [for k, v in local.environment : { name = k, value = v }]

    secrets = [for k in local.secret_keys : {
      name      = k
      valueFrom = "${var.secret_arn}:${k}::"
    }]

    mountPoints = [{
      sourceVolume  = "files"
      containerPath = "/data/files"
      readOnly      = false
    }]

    ulimits = [{ name = "nofile", softLimit = 65535, hardLimit = 65535 }]

    healthCheck = {
      command     = ["CMD-SHELL", "curl -fs http://127.0.0.1:8080/api/health || exit 1"]
      interval    = 15
      timeout     = 5
      retries     = 5
      startPeriod = 90
    }

    # graceful shutdown finishes in-flight requests (20 s in application.yml)
    stopTimeout = 30

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.api.name
        "awslogs-region"        = data.aws_region.current.name
        "awslogs-stream-prefix" = "api"
      }
    }
  }
}

resource "aws_ecs_task_definition" "api" {
  family                   = "${var.name_prefix}-api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.task_cpu
  memory                   = var.task_memory
  execution_role_arn       = var.execution_role_arn
  task_role_arn            = var.task_role_arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = var.cpu_architecture
  }

  # multipart uploads spool to disk past 1 MB; 530 MB must fit beside the JVM
  ephemeral_storage {
    size_in_gib = 30
  }

  volume {
    name = "files"

    efs_volume_configuration {
      file_system_id     = var.efs_file_system_id
      transit_encryption = "ENABLED"
      root_directory     = "/"

      authorization_config {
        access_point_id = var.efs_access_point_id
        iam             = "ENABLED"
      }
    }
  }

  container_definitions = jsonencode([local.container])
}

resource "aws_ecs_service" "api" {
  name            = "${var.name_prefix}-api"
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.api.arn
  desired_count   = var.desired_count

  capacity_provider_strategy {
    capacity_provider = var.use_fargate_spot ? "FARGATE_SPOT" : "FARGATE"
    weight            = 1
  }

  platform_version                   = "LATEST"
  health_check_grace_period_seconds  = 120
  deployment_minimum_healthy_percent = var.deployment_minimum_healthy_percent
  deployment_maximum_percent         = var.deployment_maximum_percent
  enable_execute_command             = true
  propagate_tags                     = "SERVICE"

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.app_subnet_ids
    security_groups  = [var.api_security_group_id]
    assign_public_ip = var.assign_public_ip
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = 8080
  }

  depends_on = [aws_lb_listener.https, aws_lb_listener.http, aws_ecs_cluster_capacity_providers.this]
}
