import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  formatRoute, lineRoute, lisbonDate, lisbonTime, load, parseRoute, searchLines, tripPath, tripRoute, tripRows,
  type DatedPlan, type Line, type LineDetail, type Load, type Route, type Stop, type StopPassage, type TripDetail,
} from './networkApi.ts';
import type { Disruption } from '../disruptions/disruptionsApi.ts';

const LOADING = { kind: 'loading' } as const;
const directionLabel: Record<string, string> = { 'P-S': 'Ida', 'S-P': 'Volta' };
const statusLabel = (trip: TripDetail) => ({
  scheduled: 'Conforme o plano',
  delayed: `Atrasada ${trip.effectiveView.delayMinutes} min`,
  diverted: 'Desviada: há paragens não servidas',
  cancelled: 'Cancelada',
} as Record<string, string>)[trip.effectiveView.status] ?? trip.effectiveView.status;

export function useLoad<T>(path: string | null): Load<T> {
  const [state, setState] = useState<{ path: string | null; value: Load<T> }>({ path: null, value: LOADING });
  useEffect(() => {
    if (!path) return;
    let live = true;
    void load<T>(path).then((value) => { if (live) setState({ path, value }); });
    return () => { live = false; };
  }, [path]);
  return state.path === path ? state.value : LOADING;
}

/** Catalogue: every line with its patterns, and stop names by id (lists are small: 5 lines, 39 stops). */
export function useCatalogue(): Load<{ lines: LineDetail[]; stops: Stop[]; names: Map<string, string> }> {
  const [state, setState] = useState<Load<{ lines: LineDetail[]; stops: Stop[]; names: Map<string, string> }>>(LOADING);
  useEffect(() => {
    let live = true;
    void (async () => {
      const [lines, stops] = await Promise.all([load<Line[]>('/api/v1/lines'), load<Stop[]>('/api/v1/stops')]);
      if (lines.kind !== 'ready') return live && setState(lines.kind === 'empty' ? { kind: 'empty' } : lines);
      if (stops.kind === 'error') return live && setState(stops);
      const details = await Promise.all(lines.data.map((line) => load<LineDetail>(`/api/v1/lines/${line.id}`)));
      const failed = details.find((detail) => detail.kind !== 'ready');
      if (failed) return live && setState(failed.kind === 'error' ? failed : { kind: 'error', message: 'A informação da rede está indisponível.' });
      const stopList = stops.kind === 'ready' ? stops.data : [];
      if (live) setState({ kind: 'ready', data: { lines: details.map((detail) => (detail as { data: LineDetail }).data), stops: stopList, names: new Map(stopList.map((stop) => [stop.id, stop.name])) } });
    })();
    return () => { live = false; };
  }, []);
  return state;
}

function State<T>({ state, empty, children }: { state: Load<T>; empty: string; children: (data: T) => ReactNode }) {
  if (state.kind === 'loading') return <p className="empty-state" role="status">A carregar…</p>;
  if (state.kind === 'empty') return <p className="empty-state">{empty}</p>;
  if (state.kind === 'error') return <p className="empty-state" role="alert">{state.message}</p>;
  return <>{children(state.data)}</>;
}

export function LineBadge({ line, small = false }: { line: Line; small?: boolean }) {
  return <span className={small ? 'line-badge small' : 'line-badge'} style={{ '--line-color': line.lineType === 'urban' ? '#ed7358' : '#8875d4' } as CSSProperties}>{line.code}</span>;
}

function useRoute(): Route {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const update = () => setHash(location.hash);
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  return parseRoute(hash);
}

const Back = () => <a className="text-link" href={formatRoute({ page: 'lines' })}>← Todas as linhas</a>;

