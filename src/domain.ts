export type Urgency = 'Critical' | 'High' | 'Medium';
export type NeedStatus = 'OPEN' | 'ALLOCATED' | 'IN_DELIVERY' | 'FULFILLED';
export type DeliveryStatus = 'ASSIGNED' | 'PICKED_UP' | 'IN_DELIVERY' | 'DELIVERED';

export interface ShelterNeed {
  id: string;
  shelter: string;
  area: string;
  item: string;
  quantity: number;
  peopleAffected: number;
  urgency: Urgency;
  shortageDays: number;
  status: NeedStatus;
  createdAt: string;
  priorityScore?: number;
}

export interface StockItem {
  id: string;
  centre: string;
  item: string;
  area: string;
  quantity: number;
  reserved: number;
  updatedAt?: string;
}

export interface Delivery {
  id: string;
  needId: string;
  stockId: string;
  shelter: string;
  volunteer: string;
  item: string;
  quantity: number;
  status: DeliveryStatus;
  eta: string;
  verificationCode: string;
  createdAt: string;
}

export interface DashboardData {
  needs: ShelterNeed[];
  stock: StockItem[];
  deliveries: Delivery[];
  source: 'demo' | 'aws';
}

const urgencyWeight: Record<Urgency, number> = { Critical: 40, High: 27, Medium: 14 };

/** Explainable 0–100 decision-support score; not an eligibility or worthiness judgement. */
export function priorityScore(n: Pick<ShelterNeed, 'urgency' | 'peopleAffected' | 'shortageDays' | 'quantity'>): number {
  const people = Math.min(25, Math.round(n.peopleAffected / 4));
  const wait = Math.min(20, Math.max(0, n.shortageDays) * 4);
  const coverageNeed = Math.min(15, Math.round((n.quantity / Math.max(1, n.peopleAffected)) * 30));
  return Math.min(100, urgencyWeight[n.urgency] + people + wait + coverageNeed);
}

export function rankNeeds(needs: ShelterNeed[]): ShelterNeed[] {
  return needs
    .filter((n) => n.status === 'OPEN')
    .map((n) => ({ ...n, priorityScore: priorityScore(n) }))
    .sort((a, b) => (b.priorityScore ?? 0) - (a.priorityScore ?? 0));
}

export function reserveStock(stock: StockItem, quantity: number): StockItem {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error('Quantity must be a positive whole number');
  if (stock.quantity - stock.reserved < quantity) throw new Error('Not enough unreserved inventory');
  return { ...stock, reserved: stock.reserved + quantity };
}

export function finishDelivery(delivery: Delivery, code: string): Delivery {
  if (delivery.status !== 'PICKED_UP' && delivery.status !== 'IN_DELIVERY') {
    throw new Error('Pickup must be confirmed before delivery handoff');
  }
  if (code.trim().toUpperCase() !== delivery.verificationCode.toUpperCase()) {
    throw new Error('Verification code does not match');
  }
  return { ...delivery, status: 'DELIVERED' };
}
