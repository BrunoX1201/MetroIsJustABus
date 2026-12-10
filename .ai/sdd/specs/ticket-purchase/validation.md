# Validação — Aquisição de bilhetes (`ticket-purchase`)

**Requisitos do projeto cobertos:** FR-9 (catálogo para o passageiro), FR-10, FR-11; NFR-3 (compra), NFR-7 · **Data:** 2026-12-10 (PL7)
**Estado:** em curso. TASK-TP-01 concluída a 7/12; TASK-TP-02 (contrato OpenAPI) escrita e validada pelo lint; falta a revisão humana. Ainda não há testes de aceitação nem implementação.

## Âmbito e rastreabilidade

Cenário(s) completo(s) selecionado(s): o alvo mínimo de `tasks.md`, **AC-02, AC-03 e AC-06** com PostgreSQL real. A API emite um bilhete, mostra-o na carteira e devolve o mesmo resultado no retry; dois pedidos simultâneos com a mesma chave emitem um só bilhete.
Tarefas concluídas: TASK-TP-01. Tarefa em revisão: TASK-TP-02. Trabalho por fazer: TASK-TP-03 a TASK-TP-16.

| Requisito / cenário | Tarefa | Localização no código | Identificador do teste | Resultado final |
|---|---|---|---|---|
| REQ-TP-01…12 / contrato dos 4 endpoints | TASK-TP-02 | `backend/contracts/openapi/core-api.yaml` | lint OpenAPI (Redocly 2.89.0) | Pass (0 erros, 1 aviso justificado); revisão humana por fazer |
| REQ-TP-02, 03, 07, 10 / AC-02 | TASK-TP-08, TP-09 | — | — | Not run |
| REQ-TP-04 / AC-03 | TASK-TP-08 | — | — | Not run |
| REQ-TP-06 / AC-06 | TASK-TP-10 | — | — | Not run |

A tabela ganha uma linha por AC quando os testes de TASK-TP-05 forem escritos.

## Evidência de execução

Diretório de trabalho e pré-requisitos: raiz do repositório, Node `v24.21.0`, `npm ci` executado a 2026-12-10.

### TASK-TP-02 — contrato OpenAPI (branch `feature/ticket-purchase-openapi`, a partir de `main` `d62f68b`)

O que foi feito: criado `backend/contracts/openapi/core-api.yaml` (OpenAPI 3.1), com `GET /v1/ticket-types`, `POST /v1/ticket-purchases`, `GET /v1/me/tickets` e `GET /v1/me/tickets/{ticketId}`, os esquemas `TicketType`, `Ticket`, `TicketPurchase`, `TicketPage` e `Problem`, os cabeçalhos `Idempotency-Key`, `Idempotency-Replayed`, `Retry-After` e `WWW-Authenticate`, as respostas Problem Details e exemplos completos.

- Lint OpenAPI (condição de conclusão de TASK-TP-02): `npx --yes @redocly/cli@2.89.0 lint backend/contracts/openapi/core-api.yaml` (configuração `recommended`, por omissão; o repositório não tem nenhum validador de OpenAPI, por isso o `npx` descarrega o pacote, com autorização do Bruno a 2026-12-10)
  Resultado: exit 0, "Your API description is valid", **0 erros e 1 aviso**: `operation-4xx-response` em `GET /v1/ticket-types` ("Operation must have at least one `4XX` response"). O aviso fica, de propósito: o `design.md` §3 só prevê `503` para esta rota pública e sem parâmetros. Acrescentar um 4XX que a rota nunca devolve seria inventar comportamento.
  Contraprova da validação dos exemplos: numa cópia fora do repositório, com `priceCents: "200"` (texto) num exemplo, o mesmo comando deu um segundo aviso, `no-invalid-media-type-examples`. Logo, no ficheiro real, os exemplos validam contra os esquemas.
- Verificações do repositório (o YAML não entra em nenhuma delas; servem para mostrar que nada partiu):
  `npm run lint` → exit 0; `npm run typecheck` → exit 0; `npm run build` → exit 0;
  `npm test` → exit 0: core-api 3 testes (2 pass, 1 skipped: o teste de PostgreSQL salta sem `TEST_DATABASE_URL`), outras duas workspaces 2 pass cada.
- Revisão humana contra `requirements.md`: **por fazer** (no PR).

Escolhas do contrato que o `design.md` §3 não fixava e que o revisor deve confirmar:

1. **Validade dos passes:** `validity = {kind: "duration", durationMinutes: N}`. O `design.md` só mostra o exemplo `journeys`; o nome segue a coluna `duration_minutes` em camelCase.
2. **`type` dos erros sem nome definido** (`400`, `404`, `500`, `503`): `about:blank`, como prevê a RFC 9457. Ficam com `type` próprio só os já nomeados na spec e no `auth-token.md`: `idempotency-key-reused`, `ticket-type-not-available`, `unauthenticated` e `forbidden`.
3. **`GET /v1/me/tickets/{ticketId}` com um `ticketId` que não é UUID → `400`.** O `design.md` §3 não lista `400` para o detalhe; seguiu-se a convenção "400 invalid input". Alternativa: `404`.
4. **`500`** documentado em todas as operações (convenções, "Errors"), embora o `design.md` §3 não o liste.
5. `servers`: `/api` (como o browser chama) e `/` (como o Express monta), para os caminhos `/v1/...` servirem aos dois.
6. Os UUIDs dos exemplos são ilustrativos. Os IDs fixos do *seed* FD-03 definem-se em TASK-TP-04.

### Testes de aceitação (TASK-TP-05)

- Comando inicial: por executar (TASK-TP-05).
- Comando(s) final(is): por executar.

## Uso de IA e decisões humanas

- Ferramenta/modelo e instrução representativa: Claude Code (desktop) / Claude Opus 5.5, sessão `S-20261210-02`. Instrução: "diz-me qual é a próxima TASK-TP por fazer (respeitando as dependências) e o que bloqueia. Uma tarefa por PR, testes primeiro […], e regista os resultados reais no validation.md."
- Revisão humana e decisões: o Bruno decidiu que o agente pára antes do commit (como o prompt 5 do guia) e é ele quem faz o commit e abre o PR. Antes de escrever, o agente não tinha lido o guia `2026-12-05-fluxo-spec-agente.md` nem o *steering*; o Bruno perguntou se o tinha feito e o agente leu-os, o que corrigiu o nome do branch (`feature/…`) e o fluxo de commit.
- Alterações aos artefactos do PL6: nenhuma.

## Limitações e reflexão

- O lint valida a estrutura e os exemplos contra os esquemas, mas não diz se o contrato está certo face ao `requirements.md`: isso é a revisão humana do PR.
- Bloqueios encontrados (fora de TASK-TP-02): a TASK-TP-06 (`requirePassenger` no `core-api`) contradiz o `conventions.md` e o `auth-token.md` §3, que exigem o *middleware* partilhado `@metro/shared/auth` (de `accounts-access`); a TASK-TP-08 precisa do ADR-0009 (idempotência) e do ADR-0007 (pagamento simulado), ainda "por escrever" em `Documentation/adr/README.md`.
