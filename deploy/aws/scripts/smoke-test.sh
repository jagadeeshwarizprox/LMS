#!/usr/bin/env bash
# Quick checks after a deploy, from the outside, without credentials.
#
#   scripts/smoke-test.sh dev
set -euo pipefail

ENV_NAME="${1:?usage: smoke-test.sh <dev|test|prod>}"
HERE="$(cd "$(dirname "$0")" && pwd)"
ENV_DIR="$HERE/../envs/$ENV_NAME"

SITE="$(terraform -chdir="$ENV_DIR" output -raw site_url)"
API="$(terraform -chdir="$ENV_DIR" output -raw api_url)"
REGION="$(terraform -chdir="$ENV_DIR" output -raw region)"
CLUSTER="$(terraform -chdir="$ENV_DIR" output -raw ecs_cluster_name)"
SERVICE="$(terraform -chdir="$ENV_DIR" output -raw ecs_service_name)"
LOGS="$(terraform -chdir="$ENV_DIR" output -raw api_log_group)"

pass=0; fail=0
check() { # name, expected status, url
  local code; code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$3" || echo 000)"
  if [ "$code" = "$2" ]; then echo "  ok   $1 ($code)"; pass=$((pass+1)); else echo "  FAIL $1 (got $code, wanted $2)"; fail=$((fail+1)); fi
}

echo "== $ENV_NAME"
check "site shell"                    200 "$SITE/"
check "deep link served by router"    200 "$SITE/staff"
check "API health through CloudFront" 200 "$SITE/api/health"
check "API health direct"             200 "$API/api/health"
check "protected route refuses"       401 "$SITE/api/learner/dashboard"
check "HTTP redirects to HTTPS"       301 "http://${API#https://}/api/health"

echo "== ECS"
aws ecs describe-services --region "$REGION" --cluster "$CLUSTER" --services "$SERVICE" \
  --query 'services[0].{running:runningCount,desired:desiredCount,deployments:length(deployments)}' --output table

echo "== last API log lines"
aws logs tail "$LOGS" --region "$REGION" --since 10m --format short 2>/dev/null | tail -n 15 || true

echo
echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
