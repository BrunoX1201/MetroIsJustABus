import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider.tsx';
import { getJson, intentFor, purchase, type PurchaseIntent, type Ticket, type TicketPage, type TicketType, type Validity } from './ticketsApi.ts';

const money = (cents: number, currency: string) => new Intl.NumberFormat('pt-PT', { style: 'currency', currency }).format(cents / 100);
const dateTime = (iso: string) => new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
const statusLabel: Record<Ticket['status'], string> = { issued: 'Por usar', active: 'Ativo', exhausted: 'Usado', expired: 'Expirado' };

function validityLabel(validity: Validity): string {
  if (validity.kind === 'journeys') return validity.journeys === 1 ? '1 viagem' : `${validity.journeys} viagens`;
  const minutes = validity.durationMinutes;
  if (minutes % 1440 === 0) return minutes === 1440 ? '24 horas após a 1.ª validação' : `${minutes / 1440} dias após a 1.ª validação`;
  return minutes % 60 === 0 ? `${minutes / 60} horas após a 1.ª validação` : `${minutes} minutos após a 1.ª validação`;
}

const rejectedMessage: Record<number, string> = {
  403: 'Só as contas de passageiro podem comprar bilhetes.',
  422: 'Este bilhete já não está à venda. Atualiza a página.',
};

export function TicketsView() {
  const { me, session, showScreen } = useAuth();
  const [types, setTypes] = useState<TicketType[] | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [wallet, setWallet] = useState<TicketPage | null>(null);
  const [walletError, setWalletError] = useState(false);
  const [pending, setPending] = useState<PurchaseIntent | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    getJson<{ items: TicketType[] }>('/api/v1/ticket-types').then((page) => setTypes(page.items), () => setCatalogError(true));
  }, []);

  const loadWallet = useCallback(async (cursor?: string) => {
    setWalletError(false);
    try {
      const page = await getJson<TicketPage>(`/api/v1/me/tickets?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      setWallet((current) => cursor && current ? { items: [...current.items, ...page.items], nextCursor: page.nextCursor } : page);
    } catch {
      setWalletError(true);
    }
  }, []);

  useEffect(() => {
    if (session) void loadWallet();
    else { setWallet(null); setPending(null); }
  }, [session, loadWallet]);

  async function buy(type: TicketType) {
    if (!session) { showScreen('login'); return; }
    const intent = intentFor(pending, type.id);
    setPending(intent);
    setBusy(true);
    setMessage('');
    const outcome = await purchase(intent);
    setBusy(false);
    if (outcome.kind === 'retry') {
      setMessage('Não foi possível confirmar a compra. Tenta de novo: o pedido repetido não cria um segundo bilhete.');
      return;
    }
    setPending(null);
    if (outcome.kind === 'issued') {
      setMessage(outcome.replayed ? `A compra de "${outcome.purchase.ticket.name}" já estava registada. Não foi cobrada de novo.` : `Bilhete comprado: ${outcome.purchase.ticket.name}.`);
      void loadWallet();
    } else if (outcome.status !== 401) {
      setMessage(rejectedMessage[outcome.status] ?? 'Não foi possível comprar o bilhete.');
    }
  }

  return <section className="section-block">
    <div className="section-header"><div><span className="eyebrow">BILHÉTICA</span><h2>Os teus bilhetes</h2><p>Escolhe uma modalidade e compra-a com a tua conta. O pagamento é simulado.</p></div></div>
    {message && <p className="auth-notice" role="status">{message}</p>}

    <div className="section-header ticket-heading"><div><span className="eyebrow">ESCOLHE O TEU</span><h2>Modalidades disponíveis</h2></div></div>
    {catalogError && <p className="form-error" role="alert">Não foi possível carregar os bilhetes à venda. Tenta de novo dentro de momentos.</p>}
    {!types && !catalogError && <p className="empty-state">A carregar…</p>}
    {types && <div className="ticket-grid">{types.map((type) => {
      const retrying = pending?.ticketTypeId === type.id && !busy;
      return <article className="ticket-card" key={type.id}><span>{type.code.toUpperCase()}</span><h3>{type.name}</h3><p>{type.description}</p>
        <div className="ticket-footer"><div><strong>{money(type.priceCents, type.currency)}</strong><small>{validityLabel(type.validity)}</small></div>
          <button disabled={busy} onClick={() => void buy(type)}>{retrying ? 'Tentar de novo ↻' : session ? 'Comprar ↗' : 'Entrar para comprar ↗'}</button></div></article>;
    })}</div>}

    <div className="section-header ticket-heading"><div><span className="eyebrow">CARTEIRA</span><h2>Bilhetes comprados</h2>{me && <p>{me.email}</p>}</div></div>
    {!session && <p className="empty-state">Entra na tua conta para ver a carteira.</p>}
    {walletError && <p className="form-error" role="alert">Não foi possível carregar a carteira. <button className="text-link" onClick={() => void loadWallet()}>Tentar de novo</button></p>}
    {session && wallet && wallet.items.length === 0 && <p className="empty-state">Ainda não tens bilhetes.</p>}
    {session && wallet && wallet.items.length > 0 && <ul className="wallet-list">{wallet.items.map((ticket) => <li key={ticket.id}>
      <div><strong>{ticket.name}</strong><small>Comprado a {dateTime(ticket.purchasedAt)} · {money(ticket.pricePaidCents, ticket.currency)}</small></div>
      <div><span className={`ticket-status ${ticket.status}`}>{statusLabel[ticket.status]}</span>
        <small>{ticket.validity.kind === 'journeys' ? `${ticket.journeysUsed}/${ticket.validity.journeys} viagens` : ticket.expiresAt ? `Válido até ${dateTime(ticket.expiresAt)}` : validityLabel(ticket.validity)}</small></div>
    </li>)}</ul>}
    {session && wallet?.nextCursor && <button className="text-link" onClick={() => void loadWallet(wallet.nextCursor ?? undefined)}>Mostrar mais ↓</button>}
  </section>;
}
