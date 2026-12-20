import type { DashboardData } from './domain';

// All entities below are synthetic sample records for the hackathon demonstration.
export const demoData: DashboardData = {
  source: 'demo',
  needs: [
    { id: 'REQ-1042', shelter: 'Udaan Community Shelter', area: 'Mansarovar', item: 'Blanket', quantity: 100, peopleAffected: 86, urgency: 'Critical', shortageDays: 4, status: 'OPEN', createdAt: '2026-12-20T08:00:00.000Z' },
    { id: 'REQ-1038', shelter: 'Seva Night Centre', area: 'Sanganer', item: 'Winter Kit', quantity: 48, peopleAffected: 44, urgency: 'High', shortageDays: 3, status: 'OPEN', createdAt: '2026-12-20T09:30:00.000Z' },
    { id: 'REQ-1045', shelter: 'Asha Care Home', area: 'Jhotwara', item: 'Blanket', quantity: 65, peopleAffected: 61, urgency: 'High', shortageDays: 2, status: 'OPEN', createdAt: '2026-12-20T10:15:00.000Z' },
    { id: 'REQ-1031', shelter: 'Nayi Disha Shelter', area: 'Malviya Nagar', item: 'Jacket', quantity: 30, peopleAffected: 26, urgency: 'Medium', shortageDays: 1, status: 'OPEN', createdAt: '2026-12-20T12:00:00.000Z' },
    { id: 'REQ-1029', shelter: 'Sahara Community Point', area: 'Vaishali Nagar', item: 'Blanket', quantity: 40, peopleAffected: 35, urgency: 'Medium', shortageDays: 2, status: 'ALLOCATED', createdAt: '2026-12-19T13:00:00.000Z' },
  ],
  stock: [
    { id: 'STK-201', centre: 'Jaipur Care Depot', item: 'Blanket', area: 'Civil Lines', quantity: 180, reserved: 40 },
    { id: 'STK-202', centre: 'Warm Hands Collection', item: 'Winter Kit', area: 'Mansarovar', quantity: 90, reserved: 18 },
    { id: 'STK-203', centre: 'Community Donation Point', item: 'Jacket', area: 'Tonk Road', quantity: 120, reserved: 22 },
  ],
  deliveries: [
    { id: 'DLV-7001', needId: 'REQ-1029', stockId: 'STK-201', shelter: 'Sahara Community Point', volunteer: 'Aarav Mehta', item: 'Blanket', quantity: 40, status: 'PICKED_UP', eta: 'Today, 7:30 PM', verificationCode: '4821', createdAt: '2026-12-20T11:00:00.000Z' },
    { id: 'DLV-6998', needId: 'REQ-1045', stockId: 'STK-203', shelter: 'Asha Care Home', volunteer: 'Riya Sharma', item: 'Jacket', quantity: 20, status: 'ASSIGNED', eta: 'Today, 8:15 PM', verificationCode: '7392', createdAt: '2026-12-20T12:30:00.000Z' },
  ],
};
