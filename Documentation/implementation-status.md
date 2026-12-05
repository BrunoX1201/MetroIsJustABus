# Estado da implementação — 2026-12-05

Fonte de âmbito: enunciado v1.1 e `Requirements.md`. O PR #1 foi incorporado na branch de trabalho; FD-04 e FD-05 estão aceites. FD-01–03, FD-06–08 e DD-01–07 continuam sujeitos a decisão da equipa. Q-02/03/06 foram respondidas em `Documentation/decisions/validation-2026-12-05.md`; Q-05 foi respondida em `Documentation/decisions/diversion-2026-12-05.md`. A validação, a janela de 90 minutos e a contagem por viagem estão na branch `feat-validation-occupancy`; o desvio está na branch `feat-diversions`. A migração no arranque é provisória para desenvolvimento; produção precisa de um job único de migração compatível com rollback.

| Requisitos | Estado | Falta | Código/configuração | Verificação |
|---|---|---|---|---|
| FR-1–3 | Parcial | E2E visual e consulta de viagem individual | `backend/core-api/src/network.ts`, migrações, web | PostgreSQL e HTTP para sábado/segunda |
| FR-4–8 | Parcial | Âmbito de perturbação além de viagem e testes UI | Core, contratos, web | Atraso, cancelamento, desvio, encerramento, histórico |
| FR-9–11 | Parcial | Rever nomes/preços finais e E2E visual | `ticketing.ts`, `catalog.ts`, `006_validation.sql`, web | 8 testes de compra e 1 de catálogo em PostgreSQL |
| FR-12–17 | Parcial | E2E visual, política de capacidade e saída, relógios/retensão em produção | `validation.ts`, `006_validation.sql`, validation-service, web | Concorrência do último direito, retry, falha do Core e E2E HTTP |
| FR-18 | Parcial | Refresh, política de sessão e gestão de conta | Core, web | Registo/login e acesso entre contas testados |
| FR-19–23 | Parcial | Validação de alvos, política de retenção e auditoria restante | Core, notification-service, RabbitMQ | Reentrega e falha do serviço testadas |
| NFR-1–8 | Por comprovar | Resiliência, segurança, observabilidade, rastreabilidade | Serviços, infra, CI | Ensaios de falha e contratos |
| SYS-* | Por comprovar | Runner/segredos e ensaio real de produção, restore, observabilidade | `.github/workflows/pipeline.yml`, Compose, docs | CI e ambientes reais |

O frontend usa agora a API para linhas, viagens, contas, catálogo, compra e carteira. A interface anterior com avisos e subscrições ilustrativos foi substituída; esses fluxos regressam quando os serviços correspondentes estiverem implementados.

## Matriz por identificador

Nesta matriz, **P** significa parcial e **A** por fazer. Para cada linha, a última coluna indica o teste necessário antes de a marcar como comprovada. Os caminhos no quadro anterior identificam o código já alterado.

