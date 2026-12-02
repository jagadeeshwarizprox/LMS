#!/usr/bin/env bash
# Build the React app and publish it to the environment's S3 bucket + CloudFront.
#
#   LMS_DIR=/path/to/pib-lms scripts/deploy-frontend.sh dev
#
# VITE_API_BASE stays /api: CloudFront forwards /api/* to the load balancer, so the
# browser is same-origin exactly as behind nginx today.
set -euo pipefail

ENV_NAME="${1:?usage: deploy-frontend.sh <dev|test|prod>}"
HERE="$(cd "$(dirname "$0")" && pwd)"
ENV_DIR="$HERE/../envs/$ENV_NAME"
LMS_DIR="${LMS_DIR:?set LMS_DIR to the pib-lms checkout}"

command -v npm >/dev/null || { echo "npm not found"; exit 1; }
command -v aws >/dev/null || { echo "aws cli not found"; exit 1; }

REGION="$(terraform -chdir="$ENV_DIR" output -raw region)"
BUCKET="$(terraform -chdir="$ENV_DIR" output -raw web_bucket)"
DIST_ID="$(terraform -chdir="$ENV_DIR" output -raw cloudfront_distribution_id)"
SITE="$(terraform -chdir="$ENV_DIR" output -raw site_url)"

echo "== building $LMS_DIR/frontend (VITE_API_BASE=/api)"
( cd "$LMS_DIR/frontend" && npm ci --no-audit --no-fund && VITE_API_BASE=/api npm run build )

DIST="$LMS_DIR/frontend/dist"
[ -f "$DIST/index.html" ] || { echo "build produced no dist/index.html"; exit 1; }

echo "== uploading to s3://$BUCKET"
# hashed assets: cache for a year (Vite renames them on every change)
aws s3 sync "$DIST/assets" "s3://$BUCKET/assets" --region "$REGION" --delete \
  --cache-control "public, max-age=31536000, immutable"
# everything else except index.html: short cache
aws s3 sync "$DIST" "s3://$BUCKET" --region "$REGION" --delete \
  --exclude "assets/*" --exclude "index.html" \
  --cache-control "public, max-age=300"
# the app shell: never cached, so a deploy reaches everyone on next load
aws s3 cp "$DIST/index.html" "s3://$BUCKET/index.html" --region "$REGION" \
  --cache-control "no-store" --content-type "text/html; charset=utf-8"

echo "== invalidating CloudFront ($DIST_ID)"
INV="$(aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/index.html" "/" \
  --query Invalidation.Id --output text)"
aws cloudfront wait invalidation-completed --distribution-id "$DIST_ID" --id "$INV"

echo "deployed frontend to $SITE"
