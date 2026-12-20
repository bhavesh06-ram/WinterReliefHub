# WinterRelief Hub

**Winter Relief Intelligence & Volunteer Dispatch Platform** — a hackathon prototype that helps community coordinators prioritize winter-aid requests, reserve donated inventory safely, and track volunteer deliveries.

> **Demo data notice:** All sample Jaipur shelters, donation centres, volunteers, stock and deliveries are synthetic records created for demonstration. They do not represent real partner organizations or live relief operations.

## What it demonstrates

- **Needs-first prioritization:** transparent decision-support score using urgency, people affected, shortage duration and quantity context.
  - Formula: urgency base (Critical 40 / High 27 / Medium 14) + capped people-affected points + capped shortage-days points + capped requested-units-per-person points; final score is capped at 100.
- **Safe stock reservation:** DynamoDB conditional transactional writes prevent concurrent allocations from oversubscribing a stock lot.
- **End-to-end dispatch:** request → allocation → volunteer claim → pickup → delivery-code verification → completion.
- **Operational dashboard:** open needs, available stock, active deliveries, delivered units, activity and inventory chart.
- **AWS serverless architecture:** API Gateway HTTP API, Node.js Lambda, DynamoDB, public S3 static website hosting, IAM and CloudWatch, deployed using SAM/CloudFormation.

## Role-based portal URLs

The frontend exposes three separate role-focused URLs over the same shared backend:

| Portal | URL path | Main responsibility |
|---|---|---|
| Shelter Portal | `/shelter` | Submit shelter needs and track request and delivery status for the selected demo shelter profile. |
| Donation Centre Portal | `/donation-centre` | Record donations and view total, reserved and available stock for the selected demo centre profile. |
| Coordinator Portal | `/coordinator` | Review all shelter requests, rank priorities, allocate stock, manage volunteer assignments, confirm pickup and verify handoffs. |

Open the website root URL to choose a portal. The three routes are separate frontend workspaces, but they use the same API Gateway and DynamoDB records. In demo mode, browser local storage keeps synthetic records shared across portal routes and tabs.

**Important prototype limitation:** the profile selectors are for demonstrating each role, not authentication. The routes do not enforce identity or permissions. The API is currently unauthenticated, so this is not production-ready role-based access control. A production deployment must add Amazon Cognito authentication and enforce role permissions in the backend.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Recharts, Lucide |
| Backend | Node.js 24 Lambda, AWS SDK for JavaScript v3 |
| API | Amazon API Gateway HTTP API |
| Database | Amazon DynamoDB (on-demand, encrypted at rest) |
| Hosting | Public S3 static website endpoint (HTTP only; static objects are public-read) |
| IaC | AWS SAM and CloudFormation |
| Observability | CloudWatch Logs |
| Tests | Vitest |

## Publish to GitHub

On Windows, install Git and GitHub CLI if needed, extract this project, open PowerShell in the project folder, and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\publish.ps1
```

The script opens GitHub CLI browser sign-in when needed, verifies the signed-in account is `bhavesh06-ram`, creates the public `bhavesh06-ram/WinterReliefHub` repository if it does not exist, and pushes the project. The script expects a new/empty remote repository if that repository already exists. Review the repository visibility before sharing it.

## Local demo

Requirements: Node.js 22+ and npm (Node.js 24 recommended).

```bash
npm install
npm run dev
```

Open the local Vite URL. With no `VITE_API_BASE_URL`, the app runs in synthetic demo mode; local changes are held in React state for that browser session. This mode is useful to test the UI workflow without cloud credentials.

## Tests and build

```bash
npm test
npm run build
```

## Deploy to AWS

### AWS account-plan compatibility

The deployment uses Amazon API Gateway, AWS Lambda, DynamoDB, Amazon S3 static website hosting, CloudFormation and CloudWatch. It does not create a CloudFront distribution.

A signup credit balance does not identify the selected account plan: both Free and Paid account plans receive signup credits. A Paid account plan can incur standard pay-as-you-go charges when eligible usage exceeds credits or when credits do not apply. Check the current plan and credits before deploying.

The Windows deployment script runs read-only checks for the account plan and access to CloudFormation, Lambda, DynamoDB, S3 and API Gateway before building. It also checks account-level S3 Block Public Access. If `BlockPublicPolicy` or `RestrictPublicBuckets` is enabled account-wide, the script stops instead of changing account-wide security settings automatically.

Official references:
- [AWS supported services for the new signup experience](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html)
- [Choosing an AWS Free Tier account plan](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html)

### S3 static website hosting limitations and access settings

This deployment intentionally avoids CloudFront because the AWS account is not yet verified for CloudFront distribution creation. The S3 website endpoint is **HTTP only** (not HTTPS), and website files are publicly readable by anyone on the internet. The bucket policy grants only `s3:GetObject`; it does not grant public listing or uploads.

S3 Block Public Access is evaluated at both bucket and account level. The template disables the two bucket-level settings that would reject/restrict a public bucket policy. The deployment script checks account-level settings and stops if `BlockPublicPolicy` or `RestrictPublicBuckets` is enabled. It does not change account-wide controls automatically. Disabling those account-level settings affects public-access protection for every bucket in the account, not just this demo website. Review the risk before changing them.

AWS references:
- [S3 static website hosting permissions](https://docs.aws.amazon.com/AmazonS3/latest/userguide/WebsiteAccessPermissionsReqd.html)
- [Account-level S3 Block Public Access](https://docs.aws.amazon.com/AmazonS3/latest/userguide/configuring-block-public-access-account.html)
- [S3 Block Public Access evaluation](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html)

### Windows PowerShell

1. Authenticate your AWS CLI session first and confirm it with `aws sts get-caller-identity --region ap-south-1`.
2. Ensure AWS CLI, AWS SAM CLI, Node.js 24 and npm are available in PowerShell.
3. Review `template.yaml`, `web.yaml`, and `scripts/deploy.ps1` before running anything.
4. From the project root, run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy.ps1
```

