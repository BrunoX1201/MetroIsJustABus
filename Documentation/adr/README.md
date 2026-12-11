# Architecture Decision Records (ADR)

Um **ADR** é um documento curto (cerca de uma página) que regista **uma** decisão de arquitetura: o contexto, a decisão, as alternativas rejeitadas e as consequências. Serve para que quem leia o código mais tarde (a equipa, o professor, um agente de IA) perceba porque é que está assim e não "corrija" uma escolha deliberada.

O projeto já se comprometeu a tê-los:

- **Princípio 21** (`.ai/steering/principles.md`): as decisões de arquitetura registam-se como ADR **antes da implementação**, e um agente não toma decisões de arquitetura que não estejam documentadas.
- **`Documentation/Requirements.md` §8.3** (entregue na M1): as decisões D-01 a D-08 "serão detalhadas em ADRs antes da implementação". A §8.2 já tem, para cada uma, a alternativa considerada, a razão e o custo aceite: é o ponto de partida de cada ADR.

## ADR ou DD?

| Se a decisão… | Regista-se em |
|---|---|
| afeta **só uma funcionalidade** (ex.: formato de um campo, uma tabela interna, uma biblioteca usada num módulo) | `DD-nn` no `design.md` dessa spec |
| afeta **vários serviços ou funcionalidades**, um contrato entre serviços, a infraestrutura, ou **contraria o *steering*** | ADR aqui |
| é uma **regra de negócio** (preços, validades, quem é notificado) | `duvidas.md` (`DV-nn`) e o `requirements.md` da spec; não é ADR |

Uma decisão `DV-nn` que mude a arquitetura (ex.: DV-05) leva também ADR. Se tiveres dúvidas, pergunta no grupo: um ADR a mais custa 20 minutos; uma decisão por registar custa uma discussão na defesa.

## Como escrever um

1. **Escolhe o ADR** na tabela "ADRs em falta" abaixo, ou acrescenta uma linha nova com o próximo número livre (no mesmo PR).
2. **Confirma que não depende de uma dúvida por decidir.** Se a coluna "Depende de" tiver um `DV-nn` ainda "por decidir" em `duvidas.md`, espera.
3. **Branch:** `docs/adr-NNNN-<tema>` (ex.: `docs/adr-0001-validation-call`).
4. **Usa o prompt ADR** de `Documentation/plans/2026-12-05-fluxo-spec-agente.md` (secção "Prompt ADR"), trocando só `{ADR}` pelo número. O agente lê as fontes, mostra-te o contexto, a decisão e as alternativas, e só escreve depois de confirmares. Também podes escrever à mão a partir de [`0000-template.md`](0000-template.md).
5. **Ficheiro:** `Documentation/adr/NNNN-<titulo-em-kebab-case>.md`, em **inglês** (convenções). Número com 4 dígitos, sem saltos.
6. **Mesmo PR:** se o ADR cria uma exceção ao *steering*, acrescenta ao princípio ou convenção afetada uma frase com a referência ao ADR (ex.: "salvo onde um NFR defina outra política; ver ADR-0001"). Atualiza também o estado na tabela abaixo.
7. **Commit e PR:** `docs(adr): add ADR-NNNN <título>`, com a linha em `Documentation/evidence/ai-sessions.csv` se usaste IA. O PR abre já com `Status: Accepted`: **a aprovação do PR é a aceitação da decisão**. Se o revisor discordar, discute-se no PR antes do merge.

**Regras:**

- Um ADR com merge não se reescreve. Se a decisão mudar, escreve-se um ADR novo que o substitui, e no antigo muda-se só a linha `Status` para `Superseded by ADR-nnnn`.
- Um ADR cita as fontes por ID (`D-nn`, `FR-n`, `NFR-n`, `DV-nn`, `DD-nn`) e não inventa requisitos nem números.
- A secção "Verification" diz que teste, AC ou verificação do CI mostra que a decisão é cumprida. Uma decisão que não se consegue verificar provavelmente está mal escrita.
- Uma decisão já implementada (ex.: o monorepositório) regista-se na mesma, dizendo no contexto que é um registo posterior. Não se finge que foi escrita antes.

## ADRs em falta

Números já atribuídos, para que pessoas a trabalhar em paralelo não escolham o mesmo. Os donos são sugestões que seguem a divisão das funcionalidades (DV-06): quem é dono da funcionalidade que mais depende da decisão escreve o ADR. "Escrever antes de" é o último momento útil: a primeira tarefa de código que dependa da decisão.

