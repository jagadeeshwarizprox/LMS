# Monitoring: an SNS topic that emails the operator, and the alarms that matter for
# a single-instance LMS: the API is down, the API is erroring, the task is out of
# CPU or memory, the Ollama instance is unreachable.

# The topic and its email subscription exist only when alert_email is set. Without one,
# every alarm below is still created and still changes state (visible in the CloudWatch
# console), it just has no action to notify anyone.
locals {
  alerts_enabled = var.alert_email != ""
}

resource "aws_sns_topic" "alerts" {
  count = local.alerts_enabled ? 1 : 0

  name = "${var.name_prefix}-alerts"
}

resource "aws_sns_topic_subscription" "email" {
  count = local.alerts_enabled ? 1 : 0

  topic_arn = aws_sns_topic.alerts[0].arn
  protocol  = "email"
  endpoint  = var.alert_email
}

locals {
  actions = local.alerts_enabled ? [aws_sns_topic.alerts[0].arn] : []
}

# No healthy API task behind the load balancer for two minutes
resource "aws_cloudwatch_metric_alarm" "api_unhealthy" {
  alarm_name          = "${var.name_prefix}-api-no-healthy-task"
  alarm_description   = "The API has no healthy task; the LMS is down"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HealthyHostCount"
  statistic           = "Minimum"
  period              = 60
  evaluation_periods  = 2
  threshold           = 1
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = "breaching"

  dimensions = {
    LoadBalancer = var.alb_arn_suffix
    TargetGroup  = var.target_group_arn_suffix
  }

  alarm_actions = local.actions
  ok_actions    = local.actions
}

# The API answered 5xx more than 20 times in five minutes
resource "aws_cloudwatch_metric_alarm" "api_5xx" {
  alarm_name          = "${var.name_prefix}-api-5xx"
  alarm_description   = "The API is returning server errors"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HTTPCode_Target_5XX_Count"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 20
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    LoadBalancer = var.alb_arn_suffix
  }

  alarm_actions = local.actions
}

# Slow: p95 response time over 2 s for ten minutes
resource "aws_cloudwatch_metric_alarm" "api_slow" {
  alarm_name          = "${var.name_prefix}-api-slow"
  alarm_description   = "p95 response time above 2 seconds"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "TargetResponseTime"
  extended_statistic  = "p95"
  period              = 300
  evaluation_periods  = 2
  threshold           = 2
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    LoadBalancer = var.alb_arn_suffix
  }

  alarm_actions = local.actions
}

resource "aws_cloudwatch_metric_alarm" "api_cpu" {
  alarm_name          = "${var.name_prefix}-api-cpu-high"
  alarm_description   = "API task CPU above 85% for ten minutes"
  namespace           = "AWS/ECS"
  metric_name         = "CPUUtilization"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 2
  threshold           = 85
  comparison_operator = "GreaterThanThreshold"

  dimensions = {
    ClusterName = var.cluster_name
    ServiceName = var.service_name
  }

  alarm_actions = local.actions
}

resource "aws_cloudwatch_metric_alarm" "api_memory" {
  alarm_name          = "${var.name_prefix}-api-memory-high"
  alarm_description   = "API task memory above 85% for ten minutes (the JVM heap is 75% of the task)"
  namespace           = "AWS/ECS"
  metric_name         = "MemoryUtilization"
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 2
  threshold           = 85
  comparison_operator = "GreaterThanThreshold"

  dimensions = {
    ClusterName = var.cluster_name
    ServiceName = var.service_name
  }

  alarm_actions = local.actions
}

# Application errors in the log (Spring logs "ERROR" for unhandled exceptions)
resource "aws_cloudwatch_log_metric_filter" "api_errors" {
  name           = "${var.name_prefix}-api-error-lines"
  log_group_name = var.log_group_name
  pattern        = "ERROR"

  metric_transformation {
    name      = "ApiErrorLines"
    namespace = "LMS/${var.name_prefix}"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "api_error_lines" {
  alarm_name          = "${var.name_prefix}-api-error-lines"
  alarm_description   = "More than 10 ERROR log lines in five minutes"
  namespace           = "LMS/${var.name_prefix}"
  metric_name         = "ApiErrorLines"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 10
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"

  alarm_actions = local.actions
}

resource "aws_cloudwatch_metric_alarm" "ollama_down" {
  # decided by a plain setting: the instance id does not exist until apply, so counting on
  # it made the first plan of an environment with AI fail ("Invalid count argument")
  count = var.ollama_enabled ? 1 : 0

  alarm_name          = "${var.name_prefix}-ollama-unreachable"
  alarm_description   = "The Ollama instance fails its status checks; AI features fall back to rules"
  namespace           = "AWS/EC2"
  metric_name         = "StatusCheckFailed"
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 2
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"

  dimensions = {
    InstanceId = var.ollama_instance_id
  }

  alarm_actions = local.actions
}

# Monthly cost ceiling: AWS Budgets mails when forecast or actual crosses the limit
resource "aws_budgets_budget" "monthly" {
  count = var.monthly_budget_usd > 0 && var.alert_email != "" ? 1 : 0

  name         = "${var.name_prefix}-monthly"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  # only resources tagged Environment=<env> count (the provider's default_tags set it)
  cost_filter {
    name   = "TagKeyValue"
    values = [format("user:Environment$%s", var.environment)]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.alert_email]
  }
}