The Windows script runs tests, reuses the existing API stack when it is already deployed (so it does not reseed existing data), builds the frontend with the API URL, creates an S3 static website bucket and uploads the frontend. The S3 bucket allows anonymous `s3:GetObject` only. The website URL uses HTTP, not HTTPS. It asks for explicit confirmation before deployment.

### Linux, macOS or Git Bash

1. Use an authenticated AWS CLI session in your own account. Mumbai is `ap-south-1` by default.
2. Ensure AWS CLI, AWS SAM CLI, Node.js and npm are available in the shell PATH.
3. Review `template.yaml`, `web.yaml`, and `scripts/deploy.sh`.
4. Run `bash ./scripts/deploy.sh`.

Run `./scripts/verify-deployment.sh` to check API health and print the web URL. The deployment creates billable AWS resources; check current pricing and account credits before proceeding.

The deployment creates an API Gateway HTTP API, Lambda function, three DynamoDB tables, CloudWatch log group(s), one public S3 website bucket and related IAM/CloudFormation resources. AWS charges may apply for S3 storage, requests and backend usage. The website bucket is public-read and HTTP-only; never upload secrets, personal information or private documents. Check current AWS pricing and account credits before deployment.

### Seed synthetic AWS demo records

After the root project dependencies are installed, run the script with the same authenticated AWS identity and region. This writes fixed sample IDs and is intended for a fresh demo stack:

```bash
node scripts/seed-demo.mjs
```

The seed script writes clearly synthetic sample needs and stock to the deployed tables. Run it only in a fresh demo environment; it is not an idempotent production migration and may overwrite records with matching sample IDs.

## API routes

| Method | Route | Purpose |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/dashboard` | Needs, stock and deliveries |
| GET | `/needs` | List shelter needs |
| POST | `/needs` | Create a shelter need |
| GET | `/stock` | List inventory lots |
| POST | `/stock` | Record a donation lot |
| GET | `/deliveries` | List dispatch tasks |
| POST | `/needs/{id}/allocate` | Reserve stock and create delivery atomically |
| POST | `/deliveries/{id}/claim` | Claim an unassigned delivery |
| POST | `/deliveries/{id}/pickup` | Confirm volunteer pickup |
| POST | `/deliveries/{id}/complete` | Verify handoff and close delivery atomically |

## Safety, privacy and production limitations

- The demo API is unauthenticated and CORS is open for hackathon convenience. The frontend S3 website bucket also grants the public `s3:GetObject` permission for website files and is served over HTTP only (no TLS). Use synthetic data only. Do not put names, phone numbers, precise household locations, health data, secrets, credentials or private documents in this prototype.
- Production use requires authenticated role-based access, verified NGOs/shelters, consent, data minimization, rate limiting/WAF, audit retention, operational support, and abuse controls.
- The delivery code is a demo acknowledgement, not proof that a real-world delivery occurred.
- Priority scores support human review; they must not be used as an automated eligibility or human-worthiness judgement.
- The API currently uses table scans for a small demonstration dataset. Production workloads should use access-pattern-driven keys and indexes.
- The DynamoDB tables use a CloudFormation retention policy so deleting the API stack does not silently erase demo records. The frontend S3 bucket must be emptied before its website stack can be deleted. Review and intentionally remove public website files and resources after the event.

## Demo sequence

See [`docs/demo-script.md`](docs/demo-script.md), [`docs/architecture.mmd`](docs/architecture.mmd), and [`docs/submission-checklist.md`](docs/submission-checklist.md).

## AI assistance disclosure

AI tools were used to accelerate implementation and documentation. The project owner must review, run, understand, and validate the submitted code and deployment and remains responsible for the final submission.
