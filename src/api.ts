import type { DashboardData, Delivery, ShelterNeed, StockItem } from './domain';

const baseUrl = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env.VITE_API_BASE_URL?.replace(/\/$/, '');

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!baseUrl) throw new Error('AWS API is not configured');
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message ?? `API request failed (${response.status})`);
  return payload as T;
}

export const api = {
  configured: Boolean(baseUrl),
  dashboard: () => request<DashboardData>('/dashboard'),
  createNeed: (body: Omit<ShelterNeed, 'id' | 'status' | 'createdAt'>) => request<ShelterNeed>('/needs', { method: 'POST', body: JSON.stringify(body) }),
  addStock: (body: Omit<StockItem, 'id' | 'reserved'>) => request<StockItem>('/stock', { method: 'POST', body: JSON.stringify(body) }),
  allocate: (needId: string) => request<{ delivery: Delivery }>(`/needs/${needId}/allocate`, { method: 'POST' }),
  claim: (deliveryId: string, volunteer: string) => request<Delivery>(`/deliveries/${deliveryId}/claim`, { method: 'POST', body: JSON.stringify({ volunteer }) }),
  pickup: (deliveryId: string) => request<Delivery>(`/deliveries/${deliveryId}/pickup`, { method: 'POST' }),
  complete: (deliveryId: string, code: string) => request<{ id: string; status: string }>(`/deliveries/${deliveryId}/complete`, { method: 'POST', body: JSON.stringify({ code }) }),
};
