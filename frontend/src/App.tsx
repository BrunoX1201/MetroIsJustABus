import { useEffect, useState } from 'react';
import { useAuth } from './auth/AuthProvider.tsx';
import { LoginPage } from './auth/LoginPage.tsx';
import { RegisterPage } from './auth/RegisterPage.tsx';
import { TicketsView } from './tickets/TicketsView.tsx';
import { DisruptionsView } from './disruptions/DisruptionsView.tsx';
import { ValidatorPage } from './validator/ValidatorPage.tsx';
import { AlertsView, NetworkLineAlerts } from './notifications/AlertsView.tsx';
import { NetworkView, ServiceNotices, useLoad } from './network/NetworkView.tsx';
import type { Line, Stop } from './network/networkApi.ts';
import type { Disruption } from './disruptions/disruptionsApi.ts';

type View = 'inicio' | 'linhas' | 'bilhetes' | 'alertas' | 'perturbacoes' | 'validador';
type ConnectionState = 'a verificar' | 'ligado' | 'indisponível';
const buildSha = import.meta.env.VITE_COMMIT_SHA || 'dev';

const menu: { id: View; title: string; icon: string }[] = [
  { id: 'inicio', title: 'Visão geral', icon: '◫' },
  { id: 'linhas', title: 'Linhas e horários', icon: '≋' },
  { id: 'bilhetes', title: 'Bilhetes', icon: '▤' },
  { id: 'alertas', title: 'Alertas', icon: '◉' },
];
const staffMenu: { id: View; title: string; icon: string }[] = [
  { id: 'perturbacoes', title: 'Perturbações', icon: '⚠' },
  { id: 'validador', title: 'Validador', icon: '✓' },
];

export default function App() {
  const [view, setView] = useState<View>('inicio');
  const [coreState, setCoreState] = useState<ConnectionState>('a verificar');
  const auth = useAuth();

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/health', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Core indisponível');
        setCoreState('ligado');
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name !== 'AbortError') setCoreState('indisponível');
      });
    return () => controller.abort();
  }, []);

  const lines = useLoad<Line[]>('/api/v1/lines');
  const stops = useLoad<Stop[]>('/api/v1/stops');
  const notices = useLoad<{ items: Disruption[] }>('/api/v1/disruptions?limit=100');
  const count = (state: { kind: string; data?: unknown }) => state.kind === 'empty' ? 0 : Array.isArray(state.data) ? state.data.length : (state.data as { items?: unknown[] } | undefined)?.items?.length ?? '—';

  // Network pages live in the URL hash (#/linhas/...), so a reload or a shared link opens them (DD-05).
  useEffect(() => {
    const follow = () => { if (location.hash.startsWith('#/')) setView('linhas'); };
    follow();
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, []);
  const today = new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  // Navigating away closes the Entrar/Registar pages.
  function go(next: View) {
    auth.showScreen(null);
    if (next === 'linhas') location.hash = '#/linhas';
    else if (location.hash) history.pushState(null, '', location.pathname + location.search);
    setView(next);
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <button className="brand" onClick={() => go('inicio')} aria-label="Ir para a visão geral">
        <span className="brand-mark" aria-hidden="true"><i /><i /></span>
        <span><strong>metro<span>bus</span></strong><small>Coimbra em movimento</small></span>
      </button>
      <span className="sidebar-label">EXPLORAR</span>
      <nav className="main-nav" aria-label="Navegação principal">
        {[...menu, ...(auth.me?.role === 'staff' ? staffMenu : [])].map((item) => <button key={item.id} className={view === item.id ? 'nav-item active' : 'nav-item'} aria-current={view === item.id ? 'page' : undefined} onClick={() => go(item.id)}>
          <span className="nav-icon" aria-hidden="true">{item.icon}</span>{item.title}
        </button>)}
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-promo"><span className="promo-icon">✦</span><strong>Viaja com informação.</strong><p>Consulta linhas, acompanha alterações e prepara a próxima viagem.</p><button onClick={() => go('linhas')}>Explorar rede ↗</button></div>
        <div className="connection"><i className={`connection-dot ${coreState.replace(' ', '-')}`} />Core API: {coreState}</div>
      </div>
    </aside>

    <div className="main-column">
      <header className="topbar"><span className="mobile-brand">metro<span>bus</span></span><span className="location">⌖ &nbsp;Coimbra, Portugal</span><div className="topbar-right"><span className="demo-tag">AMBIENTE DE DEMONSTRAÇÃO</span>{auth.me ? <span className="account-box"><span className="account-email">{auth.me.email}<small>Sessão até {auth.session ? new Date(auth.session.expiresAt).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }) : ''} (15 minutos)</small></span><button className="text-link" onClick={auth.logout}>Sair</button></span> : <span className="account-box"><button className="text-link" onClick={() => auth.showScreen('login')}>Entrar</button><button className="text-link" onClick={() => auth.showScreen('register')}>Registar</button></span>}</div></header>
      <main className="content">
        <div className="page-heading"><div><p className="date-label">{today}</p><h1>{view === 'inicio' ? 'Bom dia.' : [...menu, ...staffMenu].find((item) => item.id === view)?.title}</h1><p>{view === 'inicio' ? 'Tudo o que precisas para te mover pela cidade.' : 'Consulta a rede, os bilhetes e os alertas.'}</p></div><span className="live-pill"><i /> Dados da rede</span></div>

        {auth.screen === 'login' && <LoginPage />}
        {auth.screen === 'register' && <RegisterPage />}

        {!auth.screen && view === 'inicio' && <>
          <section className="hero" aria-labelledby="hero-title"><div className="hero-copy"><span>A TUA CIDADE, À TUA MANEIRA</span><h2 id="hero-title">A próxima viagem<br />começa aqui<b>.</b></h2><p>Encontra a tua linha, consulta as próximas partidas e segue viagem com tranquilidade.</p><button onClick={() => go('linhas')}>Ver linhas e horários ↗</button></div><div className="hero-art" aria-hidden="true"><div className="orbit one" /><div className="orbit two" /><div className="art-route" /><i className="art-stop first" /><i className="art-stop second" /><i className="art-stop third" /><span className="art-bus">M</span><span className="art-label">EM MOVIMENTO</span></div></section>
          <div className="stats-grid"><div className="stat-card"><span className="stat-icon peach">≋</span><div><strong>{count(lines)}</strong><span>Linhas na rede</span></div></div><div className="stat-card"><span className="stat-icon lavender">◷</span><div><strong>{count(stops)}</strong><span>Paragens</span></div></div><div className="stat-card"><span className="stat-icon mint">◉</span><div><strong>{count(notices)}</strong><span>Avisos de serviço</span></div></div></div>
        </>}

        {!auth.screen && (view === 'inicio' || view === 'linhas') && <>
          <NetworkView compact={view === 'inicio'} />
          <div className="lower-grid single"><ServiceNotices notices={notices} /></div>
        </>}

        {!auth.screen && view === 'linhas' && <NetworkLineAlerts />}

        {!auth.screen && view === 'bilhetes' && <TicketsView />}

        {!auth.screen && view === 'perturbacoes' && <DisruptionsView />}

        {!auth.screen && view === 'validador' && <ValidatorPage />}

        {!auth.screen && view === 'alertas' && <AlertsView />}

        <footer className="page-footer"><span>MetroIsJustABus · Protótipo de demonstração</span><span>Linhas, horários, avisos, bilhetes e alertas ligados às APIs.</span><span title={buildSha}>Versão: {buildSha.slice(0, 12)}</span></footer>
      </main>
    </div>
  </div>;
}
