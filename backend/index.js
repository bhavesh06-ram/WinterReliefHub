'use strict';

const crypto = require('node:crypto');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, ScanCommand, GetCommand, PutCommand, UpdateCommand, TransactWriteCommand } = require('@aws-sdk/lib-dynamodb');

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const TABLES = {
  needs: process.env.NEEDS_TABLE,
  stock: process.env.STOCK_TABLE,
  deliveries: process.env.DELIVERIES_TABLE,
};

function response(statusCode, payload) {
  return { statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(payload) };
}
function parseBody(event) {
  if (!event.body) return {};
  try { return JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body); }
  catch { const error = new Error('Request body must be valid JSON.'); error.statusCode = 400; throw error; }
}
function requireText(value, label, max = 100) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    const error = new Error(`${label} is required and must be at most ${max} characters.`); error.statusCode = 400; throw error;
  }
  return value.trim();
}
function requirePositiveInteger(value, label) {
  if (!Number.isInteger(value) || value <= 0 || value > 100000) {
    const error = new Error(`${label} must be a positive whole number.`); error.statusCode = 400; throw error;
  }
  return value;
}
function route(event) {
  const method = event.requestContext?.http?.method || event.httpMethod || 'GET';
  const path = (event.rawPath || event.path || '/').replace(/\/$/, '') || '/';
  return { method: method.toUpperCase(), path };
}
async function scan(tableName) {
  const result = await client.send(new ScanCommand({ TableName: tableName }));
  return result.Items || [];
}
async function get(tableName, id) {
  const result = await client.send(new GetCommand({ TableName: tableName, Key: { id } }));
  return result.Item;
}
async function getDashboard() {
  const [needs, stock, deliveries] = await Promise.all([scan(TABLES.needs), scan(TABLES.stock), scan(TABLES.deliveries)]);
  return { needs, stock, deliveries, source: 'aws' };
}

async function createNeed(body) {
  const urgency = body.urgency;
  if (!['Critical', 'High', 'Medium'].includes(urgency)) { const error = new Error('Urgency must be Critical, High or Medium.'); error.statusCode = 400; throw error; }
  const item = {
    id: `REQ-${crypto.randomUUID()}`,
    shelter: requireText(body.shelter, 'Shelter name'),
    area: requireText(body.area, 'Area'),
    item: requireText(body.item, 'Aid category', 40),
    quantity: requirePositiveInteger(body.quantity, 'Quantity'),
    peopleAffected: requirePositiveInteger(body.peopleAffected, 'People affected'),
    urgency,
    shortageDays: Number.isInteger(body.shortageDays) && body.shortageDays >= 0 ? Math.min(body.shortageDays, 365) : 0,
    status: 'OPEN',
    createdAt: new Date().toISOString(),
  };
  await client.send(new PutCommand({ TableName: TABLES.needs, Item: item, ConditionExpression: 'attribute_not_exists(id)' }));
  return item;
}

async function createStock(body) {
  const quantity = requirePositiveInteger(body.quantity, 'Quantity');
  const item = {
    id: `STK-${crypto.randomUUID()}`,
    centre: requireText(body.centre, 'Donation centre'),
    area: requireText(body.area, 'Area'),
    item: requireText(body.item, 'Aid category', 40),
    quantity,
    reserved: 0,
    updatedAt: new Date().toISOString(),
  };
  await client.send(new PutCommand({ TableName: TABLES.stock, Item: item, ConditionExpression: 'attribute_not_exists(id)' }));
  return item;
}

function urgencyBase(urgency) { return ({ Critical: 40, High: 27, Medium: 14 })[urgency] || 0; }
function scoreNeed(n) {
  const people = Math.min(25, Math.round((n.peopleAffected || 0) / 4));
  const wait = Math.min(20, Math.max(0, n.shortageDays || 0) * 4);
  const coverage = Math.min(15, Math.round(((n.quantity || 0) / Math.max(1, n.peopleAffected || 0)) * 30));
  return Math.min(100, urgencyBase(n.urgency) + people + wait + coverage);
}

async function allocateNeed(needId) {
  const need = await get(TABLES.needs, needId);
  if (!need) return response(404, { message: 'Shelter request was not found.' });
  if (need.status !== 'OPEN') return response(409, { message: 'This request is no longer open for allocation.' });
  const stock = (await scan(TABLES.stock))
    .filter((lot) => lot.item.toLowerCase() === need.item.toLowerCase() && lot.quantity - lot.reserved >= need.quantity)
    .sort((a, b) => (a.quantity - a.reserved) - (b.quantity - b.reserved))[0];
  if (!stock) return response(409, { message: `No single stock lot currently has ${need.quantity} unreserved ${need.item.toLowerCase()} units.` });

  const now = new Date().toISOString();
  const delivery = {
    id: `DLV-${crypto.randomUUID()}`,
    needId: need.id,
    stockId: stock.id,
    shelter: need.shelter,
    volunteer: 'Unassigned',
    item: need.item,
    quantity: need.quantity,
    status: 'ASSIGNED',
    eta: 'Awaiting volunteer',
    verificationCode: String(crypto.randomInt(1000, 10000)),
    createdAt: now,
  };
  try {
    await client.send(new TransactWriteCommand({ TransactItems: [
      { Update: { TableName: TABLES.stock, Key: { id: stock.id }, UpdateExpression: 'SET #reserved = #reserved + :quantity, updatedAt = :now', ConditionExpression: 'quantity >= :quantity AND #reserved <= :maxReserved', ExpressionAttributeNames: { '#reserved': 'reserved' }, ExpressionAttributeValues: { ':quantity': need.quantity, ':maxReserved': stock.quantity - need.quantity, ':now': now } } },
      { Update: { TableName: TABLES.needs, Key: { id: need.id }, UpdateExpression: 'SET #status = :allocated, allocatedAt = :now', ConditionExpression: '#status = :open', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':allocated': 'ALLOCATED', ':open': 'OPEN', ':now': now } } },
      { Put: { TableName: TABLES.deliveries, Item: delivery, ConditionExpression: 'attribute_not_exists(id)' } },
    ] }));
  } catch (error) {
    if (error.name === 'TransactionCanceledException') return response(409, { message: 'Inventory or request changed during allocation. Refresh and try again.' });
    throw error;
  }
  return response(201, { delivery });
}

