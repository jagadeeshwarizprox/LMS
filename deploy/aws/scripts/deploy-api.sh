#!/usr/bin/env bash
# Build the backend image from the LMS repo, push it to ECR, roll the ECS service.
#
#   LMS_DIR=/path/to/pib-lms scripts/deploy-api.sh dev            # tag = git short sha
#   LMS_DIR=/path/to/pib-lms scripts/deploy-api.sh prod v5.1      # explicit tag
#
# Uses the repo's own backend/Dockerfile unchanged. The tag is then applied with
# terraform (image_tag), so the task definition in state matches what runs.
set -euo pipefail

ENV_NAME="${1:?usage: deploy-api.sh <dev|test|prod> [tag]}"
HERE="$(cd "$(dirname "$0")" && pwd)"
ENV_DIR="$HERE/../envs/$ENV_NAME"
LMS_DIR="${LMS_DIR:?set LMS_DIR to the pib-lms checkout (the folder with backend/ and frontend/)}"

command -v docker >/dev/null || { echo "docker not found"; exit 1; }
command -v aws >/dev/null || { echo "aws cli not found"; exit 1; }

TAG="${2:-$(git -C "$LMS_DIR" rev-parse --short HEAD 2>/dev/null || date +%Y%m%d%H%M)}"
REGION="$(terraform -chdir="$ENV_DIR" output -raw region)"
REPO="$(terraform -chdir="$ENV_DIR" output -raw ecr_repository_url)"
CLUSTER="$(terraform -chdir="$ENV_DIR" output -raw ecs_cluster_name)"
SERVICE="$(terraform -chdir="$ENV_DIR" output -raw ecs_service_name)"
ARCH="$(grep -E '^\s*api_cpu_architecture' "$ENV_DIR/terraform.tfvars" | sed 's/.*=\s*"\(.*\)".*/\1/' || true)"
PLATFORM="linux/amd64"; [ "$ARCH" = "ARM64" ] && PLATFORM="linux/arm64"

echo "== $ENV_NAME: building $REPO:$TAG ($PLATFORM) from $LMS_DIR/backend"
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "${REPO%%/*}"

# one tag per build: the repository's tags are immutable, so a moving "latest" cannot exist
docker buildx build --platform "$PLATFORM" -t "$REPO:$TAG" --push "$LMS_DIR/backend"

# Record the tag where terraform loads it on every run (*.auto.tfvars overrides
# terraform.tfvars), so a later plain "terraform apply" keeps this image running.
cat > "$ENV_DIR/image.auto.tfvars" <<EOF
# written by scripts/deploy-api.sh on $(date -u +%FT%TZ); commit this file
image_tag         = "$TAG"
api_desired_count = 1
EOF

echo "== applying image_tag=$TAG and desired_count=1"
# terraform shows the plan and waits for "yes": nothing is applied unread
terraform -chdir="$ENV_DIR" apply -input=false

echo "== waiting for the service to be stable (new task healthy, old task drained)"
aws ecs wait services-stable --region "$REGION" --cluster "$CLUSTER" --services "$SERVICE"

API_URL="$(terraform -chdir="$ENV_DIR" output -raw api_url)"
echo "== health: $API_URL/api/health"
curl -fsS "$API_URL/api/health" && echo && echo "deployed $TAG to $ENV_NAME (recorded in envs/$ENV_NAME/image.auto.tfvars)"