function DateField({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  return <label className="search-field"><span aria-hidden="true">◷</span><span className="sr-only">Data</span><input type="date" value={value} onChange={(event) => event.target.value && onChange(event.target.value)} /></label>;
}

export function NetworkView({ compact = false }: { compact?: boolean }) {
  const catalogue = useCatalogue();
  const route = useRoute();
  const page = compact ? { page: 'lines' as const } : route;
  return <section className="section-block" aria-labelledby="lines-title">
    {page.page === 'lines' && <LinesPage catalogue={catalogue} compact={compact} />}
    {page.page === 'line' && <LinePage catalogue={catalogue} id={page.id} date={page.date} />}
    {page.page === 'stop' && <StopPage catalogue={catalogue} id={page.id} date={page.date} />}
    {page.page === 'trip' && <TripPage catalogue={catalogue} path={tripPath({ id: page.id, scheduleId: '', serviceDate: '' })} />}
    {page.page === 'schedule' && <TripPage catalogue={catalogue} path={tripPath({ id: null, scheduleId: page.scheduleId, serviceDate: page.serviceDate })} />}
  </section>;
}

type Catalogue = ReturnType<typeof useCatalogue>;

function LinesPage({ catalogue, compact }: { catalogue: Catalogue; compact: boolean }) {
  const [query, setQuery] = useState('');
  const today = lisbonDate(new Date());
  return <>
    <div className="section-header"><div><span className="eyebrow">A REDE</span><h2 id="lines-title">{compact ? 'Linhas da rede' : 'Linhas e paragens'}</h2><p>Pesquisa uma linha ou paragem e consulta o percurso ordenado.</p></div>{compact && <a className="text-link" href={formatRoute({ page: 'lines' })}>Ver todas ↗</a>}</div>
    {!compact && <div className="filter-row"><label className="search-field"><span aria-hidden="true">⌕</span><span className="sr-only">Pesquisar linha ou paragem</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pesquisar linha ou paragem..." /></label></div>}
    <State state={catalogue} empty="A rede ainda não tem linhas.">{({ lines, stops, names }) => {
      const found = searchLines(lines, names, query).slice(0, compact ? 3 : undefined);
      const stopHits = query.trim() ? searchLines(stops.map((stop) => ({ ...stop, lineType: '', patterns: [] })), names, query) : [];
      return <>
        <div className="line-grid">{found.map((line) => {
          const stopsOfFirst = lineRoute(line, names)[0]?.stops ?? [];
          return <article className="line-card" key={line.id}>
            <div className="line-card-top"><LineBadge line={line} /></div>
            <h3>{line.name}</h3>
            {stopsOfFirst.length > 0 && <div className="route"><span>{stopsOfFirst[0]}</span><i /><span>{stopsOfFirst.at(-1)}</span></div>}
            <p className="line-meta">{line.lineType === 'urban' ? 'Urbana' : 'Suburbana'}<span>·</span>{stopsOfFirst.length} paragens</p>
            <a className="text-link" href={formatRoute({ page: 'line', id: line.id, date: today })}>Ver percurso e horários ↗</a>
          </article>;
        })}{found.length === 0 && stopHits.length === 0 && <p className="empty-state">Não há linhas nem paragens que correspondam à pesquisa.</p>}</div>
        {stopHits.length > 0 && <div className="panel" style={{ marginTop: 15 }}><div className="panel-header"><h2>Paragens</h2></div>{stopHits.map((stop) => <div className="subscription-row" key={stop.id}><div><strong>{stop.name}</strong><span>{stop.code}</span></div><a className="text-link" href={formatRoute({ page: 'stop', id: stop.id, date: today })}>Ver passagens ↗</a></div>)}</div>}
      </>;
    }}</State>
  </>;
}

function LinePage({ catalogue, id, date }: { catalogue: Catalogue; id: string; date: string }) {
  const trips = useLoad<DatedPlan[]>(`/api/v1/lines/${id}/trips?date=${date}`);
  return <State state={catalogue} empty="A rede ainda não tem linhas.">{({ lines, names }) => {
    const line = lines.find((item) => item.id === id);
    if (!line) return <><Back /><p className="empty-state" role="alert">Não encontrámos o que procuras na rede.</p></>;
    return <>
      <Back />
      <div className="section-header"><div><span className="eyebrow">LINHA</span><h2 id="lines-title"><LineBadge line={line} small /> {line.name}</h2></div></div>
      <div className="line-grid">{line.patterns.map((pattern) => <article className="line-card" key={`${pattern.direction}-${pattern.patternNo}`}>
        <h3>{directionLabel[pattern.direction] ?? pattern.direction} · percurso {pattern.patternNo}</h3>
        <div className="stop-list"><small>PARAGENS</small>{pattern.stopIds.map((stopId, index) => <div key={`${index}-${stopId}`}><i /><a className="text-link" href={formatRoute({ page: 'stop', id: stopId, date })}>{names.get(stopId) ?? 'Paragem sem nome'}</a><small>{index === 0 ? 'Início' : index === pattern.stopIds.length - 1 ? 'Fim' : ''}</small></div>)}</div>
      </article>)}</div>
      <section className="panel" style={{ marginTop: 15 }} aria-labelledby="trips-title">
        <div className="panel-header"><div><span className="eyebrow">HORÁRIOS</span><h2 id="trips-title">Viagens do dia</h2></div><DateField value={date} onChange={(next) => { location.hash = formatRoute({ page: 'line', id, date: next }); }} /></div>
        <State state={trips} empty="Não há viagens desta linha nesta data.">{(items) => <div className="departure-list">{items.map((trip) => <a className="departure" key={`${trip.scheduleId}-${trip.serviceDate}`} href={formatRoute(tripRoute(trip))}>
          <div className="departure-time"><strong>{lisbonTime(trip.departureAt)}</strong><span>{trip.materialized ? '' : 'Previsão'}</span></div>
          <div className="departure-route"><strong>{trip.finalDestination}</strong><span>{directionLabel[trip.direction] ?? trip.direction} · {trip.stopTimes.length} paragens</span></div>
        </a>)}</div>}</State>
      </section>
    </>;
  }}</State>;
}

function StopPage({ catalogue, id, date }: { catalogue: Catalogue; id: string; date: string }) {
  const passages = useLoad<StopPassage[]>(`/api/v1/stops/${id}/passages?date=${date}`);
  return <State state={catalogue} empty="A rede ainda não tem paragens.">{({ lines, stops }) => {
    const stop = stops.find((item) => item.id === id);
    if (!stop) return <><Back /><p className="empty-state" role="alert">Não encontrámos o que procuras na rede.</p></>;
    const serving = lines.filter((line) => line.patterns.some((pattern) => pattern.stopIds.includes(id)));
    const lineById = new Map(lines.map((line) => [line.id, line]));
    return <>
      <Back />
      <div className="section-header"><div><span className="eyebrow">PARAGEM · {stop.code}</span><h2 id="lines-title">{stop.name}</h2><p>Linhas: {serving.map((line) => line.code).join(', ') || 'nenhuma'}</p></div></div>
      <section className="panel" style={{ marginTop: 15 }} aria-labelledby="passages-title">
        <div className="panel-header"><div><span className="eyebrow">PASSAGENS</span><h2 id="passages-title">Horários nesta paragem</h2></div><DateField value={date} onChange={(next) => { location.hash = formatRoute({ page: 'stop', id, date: next }); }} /></div>
        <State state={passages} empty="Não há passagens nesta paragem nesta data.">{(items) => <div className="departure-list">{items.map((passage) => {
          const line = lineById.get(passage.lineId);
          return <a className="departure" key={`${passage.scheduleId}-${passage.serviceDate}-${passage.position}`} href={formatRoute(tripRoute(passage))}>
            <div className="departure-time"><strong>{lisbonTime(passage.plannedAt)}</strong><span>{passage.materialized ? '' : 'Previsão'}</span></div>
            {line && <LineBadge line={line} small />}
            <div className="departure-route"><strong>{line?.name ?? 'Linha'}</strong><span>Partida da origem às {lisbonTime(passage.departureAt)}</span></div>
          </a>;
        })}</div>}</State>
      </section>
    </>;
  }}</State>;
}

function TripPage({ catalogue, path }: { catalogue: Catalogue; path: string }) {
  const trip = useLoad<TripDetail>(path);
  const names = catalogue.kind === 'ready' ? catalogue.data.names : new Map<string, string>();
  const line = useMemo(() => catalogue.kind === 'ready' && trip.kind === 'ready' ? catalogue.data.lines.find((item) => item.id === trip.data.lineId) : undefined, [catalogue, trip]);
  return <>
    <Back />
    <State state={trip} empty="Esta viagem não tem informação.">{(detail) => <>
      <div className="section-header"><div><span className="eyebrow">VIAGEM · {detail.serviceDate}{detail.materialized ? '' : ' · PREVISÃO'}</span><h2 id="lines-title">{line && <LineBadge line={line} small />} {lisbonTime(detail.departureAt)} → {detail.finalDestination}</h2><p role="status">{statusLabel(detail)}</p></div></div>
      <section className="panel" style={{ marginTop: 15 }} aria-label="Paragens da viagem">
        <div className="departure-list">{tripRows(detail, names).map((row, index) => <div className={row.notServed ? 'departure not-served' : 'departure'} key={index}>
          <div className="departure-time"><strong>{row.planned}</strong><span>{row.expected ? `Prevista ${row.expected}` : ''}</span></div>
          <div className="departure-route"><strong>{row.stop}</strong><span>{row.notServed ? 'Não servida' : detail.effectiveView.status === 'cancelled' ? 'Viagem cancelada' : ''}</span></div>
        </div>)}</div>
      </section>
    </>}</State>
  </>;
}

const typeLabel: Record<string, string> = { delay: 'Atraso', cancellation: 'Cancelamento', diversion: 'Desvio', closure: 'Encerramento' };

/** Public service notices: active and scheduled disruptions (GET /v1/disruptions without status, REQ-DIS-12). */
export function ServiceNotices({ notices }: { notices: Load<{ items: Disruption[] }> }) {
  const shown: Load<Disruption[]> = notices.kind === 'ready' ? (notices.data.items.length ? { kind: 'ready', data: notices.data.items } : { kind: 'empty' }) : notices;
  return <section className="panel alert-panel" aria-labelledby="operations-title">
    <div className="panel-header"><div><span className="eyebrow">ESTADO DA REDE</span><h2 id="operations-title">Avisos de serviço</h2></div></div>
    <State state={shown} empty="Não há avisos de serviço: a rede circula conforme o plano.">{(items) => <>{items.map((item) => <article className="mini-alert" key={item.id}>
      <span className={`alert-icon ${item.type === 'delay' ? 'orange' : 'purple'}`}>!</span>
      <div><small>{typeLabel[item.type] ?? item.type}{item.type === 'delay' && item.effect.delayMinutes ? ` · ${item.effect.delayMinutes} min` : ''} · {item.status === 'scheduled' ? 'Previsto' : 'Em curso'}</small>
        <h3>{item.description ?? typeLabel[item.type]}</h3>
        <p>Desde {new Date(item.startsAt).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon', dateStyle: 'short', timeStyle: 'short' })}{item.endsAt ? ` até ${new Date(item.endsAt).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon', dateStyle: 'short', timeStyle: 'short' })}` : ''}</p></div>
    </article>)}</>}</State>
  </section>;
}
