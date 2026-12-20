import { CloudFormationClient, DescribeStacksCommand } from '@aws-sdk/client-cloudformation';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, BatchWriteCommand } from '@aws-sdk/lib-dynamodb';

const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-south-1';
const stackName = process.env.API_STACK_NAME || 'winterreliefhub-api';
const cf = new CloudFormationClient({ region });
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
const stack = await cf.send(new DescribeStacksCommand({ StackName: stackName }));
const outputs = Object.fromEntries((stack.Stacks?.[0]?.Outputs || []).map((item) => [item.OutputKey, item.OutputValue]));
for (const key of ['NeedsTableName', 'StockTableName', 'DeliveriesTableName']) {
  if (!outputs[key]) throw new Error(`CloudFormation output ${key} is missing. Deploy the API stack first.`);
}
const now = new Date().toISOString();
const records = [
  [outputs.NeedsTableName, [
    { id:'REQ-1042', shelter:'Udaan Community Shelter', area:'Mansarovar', item:'Blanket', quantity:100, peopleAffected:86, urgency:'Critical', shortageDays:4, status:'OPEN', createdAt:now },
    { id:'REQ-1038', shelter:'Seva Night Centre', area:'Sanganer', item:'Winter Kit', quantity:48, peopleAffected:44, urgency:'High', shortageDays:3, status:'OPEN', createdAt:now },
    { id:'REQ-1045', shelter:'Asha Care Home', area:'Jhotwara', item:'Blanket', quantity:65, peopleAffected:61, urgency:'High', shortageDays:2, status:'OPEN', createdAt:now },
    { id:'REQ-1031', shelter:'Nayi Disha Shelter', area:'Malviya Nagar', item:'Jacket', quantity:30, peopleAffected:26, urgency:'Medium', shortageDays:1, status:'OPEN', createdAt:now },
  ]],
  [outputs.StockTableName, [
    { id:'STK-201', centre:'Jaipur Care Depot', item:'Blanket', area:'Civil Lines', quantity:180, reserved:0, updatedAt:now },
    { id:'STK-202', centre:'Warm Hands Collection', item:'Winter Kit', area:'Mansarovar', quantity:90, reserved:0, updatedAt:now },
    { id:'STK-203', centre:'Community Donation Point', item:'Jacket', area:'Tonk Road', quantity:120, reserved:0, updatedAt:now },
  ]],
  [outputs.DeliveriesTableName, []],
];
for (const [table, items] of records) {
  for (let i = 0; i < items.length; i += 25) {
    const chunk = items.slice(i, i + 25);
    if (chunk.length) await ddb.send(new BatchWriteCommand({ RequestItems: { [table]: chunk.map((Item) => ({ PutRequest: { Item } })) } }));
  }
}
console.log('Synthetic demonstration records seeded. Do not treat them as real shelters or deliveries.');
