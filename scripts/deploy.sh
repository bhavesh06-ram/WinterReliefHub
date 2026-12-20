#!/usr/bin/env bash
set -euo pipefail

REGION="${AWS_REGION:-${AWS_DEFAULT_REGION:-ap-south-1}}"
API_STACK="${API_STACK_NAME:-winterreliefhub-api}"
WEB_STACK="${WEB_STACK_NAME:-winterreliefhub-web}"

command -v aws >/dev/null || { echo 'AWS CLI is required.'; exit 1; }
command -v sam >/dev/null || { echo 'AWS SAM CLI is required. In CloudShell, install/enable SAM CLI before continuing.'; exit 1; }
command -v node >/dev/null || { echo 'Node.js is required.'; exit 1; }
aws sts get-caller-identity --region "$REGION" >/dev/null

echo "AWS identity verified. Region: $REGION"
echo "This deploy creates an API Gateway HTTP API, Lambda function, 3 DynamoDB tables, CloudWatch logs, an S3 bucket and a CloudFront distribution. Charges may apply."
read -r -p 'Continue with deployment? Type YES: ' CONFIRM
[[ "$CONFIRM" == "YES" ]] || { echo 'Deployment cancelled.'; exit 0; }

sam build --template-file template.yaml
sam deploy --template-file .aws-sam/build/template.yaml \
  --stack-name "$API_STACK" --region "$REGION" \
  --resolve-s3 --capabilities CAPABILITY_IAM \
  --no-fail-on-empty-changeset

API_URL="$(aws cloudformation describe-stacks --stack-name "$API_STACK" --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue | [0]" --output text)"
[[ -n "$API_URL" && "$API_URL" != "None" ]] || { echo 'Could not read ApiUrl from stack outputs.'; exit 1; }

echo "API deployed: $API_URL"
npm install
read -r -p 'Seed synthetic Jaipur sample records into the new demo tables? Type YES to seed: ' SEED_CONFIRM
if [[ "$SEED_CONFIRM" == "YES" ]]; then
  node scripts/seed-demo.mjs
fi
VITE_API_BASE_URL="$API_URL" npm run build

aws cloudformation deploy --template-file web.yaml --stack-name "$WEB_STACK" \
  --region "$REGION" --no-fail-on-empty-changeset

BUCKET="$(aws cloudformation describe-stacks --stack-name "$WEB_STACK" --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='FrontendBucketName'].OutputValue | [0]" --output text)"
DIST_ID="$(aws cloudformation describe-stacks --stack-name "$WEB_STACK" --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='CloudFrontDistributionId'].OutputValue | [0]" --output text)"
FRONT_URL="$(aws cloudformation describe-stacks --stack-name "$WEB_STACK" --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='FrontendUrl'].OutputValue | [0]" --output text)"
aws s3 sync dist/ "s3://$BUCKET" --delete --region "$REGION"
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths '/*' >/dev/null

echo
echo 'Deployment complete.'
echo "Frontend: $FRONT_URL"
echo "API:      $API_URL"
echo 'Synthetic seed can be rerun on a fresh demo stack with: node scripts/seed-demo.mjs'
