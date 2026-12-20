$ErrorActionPreference = 'Stop'
$owner = 'bhavesh06-ram'
$repoName = 'WinterReliefHub'
$repoFullName = "$owner/$repoName"

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw 'Git is required. Install Git for Windows, reopen PowerShell, and run this script again.'
}
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
  throw 'GitHub CLI is required. Install it with: winget install --id GitHub.cli -e ; then reopen PowerShell.'
}

try { gh auth status 2>$null | Out-Null } catch { }
if ($LASTEXITCODE -ne 0) {
  Write-Host 'GitHub CLI is not authenticated. A browser sign-in will open.' -ForegroundColor Yellow
  gh auth login --web --git-protocol https
  if ($LASTEXITCODE -ne 0) { throw 'GitHub CLI sign-in failed.' }
}

if (-not (Test-Path '.git')) { git init }
$actualLogin = gh api user --jq .login
if ($LASTEXITCODE -ne 0 -or $actualLogin -ne $owner) { throw "GitHub CLI is authenticated as '$actualLogin', but this project is configured for '$owner'. Run gh auth switch and retry." }
git add .
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) {
  git -c user.name='WinterRelief Hub contributor' -c user.email='noreply@github.com' commit -m 'Build WinterRelief Hub hackathon prototype'
  if ($LASTEXITCODE -ne 0) { throw 'Git commit failed.' }
}
git branch -M main

$exists = $false
try {
  gh repo view $repoFullName --json name 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) { $exists = $true }
} catch { $exists = $false }

if (-not $exists) {
  gh repo create $repoFullName --public --description 'Winter-aid needs prioritization, safe inventory allocation and volunteer dispatch on AWS.' --source . --remote origin --push
  if ($LASTEXITCODE -ne 0) { throw 'Could not create and push the GitHub repository.' }
} else {
  $remote = git remote get-url origin 2>$null
  if ($LASTEXITCODE -eq 0) {
    git remote set-url origin "https://github.com/$repoFullName.git"
  } else {
    git remote add origin "https://github.com/$repoFullName.git"
  }
  git push -u origin main
  if ($LASTEXITCODE -ne 0) { throw 'Push failed. Check whether the existing remote repository is empty or has unrelated commits.' }
}

Write-Host "Published: https://github.com/$repoFullName" -ForegroundColor Green
