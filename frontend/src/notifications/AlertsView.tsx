import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider.tsx';
import { getJson } from '../tickets/ticketsApi.ts';
import {
  cancelSubscription, getPreferences, listNotifications, listSubscriptions, loadTargetNames, savePreferences, subscribe, targetLabel,
  type NotificationPage, type Preferences, type Subscription, type Target,
} from './notificationsApi.ts';

const dateTime = (iso: string) => new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Lisbon' }).format(new Date(iso));
const unavailable = 'Os alertas estão indisponíveis de momento. Tenta de novo dentro de momentos.';
const preferenceLabels: Record<keyof Preferences, string> = { delay: 'Atrasos', cancellation: 'Cancelamentos', diversion: 'Desvios', closure: 'Encerramentos' };

/** "Subscrever" for a line, stop or trip; errors stay inside the button's own message (AC-16). */
export function SubscribeButton({ target, label }: { target: Target; label: string }) {
  const { session, showScreen } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function onClick() {
    if (!session) { showScreen('login'); return; }
    setBusy(true);
    setMessage('');
    const outcome = await subscribe(target.targetType, target.targetId);
    setBusy(false);
    if (outcome.kind === 'subscribed') setMessage('Subscrito.');
    else if (outcome.kind === 'already') setMessage('Já subscrito.');
    else if (outcome.kind === 'unavailable') setMessage(unavailable);
    else if (outcome.status === 403) setMessage('Só as contas de passageiro podem subscrever alertas.');
    else if (outcome.status !== 401) setMessage('Não foi possível subscrever.');
  }

  return <span className="subscribe">
    <button className="text-link" disabled={busy} aria-label={`Subscrever alertas: ${label}`} onClick={() => void onClick()}>Subscrever ◉</button>
    {message && <small role="status">{message}</small>}
  </span>;
}

/** Lines from the Core network catalogue, each with "Subscrever" (the line pages use demo data with no ids). */
export function NetworkLineAlerts() {
  const [lines, setLines] = useState<Array<{ id: string; code: string; name: string }> | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => { getJson<Array<{ id: string; code: string; name: string }>>('/api/v1/lines').then(setLines, () => setError(true)); }, []);

  return <section className="panel" aria-labelledby="network-alerts-title">
    <div className="panel-header"><div><span className="eyebrow">ALERTAS</span><h2 id="network-alerts-title">Subscrever uma linha</h2></div></div>
    {error && <p className="empty-state">A lista de linhas da rede não está disponível.</p>}
    {lines?.length === 0 && <p className="empty-state">A rede ainda não tem linhas.</p>}
    {lines?.map((line) => <div className="subscription-row" key={line.id}><div><strong>Linha {line.code}</strong><span>{line.name}</span></div>
      <SubscribeButton target={{ targetType: 'line', targetId: line.id }} label={`linha ${line.code}`} /></div>)}
  </section>;
}