| ADR | Decisão | Origem | Dono (sugestão) | Depende de | Escrever antes de | Estado |
|---|---|---|---|---|---|---|
| 0001 | A chamada validation-service → Core faz uma tentativa com prazo de 3 s, sem *retry* automático com outra chave e sem *circuit breaker*; quem repete é o cliente de validação, com a mesma chave. Exceção ao princípio 10. | NFR-2; princípio 10; análise E-3 | João | DV-05 | 1.ª tarefa de código de `ticket-validation` | aceite ([ADR-0001](0001-validation-service-core-call.md)) |
| 0002 | Monorepositório com web e três backends implantáveis separadamente. | D-01 | Gonçalo | — | — (já implementado: registo posterior) | por escrever |
| 0003 | HTTP/JSON para consultas e decisões de validação; RabbitMQ para notificações e projeções. | D-02 | Miguel | — | 1.ª tarefa de mensageria (`@metro/shared/events`) | aceite ([ADR-0003](0003-http-for-requests-rabbitmq-for-events.md)) |
| 0004 | Dados privados por serviço; a autoridade sobre validação e consumo de direitos fica no Core, na mesma transação. | D-03; FR-13, FR-14; NFR-4 | João | — | 1.ª tarefa de código de `ticket-validation` | aceite ([ADR-0004](0004-private-data-and-validation-authority.md)) |
| 0005 | *Outbox* transacional no Core, *relay* e consumidores idempotentes. | D-04; NFR-3, NFR-4 | Miguel | — | Tarefa do *outbox* em `disruptions` | aceite ([ADR-0005](0005-transactional-outbox-and-idempotent-consumers.md)) |
| 0006 | Horários e condições dos bilhetes versionados; as perturbações sobrepõem-se ao plano sem o apagar. | D-05; FR-4, FR-23; NFR-7 | David (com Miguel) | DV-03 | Migrações do modelo de rede em `network-consultation` | aceite ([ADR-0006](0006-versioned-schedules-and-operational-overlays.md)) ([PR #20](https://github.com/BrunoX1201/MetroIsJustABus/pull/20)) |
| 0007 | Pagamento e validador simulados. | D-06; FR-10, FR-12 | Bruno | DV-07 (decidida a 7/12) | TASK-TP-08 (o pagamento faz parte da compra) e TASK-VAL-07 | em PR ([ADR-0007](0007-simulated-payment-and-validators.md)) |
| 0008 | Notificações fora do caminho crítico de consulta e validação. | D-07; NFR-1 | Miguel | — | 1.ª tarefa de código de `notifications` | aceite ([ADR-0008](0008-notifications-outside-the-critical-path.md)) |
| 0009 | Chaves de idempotência ligadas ao *payload* e garantidas por restrições únicas: repetir devolve o original; a mesma chave com dados diferentes é conflito. | D-08; FR-11, FR-14, FR-21 | Bruno | — | TASK-TP-08, TASK-VAL-05, TASK-DIS-09/10, TASK-NOT-06 | em PR ([ADR-0009](0009-payload-bound-idempotency-keys-with-unique-constraints.md)) |
| 0010 | Como correm as migrações em produção com *blue-green*: quem as executa, como se garante uma única execução e como se verifica o *rollback* para a versão anterior. Restrição já fixada: migrações sempre compatíveis com a versão anterior. | Plano de deployment; `ticket-purchase` DD-04 e R-09 | Gonçalo | — | Primeiro deploy *blue-green* em produção | aceite ([ADR-0010](0010-production-migrations-blue-green.md)) |
| 0011 | Formato e fronteira de confiança do `traceId`; propagação HTTP/eventos, bloqueio público da monitorização e topologia de scrape das duas cores com indicação da cor ativa. | `observability` FD-01/03, DD-01/03/04; NFR-6/8 | Gonçalo | Revisão humana de `observability/tasks.md` e FD/DD (PR #53) | TASK-OBS-02, antes do código de observabilidade | aceite (PR #55; [ADR-0011](0011-trace-correlation-and-blue-green-monitoring.md)) |
| 0012 | Registo das rotas com recusa por omissão em todos os backends (`createRouter()` de `@metro/shared/auth` e regra do ESLint) e formato de erro Problem Details partilhado (`@metro/shared/problem`, com o prefixo público de cada serviço). | `accounts-access` DD-03, DD-06, FD-09, R-03/R-04/R-08; contrato `auth-token.md` §3; princípio 15 | Bruno | — | TASK-ACC-04 | aceite (PR #57; [ADR-0012](0012-default-deny-routing-and-shared-problem-details.md)) |
| 0013 | O registo de contas não usa `Idempotency-Key`: o email único é a chave natural e repetir dá `409`, sem segunda conta. Exceção ao princípio 7 e às convenções (*HTTP routes*); acrescenta a referência ao ADR nos dois. | `accounts-access` FD-03, R-07; princípios 7 e 11; D-08 | Bruno | — | TASK-ACC-09 | em PR ([ADR-0013](0013-account-registration-without-idempotency-key.md)) |
| 0014 | Um único dono de workers de eventos por cor durante blue-green simultâneo. Os números 0012 e 0013 estão reservados no PR #49. | Plano de deployment; PR #48; D-04, NFR-1/3/8 | Gonçalo, com Miguel | — | TASK-DIS-07 e TASK-NOT-09 em produção | em PR ([ADR-0014](0014-single-active-background-worker-color.md)) |
| 0015 | Coordenação transacional das escritas de materialização NET e publicação STF por horário lógico no Core. | D-05; ADR-0006/0009; NET TASK-NET-18/22; STF DD-01/03; princípio 21 | David | ADR-0006 e ADR-0009 | TASK-NET-18 e TASK-STF-04 | redigido, aprovação do PR pendente ([ADR-0015](0015-transaction-scoped-coordination-for-network-schedule-writes.md)) |

O 0003 e o 0008 tocam no mesmo tema (D-02 e D-07); ficam separados para manter a correspondência um a um com a §8.3 do `Requirements.md`, e podem ser curtos.

Valores de "Estado": `por escrever` · `em PR` (com ligação) · `aceite` (com ligação ao ficheiro) · `substituído por ADR-nnnn`.
