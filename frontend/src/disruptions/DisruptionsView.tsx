import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider.tsx';
import { intentFor, listDisruptions, send, shouldReload, type Disruption, type DisruptionType, type Intent, type Operation, type Outcome } from './disruptionsApi.ts';

// Staff page "Perturbações" (REQ-DIS-14): list, register, change and end through the API.
const typeLabel: Record<DisruptionType, string> = { delay: 'Atraso', cancellation: 'Cancelamento', diversion: 'Desvio', closure: 'Encerramento de paragem' };
const statusLabel: Record<Disruption['status'], string> = { scheduled: 'Agendada', active: 'Ativa', expired: 'Expirada', ended: 'Terminada' };
const dateTime = (iso: string | null) => (iso ? new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)) : '—');
/** `datetime-local` (local time) to the contract's UTC instant without milliseconds. */
const toInstant = (local: string) => new Date(local).toISOString().replace('.000Z', 'Z');
/** Ids typed one per line or separated by commas. */
const ids = (text: string) => text.split(/[\s,]+/).filter(Boolean);

function outcomeMessage(outcome: Outcome): string {
  if (outcome.kind === 'done') return outcome.replayed ? 'Pedido já tinha sido aceite (repetição sem efeitos novos).' : 'Guardado.';
  if (outcome.kind === 'retry') return 'Sem resposta do sistema. Volta a tentar: o pedido repetido usa a mesma chave e não duplica a perturbação.';
  return outcome.problem?.detail ?? outcome.problem?.title ?? `Pedido recusado (${outcome.status}).`;
}

