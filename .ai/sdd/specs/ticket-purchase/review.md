# Revisão da especificação — Aquisição de bilhetes (`ticket-purchase`)

**Data:** 2026-11-24 (PL6, Parte 5).
**Artefactos revistos:**

- `requirements.md`, `design.md` e `tasks.md` desta pasta;
- `.ai/steering/*.md`;
- enunciado v1.1 (pp. 7–9);
- `Documentation/Requirements.md`.

> **Importante para a equipa:** os artefactos e esta revisão foram redigidos com assistência de IA (ver §5). Os findings marcados "IA" foram identificados pelo assistente. As decisões marcadas **"Equipa (confirmada)"** foram registadas na sessão original ou na revisão do Copilot. As decisões da TP-01 registadas na revisão de 5 de dezembro constam da tabela abaixo. Acrescentem também os findings que vocês próprios encontrarem ao rever, com "Humano" na coluna "Identificado por".

## 1. Findings e decisões

| # | Finding | Identificado por | Decisão | Justificação |
|---|---|---|---|---|
| R-01 | O `tech-stack.md` indicava NestJS, Vitest, Node 22, PostgreSQL 16 e RabbitMQ 3.13. O código usa Express 5, `node:test`, Node 24, `postgres:17` e `rabbitmq:4`. Um agente que seguisse o *steering* geraria código incompatível com o repositório. | IA | **Aceitar** — Equipa (confirmada) | O *steering* foi alinhado com o código (rev. 1.1), com o estado "In use"/"Planned" em cada tecnologia. O `design.md` assume Express. |
| R-02 | O `product.md` fixava estados de bilhete (active/used up/expired), regra que não está no enunciado e que contradiz Q-02 (em aberto). | IA | **Aceitar** — Equipa (confirmada) | Removida do `product.md`. FD-02 limita-se a `issued`; o ciclo de vida fica para a validação. |
| R-03 | O `conventions.md` exige o prefixo `/api/v1`, mas o Nginx e o Vite retiram `/api`. Montar `/api/v1` no Express daria `404` através do proxy. | IA | **Aceitar** | As convenções passam a dizer que o cliente usa `/api/v1/…` e o backend monta `/v1/…`. O `design.md` §3 segue isto. |
| R-04 | A compra exige uma identidade autenticada e FR-18 (contas e login) ainda está por implementar. | IA | **Aceitar FD-04** para o PL7 | O `core-api` verifica JWTs interinos e os testes geram tokens para identidades fictícias. O frontend continua dependente de FR-18. |
| R-05 | No primeiro rascunho do `design.md`, o tipo era validado **antes** de procurar a chave de idempotência. Uma repetição depois de o tipo sair de venda devolveria `422` em vez do resultado original, o que viola REQ-TP-04 e FD-07. | IA (auto-revisão do rascunho) | **Aceitar** | O fluxo foi reordenado: (1) procurar a chave, (2) transação. Acrescentou-se AC-14 para o cobrir. |
| R-06 | O rascunho do `design.md` respondia `401` a um token válido com outro papel. As convenções definem `403` para esse caso. | IA (auto-revisão) | **Aceitar** | Corrigido em REQ-TP-08, `design.md` §3/§6 e TASK-TP-06. |
| R-07 | AMB-1 deixa em aberto se a deduplicação se aplica a um pedido repetido ou a todas as compras do mesmo bilhete. | IA | **Aceitar FD-05** | A chave identifica uma operação de um passageiro. Uma chave nova permite-lhe comprar outro bilhete do mesmo tipo. AC-05 e AC-13 verificam este âmbito. |
| R-08 | "*conditions of use*" (S-2) não tem significado operacional definido. Um critério como "o bilhete respeita as condições de uso" seria impossível de testar. | IA | **Adiar** | Nesta funcionalidade fica apenas texto descritivo; as regras executáveis pertencem a Q-02 e à validação. Fechado a 7/12: as regras são as da DV-01 e aplicam-se em `ticket-validation`. |
| R-09 | DD-04 (migrações no arranque) é incompatível com o *blue-green* planeado em produção, porque as duas cores executariam migrações. | IA | **Adiar** | Aceitável em dev/CI. Rever ao especificar o deployment de produção; as migrações devem ser *backward compatible* (convenções). A 7/12 passou para o ADR-0010 (migrações com *blue-green*), segundo a nota da DV-14. |
| R-10 | Inicialmente ponderou-se publicar `ticket.purchased` através do *outbox* (princípio 6), mas nenhum requisito desta funcionalidade precisa de um consumidor. | IA | **Rejeitar** a introdução agora (DD-05) | O PL6 pede que não se acrescentem componentes desnecessários. Volta a ser considerado com a ocupação e as notificações. |
| R-20 | A proposta D-Q02 calculava o `expired` só na validação. A carteira mostraria como `active` um passe já caducado até alguém o tentar validar. | IA (Claude, análise das dúvidas no PR #15, 6/12) | **Aceitar** — Equipa (DV-01) | FD-09, REQ-TP-12 e AC-16: `expires_at` gravado na ativação e `expired` calculado na leitura, sem o gravar (decisão de Bruno Sampaio, 7/12). |
| R-24 | A spec dizia que as transições do bilhete "pertencem a `ticket-validation`", mas o contrato do bilhete põe a escrita na tabela só no módulo `tickets`. Faltava dizer quem implementa `consumeForValidation` e com que regras. | IA (Claude, contrato `tickets.md`, 8/12) | **Aceitar** — Bruno Sampaio (DV-19, provisória) | FD-10, REQ-TP-13, AC-17, AC-18 e TASK-TP-16. A DV-19 está em discussão no PR #24; se a equipa escolher a opção B, isto passa para `ticket-validation`. |

### Decisões da TP-01 registadas em 5 de dezembro de 2026

| ID | Decisão | Âmbito |
|---|---|---|
| FD-04 | **Aceitar** — Gonçalo Silva | JWT interino para testar a compra e a carteira pela API com identidades de teste. Os testes emitem os tokens. O login e a integração no browser ficam em FR-18 e TP-14. |
| FD-05 | **Aceitar** — Gonçalo Silva | A chave é única por passageiro. A mesma chave e os mesmos dados devolvem a resposta original. Com dados diferentes, a mesma chave devolve `409`. Uma nova chave permite uma nova compra. |

A 5 de dezembro, a TP-01 ficou parcialmente concluída. Ficou concluída a 7 de dezembro (tabela seguinte).

### Decisões da TP-01 registadas em 7 de dezembro de 2026 (DV-14)

A equipa aceitou as decisões restantes no PR #15 (`Documentation/plans/duvidas.md`, DV-14). Votos: Bruno (comentário) e Miguel; João, Gonçalo e David sem resposta, que pela regra do prazo contam como concordância com a recomendação.

| ID | Decisão | Âmbito |
|---|---|---|
| FD-01 | **Aceitar** — Equipa (DV-14) | Uma aquisição emite exatamente um bilhete. |
| FD-02 | **Aceitar** — Equipa (DV-14) | O bilhete nasce `issued`. Fica como está porque a DV-01 escolheu a opção A. |
| FD-03 | **Aceitar** — Equipa (DV-14) | Catálogo inicial por migração (200, 550 e 3000 cêntimos, EUR). Fica como está pela DV-01; acrescentou-se só que a duração dos passes conta a partir da 1.ª validação. |
| FD-06 | **Aceitar** — Equipa (DV-14) | Pagamento simulado, sempre aprovado, sem dados de pagamento (DV-07). |
| FD-07 | **Aceitar** — Equipa (DV-14) | A repetição devolve `201` e o mesmo corpo, com `Idempotency-Replayed: true`. |
| FD-08 | **Aceitar** — Equipa (DV-14) | `Idempotency-Key` com 8–128 caracteres `[A-Za-z0-9_-]`. |
| FD-09 | **Aceitar** — Bruno Sampaio (DV-01) | `expired` calculado na leitura e nunca gravado. Decisão nova de 7/12; fica confirmada pela aprovação do PR que a introduz. |
| FD-10 | **Aceitar** — Bruno Sampaio (DV-19, provisória) | Transições do bilhete só em `consumeForValidation`, no módulo `tickets`. Decisão de 8/12, em discussão no PR #24; fica confirmada pela aprovação do PR que a introduz e pelo fecho da DV-19. |
| DD-01 a DD-03, DD-05 a DD-07 | **Aceitar** — Equipa (DV-14) | Ver `design.md` §5. |
| DD-04 | **Aceitar** — Equipa (DV-14), com nota | Válida em dev/CI. Em produção com *blue-green*, as duas versões partilham a base de dados: as migrações têm de ser compatíveis com a versão anterior (*expand/contract*), e o modo de execução fica no ADR-0010. |

## 2. Matriz de rastreabilidade

| Fonte no enunciado ou decisão documentada | Requisito | Elemento de design | Tarefa | Critério de aceitação (resultado observável) |
|---|---|---|---|---|
| S-1, S-2; A-01; FR-9 | REQ-TP-01 | `GET /v1/ticket-types`; `ticket_types` | TP-02, TP-04, TP-07 | AC-01: `200` com 3 tipos, preço em cêntimos e EUR |
| S-3; A-01, A-05; FD-01, FD-06; FR-10 | REQ-TP-02 | `POST /v1/ticket-purchases`; transação §4 | TP-02, TP-08 | AC-02: `201`, bilhete `issued`, 1 aquisição `simulated`; AC-05: 2.ª chave → 2.º bilhete |
| D-05, NFR-7 | REQ-TP-03 | Cópia em `tickets`; DD-01 | TP-04, TP-12 | AC-11: bilhete mantém v1/200 após o tipo passar a v2/250 |
| S-5, S-6; D-08; FR-11; FD-05, FD-07, FD-08 | REQ-TP-04 | `UNIQUE (passenger_id, idempotency_key)`; `response_body`; passo (1) | TP-05, TP-08 | AC-03: mesmo corpo JSON + `Idempotency-Replayed`; AC-07: `400`; AC-13: chave por passageiro; AC-14: repetição após saída de venda |
| D-08 | REQ-TP-05 | Comparação de `request_hash` | TP-08 | AC-04: `409 idempotency-key-reused`, continua 1 bilhete |
| S-6; NFR-3, NFR-4 | REQ-TP-06 | `INSERT … ON CONFLICT DO NOTHING` + nova leitura | TP-10 | AC-06: 2 pedidos em paralelo → o mesmo `ticket.id`, 1 bilhete |
| S-3; FR-18 (I) | REQ-TP-07 | `GET /v1/me/tickets[/id]`; DD-02 | TP-09 | AC-10: `P2` vê a lista vazia e `404` no bilhete de `P1` |
| Convenções (códigos, Problem Details); FD-04 | REQ-TP-08 | `requirePassenger`; `zod` strict; `http/problem.ts` | TP-06, TP-08 | AC-07 `400`; AC-08 `401`; AC-15 `403`; AC-09 `422`; 0 bilhetes |
| S-5; NFR-3/4; princípios 10, 11 | REQ-TP-09 | `withTransaction`; mapeamento de erros de ligação → `503`; *timeouts* | TP-03, TP-11 | AC-12: `503` + `Retry-After`; depois da recuperação, 1 bilhete |
| S-7; FR-23; NFR-5, NFR-6 | REQ-TP-10 | `ticket_purchases` sem eliminação; logs JSON sem token | TP-04, TP-08 | AC-02 (linha de aquisição com instante UTC); inspeção dos logs no `validation.md` |
| S-3; aplicação web (p. 8) | REQ-TP-11 | Vista "Bilhetes" | TP-14 (bloqueada) | — (bloqueado por OQ-5) |
| DV-01, DV-02; FR-10; FD-09 | REQ-TP-12 | `tickets.status`, `activated_at`, `expires_at`; estado efetivo calculado na leitura (§3) | TP-04, TP-05, TP-09 | AC-16: o passe caducado aparece `expired` e a base de dados continua `active` |
| DV-01, DV-02, DV-19; FR-13; FD-10 | REQ-TP-13 | `ticketsService.consumeForValidation`; contrato `tickets.md` §3 | TP-04, TP-05, TP-16 | AC-17: regras de aceitação e recusa; AC-18: duas validações simultâneas → uma aceite |

**Verificação feita:**

- todos os REQ-TP têm uma fonte no enunciado ou uma decisão documentada;
- todos são cobertos por elementos de design e por pelo menos uma tarefa de implementação e uma de validação;
- a exceção é REQ-TP-11, que está explicitamente bloqueado.

Não foram encontrados elementos de design sem requisito ou decisão que os justifique. As DD-04 e DD-06 servem a infraestrutura de teste e deployment.

## 3. Desafio de testabilidade — REQ-TP-04

Pedido feito ao assistente: *"Deriva três cenários de teste de aceitação para REQ-TP-04 sem introduzir regras de negócio novas. Se não for possível determinar o resultado esperado, assinala-o."*

| # | Cenário | Resultado esperado | Determinável? |
|---|---|---|---|
| T1 | `P1` compra com `K1`; a resposta perde-se; `P1` repete exatamente o mesmo pedido. | `201`, o mesmo `purchaseId`/`ticket.id`, `Idempotency-Replayed: true`; 1 bilhete. | Sim (REQ-TP-04 + FD-07) |
| T2 | `P1` envia um pedido sem `Idempotency-Key`. | `400`; 0 bilhetes. | Sim (REQ-TP-04 + convenções) |
| T3 | `P1` compra com `K1`; o tipo sai de venda; `P1` repete com `K1`. | — | **Não determinável no primeiro rascunho.** REQ-TP-04 (repetição = resultado original) e REQ-TP-08 (tipo fora de venda → `422`) entravam em conflito. **Clarificação:** a repetição tem prioridade (R-05), e passa a ser AC-14: `201` com o bilhete original. |

Conclusão: com a clarificação, REQ-TP-04 é testável. O desafio revelou uma ambiguidade real (R-05) que obrigou a corrigir o design.

## 4. Impacto da qualidade do *input*

O PL6 (Parte 2) propõe comparar a especificação gerada a partir de uma descrição pobre com a gerada a partir de uma descrição melhorada. **Esse exercício não foi feito nesta sessão** e não se apresentam resultados inventados. Sugestão para o fazerem na aula:

1. Dar ao assistente só "*o passageiro compra bilhetes*".
2. Comparar o resultado com `requirements.md`: idempotência, âmbito por passageiro, pagamento real vs simulado, regras inventadas.
3. Registar as diferenças aqui.

## 5. Registo de uso de IA

| Campo | Registo |
|---|---|
| Ferramenta / modelo | Claude (Anthropic), Claude Opus 5.5, na app Claude, com acesso aos PDFs do projeto e ao repositório (primeiro só leitura; depois push autorizado para o PR). Registo completo: `Documentation/evidence/sessions/2026-11-24-pl6-ticket-purchase.md`. |
| Instrução representativa | "*Analisa todo o teu contexto… Verifica a integridade do projeto e coerência entre ficheiros. Faz ou indica os passos para realizar o PL6.*" Seguiram-se as escolhas da equipa: funcionalidade = compra de bilhete; *steering* segue o código; corrigir `streering`, docs e `product.md`. |
| O que a IA produziu | Relatório de coerência do repositório; correções ao *steering*, ao README e aos `Requirements.md`; os rascunhos de `requirements.md`, `design.md`, `tasks.md` e `review.md`. |
| Verificações executadas pela IA | `npm ci`, `npm run lint`, `typecheck`, `test` (6/6) e `build` no *commit* `6f49046`. `diff` do texto do enunciado v1.0 vs v1.1 (única diferença: a linha sobre os VMs do DEI). Confirmação das páginas citadas em S-1 a S-8 com `pdftotext`. |
| Correções resultantes da revisão | R-05 e R-06 foram corrigidos depois da auto-revisão do rascunho. |
| Decisões humanas | Escolha da funcionalidade; alinhar o *steering* com o código (R-01); remover as regras inventadas do `product.md` (R-02). O estado atual da TASK-TP-01 está registado na §1. |

## 6. Revisão automática do Copilot no PR #1

**Data:** 2026-11-24 (review) e 2026-12-04 (decisões e correções). A primeira review falhou por falta de quota; a segunda, em modo "Lite", deixou 6 comentários. Cada comentário foi verificado contra o repositório antes de se decidir.

| # | Finding | Identificado por | Decisão | Justificação |
|---|---|---|---|---|
| R-11 | `design.md` §7 propunha `AUTH_JWT_SECRET=${AUTH_JWT_SECRET:-dev-only-insecure-secret}`. O `deploy-development` implanta a VM a partir do `compose.yaml`, por isso um segredo esquecido deixaria um segredo público a aceitar tokens forjados. Contradiz também TASK-TP-03 (falhar se faltar configuração). | Copilot | **Aceitar** — Equipa (confirmada) | Sem valor por omissão (`${AUTH_JWT_SECRET:?…}`); `.env` local, segredo aleatório por execução no `container-smoke` e `secrets.AUTH_JWT_SECRET` no deploy. `design.md` §6/§7 e TASK-TP-13 atualizados. |
| R-12 | `scripts/evidence/export-ci-runs.sh` redirecionava diretamente para `runs.csv`; uma falha do `gh` ou do `jq` deixava o ficheiro só com o cabeçalho. | Copilot | **Aceitar** — Equipa (confirmada) | Escreve para um ficheiro temporário e só o move para o lugar se tudo correr bem. |
| R-13 | `tickets.test.ts` estava classificado como unitário, mas usava o repositório real numa BD de teste. | Copilot | **Aceitar parcialmente** — Equipa (confirmada) | O nome estava errado; a sugestão alternativa de usar um repositório mockado foi **rejeitada**, porque contraria DD-06 e o princípio 19 (os mocks não validam transações, `UNIQUE` nem concorrência). Passou a haver `tickets.test.ts` (lógica pura) e `test/integration/tickets.service.integration.test.ts` (BD real). |
| R-14 | `design.md` dizia que o ficheiro de aceitação cobria AC-01..AC-13, mas TASK-TP-05 inclui AC-14 (regressão de R-05). | Copilot | **Aceitar** — Equipa (confirmada) | Âmbito do ficheiro alinhado com TASK-TP-05 (AC-01..AC-15), com nota sobre AC-06/11/12 (TP-10..TP-12). |
| R-15 | REQ-TP-08 exige `403` para um papel diferente de `passenger`, mas nenhum AC o verificava; TASK-TP-06 só exigia "AC-08 passa" (casos `401`). | Copilot | **Aceitar** — Equipa (confirmada) | Novo AC-15 (`403`, 0 bilhetes); TASK-TP-05, TASK-TP-06 e a matriz §2 atualizadas. |
| R-16 | `effort_min` vazio na sessão S-20261124-01 de `ai-sessions.csv`. | Copilot | **Aceitar** — Equipa (confirmada) | Valor indicado pelo Bruno (90 min). A IA não estima esforço humano. |

Correções aplicadas com assistência do Claude (Claude Opus 5.5), a pedido do Bruno; as respostas a cada comentário estão nas *threads* do PR #1.

## 7. Revisão independente do PR #1

| # | Finding | Identificado por | Tratamento |
|---|---|---|---|
| R-17 | AC-02 exige consultar o bilhete na carteira. O alvo mínimo terminava em TP-08, antes da listagem de TP-09, e deixava a verificação da concorrência para depois. | Codex (IA) | O alvo mínimo inclui a listagem e AC-06. As tarefas indicam em que ponto cada cenário pode passar e ligam a demonstração ao CI. |
| R-18 | A configuração proposta tinha um segredo obrigatório no Compose, mas omitia `verify-published-images`, que também usa esse ficheiro antes do deploy. | Codex (IA) | O design e TP-13 passam a prever um segredo efémero em cada job que testa a stack. A validação após integração cobre as imagens publicadas e o deploy de desenvolvimento. |
| R-19 | Os cenários usavam abreviaturas de chaves que, como valores literais, seriam rejeitadas por FD-08. AC-03 só comparava identificadores, embora FD-07 exija o mesmo corpo. | Codex (IA) | Foram acrescentados exemplos de chaves válidas e a comparação do corpo JSON completo. |

As decisões sobre FD-04 e FD-05 estão registadas na §1. As correções desta secção atualizam a especificação e o plano de validação para o PL7.
