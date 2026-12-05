# Estado da implementação — 2026-12-05

Fonte de âmbito: enunciado v1.1 e `Requirements.md`. O PR #1 foi incorporado na branch de trabalho; FD-04 e FD-05 estão aceites. FD-01–03, FD-06–08, DD-01–07 e Q-05 continuam sujeitos a decisão da equipa. Q-02/03/06 foram respondidas nesta conversa e estão em `Documentation/decisions/validation-2026-12-05.md`; ainda não estão implementadas. A migração no arranque é provisória para desenvolvimento; produção precisa de um job único de migração compatível com rollback.

| Requisitos | Estado | Falta | Código/configuração | Verificação |
|---|---|---|---|---|
| FR-1–3 | Parcial | E2E visual e consulta de viagem individual | `backend/core-api/src/network.ts`, migrações, web | PostgreSQL e HTTP para sábado/segunda |
| FR-4–8 | Parcial | Desvios (Q-05) e testes UI | Core, contratos, web | Atraso, encerramento, histórico, versões de horário |
| FR-9–11 | Parcial | Alinhar catálogo com Q-02; gestão operacional e AC restantes | `ticketing.ts`, `002_ticketing.sql`, web | 8 testes PostgreSQL; AC restantes pendentes |
| FR-12–17 | Por fazer | Validação autoritativa, ocupação | Core, validation-service | Concorrência do último direito, retry e falha do Core |
| FR-18 | Parcial | Refresh, política de sessão e gestão de conta | Core, web | Registo/login e acesso entre contas testados |
| FR-19–23 | Parcial | Validação de alvos, política de retenção e auditoria restante | Core, notification-service, RabbitMQ | Reentrega e falha do serviço testadas |
| NFR-1–8 | Por comprovar | Resiliência, segurança, observabilidade, rastreabilidade | Serviços, infra, CI | Ensaios de falha e contratos |
| SYS-* | Por comprovar | Deployment, testes de sistema, artefactos e evidência | `.github/workflows/pipeline.yml`, Compose, docs | CI e ambientes reais |

O frontend usa agora a API para linhas, viagens, contas, catálogo, compra e carteira. A interface anterior com avisos e subscrições ilustrativos foi substituída; esses fluxos regressam quando os serviços correspondentes estiverem implementados.

## Matriz por identificador

Nesta matriz, **P** significa parcial e **A** por fazer. Para cada linha, a última coluna indica o teste necessário antes de a marcar como comprovada. Os caminhos no quadro anterior identificam o código já alterado.

