# WinterRelief Hub

**Winter Relief Intelligence & Volunteer Dispatch Platform** — a hackathon prototype that helps community coordinators prioritize winter-aid requests, reserve donated inventory safely, and track volunteer deliveries.

> **Demo data notice:** All sample Jaipur shelters, donation centres, volunteers, stock and deliveries are synthetic records created for demonstration. They do not represent real partner organizations or live relief operations.

## What it demonstrates

- **Needs-first prioritization:** transparent decision-support score using urgency, people affected, shortage duration and quantity context.
  - Formula: urgency base (Critical 40 / High 27 / Medium 14) + capped people-affected points + capped shortage-days points + capped requested-units-per-person points; final score is capped at 100.
- **Safe stock reservation:** DynamoDB conditional transactional writes prevent concurrent allocations from oversubscribing a stock lot.
- **End-to-end dispatch:** request → allocation → volunteer claim → pickup → delivery-code verification → completion.
- **Operational dashboard:** open needs, available stock, active deliveries, delivered units, activity and inventory chart.
- **AWS serverless architecture:** API Gateway HTTP API, Node.js Lambda, DynamoDB, S3, CloudFront, IAM and CloudWatch, deployed using SAM/CloudFormation.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Recharts, Lucide |
| Backend | Node.js 24 Lambda, AWS SDK for JavaScript v3 |
| API | Amazon API Gateway HTTP API |
| Database | Amazon DynamoDB (on-demand, encrypted at rest) |
| Hosting | Private S3 bucket + CloudFront Origin Access Control |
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

The deployment uses Amazon API Gateway, AWS Lambda, DynamoDB, Amazon S3, CloudFront, CloudFormation and CloudWatch. These core services are listed in AWS's supported-services list for the new AWS Free Tier experience; the project does not depend on a paid-plan-only AWS service.

A signup credit balance does not identify the selected account plan: both Free and Paid account plans receive signup credits. A Paid account plan can incur standard pay-as-you-go charges when eligible usage exceeds credits or when credits do not apply. Check the current plan and credits before deploying.

The Windows deployment script now runs read-only checks for the account plan and access to CloudFormation, Lambda, DynamoDB, S3, API Gateway and CloudFront before installing packages or building the project. If AWS returns `NotSignedUp`, `OptInRequired` or `SubscriptionRequiredException`, the script stops before creating resources. This is an AWS account/service-access issue, not a reason to replace the application's supported services with a different architecture.

Official references:
- [AWS supported services for the new signup experience](https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html)
- [Choosing an AWS Free Tier account plan](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html)

### Windows PowerShell

1. Authenticate your AWS CLI session first and confirm it with `aws sts get-caller-identity --region ap-south-1`.
2. Ensure AWS CLI, AWS SAM CLI, Node.js 24 and npm are available in PowerShell.
3. Review `template.yaml`, `web.yaml`, and `scripts/deploy.ps1` before running anything.
4. From the project root, run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy.ps1
```

The Windows script runs frontend tests/build, builds and deploys the API stack, offers to seed clearly synthetic Jaipur demo data, builds the frontend with the deployed API URL, creates the private S3 + CloudFront stack, and uploads the frontend. It asks for an explicit confirmation before creating AWS resources.

### Linux, macOS or Git Bash

1. Use an authenticated AWS CLI session in your own account. Mumbai is `ap-south-1` by default.
2. Ensure AWS CLI, AWS SAM CLI, Node.js and npm are available in the shell PATH.
3. Review `template.yaml`, `web.yaml`, and `scripts/deploy.sh`.
4. Run `bash ./scripts/deploy.sh`.

Run `./scripts/verify-deployment.sh` to check API health and print the web URL. The deployment creates billable AWS resources; check current pricing and account credits before proceeding.

The deployment creates an API Gateway HTTP API, Lambda function, three DynamoDB tables, CloudWatch log group(s), one S3 bucket, one CloudFront distribution and related IAM/CloudFormation resources. AWS charges may apply, especially for CloudFront requests/data transfer and resources retained after deletion. Check current AWS pricing and your account's free-tier/credit eligibility before deployment.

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

- The public demo API is unauthenticated and CORS is open for hackathon convenience. Use synthetic data only. Do not put names, phone numbers, precise household locations, health data or other personal/sensitive data in this prototype.
- Production use requires authenticated role-based access, verified NGOs/shelters, consent, data minimization, rate limiting/WAF, audit retention, operational support, and abuse controls.
- The delivery code is a demo acknowledgement, not proof that a real-world delivery occurred.
- Priority scores support human review; they must not be used as an automated eligibility or human-worthiness judgement.
- The API currently uses table scans for a small demonstration dataset. Production workloads should use access-pattern-driven keys and indexes.
- The DynamoDB tables use a CloudFormation retention policy so deleting the API stack does not silently erase the demo records. The frontend S3 bucket must be emptied before its web stack can be deleted. Review retained data and remove resources intentionally after the event.

## Demo sequence

See [`docs/demo-script.md`](docs/demo-script.md), [`docs/architecture.mmd`](docs/architecture.mmd), and [`docs/submission-checklist.md`](docs/submission-checklist.md).

## AI assistance disclosure

AI tools were used to accelerate implementation and documentation. The project owner must review, run, understand, and validate the submitted code and deployment and remains responsible for the final submission.
