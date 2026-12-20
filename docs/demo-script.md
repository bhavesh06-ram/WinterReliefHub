# Three-minute demo script

**0:00–0:25 — Problem**  
Winter-aid donations are fragmented across collection points and shelters. Coordinators need to see urgent shortages, reserve stock without double-claims, and manage the last-mile delivery.

**0:25–0:55 — Platform**  
Open WinterRelief Hub. Point out the source badge. In demo mode, the Jaipur sample entities are synthetic. In deployed mode, the application reads from the AWS API.

**0:55–1:30 — Needs-first prioritization**  
Open Shelter Requests. Explain the score inputs: urgency, people affected, shortage duration, and quantity relative to people affected. It is transparent decision support, not an automated judgement of who deserves aid.

**1:30–2:05 — Inventory reservation**  
Allocate an open request with sufficient matching stock. Explain that the AWS backend uses a DynamoDB transaction with conditional writes across inventory, request status and delivery creation. Two concurrent claims cannot both reserve the same available units.

**2:05–2:35 — Volunteer dispatch**  
Open Deliveries. Claim a task, confirm pickup, then verify the handoff code. Show the status change and the updated stock/request state.

**2:35–3:00 — AWS architecture and impact**  
Explain: React frontend on private S3 origin behind CloudFront; API Gateway HTTP API; Node.js Lambda; DynamoDB; IAM and CloudWatch. Mention synthetic sample data and production next steps: partner verification, authenticated roles, privacy controls, rate limits and real delivery acknowledgements.

## AI assistance disclosure

“AI tools were used to accelerate implementation and documentation. I reviewed and tested the project and remain responsible for the submitted work.”
