# Plano da equipa até à entrega final (11/12/2026)

> **Para agentes:** o trabalho está organizado por **funcionalidade** (`.ai/sdd/INDEX.md`). Cada funcionalidade tem uma pasta `.ai/sdd/specs/{FUNCIONALIDADE}/` com `requirements.md`, `design.md`, `tasks.md`, `review.md` e `validation.md`, e só se implementa depois de `tasks.md` revisto. Ver `2026-12-05-fluxo-spec-agente.md`. Para executar as tarefas de uma spec, use superpowers:executing-plans ou superpowers:subagent-driven-development.

**Revisto a 2026-12-06:** passou de "uma spec curta por tarefa" para "uma pasta SDD completa por funcionalidade", como exigem o PL6 e o PL7. As tarefas que estavam aqui são agora o ponto de partida do `tasks.md` de cada funcionalidade.

**Objetivo:** ter o MetroIsJustABus a funcionar em produção a 11/12, com os 5 fluxos da secção 9.1 de `Documentation/Requirements.md`, uma interação síncrona e uma assíncrona entre serviços, cenários de falha demonstráveis e evidência de IA e de SDD para o relatório.

**Arquitetura:** a da M1 (secção 8): web + `core-api` (domínio, uma base) + `validation-service` + `notification-service` + RabbitMQ. Interação síncrona: validador → validation-service → Core (HTTP com prazo de 3 s, NFR-2). Interação assíncrona: Core → outbox → RabbitMQ → notification-service.

**Stack:** a que existe no repositório (Express 5, `node:test`, PostgreSQL 17, RabbitMQ 4, React 19, Docker Compose, GitHub Actions). Novas dependências permitidas: `pg`, `node-pg-migrate`, `zod`, `jose`, `uuid`, `amqplib`, `prom-client`, e `ajv` só como *devDependency* (testes de contrato dos eventos). Mais nenhuma sem acordo da equipa.

**Fontes:** `Documentation/Requirements.md` (IDs FR/NFR; a secção 9 tem os fluxos, contratos mínimos e testes de aceitação previstos), `2026-12-05-analise-requisitos.md` (correções, decisões D-Qxx, prioridades), `.ai/steering/` (regras), `.ai/sdd/INDEX.md` (funcionalidades), `2026-12-05-plano-deployment.md` (VMs).

**Tempo disponível:** dom 6/12 a sex 11/12 — 6 dias, com 9 funcionalidades. Cada pessoa tem duas (o Gonçalo tem uma mais a plataforma). Trabalha-se por prioridade (Must → Should → Could) e cada funcionalidade entrega primeiro o seu alvo mínimo.

## Trabalho anterior nas branches `feat-*`