async function claimDelivery(deliveryId, body) {
  const volunteer = requireText(body.volunteer, 'Volunteer name');
  try {
    const result = await client.send(new UpdateCommand({
      TableName: TABLES.deliveries, Key: { id: deliveryId },
      UpdateExpression: 'SET volunteer = :volunteer, claimedAt = :now',
      ConditionExpression: '#status = :assigned AND volunteer = :unassigned',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: { ':volunteer': volunteer, ':now': new Date().toISOString(), ':assigned': 'ASSIGNED', ':unassigned': 'Unassigned' },
      ReturnValues: 'ALL_NEW',
    }));
    return response(200, result.Attributes);
  } catch (error) {
    if (error.name === 'ConditionalCheckFailedException') return response(409, { message: 'This delivery has already been claimed or is not available.' });
    throw error;
  }
}

async function pickupDelivery(deliveryId) {
  try {
    const result = await client.send(new UpdateCommand({
      TableName: TABLES.deliveries, Key: { id: deliveryId },
      UpdateExpression: 'SET #status = :picked, pickedUpAt = :now',
      ConditionExpression: '#status = :assigned AND volunteer <> :unassigned',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: { ':picked': 'PICKED_UP', ':assigned': 'ASSIGNED', ':unassigned': 'Unassigned', ':now': new Date().toISOString() },
      ReturnValues: 'ALL_NEW',
    }));
    return response(200, result.Attributes);
  } catch (error) {
    if (error.name === 'ConditionalCheckFailedException') return response(409, { message: 'Assign a volunteer before confirming pickup, or the delivery has already moved forward.' });
    throw error;
  }
}

async function completeDelivery(deliveryId, body) {
  const code = requireText(body.code, 'Handoff code', 12);
  const delivery = await get(TABLES.deliveries, deliveryId);
  if (!delivery) return response(404, { message: 'Delivery was not found.' });
  const need = await get(TABLES.needs, delivery.needId);
  if (!need) return response(409, { message: 'Linked shelter request was not found.' });
  try {
    await client.send(new TransactWriteCommand({ TransactItems: [
      { Update: { TableName: TABLES.deliveries, Key: { id: deliveryId }, UpdateExpression: 'SET #status = :delivered, deliveredAt = :now', ConditionExpression: '#status = :picked AND verificationCode = :code', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':delivered': 'DELIVERED', ':picked': 'PICKED_UP', ':code': code, ':now': new Date().toISOString() } } },
      { Update: { TableName: TABLES.stock, Key: { id: delivery.stockId }, UpdateExpression: 'SET quantity = quantity - :quantity, #reserved = #reserved - :quantity, updatedAt = :now', ConditionExpression: 'quantity >= :quantity AND #reserved >= :quantity', ExpressionAttributeNames: { '#reserved': 'reserved' }, ExpressionAttributeValues: { ':quantity': delivery.quantity, ':now': new Date().toISOString() } } },
      { Update: { TableName: TABLES.needs, Key: { id: need.id }, UpdateExpression: 'SET #status = :fulfilled, fulfilledAt = :now', ConditionExpression: '#status = :allocated', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':fulfilled': 'FULFILLED', ':allocated': 'ALLOCATED', ':now': new Date().toISOString() } } },
    ] }));
  } catch (error) {
    if (error.name === 'TransactionCanceledException') return response(409, { message: 'Handoff code is incorrect or the delivery state changed. Refresh and verify again.' });
    throw error;
  }
  return response(200, { id: deliveryId, status: 'DELIVERED' });
}

exports.handler = async (event) => {
  try {
    const { method, path } = route(event);
    if (method === 'GET' && path === '/health') return response(200, { ok: true, service: 'winter-relief-hub-api' });
    if (method === 'GET' && path === '/dashboard') return response(200, await getDashboard());
    if (method === 'GET' && path === '/needs') return response(200, await scan(TABLES.needs));
    if (method === 'GET' && path === '/stock') return response(200, await scan(TABLES.stock));
    if (method === 'GET' && path === '/deliveries') return response(200, await scan(TABLES.deliveries));
    const body = parseBody(event);
    if (method === 'POST' && path === '/needs') return response(201, await createNeed(body));
    if (method === 'POST' && path === '/stock') return response(201, await createStock(body));
    let match = path.match(/^\/needs\/([^/]+)\/allocate$/);
    if (method === 'POST' && match) return await allocateNeed(decodeURIComponent(match[1]));
    match = path.match(/^\/deliveries\/([^/]+)\/claim$/);
    if (method === 'POST' && match) return await claimDelivery(decodeURIComponent(match[1]), body);
    match = path.match(/^\/deliveries\/([^/]+)\/pickup$/);
    if (method === 'POST' && match) return await pickupDelivery(decodeURIComponent(match[1]));
    match = path.match(/^\/deliveries\/([^/]+)\/complete$/);
    if (method === 'POST' && match) return await completeDelivery(decodeURIComponent(match[1]), body);
    return response(404, { message: 'Route not found.' });
  } catch (error) {
    console.error('Request failed', { name: error.name, message: error.message });
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    return response(statusCode, { message: statusCode === 500 ? 'Internal server error.' : error.message });
  }
};
