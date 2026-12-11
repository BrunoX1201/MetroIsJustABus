# MetroIsJustABus — instruções para agentes

Este ficheiro dá contexto a qualquer agente de IA (Codex, Claude Code, Copilot, etc.). O `CLAUDE.md` só importa este ficheiro, por isso **edita aqui**. As regras completas estão nos ficheiros de *steering*: este ficheiro aponta para eles, não os substitui.

## O projeto

Projeto académico (Automated Software Engineering 2026/27): sistema distribuído para uma rede urbana de autocarros, usado por passageiros (rede, horários, bilhetes, notificações) e por pessoal operacional. O objetivo principal é o processo de engenharia (SDLC assistido por IA, SDD, CI/CD, deployment, observabilidade), mas o sistema tem de funcionar de verdade.

**Estado atual de `main`:** esqueleto. Os três backends só expõem `GET /health`; ainda não há lógica de domínio, persistência, autenticação nem eventos. O frontend é uma demo com dados locais (`frontend/src/demoData.ts`), e a única chamada real que faz é a `/api/health`. As branches `feat-*` (PRs #3–#13, fechados) foram uma tentativa sem planeamento: **não as uses como base**.

## Fontes de verdade (por ordem)

1. Enunciado oficial: `Automated_Software_Development_Project_Complete.v1.1.pdf`
2. `Documentation/Requirements.md`: IDs FR/NFR/A/Q/D. Ignora tudo o que estiver em `Documentation/deprecated/`.
3. `.ai/steering/`: `product.md`, `tech-stack.md`, `conventions.md`, `principles.md`. Os ADR aceites em `Documentation/adr/` registam decisões de arquitetura e as exceções ao *steering* (cada exceção fica também referida no próprio princípio).
4. Especificações por funcionalidade: `.ai/sdd/INDEX.md` (que funcionalidade cobre que FR/NFR) e `.ai/sdd/specs/<funcionalidade>/`
5. Decisões da equipa sobre as questões em aberto: `Documentation/plans/duvidas.md` (`DV-nn`). Se uma dúvida ainda estiver "por decidir", não inventes a resposta: pergunta.
6. Planos da entrega final: `Documentation/plans/` (divisão da equipa, deployment, próximos passos)

Uma tecnologia marcada como **Planned** em `tech-stack.md` ainda não existe. Não assumas que existe.

## Como se trabalha: SDD por funcionalidade

- Uma pasta por **funcionalidade** (não por requisito), com cinco ficheiros: `requirements.md`, `design.md`, `tasks.md`, `review.md` (PL6) e `validation.md` (PL7). Os modelos estão em `.ai/sdd/templates/` e o exemplo completo em `.ai/sdd/specs/ticket-purchase/`.
- **Sem código antes de `tasks.md` revisto por um humano.** Implementa uma tarefa (`TASK-<sigla>-nn`) de cada vez.
- Testes primeiro: escreve os testes dos AC, corre-os e mostra que falham por asserção antes de implementar. Regista comandos e resultados reais em `validation.md`.
- O guia passo a passo e os prompts estão em `Documentation/plans/2026-12-05-fluxo-spec-agente.md`.

## Comandos

Node 24 (`.nvmrc`), npm workspaces, Docker Compose para PostgreSQL e RabbitMQ.

```bash
npm ci
npm run dev          # sobe PostgreSQL + RabbitMQ (compose), espera pela saúde, migra, instala o seed da rede e arranca as 4 apps; Ctrl+C pára tudo (volumes ficam)
npm run lint         # ESLint (config única na raiz: eslint.config.mjs)
npm run typecheck
npm test             # testes de todas as workspaces (node:test via tsx, não Vitest)
npm run build
```

Um workspace ou um só ficheiro de teste:

```bash
npm test --workspace backend/core-api
npx tsx --test backend/core-api/src/app.test.ts
npx tsx --test --test-name-pattern "health" backend/core-api/src/app.test.ts
```

Smoke em contentores (o que o job `container-smoke` do CI faz):

```bash
docker compose --profile container build
docker compose --profile container up -d --no-build --wait
node scripts/smoke.mjs
docker compose --profile container down
```

## Arquitetura (o que existe)

- `frontend/`: React 19 + Vite (passageiros e pessoal). Em dev (`127.0.0.1:5173`) faz proxy de `/api/*` para o `core-api` e **retira o prefixo `/api`**; em contentores, o Nginx (`frontend/nginx.conf`) faz o mesmo. Por isso o browser chama `/api/v1/...` e o backend monta `/v1/...`.
- `backend/core-api` (3001): autoridade sobre rede, bilhética e decisões de validação.
- `backend/validation-service` (3002): ponto de entrada dos validadores; chama o Core.
- `backend/notification-service` (3003): subscrições, preferências e entrega de notificações.
- Cada backend é Express 5, com `src/app.ts` (exporta `app`; os testes escutam na porta 0) e `src/index.ts` (lê `PORT`/`HOST`). O código de domínio vai para `src/modules/<domínio>/` (routes → service → repository), conforme `conventions.md`.
- Uma base por serviço (`metro_core`, `metro_validation`, `metro_notifications`, criadas em `backend/infra/postgres/init.sql`). PostgreSQL local em `127.0.0.1:55432`, RabbitMQ em `5672` (UI em `15672`).
- Um único `backend/Dockerfile` constrói qualquer backend (`--build-arg SERVICE=<nome>`). Acrescentar uma workspace obriga a atualizar esse Dockerfile, `frontend/Dockerfile`, as `workspaces` do `package.json`, `scripts/dev.mjs`, `compose.yaml` e os jobs de publicação do pipeline.
- CI/CD (`.github/workflows/pipeline.yml`): `source-checks` e `container-smoke` em PRs e `main`. Só em `main`: publicação das imagens `ghcr.io/<repo>/<serviço>:sha-<commit>`, depois `verify-published-images`, depois `deploy-development` no runner `metro-dev`.

## Regras obrigatórias

- Não inventes regras de negócio. Se o enunciado, os requisitos e a spec não decidirem uma questão, pára e pergunta (princípio 22).
- Não tomes decisões de arquitetura sem ADR (princípio 21). Se uma tarefa depender de um ADR que ainda está "por escrever" na tabela de `Documentation/adr/README.md`, pára e diz qual.
- Não alteres testes nem critérios de aceitação para os pôr a passar sem justificação registada e aprovação humana (princípio 20).
- Reporta resultados de comandos só se os executaste; o que não correu diz-se que não correu.
- Contratos primeiro: nenhuma interface entre serviços muda sem mudar antes o OpenAPI ou o JSON Schema do evento (princípio 4). Os contratos vivem em `backend/contracts/` (formato e contratos do Dia 0 no `README.md` dessa pasta); se o código divergir do contrato, pára e diz qual.
- Operações repetíveis (compra, validação, registo de perturbação, entrega de notificação) exigem `Idempotency-Key`; um retry nunca duplica efeitos.
- **Exceção ao princípio 10 (NFR-2):** na chamada validation-service → Core há **uma** tentativa com prazo de 3 s, sem *retry* automático com outra chave e sem *circuit breaker*. Quem repete é o cliente de validação, com a mesma chave.
- Dinheiro em cêntimos inteiros + `currency`; datas em UTC, ISO 8601 com `Z`; IDs UUID v7; erros em Problem Details (RFC 9457).
- Autorização sempre no backend; o `userId` vem do token, nunca do corpo do pedido.
- Nunca coloques segredos no repositório, nos logs ou nas imagens (princípio 17).
- Dependências novas permitidas: `pg`, `@types/pg`, `node-pg-migrate`, `zod`, `jose`, `uuid`, `amqplib`, `@types/amqplib`, `prom-client`, e `ajv` só como *devDependency* (validar eventos contra o JSON Schema nos testes; autorizado a 7/12). Outras só com autorização.
- Língua: código, identificadores, commits e ADRs em inglês; interface e mensagens para passageiros em português europeu; documentação do projeto e specs em português.
- Conventional Commits (`feat(core-api): ...`), com o *trailer* `Agent-Session: <id>` em commits de agente. Trabalha em branch e integra só por PR com o pipeline verde e aprovação de outro membro (princípio 18).

## Evidência do uso de IA

No fim de cada sessão, acrescenta uma linha a `Documentation/evidence/ai-sessions.csv` (formato em `Documentation/evidence/README.md`). Em sessões relevantes, ou quando um agente falha a mesma tarefa duas vezes (princípio 23), cria também `Documentation/evidence/sessions/AAAA-MM-DD-<tema>.md` a partir do modelo. Regista com honestidade os defeitos, as correções humanas e o que não foi verificado. A IA não estima o esforço humano (`effort_min`): esse valor é preenchido pela pessoa.
