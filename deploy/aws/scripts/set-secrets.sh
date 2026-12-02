#!/usr/bin/env bash
# Write the API's secret values into Secrets Manager for one environment.
#
#   scripts/set-secrets.sh dev
#
# Prompts for each value (input hidden) and stores them as JSON keys in the secret
# that Terraform created (output api_secret_name). Nothing is written to disk or to
# Terraform state. Run again to rotate a value; leave a prompt empty to keep what is
# already stored.
#
# Keys (all must exist, even if empty, or the ECS task refuses to start):
#   JWT_SECRET            >= 32 bytes; openssl rand -base64 48
#   MONGODB_URI           mongodb+srv://user:pass@host/pib_lms?...  (see docs/03-deployment-steps.md)
#   BOOTSTRAP_PASSWORD    first super admin; forced to change on first sign-in
#   SMTP_PASSWORD         only when MAIL_ENABLED=true
#   CF_STREAM_PRIVATE_KEY only when VIDEO_PROVIDER=CLOUDFLARE_STREAM (base64 PEM)
set -euo pipefail

ENV_NAME="${1:?usage: set-secrets.sh <dev|test|prod>}"
HERE="$(cd "$(dirname "$0")" && pwd)"
ENV_DIR="$HERE/../envs/$ENV_NAME"

command -v aws >/dev/null || { echo "aws cli not found"; exit 1; }
command -v python3 >/dev/null || { echo "python3 not found (used to build the JSON safely)"; exit 1; }

SECRET_NAME="$(terraform -chdir="$ENV_DIR" output -raw api_secret_name)"
REGION="$(terraform -chdir="$ENV_DIR" output -raw region 2>/dev/null || echo "${AWS_REGION:-ap-south-1}")"

echo "Secret: $SECRET_NAME ($REGION)"

# current values, if any, so an empty answer keeps them
CURRENT="$(aws secretsmanager get-secret-value --region "$REGION" --secret-id "$SECRET_NAME" \
  --query SecretString --output text 2>/dev/null || echo '{}')"
[ "$CURRENT" = "None" ] && CURRENT='{}'

KEYS=(JWT_SECRET MONGODB_URI BOOTSTRAP_PASSWORD SMTP_PASSWORD CF_STREAM_PRIVATE_KEY)

# values are exported as SV_<KEY> for the one python call that builds the JSON; they
# never go on a command line or into a file (works in bash 3.2+, Git Bash included)
for k in "${KEYS[@]}"; do
  existing="$(printf '%s' "$CURRENT" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get(sys.argv[1],""))' "$k")"
  if [ -n "$existing" ]; then hint="(set; enter to keep)"; else hint="(empty)"; fi
  read -r -s -p "$k $hint: " v; echo
  if [ -z "$v" ]; then v="$existing"; fi
  export "SV_$k=$v"
done

if [ "${#SV_JWT_SECRET}" -lt 32 ]; then
  echo "JWT_SECRET must be at least 32 characters (the API refuses to start otherwise)."; exit 1
fi
case "$SV_MONGODB_URI" in
  mongodb://*|mongodb+srv://*) ;;
  *) echo "MONGODB_URI must start with mongodb:// or mongodb+srv://"; exit 1 ;;
esac

JSON="$(python3 - "${KEYS[@]}" <<'PY'
import json, os, sys
keys = sys.argv[1:]
print(json.dumps({k: os.environ.get("SV_" + k, "") for k in keys}))
PY
)"

aws secretsmanager put-secret-value --region "$REGION" --secret-id "$SECRET_NAME" \
  --secret-string "$JSON" --query VersionId --output text >/dev/null
for k in "${KEYS[@]}"; do unset "SV_$k"; done
unset JSON

echo "Stored ${#KEYS[@]} keys in $SECRET_NAME."
echo "A running task reads secrets only at start: redeploy (scripts/deploy-api.sh $ENV_NAME) to pick up a change."
