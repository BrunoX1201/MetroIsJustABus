import { useCallback, useEffect, useMemo, useState } from 'react';
import './styles.css';

type Line = { id: string; number: string; name: string; color: string; stops: { id: string; name: string; position: number }[] };
type Trip = { id: string; lineId: string; date: string; status: 'scheduled' | 'delayed' | 'cancelled' | 'diverted'; disruption: { description: string; minutes: number } | null; passages: { stopId: string; name: string; plannedTime: string; predictedTime: string | null; position: number }[] };
type TicketType = { id: string; code: string; name: string; description: string; priceCents: number; currency: string; validity: { kind: string; journeys?: number; durationMinutes?: number }; version: number; onSale?: boolean };
type Ticket = { id: string; name: string; description: string; pricePaidCents: number; currency: string; validity: TicketType['validity']; status: string; purchasedAt: string; ticketTypeVersion: number; activatedAt: string | null; expiresAt: string | null; remainingJourneys: number | null };
type Validation = { id: string; decision: 'accepted' | 'rejected'; reason: string; ticketId: string; tripId: string; serviceDate: string; receivedAt: string };
type Account = { id: string; email: string; role: string };
type Session = { token: string; account: Account };
type Disruption = { id: string; tripId: string; type: 'delay' | 'cancellation' | 'diversion'; minutes: number | null; description: string; startsAt: string; endsAt: string; active: boolean; version: number };
type Subscription = { id: string; targetType: 'line' | 'stop' | 'trip'; targetId: string };
type Notice = { id: string; eventId: string; title: string; message: string; createdAt: string };
type Page = 'rede' | 'bilhetes' | 'conta' | 'operacao' | 'avisos';

