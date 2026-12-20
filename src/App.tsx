import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity, ArrowRight, ArrowUpRight, Boxes, Building2, CheckCircle2, ChevronRight,
  ClipboardCheck, ClipboardList, HeartHandshake, Home, Info, MapPin, Package, Plus, RefreshCw,
  ShieldCheck, Truck, UserRound, Warehouse, X,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from './api';
import { demoData } from './demoData';
import { priorityScore, rankNeeds, reserveStock, type DashboardData, type Delivery, type ShelterNeed, type StockItem } from './domain';

type Tab = 'Overview' | 'Requests' | 'Inventory' | 'Deliveries';
type Modal = 'request' | 'stock' | 'claim' | 'pickup' | 'complete' | null;
const navItems = [
  { key: 'Overview' as const, label: 'Overview', icon: Home },
  { key: 'Requests' as const, label: 'Shelter requests', icon: ClipboardList },
  { key: 'Inventory' as const, label: 'Donation inventory', icon: Boxes },
  { key: 'Deliveries' as const, label: 'Volunteer dispatch', icon: Truck },
];
const emptyNeed = { shelter: '', area: '', item: 'Blanket', quantity: '30', peopleAffected: '25', urgency: 'High', shortageDays: '1' };
const emptyStock = { centre: '', area: '', item: 'Blanket', quantity: '40' };