| ID | Estado | Falta / código ou configuração a alterar | Verificação |
|---|---|---|---|
| FR-1 | P | Completar rede no Core e web | Ordem no PostgreSQL e UI |
| FR-2 | P | Variantes completas de horários no Core | Sábado/segunda na API e UI |
| FR-3 | P | Consultar viagem individual na web | Passagens ordenadas |
| FR-4 | P | Desvios | Plano e efeito simultâneos |
| FR-5 | P | Edição avançada e E2E visual | Alterar e preservar versão |
| FR-6 | P | Desvios, Q-05 | Criar cada tipo |
| FR-7 | P | Alvos linha/paragem/período | Atualizar e encerrar |
| FR-8 | P | E2E UI | Consulta antes/depois |
| FR-9 | P | Gestão operacional do catálogo | Tipos e versões |
| FR-10 | P | Aceitação UI/E2E | Compra e consulta própria |
| FR-11 | P | Retenção e falha da BD | Resposta perdida e 409 |
| FR-12 | A | Regras no Core/validador | Aceite/recusada |
| FR-13 | A | Transação de consumo no Core | Registo e direito atómicos |
| FR-14 | A | Retry no Core/validador | Decisão original |
| FR-15 | A | Consulta operacional no Core/web | Utilização por bilhete |
| FR-16 | A | Ocupação no Core | Retry não incrementa |
| FR-17 | A | Ocupação por perfil na web | Visibilidade aprovada |
| FR-18 | P | Refresh e gestão de conta | Acesso entre contas |
| FR-19 | P | Verificar existência dos alvos | Linha/paragem/viagem |
| FR-20 | P | Política detalhada de preferências | Alterar e cancelar |
| FR-21 | P | Retenção, reconciliação e observabilidade | Reentrega única |
| FR-22 | P | Papéis nos serviços restantes | 403 e autoria |
| FR-23 | P | Histórico bilhética/notificações | Reconstruir alteração |
| NFR-1 | P | Verificação em ambiente dev | Consulta com falha |
| NFR-2 | A | Timeout na validação | Falha ≤3,5 s e recuperação |
| NFR-3 | A | Chaves e deduplicação | Repetir compra/validação/evento |
| NFR-4 | A | Transações e convergência | Concorrência do último direito |
| NFR-5 | A | Autorização e segredos | Acessos cruzados e inspeção |
| NFR-6 | A | Correlação e auditoria | Reconstruir operação |
| NFR-7 | A | Snapshot de bilhete | Alterar catálogo, validar compra |
| NFR-8 | A | Métricas/traces/health | Falha identificável |
| SYS-ARCH-01 | P | Fluxos entre três serviços | E2E entre processos |
| SYS-COMM-01 | P | Outros eventos de domínio | Publicação e consumo |
| SYS-COMM-02 | P | Contratos dos restantes fluxos | Testes de contrato |
| SYS-COMM-03 | A | Falhas, retry e consistência | Ensaios de recuperação |
| SYS-TEST-01 | P | E2E e aceitação | Suite de sistema |
| SYS-TEST-02 | P | Contratos e análise estática | Gates CI |
| SYS-CI-01 | P | Fluxos reais no pipeline | CI e dev implantado |
| SYS-CI-02 | A | Gate e produção | SHA promovido |
| SYS-DEP-01 | P | Dev/prod separados | Validar ambos |
| SYS-DEP-02 | P | Infra completa versionada | Recriar ambiente |
| SYS-DEP-03 | A | Segredos e rollback produção | Ensaio de rollback |
| SYS-OPS-01 | A | Observabilidade | Diagnóstico de falha |
| SYS-AI-01 | P | Análise final | Registos e relatório |
| SYS-AI-02 | P | Revisão independente | Evidência de revisão |
| SYS-MEAS-01 | P | Esforço humano e métricas | CSV e análise |
| SYS-TRACE-01 | P | Artefacto e deployment | Commit→imagem→versão |

## Verificação desta sessão

- `npm run lint`, `npm run typecheck`, `npm run build`: passaram.
- `npm test`: passou fora do sandbox (6 testes HTTP existentes); no sandbox, `tsx` não conseguiu criar o socket IPC.
- PostgreSQL e RabbitMQ locais: saudáveis via Compose.
- Core local: migração executada; `GET /v1/bus-lines` devolveu duas linhas com paragens ordenadas; `GET /v1/trips?date=2026-12-05` devolveu partidas às 09:12/09:18 e `date=2026-12-07` às 08:12/08:18.
- `node --import tsx --test backend/core-api/src/network.integration.test.ts` com `DATABASE_URL` local: 2/2 passaram.
- `docker compose --profile container build core-api`: passou. O `npm ci` da fase de build reportou 10 vulnerabilidades em dependências de desenvolvimento; não foram triadas nesta sessão.
- Stack completa: build das quatro imagens e `up --wait` passaram. `node scripts/smoke.mjs` confirmou os quatro serviços, proxy, página e dados públicos. Teste PostgreSQL no contentor Core: 2/2.
- Sem evidência de CI, deployment, falhas distribuídas ou E2E nesta sessão.
- Fluxo operacional empilhado: `npm run lint`, `npm run typecheck`, `npm run build`, `npm test` e smoke da stack passaram; teste PostgreSQL de atraso, atualização, encerramento, histórico e outbox 2/2 passou. Um erro de tipos no frontend apareceu no primeiro build Docker e foi corrigido antes da repetição bem-sucedida.
- Fluxo de notificações empilhado: lint, tipos, build, testes HTTP e smoke passaram. `SYSTEM_TEST=true node scripts/system-notifications.mjs` confirmou leitura pública com consumidor parado, entrega após reinício, preferência desativada e reentrega sem duplicado.
- Fluxo de manutenção da rede empilhado: teste PostgreSQL 3/3 comprovou criação de linha, paragens ordenadas, substituição de horário com versão anterior preservada e auditoria. O teste de sistema confirmou aviso após nova versão do horário. Lint, tipos, build, smoke e testes HTTP passaram localmente.
- PRs #3, #4 e #5: `source-checks` e `container-smoke` passaram no GitHub Actions. Publicação e deployment são ignorados em branches de PR por desenho do workflow; não há evidência de deployment de desenvolvimento ou produção para estas alterações.