const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const euro = (cents: number) => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(cents / 100);
const validity = (value: TicketType['validity']) => value.kind === 'journeys' ? `${value.journeys} viagem · ${value.durationMinutes ?? 90} min após ativação` : `${value.durationMinutes} min após ativação`;

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, init);
  const body = await response.json();
  if (!response.ok) throw new Error(body.title ?? 'Não foi possível concluir o pedido.');
  return body as T;
}
async function notifyApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/notify/v1${path}`, init);
  const body = await response.json();
  if (!response.ok) throw new Error(body.title ?? 'Não foi possível concluir o pedido.');
  return body as T;
}

export default function App() {
  const [page, setPage] = useState<Page>('rede');
  const [date, setDate] = useState(today);
  const [lineId, setLineId] = useState('todas');
  const [lines, setLines] = useState<Line[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [catalog, setCatalog] = useState<TicketType[]>([]);
  const [operationalCatalog, setOperationalCatalog] = useState<TicketType[]>([]);
  const [catalogEditId, setCatalogEditId] = useState('');
  const [catalogCode, setCatalogCode] = useState('');
  const [catalogName, setCatalogName] = useState('');
  const [catalogDescription, setCatalogDescription] = useState('');
  const [catalogPrice, setCatalogPrice] = useState(200);
  const [catalogKind, setCatalogKind] = useState<'journeys' | 'duration'>('journeys');
  const [catalogJourneys, setCatalogJourneys] = useState(1);
  const [catalogMinutes, setCatalogMinutes] = useState(90);
  const [catalogOnSale, setCatalogOnSale] = useState(true);
  const [disruptions, setDisruptions] = useState<Disruption[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [targetType, setTargetType] = useState<'line' | 'stop' | 'trip'>('line');
  const [targetId, setTargetId] = useState('');
  const [history, setHistory] = useState<{ action: string; version: number; occurredAt: string }[]>([]);
  const [historyId, setHistoryId] = useState('');
  const [incidentTrip, setIncidentTrip] = useState('');
  const [incidentType, setIncidentType] = useState<'delay' | 'cancellation' | 'diversion'>('delay');
  const [incidentMinutes, setIncidentMinutes] = useState(5);
  const [incidentDescription, setIncidentDescription] = useState('');
  const [lineEditId, setLineEditId] = useState('');
  const [lineNumber, setLineNumber] = useState('');
  const [lineName, setLineName] = useState('');
  const [lineColor, setLineColor] = useState('#246bff');
  const [lineStopsText, setLineStopsText] = useState('');
  const [scheduleLineId, setScheduleLineId] = useState('');
  const [scheduleDay, setScheduleDay] = useState(6);
  const [scheduleTimes, setScheduleTimes] = useState('');
  const [networkHistory, setNetworkHistory] = useState<{ kind: string; version: number; changedAt: string }[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [occupancy, setOccupancy] = useState<Record<string, number>>({});
  const [validations, setValidations] = useState<Validation[]>([]);
  const [validationTicketId, setValidationTicketId] = useState('');
  const [validationTripId, setValidationTripId] = useState('');
  const [lastValidation, setLastValidation] = useState<Validation | null>(null);
  const [session, setSession] = useState<Session | null>(() => { try { return JSON.parse(sessionStorage.getItem('metro-session') ?? 'null'); } catch { return null; } });
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const loadWallet = useCallback(async (active: Session) => {
    const data = await api<{ items: Ticket[] }>('/me/tickets', { headers: { Authorization: `Bearer ${active.token}` } });
    setTickets(data.items);
  }, []);
  const loadNotifications = useCallback(async (active: Session) => {
    const headers = { Authorization: `Bearer ${active.token}` };
    const [saved, inbox, preferences] = await Promise.all([
      notifyApi<{ items: Subscription[] }>('/me/subscriptions', { headers }),
      notifyApi<{ items: Notice[] }>('/me/notifications', { headers }),
      notifyApi<{ enabled: boolean }>('/me/preferences', { headers }),
    ]);
    setSubscriptions(saved.items); setNotices(inbox.items); setNotificationsEnabled(preferences.enabled);
  }, []);

  useEffect(() => {
    api<{ lines: Line[] }>('/bus-lines').then((data) => setLines(data.lines)).catch(() => setMessage('A rede está temporariamente indisponível. Atualiza a página para tentar de novo.'));
    api<{ items: TicketType[] }>('/ticket-types').then((data) => setCatalog(data.items)).catch(() => setMessage('Não foi possível carregar o catálogo de bilhetes.'));
  }, []);
  useEffect(() => {
    api<{ trips: Trip[] }>(`/trips?date=${date}`).then((data) => setTrips(data.trips)).catch(() => setMessage('Não foi possível carregar as viagens deste dia.'));
  }, [date]);
  useEffect(() => {
    Promise.all(trips.map(async (trip) => [trip.id, (await api<{ accepted: number }>(`/trips/${trip.id}/occupancy?date=${date}`)).accepted] as const))
      .then((entries) => setOccupancy(Object.fromEntries(entries))).catch(() => setOccupancy({}));
  }, [trips, date]);
  useEffect(() => { if (session?.account.role === 'passenger') loadWallet(session).catch(() => setMessage('A sessão expirou. Entra novamente para ver a carteira.')); else setTickets([]); }, [session, loadWallet]);
  useEffect(() => { if (session?.account.role === 'staff') void loadCatalog(session).catch(() => setMessage('Não foi possível carregar o catálogo operacional.')); else setOperationalCatalog([]); }, [session]);
  useEffect(() => { if (session?.account.role === 'passenger') loadNotifications(session).catch(() => setMessage('Não foi possível carregar as notificações.')); else { setSubscriptions([]); setNotices([]); } }, [session, loadNotifications]);
  useEffect(() => { if (page !== 'avisos' || session?.account.role !== 'passenger') return; const timer = setInterval(() => { void loadNotifications(session).catch(() => {}); }, 5000); return () => clearInterval(timer); }, [page, session, loadNotifications]);
  useEffect(() => {
    const path = session?.account.role === 'staff' ? `/operations/disruptions?date=${date}` : `/disruptions?date=${date}`;
    const headers: Record<string, string> = session?.account.role === 'staff' ? { Authorization: `Bearer ${session.token}` } : {};
    api<{ items: Disruption[] }>(path, { headers }).then((data) => setDisruptions(data.items)).catch(() => setMessage('Não foi possível carregar as ocorrências deste dia.'));
  }, [session, date]);

  const shownLines = lineId === 'todas' ? lines : lines.filter((line) => line.id === lineId);
  const shownTrips = useMemo(() => trips.filter((trip) => lineId === 'todas' || trip.lineId === lineId), [trips, lineId]);
  const allStops = Array.from(new Map(lines.flatMap((line) => line.stops.map((stop) => [stop.id, stop] as const))).values());
  const targetOptions = targetType === 'line' ? lines.map((line) => ({ id: line.id, name: `Linha ${line.number} · ${line.name}` })) : targetType === 'stop' ? allStops.map((stop) => ({ id: stop.id, name: stop.name })) : trips.map((trip) => ({ id: trip.id, name: `Viagem ${trip.passages[0]?.plannedTime} · ${trip.passages.at(-1)?.name}` }));

  async function submitAccount(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setMessage('');
    try {
      if (mode === 'register') await api('/accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const active = await api<Session>('/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      sessionStorage.setItem('metro-session', JSON.stringify(active)); setSession(active); setPassword(''); setPage(active.account.role === 'staff' ? 'operacao' : 'bilhetes');
      setMessage(mode === 'register' ? 'Conta criada. Já podes comprar bilhetes.' : 'Sessão iniciada.');
    } catch (error) { setMessage((error as Error).message); }
    finally { setLoading(false); }
  }

  async function buy(item: TicketType) {
    if (!session) { setPage('conta'); setMessage('Entra na tua conta para comprar um bilhete.'); return; }
    const pendingKey = `metro-purchase:${session.account.id}:${item.id}`;
    const key = localStorage.getItem(pendingKey) ?? crypto.randomUUID();
    localStorage.setItem(pendingKey, key); setLoading(true); setMessage('');
    try {
      await api('/ticket-purchases', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}`, 'Idempotency-Key': key }, body: JSON.stringify({ ticketTypeId: item.id }) });
      localStorage.removeItem(pendingKey);
      await loadWallet(session);
      setMessage(`${item.name} comprado e guardado na tua carteira.`);
    } catch (error) { setMessage(`${(error as Error).message} A próxima tentativa usa a mesma operação.`); }
    finally { setLoading(false); }
  }

  function logout() { sessionStorage.removeItem('metro-session'); setSession(null); setPage('rede'); setMessage('Sessão terminada.'); }

  async function refreshOperation() {
    const incidentPath = session?.account.role === 'staff' ? `/operations/disruptions?date=${date}` : `/disruptions?date=${date}`;
    const [schedule, incidents] = await Promise.all([api<{ trips: Trip[] }>(`/trips?date=${date}`), api<{ items: Disruption[] }>(incidentPath, { headers: session ? { Authorization: `Bearer ${session.token}` } : {} })]);
    setTrips(schedule.trips); setDisruptions(incidents.items);
  }
  async function createIncident(event: React.FormEvent) {
    event.preventDefault(); if (!session) return;
    setLoading(true); setMessage('');
    const startsAt = new Date(`${date}T00:00:00Z`).toISOString();
    const endsAt = new Date(Date.parse(startsAt) + 86400000).toISOString();
    try {
      await api('/disruptions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ tripId: incidentTrip, type: incidentType, minutes: incidentType === 'cancellation' ? null : incidentMinutes, description: incidentDescription, startsAt, endsAt }) });
      await refreshOperation(); setIncidentDescription(''); setMessage('Ocorrência criada e publicada nas consultas.');
    } catch (error) { setMessage((error as Error).message); }
    finally { setLoading(false); }
  }
  async function closeIncident(id: string) {
    if (!session) return;
    setLoading(true); setMessage('');
    try { await api(`/disruptions/${id}/close`, { method: 'POST', headers: { Authorization: `Bearer ${session.token}` } }); await refreshOperation(); setMessage('Ocorrência encerrada. O plano original continua disponível.'); }
    catch (error) { setMessage((error as Error).message); }
    finally { setLoading(false); }
  }
  async function showHistory(id: string) {
    if (!session) return;
    try { const result = await api<{ items: { action: string; version: number; occurredAt: string }[] }>(`/operations/audit?entityId=${id}`, { headers: { Authorization: `Bearer ${session.token}` } }); setHistoryId(id); setHistory(result.items); }
    catch (error) { setMessage((error as Error).message); }
  }
  async function subscribe(event: React.FormEvent) {
    event.preventDefault(); if (!session) return;
    setLoading(true); setMessage('');
    try { await notifyApi('/me/subscriptions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ targetType, targetId }) }); await loadNotifications(session); setMessage('Subscrição guardada.'); }
    catch (error) { setMessage((error as Error).message); }
    finally { setLoading(false); }
  }
  async function unsubscribe(id: string) {
    if (!session) return;
    try { await fetch(`/notify/v1/me/subscriptions/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${session.token}` } }).then((response) => { if (!response.ok) throw new Error('Não foi possível remover a subscrição.'); }); await loadNotifications(session); setMessage('Subscrição removida.'); }
    catch (error) { setMessage((error as Error).message); }
  }
  async function setPreference(enabled: boolean) {
    if (!session) return;
    try { await notifyApi('/me/preferences', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ enabled }) }); setNotificationsEnabled(enabled); setMessage(enabled ? 'Avisos ativados.' : 'Avisos pausados.'); }
    catch (error) { setMessage((error as Error).message); }
  }
  function chooseLine(id: string) {
    setLineEditId(id);
    const line = lines.find((candidate) => candidate.id === id);
    setLineNumber(line?.number ?? ''); setLineName(line?.name ?? ''); setLineColor(line?.color ?? '#246bff'); setLineStopsText(line?.stops.map((stop) => stop.name).join(', ') ?? ''); setNetworkHistory([]);
  }
  async function refreshNetwork() {
    const [network, schedule] = await Promise.all([api<{ lines: Line[] }>('/bus-lines'), api<{ trips: Trip[] }>(`/trips?date=${date}`)]);
    setLines(network.lines); setTrips(schedule.trips);
  }
  async function saveLine(event: React.FormEvent) {
    event.preventDefault(); if (!session) return;
    setLoading(true); setMessage('');
    const body = { number: lineNumber.trim(), name: lineName.trim(), color: lineColor, stops: lineStopsText.split(',').map((stop) => stop.trim()).filter(Boolean) };
    try { await api(`/operations/bus-lines${lineEditId ? `/${lineEditId}` : ''}`, { method: lineEditId ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify(body) }); await refreshNetwork(); setMessage(lineEditId ? 'Linha atualizada; os horários anteriores foram preservados.' : 'Linha criada.'); }
    catch (error) { setMessage((error as Error).message); }
    finally { setLoading(false); }
  }
  async function saveSchedule(event: React.FormEvent) {
    event.preventDefault(); if (!session) return;
    setLoading(true); setMessage('');
    try { await api(`/operations/schedules/${scheduleLineId}/${scheduleDay}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ trips: [{ times: scheduleTimes.split(',').map((time) => time.trim()) }] }) }); await refreshNetwork(); setMessage('Novo horário publicado; a versão anterior continua no histórico.'); }
    catch (error) { setMessage((error as Error).message); }
    finally { setLoading(false); }
  }
  async function showNetworkHistory() {
    if (!session || !lineEditId) return;
    try { const result = await api<{ items: { kind: string; version: number; changedAt: string }[] }>(`/operations/network-history/${lineEditId}`, { headers: { Authorization: `Bearer ${session.token}` } }); setNetworkHistory(result.items); }
    catch (error) { setMessage((error as Error).message); }
  }
  async function loadValidations(active: Session) {
    const data = await api<{ items: Validation[] }>('/operations/validations', { headers: { Authorization: `Bearer ${active.token}` } });
    setValidations(data.items);
  }
  async function loadCatalog(active: Session) {
    const data = await api<{ items: TicketType[] }>('/operations/ticket-types', { headers: { Authorization: `Bearer ${active.token}` } });
    setOperationalCatalog(data.items);
  }
  function chooseTicketType(id: string) {
    setCatalogEditId(id);
    const item = operationalCatalog.find((candidate) => candidate.id === id);
    setCatalogCode(item?.code ?? ''); setCatalogName(item?.name ?? ''); setCatalogDescription(item?.description ?? '');
    setCatalogPrice(item?.priceCents ?? 200); setCatalogKind(item?.validity.kind === 'duration' ? 'duration' : 'journeys');
    setCatalogJourneys(item?.validity.journeys ?? 1); setCatalogMinutes(item?.validity.durationMinutes ?? 90); setCatalogOnSale(item?.onSale ?? true);
  }
  async function saveTicketType(event: React.FormEvent) {
    event.preventDefault(); if (!session) return;
    const previous = operationalCatalog.find((item) => item.id === catalogEditId);
    const body = { code: catalogCode.trim(), name: catalogName.trim(), description: catalogDescription.trim(), priceCents: catalogPrice, validity: catalogKind === 'journeys' ? { kind: 'journeys', journeys: catalogJourneys, durationMinutes: catalogMinutes } : { kind: 'duration', durationMinutes: catalogMinutes }, onSale: catalogOnSale, ...(previous ? { expectedVersion: previous.version } : {}) };
    setLoading(true); setMessage('');
    try {
      await api(`/operations/ticket-types${previous ? `/${previous.id}` : ''}`, { method: previous ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify(body) });
      await loadCatalog(session);
      const current = await api<{ items: TicketType[] }>('/ticket-types'); setCatalog(current.items);
      setMessage('Catálogo atualizado. Os bilhetes já adquiridos mantêm as condições originais.');
    } catch (error) { setMessage((error as Error).message); }
    finally { setLoading(false); }
  }
  async function validateTicket(event: React.FormEvent) {
    event.preventDefault(); if (!session) return;
    const body = { ticketId: validationTicketId.trim(), tripId: validationTripId, serviceDate: date, validatorAt: new Date().toISOString() };
    const pending = `metro-validation:${validationTicketId}:${validationTripId}`;
    const saved = localStorage.getItem(pending);
    const operation = saved ? JSON.parse(saved) as { key: string; body: typeof body } : { key: crypto.randomUUID(), body };
    localStorage.setItem(pending, JSON.stringify(operation)); setLoading(true); setMessage('');
    try {
      const response = await fetch('/validate/v1/validation-attempts', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}`, 'Idempotency-Key': operation.key }, body: JSON.stringify(operation.body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.title ?? 'Validação indisponível');
      localStorage.removeItem(pending); setLastValidation(result as Validation);
      await loadValidations(session);
      setMessage(result.decision === 'accepted' ? 'Bilhete aceite. A ocupação foi atualizada.' : `Bilhete recusado: ${result.reason}.`);
      const count = await api<{ accepted: number }>(`/trips/${validationTripId}/occupancy?date=${date}`);
      setOccupancy((current) => ({ ...current, [validationTripId]: count.accepted }));
    } catch (error) { setMessage(`${(error as Error).message}. Repete a tentativa com a mesma chave.`); }
    finally { setLoading(false); }
  }

  return <div className="app-shell">
    <header className="site-header">
      <button className="wordmark" onClick={() => setPage('rede')} aria-label="Metrobus, abrir a rede"><span className="brand-symbol">m<span>•</span></span><span>metrobus<small>Coimbra fictícia</small></span></button>
      <nav aria-label="Navegação principal"><button className={page === 'rede' ? 'selected' : ''} onClick={() => setPage('rede')}>Rede e horários</button>{session?.account.role !== 'staff' && <button className={page === 'bilhetes' ? 'selected' : ''} onClick={() => setPage('bilhetes')}>Bilhetes {tickets.length > 0 && <span className="nav-count">{tickets.length}</span>}</button>}{session?.account.role === 'passenger' && <button className={page === 'avisos' ? 'selected' : ''} onClick={() => setPage('avisos')}>Avisos {notices.length > 0 && <span className="nav-count">{notices.length}</span>}</button>}{session?.account.role === 'staff' && <button className={page === 'operacao' ? 'selected' : ''} onClick={() => setPage('operacao')}>Operação</button>}<button className={page === 'conta' ? 'selected' : ''} onClick={() => setPage('conta')}>{session ? 'A minha conta' : 'Entrar'}</button></nav>
      <span className="status"><i />Rede ativa</span>
    </header>

    <main>
      {message && <div className="message" role="status">{message}<button aria-label="Fechar aviso" onClick={() => setMessage('')}>×</button></div>}
      {page === 'rede' && <>
        <section className="hero"><div className="hero-main"><p className="hero-kicker">A tua cidade, linha a linha</p><h1>Há sempre um caminho pela cidade.</h1><p>Encontra a linha, vê as paragens na ordem certa e consulta a hora planeada de cada viagem.</p><div className="hero-actions"><a href="#horarios">Ver horários <span aria-hidden="true">↗</span></a><button onClick={() => setPage('bilhetes')}>Explorar bilhetes</button></div></div><div className="route-art" aria-hidden="true"><div className="route-line"/><span className="route-stop one"/><span className="route-stop two"/><span className="route-stop three"/><span className="route-bus">m</span><p>SOLUM <span>→</span> PORTAGEM</p></div></section>
        <section className="section" id="horarios"><div className="section-head"><div><p className="section-kicker">Consulta pública</p><h2>Viagens planeadas</h2><p>Seleciona um dia para ver os horários publicados.</p></div><div className="filters"><label>Dia <input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label><label>Linha <select value={lineId} onChange={(event) => setLineId(event.target.value)}><option value="todas">Todas as linhas</option>{lines.map((line) => <option value={line.id} key={line.id}>Linha {line.number}</option>)}</select></label></div></div>
          <div className="departure-board"><div className="board-head"><span>Linha</span><span>Partida</span><span>Destino e passagens</span><span>Estado</span></div>{shownTrips.map((trip) => { const line = lines.find((candidate) => candidate.id === trip.lineId); return <article className="trip-row" key={trip.id}><div className="route-number" style={{ background: line?.color ?? '#246bff' }}>{line?.number ?? '—'}</div><div><strong className="time">{trip.passages[0]?.predictedTime ?? '—'}</strong>{trip.status !== 'scheduled' && <small className="original-time">Plano: {trip.passages[0]?.plannedTime}</small>}</div><div><h3>{trip.passages.at(-1)?.name}</h3>{trip.disruption && <p className="trip-notice">{trip.disruption.description}</p>}<div className="passages">{trip.passages.map((passage) => <span key={passage.stopId}>{passage.name} <b>{passage.plannedTime}{passage.predictedTime && passage.predictedTime !== passage.plannedTime ? ` → ${passage.predictedTime}` : ''}</b></span>)}</div><small>Validações aceites: {occupancy[trip.id] ?? '—'}</small></div><span className={`planned ${trip.status}`}>{trip.status === 'delayed' ? `+${trip.disruption?.minutes} min` : trip.status === 'cancelled' ? 'Cancelada' : trip.status === 'diverted' ? `Desvio · +${trip.disruption?.minutes} min` : 'Planeada'}</span></article>; })}{shownTrips.length === 0 && <p className="empty">Não há viagens publicadas para esta seleção. Experimenta outro dia ou linha.</p>}</div>
        </section>
        <section className="section"><div className="section-head"><div><p className="section-kicker">Percursos</p><h2>Linhas e paragens</h2></div></div><div className="line-grid">{shownLines.map((line) => <article className="line-card" key={line.id}><div className="line-card-head"><span className="route-number" style={{ background: line.color }}>{line.number}</span><div><h3>{line.name}</h3><small>{line.stops.length} paragens</small></div></div><ol>{line.stops.map((stop) => <li key={stop.id}>{stop.name}</li>)}</ol></article>)}</div></section>
      </>}

      {page === 'bilhetes' && <><section className="compact-hero"><p className="section-kicker">Bilhetes</p><h1>Viaja à tua maneira.</h1><p>Escolhe um bilhete. O pagamento é simulado e a compra fica guardada na tua conta.</p></section><section className="section"><div className="section-head"><div><h2>Bilhetes disponíveis</h2><p>Preços e condições fictícios.</p></div></div><div className="ticket-grid">{catalog.map((item) => <article className="ticket-card" key={item.id}><div className="ticket-icon">✳</div><h3>{item.name}</h3><p>{item.description}</p><div className="ticket-meta"><span>{validity(item.validity)}</span><strong>{euro(item.priceCents)}</strong></div><button disabled={loading} onClick={() => buy(item)}>{loading ? 'A processar…' : 'Comprar bilhete'}</button></article>)}</div></section><section className="section wallet"><div className="section-head"><div><p className="section-kicker">A tua conta</p><h2>Carteira</h2></div>{session && <button className="quiet-button" onClick={() => loadWallet(session).catch(() => setMessage('Não foi possível atualizar a carteira.'))}>Atualizar carteira</button>}</div>{!session ? <div className="empty"><p>Entra para ver os bilhetes comprados.</p><button onClick={() => setPage('conta')}>Entrar ou criar conta</button></div> : tickets.length ? <div className="wallet-grid">{tickets.map((ticket) => <article className="wallet-ticket" key={ticket.id}><div className="wallet-ticket-top"><span>metrobus</span><span>{ticket.remainingJourneys === 0 ? 'Utilizado' : ticket.expiresAt && new Date(ticket.expiresAt) <= new Date() ? 'Expirado' : ticket.activatedAt ? 'Ativo' : 'Por ativar'}</span></div><h3>{ticket.name}</h3><p>{validity(ticket.validity)} · {ticket.description}</p>{ticket.expiresAt && <p>Válido até {new Date(ticket.expiresAt).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' })}</p>}<div className="wallet-ticket-bottom"><span>Comprado em {new Date(ticket.purchasedAt).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' })}</span><strong>{euro(ticket.pricePaidCents)}</strong></div><small>ID {ticket.id}</small></article>)}</div> : <div className="empty">Ainda não tens bilhetes. Escolhe uma modalidade acima para começar.</div>}</section></>}

      {page === 'operacao' && session?.account.role === 'staff' && <><section className="compact-hero"><p className="section-kicker">Pessoal operacional</p><h1>Estado da rede.</h1><p>Regista atrasos, cancelamentos e desvios entre as mesmas paragens. Cada alteração mantém histórico e atualiza as consultas públicas.</p></section><section className="section"><div className="section-head"><div><h2>Nova ocorrência</h2><p>Seleciona uma viagem publicada para o dia escolhido.</p></div><div className="filters"><label>Dia <input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label></div></div><form className="operation-form" onSubmit={createIncident}><label>Viagem<select required value={incidentTrip} onChange={(event) => setIncidentTrip(event.target.value)}><option value="">Escolher viagem</option>{trips.map((trip) => <option value={trip.id} key={trip.id}>Linha {lines.find((line) => line.id === trip.lineId)?.number} · {trip.passages[0]?.plannedTime} · {trip.passages.at(-1)?.name}</option>)}</select></label><label>Tipo<select value={incidentType} onChange={(event) => setIncidentType(event.target.value as 'delay' | 'cancellation' | 'diversion')}><option value="delay">Atraso</option><option value="cancellation">Cancelamento</option><option value="diversion">Desvio</option></select></label>{incidentType !== 'cancellation' && <label>Minutos<input type="number" min={incidentType === 'diversion' ? 0 : 1} value={incidentMinutes} onChange={(event) => setIncidentMinutes(Number(event.target.value))} /></label>}<label className="description-field">Descrição<input required minLength={5} maxLength={500} value={incidentDescription} onChange={(event) => setIncidentDescription(event.target.value)} placeholder="Motivo da alteração" /></label><button disabled={loading}>Registar ocorrência</button></form></section><section className="section"><div className="section-head"><div><h2>Ocorrências e histórico</h2></div></div><div className="incident-list">{disruptions.map((incident) => <article key={incident.id}><div><strong>{incident.type === 'delay' ? `Atraso de ${incident.minutes} min` : incident.type === 'diversion' ? `Desvio · +${incident.minutes} min` : 'Cancelamento'}{!incident.active && ' · encerrada'}</strong><p>{incident.description}</p><small>Viagem {incident.tripId} · versão {incident.version}</small>{historyId === incident.id && <ol className="audit-list">{history.map((entry) => <li key={entry.version}>{entry.action} · versão {entry.version} · {new Date(entry.occurredAt).toLocaleString('pt-PT')}</li>)}</ol>}</div><div className="incident-actions"><button className="quiet-button" onClick={() => showHistory(incident.id)}>Ver histórico</button>{incident.active && <button disabled={loading} onClick={() => closeIncident(incident.id)}>Encerrar</button>}</div></article>)}{disruptions.length === 0 && <p className="empty">Sem ocorrências para este dia.</p>}</div></section></>}
      {page === 'conta' && <section className="account-layout"><div className="account-intro"><p className="section-kicker">A tua conta</p><h1>A cidade vai contigo.</h1><p>Cria uma conta fictícia para comprar bilhetes e voltar a encontrá-los na tua carteira.</p></div>{session ? <div className="account-panel"><h2>Sessão iniciada</h2><p>{session.account.email}</p><button onClick={() => setPage(session.account.role === 'staff' ? 'operacao' : 'bilhetes')}>{session.account.role === 'staff' ? 'Abrir operação' : 'Ver a carteira'}</button><button className="quiet-button" onClick={logout}>Terminar sessão</button></div> : <form className="account-panel" onSubmit={submitAccount}><h2>{mode === 'login' ? 'Entrar' : 'Criar conta'}</h2><label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" /></label><label>Palavra-passe<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={12} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label><p className="form-help">Mínimo de 12 caracteres. Usa apenas dados fictícios nesta demonstração.</p><button disabled={loading} type="submit">{loading ? 'A processar…' : mode === 'login' ? 'Entrar' : 'Criar conta'}</button><button type="button" className="quiet-button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Ainda não tens conta? Criar conta' : 'Já tens conta? Entrar'}</button></form>}</section>}
      {page === 'avisos' && session?.account.role === 'passenger' && <><section className="compact-hero"><p className="section-kicker">Avisos</p><h1>Acompanha a tua linha.</h1><p>Segue linhas, paragens ou viagens e recebe as alterações relevantes na tua conta.</p></section><section className="section notice-layout"><div><div className="section-head"><div><h2>As tuas subscrições</h2><p>Escolhe aquilo que queres acompanhar.</p></div></div><form className="operation-form notice-form" onSubmit={subscribe}><label>Seguir<select value={targetType} onChange={(event) => { setTargetType(event.target.value as 'line' | 'stop' | 'trip'); setTargetId(''); }}><option value="line">Linha</option><option value="stop">Paragem</option><option value="trip">Viagem</option></select></label><label>Alvo<select required value={targetId} onChange={(event) => setTargetId(event.target.value)}><option value="">Escolher</option>{targetOptions.map((option) => <option value={option.id} key={option.id}>{option.name}</option>)}</select></label><button disabled={loading}>Seguir</button></form><div className="subscription-list">{subscriptions.map((subscription) => <div key={subscription.id}><span>{subscription.targetType === 'line' ? 'Linha' : subscription.targetType === 'stop' ? 'Paragem' : 'Viagem'} · {subscription.targetId}</span><button onClick={() => unsubscribe(subscription.id)}>Remover</button></div>)}{subscriptions.length === 0 && <p className="empty">Ainda não segues linhas, paragens ou viagens.</p>}</div><div className="preference"><div><strong>Receber avisos</strong><p>Pausa ou retoma a criação de novas notificações.</p></div><button role="switch" aria-checked={notificationsEnabled} className={notificationsEnabled ? 'switch on' : 'switch'} onClick={() => setPreference(!notificationsEnabled)}><i /></button></div></div><div><div className="section-head"><div><h2>Caixa de avisos</h2><p>Alterações recebidas da operação.</p></div><button className="quiet-button" onClick={() => loadNotifications(session).catch(() => setMessage('Não foi possível atualizar os avisos.'))}>Atualizar</button></div><div className="notice-list">{notices.map((notice) => <article key={notice.id}><span className="notice-dot"/><div><h3>{notice.title}</h3><p>{notice.message}</p><small>{new Date(notice.createdAt).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' })}</small></div></article>)}{notices.length === 0 && <p className="empty">Sem avisos recebidos. Segue uma linha e aguarda uma alteração operacional.</p>}</div></div></section></>}
      {page === 'operacao' && session?.account.role === 'staff' && <section className="section"><div className="section-head"><div><p className="section-kicker">Manutenção</p><h2>Rede e horários</h2><p>As alterações são versionadas e atribuídas à conta operacional.</p></div></div><div className="maintenance-grid"><form className="account-panel" onSubmit={saveLine}><h3>Linha e paragens</h3><label>Editar linha<select value={lineEditId} onChange={(event) => chooseLine(event.target.value)}><option value="">Nova linha</option>{lines.map((line) => <option key={line.id} value={line.id}>Linha {line.number}</option>)}</select></label><label>Número<input required maxLength={10} value={lineNumber} onChange={(event) => setLineNumber(event.target.value)} /></label><label>Nome<input required value={lineName} onChange={(event) => setLineName(event.target.value)} /></label><label>Cor<input type="color" value={lineColor} onChange={(event) => setLineColor(event.target.value)} /></label><label>Paragens por ordem, separadas por vírgula<input required value={lineStopsText} onChange={(event) => setLineStopsText(event.target.value)} /></label><button disabled={loading}>{lineEditId ? 'Guardar linha' : 'Criar linha'}</button>{lineEditId && <button className="quiet-button" type="button" onClick={showNetworkHistory}>Ver histórico</button>}{networkHistory.length > 0 && <ol className="audit-list">{networkHistory.map((entry, index) => <li key={`${entry.kind}-${entry.version}-${index}`}>{entry.kind} · versão {entry.version} · {new Date(entry.changedAt).toLocaleString('pt-PT')}</li>)}</ol>}</form><form className="account-panel" onSubmit={saveSchedule}><h3>Publicar horário do dia</h3><label>Linha<select required value={scheduleLineId} onChange={(event) => setScheduleLineId(event.target.value)}><option value="">Escolher linha</option>{lines.map((line) => <option key={line.id} value={line.id}>Linha {line.number} · {line.stops.length} paragens</option>)}</select></label><label>Dia da semana<select value={scheduleDay} onChange={(event) => setScheduleDay(Number(event.target.value))}>{['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'].map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label><label>Horas por paragem, separadas por vírgula<input required value={scheduleTimes} onChange={(event) => setScheduleTimes(event.target.value)} placeholder="09:00, 09:08, 09:15" /></label><p className="form-help">Publica uma viagem e substitui a versão ativa desse dia. A versão anterior fica no histórico.</p><button disabled={loading}>Publicar horário</button></form></div></section>}
      {page === 'operacao' && session?.account.role === 'staff' && <section className="section"><div className="section-head"><div><p className="section-kicker">Validador simulado</p><h2>Validação e utilização</h2><p>Usa o ID apresentado na carteira do passageiro. A decisão é tomada pelo Core e fica no histórico.</p></div><button className="quiet-button" onClick={() => loadValidations(session).catch(() => setMessage('Não foi possível carregar as validações.'))}>Atualizar histórico</button></div><form className="operation-form" onSubmit={validateTicket}><label>ID do bilhete<input required value={validationTicketId} onChange={(event) => setValidationTicketId(event.target.value)} placeholder="UUID da carteira" /></label><label>Viagem<select required value={validationTripId} onChange={(event) => setValidationTripId(event.target.value)}><option value="">Escolher viagem</option>{trips.map((trip) => <option key={trip.id} value={trip.id}>Linha {lines.find((line) => line.id === trip.lineId)?.number} · {trip.passages[0]?.plannedTime}</option>)}</select></label><button disabled={loading}>Passar no validador</button></form>{lastValidation && <div className="empty" role="status">{lastValidation.decision === 'accepted' ? 'Aceite' : 'Recusado'} · {lastValidation.reason} · operação {lastValidation.id}</div>}<div className="incident-list">{validations.slice(0, 10).map((item) => <article key={item.id}><div><strong>{item.decision === 'accepted' ? 'Aceite' : 'Recusado'} · {item.reason}</strong><p>Viagem {item.tripId} · bilhete {item.ticketId}</p><small>{new Date(item.receivedAt).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' })}</small></div></article>)}</div></section>}
      {page === 'operacao' && session?.account.role === 'staff' && <section className="section"><div className="section-head"><div><p className="section-kicker">Bilhetes</p><h2>Catálogo operacional</h2><p>Alterações criam uma nova versão; títulos vendidos preservam o preço e as condições adquiridas.</p></div></div><div className="maintenance-grid"><form className="account-panel" onSubmit={saveTicketType}><h3>{catalogEditId ? 'Editar modalidade' : 'Nova modalidade'}</h3><label>Modalidade<select value={catalogEditId} onChange={(event) => chooseTicketType(event.target.value)}><option value="">Nova modalidade</option>{operationalCatalog.map((item) => <option key={item.id} value={item.id}>{item.name} · v{item.version}{item.onSale ? '' : ' · fora de venda'}</option>)}</select></label><label>Código<input required value={catalogCode} onChange={(event) => setCatalogCode(event.target.value)} pattern="[a-z0-9-]+" /></label><label>Nome<input required value={catalogName} onChange={(event) => setCatalogName(event.target.value)} /></label><label>Descrição<input required value={catalogDescription} onChange={(event) => setCatalogDescription(event.target.value)} /></label><label>Preço em cêntimos<input type="number" min="0" required value={catalogPrice} onChange={(event) => setCatalogPrice(Number(event.target.value))} /></label><label>Direito<select value={catalogKind} onChange={(event) => setCatalogKind(event.target.value as 'journeys' | 'duration')}><option value="journeys">Número de viagens</option><option value="duration">Viagens ilimitadas</option></select></label>{catalogKind === 'journeys' && <label>Viagens<input type="number" min="1" required value={catalogJourneys} onChange={(event) => setCatalogJourneys(Number(event.target.value))} /></label>}<label>Minutos após primeira validação<input type="number" value={catalogMinutes} readOnly /></label><label><input type="checkbox" checked={catalogOnSale} onChange={(event) => setCatalogOnSale(event.target.checked)} /> À venda</label><button disabled={loading}>Guardar no catálogo</button></form><div className="account-panel"><h3>Modalidades existentes</h3><div className="subscription-list">{operationalCatalog.map((item) => <div key={item.id}><span>{item.name} · {euro(item.priceCents)} · v{item.version} · {item.onSale ? 'à venda' : 'fora de venda'}</span><button onClick={() => chooseTicketType(item.id)}>Editar</button></div>)}</div></div></div></section>}
    </main>
    <footer><span>metrobus · Rede fictícia para demonstração</span><span>Horários e preços ilustrativos · Coimbra</span></footer>
  </div>;
}