| ID | Estado | Falta / código ou configuração a alterar | Verificação |
|---|---|---|---|
| FR-1 | P | Completar rede no Core e web | Ordem no PostgreSQL e UI |
| FR-2 | P | Variantes completas de horários no Core | Sábado/segunda na API e UI |
| FR-3 | P | Consultar viagem individual na web | Passagens ordenadas |
| FR-4 | P | E2E visual | Plano e efeito simultâneos |
| FR-5 | P | Edição avançada e E2E visual | Alterar e preservar versão |
| FR-6 | P | Outros tipos a definir; E2E visual | Criar atraso, cancelamento e desvio |
| FR-7 | P | Alvos linha/paragem/período | Atualizar e encerrar |
| FR-8 | P | E2E UI | Consulta antes/depois |
| FR-9 | P | Rever nomes e preços para produção; E2E visual | Criação/edição/retirada de venda e snapshot |
| FR-10 | P | Aceitação UI/E2E | Compra e consulta própria |
| FR-11 | P | Retenção e falha da BD | Resposta perdida e 409 |
| FR-12 | P | Rever política de cancelamento/desvio e catálogo histórico | Aceite/recusada em PostgreSQL e E2E |
| FR-13 | P | Ensaio de rollback sob falha de BD | Registo e direito atómicos, concorrência |
| FR-14 | P | Teste de resposta perdida no validador real | Retry devolve decisão original |
| FR-15 | P | Filtros e paginação operacionais | Utilização por bilhete e lista recente |
| FR-16 | P | Capacidade e saída física em Q-03 residual | Retry não incrementa contagem por viagem |
| FR-17 | P | E2E visual | Contagem exata pública e operacional |
| FR-18 | P | Refresh e gestão de conta | Acesso entre contas |
| FR-19 | P | E2E e concorrência entre atualização da rede e subscrição | Alvo confirmado pelo Core, 422/503 |
| FR-20 | P | Política detalhada de preferências | Alterar e cancelar |
| FR-21 | P | Retenção, reconciliação e observabilidade | Reentrega única |
| FR-22 | P | Papéis nos serviços restantes | 403 e autoria |
| FR-23 | P | Histórico bilhética/notificações | Reconstruir alteração |
| NFR-1 | P | Verificação em ambiente dev | Consulta com falha |
| NFR-2 | P | Ensaio de rede real com timeout e resposta perdida | Falha ≤3,5 s e recuperação unitária |
| NFR-3 | A | Chaves e deduplicação | Repetir compra/validação/evento |
| NFR-4 | P | Falhas de BD/eventos e outros direitos | Concorrência do último direito |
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
| SYS-CI-02 | P | Proteção do ambiente, runner e produção real | Mesmo SHA promovido e versão instalada |
| SYS-DEP-01 | P | Dev/prod separados | Validar ambos |
| SYS-DEP-02 | P | Infra completa versionada | Recriar ambiente |
| SYS-DEP-03 | P | Configuração real de segredos e ensaio de restore | Backup, rollback de imagem e recuperação |
| SYS-OPS-01 | A | Observabilidade | Diagnóstico de falha |
| SYS-AI-01 | P | Análise final | Registos e relatório |
| SYS-AI-02 | P | Revisão independente | Evidência de revisão |
| SYS-MEAS-01 | P | Esforço humano e métricas | CSV e análise |
| SYS-TRACE-01 | P | Evidência do ambiente real | Manifesto, tag e `/api/version` |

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
- Fluxo de validação: `npm run lint`, `npm run typecheck`, `npm run build` e `npm test` passaram, incluindo prazo e recuperação do proxy de validação. `node --import tsx --test backend/core-api/src/validation.integration.test.ts` passou 2/2 contra PostgreSQL local (concorrência no último direito, replay, `409`, recusa fora da tolerância). `SYSTEM_TEST=true node scripts/system-validation.mjs` passou pelos proxies do frontend, incluindo resposta de compra ignorada após commit, carteira, autorização, validação, retry, direito esgotado e ocupação. A primeira execução da integração revelou uma migração 006 não repetível; foi corrigida. Um acesso a JSON tipado como `unknown` foi corrigido e a verificação de tipos passou. A revisão visual no browser permanece indisponível neste ambiente.
- O CI inicial do PR #8 falhou porque o teste de compra exigia três modalidades à venda, enquanto a modalidade histórica saiu de venda por Q-02. O teste passou a verificar as duas modalidades ativas sem depender da contagem anterior. `source-checks` tinha passado; `container-smoke` aguarda nova execução. A stack local reconstruída passou `scripts/smoke.mjs`, incluindo `/validate/health`.
- Fluxo de catálogo nesta branch: criação/edição/retirada de venda pelo pessoal com versão otimista e auditoria. A janela de 90 minutos é fixa no contrato. Teste PostgreSQL 1/1 confirma snapshot de compra, conflito de versão, retirada de venda e preservação do direito emitido. Lint, tipos, build e `npm test` passaram localmente.
- Fluxo de promoção nesta branch: `docker compose -f compose.production.yaml config --quiet` com valores fictícios e `bash -n scripts/deploy-production.sh` passaram; lint, tipos, build e `npm test` passaram. `/version` tem teste HTTP. Não houve instalação nem restore real em produção; runner, segredos, proteção `production` e ensaio de recuperação dependem da equipa. O PR #8 passou `source-checks` e `container-smoke` após a correção do catálogo; o PR #9 tinha `source-checks` verde e `container-smoke` pendente na última consulta.
- Os PRs #9 e #10 passaram `source-checks` e `container-smoke` no GitHub Actions; publicação/deployment ficaram corretamente ignorados em PRs. O seed local foi repetido com asserções de unicidade e confirmou bilhete utilizável, recusa, subscrição, atraso e aviso fictícios.
- Verificação de alvos nesta branch: o Core confirma linhas, paragens e viagens ativas em contrato HTTP; notificações só grava a subscrição depois de resposta positiva, com prazo de 3 s. Teste PostgreSQL da rede passou 3/3, a suite HTTP local passou, a stack local reiniciou saudável e `SYSTEM_TEST=true node scripts/system-notifications.mjs` passou, incluindo `422` para alvo inexistente, falha/recuperação do consumidor e reentrega sem duplicado.
- Desvios nesta branch: OpenAPI e evento `disruption.v2` incluem `diversion`, mantendo `disruption.v1` para eventos antigos; a migração amplia a restrição SQL. A projeção pública mantém as paragens e o plano com diferença estimada; operação e notificações mostram o desvio. Teste PostgreSQL de validação passou 3/3, incluindo título ilimitado já ativado que voltou a ser aceite após desvio. A stack local, `scripts/smoke.mjs`, lint, tipos, build e `npm test` passaram; `SYSTEM_TEST=true node scripts/system-notifications.mjs` confirmou `schemaVersion: 2` no outbox, aviso de desvio, recuperação e reentrega sem duplicado após a separação v1/v2. PRs #11 e #12 passaram `source-checks` e `container-smoke` no GitHub Actions.
- PRs #3, #4 e #5: `source-checks` e `container-smoke` passaram no GitHub Actions. Publicação e deployment são ignorados em branches de PR por desenho do workflow; não há evidência de deployment de desenvolvimento ou produção para estas alterações.