export function DisruptionsView() {
  const { me } = useAuth();
  const [items, setItems] = useState<Disruption[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [pending, setPending] = useState<Intent | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [form, setForm] = useState({ type: 'delay' as DisruptionType, lineIds: '', stopIds: '', tripIds: '', startsAt: '', endsAt: '', delayMinutes: '10', notServedStopIds: '', description: '' });
  const [editing, setEditing] = useState<{ id: string; endsAt: string; delayMinutes: string; description: string } | null>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    try { setItems(await listDisruptions()); } catch { setLoadError(true); }
  }, []);

  useEffect(() => { if (me?.role === 'staff') void load(); }, [me, load]);

  if (me?.role !== 'staff') return <section className="section-block"><p className="empty-state">Esta página é só para o pessoal operacional. Entra com uma conta de pessoal.</p></section>;

  async function run(operation: Operation) {
    const intent = intentFor(pending, operation);
    setPending(intent);
    setBusy(true);
    setMessage('');
    const outcome = await send(intent);
    setBusy(false);
    setMessage(outcomeMessage(outcome));
    if (outcome.kind !== 'retry') setPending(null);
    if (outcome.kind === 'done') setEditing(null);
    if (shouldReload(outcome)) await load();
  }

  function register(event: FormEvent) {
    event.preventDefault();
    const body: Record<string, unknown> = { type: form.type, startsAt: form.startsAt ? toInstant(form.startsAt) : undefined };
    if (form.endsAt) body.endsAt = toInstant(form.endsAt);
    if (form.type === 'closure') body.stopIds = ids(form.stopIds);
    else { body.lineIds = ids(form.lineIds); body.tripIds = ids(form.tripIds); }
    if (form.type === 'delay') body.delayMinutes = Number(form.delayMinutes);
    if (form.type === 'diversion') body.notServedStopIds = ids(form.notServedStopIds);
    if (form.description.trim()) body.description = form.description.trim();
    void run({ kind: 'register', body });
  }

  function saveChange(event: FormEvent, disruption: Disruption) {
    event.preventDefault();
    if (!editing) return;
    const body: Record<string, unknown> = { expectedVersion: disruption.version, description: editing.description.trim() || null };
    if (editing.endsAt) body.endsAt = toInstant(editing.endsAt);
    if (disruption.type === 'delay') body.delayMinutes = Number(editing.delayMinutes);
    void run({ kind: 'update', id: disruption.id, body });
  }

  const field = (name: keyof typeof form) => ({ value: form[name], onChange: (e: { target: { value: string } }) => setForm({ ...form, [name]: e.target.value }) });

  return <section className="section-block" aria-labelledby="disruptions-title">
    <div className="section-header"><div><span className="eyebrow">OPERAÇÃO</span><h2 id="disruptions-title">Perturbações</h2><p>Regista, altera e termina perturbações da rede. Os identificadores de linhas, paragens e horários são os do modelo de rede.</p></div></div>

    <form className="panel disruption-form" onSubmit={register} aria-label="Registar perturbação">
      <h3>Registar</h3>
      <label>Tipo <select {...field('type')}>{Object.entries(typeLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {form.type === 'closure'
        ? <label>Paragens encerradas <input {...field('stopIds')} placeholder="UUID das paragens" required /></label>
        : <><label>Linhas <input {...field('lineIds')} placeholder="UUID das linhas" /></label><label>Horários (viagens) <input {...field('tripIds')} placeholder="UUID dos horários" /></label></>}
      {form.type === 'delay' && <label>Atraso (minutos) <input type="number" min={1} max={600} {...field('delayMinutes')} required /></label>}
      {form.type === 'diversion' && <label>Paragens não servidas <input {...field('notServedStopIds')} placeholder="UUID das paragens" required /></label>}
      <label>Início <input type="datetime-local" {...field('startsAt')} required /></label>
      <label>Fim previsto (opcional) <input type="datetime-local" {...field('endsAt')} /></label>
      <label>Descrição (opcional) <input {...field('description')} maxLength={500} /></label>
      <button type="submit" disabled={busy}>{busy ? 'A enviar…' : 'Registar'}</button>
    </form>

    {message && <p role="status">{message}</p>}
    {loadError && <p role="alert">Não foi possível carregar as perturbações. <button className="text-link" onClick={() => void load()}>Tentar de novo</button></p>}

    <div className="panel">
      <h3>Lista</h3>
      {items?.length === 0 && <p className="empty-state">Sem perturbações registadas.</p>}
      {items?.map((d) => <article className="detail-alert" key={d.id} data-disruption-id={d.id}>
        <div className="detail-alert-head"><div><small>{typeLabel[d.type]} · {statusLabel[d.status]} · versão {d.version}</small>
          <h3>{d.type === 'delay' ? `+${d.effect.delayMinutes} min` : typeLabel[d.type]}{d.description ? ` — ${d.description}` : ''}</h3></div></div>
        <p>De {dateTime(d.startsAt)} até {dateTime(d.endedAt ?? d.endsAt)}{d.endedAt ? ' (terminada)' : ''}</p>
        <p><small>Linhas: {d.targets.lineIds.join(', ') || '—'} · Paragens: {d.targets.stopIds.join(', ') || '—'} · Horários: {d.targets.tripIds.join(', ') || '—'}</small></p>
        {d.status !== 'ended' && <div>
          <button className="text-link" disabled={busy} onClick={() => setEditing({ id: d.id, endsAt: '', delayMinutes: String(d.effect.delayMinutes ?? ''), description: d.description ?? '' })}>Alterar</button>
          <button className="text-link" disabled={busy} onClick={() => void run({ kind: 'end', id: d.id, body: { expectedVersion: d.version } })}>Terminar</button>
        </div>}
        {editing?.id === d.id && <form className="disruption-form" onSubmit={(e) => saveChange(e, d)} aria-label="Alterar perturbação">
          {d.type === 'delay' && <label>Atraso (minutos) <input type="number" min={1} max={600} value={editing.delayMinutes} onChange={(e) => setEditing({ ...editing, delayMinutes: e.target.value })} /></label>}
          <label>Novo fim previsto <input type="datetime-local" value={editing.endsAt} onChange={(e) => setEditing({ ...editing, endsAt: e.target.value })} /></label>
          <label>Descrição <input value={editing.description} maxLength={500} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></label>
          <button type="submit" disabled={busy}>Guardar</button> <button type="button" className="text-link" onClick={() => setEditing(null)}>Cancelar</button>
        </form>}
      </article>)}
    </div>
  </section>;
}
