# WinterRelief Hub — Winter Hacks submission write-up

## One-line summary

WinterRelief Hub is a winter-aid coordination prototype that helps relief coordinators prioritize shelter shortages, reserve donation inventory without double-allocation, and coordinate volunteer handoffs.

## Problem

During winter relief efforts, shelter requests, donation inventory, and volunteer delivery updates can be fragmented across messages and spreadsheets. This makes it difficult to see which shortage is most urgent, know how much stock is actually free, and coordinate a reliable handoff.

## Solution

WinterRelief Hub brings three operational records into one workflow: shelter needs, donation stock lots, and deliveries. A transparent needs-first score helps coordinators review the queue. When a request is allocated, the backend reserves matching stock and creates a delivery task in one DynamoDB transaction. Volunteers claim tasks, confirm pickup, and complete a handoff using a verification code. The dashboard then reflects the updated request, inventory, and delivery state.

## What is distinctive

- Prioritization is explainable: score components are visible and capped. It is decision support for a human coordinator, not an automated eligibility or worthiness judgement.
- Inventory is concurrency-aware: DynamoDB transactional writes and conditions protect a stock lot from concurrent over-allocation.
- Handoffs have explicit workflow states: assigned → picked up → delivered.
- The prototype includes both a synthetic local demo mode and a deployable AWS serverless backend.

## AWS services used

- **Amazon API Gateway HTTP API:** exposes the REST endpoints.
- **AWS Lambda:** executes request validation, scoring, allocation and delivery state transitions.
- **Amazon DynamoDB:** stores needs, inventory and deliveries; transactions keep reservation updates consistent.
- **Amazon S3:** stores the built frontend privately.
- **Amazon CloudFront:** serves the frontend over HTTPS using Origin Access Control to keep the S3 bucket private.
- **AWS IAM:** grants the Lambda function access to only the three application tables and normal execution logging.
- **Amazon CloudWatch Logs:** captures backend logs with a seven-day retention setting.
- **AWS SAM / CloudFormation:** defines and deploys the infrastructure as code.

## Architecture

React + TypeScript frontend → CloudFront → private S3 bucket. Frontend API requests go to API Gateway → Lambda → DynamoDB. Lambda logs go to CloudWatch. `docs/architecture.mmd` contains the architecture flowchart source.

## Demo data and responsible-use boundary

All Jaipur shelters, centres, volunteers, donation quantities and deliveries in the demo are synthetic. No real NGO partnership, real distribution, beneficiary outcome or live inventory is claimed. The app is a hackathon prototype, not a live relief service. Real deployment requires verified partners, authentication, role-based authorization, privacy controls and operational oversight.

## Testing

The repository includes unit tests for score ordering, exclusion of allocated requests, quantity validation, over-reservation rejection and handoff-code verification. `node scripts/domain-smoke-test.mjs` also runs domain smoke checks without installing frontend packages. CI runs the frontend test and build commands after npm dependencies are installed.

## AI assistance disclosure

AI tools were used to accelerate implementation and documentation. The project owner reviewed the code and remains responsible for validating and explaining the final submission.