export default function App() {
  const [tab, setTab] = useState<Tab>('Overview');
  const [data, setData] = useState<DashboardData>(demoData);
  const [mode, setMode] = useState<'demo' | 'aws'>('demo');
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [needForm, setNeedForm] = useState(emptyNeed);
  const [stockForm, setStockForm] = useState(emptyStock);
  const [volunteer, setVolunteer] = useState('');
  const [handoffCode, setHandoffCode] = useState('');

  function notify(message: string) { setToast(message); }

  const refresh = useCallback(async () => {
    if (!api.configured) return;
    setBusy(true);
    try {
      const fresh = await api.dashboard();
      setData({ ...fresh, source: 'aws' });
      setMode('aws');
    } catch (error) {
      setMode('demo');
      notify(error instanceof Error ? `AWS API unavailable; using demo mode (${error.message})` : 'AWS API unavailable; using demo mode');
    } finally {
      setBusy(false);
    }
  // notify is intentionally stable through a functional state setter.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const needs = data.needs;
  const stock = data.stock;
  const deliveries = data.deliveries;
  const ranked = useMemo(() => rankNeeds(needs), [needs]);
  const available = stock.reduce((sum, item) => sum + Math.max(0, item.quantity - item.reserved), 0);
  const activeDeliveries = deliveries.filter((item) => item.status !== 'DELIVERED').length;
  const deliveredUnits = deliveries.filter((item) => item.status === 'DELIVERED').reduce((sum, item) => sum + item.quantity, 0);
  const selectedDelivery = deliveries.find((item) => item.id === selectedId);
  const chartData = stock.map((item) => ({
    name: item.item,
    Available: Math.max(0, item.quantity - item.reserved),
    Reserved: item.reserved,
  }));
  const shelterSuggestions = Array.from(new Set(needs.map((need) => need.shelter))).sort();
  const areaSuggestions = Array.from(new Set([
    ...needs.map((need) => need.area),
    ...stock.map((item) => item.area),
    'Mansarovar', 'Sanganer', 'Jhotwara', 'Malviya Nagar', 'Vaishali Nagar',
    'Civil Lines', 'Tonk Road', 'Jagatpura', 'Vidhyadhar Nagar',
  ])).sort();
  const donationCentreSuggestions = Array.from(new Set(stock.map((item) => item.centre))).sort();
  const volunteerSuggestions = Array.from(new Set(
    deliveries.map((item) => item.volunteer).filter((name) => name !== 'Unassigned'),
  )).sort();

  function updateLocal(mutator: (previous: DashboardData) => DashboardData) {
    setData((previous) => ({ ...mutator(previous), source: mode }));
  }

  async function createNeed() {
    const quantity = Number(needForm.quantity);
    const peopleAffected = Number(needForm.peopleAffected);
    const shortageDays = Number(needForm.shortageDays);
    if (!needForm.shelter.trim() || !needForm.area.trim() || !Number.isInteger(quantity) || quantity < 1 || !Number.isInteger(peopleAffected) || peopleAffected < 1) {
      notify('Enter a shelter, area, and valid positive quantities.'); return;
    }
    setBusy(true);
    try {
      if (mode === 'aws') {
        await api.createNeed({ shelter: needForm.shelter.trim(), area: needForm.area.trim(), item: needForm.item, quantity, peopleAffected, urgency: needForm.urgency as ShelterNeed['urgency'], shortageDays });
        await refresh();
      } else {
        const created: ShelterNeed = {
          id: `DEMO-${Math.floor(Date.now() / 1000)}`, shelter: needForm.shelter.trim(), area: needForm.area.trim(),
          item: needForm.item, quantity, peopleAffected, urgency: needForm.urgency as ShelterNeed['urgency'],
          shortageDays, status: 'OPEN', createdAt: new Date().toISOString(),
        };
        updateLocal((previous) => ({ ...previous, needs: [created, ...previous.needs] }));
      }
      setModal(null); setNeedForm(emptyNeed); notify('Shelter request added to the priority queue.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not create request'); }
    finally { setBusy(false); }
  }

  async function addStock() {
    const quantity = Number(stockForm.quantity);
    if (!stockForm.centre.trim() || !stockForm.area.trim() || !Number.isInteger(quantity) || quantity < 1) {
      notify('Enter a donation centre, area, and valid quantity.'); return;
    }
    setBusy(true);
    try {
      if (mode === 'aws') {
        await api.addStock({ centre: stockForm.centre.trim(), area: stockForm.area.trim(), item: stockForm.item, quantity });
        await refresh();
      } else {
        const item: StockItem = { id: `DEMO-STK-${Date.now()}`, centre: stockForm.centre.trim(), area: stockForm.area.trim(), item: stockForm.item, quantity, reserved: 0 };
        updateLocal((previous) => ({ ...previous, stock: [item, ...previous.stock] }));
      }
      setModal(null); setStockForm(emptyStock); notify('Donation stock recorded.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not add stock'); }
    finally { setBusy(false); }
  }

  async function allocate(need: ShelterNeed) {
    setBusy(true);
    try {
      if (mode === 'aws') {
        await api.allocate(need.id); await refresh();
      } else {
        const candidate = stock.find((item) => item.item.toLowerCase() === need.item.toLowerCase() && item.quantity - item.reserved >= need.quantity);
        if (!candidate) throw new Error(`Not enough unreserved ${need.item.toLowerCase()} inventory for this request.`);
        const nextStock = reserveStock(candidate, need.quantity);
        const delivery: Delivery = {
          id: `DEMO-DLV-${Date.now()}`, needId: need.id, stockId: candidate.id, shelter: need.shelter,
          volunteer: 'Unassigned', item: need.item, quantity: need.quantity, status: 'ASSIGNED',
          eta: 'Awaiting volunteer', verificationCode: String(Math.floor(1000 + Math.random() * 9000)), createdAt: new Date().toISOString(),
        };
        updateLocal((previous) => ({
          ...previous,
          stock: previous.stock.map((item) => item.id === nextStock.id ? nextStock : item),
          needs: previous.needs.map((item) => item.id === need.id ? { ...item, status: 'ALLOCATED' } : item),
          deliveries: [delivery, ...previous.deliveries],
        }));
      }
      notify(`Inventory reserved and delivery created for ${need.shelter}.`);
    } catch (error) { notify(error instanceof Error ? error.message : 'Allocation failed'); }
    finally { setBusy(false); }
  }

  async function claimDelivery() {
    if (!selectedId || !volunteer.trim()) { notify('Enter a volunteer name.'); return; }
    setBusy(true);
    try {
      if (mode === 'aws') { await api.claim(selectedId, volunteer.trim()); await refresh(); }
      else updateLocal((previous) => ({ ...previous, deliveries: previous.deliveries.map((item) => item.id === selectedId ? { ...item, volunteer: volunteer.trim() } : item) }));
      setModal(null); setVolunteer(''); notify('Volunteer assigned to the delivery.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not claim delivery'); }
    finally { setBusy(false); }
  }

  async function pickupDelivery() {
    if (!selectedId) return;
    setBusy(true);
    try {
      if (mode === 'aws') { await api.pickup(selectedId); await refresh(); }
      else updateLocal((previous) => ({ ...previous, deliveries: previous.deliveries.map((item) => item.id === selectedId ? { ...item, status: 'PICKED_UP' } : item) }));
      setModal(null); notify('Pickup confirmed. Handoff can now be verified.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not confirm pickup'); }
    finally { setBusy(false); }
  }

  async function completeDelivery() {
    if (!selectedId) return;
    setBusy(true);
    try {
      if (mode === 'aws') { await api.complete(selectedId, handoffCode); await refresh(); }
      else {
        if (!selectedDelivery) throw new Error('Delivery not found');
        if (handoffCode.trim() !== selectedDelivery.verificationCode) throw new Error('Verification code does not match.');
        updateLocal((previous) => ({
          ...previous,
          deliveries: previous.deliveries.map((item) => item.id === selectedId ? { ...item, status: 'DELIVERED' } : item),
          needs: previous.needs.map((item) => item.id === selectedDelivery.needId ? { ...item, status: 'FULFILLED' } : item),
          stock: previous.stock.map((item) => item.id === selectedDelivery.stockId ? { ...item, quantity: item.quantity - selectedDelivery.quantity, reserved: item.reserved - selectedDelivery.quantity } : item),
        }));
      }
      setModal(null); setHandoffCode(''); notify('Handoff verified. Delivery marked complete.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not verify handoff'); }
    finally { setBusy(false); }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand"><div className="brandmark"><HeartHandshake size={23} /></div><div><h1>WinterRelief Hub</h1><p>Community dispatch network</p></div></div>
        <div className="top-actions">
          <span className={`pill ${mode === 'aws' ? 'live-pill' : 'sample-pill'}`}>● {mode === 'aws' ? 'AWS CONNECTED' : 'SYNTHETIC DEMO DATA'}</span>
          <span className="pill location-pill">Jaipur, Rajasthan <MapPin size={12} /></span>
          <button className="icon-button" aria-label="Refresh dashboard" onClick={() => void refresh()} disabled={busy}><RefreshCw size={15} className={busy ? 'spin' : ''} /></button>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <div className="side-label">Workspace</div>
          {navItems.map(({ key, label, icon: Icon }) => (
            <button key={key} className={`nav-item ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>
              <Icon size={16} />{label}{tab === key && <ChevronRight size={14} className="nav-arrow" />}
            </button>
          ))}
          <div className="side-foot"><ShieldCheck size={15} /><b>{mode === 'aws' ? 'AWS API mode' : 'Demo mode'}</b><br />{mode === 'aws' ? 'Data is served by your deployed AWS backend.' : 'Sample records are synthetic and changes stay in this browser session.'}</div>
        </aside>

        <main className="main-content">
          <div className="page-heading">
            <div className="page-heading-copy">
              <div className="eyebrow">Winter response · Operations workspace</div>
              <h2>{tab === 'Overview' ? 'Winter relief command centre' : tab === 'Requests' ? 'Shelter requests' : tab === 'Inventory' ? 'Donation inventory' : 'Volunteer dispatch'}</h2>
              <p>{tab === 'Overview' ? 'See what is needed, what is available and where each delivery stands.' : tab === 'Requests' ? 'Review incoming shelter shortages and reserve matching aid.' : tab === 'Inventory' ? 'Record incoming donations and track unreserved stock.' : 'Assign volunteers, confirm collection and verify shelter handoffs.'}</p>
              <div className="responsibility-note">
                <span className="responsibility-tag">WHO USES THIS</span>
                <div>
                  <strong>{tab === 'Overview' ? 'Relief coordinator' : tab === 'Requests' ? 'Shelter representative + relief coordinator' : tab === 'Inventory' ? 'Donation-centre operator / warehouse team' : 'Volunteer + relief coordinator'}</strong>
                  <span>{tab === 'Overview' ? 'Reviews the full operation, checks the priority queue and follows progress.' : tab === 'Requests' ? 'The shelter shares its shortage; the coordinator reviews details and allocates aid.' : tab === 'Inventory' ? 'Records donated blankets, jackets and winter kits so stock can be allocated.' : 'The volunteer accepts the task and confirms pickup; the receiving shelter verifies handoff.'}</span>
                </div>
              </div>
            </div>
            {tab !== 'Deliveries' && <button className="primary-button" onClick={() => { if (tab === 'Inventory') setModal('stock'); else setModal('request'); }}><Plus size={15} />{tab === 'Inventory' ? 'Record donation' : tab === 'Requests' ? 'Create request' : 'New shelter request'}</button>}
          </div>

          <section className="stats-grid">
            <StatCard label="Open shelter needs" value={String(needs.filter((n) => n.status === 'OPEN').length).padStart(2, '0')} note="Awaiting allocation" icon={<ClipboardList size={16} />} />
            <StatCard label="Available items" value={String(available)} note="Unreserved stock units" icon={<Package size={16} />} />
            <StatCard label="Active deliveries" value={String(activeDeliveries).padStart(2, '0')} note="In volunteer workflow" icon={<Truck size={16} />} />
            <StatCard label="Aid units delivered" value={String(deliveredUnits)} note="Verified demo handoffs" icon={<CheckCircle2 size={16} />} />
          </section>

          {tab === 'Overview' && <section className="panel role-guide">
            <div className="role-guide-head">
              <div>
                <div className="eyebrow">ONE SHARED WORKSPACE</div>
                <h3>Four responsibilities. One coordinated workflow.</h3>
                <p>Each person has a clear part to play. The coordinator keeps the full operation moving.</p>
              </div>
              <span className="shared-console-pill"><ShieldCheck size={13} /> Shared demo console</span>
            </div>
            <div className="role-grid">
              <RoleCard step="01" title="Shelter representative" description="Shares the shelter name, location, item shortage, quantity and urgency." tone="shelter-role" icon={<Building2 size={19} />} />
              <RoleCard step="02" title="Relief coordinator" description="Reviews the priority queue, checks stock and allocates suitable donations." tone="coord-role" icon={<ClipboardCheck size={19} />} />
              <RoleCard step="03" title="Donation-centre operator" description="Records incoming blankets, jackets and winter kits with their available quantity." tone="stock-role" icon={<Warehouse size={19} />} />
              <RoleCard step="04" title="Volunteer" description="Takes an assigned delivery, confirms collection and completes the handoff." tone="volunteer-role" icon={<UserRound size={19} />} />
            </div>
            <div className="workflow-note">
              <b>WORKFLOW</b><span>Need reported</span><ArrowRight size={14} /><span>Coordinator prioritizes</span><ArrowRight size={14} /><span>Stock reserved</span><ArrowRight size={14} /><span>Volunteer delivers</span><ArrowRight size={14} /><span>Shelter verifies</span>
            </div>
            <div className="role-disclaimer"><Info size={14} /> Prototype note: all four responsibilities are currently handled inside this one shared console. Separate logins and role permissions are not implemented yet.</div>
          </section>}

          {tab === 'Overview' && <div className="content-grid">
            <div>
              <section className="panel">
                <div className="panel-head"><div><h3>Needs-first priority queue</h3><div className="sub">Open requests ranked by explainable urgency score</div></div><button className="text-button" onClick={() => setTab('Requests')}>View all <ArrowUpRight size={12} /></button></div>
                {ranked.slice(0, 4).map((need, index) => <PriorityRow key={need.id} need={need} rank={index + 1} onAllocate={() => void allocate(need)} />)}
                {ranked.length === 0 && <div className="empty-state">All current requests have been allocated.</div>}
              </section>
              <section className="panel">
                <div className="panel-head"><div><h3>Inventory at a glance</h3><div className="sub">Available versus committed aid units</div></div><button className="text-button" onClick={() => setTab('Inventory')}>Manage <ArrowUpRight size={12} /></button></div>
                <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} barGap={7}><CartesianGrid stroke="#e6edf4" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={{ fill: '#66768b', fontSize: 10 }} axisLine={false} tickLine={false} /><YAxis tick={{ fill: '#66768b', fontSize: 10 }} axisLine={false} tickLine={false} /><Tooltip contentStyle={{ background: '#ffffff', border: '1px solid #dbe5ef', borderRadius: 9, color: '#172b43' }} /><Bar dataKey="Available" fill="#159b83" radius={[5, 5, 0, 0]} /><Bar dataKey="Reserved" fill="#9fb2c8" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer></div>
                <div className="sub">Live values from the selected data source.</div>
              </section>
            </div>
            <div>
              <section className="panel"><div className="panel-head"><div><h3>Stock availability</h3><div className="sub">Across demo donation centres</div></div><Boxes size={16} color="#b9e6a2" /></div>
                {stock.map((item) => <StockBar key={item.id} item={item} />)}
                {stock.length === 0 && <div className="empty-state">No donation stock recorded yet.</div>}
              </section>
              <section className="panel"><div className="panel-head"><div><h3>Dispatch activity</h3><div className="sub">Latest workflow updates</div></div><Activity size={16} color="#b9e6a2" /></div>
                {deliveries.slice(0, 4).map((delivery) => <ActivityRow key={delivery.id} delivery={delivery} />)}
                {deliveries.length === 0 && <div className="empty-state">No dispatch activity yet.</div>}
              </section>
            </div>
          </div>}

          {tab === 'Requests' && <section className="panel"><div className="panel-head"><div><h3>Shelter requests</h3><div className="sub">Priority is decision support, not an automated eligibility judgement.</div></div><span className="pill">{needs.length} total</span></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Request / shelter</th><th>Need</th><th>People</th><th>Priority</th><th>Status</th><th>Action</th></tr></thead><tbody>{[...needs].sort((a, b) => priorityScore(b) - priorityScore(a)).map((need) => <tr key={need.id}><td>{need.id}<div className="sub">{need.shelter} · {need.area}</div></td><td>{need.quantity} {need.item.toLowerCase()}s</td><td>{need.peopleAffected}</td><td><b>{priorityScore(need)}</b> / 100<div className="sub">{need.urgency} · {need.shortageDays} days</div></td><td><StatusPill status={need.status} /></td><td>{need.status === 'OPEN' ? <button className="secondary-button" disabled={busy} onClick={() => void allocate(need)}>Allocate</button> : '—'}</td></tr>)}</tbody></table></div></section>}

          {tab === 'Inventory' && <section className="panel"><div className="panel-head"><div><h3>Donation inventory</h3><div className="sub">Unreserved quantity can be allocated to open requests.</div></div><span className="pill">{stock.length} stock lots</span></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Stock lot</th><th>Donation centre</th><th>Category</th><th>Available</th><th>Reserved</th><th>Total</th></tr></thead><tbody>{stock.map((item) => <tr key={item.id}><td>{item.id}</td><td>{item.centre}<div className="sub">{item.area}</div></td><td>{item.item}</td><td><b>{Math.max(0, item.quantity - item.reserved)}</b></td><td>{item.reserved}</td><td>{item.quantity}</td></tr>)}</tbody></table></div>{stock.length === 0 && <div className="empty-state">Add the first donation stock lot.</div>}</section>}

          {tab === 'Deliveries' && <section className="panel"><div className="panel-head"><div><h3>Volunteer dispatch board</h3><div className="sub">Claim, confirm pickup and verify delivery handoffs.</div></div><span className="pill">{deliveries.length} tasks</span></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Delivery</th><th>Destination</th><th>Volunteer</th><th>Items</th><th>Stage</th><th>Action</th></tr></thead><tbody>{deliveries.map((delivery) => <tr key={delivery.id}><td>{delivery.id}</td><td>{delivery.shelter}</td><td>{delivery.volunteer}</td><td>{delivery.quantity} {delivery.item.toLowerCase()}s</td><td><StatusPill status={delivery.status} /></td><td>{delivery.status === 'ASSIGNED' && delivery.volunteer === 'Unassigned' ? <button className="secondary-button" onClick={() => { setSelectedId(delivery.id); setModal('claim'); }}>Claim</button> : delivery.status === 'ASSIGNED' ? <button className="secondary-button" onClick={() => { setSelectedId(delivery.id); setModal('pickup'); }}>Confirm pickup</button> : delivery.status === 'PICKED_UP' || delivery.status === 'IN_DELIVERY' ? <button className="secondary-button" onClick={() => { setSelectedId(delivery.id); setHandoffCode(''); setModal('complete'); }}>Verify handoff</button> : <span className="completed-label">Completed</span>}</td></tr>)}</tbody></table></div>{deliveries.length === 0 && <div className="empty-state">No deliveries created yet. Allocate a request to create a delivery task.</div>}</section>}

          <footer className="footer-note"><ShieldCheck size={13} /> Sample Jaipur entities are synthetic demonstration data. Do not use this prototype to coordinate real relief operations without verification, authentication and partner onboarding.</footer>
        </main>
      </div>

      {modal && <ModalShell title={modal === 'request' ? 'Create shelter request' : modal === 'stock' ? 'Add donation stock' : modal === 'claim' ? 'Claim volunteer delivery' : modal === 'pickup' ? 'Confirm item pickup' : 'Verify delivery handoff'} onClose={() => setModal(null)}>
        {modal === 'request' && <>
          <p className="modal-copy">Capture a shortage so the allocation engine can rank it transparently.</p>
          <Field label="Shelter name" value={needForm.shelter} onChange={(v) => setNeedForm({ ...needForm, shelter: v })} suggestions={shelterSuggestions} hint="Start typing to see previously used shelter names." />
          <Field label="Area" value={needForm.area} onChange={(v) => setNeedForm({ ...needForm, area: v })} suggestions={areaSuggestions} hint="Choose a suggested Jaipur area or type another location." />
          <SelectField label="Aid category" value={needForm.item} onChange={(v) => setNeedForm({ ...needForm, item: v })} options={['Blanket', 'Winter Kit', 'Jacket']} />
          <div className="form-two"><Field label="Quantity needed" type="number" value={needForm.quantity} onChange={(v) => setNeedForm({ ...needForm, quantity: v })} /><Field label="People affected" type="number" value={needForm.peopleAffected} onChange={(v) => setNeedForm({ ...needForm, peopleAffected: v })} /></div>
          <div className="form-two"><SelectField label="Urgency" value={needForm.urgency} onChange={(v) => setNeedForm({ ...needForm, urgency: v })} options={['Critical', 'High', 'Medium']} /><Field label="Shortage days" type="number" value={needForm.shortageDays} onChange={(v) => setNeedForm({ ...needForm, shortageDays: v })} /></div>
          <ModalActions onCancel={() => setModal(null)} onSubmit={() => void createNeed()} busy={busy} submitLabel="Create request" />
        </>}
        {modal === 'stock' && <>
          <p className="modal-copy">Record a donation lot that can be safely reserved for a shelter need.</p>
          <Field label="Donation centre" value={stockForm.centre} onChange={(v) => setStockForm({ ...stockForm, centre: v })} suggestions={donationCentreSuggestions} hint="Start typing to reuse an existing donation centre." />
          <Field label="Area" value={stockForm.area} onChange={(v) => setStockForm({ ...stockForm, area: v })} suggestions={areaSuggestions} hint="Choose a suggested Jaipur area or type another location." />
          <SelectField label="Aid category" value={stockForm.item} onChange={(v) => setStockForm({ ...stockForm, item: v })} options={['Blanket', 'Winter Kit', 'Jacket']} />
          <Field label="Quantity" type="number" value={stockForm.quantity} onChange={(v) => setStockForm({ ...stockForm, quantity: v })} />
          <ModalActions onCancel={() => setModal(null)} onSubmit={() => void addStock()} busy={busy} submitLabel="Add donation" />
        </>}
        {modal === 'claim' && <><p className="modal-copy">Assign yourself as the volunteer for delivery {selectedId}.</p><Field label="Volunteer name" value={volunteer} onChange={setVolunteer} suggestions={volunteerSuggestions} hint="Start typing to see volunteers already listed in the demo data." /><ModalActions onCancel={() => setModal(null)} onSubmit={() => void claimDelivery()} busy={busy} submitLabel="Claim delivery" /></>}
        {modal === 'pickup' && <><p className="modal-copy">Confirm that {selectedDelivery?.quantity} {selectedDelivery?.item.toLowerCase()}s were collected for {selectedDelivery?.shelter}.</p><ModalActions onCancel={() => setModal(null)} onSubmit={() => void pickupDelivery()} busy={busy} submitLabel="Confirm pickup" /></>}
        {modal === 'complete' && <><p className="modal-copy">Enter the one-time handoff code provided by the receiving shelter. Demo code: <b>{selectedDelivery?.verificationCode}</b></p><Field label="Handoff verification code" value={handoffCode} onChange={setHandoffCode} /><ModalActions onCancel={() => setModal(null)} onSubmit={() => void completeDelivery()} busy={busy} submitLabel="Verify handoff" /></>}
      </ModalShell>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function RoleCard({ step, title, description, icon, tone }: { step: string; title: string; description: string; icon: ReactNode; tone: string }) {
  return <article className={`role-card ${tone}`}>
    <div className="role-card-top"><span className="role-step">{step}</span><i className="role-icon">{icon}</i></div>
    <h4>{title}</h4>
    <p>{description}</p>
  </article>;
}

function StatCard({ label, value, note, icon }: { label: string; value: string; note: string; icon: ReactNode }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><i className="stat-icon">{icon}</i></div><div className="stat-value">{value}</div><div className="stat-note">{note}</div></div>;
}
function PriorityRow({ need, rank, onAllocate }: { need: ShelterNeed; rank: number; onAllocate: () => void }) {
  return <div className="priority-row"><div className="rank">{rank}</div><div className="priority-info"><div className="row-title">{need.shelter}</div><div className="row-meta">{need.area} · {need.quantity} {need.item.toLowerCase()}s · {need.peopleAffected} people · <UrgencyPill urgency={need.urgency} /></div></div><div className="score-block"><b>{priorityScore(need)}</b><span>PRIORITY</span><button className="micro-button" onClick={onAllocate}>Allocate</button></div></div>;
}
function StockBar({ item }: { item: StockItem }) {
  const free = Math.max(0, item.quantity - item.reserved);
  return <div className="stock-row"><div className="stock-row-label"><span>{item.item}</span><b>{free} available</b></div><div className="progress-track"><i style={{ width: `${item.quantity > 0 ? (free / item.quantity) * 100 : 0}%` }} /></div><div className="sub">{item.centre} · {item.reserved} reserved</div></div>;
}
function ActivityRow({ delivery }: { delivery: Delivery }) {
  const label = delivery.status === 'DELIVERED' ? 'Handoff verified' : delivery.status === 'PICKED_UP' || delivery.status === 'IN_DELIVERY' ? 'Pickup confirmed' : 'Delivery task created';
  return <div className="activity-row"><i className="activity-dot" /><div><p>{label} · <b>{delivery.shelter}</b></p><small>{delivery.id} · {delivery.volunteer} · {delivery.status.replaceAll('_', ' ')}</small></div></div>;
}
function UrgencyPill({ urgency }: { urgency: string }) { return <span className={`tag ${urgency.toLowerCase()}`}>{urgency}</span>; }
function StatusPill({ status }: { status: string }) { return <span className={`tag status-${status.toLowerCase()}`}>{status.replaceAll('_', ' ')}</span>; }
function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className="modal" role="dialog" aria-modal="true" aria-label={title}><div className="modal-title-row"><h3>{title}</h3><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={15} /></button></div>{children}</div></div>;
}
function Field({ label, value, onChange, type = 'text', suggestions = [], hint }: { label: string; value: string; onChange: (value: string) => void; type?: string; suggestions?: string[]; hint?: string }) {
  const fieldId = `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const listId = `${fieldId}-suggestions`;
  return <div className="field">
    <label htmlFor={fieldId}>{label}</label>
    <input id={fieldId} list={suggestions.length ? listId : undefined} type={type} min={type === 'number' ? 1 : undefined} value={value} placeholder={suggestions.length ? 'Start typing for suggestions…' : ''} onChange={(event) => onChange(event.target.value)} />
    {suggestions.length > 0 && <datalist id={listId}>{suggestions.map((suggestion) => <option key={suggestion} value={suggestion} />)}</datalist>}
    {hint && <small className="field-hint">{hint}</small>}
  </div>;
}
function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: string[] }) {
  return <div className="field"><label>{label}</label><select value={value} onChange={(event) => onChange(event.target.value)}>{options.map((option) => <option key={option}>{option}</option>)}</select></div>;
}
function ModalActions({ onCancel, onSubmit, busy, submitLabel }: { onCancel: () => void; onSubmit: () => void; busy: boolean; submitLabel: string }) {
  return <div className="modal-actions"><button className="secondary-button" onClick={onCancel}>Cancel</button><button className="primary-button" onClick={onSubmit} disabled={busy}>{busy ? 'Working…' : submitLabel}</button></div>;
}
