$ErrorActionPreference = 'Stop'

# Native Windows PowerShell deployment for WinterRelief Hub.
$Region = 'ap-south-1'
$ApiStack = 'winterreliefhub-api'
$WebStack = 'winterreliefhub-web'

function Assert-Command([string]$Name) {
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "$Name is not available in PATH. Install it, reopen PowerShell, and retry."
    }
}
function Assert-ExitCode([string]$Step) {
    if ($LASTEXITCODE -ne 0) {
        throw "$Step failed with exit code $LASTEXITCODE. No later deployment steps were run."
    }
}
function Get-StackOutput([string]$StackName, [string]$OutputKey) {
    $query = "Stacks[0].Outputs[?OutputKey=='$OutputKey'].OutputValue | [0]"
    $value = & aws cloudformation describe-stacks --stack-name $StackName --region $Region --query $query --output text
    Assert-ExitCode "Read CloudFormation output $OutputKey"
    if (-not $value -or $value -eq 'None') {
        throw "CloudFormation output '$OutputKey' was not found in stack '$StackName'."
    }
    return $value.Trim()
}

Write-Host ''
Write-Host '=== WinterRelief Hub: Windows deployment ===' -ForegroundColor Cyan
foreach ($tool in @('aws', 'sam', 'node', 'npm')) { Assert-Command $tool }

foreach ($file in @('template.yaml', 'web.yaml', 'package.json', 'backend/index.js', 'scripts/seed-demo.mjs')) {
    if (-not (Test-Path $file)) { throw "Missing project file: $file. Run this script from the project root." }
}

Write-Host ''
Write-Host "Checking the active AWS identity in $Region..." -ForegroundColor Cyan
$identityJson = & aws sts get-caller-identity --region $Region --output json
Assert-ExitCode 'AWS identity check'
$identity = $identityJson | ConvertFrom-Json
Write-Host "AWS account: $($identity.Account)"
Write-Host "Caller ARN:   $($identity.Arn)" -ForegroundColor Yellow

Write-Host ''
Write-Host 'Checking AWS account plan...' -ForegroundColor Cyan
$planJson = & aws freetier get-account-plan-state --region us-east-1 --output json
Assert-ExitCode 'AWS account plan check'
$plan = $planJson | ConvertFrom-Json
Write-Host "Account plan: $($plan.accountPlanType)"
Write-Host "Plan status:  $($plan.accountPlanStatus)"
Write-Host "Credits:      $($plan.accountPlanRemainingCredits.amount) $($plan.accountPlanRemainingCredits.unit)"
if ($plan.accountPlanStatus -ne 'ACTIVE') {
    Write-Host 'Note: AWS reports that the account plan has not reached ACTIVE status.' -ForegroundColor Yellow
}

Write-Host ''
Write-Host 'Checking read-only access to the AWS services used by this project...' -ForegroundColor Cyan
$serviceChecks = @(
    @{ Name = 'CloudFormation'; Args = @('cloudformation', 'list-stacks', '--region', $Region, '--max-items', '1', '--output', 'json') },
    @{ Name = 'Lambda';         Args = @('lambda', 'list-functions', '--region', $Region, '--max-items', '1', '--output', 'json') },
    @{ Name = 'DynamoDB';       Args = @('dynamodb', 'list-tables', '--region', $Region, '--limit', '1', '--output', 'json') },
    @{ Name = 'S3';             Args = @('s3api', 'list-buckets', '--region', $Region, '--output', 'json') },
    @{ Name = 'API Gateway';    Args = @('apigatewayv2', 'get-apis', '--region', $Region, '--max-results', '1', '--output', 'json') },
    @{ Name = 'CloudFront';     Args = @('cloudfront', 'list-distributions', '--max-items', '1', '--output', 'json') }
)
$blockedServices = @()
$AwsExe = (Get-Command aws -ErrorAction Stop).Source
foreach ($check in $serviceChecks) {
    $stdoutFile = Join-Path ([System.IO.Path]::GetTempPath()) ([System.Guid]::NewGuid().ToString() + '.aws-stdout.txt')
    $stderrFile = Join-Path ([System.IO.Path]::GetTempPath()) ([System.Guid]::NewGuid().ToString() + '.aws-stderr.txt')
    try {
        # Run AWS CLI as a child process. This keeps native stderr outside the
        # Windows PowerShell 5.1 error stream, even when ErrorActionPreference=Stop.
        $process = Start-Process -FilePath $AwsExe -ArgumentList $check.Args -PassThru -Wait -NoNewWindow -RedirectStandardOutput $stdoutFile -RedirectStandardError $stderrFile
        $stdoutText = ''
        $stderrText = ''
        if (Test-Path $stdoutFile) { $stdoutText = Get-Content -Path $stdoutFile -Raw -ErrorAction SilentlyContinue }
        if (Test-Path $stderrFile) { $stderrText = Get-Content -Path $stderrFile -Raw -ErrorAction SilentlyContinue }

        if ($process.ExitCode -eq 0) {
            Write-Host "  OK  $($check.Name)" -ForegroundColor Green
        } else {
            $detail = ($stderrText + [Environment]::NewLine + $stdoutText).Trim()
            if (-not $detail) { $detail = "AWS CLI exited with code $($process.ExitCode) and returned no error text." }
            Write-Host "  FAIL $($check.Name): $detail" -ForegroundColor Red
            $blockedServices += $check.Name
        }
    } finally {
        Remove-Item -Path $stdoutFile, $stderrFile -Force -ErrorAction SilentlyContinue
    }
}
if ($blockedServices.Count -gt 0) {
    Write-Host ''
    Write-Host 'AWS deployment stopped before npm install/build or resource creation.' -ForegroundColor Red
    Write-Host "Services unavailable to this CLI session: $($blockedServices -join ', ')" -ForegroundColor Red
    Write-Host 'The project uses services listed as supported in the new AWS Free Tier experience: API Gateway, CloudFront, DynamoDB, S3, CloudFormation and Lambda.' -ForegroundColor Yellow
    Write-Host 'Changing the application architecture to another AWS service will not fix an account-level NotSignedUp / OptInRequired / SubscriptionRequiredException response.' -ForegroundColor Yellow
    Write-Host 'Complete the AWS account/service activation process or contact AWS Account and Billing Support. Do not upgrade the plan just to bypass this error.' -ForegroundColor Yellow
    Write-Host 'Stopped safely. No project resources were created or changed.' -ForegroundColor Yellow
    exit 2
}

