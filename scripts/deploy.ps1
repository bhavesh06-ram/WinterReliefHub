$ErrorActionPreference = 'Stop'

# Windows PowerShell deployment: API Gateway + Lambda + DynamoDB + public S3 website.
# The frontend is HTTP-only and its static files are publicly readable.
$Region = 'ap-south-1'
$ApiStack = 'winterreliefhub-api'
$WebStack = 'winterreliefhub-web-s3'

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
function Invoke-AwsCaptured([string[]]$Arguments) {
    $stdoutFile = Join-Path ([System.IO.Path]::GetTempPath()) ([System.Guid]::NewGuid().ToString() + '.aws-stdout.txt')
    $stderrFile = Join-Path ([System.IO.Path]::GetTempPath()) ([System.Guid]::NewGuid().ToString() + '.aws-stderr.txt')
    try {
        $process = Start-Process -FilePath $script:AwsExe -ArgumentList $Arguments -PassThru -Wait -NoNewWindow -RedirectStandardOutput $stdoutFile -RedirectStandardError $stderrFile
        $stdoutText = ''
        $stderrText = ''
        if (Test-Path $stdoutFile) { $stdoutText = Get-Content -Path $stdoutFile -Raw -ErrorAction SilentlyContinue }
        if (Test-Path $stderrFile) { $stderrText = Get-Content -Path $stderrFile -Raw -ErrorAction SilentlyContinue }
        return [PSCustomObject]@{
            ExitCode = $process.ExitCode
            StdOut = [string]$stdoutText
            StdErr = [string]$stderrText
        }
    } finally {
        Remove-Item -Path $stdoutFile, $stderrFile -Force -ErrorAction SilentlyContinue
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
Write-Host '=== WinterRelief Hub: Windows deployment (S3 website) ===' -ForegroundColor Cyan
foreach ($tool in @('aws', 'node', 'npm')) { Assert-Command $tool }
$script:AwsExe = (Get-Command aws -ErrorAction Stop).Source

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
    @{ Name = 'API Gateway';    Args = @('apigatewayv2', 'get-apis', '--region', $Region, '--max-results', '1', '--output', 'json') }
)
$blockedServices = @()
foreach ($check in $serviceChecks) {
    $probe = Invoke-AwsCaptured -Arguments $check.Args
    if ($probe.ExitCode -eq 0) {
        Write-Host "  OK  $($check.Name)" -ForegroundColor Green
    } else {
        $detail = ($probe.StdErr + [Environment]::NewLine + $probe.StdOut).Trim()
        if (-not $detail) { $detail = "AWS CLI exited with code $($probe.ExitCode) and returned no error text." }
        Write-Host "  FAIL $($check.Name): $detail" -ForegroundColor Red
        $blockedServices += $check.Name
    }
}
if ($blockedServices.Count -gt 0) {
    Write-Host ''
    Write-Host 'AWS deployment stopped before build or resource creation.' -ForegroundColor Red
    Write-Host "Services unavailable to this CLI session: $($blockedServices -join ', ')" -ForegroundColor Red
    Write-Host 'Stopped safely. No project resources were created or changed.' -ForegroundColor Yellow
    exit 2
}

Write-Host ''
Write-Host 'Checking account-level S3 Block Public Access settings...' -ForegroundColor Cyan
$accountPab = Invoke-AwsCaptured -Arguments @('s3control', 'get-public-access-block', '--account-id', $identity.Account, '--region', $Region, '--output', 'json')
if ($accountPab.ExitCode -eq 0) {
    $pab = ($accountPab.StdOut | ConvertFrom-Json).PublicAccessBlockConfiguration
    Write-Host "  BlockPublicPolicy:     $($pab.BlockPublicPolicy)"
    Write-Host "  RestrictPublicBuckets: $($pab.RestrictPublicBuckets)"
    if ($pab.BlockPublicPolicy -or $pab.RestrictPublicBuckets) {
        Write-Host ''
        Write-Host 'The account-level S3 settings currently block public bucket policies.' -ForegroundColor Red
        Write-Host 'The S3 website needs a public s3:GetObject bucket policy. This script will NOT change account-wide security settings automatically.' -ForegroundColor Yellow
        Write-Host 'Review the account-level setting first. If changed, it affects public-access controls for all buckets in this AWS account.' -ForegroundColor Yellow
        exit 2
    }
} elseif ($accountPab.StdErr -match 'NoSuchPublicAccessBlockConfiguration|does not have a public access block configuration') {
    Write-Host '  No account-level S3 Block Public Access configuration is set.' -ForegroundColor Yellow
} else {
    $detail = ($accountPab.StdErr + [Environment]::NewLine + $accountPab.StdOut).Trim()
    Write-Host "Could not verify account-level S3 public access settings: $detail" -ForegroundColor Red
    Write-Host 'Stopped safely rather than changing account-wide security controls.' -ForegroundColor Yellow
    exit 2
}

Write-Host ''
Write-Host 'The frontend will be hosted directly by S3 Static Website Hosting:' -ForegroundColor Yellow
Write-Host ' - S3 website endpoint over HTTP only (no HTTPS)'
Write-Host ' - Static website files will be publicly readable (s3:GetObject only)'
Write-Host ' - No CloudFront distribution will be created'
Write-Host ' - Backend API Gateway, Lambda and DynamoDB stack will be reused if already deployed'
Write-Host ''
Write-Host 'Do not upload secrets, private documents, personal information or real shelter/volunteer data.' -ForegroundColor Yellow
Write-Host 'AWS charges may apply for S3 storage, requests, API usage and other resources.' -ForegroundColor Yellow
$confirm = Read-Host 'Type YES to run tests and deploy/update the S3 website'
if ($confirm -cne 'YES') { Write-Host 'Cancelled. No resources were created or changed.'; exit 0 }

Write-Host ''
Write-Host 'Installing frontend dependencies...' -ForegroundColor Cyan
& npm install
Assert-ExitCode 'npm install'

Write-Host ''
Write-Host 'Running project tests...' -ForegroundColor Cyan
& npm test
Assert-ExitCode 'npm test'

Write-Host ''
Write-Host 'Checking whether the API stack already exists...' -ForegroundColor Cyan
$apiStackCheck = Invoke-AwsCaptured -Arguments @('cloudformation', 'describe-stacks', '--stack-name', $ApiStack, '--region', $Region, '--output', 'json')
$seedNewApi = $false
if ($apiStackCheck.ExitCode -eq 0) {
    $apiStackData = $apiStackCheck.StdOut | ConvertFrom-Json
    $apiStatus = $apiStackData.Stacks[0].StackStatus
    if ($apiStatus -notin @('CREATE_COMPLETE', 'UPDATE_COMPLETE', 'UPDATE_ROLLBACK_COMPLETE')) {
        throw "Existing API stack is in status '$apiStatus'. Resolve it before continuing."
    }
    $apiOutput = $apiStackData.Stacks[0].Outputs | Where-Object { $_.OutputKey -eq 'ApiUrl' } | Select-Object -First 1
    if (-not $apiOutput.OutputValue) { throw "API stack '$ApiStack' does not contain the ApiUrl output." }
    $ApiUrl = $apiOutput.OutputValue
    Write-Host "Reusing existing API stack ($apiStatus): $ApiUrl" -ForegroundColor Green
} elseif (($apiStackCheck.StdErr + $apiStackCheck.StdOut) -match 'does not exist|Stack with id .* does not exist') {
    Write-Host 'API stack not found. Deploying the backend for the first time...' -ForegroundColor Cyan
    Assert-Command 'sam'
    Write-Host ''
    Write-Host 'Building the Lambda package...' -ForegroundColor Cyan
    & sam build --template-file template.yaml
    Assert-ExitCode 'SAM build'

    Write-Host ''
    Write-Host 'Deploying the API stack...' -ForegroundColor Cyan
    & sam deploy --template-file .aws-sam/build/template.yaml --stack-name $ApiStack --region $Region --resolve-s3 --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset
    Assert-ExitCode 'SAM API deployment'
    $ApiUrl = Get-StackOutput -StackName $ApiStack -OutputKey 'ApiUrl'
    $seedNewApi = $true
    Write-Host "API deployed: $ApiUrl" -ForegroundColor Green
} else {
    $detail = ($apiStackCheck.StdErr + [Environment]::NewLine + $apiStackCheck.StdOut).Trim()
    throw "Could not inspect API stack '$ApiStack': $detail"
}

if ($seedNewApi) {
    $seed = Read-Host 'Seed the DynamoDB tables with synthetic Jaipur demo records? Type YES to seed (recommended)'
    if ($seed -ceq 'YES') {
        Write-Host 'Writing synthetic demo records...' -ForegroundColor Cyan
        & node scripts/seed-demo.mjs
        Assert-ExitCode 'Seed synthetic demo records'
    } else {
        Write-Host 'Skipped demo data.' -ForegroundColor Yellow
    }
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
Write-Host "Deploying S3 static website stack '$WebStack'..." -ForegroundColor Cyan
$webStackCheck = Invoke-AwsCaptured -Arguments @('cloudformation', 'describe-stacks', '--stack-name', $WebStack, '--region', $Region, '--output', 'json')
if ($webStackCheck.ExitCode -eq 0) {
    $webStackData = $webStackCheck.StdOut | ConvertFrom-Json
    $webStatus = $webStackData.Stacks[0].StackStatus
    if ($webStatus -eq 'ROLLBACK_COMPLETE') {
        Write-Host 'Removing the previously rolled-back empty S3 website stack...' -ForegroundColor Yellow
        & aws cloudformation delete-stack --stack-name $WebStack --region $Region
        Assert-ExitCode 'Delete rolled-back website stack'
        & aws cloudformation wait stack-delete-complete --stack-name $WebStack --region $Region
        Assert-ExitCode 'Wait for rolled-back website stack deletion'
    } elseif ($webStatus -notin @('CREATE_COMPLETE', 'UPDATE_COMPLETE', 'UPDATE_ROLLBACK_COMPLETE')) {
        throw "Existing S3 website stack is in status '$webStatus'. Resolve it before continuing."
    }
} elseif (($webStackCheck.StdErr + $webStackCheck.StdOut) -notmatch 'does not exist|Stack with id .* does not exist') {
    $detail = ($webStackCheck.StdErr + [Environment]::NewLine + $webStackCheck.StdOut).Trim()
    throw "Could not inspect website stack '$WebStack': $detail"
}

& aws cloudformation deploy --template-file web.yaml --stack-name $WebStack --region $Region --no-fail-on-empty-changeset
Assert-ExitCode 'S3 website CloudFormation deployment'

$Bucket = Get-StackOutput -StackName $WebStack -OutputKey 'FrontendBucketName'
$FrontendUrl = Get-StackOutput -StackName $WebStack -OutputKey 'FrontendUrl'

Write-Host ''
Write-Host 'Uploading frontend files to S3...' -ForegroundColor Cyan
& aws s3 sync dist/ "s3://$Bucket" --delete --region $Region --cache-control 'no-cache, max-age=0'
Assert-ExitCode 'Frontend S3 upload'

Write-Host ''
Write-Host '=== Deployment commands completed ===' -ForegroundColor Green
Write-Host "Frontend (HTTP only): $FrontendUrl" -ForegroundColor Green
Write-Host "API:                  $ApiUrl" -ForegroundColor Green
Write-Host 'The S3 website bucket is public-read for website files. Do not store sensitive data in it.'
Write-Host "Verify the API with: Invoke-RestMethod '$ApiUrl/health'"
Write-Host "Open the frontend URL above in your browser."
