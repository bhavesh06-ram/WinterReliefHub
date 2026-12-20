#!/usr/bin/env bash
set -euo pipefail
REGION="${AWS_REGION:-${AWS_DEFAULT_REGION:-ap-south-1}}"
API_STACK="${API_STACK_NAME:-winterreliefhub-api}"
WEB_STACK="${WEB_STACK_NAME:-winterreliefhub-web-s3}"
API_URL="$(aws cloudformation describe-stacks --stack-name "$API_STACK" --region "$REGION" --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue | [0]" --output text)"
FRONT_URL="$(aws cloudformation describe-stacks --stack-name "$WEB_STACK" --region "$REGION" --query "Stacks[0].Outputs[?OutputKey=='FrontendUrl'].OutputValue | [0]" --output text)"
printf 'API health: '; curl -fsS "$API_URL/health"; printf '\nFrontend: %s\n' "$FRONT_URL"