Write-Host ''

Write-Host 'The deployment will create or update:' -ForegroundColor Yellow
Write-Host ' - 1 API Gateway HTTP API'
Write-Host ' - 1 AWS Lambda function and a CloudWatch log group'
Write-Host ' - 3 DynamoDB on-demand tables (retained if the API stack is deleted)'
Write-Host ' - 1 private S3 frontend bucket'
Write-Host ' - 1 CloudFront distribution and Origin Access Control'
Write-Host ' - Supporting CloudFormation and IAM resources'
Write-Host ''
Write-Host 'AWS charges may apply. CloudFront deployment, data transfer, API requests and storage can incur costs. Review your AWS credits and pricing before proceeding.' -ForegroundColor Yellow
$confirm = Read-Host 'Type YES to run tests and begin deployment'
if ($confirm -cne 'YES') { Write-Host 'Cancelled. No AWS resources were created.'; exit 0 }

Write-Host ''
Write-Host 'Installing frontend dependencies...' -ForegroundColor Cyan
& npm install
Assert-ExitCode 'npm install'

Write-Host ''
Write-Host 'Running project tests...' -ForegroundColor Cyan
& npm test
Assert-ExitCode 'npm test'

Write-Host ''
Write-Host 'Checking frontend build before creating AWS resources...' -ForegroundColor Cyan
& npm run build
Assert-ExitCode 'Initial frontend build'

Write-Host ''
Write-Host 'Building the Lambda package...' -ForegroundColor Cyan
& sam build --template-file template.yaml
Assert-ExitCode 'SAM build'

Write-Host ''
Write-Host 'Deploying the API stack. SAM will show a change set for approval...' -ForegroundColor Cyan
& sam deploy --template-file .aws-sam/build/template.yaml --stack-name $ApiStack --region $Region --resolve-s3 --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset
Assert-ExitCode 'SAM API deployment'

$ApiUrl = Get-StackOutput -StackName $ApiStack -OutputKey 'ApiUrl'
Write-Host ''
Write-Host "API deployed: $ApiUrl" -ForegroundColor Green

$seed = Read-Host 'Seed the AWS DynamoDB tables with clearly synthetic Jaipur demo records? Type YES to seed (recommended)'
if ($seed -ceq 'YES') {
    Write-Host 'Writing synthetic demo records...' -ForegroundColor Cyan
    & node scripts/seed-demo.mjs
    Assert-ExitCode 'Seed synthetic demo records'
} else {
    Write-Host 'Skipped demo data. The AWS dashboard will be empty until records are added.' -ForegroundColor Yellow
}

Write-Host ''
Write-Host 'Building frontend with the deployed API URL...' -ForegroundColor Cyan
$env:VITE_API_BASE_URL = $ApiUrl
try {
    & npm run build
    Assert-ExitCode 'Frontend build with API URL'
} finally {
    Remove-Item Env:VITE_API_BASE_URL -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host 'Deploying private S3 + CloudFront frontend stack...' -ForegroundColor Cyan
& aws cloudformation deploy --template-file web.yaml --stack-name $WebStack --region $Region --no-fail-on-empty-changeset
Assert-ExitCode 'Frontend CloudFormation deployment'

$Bucket = Get-StackOutput -StackName $WebStack -OutputKey 'FrontendBucketName'
$DistributionId = Get-StackOutput -StackName $WebStack -OutputKey 'CloudFrontDistributionId'
$FrontendUrl = Get-StackOutput -StackName $WebStack -OutputKey 'FrontendUrl'

Write-Host ''
Write-Host 'Uploading frontend files to private S3 bucket...' -ForegroundColor Cyan
& aws s3 sync dist/ "s3://$Bucket" --delete --region $Region
Assert-ExitCode 'Frontend S3 upload'

Write-Host ''
Write-Host 'Creating CloudFront cache invalidation...' -ForegroundColor Cyan
& aws cloudfront create-invalidation --distribution-id $DistributionId --paths '/*' | Out-Host
Assert-ExitCode 'CloudFront invalidation'

Write-Host ''
Write-Host '=== Deployment commands completed ===' -ForegroundColor Green
Write-Host "Frontend: $FrontendUrl" -ForegroundColor Green
Write-Host "API:      $ApiUrl" -ForegroundColor Green
Write-Host 'CloudFront may take additional time to finish global distribution propagation.'
Write-Host "Verify the API with: Invoke-RestMethod '$ApiUrl/health'"
Write-Host 'Open the frontend URL above after CloudFront deployment completes.'
