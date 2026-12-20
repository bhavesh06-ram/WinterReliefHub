import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity, ArrowRight, ArrowUpRight, Boxes, Building2, CheckCircle2, ClipboardCheck,
  ClipboardList, HeartHandshake, Home, Info, MapPin, Package, Plus, RefreshCw,
  ShieldCheck, Truck, UserRound, Warehouse, X,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from './api';
import { demoData } from './demoData';
import { priorityScore, rankNeeds, reserveStock, type DashboardData, type Delivery, type ShelterNeed, type StockItem } from './domain';

type Portal = 'home' | 'shelter' | 'donation-centre' | 'coordinator';
type CoordinatorTab = 'Overview' | 'Requests' | 'Inventory' | 'Deliveries';
type Modal = 'request' | 'stock' | 'claim' | 'pickup' | 'complete' | null;

const emptyNeed = { shelter: '', area: '', item: 'Blanket', quantity: '30', peopleAffected: '25', urgency: 'High', shortageDays: '1' };
const emptyStock = { centre: '', area: '', item: 'Blanket', quantity: '40' };
const DEMO_STORAGE_KEY = 'winterrelief-hub-demo-data';
const SHELTER_PROFILE_KEY = 'winterrelief-hub-shelter-profile';
const CENTRE_PROFILE_KEY = 'winterrelief-hub-centre-profile';

function loadDemoData(): DashboardData {
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DashboardData>;
      if (Array.isArray(parsed.needs) && Array.isArray(parsed.stock) && Array.isArray(parsed.deliveries)) {
        return { needs: parsed.needs, stock: parsed.stock, deliveries: parsed.deliveries, source: 'demo' };
      }
    }
  } catch {
    // Fall back to bundled synthetic records when browser storage is unavailable or invalid.
  }
  return demoData;
}

function readProfile(key: string, fallback: string): string {
  try { return window.localStorage.getItem(key) || fallback; }
  catch { return fallback; }
}

function portalFromPath(): Portal {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/shelter') return 'shelter';
  if (path === '/donation-centre') return 'donation-centre';
  if (path === '/coordinator') return 'coordinator';
  return 'home';
}

const portalDetails = {
  shelter: {
    title: 'Shelter Portal',
    subtitle: 'Report your winter-aid requirements and track fulfilment.',
    audience: 'Shelter representatives',
    responsibility: 'Submit genuine needs, share the number of people affected and follow request status.',
  },
  'donation-centre': {
    title: 'Donation Centre Portal',
    subtitle: 'Register incoming donations and monitor stock reserved for shelters.',
    audience: 'Donation-centre operators',
    responsibility: 'Record item category, location and quantity so the coordinator can allocate available aid.',
  },
  coordinator: {
    title: 'Coordinator Portal',
    subtitle: 'Coordinate incoming needs, available stock and last-mile deliveries.',
    audience: 'Relief coordinators',
    responsibility: 'Review priority, allocate matching stock, assign volunteers and verify delivery handoffs.',
  },
} as const;

