# Relatório final: secções do Bruno (rascunho)

> **Rascunho de 2026-12-11** (sessão S-20261211-24), para juntar ao relatório da equipa. A divisão das secções segue `Documentation/plans/2026-12-05-plano-equipa.md` ("Relatório final"): rastreabilidade (Bruno), processo com IA (Bruno e todos) e evidência das sessões de IA e métricas (Bruno; o CI é do Gonçalo). A rastreabilidade cobre só as funcionalidades do Bruno, `accounts-access` (ACC) e `ticket-purchase` (TP).
>
> Estado conferido a 11/12 às 14:22 UTC: `origin/main` em `35864f6` (merge do PR #81), `gh pr list`, `gh run list` e `ai-sessions.csv` desse commit, mais as duas linhas acrescentadas nesta sessão (`S-20261209-11` e `S-20261211-24`). Desde `6b4350f` (PR #72) não entrou nada de ACC nem de TP em `main`.

---

## 1. Rastreabilidade (contas e compra de bilhetes)

### 1.1. Como se lê a cadeia

Cada requisito do projeto (`Documentation/Requirements.md`) tem **uma** funcionalidade dona (`.ai/sdd/INDEX.md`). Dentro da pasta da funcionalidade, a cadeia usa sempre os mesmos IDs:

`FR/NFR` → `REQ-<sigla>-nn` (`requirements.md`) → `AC-nn` (`requirements.md`) → `TASK-<sigla>-nn` (`tasks.md`) → teste com o ID do AC no título (`should … when … (AC-nn)`) → linha do `validation.md` com o comando e o resultado → PR revisto por outro membro → merge commit → *pipeline* em `main` (imagens, `deploy-development`, testes de sistema, produção).

As tabelas completas, AC a AC, estão em `.ai/sdd/specs/<funcionalidade>/validation.md` ("Âmbito e rastreabilidade"); as matrizes REQ → AC da revisão estão nos `review.md`. Aqui resume-se ao nível do requisito do projeto.

### 1.2. `ticket-purchase` (TP): FR-9 (catálogo para o passageiro), FR-10, FR-11; NFR-3 (compra), NFR-7

| FR/NFR | REQ | AC / testes | Tarefas | PR (merge) |
|---|---|---|---|---|
| FR-9 (consulta do catálogo) | REQ-TP-01 | AC-01 (`ticket-purchase.acceptance.test.ts`); `503` do catálogo (`tickets.routes.test.ts`) | TP-02, TP-04, TP-07 | #40 (`846e59b`), #43 (`ab006cf`), #61 (`f540dc7`) |
| FR-10 (compra) | REQ-TP-02, REQ-TP-12 | AC-02, AC-16; paginação da carteira (teste `(TASK-TP-09)`) | TP-08, TP-09 | #66 (`d95f379`) |
| FR-11 (idempotência da compra) | REQ-TP-04, REQ-TP-05 | AC-03, AC-04, AC-05, AC-07, AC-13, AC-14; 3 testes `PR #66` (corrida chave × fim de venda, UUID em maiúsculas) | TP-05, TP-08 | #44 (`9c0b9ca`), #66 |
| NFR-3 (compra), NFR-4 | REQ-TP-06, REQ-TP-09 | AC-06 (20/20 execuções seguidas); AC-12 (`503` + `Retry-After`, depois a mesma chave conclui uma vez) | TP-08, TP-10, TP-11 | #66, #71 (`d3c722f`) |
| NFR-7 (versão do catálogo) | REQ-TP-03 | AC-11 (o bilhete fica na versão 1 a 200 cêntimos; compra nova na versão 2 a 250) | TP-04, TP-12 | #43, #71 |
| FR-18 (carteira só do próprio) | REQ-TP-07 | AC-10 (detalhe de bilhete alheio → `404`) | TP-09 | #66 |
| — (convenções: `401`/`403`, Problem Details) | REQ-TP-08 | AC-08, AC-09, AC-15 | TP-06, TP-08 | #61, #66 |
| FR-23, NFR-5, NFR-6 (registo sem eliminação) | REQ-TP-10 | parcial: testes da migração (`ticketing.migration.test.ts`); a linha de log não tem teste | TP-04, TP-08 | #43, #66 |
| FR-13 (função usada pela validação) | REQ-TP-13 | AC-17, AC-18 (com `FOR UPDATE`, 20/20; sem `FOR UPDATE`, falha 5/5) | TP-16 | #66 |
| Aplicação web (S-3) | REQ-TP-11 | `ticketsApi.test.ts` (8 casos); demonstração manual da resposta perdida no browser | TP-14 | #72 (`6b4350f`) |
| Plataforma (DD-04, DD-06, ADR-0010) | — | `migrate.test.ts`; `smoke.mjs` com `GET /api/v1/ticket-types` = `200` | TP-03, TP-13 | #42 (`f6c14f0`), #70 (`cf9f974`) |

Tarefas sem PR de código: TP-01 (decisões humanas, PR #21) e TP-15 (evidência, PR #71). Os contratos vêm antes: `tickets.md` (PR #26) e o OpenAPI (#40).

O REQ-TP-10 não tem AC próprio e está **parcialmente coberto**: os testes da migração provam o registo sem eliminação e as restrições da tabela; a linha de log da compra não tem teste automático.

### 1.3. `accounts-access` (ACC): FR-18; NFR-5; FR-22 (base)

| FR/NFR | REQ | AC / testes | Tarefas | PR (merge) |
|---|---|---|---|---|
| FR-18 (registo) | REQ-ACC-01 | AC-01..AC-04 (`accounts.acceptance.test.ts`); restrições da migração (`accounts.migration.test.ts`) | ACC-02, ACC-06, ACC-07, ACC-09 | #63 (`4630850`), #60 (`c094efa`) |
| FR-18 (login) | REQ-ACC-03 | AC-06, AC-07; FD-06 (`accounts.service.test.ts`, *hash* fictício) | ACC-07, ACC-08, ACC-09 | #63 |
| FR-18 (só os próprios dados) | REQ-ACC-04 | AC-09, AC-10; AC-11 com tokens do login real contra a carteira (`accounts.wallet.acceptance.test.ts`) | ACC-09, ACC-12 | #63, #71 |
| FR-18 (web) | REQ-ACC-12 | AC-23: `apiFetch.test.ts` (8 casos, incluindo o teste do Miguel da sessão expirada) e demonstração manual | ACC-13 | #72 |
| NFR-5 (passwords) | REQ-ACC-02 | AC-05; `password.test.ts` (5 testes) | ACC-08 | #63 |
| NFR-5 (autorização no backend) | REQ-ACC-05 | AC-12..AC-16 (`backend/shared/src/auth.test.ts`) | ACC-03, ACC-04 | #59 (`3218140`) |
| NFR-5 (recusa por omissão, ADR-0012) | REQ-ACC-06 | AC-17; DD-03 (`router.use` com função); regra do ESLint verificada com ficheiros temporários | ACC-03, ACC-04, ACC-16 | #57 (`b854d89`), #59 |
| NFR-5 (pessoal só por script) | REQ-ACC-07 | AC-08 (`create-staff.integration.test.ts`) | ACC-11 | #63 |
| NFR-5 (configuração dos segredos) | REQ-ACC-09 | AC-19 (`auth.test.ts` e `index.test.ts`, 4 casos); DD-04 (`auth.unconfigured.test.ts`) | ACC-03, ACC-04, ACC-05 | #59, #63 |
| NFR-5 (sem segredos em logs, repositório e imagens) | REQ-ACC-10 | AC-20 (logs); AC-21 (comandos de `design.md` §8 sobre o repositório e as 3 imagens) | ACC-09, ACC-14 | #63, #71 |
| — (convenções: `503`) | REQ-ACC-11 | AC-22 | ACC-09 | #63 |
| FR-22 (base: `audit_log`) | REQ-ACC-08 | AC-18 (rollback não deixa linha), AC-24 (*append-only*) (`audit.integration.test.ts`) | ACC-06, ACC-10 | #60 |

Tarefas sem PR de código: ACC-01 (confirmação das FD/DD pelo João, **por fazer**), ACC-15 (evidência, PR #71), ACC-17 (ADR-0013, PR #62 `1e9a8d1`). O contrato `auth-token.md` entrou no PR #25, a spec no #49 (`a354cbf`) e o ADR-0012 no #57.

### 1.4. Do merge à produção

- O PR #72 (`6b4350f`), o último de ACC e TP, correu o *pipeline* em `main` (run `48709329981`): `source-checks` (com os testes de integração contra PostgreSQL, `TEST_DATABASE_URL` no job), `container-smoke`, publicação e verificação das quatro imagens, `deploy-development` e `system-tests-development` com sucesso. O `deploy-production` desse run não chegou a correr.
- **Produção:** o último `deploy-production` com sucesso é o do run `48752900697`, sobre `90cb19e` (merge do PR #79), concluído às 09:40 UTC de 11/12. `6b4350f` é antecessor de `90cb19e`, por isso **o código de ACC e TP está em produção** nessa versão.
- O `deploy-production` corre no *environment* `production`, que exige a aprovação manual de um membro, e tem `concurrency: production`: cada merge em `main` cria um deploy que fica à espera e substitui o que estava em fila, que aparece como cancelado. Por isso, nos runs de 11/12, todos os *jobs* até `system-tests-development` passaram e o `deploy-production` aparece cancelado, à espera ou em fila. Às 14:22 UTC, o run do `02bc518` esperava aprovação e o do `35864f6` estava em fila. O SHA servido na entrega está na secção de CI/CD e *deployment* (Gonçalo).

### 1.5. O que não fecha a cadeia

- **ACC-01:** as FD-01..12 e DD-01..10 de `accounts-access` ainda não têm a confirmação do João em `review.md`. O código avançou antes, por decisão do Bruno a 10/12 (prazo), registada no `validation.md`.
- **Testes escritos depois do código:** AC-06 (20 execuções), AC-11 e AC-12 de TP e AC-11 de ACC passaram à primeira, porque o código já existia. A prova de que detetam regressões é a contraprova com o código partido de propósito, e não um vermelho antes da implementação.
- **Verificações manuais:** AC-23 (sessão da web) e a resposta perdida da TP-14 foram demonstradas no browser, sem teste E2E (o Playwright continua *Planned*). O AC-21 correu sobre imagens construídas localmente, não sobre as publicadas pelo CI.
- O `tasks.md` de TP ainda descreve a TP-06 com `requirePassenger`; a mudança para `requireRole('passenger')` está nos "Seguimentos" de `accounts-access/tasks.md` e no `validation.md` de TP.

---

## 2. Processo com IA e agentes (parte comum)

Esta é a parte comum da secção; cada membro descreve as suas sessões (a do Miguel está no `miguel.md`, §3). Os exemplos daqui são das funcionalidades do Bruno.

### 2.1. De onde partimos: a tentativa sem spec (PRs #3 a #13)

A 5/12, o Gonçalo pediu ao Codex que implementasse o sistema todo de uma vez, sem planeamento. O resultado foi uma pilha de onze branches `feat-*`: PRs #3 a #13, abertos entre as 15:13 e as 20:16 UTC, com 4 542 linhas acrescentadas no total, segundo o GitHub, e sem nenhuma revisão nem comentário. Sem spec nem revisão, e com 4 542 linhas que não deu para rever, o resultado não serviu: a equipa fechou os onze sem merge a 6/12, às 12:29 UTC (`2026-12-05-plano-equipa.md`). Ficaram só as respostas a algumas questões em aberto, guardadas como sugestões na secção 4.1 de `2026-12-05-analise-requisitos.md`. Esta sessão não tem linha no `ai-sessions.csv`, por isso não entra nos números da §3.

Só depois o Gonçalo, como o resto da equipa, passou a trabalhar pouco a pouco: uma funcionalidade de cada vez, com spec, e uma tarefa por PR.

Foi este contraste que levou ao fluxo SDD por funcionalidade, adotado no plano da equipa de 5/12.

### 2.2. O fluxo SDD que se seguiu

O fluxo está em `.ai/sdd/INDEX.md` e no guia `Documentation/plans/2026-12-05-fluxo-spec-agente.md`. Nas duas funcionalidades do Bruno correu assim:

| Passo | O que acontece | Quem decide | Exemplo (ACC) | Exemplo (TP) |
|---|---|---|---|---|
| 1. Análise | O agente lê o enunciado, os requisitos e o *steering* e faz perguntas ao dono | Dono | 10 perguntas, as 10 recomendações aceites pelo Bruno (`S-20261210-06`) | spec do PL6 (`S-20261124-01`, PR #1) |
| 2. Spec | `requirements.md`, `design.md`, `tasks.md` | Dono | REQ-ACC-01..12, AC-01..24, TASK-ACC-01..17 | REQ-TP-01..13, AC-01..18, TASK-TP-01..16 |
| 3. Revisão independente | Outra sessão, sem o contexto da que escreveu, produz `review.md` | Dono aceita ou rejeita cada *finding* | 17 *findings*, todos aceites (`S-20261210-07`), mais R-18..R-21 da revisão humana dos PRs #49 e #57 | revisão do Gonçalo com Codex (`S-20261205-01`) |
| 4. Decisões | FD/DD confirmadas, ADR para o que é arquitetura (princípio 21) | Equipa / revisor | ADR-0012 (#57) e ADR-0013 (#62); FD/DD ainda por confirmar pelo João (ACC-01) | TP-01 (#21); ADR-0009 e ADR-0007 (#62) |
| 5. Testes primeiro | Testes dos AC escritos e corridos; têm de falhar **por asserção** | Dono aprova os testes | ACC-03: 12 de 12 a falhar por `AssertionError` | TP-05: 14 testes propostos e aprovados antes da escrita (#44) |
| 6. Implementação | Uma tarefa de cada vez; o agente pára antes do commit | Dono faz (ou pede) o commit | ACC-04, 06, 10, 02, 05, 07, 08, 09, 11, 12, 13, 14 | TP-02..16 |
| 7. Evidência | Comandos e resultados reais no `validation.md` e linha no `ai-sessions.csv` | Dono revê | `accounts-access/validation.md` | `ticket-purchase/validation.md` |
| 8. PR | Revisto e aprovado por outro membro, CI verde (princípio 18) | Revisor | #59, #60, #63 (Miguel) | #61, #66 (Miguel, Gonçalo, João), #70–#72 (Miguel) |

Duas regras vieram de decisões do Bruno durante o trabalho, não do guia:

- **O agente pára antes do commit** (10/12, porque o prompt 5 do guia e o `AGENTS.md` não diziam o mesmo). Em tarefas concretas, o Bruno pediu depois ao agente o commit e o PR (ex.: #40 e a pilha #42 → #43 → #44).
- **Avançar com o código antes da confirmação das FD/DD pelo João** (ACC-01), por causa do prazo; registado no `validation.md` de ACC.

### 2.3. Defeitos da IA e correções humanas

Ordenados pela forma como o defeito foi apanhado. Todos têm registo no `validation.md` ou na revisão do PR.

**Apanhados pelo próprio agente, por contraprova**

- **O teste do AC-18 passava sem `FOR UPDATE`** (TASK-TP-16, sessão `S-20261210-49`, PR #66). O AC-18 pede que duas validações simultâneas de um bilhete de uma viagem deem uma aceite e uma recusada. Como contraprova, tirou-se o `FOR UPDATE`, e o teste **continuou a passar** (5 de 5): sem coordenação, as duas transações corriam uma depois da outra. O teste passou a forçar a sobreposição (a transação A só faz `COMMIT` quando a B está à espera de um *lock*, observado em `pg_stat_activity`, sem `sleep`). Sem `FOR UPDATE` falha 5 de 5; com ele, passa 20 de 20. O Miguel confirmou-o na revisão do #66. *Lição:* um teste de concorrência verde não prova nada até se ver que fica vermelho sem o mecanismo que quer testar.
- **O ciclo de 20 execuções que contava mal** (TASK-TP-10, sessão `S-20261211-23`, PR #71). A primeira versão do ciclo procurava `^# pass 1` (formato TAP), mas o `node --test` num terminal usa o *reporter* `spec` (`ℹ pass 1`), e contou 20 falhas. O agente leu os 20 *logs*, viu `ℹ pass 1` em todos e repetiu com a verificação certa: `pass=20 fail=0`. *Lição:* o comando de verificação também é código; aqui o erro foi no sentido seguro (falso vermelho), o inverso daria um falso verde.
- **Testes que passam à primeira** (AC-06 20×, AC-11 e AC-12 de TP; AC-11 de ACC): o agente partiu o código de propósito (nunca o teste) e repôs depois. No AC-12, partir um sítio não bastou: o `503` é dado em `unavailableOrThrow` e em `handleError`, e foi preciso partir os dois.

**Apanhados pelo CI**

- **Testes da migração em paralelo** (TASK-TP-05, PR #44, `S-20261210-05`): o `source-checks` falhou porque dois ficheiros de teste migravam ao mesmo tempo e um apanhava o *advisory lock* do `node-pg-migrate`. Localmente não aparecia; reproduziu-se segurando o *lock* e corrigiu-se com `advisoryLockMode: 'wait'`.

**Apanhados na revisão humana dos PRs**

- **A corrida da idempotência** (Gonçalo, revisão do PR #66). Em `purchaseTicket()`, a primeira procura da chave acontecia fora da transação. Se outro pedido confirmasse a mesma chave depois dessa procura e o tipo saísse de venda antes do `FOR SHARE`, o segundo pedido respondia `422` em vez da resposta original (mesmo corpo) ou de `409` (outro corpo), contra o AC-14 e o ADR-0009. Os testes não o apanhavam: o AC-06 testa só pedidos iguais com o tipo à venda. Confirmou-se primeiro com dois testes de concorrência novos, vermelhos por asserção; a correção foi um `422` voltar a consultar a chave. No mesmo PR, o Miguel apontou que o UUID em maiúsculas dava `409` em vez de repetição (o `ticketTypeId` passou a minúsculas antes do *hash*). Depois, os testes novos, o AC-06 e o AC-14 passaram 20 vezes seguidas, e o #66 foi aprovado pelo Miguel, pelo Gonçalo e pelo João.
- **A sessão expirada que não terminava na interface** (Miguel, revisão do PR #72, ajuste obrigatório). Aos 15 minutos, com a página aberta, `readSession()` apagava o token, o pedido seguia sem `Authorization`, recebia `401` e não avisava ninguém: o cabeçalho continuava com o email e "Sair" e "Comprar" não fazia nada. A demonstração manual do AC-23 não o apanhava, porque guardava um token já expirado no servidor com um `expiresAt` local no futuro. O Miguel escreveu o teste (vermelho: `ended` fica `0`) e propôs a correção mínima; o agente acrescentou o teste, registou o vermelho e corrigiu.

*Lição comum:* a revisão humana apanhou o que os AC não descreviam (uma ordem de acontecimentos concorrente; uma sessão que expira sozinha). Nos dois casos, a correção começou por um teste vermelho.

**Desvios de processo do agente, corrigidos por humanos** (a revisão também apanha defeitos na evidência)

- TASK-TP-05: o agente começou sem ler o guia nem o *steering*; o Bruno perguntou, e a leitura corrigiu o branch e o fluxo de commit.
- Linha `S-20261210-02` do CSV: `effort_min` vazio e nota errada sobre quem fez o commit; o Miguel apanhou-a nos PRs #40 e #42 (`a404a77`).

### 2.4. Sessões paralelas coordenadas por uma sessão principal

Nos dias 10 e 11/12, o Bruno trabalhou com uma **sessão de coordenação** (`S-20261210-44`, Claude Code desktop) que, além da sua tarefa (ACC-03/04), lançou sessões filhas, cada uma numa *worktree* própria e com uma tarefa fechada:

| Sessão | Tarefas | PR |
|---|---|---|
| `S-20261210-45` | ACC-06, ACC-10 | #60 |
| `S-20261210-46` | ADR-0013, ADR-0009, ADR-0007 (esboço confirmado pelo Bruno antes de cada um) | #62 |
| `S-20261210-47` | TP-06, TP-07 | #61 |
| `S-20261210-48` | ACC-02, 05, 07, 08, 09, 11 | #63 |
| `S-20261210-49` | TP-16, TP-08, TP-09 | #66 |
| `S-20261211-21` | TP-13 | #70 |
| `S-20261211-22` | ACC-13, TP-14 | #72 |
| `S-20261211-23` | TP-10, 11, 12, 15; ACC-12, 14, 15 | #71 |

Cada sessão recebia um *brief* com os ficheiros e o critério de "feito", não fazia commit e deixava o `validation.md`, a linha do CSV e o texto do PR prontos; a sessão principal tratava da ordem de merge e das respostas às revisões (ex.: as correções do #66).

O que correu mal:

- **Conflitos no `ai-sessions.csv`:** quase todos os pares de PRs conflituavam nesse ficheiro, e cada resolução fazia cair a aprovação (`require_last_push_approval`). Obrigou a fazer merge um a um.
- **Ambiente partilhado:** as sessões partilham o PostgreSQL do Compose e as portas. O *smoke* da TP-13 ocupou as portas 3001–3003, e a sessão da web correu o `core-api` na 3101; o AC-12 usou uma porta fechada em vez de parar o contentor, para não afetar as outras sessões.
- **`node_modules` desatualizados** nas *worktrees* criadas antes dos PRs #68/#69 (`ERR_MODULE_NOT_FOUND`), resolvido com `npm ci`.

- **As sessões filhas não trabalhavam sozinhas nem sem parar.** Avançavam por passos com pausas: paravam para perguntar quando a spec não decidia, para mostrar a análise ou o plano antes de escrever, e antes do commit. Cada resultado era revisto por um humano antes de seguir. As poucas intervenções registadas no CSV (0 a 1 por sessão) contam decisões, não esta revisão contínua. O custo de coordenação ficou sobretudo na sessão principal: a ordem de merge, os conflitos repetidos no CSV e as respostas às revisões.

### 2.5. Onde a IA ajudou e onde falhou

- **Ajudou:** com AC concretos (dados de teste, códigos de estado, chaves), os testes saíram quase escritos; a revisão em sessão separada encontrou 17 *findings* na spec de ACC antes de haver código; o agente encontrou e corrigiu os seus próprios testes fracos quando a tarefa pedia contraprova.
- **Falhou:** casos de concorrência e de tempo que os AC não descreviam só foram apanhados por revisores humanos; a evidência (notas e `effort_min` do CSV) teve erros apanhados por humanos.
- **O que os apanhou:** testes vermelhos antes do código, contraprova com o código partido, CI com PostgreSQL real e revisão do PR por outro membro. O padrão bate com o que o Miguel descreve (`miguel.md` §3.4): os testes e a autorrevisão apanham defeitos dentro do que o agente fez; o que depende de coordenação ou de casos não escritos só foi apanhado por pessoas.

---

## 3. Evidência das sessões de IA e métricas

### 3.1. Fontes e avisos

Cada número diz de onde vem. Fontes: `ai-sessions.csv` (128 linhas, 18 colunas em todas, IDs únicos, verificado por script), `gh pr list` / `gh pr view`, `git log origin/main` e as tabelas dos `validation.md`. Nenhum valor foi acertado à mão.

- **Os valores do CSV são registados por quem conduziu a sessão**, e as definições variam. Como o Miguel avisa (`miguel.md` §3.2), `defects_by` usa `ai` em duas linhas e `ai-self-review` noutras, e algumas sessões de revisão contam em `ai_findings_accepted` os pontos que o autor do PR aceitou. As comparações entre membros são indicativas.
- **Campos vazios não são zero:** em cada tabela diz-se em quantas linhas o campo está preenchido.
- **`effort_min`:** 64 de 128 linhas têm valor; 64 não têm (Gonçalo 34, David Gregório 29, Miguel 1). A IA não estimou o esforço dos outros membros.
- Duas linhas são retroativas (outubro e novembro, reconstruídas do git); a `S-20261209-11` foi acrescentada a 11/12 a partir do git, sem contagens.
- A sessão das branches `feat-*` (5/12) não tem linha e não entra nestes números.
- O David Gregório aparece no CSV com dois nomes: "David" (20 linhas, 7 a 10/12) e "David Gregório" (9). É a mesma pessoa; as tabelas somam as duas formas.

### 3.2. Sessões por membro e ferramenta (CSV)

| Membro | Sessões | Ferramentas | Autonomia (A1 / A2 / A3) |
|---|---:|---|---|
| Miguel Pereira | 35 | Claude Code / Claude Opus 5.5 (34, 3 com subagentes); Claude + ChatGPT (1, retroativa) | 1 / 27 / 7 |
| Gonçalo Silva | 34 | Codex (34) | 1 / 4 / 29 |
| Bruno Sampaio | 23 | Claude Code / app, Claude Opus 5.5 (23) | 0 / 15 / 7 (+1 A2→A3) |
| David Gregório | 29 | Codex (29) | 0 / 29 / 0 |
| João Santos | 7 | Antigravity / Gemini (7) | 0 / 5 / 2 |
| **Total** | **128** | | 2 / 80 / 45 (+1) |

Por dia: 13/10 (1), 10/11 (1), 24/11 (1), 5/12 (2), 6/12 (1), 7/12 (16), 8/12 (18), 9/12 (24), 10/12 (42), 11/12 (22). **122 das 128 sessões** são de 7 a 11/12.

### 3.3. Sessões por fase (CSV)

Uma sessão pode ter várias fases, por isso a coluna não soma 128.

| Fase | Sessões | Intervenções humanas (soma / linhas preenchidas) | Média |
|---|---:|---:|---:|
| docs | 85 | 128 / 70 | 1,8 |
| review | 64 | 108 / 56 | 1,9 |
| design | 40 | 86 / 30 | 2,9 |
| testing | 31 | 14 / 30 | 0,5 |
| implementation | 28 | 14 / 27 | 0,5 |
| requirements | 23 | 69 / 19 | 3,6 |
| ci-cd | 9 | 6 / 8 | 0,8 |
| deployment | 6 | 4 / 6 | 0,7 |
| merge | 4 | 7 / 4 | 1,8 |
| contracts | 2 | 6 / 2 | 3,0 |
| deploy | 1 | 0 / 1 | 0 |

`merge`, `contracts` e `deploy` não estão na lista de fases do `Documentation/evidence/README.md` (7 linhas).

**Leitura:** as sessões de especificação (requisitos, desenho) pediram 3 a 4 decisões humanas em média; as de implementação e testes, menos de uma. Bate com o fluxo SDD: as decisões tomam-se na spec, e a implementação segue `tasks.md`.

### 3.4. Autonomia, intervenções, *findings* e defeitos (CSV)

| Nível | Sessões | Intervenções (soma / preenchidas) | Defeitos registados |
|---|---:|---:|---:|
| A1 | 2 | 0 / 0 | 0 |
| A2 | 80 | 65 / 60 | 95 |
| A3 | 45 | 86 / 43 | 60 |
| A2→A3 | 1 | 5 / 1 | 2 |

| Membro | Intervenções (soma / preenchidas) | *Findings* aceites / rejeitados | Defeitos (soma / preenchidas) | Retrabalho (iterações) | `effort_min` (soma / preenchidas) |
|---|---:|---:|---:|---:|---:|
| Miguel Pereira | 70 / 34 | 101 / 5 | 52 / 34 | 14 | 1 105 / 34 |
| Bruno Sampaio | 44 / 22 | 58 / 2 | 46 / 21 | 18 | 955 / 23 |
| Gonçalo Silva | 20 / 30 | 19 / 0 | 24 / 26 | 18 | — / 0 |
| João Santos | 13 / 7 | 41 / 0 | 22 / 7 | 3 | 335 / 7 |
| David Gregório | 9 / 11 | 5 / 0 | 13 / 10 | 2 | — / 0 |
| **Total** | **156 / 104** | **224 / 7** | **157 / 98** | **55** | **2 395 / 64** |

- *Findings* da IA: 224 aceites e 7 rejeitados (preenchidos em 65 e 61 linhas). A taxa alta vem sobretudo das revisões de specs em sessão separada, em que o dono decide cada *finding*.
- Defeitos: 48 sessões registam pelo menos um, 50 registam zero, 30 não preencheram.
- Intervenções por sessão: A3 2,0; A2 1,1.

### 3.5. Quem detetou os defeitos (CSV)

Sessões que indicam cada detetor em `defects_by` (uma sessão pode indicar vários; não se somam defeitos por detetor, porque o CSV não os separa):

| Detetor | Sessões |
|---|---:|
| `ai-self-review` | 26 |
| `human` | 17 |
| `tests` | 12 |
| `ai-review` / `ai` | 5 |
| `ci` | 1 |
| `n/a` | 41 |
| vazio | 31 |

A autorrevisão do agente é o detetor mais frequente, mas os defeitos mais graves de ACC e TP foram apanhados por humanos na revisão dos PRs (#66, #72) ou pelo agente por contraprova pedida na tarefa (AC-18); ver §2.3.

### 3.6. Métricas de ACC e TP (repositório e GitHub)

**PRs integrados** (`gh pr list --state merged`, todos do Bruno, todos com merge commit):

| Funcionalidade | Especificação, contratos e decisões | Código e testes | Total |
|---|---|---|---:|
| TP | #1 (spec PL6), #21 (TP-01), #26 (`tickets.md`), #40 (OpenAPI), #62 (ADR-0009, ADR-0007) | #42, #43, #44, #61, #66, #70, #71, #72 | 13 |
| ACC | #25 (`auth-token.md`), #49 (spec), #57 (ADR-0012), #62 (ADR-0013) | #59, #60, #63, #71, #72 | 9 |

O #62 (três ADR) e os #71 e #72 (as duas funcionalidades) contam nas duas linhas; sem repetições são 19 PRs.

**Revisões** (`gh pr view <n> --json reviews`) dos 15 PRs de código, contratos e ADR de 10 e 11/12 (#40, #42–#44, #49, #57, #59–#63, #66, #70–#72): todos aprovados por pelo menos um outro membro antes do merge (Miguel em 14, todos menos o #49; João em #49 e #66; Gonçalo em #42, #61 e #66; David em #42). Em 7 deles (#42, #43, #44, #57, #61, #66, #71) uma aprovação foi descartada por um *push* posterior e teve de ser repetida. Defeitos de código apanhados na revisão e corrigidos com um teste vermelho primeiro: 2 (#66, Gonçalo e Miguel; #72, Miguel). Outros reparos aplicados: #57 (R-20, R-21) e #70 (asserção do `migrate.test.ts`, princípio 20).

**Commits** (`git log --no-merges origin/main -- <caminhos>`, contando só os ficheiros de cada funcionalidade: spec, contrato, módulos, migração, testes e páginas web): TP 21, ACC 15 (um commit que mexe nas duas conta nas duas). No total, `main` tem 241 commits sem merge; 53 são do Bruno, que aparece no git com dois nomes e o mesmo email ("Bruno Sampaio" 38, "SampYuno" 15).

**AC verdes** (tabelas "Âmbito e rastreabilidade" dos `validation.md`, coluna "Resultado final"):

| Funcionalidade | AC na spec | AC com "Pass" na tabela | Fora da tabela |
|---|---:|---:|---|
| TP | 18 | 18 (AC-01..AC-18) | — |
| ACC | 24 | 23 (AC-01..AC-22, AC-24) | AC-23 (web): 8 testes do `apiFetch` e demonstração manual, na secção da ACC-13 |

Os "Pass" foram obtidos localmente com PostgreSQL real e estão registados com o comando e a saída; no CI, os mesmos testes correm no `source-checks` com o serviço `postgres` (§1.4). Execuções repetidas: AC-04 de ACC, AC-06 e AC-18 de TP, e os testes `PR #66`, 20 vezes seguidas sem falhas.

**Sessões de IA de ACC e TP** (CSV, linhas do Bruno): 23 sessões, todas com Claude Opus 5.5; 11 de implementação ou testes (10 e 11/12), em que o agente registou testes vermelhos por asserção antes do código, sem commit pelo agente. Nessas 11: 7 intervenções humanas no total (preenchidas nas 11) e 0 a 1 por sessão a partir de 10/12 à tarde, quando as decisões já estavam na spec.

### 3.7. O que falta para os números serem melhores

- `effort_min` em falta em 64 linhas (Gonçalo, David Gregório e 1 do Miguel).
- Linha da sessão das branches `feat-*` (5/12) em falta.
- Nome do David Gregório em duas formas no CSV; autor do git do Bruno em duas formas.
- Fases fora da lista do `README.md` (`merge`, `contracts`, `deploy`) e detetores com dois nomes (`ai`, `ai-self-review`).
- Definição de "defeito" e de "*finding* aceite" diferente entre membros.
