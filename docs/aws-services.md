# AWS services and design notes

## Role-focused application portals

| Portal | URL path | Main responsibility |
|---|---|---|
| Shelter Portal | `/shelter` | Submit shelter needs and track request and delivery status. |
| Donation Centre Portal | `/donation-centre` | Record incoming donations and view total, available and reserved stock for the selected centre. |
| Coordinator Portal | `/coordinator` | Review all needs, prioritise requests, allocate stock, assign volunteers and verify handoffs. |

All three frontend routes use the same API Gateway and DynamoDB backend. In demo mode, browser local storage shares synthetic records between routes and open tabs. The current profile selectors are for demonstration only; they are not authentication or authorization. Backend role enforcement is not implemented.

## AWS service responsibilities

| Service | What it does in WinterRelief Hub | Why it is used |
|---|---|---|
| Amazon S3 Static Website Hosting | Hosts the built React frontend containing the three role-focused portal routes | Simple static website hosting for the hackathon demo |
| API Gateway HTTP API | Exposes endpoints for needs, inventory, dashboard and delivery actions | Serverless HTTP entry point |
| AWS Lambda | Validates requests, computes priorities, manages allocation and dispatch transitions | Runs backend logic without managing servers |
| Amazon DynamoDB | Stores shelter needs, donation stock and deliveries | Managed key-value/document storage |
| DynamoDB TransactWriteItems | Atomically reserves stock, changes need status and creates a delivery | Prevents partial or duplicate allocation when concurrent requests race |
| IAM | Scopes the Lambda function's data permissions to the three application tables | Resource-level permissions for the backend |
| CloudWatch Logs | Captures Lambda request and error logs | Troubleshooting and operational visibility |
| AWS SAM / CloudFormation | Creates backend and website resources from templates | Repeatable infrastructure deployment |

## Allocation transaction

1. Read the open need and candidate matching stock lot.
2. Apply a conditional update to the stock item so enough unreserved quantity must remain.
3. Apply a conditional update to the need so its status must still be `OPEN`.
4. Create a delivery record only if its ID does not already exist.
5. Commit the three operations using DynamoDB `TransactWriteItems`. If any condition fails, none of the transaction's writes are committed.

DynamoDB transactions provide all-or-nothing writes across items in the same account and Region. See the official [DynamoDB transaction documentation](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html).

## Hosting and security trade-offs

The current frontend is served directly by an S3 static website endpoint. It is HTTP-only (not HTTPS), and website files are publicly readable with `s3:GetObject`. CloudFront was not used because the AWS account could not create a CloudFront distribution until account verification. The deployment uses the S3 website error document fallback so direct portal paths can load the SPA entry point.

## Important prototype limits

The API is unauthenticated and CORS is open for the hackathon demo. The three URLs are separate role-focused screens, not security boundaries. A person can manually open another portal or call the API directly. Only synthetic records should be used. The tables use scans for a tiny dataset; production should switch to access-pattern-driven keys and indexes. Add Amazon Cognito or another identity provider, enforce role-based authorization in the backend, and add request throttling/WAF, audit controls and privacy review before using real people or organizations' data.