export function AlertsView() {
  const { session, showScreen } = useAuth();
  const [subscriptions, setSubscriptions] = useState<Subscription[] | null>(null);
  const [names, setNames] = useState(new Map<string, string>());
  const [subscriptionsError, setSubscriptionsError] = useState('');
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [preferencesError, setPreferencesError] = useState('');
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [inbox, setInbox] = useState<NotificationPage | null>(null);
  const [inboxError, setInboxError] = useState(false);

  const loadSubscriptions = useCallback(() => {
    setSubscriptionsError('');
    listSubscriptions().then((list) => setSubscriptions(list.items), () => setSubscriptionsError(unavailable));
  }, []);

  const loadInbox = useCallback(async (cursor?: string) => {
    setInboxError(false);
    try {
      const page = await listNotifications(cursor);
      setInbox((current) => cursor && current ? { items: [...current.items, ...page.items], nextCursor: page.nextCursor } : page);
    } catch {
      setInboxError(true);
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    loadSubscriptions();
    void loadInbox();
    getPreferences().then(setPreferences, () => setPreferencesError(unavailable));
    void loadTargetNames().then(setNames);
  }, [session, loadSubscriptions, loadInbox]);

  async function cancel(subscription: Subscription) {
    try {
      await cancelSubscription(subscription.id);
      setSubscriptions((current) => current?.filter((item) => item.id !== subscription.id) ?? null);
    } catch {
      setSubscriptionsError('Não foi possível cancelar a subscrição. Tenta de novo.');
    }
  }

  async function toggle(key: keyof Preferences) {
    if (!preferences || savingPreferences) return;
    setPreferencesError('');
    setSavingPreferences(true); // a second PUT from the same state would undo the first
    try {
      setPreferences(await savePreferences({ ...preferences, [key]: !preferences[key] }));
    } catch {
      setPreferencesError('Não foi possível guardar as preferências. Tenta de novo.');
    } finally {
      setSavingPreferences(false);
    }
  }

  if (!session) {
    return <section className="section-block"><p className="empty-state">Entra na tua conta para gerir os alertas. <button className="text-link" onClick={() => showScreen('login')}>Entrar</button></p></section>;
  }

  return <section className="section-block">
    <div className="section-header"><div><span className="eyebrow">MANTÉM-TE INFORMADO</span><h2>Alertas e subscrições</h2><p>Recebe na caixa os avisos de perturbações nas linhas, paragens e viagens que subscreves.</p></div></div>
    <div className="alerts-layout">
      <div className="panel" aria-labelledby="inbox-title">
        <div className="panel-header"><div><span className="eyebrow">CAIXA</span><h2 id="inbox-title">Notificações</h2></div><button className="text-link" onClick={() => void loadInbox()}>Atualizar ↻</button></div>
        {inboxError && <p className="form-error" role="alert">{unavailable}</p>}
        {inbox?.items.length === 0 && <p className="empty-state">Ainda não tens notificações.</p>}
        {inbox?.items.map((item) => <article className="detail-alert" key={item.id}><h3>{item.title}</h3><p>{item.body}</p><span>{dateTime(item.createdAt)}</span></article>)}
        {inbox?.nextCursor && <button className="text-link" onClick={() => void loadInbox(inbox.nextCursor ?? undefined)}>Mostrar mais ↓</button>}
      </div>
      <div>
        <div className="panel subscriptions" aria-labelledby="subscriptions-title">
          <div className="panel-header"><div><span className="eyebrow">SUBSCRIÇÕES</span><h2 id="subscriptions-title">O que segues</h2></div></div>
          {subscriptionsError && <p className="form-error" role="alert">{subscriptionsError} <button className="text-link" onClick={loadSubscriptions}>Tentar de novo</button></p>}
          {subscriptions?.length === 0 && <p>Ainda não subscreveste nada. Usa "Subscrever" nas linhas da rede.</p>}
          {subscriptions?.map((item) => <div className="subscription-row" key={item.id}><div><strong>{targetLabel(item, names)}</strong><span>Desde {dateTime(item.createdAt)}</span></div>
            <button className="text-link" onClick={() => void cancel(item)}>Cancelar</button></div>)}
        </div>
        <div className="panel subscriptions" aria-labelledby="preferences-title">
          <div className="panel-header"><div><span className="eyebrow">PREFERÊNCIAS</span><h2 id="preferences-title">Tipos de aviso</h2></div></div>
          {preferencesError && <p className="form-error" role="alert">{preferencesError}</p>}
          {preferences && (Object.keys(preferenceLabels) as Array<keyof Preferences>).map((key) => <div className="subscription-row" key={key}><div><strong>{preferenceLabels[key]}</strong></div>
            <button className={preferences[key] ? 'toggle on' : 'toggle'} role="switch" aria-checked={preferences[key]} disabled={savingPreferences} aria-label={`Avisos de ${preferenceLabels[key].toLocaleLowerCase('pt-PT')}`} onClick={() => void toggle(key)}><i /></button></div>)}
        </div>
      </div>
    </div>
  </section>;
}