A 05/12, o Gonçalo tentou implementar o sistema sozinho com Codex, sem planeamento, numa pilha de branches `feat-*` (PRs #3–#13). A equipa não ficou satisfeita com o resultado e fechou os PRs sem merge a 06/12. **Este plano não parte desse código:** cada funcionalidade começa pela sua spec.

Desse trabalho aproveita-se apenas:

- as respostas a algumas questões em aberto, guardadas como **sugestões** na secção 4.1 da análise, para a equipa comparar com as D-Qxx;
- a experiência, para o relatório: a tentativa "tudo de uma vez, sem spec" é um caso real para a análise crítica do uso de IA (o que correu mal e porque se passou a SDD).

## Restrições globais

- IDs de requisitos: **só os do documento entregue** (`Documentation/Requirements.md`). Não usar `deprecated/`.
- **Uma pasta SDD por funcionalidade**, com os 5 ficheiros. O cabeçalho de cada ficheiro diz que FR/NFR cobre.
- **Sem código antes de `tasks.md` revisto.** A spec entra por PR próprio (`docs(spec): …`); a implementação vem em PRs pequenos (`feat(<serviço>): …`).
- Rotas: o browser usa `/api/v1/...`; o backend monta `/v1/...` (o proxy retira `/api`). `/health` não é versionado.
- Erros em Problem Details (RFC 9457); dinheiro em cêntimos inteiros + `currency`; datas ISO 8601 UTC com `Z`; IDs UUID v7.
- Operações repetíveis (compra, validação, registo de perturbação, entrega de notificação) exigem chave de idempotência (secção 9.1 e D-08).
- Chamadas síncronas entre backends: prazo configurado, valor inicial **3 s** (NFR-2). Na validação, sem repetição automática com outra chave e sem *circuit breaker* (ver análise, E-3).
- Cada serviço só acede à sua base (`metro_core`, `metro_validation`, `metro_notifications`).
- Migrações com `node-pg-migrate` e nome com *timestamp*, para evitar colisões entre branches paralelos. Nunca editar uma migração já integrada em `main`.
- Interface em português europeu; código, commits e nomes em inglês.
- Integração só por PR com pipeline verde e 1 aprovação de outro membro (ruleset do PR #2).
- Cada sessão de IA: linha em `Documentation/evidence/ai-sessions.csv` no mesmo PR.
- Decisões de arquitetura (várias funcionalidades, contratos, infraestrutura ou exceções ao *steering*) registam-se como ADR em `Documentation/adr/` antes da primeira tarefa de código que dependa delas (princípio 21). Lista e donos em `Documentation/adr/README.md`.

## Funcionalidades e donos

A divisão é **vertical**: cada pessoa é dona de funcionalidades completas (spec + backend + página web + testes + secção do relatório). Assim ninguém fica à espera de uma pessoa "do frontend". As sugestões de nomes vêm do histórico do Git e do CODEOWNERS do PR #2; **a equipa confirma ou troca**.

| Pessoa | 1.ª funcionalidade (fundação ou Must) | 2.ª funcionalidade | Fora do SDD |
|---|---|---|---|
| **Gonçalo** | — | `observability` (NFR-6, NFR-8) | **Plataforma:** CI com BD, VM de produção, blue-green, segredos, testes de sistema em dev (plano de deployment) |
| **David** | `network-consultation` (FR-1, FR-2, FR-3) — fundação: plataforma do Core, modelo de rede e *seed* | `staff-management` (FR-5, FR-9 gestão, FR-22 consulta, FR-23) | — |
| **Bruno** | `accounts-access` (FR-18, NFR-5, base de FR-22) — fundação: autenticação partilhada | `ticket-purchase` (FR-9, FR-10, FR-11, NFR-7): spec já revista no PR #1 | — |
| **João** | `ticket-validation` (FR-12, FR-13, FR-14, NFR-2, NFR-4) | `occupancy-usage` (FR-15, FR-16, FR-17) | — |
| **Miguel** | `disruptions` (FR-4, FR-6, FR-7, FR-8) | `notifications` (FR-19, FR-20, FR-21, NFR-1) | — |

**Transversal a todos:**

- NFR-3: idempotência na sua funcionalidade.
- NFR-6: `traceId` nos logs.
- FR-23, histórico do seu domínio: aquisições, validações e perturbações nunca são apagadas.
- A sua secção do relatório.
- A evidência das suas sessões de IA.

**Pares de revisão** (o ruleset exige aprovação de outra pessoa): Gonçalo↔David, Bruno↔João, Miguel↔Gonçalo, David↔Miguel, João↔Bruno. O revisor de uma spec confirma as decisões FD/DD em `review.md`.

## Dependências entre funcionalidades e como são evitadas

Só há dependências reais em **4 interfaces**. Todas são fixadas no Dia 0 como contrato (ficheiro em `backend/contracts/`; formato, conteúdo mínimo, pontos por resolver e revisores em `backend/contracts/README.md`). A partir daí, cada funcionalidade trabalha contra o contrato e não contra o código da outra. Cada `design.md` cita o contrato que usa.

| Interface | Produz (pasta) | Consome | Contrato (Dia 0) |
|---|---|---|---|
| **Token de autenticação** | `accounts-access` | todas | JWT HS256, segredo `AUTH_JWT_SECRET`; claims `sub` (UUID), `role` (`passenger`/`staff`), `exp` (15 min). Middleware `requireRole(role)` e `optionalAuth()` em `backend/shared/src/auth.ts`. Para testes: `signTestToken({ sub, role })` no mesmo ficheiro. Compatível com FD-04 de `ticket-purchase`. |
| **Modelo de rede** (linhas, paragens, viagens) | `network-consultation` | `ticket-validation`, `disruptions`, `staff-management` | Oito tabelas: `lines`, `stops`, `line_stops`, `trips`, `trip_stop_times`, `schedule_versions`, `schedule_stop_times` e `trip_versions`. Decisão técnica registada no [ADR-0006](../adr/0006-versioned-schedules-and-operational-overlays.md), com aprovação formal da equipa pendente no [PR #20](https://github.com/BrunoX1201/MetroIsJustABus/pull/20). **Seed operacional com dados reais do Metrobus fornecidos por Gonçalo** (DV-11): 5 linhas (U1, U2, U3, S1 e S2), 39 paragens, 1 025 horários recorrentes e 16 162 passagens. Os UUIDs de referência são preservados e os conjuntos reduzidos de testes são isolados. |
| **Bilhete** | `ticket-purchase` | `ticket-validation` | Tabela `tickets` (`ticket-purchase/design.md` §2) com `status` (`issued`/`active`/`exhausted`), `journeys_used`, `activated_at` e `expires_at` (DV-01; `expires_at` só nos passes com duração). `expired` é calculado e não gravado: a API devolve-o quando `expires_at` ≤ hora do Core (DV-02). `ticket-validation` altera os campos de estado só através de `ticketsService.consumeForValidation(tx, ticketId, at)`. |
| **Evento de perturbação** | `disruptions` | `notifications` | Envelope `{eventId, eventType, schemaVersion, occurredAt, producer, correlationId, payload}`; exchange `metro.events` (topic); routing key = `eventType`; payload já com `lineIds`, `stopIds`, `tripIds` afetados (o notification-service não chama o Core). JSON Schema em `backend/contracts/events/`. |

O Core deriva o calendário da variante semanal e da versão publicada aplicável à data de serviço. A proposta NET limita a criação a pedido à janela inclusiva `[hoje − 1 dia, hoje + 30 dias]`, usando a data civil de Lisboa para hoje e a data de serviço original para a ocorrência. O histórico permanece consultável. As consultas por linha e paragem devolvem o plano completo com `200`, incluindo previsões sem persistência para as ocorrências em falta fora da janela. O detalhe de uma previsão usa o horário lógico e a data de serviço. Sem serviço aplicável, a lista é vazia. O erro de janela aplica-se às operações que exigem criar uma ocorrência concreta. O seed operacional começa na data da primeira instalação menos um dia e preserva essa vigência. Uma publicação revê planos concretos elegíveis com o mesmo UUID e mantém o histórico. Se a partida vigente já ocorreu ou a nova partida ficaria no passado ou no instante da publicação, conserva-se o plano concreto vigente. As perturbações apontam para horários recorrentes e aplicam-se pela partida prevista, também às previsões e sem materialização para avaliar efeitos.

João confirmou que a página do validador obtém `tripId` por linha e data, os testes usam UUIDs fixos e o fluxo interno pode resolver ou materializar a ocorrência. A validação exige `trips.id` existente e dispensa guardar ou expor `trip_version_id`. `occupancy-usage` aplica uma capacidade standard única por omissão associada à viagem concreta, fora do esquema de rede.

A janela, as respostas HTTP, a vigência inicial e a revisão de ocorrências são propostas do responsável NET submetidas à revisão dos consumidores. O plano completo pode ser consultado em qualquer data com plano aplicável. Falta a revisão pelos consumidores da representação, do detalhe por horário/data e da integração da vista efetiva (FR-2/FR-3, D-05 e §9.1). A implementação da revisão e o eventual histórico próprio da topologia são assuntos de `staff-management`. O alinhamento de eventos depende do PR de atualização do Miguel. Ver [contrato do modelo de rede](../../backend/contracts/network-model.md#garantias-e-questões-pendentes).

**Ordem das fundações:**

1. A plataforma do Gonçalo (`@metro/shared` vazio + CI com PostgreSQL) entra primeiro, porque `accounts-access` e `disruptions` escrevem nesse workspace.
2. A seguir, a plataforma do Core, que é a primeira tarefa de `network-consultation`, porque todas as tabelas do Core usam as suas migrações.

Fluxo de validação (`ticket-validation`), fixado no Dia 0:

1. O validador faz `POST /api/v1/validations` ao validation-service, com cabeçalho `Idempotency-Key` e corpo `{ticketId, tripId, validatorId, clientTime}`.
2. O validation-service chama `POST /v1/internal/validations` no Core, com token de serviço e a **mesma** chave. Faz **uma tentativa, com prazo de 3 s**.
3. O Core decide e regista numa só transação: validação, consumo do bilhete e ocupação.
4. Sem resposta do Core em 3 s, o validation-service devolve `503` com `Retry-After`. Não aceita localmente nem tenta de novo automaticamente (NFR-2).
5. O cliente de validação repete com a mesma chave e recebe a decisão original, se o Core já a tinha processado.

Não há *circuit breaker*: o primeiro pedido depois de o Core recuperar tem de ser processado.

## Calendário

| Dia | Specs (PL6) | Implementação (PL7) | Plataforma (Gonçalo) | Marco no fim do dia |
|---|---|---|---|---|
| **Dom 6/12** | Sem reunião: cada um comenta no GitHub as dúvidas de `duvidas.md` (PR "Decisões das dúvidas") até às 23h, incluindo os donos (DV-06); decisões em `main` seg às 10h. Contratos do Dia 0 assim que a parte A estiver decidida (`proximos-passos.md`). Depois, cada um faz a Parte 1 e o `requirements.md` da 1.ª funcionalidade. | Bruno: decide as FD/DD pendentes de `ticket-purchase` com o seu revisor. | `@metro/shared` + CI com PostgreSQL (P-F1, P-F2); verificar a VM de produção (fase 0). | `requirements.md` da 1.ª funcionalidade em PR; contratos em `backend/contracts/`. |
| **Seg 7/12** | Manhã: `design`, `tasks` e `review` da 1.ª funcionalidade; PRs de spec aprovados até às 13h. As fundações `accounts-access` e `network-consultation` têm prioridade de revisão. | Tarde: testes vermelhos + 1.ª tarefa de implementação. Fundações (auth partilhada, plataforma do Core, *seed*) em `main` até ao fim do dia. | Preparar a VM de produção (fases 1–2). | Pipeline verde com testes de integração; fundações em `main`. |
| **Ter 8/12** | Manhã: spec completa (4 ficheiros) da 2.ª funcionalidade, aprovada até às 14h. Bruno: `ticket-purchase` já tem spec, por isso só precisa de `validation.md`. | Acabar o alvo mínimo da 1.ª funcionalidade (`validation.md` preenchido); começar a 2.ª. | Primeiro deploy automático para produção (fase 3). | Fluxos "Consulta", "Compra", "Registo de perturbação" e "Validação" da 9.1 a funcionar em dev. |
| **Qua 9/12** | Atualizar `review.md`/`validation.md` com o que mudou. | 2.ª funcionalidade: alvo mínimo e testes de falha (NFR-1, NFR-2). Ensaio de integração completo em dev à noite. | Testes de sistema em dev; observabilidade. | **Congelamento às 23h.** Os 5 fluxos da 9.1 em dev. Daqui em diante, só correções. |
| **Qui 10/12** | `INDEX.md` com o estado final. | E2E/sistema em dev; deploy em produção; ensaio da demo; gravar o vídeo. Cada um escreve a sua secção do relatório. | Deploy final e rollback ensaiado. | Versão final em produção; vídeo gravado. |
| **Sex 11/12** | — | Fechar relatório e análise de métricas; exportar `ci/runs.csv`; verificar que a produção corre o SHA entregue; **marcar defesa no Inforestudante**; submeter. | — | Entrega. |

## Ponto de partida do `tasks.md` de cada funcionalidade

As tarefas abaixo são o **ponto de partida** para o prompt 2 do guia (o agente lê esta secção). O `tasks.md` de cada pasta refina-as com IDs `TASK-<sigla>-nn` (sigla na coluna "Sigla" de `.ai/sdd/INDEX.md`), AC e condições de conclusão. Para cada funcionalidade estão indicados o alvo mínimo e os testes de aceitação da 9.1 que lhe pertencem.

### Plataforma — Gonçalo (fora do SDD; plano de deployment)

| # | Tarefa | Pronto quando |
|---|---|---|
| P-F1 | Workspace `backend/shared` (`@metro/shared`) integrado no build: Dockerfile, `package.json` raiz, ESLint, `tsconfig`. Vazio, só exporta `version`. | `npm run build` e `docker compose --profile container build` passam com um backend a importar `@metro/shared`. |
| P-F2 | CI: `services: postgres` e `rabbitmq` no job `source-checks`; `TEST_DATABASE_URL` e `TEST_AMQP_URL`; `npm test` corre `test/integration/**`. | Um teste de integração de exemplo que faz `SELECT 1` passa no CI. |
| P-F3 | VM de produção (plano de deployment, fases 1–2): bootstrap, Docker, runner `metro-prod`, *environment* `production` com aprovação. | Runner `metro-prod` online; `docker run hello-world` corre na VM. |
| P-1 | Configuração por ambiente: segredos de `secrets`/`.env` não versionado. Corrigir o problema do `${VAR:?}` no Compose: validar no arranque do serviço, não no Compose. | `npm run dev` funciona sem segredos definidos; o deploy falha se faltar um segredo de produção. |
| P-2 | Produção (fase 3): `deploy-production` com blue-green (plano de deployment). Se faltar tempo ou RAM, recriação com backup e rollback de imagem. | Dois deploys seguidos funcionam; um deploy com smoke falhado não fica ativo. |
| P-3 | Rollback manual: workflow `rollback-production` (`workflow_dispatch`). | O workflow repõe a versão anterior; tempo registado como evidência. |
| P-4 | Testes de sistema em dev: job `system-tests` no runner `metro-dev`, depois de `deploy-development`, a correr `scripts/e2e/*.mjs`. O job de produção depende dele. | Pipeline em `main`: dev → system-tests → aprovação → produção. |
| P-5 | Nginx: `location /api/notifications/` → notification-service; SHA do build no rodapé da web (prova para o vídeo). | `curl /api/notifications/health` via proxy responde; o rodapé mostra o SHA. |
| P-6 | Análise de CI/CD para o relatório: runs, taxa de sucesso, duração, falhas. | Secções "CI/CDE/CD" e "Deployment" com números reais. |
| P-7 *(Could)* | Cobertura no CI (`node --test --experimental-test-coverage`) como artefacto; regra Semgrep básica. | Relatório de cobertura num run de `main`. |

### `observability` — Gonçalo · NFR-6, NFR-8 · Should

Alvo mínimo: parar uma dependência e mostrar no dashboard e nos logs qual falhou, com o mesmo `traceId` nos três serviços.

| Ponto de partida | Pronto quando |
|---|---|
| Logger JSON com `traceId` em `@metro/shared/logger`, propagado nos pedidos HTTP e nos eventos (`correlationId`). | Uma compra e uma validação reconstroem-se pelo `traceId` (NFR-6). |
| `/metrics` com `prom-client` em cada backend; Prometheus + Grafana em produção com dashboard versionado. | Dashboard mostra pedidos/erros por serviço; parar o notification-service aparece no dashboard (NFR-8). |

### `network-consultation` — David · FR-1, FR-2, FR-3 · Must (fundação)

Alvo mínimo: a parte de consulta do teste "Consulta da operação" da 9.1, ou seja, plano de uma viagem com passagens ordenadas, para dias com variantes diferentes.

| Ponto de partida | Pronto quando |
|---|---|
| Plataforma do Core: `config.ts`, pool `pg` com timeouts, `withTransaction`, `node-pg-migrate`, `http/problem.ts` (DomainError → Problem Details), `MIGRATE_ON_START`. | Teste de integração: migração corre numa BD vazia; um erro de domínio devolve Problem Details. |
| Modelo de rede + **seed** (contrato do Dia 0) e esqueleto da web: router, `frontend/src/api.ts`, página inicial a usar a API. | `GET /api/v1/lines` devolve as 5 linhas do seed. |
| FR-1: `GET /v1/lines`, `GET /v1/lines/{id}` (paragens por ordem), `GET /v1/stops/{id}`; páginas Linhas e Linha. | Teste: a ordem das paragens é a do seed. |
| FR-2/FR-3: horários por dia (`weekday`/`saturday`/`sunday`, D-Q10) e viagens com horas por paragem: `GET /v1/lines/{id}/trips?date=`, `GET /v1/trips/{id}`. Fuso `Europe/Lisbon` → UTC. | Teste: sábado e terça devolvem variantes diferentes; horas ordenadas. |

### `staff-management` — David · FR-5, FR-9 (gestão), FR-22 (consulta), FR-23 · Should

**Preparação de tarefas (10/12):** Gonçalo criou o rascunho PL6 em `.ai/sdd/specs/staff-management/`, incluindo `tasks.md`, para adiantar trabalho ainda não iniciado. David continua dono da funcionalidade. Miguel é o revisor proposto da PL6 consolidada. A implementação aguarda revisão humana e contratos.

Alvo mínimo: o pessoal altera uma viagem; a versão anterior continua consultável; um passageiro recebe `403`.

| Ponto de partida | Pronto quando |
|---|---|
| FR-5 (cobertura parcial, Should): criar uma série e publicar revisões de horas sobre linhas, paragens, sentido e percurso existentes, preservando o histórico. Página de pessoal simples. Gestão administrativa de linhas e paragens fica fora deste mínimo. | Teste: editar uma viagem cria versão nova e a anterior continua consultável. |
| FR-22: consulta do `audit_log` (`GET /v1/audit?entity=&entityId=`), só `staff`. | Teste: passageiro `403`; cada operação de pessoal aparece com autor e instante. |
| FR-9 (gestão, Could): pessoal cria tipo, altera preço (nova versão), retira de venda; bilhetes emitidos não mudam (NFR-7). | Teste: AC-11 de `ticket-purchase` continua a passar depois de uma alteração feita pela API. |
| FR-23 (extra, Could): vista de histórico de uma linha/viagem (versões + perturbações terminadas). | Teste: reconstruir o estado de uma viagem num instante passado. |

### `accounts-access` — Bruno · FR-18, NFR-5, base de FR-22 · Must (fundação)

Alvo mínimo: o teste de FR-18 em `Requirements.md`: a conta autentica-se e não consulta bilhetes privados de outra.

| Ponto de partida | Pronto quando |
|---|---|
| Auth partilhada (contrato do Dia 0): `@metro/shared/auth` com `requireRole`, `optionalAuth`, `signTestToken`. **Primeiro PR, segunda até ao meio-dia**: os outros dependem dele. | Testes: sem token `401`; papel errado `403`; token expirado `401`. |
| `POST /v1/auth/register`, `POST /v1/auth/login` (password com `scrypt` do Node); conta de pessoal criada por *seed* (sem registo público de `staff`). | Teste: registo + login devolve JWT; o passageiro A não vê bilhetes do B (`404` no detalhe). |
| Base de FR-22: tabela `audit_log` + `audit.record(tx, {actorId, action, entity, entityId, after})`. | Teste: uma operação de pessoal grava auditoria na mesma transação. |
| Web: páginas Entrar/Registar e contexto de sessão (desbloqueia TASK-TP-14). | Login pela web e chamada autenticada a `/api/v1/me/tickets`. |
| NFR-5: nenhum segredo em código, imagens ou logs. | Verificação (grep no repositório e nas imagens; inspeção de logs) registada em `validation.md`. |

### `ticket-purchase` — Bruno · FR-9, FR-10, FR-11, NFR-7 · Must (spec já existe)

Alvo mínimo, de `tasks.md`: AC-02, AC-03 e AC-06 com PostgreSQL real, ou seja, o teste "Compra" da 9.1 (resposta perdida após commit → 1 bilhete, 1 pagamento).

| Ponto de partida | Pronto quando |
|---|---|
| TASK-TP-01: decidir FD-01..03, FD-06..08 e DD-01..07 em `review.md`. Atualizar a spec com o ciclo de vida de D-Q02 (`issued`/`active`/`exhausted`/`expired`) para o contrato com `ticket-validation`. | Todas as FD/DD com decisão humana. |
| TASK-TP-02..TP-13, pela ordem de `tasks.md`. Se a plataforma do Core de `network-consultation` já estiver em `main`, reutilizá-la em vez de duplicar TP-03. | AC-01..AC-15 passam; `validation.md` com comandos. |
| `ticketsService.consumeForValidation` (contrato com `ticket-validation`): simples consome 1; passes ativam na 1.ª validação e expiram (D-Q02). Pode ficar como REQ novo em `ticket-purchase` ou como tarefa de `ticket-validation`: decidir na spec de `ticket-validation`. | Testes unitários das regras com relógio injetado. |
| TASK-TP-14 (web), depois de `accounts-access`. | Compra pela web aparece na carteira; retry reutiliza a chave. |

### `ticket-validation` — João · FR-12, FR-13, FR-14, NFR-2, NFR-4 · Must

Alvo mínimo: o teste "Validação" da 9.1. Duas tentativas concorrentes para o último direito de um bilhete produzem no máximo uma aceitação, e o retry com a mesma chave devolve a decisão original.

| Ponto de partida | Pronto quando |
|---|---|
| Contrato (OpenAPI dos dois endpoints, códigos de motivo de recusa) e BD `metro_validation` com `validation_attempts` (`operation_id` único). | Contrato revisto por Bruno e David; migração corre. |
| Core: `POST /v1/internal/validations` (token de serviço). Numa só transação: avalia (D-Q02, anti-passback por viagem), regista, consome (`consumeForValidation`) e incrementa a ocupação. Idempotente por `operationId`. | Testes: aceita válido; recusa expirado/esgotado/repetido na mesma viagem com motivo; retry sem novo consumo (FR-14); **concorrência no último direito → ≤ 1 aceitação**. |
| NFR-2: validation-service `POST /v1/validations` → regista tentativa → chama o Core uma vez com prazo de 3 s (`CORE_TIMEOUT_MS=3000`). Sem resposta → `503` + `Retry-After`. | Com o Core impedido de responder: erro controlado em **≤ 3,5 s** e **zero** aceitações. Com o Core restaurado: **o primeiro pedido novo** é aceite sem reiniciar serviços. Resposta perdida depois do commit: repetir com a mesma chave devolve a decisão original. **Teste de contrato** nos dois lados contra o OpenAPI. |
| Validador simulado na web (página "Validador": viagem, ID do bilhete, validar, "repetir mesma operação"). | Validar pela web muda o estado do bilhete na carteira. |

### `occupancy-usage` — João · FR-15, FR-16, FR-17 · Should

**Preparação de tarefas (10/12):** Gonçalo criou o rascunho PL6 em `.ai/sdd/specs/occupancy-usage/`, incluindo `tasks.md`, para adiantar trabalho ainda não iniciado. João mantém a decisão da capacidade e da representação; a implementação aguarda revisão humana e VAL/NET.

Alvo mínimo: retry de validação não incrementa a ocupação; o pessoal vê os números e o passageiro vê o nível (D-Q03).

| Ponto de partida | Pronto quando |
|---|---|
| FR-16/FR-17: `GET /v1/trips/{id}/occupancy`: números para `staff`, nível para passageiro (D-Q03). | Teste: retry não incrementa; passageiro só vê o nível. |
| FR-15: consulta de validações pelo pessoal (`GET /v1/validations?ticketId=&tripId=`). | Teste: passageiro `403`; o pessoal vê registos ligados ao bilhete e à viagem. |

### `disruptions` — Miguel · FR-4, FR-6, FR-7, FR-8 · Must

Alvo mínimo: os testes "Registo de perturbação" e "Consulta da operação" da 9.1. Registar com idempotência devolve ID e versão; a viagem afetada mostra a alteração além do plano; terminar repõe o plano sem perder histórico.

| Ponto de partida | Pronto quando |
|---|---|
| Mensageria partilhada: `@metro/shared/events` (envelope, `publish`, `consume` com ack manual, dead-letter) + JSON Schema dos eventos de perturbação. | Teste de integração: publicar e consumir um evento de teste no RabbitMQ do CI. |
| Outbox no Core: `outbox_events`, `outbox.add(tx, event)`, *relay* com `FOR UPDATE SKIP LOCKED` e `published_at`. | Teste: evento de transação abortada nunca é publicado; evento confirmado é publicado mesmo depois de reiniciar o relay. |
| FR-6/FR-7: pessoal regista, altera e termina perturbações (alvo, tipo, intervalo, efeito), com `Idempotency-Key`. Cada pedido devolve ID e versão (9.1); cada operação grava auditoria (`accounts-access`) e evento no outbox na mesma transação. | Testes: registar → `disruption.registered` no outbox com `lineIds/stopIds/tripIds`; mesma chave não cria segunda; passageiro `403`; atualizar incrementa a versão e regista autoria. |
| FR-4/FR-8: vista efetiva das viagens (precedência D-Q05) em `GET /v1/trips/{id}` e na lista (coordenar com David); a página de viagem mostra a alteração. | Teste: atraso + cancelamento sobrepostos → cancelada; terminar repõe o plano e o histórico fica. |

### `notifications` — Miguel · FR-19, FR-20, FR-21, NFR-1 · Must (FR-20: Should)

Alvo mínimo: o teste "Notificação" da 9.1. Com o notification-service parado, as consultas continuam; ao repor, a notificação chega uma vez, mesmo com reentrega do evento.

| Ponto de partida | Pronto quando |
|---|---|
| FR-19/FR-20: subscrições (`POST/GET/DELETE /v1/subscriptions`, alvo linha/paragem/viagem), preferência ligar/desligar; página "Alertas". | Testes: subscrição identifica passageiro (do token) e alvo; desligar impede notificações futuras. |
| FR-21: consumidor de `disruption.*` → seleciona afetados (D-Q11) → grava notificação; dedup por `eventId` + passageiro; `GET /v1/notifications`. | Teste: o mesmo evento duas vezes → 1 notificação; 2 subscrições do mesmo passageiro → 1; evento inválido → dead-letter (teste de contrato). |
| NFR-1: teste de sistema com o notification-service parado (consultas e validação continuam; registar perturbação; repor → 1 notificação). | Teste em `scripts/e2e/` passa em dev. |

## Demo e vídeo (Qui 10/12)

Cenários a gravar. Cada um indica a funcionalidade e o dono que o prepara.

1. Passageiro consulta linhas, horários e uma viagem (`network-consultation`, David).
2. Regista-se, compra um passe, simula perda de resposta e repete: continua com 1 bilhete (`accounts-access` + `ticket-purchase`, Bruno).
3. O validador valida o bilhete. Repetir a mesma operação não consome outra vez; validar de novo na mesma viagem é recusado (`ticket-validation`, João).
4. O pessoal regista um atraso numa linha; a viagem mostra o atraso; o passageiro subscrito recebe 1 notificação (`disruptions` + `notifications`, Miguel).
5. **Falha:** parar o notification-service → consultas e validação continuam → repor → a notificação chega (Miguel, NFR-1).
6. **Falha:** parar o Core → o validador recebe `503` controlado em ≤ 3,5 s, sem nenhuma validação aceite → repor → o primeiro pedido novo é aceite. Repetir uma operação já processada devolve a decisão original (João, NFR-2).
7. Deploy: push → pipeline → dev → aprovação → produção; dashboard; rollback; o rodapé mostra o SHA em produção (Gonçalo).

## Relatório final

| Secção do enunciado | Dono |
|---|---|
| Análise de problema e requisitos (inclui correções e decisões D-Qxx) | David + Miguel |
| Desenho: domínio, dados, arquitetura, interfaces, decisões | David (domínio/dados), João (síncrona), Miguel (assíncrona) |
| Rastreabilidade (requisito → spec → tarefa → teste → commit → deploy): usa as matrizes dos `review.md` e as tabelas dos `validation.md` | Bruno |
| Processo com IA e agentes (inclui o fluxo SDD e a tentativa sem planeamento das branches `feat-*` como contraste) | Bruno + todos (cada um descreve as suas sessões) |
| Testes e verificação | João |
| CI/CDE/CD; deployment e operação | Gonçalo |
| Evidência, métricas e análise crítica | Gonçalo (CI) + Bruno (sessões de IA) |
| Contribuições da equipa | todos |

## Riscos

| Risco | Mitigação |
|---|---|
| Cinco ficheiros por funcionalidade consomem tempo de implementação | A IA redige; o humano revê e decide (é isso que é avaliado). Spec da 1.ª funcionalidade no domingo/segunda de manhã; da 2.ª na terça de manhã. |
| Uma fundação atrasa e bloqueia outros | Contratos fixados no Dia 0; cada um testa contra *stubs*/seed até a fundação entrar. Fundações têm prioridade de revisão. |
| Conflitos em `app.ts`/`index.ts` do Core | Cada módulo exporta um `Router`; `app.ts` só faz `app.use('/v1', router)`, uma linha por módulo. |
| Decisões diferentes entre a análise e as branches `feat-*` | Opinar nos comentários do PR das dúvidas (DV-01 a DV-04); prazo dom 23h; sem maioria, decide o dono da funcionalidade mais afetada. |
| A VM de produção não aguenta duas cores + monitorização | Verificar RAM no Dia 0. Se faltar, usar a recriação com rollback de imagem (P-2) em vez de blue-green. |
| O agente inventa regras | Spec com AC explícitos; revisão em sessão separada (prompt 3); princípio 22; revisão humana do PR. |
| Falta de tempo | Respeitar Must → Should → Could. Às 23h de quarta, o que não estiver pronto fica fora e é registado em `validation.md`. |
