#!/usr/bin/env bash
set -euo pipefail

REGION="\${AWS_REGION:-\${AWS_DEFAULT_REGION:-ap-south-1}}"
API_STACK="\${API_STACK_NAME:-winterreliefhub-api}"
WEB_STACK="\${WEB_STACK_NAME:-winterreliefhub-web-s3}"

for cmd in aws node npm; do
  command -v "$cmd" >/dev/null || { echo "$cmd is required."; exit 1; }
done

ACCOUNT_ID="$(aws sts get-caller-identity --region "$REGION" --query Account --output text)"
echo "AWS account: $ACCOUNT_ID | Region: $REGION"
echo "Checking required service access..."
aws cloudformation list-stacks --region "$REGION" --max-items 1 >/dev/null
aws lambda list-functions --region "$REGION" --max-items 1 >/dev/null
aws dynamodb list-tables --region "$REGION" --limit 1 >/dev/null
aws s3api list-buckets --region "$REGION" >/dev/null
aws apigatewayv2 get-apis --region "$REGION" --max-results 1 >/dev/null

PAB_ERROR="$(mktemp)"
if PAB_JSON="$(aws s3control get-public-access-block --account-id "$ACCOUNT_ID" --region "$REGION" --output json 2>"$PAB_ERROR")"; then
  if printf '%s' "$PAB_JSON" | grep -Eq '"BlockPublicPolicy"[[:space:]]*:[[:space:]]*true|"RestrictPublicBuckets"[[:space:]]*:[[:space:]]*true'; then
    echo "Account-level S3 Block Public Access prevents a public website bucket."
    echo "This script will not change account-wide security settings automatically."
    cat "$PAB_ERROR"
    rm -f "$PAB_ERROR"
    exit 2
  fi
elif grep -q 'NoSuchPublicAccessBlockConfiguration' "$PAB_ERROR"; then
  echo "No account-level S3 Block Public Access configuration is set."
else
  cat "$PAB_ERROR"
  rm -f "$PAB_ERROR"
  echo "Could not verify account-level S3 Block Public Access. Stopping safely."
  exit 2
fi
rm -f "$PAB_ERROR"

echo
echo "The frontend will use an S3 static website endpoint (HTTP only)."
echo "Website files are public-read (s3:GetObject only); do not upload secrets or personal data."
read -r -p 'Continue with deployment? Type YES: ' CONFIRM
[[ "$CONFIRM" == "YES" ]] || { echo 'Deployment cancelled.'; exit 0; }

npm install
npm test

API_STATUS="$(aws cloudformation describe-stacks --stack-name "$API_STACK" --region "$REGION" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || true)"
SEED_NEW_API=false
if [[ "$API_STATUS" == "CREATE_COMPLETE" || "$API_STATUS" == "UPDATE_COMPLETE" || "$API_STATUS" == "UPDATE_ROLLBACK_COMPLETE" ]]; then
  API_URL="$(aws cloudformation describe-stacks --stack-name "$API_STACK" --region "$REGION" --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue | [0]" --output text)"
  echo "Reusing existing API stack ($API_STATUS): $API_URL"
elif [[ -z "$API_STATUS" || "$API_STATUS" == "None" ]]; then
  command -v sam >/dev/null || { echo 'AWS SAM CLI is required to create the API stack.'; exit 1; }
  sam build --template-file template.yaml
  sam deploy --template-file .aws-sam/build/template.yaml \
    --stack-name "$API_STACK" --region "$REGION" \
    --resolve-s3 --capabilities CAPABILITY_IAM \
    --no-fail-on-empty-changeset
  API_URL="$(aws cloudformation describe-stacks --stack-name "$API_STACK" --region "$REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue | [0]" --output text)"
  SEED_NEW_API=true
else
  echo "API stack is in state '$API_STATUS'. Resolve it before deployment."
  exit 1
fi
[[ -n "$API_URL" && "$API_URL" != "None" ]] || { echo 'Could not read ApiUrl from stack outputs.'; exit 1; }

if [[ "$SEED_NEW_API" == true ]]; then
  read -r -p 'Seed synthetic Jaipur sample records into the new demo tables? Type YES: ' SEED_CONFIRM
  if [[ "$SEED_CONFIRM" == "YES" ]]; then node scripts/seed-demo.mjs; fi
fi

VITE_API_BASE_URL="$API_URL" npm run build

WEB_STATUS="$(aws cloudformation describe-stacks --stack-name "$WEB_STACK" --region "$REGION" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || true)"
if [[ "$WEB_STATUS" == "ROLLBACK_COMPLETE" ]]; then
  aws cloudformation delete-stack --stack-name "$WEB_STACK" --region "$REGION"
  aws cloudformation wait stack-delete-complete --stack-name "$WEB_STACK" --region "$REGION"
elif [[ -n "$WEB_STATUS" && "$WEB_STATUS" != "None" && "$WEB_STATUS" != "CREATE_COMPLETE" && "$WEB_STATUS" != "UPDATE_COMPLETE" && "$WEB_STATUS" != "UPDATE_ROLLBACK_COMPLETE" ]]; then
  echo "Website stack is in state '$WEB_STATUS'. Resolve it before deployment."
  exit 1
fi

aws cloudformation deploy --template-file web.yaml --stack-name "$WEB_STACK" \
  --region "$REGION" --no-fail-on-empty-changeset

BUCKET="$(aws cloudformation describe-stacks --stack-name "$WEB_STACK" --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='FrontendBucketName'].OutputValue | [0]" --output text)"
FRONT_URL="$(aws cloudformation describe-stacks --stack-name "$WEB_STACK" --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='FrontendUrl'].OutputValue | [0]" --output text)"
aws s3 sync dist/ "s3://$BUCKET" --delete --region "$REGION" --cache-control 'no-cache, max-age=0'

echo
echo 'Deployment complete.'
echo "Frontend (HTTP only): $FRONT_URL"
echo "API:                   $API_URL"
echo 'S3 website files are public-read. Do not store sensitive data.'
