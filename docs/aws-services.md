# AWS services and design notes

| Service | What it does in WinterRelief Hub | Why it is used |
|---|---|---|
| API Gateway HTTP API | REST interface for needs, inventory, dashboard and delivery actions | Serverless HTTP entry point |
| AWS Lambda | Validates requests, computes priorities, manages dispatch transitions | No server fleet to maintain |
| DynamoDB | Stores needs, donation stock and deliveries | Low-ops key-value/document storage |
| DynamoDB TransactWriteItems | Atomically reserves stock, changes need status and creates a delivery | Prevents a partial allocation when concurrent requests race |
| S3 | Private origin for static frontend build | Durable, low-ops static asset storage |
| CloudFront + OAC | HTTPS edge delivery to S3 while blocking public bucket access | CDN and private-origin access pattern |
| IAM | Scopes the function's data permissions to the three application tables | Least privilege at the resource level |
| CloudWatch Logs | Captures Lambda request/error logs for seven days | Troubleshooting and operational visibility |
| SAM / CloudFormation | Creates backend and frontend resources from templates | Repeatable infrastructure deployment |

## Allocation transaction

1. Read the open need and candidate matching stock lot.
2. Use a conditional update on stock: stock quantity must be at least the requested quantity, and the current reserved amount must not exceed the maximum that still leaves the requested units free.
3. Use a conditional update on the need: its status must still be `OPEN`.
4. Put a new delivery record only if its ID does not already exist.
5. Commit the three operations using DynamoDB `TransactWriteItems`. If any condition fails, none of the transaction's writes are committed and the API returns a conflict response.

DynamoDB transactions provide all-or-nothing writes across items in the same account and Region. See the official [DynamoDB transaction documentation](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html).

## Important prototype limits

The API is unauthenticated and CORS is open for an easy hackathon demo. Only synthetic records should be used. The tables use scans for a tiny dataset; production should switch to access-pattern-driven keys and indexes. Add Cognito or another identity provider, role-based authorization, request throttling/WAF, audit controls and privacy review before using real people or organizations' data.
