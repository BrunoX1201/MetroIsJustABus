# Estado da implementação — 2026-12-05

Fonte de âmbito: enunciado v1.1 e `Requirements.md`. O PR #1 foi incorporado na branch de trabalho; FD-04 e FD-05 estão aceites. FD-01–03, FD-06–08, DD-01–07 e Q-02/03/05/06 continuam sujeitos a decisão da equipa. A migração no arranque é provisória para desenvolvimento; produção precisa de um job único de migração compatível com rollback.

| Requisitos | Estado | Falta | Código/configuração | Verificação |
|---|---|---|---|---|
| FR-1–3 | Parcial | Mais linhas, gestão operacional e testes de UI | `backend/core-api/src/network.ts`, `migrations/001_network.sql`, `frontend/src/App.tsx` | `network.integration.test.ts`; consultas HTTP de sábado e segunda |
| FR-4–8 | Por fazer | Perturbações, versões, operação autorizada | Core, contratos, web | Testar atraso, encerramento e histórico |
| FR-9–11 | Por fazer | Catálogo, compra atómica/idempotente, carteira | Core, web, PostgreSQL | AC-01–15 do PR #1 |
| FR-12–17 | Por fazer | Validação autoritativa, ocupação | Core, validation-service | Concorrência do último direito, retry e falha do Core |
| FR-18 | Por fazer | Contas e autenticação | Core, web | Acesso entre contas |
| FR-19–23 | Por fazer | Subscrições, outbox, consumidores, auditoria | Core, notification-service, RabbitMQ | Reentrega e falha do serviço |
| NFR-1–8 | Por comprovar | Resiliência, segurança, observabilidade, rastreabilidade | Serviços, infra, CI | Ensaios de falha e contratos |
| SYS-* | Por comprovar | Deployment, testes de sistema, artefactos e evidência | `.github/workflows/pipeline.yml`, Compose, docs | CI e ambientes reais |

O frontend usa agora a API para linhas e partidas de hoje. Os avisos, a carteira e as subscrições visíveis continuam explicitamente ilustrativos; não representam operações persistidas.

## Verificação desta sessão

- `npm run lint`, `npm run typecheck`, `npm run build`: passaram.
- `npm test`: passou fora do sandbox (6 testes HTTP existentes); no sandbox, `tsx` não conseguiu criar o socket IPC.
- PostgreSQL e RabbitMQ locais: saudáveis via Compose.
- Core local: migração executada; `GET /v1/bus-lines` devolveu duas linhas com paragens ordenadas; `GET /v1/trips?date=2026-12-05` devolveu partidas às 09:12/09:18 e `date=2026-12-07` às 08:12/08:18.
- `node --import tsx --test backend/core-api/src/network.integration.test.ts` com `DATABASE_URL` local: 2/2 passaram.
- `docker compose --profile container build core-api`: passou. O `npm ci` da fase de build reportou 10 vulnerabilidades em dependências de desenvolvimento; não foram triadas nesta sessão.
- Stack completa: build das quatro imagens e `up --wait` passaram. `node scripts/smoke.mjs` confirmou os quatro serviços, proxy, página e dados públicos. Teste PostgreSQL no contentor Core: 2/2.
- Sem evidência de CI, deployment, falhas distribuídas ou E2E nesta sessão.