export default function App() {
  const [portal] = useState<Portal>(portalFromPath);
  const [tab, setTab] = useState<CoordinatorTab>('Overview');
  const [data, setData] = useState<DashboardData>(loadDemoData);
  const [mode, setMode] = useState<'demo' | 'aws'>('demo');
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [needForm, setNeedForm] = useState(emptyNeed);
  const [stockForm, setStockForm] = useState(emptyStock);
  const [volunteer, setVolunteer] = useState('');
  const [handoffCode, setHandoffCode] = useState('');
  const [selectedShelter, setSelectedShelter] = useState(() => readProfile(SHELTER_PROFILE_KEY, demoData.needs[0]?.shelter ?? ''));
  const [selectedCentre, setSelectedCentre] = useState(() => readProfile(CENTRE_PROFILE_KEY, demoData.stock[0]?.centre ?? ''));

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
      notify(error instanceof Error ? \`AWS API unavailable; using demo mode (\${error.message})\` : 'AWS API unavailable; using demo mode');
    } finally {
      setBusy(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (mode !== 'demo') return;
    try { window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(data)); } catch {
      // Demo mode still works in memory when browser storage is unavailable.
    }
  }, [data, mode]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== DEMO_STORAGE_KEY || !event.newValue) return;
      try {
        const next = JSON.parse(event.newValue) as Partial<DashboardData>;
        if (Array.isArray(next.needs) && Array.isArray(next.stock) && Array.isArray(next.deliveries)) {
          setData({ needs: next.needs, stock: next.stock, deliveries: next.deliveries, source: 'demo' });
          setMode('demo');
        }
      } catch {
        // Ignore malformed cross-tab demo data.
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  useEffect(() => {
    try { window.localStorage.setItem(SHELTER_PROFILE_KEY, selectedShelter); } catch { /* optional profile persistence */ }
  }, [selectedShelter]);
  useEffect(() => {
    try { window.localStorage.setItem(CENTRE_PROFILE_KEY, selectedCentre); } catch { /* optional profile persistence */ }
  }, [selectedCentre]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3400);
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
    ...needs.map((need) => need.area), ...stock.map((item) => item.area),
    'Mansarovar', 'Sanganer', 'Jhotwara', 'Malviya Nagar', 'Vaishali Nagar',
    'Civil Lines', 'Tonk Road', 'Jagatpura', 'Vidhyadhar Nagar',
  ])).sort();
  const centreSuggestions = Array.from(new Set(stock.map((item) => item.centre))).sort();
  const volunteerSuggestions = Array.from(new Set(deliveries.map((item) => item.volunteer).filter((name) => name !== 'Unassigned'))).sort();

  const shelterNeeds = needs.filter((need) => need.shelter.trim().toLowerCase() === selectedShelter.trim().toLowerCase());
  const shelterDeliveries = deliveries.filter((delivery) => delivery.shelter.trim().toLowerCase() === selectedShelter.trim().toLowerCase());
  const centreStock = stock.filter((item) => item.centre.trim().toLowerCase() === selectedCentre.trim().toLowerCase());
  const centreAvailable = centreStock.reduce((sum, item) => sum + Math.max(0, item.quantity - item.reserved), 0);
  const centreReserved = centreStock.reduce((sum, item) => sum + item.reserved, 0);
  const centreTotal = centreStock.reduce((sum, item) => sum + item.quantity, 0);

  function updateLocal(mutator: (previous: DashboardData) => DashboardData) {
    setData((previous) => ({ ...mutator(previous), source: mode }));
  }

  function openRequestForm() {
    const knownArea = needs.find((need) => need.shelter.toLowerCase() === selectedShelter.trim().toLowerCase())?.area ?? '';
    setNeedForm({ ...emptyNeed, shelter: selectedShelter, area: knownArea });
    setModal('request');
  }

  function openStockForm() {
    const knownArea = centreStock[0]?.area ?? '';
    setStockForm({ ...emptyStock, centre: selectedCentre, area: knownArea });
    setModal('stock');
  }

  async function createNeed() {
    const quantity = Number(needForm.quantity);
    const peopleAffected = Number(needForm.peopleAffected);
    const shortageDays = Number(needForm.shortageDays);
    if (!needForm.shelter.trim() || !needForm.area.trim() || !Number.isInteger(quantity) || quantity < 1 ||
        !Number.isInteger(peopleAffected) || peopleAffected < 1 || !Number.isInteger(shortageDays) || shortageDays < 0) {
      notify('Enter a shelter, area and valid positive quantities. Shortage days can be zero or more.'); return;
    }
    setBusy(true);
    try {
      if (mode === 'aws') {
        await api.createNeed({
          shelter: needForm.shelter.trim(), area: needForm.area.trim(), item: needForm.item,
          quantity, peopleAffected, urgency: needForm.urgency as ShelterNeed['urgency'], shortageDays,
        });
        await refresh();
      } else {
        const created: ShelterNeed = {
          id: \`DEMO-\${Math.floor(Date.now() / 1000)}\`, shelter: needForm.shelter.trim(), area: needForm.area.trim(),
          item: needForm.item, quantity, peopleAffected, urgency: needForm.urgency as ShelterNeed['urgency'],
          shortageDays, status: 'OPEN', createdAt: new Date().toISOString(),
        };
        updateLocal((previous) => ({ ...previous, needs: [created, ...previous.needs] }));
      }
      setSelectedShelter(needForm.shelter.trim());
      setModal(null); setNeedForm(emptyNeed); notify('Your shelter request has been submitted to the coordinator.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not submit request'); }
    finally { setBusy(false); }
  }

  async function addStock() {
    const quantity = Number(stockForm.quantity);
    if (!stockForm.centre.trim() || !stockForm.area.trim() || !Number.isInteger(quantity) || quantity < 1) {
      notify('Enter a donation centre, area and valid positive quantity.'); return;
    }
    setBusy(true);
    try {
      if (mode === 'aws') {
        await api.addStock({ centre: stockForm.centre.trim(), area: stockForm.area.trim(), item: stockForm.item, quantity });
        await refresh();
      } else {
        const item: StockItem = {
          id: \`DEMO-STK-\${Date.now()}\`, centre: stockForm.centre.trim(), area: stockForm.area.trim(),
          item: stockForm.item, quantity, reserved: 0,
        };
        updateLocal((previous) => ({ ...previous, stock: [item, ...previous.stock] }));
      }
      setSelectedCentre(stockForm.centre.trim());
      setModal(null); setStockForm(emptyStock); notify('Donation stock has been recorded and is visible to the coordinator.');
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
        if (!candidate) throw new Error(\`Not enough unreserved \${need.item.toLowerCase()} inventory for this request.\`);
        const nextStock = reserveStock(candidate, need.quantity);
        const delivery: Delivery = {
          id: \`DEMO-DLV-\${Date.now()}\`, needId: need.id, stockId: candidate.id, shelter: need.shelter,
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
      notify(\`Stock reserved and delivery created for \${need.shelter}.\`);
    } catch (error) { notify(error instanceof Error ? error.message : 'Allocation failed'); }
    finally { setBusy(false); }
  }

  async function claimDelivery() {
    if (!selectedId || !volunteer.trim()) { notify('Enter a volunteer name.'); return; }
    setBusy(true);
    try {
      if (mode === 'aws') { await api.claim(selectedId, volunteer.trim()); await refresh(); }
      else updateLocal((previous) => ({
        ...previous, deliveries: previous.deliveries.map((item) =>
          item.id === selectedId ? { ...item, volunteer: volunteer.trim() } : item),
      }));
      setModal(null); setVolunteer(''); notify('Volunteer assigned to the delivery.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not claim delivery'); }
    finally { setBusy(false); }
  }

  async function pickupDelivery() {
    if (!selectedId) return;
    setBusy(true);
    try {
      if (mode === 'aws') { await api.pickup(selectedId); await refresh(); }
      else updateLocal((previous) => ({
        ...previous, deliveries: previous.deliveries.map((item) =>
          item.id === selectedId ? { ...item, status: 'PICKED_UP' } : item),
      }));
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
          stock: previous.stock.map((item) => item.id === selectedDelivery.stockId
            ? { ...item, quantity: item.quantity - selectedDelivery.quantity, reserved: item.reserved - selectedDelivery.quantity }
            : item),
        }));
      }
      setModal(null); setHandoffCode(''); notify('Handoff verified. Delivery marked complete.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not verify handoff'); }
    finally { setBusy(false); }
  }

  const pageTitle = portal === 'home' ? 'Choose your workspace' : portalDetails[portal].title;
  const pageSubtitle = portal === 'home'
    ? 'Three separate dashboards connected to one winter-relief operation.'
    : portalDetails[portal].subtitle;

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand brand-link" href="/" aria-label="WinterRelief Hub home">
          <div className="brandmark"><HeartHandshake size={23} /></div>
          <div><h1>WinterRelief Hub</h1><p>Community relief network</p></div>
        </a>
        <nav className="portal-nav" aria-label="Dashboard portals">
          <a href="/" className={portal === 'home' ? 'active' : ''}>All portals</a>
          <a href="/shelter" className={portal === 'shelter' ? 'active' : ''}>Shelter</a>
          <a href="/donation-centre" className={portal === 'donation-centre' ? 'active' : ''}>Donation centre</a>
          <a href="/coordinator" className={portal === 'coordinator' ? 'active' : ''}>Coordinator</a>
        </nav>
        <div className="top-actions">
          <span className={\`pill \${mode === 'aws' ? 'live-pill' : 'sample-pill'}\`}>● {mode === 'aws' ? 'AWS CONNECTED' : 'SYNTHETIC DEMO DATA'}</span>
          <button className="icon-button" aria-label="Refresh data" onClick={() => void refresh()} disabled={busy}><RefreshCw size={15} className={busy ? 'spin' : ''} /></button>
        </div>
      </header>

      {portal === 'home' && (
        <main className="portal-home">
          <section className="portal-hero">
            <div className="eyebrow">Winter response platform</div>
            <h2>{pageTitle}</h2>
            <p>{pageSubtitle} Each participant gets a focused workspace, while updates flow into the same shared backend.</p>
            <div className="portal-hero-tags"><span><ShieldCheck size={14} /> Shared live data</span><span><Activity size={14} /> Connected workflow</span></div>
          </section>
          <section className="portal-grid">
            <PortalCard href="/shelter" step="01" title="Shelter Portal" audience="For shelter representatives" description="Submit a request for blankets, jackets or winter kits. Review your own requests and see whether aid has been allocated or delivered." icon={<Building2 size={24} />} tone="shelter-card" action="Open shelter dashboard" />
            <PortalCard href="/donation-centre" step="02" title="Donation Centre Portal" audience="For donation-centre operators" description="Register incoming donations, choose the item category and location, and track total, reserved and available stock at your centre." icon={<Warehouse size={24} />} tone="donation-card" action="Open donation dashboard" />
            <PortalCard href="/coordinator" step="03" title="Coordinator Portal" audience="For relief coordinators" description="Review all shelter requests, prioritise shortages, allocate matching stock, manage volunteers and verify final handoffs." icon={<ClipboardCheck size={24} />} tone="coordinator-card" action="Open coordinator dashboard" />
          </section>
          <section className="portal-info">
            <Info size={16} />
            <div><b>How the portals connect</b><p>A shelter submits a need → the donation centre records stock → the coordinator allocates aid → a volunteer completes delivery → the shelter sees the updated status.</p></div>
          </section>
          <p className="prototype-note">Prototype note: these are separate URLs and role-focused screens, not separate secured accounts. Profile selection is for demonstration; authentication and server-side role permissions are not implemented.</p>
        </main>
      )}

      {portal === 'shelter' && (
        <main className="portal-main">
          <PortalHeading title={portalDetails.shelter.title} subtitle={portalDetails.shelter.subtitle} audience={portalDetails.shelter.audience} responsibility={portalDetails.shelter.responsibility} icon={<Building2 size={21} />} tone="shelter-tone" />
          <section className="profile-bar">
            <div className="profile-copy"><b>Viewing shelter profile</b><p>Select the demo shelter whose requests you want to manage.</p></div>
            <div className="profile-input"><Field label="Shelter / organisation name" value={selectedShelter} onChange={setSelectedShelter} suggestions={shelterSuggestions} hint="Choose an existing shelter or type a new name." /></div>
            <button className="primary-button" onClick={openRequestForm}><Plus size={15} /> Submit a need</button>
          </section>
          <section className="stats-grid">
            <StatCard label="My open requests" value={String(shelterNeeds.filter((n) => n.status === 'OPEN').length)} note="Waiting for coordinator review" icon={<ClipboardList size={16} />} />
            <StatCard label="Aid allocated" value={String(shelterNeeds.filter((n) => n.status === 'ALLOCATED' || n.status === 'IN_DELIVERY').length)} note="Stock reserved / in workflow" icon={<Package size={16} />} />
            <StatCard label="Requests fulfilled" value={String(shelterNeeds.filter((n) => n.status === 'FULFILLED').length)} note="Marked complete after handoff" icon={<CheckCircle2 size={16} />} />
            <StatCard label="Deliveries" value={String(shelterDeliveries.length)} note="Linked to this shelter" icon={<Truck size={16} />} />
          </section>
          <section className="panel">
            <div className="panel-head"><div><h3>My shelter requests</h3><div className="sub">Only requests matching the selected shelter name are shown here.</div></div><span className="pill">{shelterNeeds.length} requests</span></div>
            {shelterNeeds.length === 0 ? <div className="empty-state">No requests found for this shelter yet. Submit your first need to get started.</div> : (
              <div className="request-list">
                {[...shelterNeeds].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((need) => (
                  <article className="request-card" key={need.id}>
                    <div className="request-card-main"><div className="request-card-title">{need.item} · {need.quantity} units</div><div className="sub">{need.id} · {need.area} · {need.peopleAffected} people affected</div><div className="sub">Urgency: {need.urgency} · Shortage: {need.shortageDays} day(s)</div></div>
                    <div className="request-card-status"><StatusPill status={need.status} /><span className="sub">{need.status === 'OPEN' ? 'Awaiting coordinator review' : need.status === 'ALLOCATED' ? 'Aid reserved; delivery task created' : need.status === 'IN_DELIVERY' ? 'Delivery in progress' : 'Handoff completed'}</span></div>
                  </article>
                ))}
              </div>
            )}
          </section>
          <section className="panel">
            <div className="panel-head"><div><h3>Delivery updates</h3><div className="sub">Your shelter can track progress after allocation.</div></div><span className="pill">{shelterDeliveries.length} linked tasks</span></div>
            {shelterDeliveries.length === 0 ? <div className="empty-state">No delivery has been created for this shelter yet.</div> : shelterDeliveries.map((delivery) => <DeliveryProgress key={delivery.id} delivery={delivery} />)}
          </section>
          <p className="prototype-note">Demo profile only: selecting a shelter name filters the shared records; it does not authenticate the person using this page.</p>
        </main>
      )}

      {portal === 'donation-centre' && (
        <main className="portal-main">
          <PortalHeading title={portalDetails['donation-centre'].title} subtitle={portalDetails['donation-centre'].subtitle} audience={portalDetails['donation-centre'].audience} responsibility={portalDetails['donation-centre'].responsibility} icon={<Warehouse size={21} />} tone="donation-tone" />
          <section className="profile-bar">
            <div className="profile-copy"><b>Viewing donation-centre profile</b><p>Choose the centre whose stock you want to update.</p></div>
            <div className="profile-input"><Field label="Donation centre name" value={selectedCentre} onChange={setSelectedCentre} suggestions={centreSuggestions} hint="Choose an existing centre or type a new name." /></div>
            <button className="primary-button" onClick={openStockForm}><Plus size={15} /> Record donation</button>
          </section>
          <section className="stats-grid">
            <StatCard label="Total stock" value={String(centreTotal)} note="Units recorded at this centre" icon={<Boxes size={16} />} />
            <StatCard label="Available stock" value={String(centreAvailable)} note="Can be allocated by coordinator" icon={<Package size={16} />} />
            <StatCard label="Reserved stock" value={String(centreReserved)} note="Committed to shelter requests" icon={<ClipboardCheck size={16} />} />
            <StatCard label="Stock lots" value={String(centreStock.length)} note="Recorded donation batches" icon={<Warehouse size={16} />} />
          </section>
          <section className="panel">
            <div className="panel-head"><div><h3>My donation inventory</h3><div className="sub">The coordinator sees these same stock records in the central dashboard.</div></div><span className="pill">{centreStock.length} stock lots</span></div>
            {centreStock.length === 0 ? <div className="empty-state">No stock is registered for this centre. Record your first donation.</div> : (
              <div className="table-wrap"><table className="data-table"><thead><tr><th>Stock lot</th><th>Item category</th><th>Available</th><th>Reserved</th><th>Total</th><th>Area</th></tr></thead><tbody>
                {centreStock.map((item) => <tr key={item.id}><td>{item.id}</td><td>{item.item}</td><td><b>{Math.max(0, item.quantity - item.reserved)}</b></td><td>{item.reserved}</td><td>{item.quantity}</td><td>{item.area}</td></tr>)}
              </tbody></table></div>
            )}
          </section>
          <section className="panel">
            <div className="panel-head"><div><h3>How stock moves</h3><div className="sub">Donation centre → coordinator allocation → shelter delivery.</div></div><Boxes size={18} /></div>
            <div className="stock-explainer"><span className="stock-key available-key">Available</span><p>Units not yet committed to a request.</p><span className="stock-key reserved-key">Reserved</span><p>Units set aside when the coordinator allocates a shelter need.</p></div>
          </section>
          <p className="prototype-note">Demo profile only: the centre selector filters stock records; server-side access restrictions are not implemented.</p>
        </main>
      )}

      {portal === 'coordinator' && (
        <main className="portal-main">
          <PortalHeading title={portalDetails.coordinator.title} subtitle={portalDetails.coordinator.subtitle} audience={portalDetails.coordinator.audience} responsibility={portalDetails.coordinator.responsibility} icon={<ClipboardCheck size={21} />} tone="coordinator-tone" />
          <div className="coordinator-tabs" role="tablist" aria-label="Coordinator sections">
            {([
              ['Overview', Home], ['Requests', ClipboardList], ['Inventory', Boxes], ['Deliveries', Truck],
            ] as const).map(([key, Icon]) => <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}><Icon size={15} />{key === 'Requests' ? 'Shelter requests' : key === 'Inventory' ? 'All donations' : key === 'Deliveries' ? 'Volunteer dispatch' : 'Overview'}</button>)}
          </div>
          <section className="stats-grid">
            <StatCard label="Open shelter needs" value={String(needs.filter((n) => n.status === 'OPEN').length).padStart(2, '0')} note="Awaiting allocation" icon={<ClipboardList size={16} />} />
            <StatCard label="Available items" value={String(available)} note="Unreserved stock units" icon={<Package size={16} />} />
            <StatCard label="Active deliveries" value={String(activeDeliveries).padStart(2, '0')} note="In volunteer workflow" icon={<Truck size={16} />} />
            <StatCard label="Aid units delivered" value={String(deliveredUnits)} note="Verified handoffs" icon={<CheckCircle2 size={16} />} />
          </section>

          {tab === 'Overview' && <div className="content-grid">
            <div>
              <section className="panel">
                <div className="panel-head"><div><h3>Priority queue</h3><div className="sub">Open shelter needs ranked by explainable priority score.</div></div><button className="text-button" onClick={() => setTab('Requests')}>Review all <ArrowUpRight size={12} /></button></div>
                {ranked.slice(0, 5).map((need, index) => <PriorityRow key={need.id} need={need} rank={index + 1} busy={busy} onAllocate={() => void allocate(need)} />)}
                {ranked.length === 0 && <div className="empty-state">All submitted requests have been allocated.</div>}
              </section>
              <section className="panel">
                <div className="panel-head"><div><h3>Inventory overview</h3><div className="sub">Available versus committed units across all donation centres.</div></div><button className="text-button" onClick={() => setTab('Inventory')}>View stock <ArrowUpRight size={12} /></button></div>
                <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} barGap={7}>
                  <CartesianGrid stroke="#e6edf4" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#66768b', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#66768b', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: '#ffffff', border: '1px solid #dbe5ef', borderRadius: 9, color: '#172b43' }} />
                  <Bar dataKey="Available" fill="#159b83" radius={[5, 5, 0, 0]} />
                  <Bar dataKey="Reserved" fill="#9fb2c8" radius={[5, 5, 0, 0]} />
                </BarChart></ResponsiveContainer></div>
              </section>
            </div>
            <div>
              <section className="panel"><div className="panel-head"><div><h3>Stock by donation centre</h3><div className="sub">Recorded by donation-centre operators.</div></div><Boxes size={17} /></div>
                {stock.map((item) => <StockBar key={item.id} item={item} />)}
                {stock.length === 0 && <div className="empty-state">No donation stock recorded yet.</div>}
              </section>
              <section className="panel"><div className="panel-head"><div><h3>Recent dispatch activity</h3><div className="sub">Latest delivery workflow updates.</div></div><Activity size={17} /></div>
                {deliveries.slice(0, 5).map((delivery) => <ActivityRow key={delivery.id} delivery={delivery} />)}
                {deliveries.length === 0 && <div className="empty-state">No dispatch activity yet.</div>}
              </section>
            </div>
          </div>}

          {tab === 'Requests' && <section className="panel">
            <div className="panel-head"><div><h3>All shelter requests</h3><div className="sub">Requests are submitted from the Shelter Portal. The coordinator reviews and allocates them.</div></div><span className="pill">{needs.length} total</span></div>
            <div className="table-wrap"><table className="data-table"><thead><tr><th>Request / shelter</th><th>Need</th><th>People</th><th>Priority</th><th>Status</th><th>Action</th></tr></thead><tbody>
              {[...needs].sort((a, b) => priorityScore(b) - priorityScore(a)).map((need) => <tr key={need.id}>
                <td>{need.id}<div className="sub">{need.shelter} · {need.area}</div></td>
                <td>{need.quantity} {need.item.toLowerCase()}s</td><td>{need.peopleAffected}</td>
                <td><b>{priorityScore(need)}</b> / 100<div className="sub">{need.urgency} · {need.shortageDays} days</div></td>
                <td><StatusPill status={need.status} /></td>
                <td>{need.status === 'OPEN' ? <button className="secondary-button" disabled={busy} onClick={() => void allocate(need)}>Allocate stock</button> : '—'}</td>
              </tr>)}
            </tbody></table></div>
            {needs.length === 0 && <div className="empty-state">No shelter requests have been submitted.</div>}
          </section>}

          {tab === 'Inventory' && <section className="panel">
            <div className="panel-head"><div><h3>All donation-centre stock</h3><div className="sub">Donation centres record stock; the coordinator reviews and allocates it.</div></div><span className="pill">{stock.length} stock lots</span></div>
            <div className="table-wrap"><table className="data-table"><thead><tr><th>Stock lot</th><th>Donation centre</th><th>Category</th><th>Available</th><th>Reserved</th><th>Total</th></tr></thead><tbody>
              {stock.map((item) => <tr key={item.id}><td>{item.id}</td><td>{item.centre}<div className="sub">{item.area}</div></td><td>{item.item}</td><td><b>{Math.max(0, item.quantity - item.reserved)}</b></td><td>{item.reserved}</td><td>{item.quantity}</td></tr>)}
            </tbody></table></div>
            {stock.length === 0 && <div className="empty-state">Donation centres have not recorded any stock.</div>}
          </section>}

          {tab === 'Deliveries' && <section className="panel">
            <div className="panel-head"><div><h3>Volunteer dispatch board</h3><div className="sub">Coordinator manages assignment, pickup confirmation and delivery handoff.</div></div><span className="pill">{deliveries.length} tasks</span></div>
            <div className="table-wrap"><table className="data-table"><thead><tr><th>Delivery</th><th>Destination</th><th>Volunteer</th><th>Items</th><th>Stage</th><th>Action</th></tr></thead><tbody>
              {deliveries.map((delivery) => <tr key={delivery.id}>
                <td>{delivery.id}</td><td>{delivery.shelter}<div className="sub">{delivery.eta}</div></td><td>{delivery.volunteer}</td>
                <td>{delivery.quantity} {delivery.item.toLowerCase()}s</td><td><StatusPill status={delivery.status} /></td>
                <td>{delivery.status === 'ASSIGNED' && delivery.volunteer === 'Unassigned'
                  ? <button className="secondary-button" disabled={busy} onClick={() => { setSelectedId(delivery.id); setModal('claim'); }}>Assign volunteer</button>
                  : delivery.status === 'ASSIGNED'
                    ? <button className="secondary-button" disabled={busy} onClick={() => { setSelectedId(delivery.id); setModal('pickup'); }}>Confirm pickup</button>
                    : delivery.status === 'PICKED_UP' || delivery.status === 'IN_DELIVERY'
                      ? <button className="secondary-button" disabled={busy} onClick={() => { setSelectedId(delivery.id); setHandoffCode(''); setModal('complete'); }}>Verify handoff</button>
                      : <span className="completed-label">Completed</span>}
                </td>
              </tr>)}
            </tbody></table></div>
            {deliveries.length === 0 && <div className="empty-state">Allocate a shelter request to create the first delivery task.</div>}
          </section>}
          <p className="prototype-note">Coordinator workspace sees all demo records. Volunteer assignment and handoff actions are currently operated from this coordinator console.</p>
        </main>
      )}

      <footer className="footer-note"><ShieldCheck size={13} /> Synthetic Jaipur demo data only. This prototype is not ready for real relief operations without authentication, authorization and verified partners.</footer>

      {modal && <ModalShell
        title={modal === 'request' ? 'Submit shelter need' : modal === 'stock' ? 'Record donation stock' : modal === 'claim' ? 'Assign volunteer' : modal === 'pickup' ? 'Confirm item pickup' : 'Verify shelter handoff'}
        onClose={() => setModal(null)}
      >
        {modal === 'request' && <>
          <p className="modal-copy">Submit the requirement from your shelter. The relief coordinator will review and allocate matching stock.</p>
          <Field label="Shelter name" value={needForm.shelter} onChange={(v) => setNeedForm({ ...needForm, shelter: v })} suggestions={shelterSuggestions} hint="Your organisation or shelter name." />
          <Field label="Area" value={needForm.area} onChange={(v) => setNeedForm({ ...needForm, area: v })} suggestions={areaSuggestions} hint="Choose a suggested Jaipur area or type another location." />
          <SelectField label="Aid category" value={needForm.item} onChange={(v) => setNeedForm({ ...needForm, item: v })} options={['Blanket', 'Winter Kit', 'Jacket']} />
          <div className="form-two"><Field label="Quantity needed" type="number" value={needForm.quantity} onChange={(v) => setNeedForm({ ...needForm, quantity: v })} /><Field label="People affected" type="number" value={needForm.peopleAffected} onChange={(v) => setNeedForm({ ...needForm, peopleAffected: v })} /></div>
          <div className="form-two"><SelectField label="Urgency" value={needForm.urgency} onChange={(v) => setNeedForm({ ...needForm, urgency: v })} options={['Critical', 'High', 'Medium']} /><Field label="Shortage days" type="number" value={needForm.shortageDays} onChange={(v) => setNeedForm({ ...needForm, shortageDays: v })} /></div>
          <ModalActions onCancel={() => setModal(null)} onSubmit={() => void createNeed()} busy={busy} submitLabel="Submit request" />
        </>}
        {modal === 'stock' && <>
          <p className="modal-copy">Record newly received donations at your centre. The coordinator can allocate the unreserved units.</p>
          <Field label="Donation centre" value={stockForm.centre} onChange={(v) => setStockForm({ ...stockForm, centre: v })} suggestions={centreSuggestions} hint="Your collection point or warehouse name." />
          <Field label="Area" value={stockForm.area} onChange={(v) => setStockForm({ ...stockForm, area: v })} suggestions={areaSuggestions} />
          <SelectField label="Aid category" value={stockForm.item} onChange={(v) => setStockForm({ ...stockForm, item: v })} options={['Blanket', 'Winter Kit', 'Jacket']} />
          <Field label="Quantity received" type="number" value={stockForm.quantity} onChange={(v) => setStockForm({ ...stockForm, quantity: v })} />
          <ModalActions onCancel={() => setModal(null)} onSubmit={() => void addStock()} busy={busy} submitLabel="Save donation" />
        </>}
        {modal === 'claim' && <><p className="modal-copy">Enter the volunteer who is taking delivery {selectedId}. This prototype records assignment from the coordinator console.</p><Field label="Volunteer name" value={volunteer} onChange={setVolunteer} suggestions={volunteerSuggestions} hint="Start typing to reuse a demo volunteer name." /><ModalActions onCancel={() => setModal(null)} onSubmit={() => void claimDelivery()} busy={busy} submitLabel="Assign volunteer" /></>}
        {modal === 'pickup' && <><p className="modal-copy">Confirm that {selectedDelivery?.quantity} {selectedDelivery?.item.toLowerCase()}s were collected for {selectedDelivery?.shelter}.</p><ModalActions onCancel={() => setModal(null)} onSubmit={() => void pickupDelivery()} busy={busy} submitLabel="Confirm pickup" /></>}
        {modal === 'complete' && <><p className="modal-copy">Enter the one-time handoff code supplied by the receiving shelter. Demo code: <b>{selectedDelivery?.verificationCode}</b></p><Field label="Handoff verification code" value={handoffCode} onChange={setHandoffCode} /><ModalActions onCancel={() => setModal(null)} onSubmit={() => void completeDelivery()} busy={busy} submitLabel="Verify handoff" /></>}
      </ModalShell>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function PortalCard({ href, step, title, audience, description, icon, tone, action }: {
  href: string; step: string; title: string; audience: string; description: string; icon: ReactNode; tone: string; action: string;
}) {
  return <a className={\`portal-card \${tone}\`} href={href}>
    <div className="portal-card-top"><span>{step}</span><i>{icon}</i></div>
    <div className="portal-audience">{audience}</div>
    <h3>{title}</h3><p>{description}</p>
    <div className="portal-card-action">{action}<ArrowUpRight size={15} /></div>
  </a>;
}

function PortalHeading({ title, subtitle, audience, responsibility, icon, tone }: {
  title: string; subtitle: string; audience: string; responsibility: string; icon: ReactNode; tone: string;
}) {
  return <section className={\`portal-heading \${tone}\`}>
    <div className="portal-heading-icon">{icon}</div>
    <div className="portal-heading-copy"><div className="eyebrow">{audience}</div><h2>{title}</h2><p>{subtitle}</p><div className="portal-responsibility">{responsibility}</div></div>
    <span className="role-chip">ROLE WORKSPACE</span>
  </section>;
}

function StatCard({ label, value, note, icon }: { label: string; value: string; note: string; icon: ReactNode }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><i className="stat-icon">{icon}</i></div><div className="stat-value">{value}</div><div className="stat-note">{note}</div></div>;
}
function PriorityRow({ need, rank, onAllocate, busy }: { need: ShelterNeed; rank: number; onAllocate: () => void; busy: boolean }) {
  return <div className="priority-row"><div className="rank">{rank}</div><div className="priority-info"><div className="row-title">{need.shelter}</div><div className="row-meta">{need.area} · {need.quantity} {need.item.toLowerCase()}s · {need.peopleAffected} people · <UrgencyPill urgency={need.urgency} /></div></div><div className="score-block"><b>{priorityScore(need)}</b><span>PRIORITY</span><button className="micro-button" disabled={busy} onClick={onAllocate}>Allocate</button></div></div>;
}
function StockBar({ item }: { item: StockItem }) {
  const free = Math.max(0, item.quantity - item.reserved);
  return <div className="stock-row"><div className="stock-row-label"><span>{item.item} · {item.centre}</span><b>{free} available</b></div><div className="progress-track"><i style={{ width: \`\${item.quantity > 0 ? (free / item.quantity) * 100 : 0}%\` }} /></div><div className="sub">{item.area} · {item.reserved} reserved of {item.quantity}</div></div>;
}
function ActivityRow({ delivery }: { delivery: Delivery }) {
  const label = delivery.status === 'DELIVERED' ? 'Handoff verified' : delivery.status === 'PICKED_UP' || delivery.status === 'IN_DELIVERY' ? 'Pickup confirmed' : 'Delivery task created';
  return <div className="activity-row"><i className="activity-dot" /><div><p>{label} · <b>{delivery.shelter}</b></p><small>{delivery.id} · {delivery.volunteer} · {delivery.status.replaceAll('_', ' ')}</small></div></div>;
}
function DeliveryProgress({ delivery }: { delivery: Delivery }) {
  const stage = delivery.status === 'DELIVERED' ? 3 : delivery.status === 'PICKED_UP' || delivery.status === 'IN_DELIVERY' ? 2 : 1;
  return <div className="delivery-progress">
    <div className="delivery-progress-head"><b>{delivery.id} · {delivery.quantity} {delivery.item.toLowerCase()}s</b><StatusPill status={delivery.status} /></div>
    <div className="delivery-stage-list">
      <span className={stage >= 1 ? 'done' : ''}>Stock allocated</span><span className={stage >= 2 ? 'done' : ''}>Pickup confirmed</span><span className={stage >= 3 ? 'done' : ''}>Handoff verified</span>
    </div>
    <div className="sub">Volunteer: {delivery.volunteer} · {delivery.eta}</div>
  </div>;
}
function UrgencyPill({ urgency }: { urgency: string }) { return <span className={\`tag \${urgency.toLowerCase()}\`}>{urgency}</span>; }
function StatusPill({ status }: { status: string }) { return <span className={\`tag status-\${status.toLowerCase()}\`}>{status.replaceAll('_', ' ')}</span>; }
function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className="modal" role="dialog" aria-modal="true" aria-label={title}><div className="modal-title-row"><h3>{title}</h3><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={15} /></button></div>{children}</div></div>;
}
function Field({ label, value, onChange, type = 'text', suggestions = [], hint }: {
  label: string; value: string; onChange: (value: string) => void; type?: string; suggestions?: string[]; hint?: string;
}) {
  const fieldId = \`field-\${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}\`;
  const listId = \`\${fieldId}-suggestions\`;
  return <div className="field">
    <label htmlFor={fieldId}>{label}</label>
    <input id={fieldId} list={suggestions.length ? listId : undefined} type={type} min={type === 'number' ? 0 : undefined} value={value} placeholder={suggestions.length ? 'Start typing for suggestions…' : ''} onChange={(event) => onChange(event.target.value)} />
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
