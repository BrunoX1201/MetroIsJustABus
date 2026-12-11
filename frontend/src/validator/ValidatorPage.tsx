import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider.tsx';
import { lisbonDate, lisbonTime, load, type DatedPlan, type Line } from '../network/networkApi.ts';
import { newValidationIntent, submitValidation, type ValidationIntent, type ValidationOutcome } from './api.ts';

const reasons: Record<string, string> = {
  'already-validated-on-trip': 'Este bilhete já foi validado nesta viagem.',
  'ticket-not-found': 'Bilhete não encontrado.',
  'ticket-exhausted': 'O bilhete não tem viagens disponíveis.',
  'ticket-expired': 'A validade do bilhete terminou.',
};
const toList = (plans: DatedPlan[]) => plans.filter((plan): plan is DatedPlan & { materialized: true; tripId: string } =>
  plan.materialized === true && typeof plan.tripId === 'string');

export function ValidatorPage() {
  const { me } = useAuth();
  const staff = me?.role === 'staff';
  const [lines, setLines] = useState<Line[]>([]);
  const [lineId, setLineId] = useState('');
  const [day, setDay] = useState(() => lisbonDate(new Date()));
  const [trips, setTrips] = useState<Array<DatedPlan & { materialized: true; tripId: string }>>([]);
  const [tripId, setTripId] = useState('');
  const [ticketId, setTicketId] = useState('');
  const [validatorId, setValidatorId] = useState('VAL-01');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<ValidationIntent | null>(null);
  const [outcome, setOutcome] = useState<ValidationOutcome | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!staff) return;
    let active = true;
    void load<Line[]>('/api/v1/lines').then((state) => {
      if (!active) return;
      if (state.kind === 'ready') {
        setLines(state.data);
        setLineId((old) => old || state.data[0]?.id || '');
      } else if (state.kind === 'error') setMessage(state.message);
    });
    return () => { active = false; };
  }, [staff]);

  useEffect(() => {
    if (!staff || !lineId || !day) return;
    let active = true;
    setTrips([]);
    setTripId('');
    void load<DatedPlan[]>('/api/v1/lines/' + encodeURIComponent(lineId) + '/trips?date=' + encodeURIComponent(day))
      .then((state) => {
        if (!active) return;
        if (state.kind === 'error') {
          setMessage(state.message);
          return;
        }
        const available = state.kind === 'ready' ? toList(state.data) : [];
        setTrips(available);
        setTripId(available[0]?.tripId ?? '');
      });
    return () => { active = false; };
  }, [staff, lineId, day]);

  function changed() {
    // Changing any field creates a different operation and invalidates the previous repeat action.
    setPending(null);
    setOutcome(null);
    setMessage('');
  }

  async function send(intent: ValidationIntent) {
    if (!staff || busy) return;
    setBusy(true);
    setMessage('');
    const next = await submitValidation(intent);
    setOutcome(next);
    setBusy(false);
    if (next.kind === 'result') {
      setMessage(next.result.outcome === 'accepted'
        ? (next.replayed ? 'Validação aceite anteriormente; nenhuma segunda viagem consumida.' : 'Validação aceite.')
        : (reasons[next.result.reason ?? ''] ?? 'Validação recusada.'));
    } else if (next.kind === 'unknown') {
      setMessage('Sem confirmação do serviço. Repetir a mesma operação preserva a chave e a hora originais.');
    } else {
      setMessage(next.detail);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!staff || !tripId || !ticketId.trim() || !validatorId.trim()) return;
    const intent = newValidationIntent(ticketId, tripId, validatorId);
    setPending(intent);
    void send(intent);
  }

  if (!staff) return <section className="section-block"><p className="empty-state" role="alert">Apenas o pessoal operacional com sessão iniciada pode usar o validador.</p></section>;

  return <section className="section-block" aria-labelledby="validator-title">
    <div className="section-header"><div><span className="eyebrow">OPERAÇÃO</span><h2 id="validator-title">Validador de bilhetes</h2>
      <p>Validação simulada numa viagem concreta. Apenas viagens já materializadas podem ser selecionadas.</p></div></div>
    <form className="panel disruption-form" aria-label="Validar bilhete" onSubmit={submit}>
      <label>Linha
        <select value={lineId} disabled={busy} onChange={(event) => { changed(); setLineId(event.target.value); }} required>
          {lines.length === 0 && <option value="">Sem linhas disponíveis</option>}
          {lines.map((line) => <option value={line.id} key={line.id}>{line.code} — {line.name}</option>)}
        </select>
      </label>
      <label>Data
        <input type="date" value={day} disabled={busy} onChange={(event) => { changed(); setDay(event.target.value); }} required />
      </label>
      <label>Viagem materializada
        <select value={tripId} disabled={busy} onChange={(event) => { changed(); setTripId(event.target.value); }} required>
          {trips.length === 0 && <option value="">Sem viagens materializadas nesta data</option>}
          {trips.map((trip) => <option value={trip.tripId} key={trip.tripId}>{lisbonTime(trip.departureAt)} — {trip.finalDestination}</option>)}
        </select>
      </label>
      <label>Identificador do bilhete
        <input value={ticketId} disabled={busy} onChange={(event) => { changed(); setTicketId(event.target.value); }} placeholder="UUID do bilhete" required />
      </label>
      <label>Identificador do validador
        <input value={validatorId} disabled={busy} onChange={(event) => { changed(); setValidatorId(event.target.value); }} maxLength={64} required />
      </label>
      <button className="primary-button" type="submit" disabled={busy || !tripId || !ticketId.trim() || !validatorId.trim()}>
        {busy ? 'A validar…' : 'Validar bilhete'}
      </button>
      {pending && <button className="text-link" type="button" disabled={busy} onClick={() => void send(pending)}>
        Repetir mesma operação
      </button>}
    </form>
    {message && <p className={outcome?.kind === 'error' ? 'form-error' : 'auth-notice'} role="status">{message}</p>}
    {outcome?.kind === 'result' && <p className="session-note" role="status">
      Decisão: {outcome.result.outcome === 'accepted' ? 'Aceite' : 'Recusada'} ·
      {outcome.replayed ? ' Repetição idempotente ·' : ''} Referência: {outcome.result.validationId}
    </p>}
  </section>;
}
