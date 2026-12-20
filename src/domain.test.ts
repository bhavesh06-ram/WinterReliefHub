import { describe, expect, it } from 'vitest';
import { finishDelivery, priorityScore, rankNeeds, reserveStock, type Delivery, type ShelterNeed, type StockItem } from './domain';

const need = (id: string, urgency: ShelterNeed['urgency']): ShelterNeed => ({
  id, shelter: 'Test Shelter', area: 'Jaipur', item: 'Blanket', quantity: 30,
  peopleAffected: 40, urgency, shortageDays: 2, status: 'OPEN', createdAt: '2026-12-20T00:00:00.000Z',
});
const stock: StockItem = { id: 'STK-1', centre: 'Test Depot', area: 'Jaipur', item: 'Blanket', quantity: 10, reserved: 2 };
const delivery: Delivery = { id: 'D-1', needId: 'N-1', stockId: 'S-1', shelter: 'Test', volunteer: 'V', item: 'Blanket', quantity: 2, status: 'PICKED_UP', eta: 'Today', verificationCode: '4821', createdAt: '2026-12-20T00:00:00.000Z' };

describe('needs-first prioritization', () => {
  it('scores critical above medium for otherwise identical requests', () => expect(priorityScore(need('a', 'Critical'))).toBeGreaterThan(priorityScore(need('b', 'Medium'))));
  it('sorts the highest priority first', () => expect(rankNeeds([need('m', 'Medium'), need('c', 'Critical')])[0].id).toBe('c'));
  it('excludes allocated requests from the open queue', () => expect(rankNeeds([{ ...need('a', 'Critical'), status: 'ALLOCATED' }])).toHaveLength(0));
});

describe('inventory reservation', () => {
  it('increments reserved units without changing total quantity', () => expect(reserveStock(stock, 3)).toEqual({ ...stock, reserved: 5 }));
  it('rejects oversubscription', () => expect(() => reserveStock(stock, 9)).toThrow(/Not enough/));
  it('rejects zero and fractional quantities', () => { expect(() => reserveStock(stock, 0)).toThrow(/positive/); expect(() => reserveStock(stock, 1.5)).toThrow(/positive/); });
});

describe('handoff verification', () => {
  it('rejects an incorrect code', () => expect(() => finishDelivery(delivery, '0000')).toThrow(/does not match/));
  it('marks a correctly verified handoff as delivered', () => expect(finishDelivery(delivery, '4821').status).toBe('DELIVERED'));
  it('does not allow delivery verification before pickup', () => expect(() => finishDelivery({ ...delivery, status: 'ASSIGNED' }, '4821')).toThrow(/Pickup must be confirmed/));
});
