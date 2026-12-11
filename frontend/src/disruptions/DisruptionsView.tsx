import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider.tsx';
import { load, lisbonDate, type DatedPlan } from '../network/networkApi.ts';
import { useCatalogue } from '../network/NetworkView.tsx';
import { intentFor, listDisruptions, scheduleOptions, send, shouldReload, type Disruption, type DisruptionType, type Intent, type Operation, type Outcome } from './disruptionsApi.ts';

// Staff page "Perturbações" (REQ-DIS-14): list, register, change and end through the API.
const typeLabel: Record<DisruptionType, string> = { delay: 'Atraso', cancellation: 'Cancelamento', diversion: 'Desvio', closure: 'Encerramento de paragem' };
const statusLabel: Record<Disruption['status'], string> = { scheduled: 'Agendada', active: 'Ativa', expired: 'Expirada', ended: 'Terminada' };
const dateTime = (iso: string | null) => (iso ? new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)) : '—');
/** `datetime-local` (local time) to the contract's UTC instant without milliseconds. */
const toInstant = (local: string) => new Date(local).toISOString().replace('.000Z', 'Z');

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
  const [form, setForm] = useState({ type: 'delay' as DisruptionType, lineIds: [] as string[], stopIds: [] as string[], tripIds: [] as string[], startsAt: '', endsAt: '', delayMinutes: '10', notServedStopIds: [] as string[], description: '' });
  const [editing, setEditing] = useState<{ id: string; endsAt: string; delayMinutes: string; description: string } | null>(null);

  const catalogue = useCatalogue();
  const network = catalogue.kind === 'ready' ? catalogue.data : null;
  const [schedules, setSchedules] = useState<Array<{ id: string; label: string }>>([]);
  const [schedulesFailed, setSchedulesFailed] = useState(false);
  const serviceDate = form.startsAt ? form.startsAt.slice(0, 10) : lisbonDate(new Date());
  const shownLines = network ? (form.lineIds.length ? network.lines.filter((line) => form.lineIds.includes(line.id)) : network.lines) : [];
  const lineKey = shownLines.map((line) => line.id).join();
  // Schedules running on the start date, for the chosen lines (all lines when none is chosen).
  useEffect(() => {
    if (!network) return;
    let live = true;
    void Promise.all(lineKey.split(',').filter(Boolean).map((id) => load<DatedPlan[]>(`/api/v1/lines/${id}/trips?date=${serviceDate}`))).then((results) => {
      if (!live) return;
      setSchedulesFailed(results.some((result) => result.kind === 'error'));
      setSchedules(scheduleOptions(results.flatMap((result) => (result.kind === 'ready' ? result.data : [])), new Map(network.lines.map((line) => [line.id, line.code]))));
    });
    return () => { live = false; };
  }, [network, lineKey, serviceDate]);
  const stopOptions = network?.stops.map((stop) => ({ id: stop.id, label: `${stop.name} (${stop.code})` })) ?? [];
  const lineOptions = network?.lines.map((line) => ({ id: line.id, label: line.name === line.code ? line.code : `${line.code} · ${line.name}` })) ?? [];
  // Not-served stops must belong to a target line (AC-06 d): offer only those stops.
  const routeStops = new Set(shownLines.flatMap((line) => line.patterns.flatMap((pattern) => pattern.stopIds)));
  const routeStopOptions = stopOptions.filter((stop) => routeStops.has(stop.id));
  const nameOf = new Map([...lineOptions, ...stopOptions, ...schedules].map((option) => [option.id, option.label]));
  const names = (list: string[]) => list.map((id) => nameOf.get(id) ?? id).join(', ') || '—';

  const reload = useCallback(async () => {
    setLoadError(false);
    try { setItems(await listDisruptions()); } catch { setLoadError(true); }
  }, []);

  useEffect(() => { if (me?.role === 'staff') void reload(); }, [me, reload]);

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
    if (shouldReload(outcome)) await reload();
  }

  function register(event: FormEvent) {
    event.preventDefault();
    // A choice hidden by a later change of lines or date is neither sent nor dropped in silence:
    // dropping a schedule would widen a trip cancellation to the whole line (PR #127 review).
    const hidden = (form.type !== 'closure' && form.tripIds.some((id) => !schedules.some((option) => option.id === id)))
      || (form.type === 'diversion' && form.notServedStopIds.some((id) => !routeStops.has(id)));
    if (hidden) return setMessage('Há horários ou paragens escolhidos que já não estão na lista (mudaste as linhas ou a data). Escolhe-os de novo.');
    const body: Record<string, unknown> = { type: form.type, startsAt: form.startsAt ? toInstant(form.startsAt) : undefined };
    if (form.endsAt) body.endsAt = toInstant(form.endsAt);
    if (form.type === 'closure') body.stopIds = form.stopIds;
    else { body.lineIds = form.lineIds; body.tripIds = form.tripIds; }
    if (form.type === 'delay') body.delayMinutes = Number(form.delayMinutes);
    if (form.type === 'diversion') body.notServedStopIds = form.notServedStopIds;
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

  type Text = 'type' | 'startsAt' | 'endsAt' | 'delayMinutes' | 'description';
  type List = 'lineIds' | 'stopIds' | 'tripIds' | 'notServedStopIds';
  const field = (name: Text) => ({ value: form[name], onChange: (e: { target: { value: string } }) => setForm({ ...form, [name]: e.target.value }) });

  const pick = (name: List, label: string, options: Array<{ id: string; label: string }>, required = false) => <label>{label}
    <select multiple size={Math.min(8, Math.max(3, options.length))} required={required} value={form[name]} onChange={(e) => setForm({ ...form, [name]: Array.from(e.target.selectedOptions, (option) => option.value) })}>
      {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select></label>;

  return <section className="section-block" aria-labelledby="disruptions-title">
    <div className="section-header"><div><span className="eyebrow">OPERAÇÃO</span><h2 id="disruptions-title">Perturbações</h2><p>Regista, altera e termina perturbações da rede. Escolhe as linhas, paragens e horários nas listas (Ctrl ou ⌘ para escolher vários).</p></div></div>

    <form className="panel disruption-form" onSubmit={register} aria-label="Registar perturbação">
      <h3>Registar</h3>
      <label>Tipo <select {...field('type')}>{Object.entries(typeLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {form.type === 'closure'
        ? pick('stopIds', 'Paragens encerradas', stopOptions, true)
        : <>{pick('lineIds', 'Linhas', lineOptions)}{pick('tripIds', `Horários (partidas a ${serviceDate})`, schedules)}</>}
      {form.type === 'delay' && <label>Atraso (minutos) <input type="number" min={1} max={600} {...field('delayMinutes')} required /></label>}
      {form.type === 'diversion' && pick('notServedStopIds', 'Paragens não servidas', routeStopOptions, true)}
      {schedulesFailed && <p role="alert">Não foi possível carregar todos os horários. Muda a data ou as linhas para tentar de novo.</p>}
      {catalogue.kind === 'error' && <p role="alert">{catalogue.message}</p>}
      <label>Início <input type="datetime-local" {...field('startsAt')} required /></label>
      <label>Fim previsto (opcional) <input type="datetime-local" {...field('endsAt')} /></label>
      <label>Descrição (opcional) <input {...field('description')} maxLength={500} /></label>
      <button type="submit" disabled={busy}>{busy ? 'A enviar…' : 'Registar'}</button>
    </form>

    {message && <p role="status">{message}</p>}
    {loadError && <p role="alert">Não foi possível carregar as perturbações. <button className="text-link" onClick={() => void reload()}>Tentar de novo</button></p>}

    <div className="panel">
      <h3>Lista</h3>
      {items?.length === 0 && <p className="empty-state">Sem perturbações registadas.</p>}
      {items?.map((d) => <article className="detail-alert" key={d.id} data-disruption-id={d.id}>
        <div className="detail-alert-head"><div><small>{typeLabel[d.type]} · {statusLabel[d.status]} · versão {d.version}</small>
          <h3>{d.type === 'delay' ? `+${d.effect.delayMinutes} min` : typeLabel[d.type]}{d.description ? ` — ${d.description}` : ''}</h3></div></div>
        <p>De {dateTime(d.startsAt)} até {dateTime(d.endedAt ?? d.endsAt)}{d.endedAt ? ' (terminada)' : ''}</p>
        <p><small>Linhas: {names(d.targets.lineIds)} · Paragens: {names(d.targets.stopIds)} · Horários: {names(d.targets.tripIds)}</small></p>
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
