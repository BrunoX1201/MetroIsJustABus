# Relatório final: secções do Miguel (rascunho)

> **Rascunho de 2026-12-11** (sessão S-20261211-M06), para juntar ao relatório da equipa. A divisão das secções segue `Documentation/plans/2026-12-05-plano-equipa.md` ("Relatório final"). Não encontrei no repositório um ficheiro do relatório nem um formato combinado, por isso as secções ficam aqui, em Markdown, com a numeração do enunciado por fixar.
>
> Marcas usadas: **[David]** = parte que o David escreve ou completa; **[a rever: nome]** = decisão tomada sem essa pessoa (indisponível até 12/12), que ela deve confirmar; **[Gonçalo]**, **[Bruno]**, **[João]** = parte que essa pessoa preenche.
>
> Estado da implementação conferido a 11/12 às 11:30 UTC com `gh pr list`, `git log origin/main` (`7cbd7ec`) e `gh run list` (sessão S-20261211-M14); ver §2.7.

---

## 1. Análise de problema e requisitos (parte de perturbações e notificações)

**[David]** Introdução comum: o domínio da rede (linhas, paragens, horários recorrentes, viagens concretas), o *seed* com a rede real do Metrobus (DV-11) e as correções à M1 do lado da rede (D-Qxx). Esta parte trata só das funcionalidades `disruptions` (DIS) e `notifications` (NOT).

### 1.1. O que o enunciado pede

O enunciado pede três coisas que se ligam (B1, pp. 7–8):

- o pessoal regista atrasos, cancelamentos, desvios e outras perturbações, e identifica linhas, paragens, viagens ou períodos afetados (FR-6, FR-7);
- as consultas dos passageiros refletem as alterações conhecidas, incluindo quando uma perturbação muda ou acaba (FR-4, FR-8);
- os passageiros subscrevem linhas, paragens ou viagens, controlam as preferências e são avisados das alterações relevantes, **sem duplicados quando há *retries*** (FR-19, FR-20, FR-21), numa capacidade de notificação com **fronteira de aplicação independente** cuja falha não impede as consultas nem as outras funções (NFR-1, p. 8).

FR-20 é *Should*; os outros são *Must*.

### 1.2. Lacunas e como foram tratadas

A análise (prompt 1 de cada spec, revista por mim) encontrou 11 ambiguidades em DIS e 10 em NOT. As que mudaram o desenho:

| Lacuna | Decisão | Onde |
|---|---|---|
| Uma perturbação numa "viagem" afeta um dia ou todos? As viagens do *seed* derivam de um horário que se repete. | O alvo é o **horário recorrente**; o intervalo `[startsAt, min(endsAt, endedAt))` escolhe as ocorrências pela hora de partida. Uma perturbação sem fim é um alvo só, e não uma lista de datas. | DIS FD-02; discussão com o David no PR #20; ADR-0006 |
| Que alvos fazem sentido para cada tipo? O que é "encerramento"? | Atraso, cancelamento e desvio → linhas e/ou viagens; encerramento → paragens. | DIS FD-01 |
| Como se mostra uma viagem com várias perturbações? | Um só estado, o de maior precedência (`scheduled` < `delayed` < `diverted` < `cancelled`, DV-03). | DIS FD-03 |
| O que acontece quando o fim previsto passa sem ação do pessoal? | O estado é **calculado** a partir do instante (`scheduled`, `active`, `expired`, `ended`), não guardado. | DIS FD-04, FD-06 |
| Alteração e fim também precisam de identificador de operação? E alterações concorrentes? | `Idempotency-Key` nas três operações; concorrência otimista com `expectedVersion` (`409`). | DIS FD-07, DD-02, DD-03 |
| Uma subscrição de viagem é de um dia ou do horário? | Do horário recorrente, como na DIS FD-02. | NOT FD-03 |
| O serviço de notificações não chama o Core: como valida o alvo? | Não valida; guarda `targetType` + UUID. | NOT FD-02; ADR-0008 |
| Quem deixou de ser afetado por uma alteração é avisado? | Não: segue-se a DV-09 à letra (só `affected`). Decisão da equipa a 10/12. | NOT FD-06 |
| Contam as subscrições do momento do evento ou do processamento? | Do processamento (é o único estado que o serviço conhece depois de uma falha). | NOT FD-07 |
| O que fazer a um evento inválido ou com a base em baixo? | Inválido → *dead-letter*; base em baixo → *retry* sem limite. | NOT FD-10 |

### 1.3. Decisões da equipa usadas

DV-03 (precedência dos efeitos e o que guarda um desvio), DV-08 (caixa de notificações na web; entregue = notificação gravada; 4 preferências globais, uma por tipo de perturbação; email só como extra), DV-09 (eventos `disruption.registered`, `.updated`, `.ended`; destinatários pelo `affected`), DV-11 (rede real) e DV-12 (retenção) vêm de `Documentation/plans/duvidas.md`. As FD de cada spec foram confirmadas por mim como dono e pelo revisor no `review.md`.

### 1.4. O que ficou fora ou em aberto

- Uma viagem cancelada aceita validações? (DIS OQ-1, decidida pelo `ticket-validation` no PR #45: aceita; fechada na spec DIS no PR #77.)
- Representação dos efeitos nas listas de viagens por linha e por paragem (REQ-DIS-16, *Should*). Fiz a escolha sem o David (a mesma `effectiveView` por item, com `expectedAt` só em `delayed`; NET OQ-9). **[a rever: David]**
- Aviso a quem deixou de ser afetado (TASK-NOT-15, *Could*) e "marcar como lida" (*Could*).

**[David]** Rastreabilidade FR → REQ das duas specs: está nas matrizes dos `review.md` (o Bruno junta-as na secção de rastreabilidade).

---

## 2. Desenho: interação assíncrona

### 2.1. Porque há uma interação assíncrona e onde

O enunciado pede comunicação síncrona **e** assíncrona, justificadas (pp. 8–9). Usamos HTTP/JSON quando quem chama precisa da resposta para continuar (a web, a validação → Core) e eventos em RabbitMQ quando outros componentes reagem a uma mudança sem que o produtor espere por eles (**ADR-0003**). No sistema, a interação assíncrona é uma só: o **Core publica as mudanças de perturbações e o `notification-service` consome-as**. O Core nunca chama o serviço de notificações, e este nunca chama o Core (**ADR-0008**).

```mermaid
sequenceDiagram
  participant W as Web (pessoal)
  participant C as core-api
  participant DB as metro_core
  participant X as RabbitMQ metro.events
  participant N as notification-service
  participant NDB as metro_notifications
  W->>C: POST /v1/disruptions (Idempotency-Key)
  C->>DB: BEGIN; perturbação + auditoria + outbox_events; COMMIT
  C-->>W: 201 (não espera pelas notificações)
  loop relay (1 s)
    C->>DB: SELECT … FOR UPDATE SKIP LOCKED
    C->>X: publish (confirm), routing key = eventType
    C->>DB: published_at = now()
  end
  X->>N: mensagem (prefetch 1)
  N->>NDB: BEGIN; lock por disruptionId; dedup; versão; notificações; processed_events; COMMIT
  N->>X: ack
```

### 2.2. *Outbox* transacional (ADR-0005)

Escrever na base e publicar no RabbitMQ são dois sistemas. Publicar antes do *commit* pode anunciar uma mudança que depois é desfeita; publicar depois perde o evento se o processo parar entre os dois passos. Por isso:

- o evento é escrito na tabela `outbox_events` **na mesma transação** que a perturbação e a sua linha de auditoria;
- um *relay* dentro do `core-api` lê as linhas pendentes com `FOR UPDATE SKIP LOCKED`, publica num canal com *publisher confirms* e só marca `published_at` depois da confirmação;
- a entrega é **pelo menos uma vez**: pode haver duplicados, nunca perdas nem eventos "fantasma".

Alternativas rejeitadas: publicar depois do *commit* (perde eventos, NFR-4), publicar dentro da transação (eventos de mudanças desfeitas), 2PC (o RabbitMQ não entra em XA), CDC com Debezium (infraestrutura nova), *relay* como serviço à parte (mais uma imagem e um job sem volume que o justifique), `LISTEN/NOTIFY` (perde notificações sem ouvinte, continua a precisar da tabela).

Com o blue-green simultâneo do PR #48, as duas cores do `core-api` ficavam a correr. O `SKIP LOCKED` evita que publiquem a mesma linha, mas não evita que uma versão antiga continue a tratar eventos novos. O **ADR-0014** (Gonçalo) resolve isso: o trabalho em segundo plano corre só numa cor, com `WORKERS=on|off`. Em produção está `off` até haver contentores de *worker* e a passagem entre cores no *script* de deploy.

### 2.3. RabbitMQ e o contrato do evento

- Um *exchange* durável do tipo *topic*, `metro.events`; *routing key* = `eventType`; mensagens persistentes com `messageId = eventId`.
- Envelope comum (`conventions.md`): `eventId` (UUID v7), `eventType`, `schemaVersion`, `occurredAt` (UTC), `producer`, `correlationId`, `payload`.
- Um JSON Schema por tipo e versão em `backend/contracts/events/` (contratos primeiro, princípio 4), com exemplos que os testes validam.
- O `payload` traz `affected` **já expandido** (`lineIds`, `stopIds`, `tripIds`), para o consumidor encontrar subscrições sem perguntar nada ao Core, e etiquetas de apresentação (código da linha, nome da paragem, hora e destino da viagem) para escrever o texto da notificação. O custo aceite é que as etiquetas podem ficar desatualizadas se a rede mudar depois do evento.
- O desvio de uma linha só afeta as viagens que passam por uma paragem não servida (R-05, PR #35).

### 2.4. Consumidor tolerante e idempotente

O contrato é estrito para o produtor e tolerante para o consumidor:

- **Produtor:** os eventos são verificados contra o schema estrito (`additionalProperties: false`) nos testes, com `ajv` só como *devDependency*; não há validação em *runtime* no produtor (DD-09 de DIS).
- **Consumidor:** valida com `zod` **não estrito**, que espelha o schema v1 e descarta campos desconhecidos a qualquer nível. Um produtor mais recente pode acrescentar campos sem partir o consumidor. O contrato tem um exemplo com campos a mais (`extra-field`) que o consumidor tem de aceitar. Um evento que não cumpre o schema, com `eventType` desconhecido ou `schemaVersion` ≠ 1 vai para a *dead-letter queue* sem *requeue*.
- **Idempotência:** numa só transação, o consumidor obtém um *advisory lock* por `disruptionId`, verifica se o `eventId` já está em `processed_events`, compara a versão com a última processada dessa perturbação (a ordem não é garantida; versões antigas ou iguais são descartadas), grava as notificações com `ON CONFLICT (event_id, passenger_id) DO NOTHING` e grava o `eventId`. Só depois faz *ack*. Um evento reentregue não cria segunda notificação (FR-21).
- **Erros:** base indisponível → *rollback*, espera com *backoff* (1 s a 30 s) e *nack* com *requeue*, sem limite; outro erro → até 5 tentativas, depois *dead-letter*. O contador de tentativas está em memória, por isso o limite é por execução do processo (limitação aceite na DD-05 de NOT).

### 2.5. NFR-1: a notificação fora do caminho crítico (ADR-0008)

O `notification-service` é uma aplicação à parte, com base própria (`metro_notifications`). Nenhuma consulta, validação ou operação de perturbação espera por ele:

- se o `notification-service` parar, o Core continua a registar perturbações (o *outbox* guarda os eventos e a fila durável guarda as mensagens) e a web continua a mostrar rede, horários e bilhetes; só as páginas de subscrições e da caixa mostram erro;
- se o RabbitMQ parar, o registo continua a funcionar e os eventos saem quando ele voltar (AC-23 de DIS);
- quando o serviço volta, consome a fila e cria **uma** notificação por passageiro e evento.

É a cena 5 da demo (parar o `notification-service` → o resto continua → repor → a notificação chega).

### 2.6. Decisões de arquitetura

| ADR | Decisão | Autor |
|---|---|---|
| 0003 | HTTP/JSON para pedidos com resposta; RabbitMQ para eventos | Miguel |
| 0005 | *Outbox* transacional no Core; consumidores idempotentes | Miguel |
| 0008 | Notificações fora do caminho crítico; sem chamadas síncronas entre Core e notificações | Miguel |
| 0014 | Um só conjunto ativo de *workers* no blue-green simultâneo (`WORKERS=on|off`) | Gonçalo; aceite por mim no PR #56 |

Os três primeiros foram redigidos por um agente a partir das decisões da M1 (D-02, D-04, D-07), revistos por mim e aceites pela equipa no PR #33.

### 2.7. Estado da implementação

Conferido a 11/12 às 11:30 UTC com `git log origin/main`, `gh pr list` e `gh run list` (sessão S-20261211-M14). `origin/main` está em `7cbd7ec` (merge do PR #52). A produção corre `90cb19e` (PR #79), o último *deploy* de produção com sucesso (11/12, 09:23 UTC). O run 48760229142 (`75d2c39`, PR #73) está à espera de aprovação do ambiente `production` e prende o grupo de concorrência `production`. Por isso o `deploy-production` do run 48770314674 (`7cbd7ec`) está `pending`, embora tenha passado em `deploy-development` e em `system-tests-development`. **[Miguel: atualizar o SHA de produção depois da aprovação e antes de submeter.]**

| Peça | Estado em `main` (`7cbd7ec`) | Evidência |
|---|---|---|
| `@metro/shared/events` (envelope, `publish`, `consume`) | Em `main` e em produção | PR #68 (`ce2d32e`) |
| `notification-service` (subscrições, preferências, caixa, consumidor) | Em `main` e em produção; consumidor desligado (`WORKERS: "off"` em `deploy/prod/app.compose.yaml`, ADR-0014) | PR #69 (`91724f0`); `notifications/validation.md` |
| Passo `migrate` do `notification-service` nos *deploys* | Em `main` (Bruno, TASK-TP-13) | PR #70 (`cf9f974`) |
| Contrato OpenAPI de NOT (TASK-NOT-02) | Em `main` e em produção | PR #75 (`44a9259`) |
| Contrato OpenAPI de DIS, tabelas, registo, *outbox*, *relay*, API HTTP e vista efetiva (TASK-DIS-02, 05..11) | Em `main` e em produção; *relay* desligado em produção (`WORKERS: "off"`) | PR #76 (`72792da`) |
| Fecho de OQ-1, OQ-3 e TASK-DIS-03; salvaguarda de vigência (DD-14) | Em `main` e em produção; DD-14 a rever pelo David | PR #77 (`52eb532`) |
| Páginas web de notificações (TASK-NOT-12) | Em `main` e em produção; sem verificação no browser | PR #78 (`d7fd2cf`) |
| Testes AC-27..34, 36, 37 e TASK-DIS-12..19 | Fora de `main`: branch `feat/disruptions-tail`, sem PR a 11:30 UTC | — |
| Teste de sistema de NFR-1 (TASK-NOT-13, `scripts/e2e/`) | Não existe | — |
| `/worker-health` e drenagem em SIGTERM (pré-requisitos do PR #65) | Não existem em `main` | — |
| Contentores de *worker* e passagem entre cores (ADR-0014) | PR aberto, sem aprovação | PR #65 |
| Módulo `network` do Core (`NetworkReader`, `GET /v1/lines`, `/v1/stops`) | Não existe em `main`; só a spec e o plano (PRs #73 e #74, documentação) | `.ai/sdd/specs/network-consultation/` |

**Limite da demonstração:** o `core-api` arranca sem leitor de rede (`createApp({ pool })` em `src/index.ts` usa sempre o `networkNotAvailable`). Por isso qualquer registo de perturbação dá `422` em todos os ambientes em execução: produção, dev e `npm run dev` (R-21 de DIS). Em produção, o *relay* e o consumidor também estão desligados (`WORKERS: "off"`) até ao PR #65. Sem `GET /v1/lines` e `/v1/stops`, a página de alertas não consegue subscrever linhas. O fluxo perturbação → evento → notificação só se demonstra nos testes de aceitação (rede em memória, PostgreSQL e RabbitMQ reais) até o módulo de rede implementar o `NetworkReader`. O vídeo mostra este fluxo pelos testes e diz-o explicitamente (guião das cenas 4 e 5 em `Documentation/plans/2026-12-11-guiao-video-miguel.md`). **[a rever: David]**, dono de `network-consultation`.

---

## 3. Processo com IA: as minhas sessões

**[Bruno]** junta esta parte à secção comum (fluxo SDD, tentativa sem planeamento das branches `feat-*`, métricas da equipa).

### 3.1. Como trabalhei

Usei o Claude Code (Claude Opus 5.5) em quase todo o trabalho, com o fluxo SDD de `Documentation/plans/2026-12-05-fluxo-spec-agente.md`:

1. **Spec por prompts separados:** análise e `requirements.md` (prompt 1), `design.md` e `tasks.md` (prompt 2), e uma **revisão independente num subagente** que não viu a conversa de autoria (prompt 3). As revisões de DIS e NOT deram 16 e 12 findings.
2. **Decisões uma a uma:** para cada finding ou FD, o agente dava um resumo, opções e uma recomendação, e eu escolhia. Assim decidi os 16 findings de DIS (15 como recomendado, 1 diferente, o R-10) e as FD/findings de NOT.
3. **Contratos antes de código:** o contrato do evento (JSON Schema, exemplos, regras de expansão e de tolerância) entrou em `main` antes de qualquer produtor ou consumidor.
4. **Implementação com testes primeiro**, primeiro numa sessão autónoma (S-20261210-30) e depois em sessões curtas por branch, em *worktrees* separados para correrem em paralelo.
5. **Revisões de PRs dos colegas** preparadas com o agente e publicadas por mim com a nota "preparada com apoio de IA".

### 3.2. Números (do `ai-sessions.csv`, linhas do Miguel)

27 linhas em `main` a 11/12 (mais a S-20261210-M02, que está num branch por publicar, e esta sessão). Contagens das 27:

- Autonomia: 19 em A2, 7 em A3, 1 em A1.
- Fases (uma sessão pode ter várias): `review` 17, `docs` 14, `design` 10, `requirements` 9, `implementation` 3, `testing` 2, `ci-cd` 2.
- 66 intervenções humanas; 85 findings ou sugestões da IA aceites e 5 rejeitados (com campos em branco em 7 e 9 linhas, por isso são mínimos); 47 defeitos registados; 11 iterações de retrabalho; cerca de 940 minutos de esforço humano registado.
- Quem detetou os defeitos: sobretudo a revisão pela própria IA (o subagente do prompt 3 deu 28 dos 47), pessoas em 4 sessões e testes numa.

Cuidado ao agregar: a coluna `defects_by` usa `ai` em duas linhas e `ai-self-review` noutras, e algumas sessões de revisão contam em `ai_findings_accepted` os pontos que o autor do PR aceitou, não os meus. **[a rever: Bruno]**, que faz a análise das sessões da equipa.

### 3.3. Onde a IA ajudou

- **Revisão independente:** o subagente sem a conversa de autoria encontrou 28 problemas nas duas specs que eu não tinha visto (por exemplo, a regra do desvio de uma linha, R-05, que obrigou a mudar o contrato do evento).
- **Revisões de PRs:** encontrou defeitos que o CI não apanha, como o `prepare` do `backend/shared` que partia o `npm ci` em Windows (PR #17) e o cenário de falha da spec `observability` que não demonstrava o requisito (PR #22).
- **Trabalho repetitivo com regras claras:** *rebases* com troca de fundações, resolução de conflitos no CSV, OpenAPI e testes de integração com PostgreSQL e RabbitMQ reais.
- **Volume:** o serviço de notificações completo e testado numa sessão autónoma de uma tarde, porque a spec e o contrato já estavam fechados.

### 3.4. Onde falhou e o que o apanhou

| Falha | Quem a apanhou | Sessão |
|---|---|---|
| Construiu um `@metro/shared/auth` próprio enquanto o Bruno tinha outro em curso; trabalho deitado fora. | Eu e o Bruno, no *rebase* | S-20261210-30, M01 |
| Escolheu `CONSUMER_ENABLED`, que não servia o blue-green simultâneo; corrigido para `WORKERS=on|off` (ADR-0014). | Revisão do Bruno no PR #69 | S-20261210-M03 |
| Dados de teste errados no AC-09 e AC-22 (os testes falhavam com o código certo). | Testes; correção do teste segundo o texto do AC, por rever | S-20261210-30 |
| Testes de integração instáveis por filas paralelas na mesma *exchange*. | Testes | S-20261210-30 |
| Um `sed` em massa mudou exemplos de bilhetes de outra funcionalidade. | A própria IA, no diff | S-20261210-M02 |
| Reescreveu aspas de linhas de outros membros no CSV; *trailer* com ID fora do formato. | A própria IA, antes do push | S-20261208-21 |
| IDs de sessão repetidos entre pessoas (`S-20261207-02`, `-04`, `-05`). | Eu, nas revisões | várias |

O padrão: os testes e a revisão própria apanham defeitos **dentro** do que o agente fez; as falhas de **coordenação** com o trabalho dos outros (fundações duplicadas, decisões de plataforma) só foram apanhadas por pessoas, na revisão dos PRs.

### 3.5. O que mudaria

- Num pedido autónomo, listar as fundações partilhadas que estão em curso noutro branch e proibir o agente de as fazer.
- Fixar desde o início um esquema de IDs de sessão por pessoa (passámos a usar o sufixo `M`).
- Registar as linhas do CSV no fim de cada sessão, e não dias depois: as linhas de 8/12 foram reconstruídas a 11/12 a partir do histórico dos PRs (S-20261208-M01..M04).
- Publicar logo as respostas preparadas a PRs que mudam depressa (o texto da S-20261210-M05 ficou obsoleto em poucas horas).

### 3.6. Sessões registadas em pormenor

`Documentation/evidence/sessions/`: `2026-12-10-dis-not-autonomo.md` (S-20261210-30), `2026-12-10-rebase-notificacoes.md` (M01), `2026-12-10-decisoes-contratos.md` (M02), `2026-12-10-estado-revisoes.md` (M05) e `2026-12-11-disruptions-persistencia.md` (S-20261211-M03, esboço).

---

## 4. Contribuições da equipa

> Rascunho de 11/12 (sessão S-20261211-M14). Os números foram tirados de `origin/main` (`7cbd7ec`) às 11:30 UTC. Commits: `git shortlog -sne --no-merges origin/main` (o Bruno aparece como "Bruno Sampaio" e como "SampYuno", com o mesmo email: estão somados). PRs com merge: `gh pr list --state merged`, por autor. Sessões e esforço: `Documentation/evidence/ai-sessions.csv`, coluna `member` ("David" e "David Gregório" somados) e soma da coluna `effort_min`. O esforço é o que cada pessoa registou; a IA não o estima. Cada pessoa confirma ou corrige a sua linha.

| Membro | Funcionalidades (dono, `.ai/sdd/INDEX.md`) | Outras tarefas principais | Commits em `main` | PRs com merge | Sessões no CSV | `effort_min` registado |
|---|---|---|---|---|---|---|
| Bruno Sampaio | `accounts-access` (ACC), `ticket-purchase` (TP) | **[Bruno]** (ex.: ADR-0007/0009/0012/0013, migrações nos *deploys* TASK-TP-13, web de login e bilhetes, revisões) | 53 | 22 | 21 | 915 min |
| David Gregório | `network-consultation` (NET), `staff-management` (STF) | **[David]** | 18 | 4 | 27 | **por preencher (27 linhas vazias)** |
| Gonçalo Silva | `observability` (OBS) | **[Gonçalo]** (plataforma, pipeline e *deploy*: confirmar) | 36 | 15 | 28 | **por preencher (28 linhas vazias)** |
| João Santos | `ticket-validation` (VAL), `occupancy-usage` (OCC) | **[João]** | 11 | 3 | 7 | 335 min |
| Miguel Pereira | `disruptions` (DIS), `notifications` (NOT) | ADR-0003, 0005 e 0008; biblioteca de eventos (`@metro/shared/events`); `notification-service`; revisões dos PRs da equipa (pares David↔Miguel e Miguel↔Gonçalo); coordenação da entrega | 103 | 19 | 33 | 1085 min (1 linha vazia) |

Cuidados de leitura:

- Os commits contam o trabalho que entrou em `main`, não o esforço. Os PRs de documentação e de *specs* têm poucos commits e muito trabalho de análise.
- Os PRs abertos a 11/12 (#32, #64, #65 e #67, todos do Gonçalo) não entram na contagem.
- A soma de `effort_min` só compara quem preencheu a coluna. Sem os valores do David e do Gonçalo, não há total da equipa. **[David] [Gonçalo]**: preencher `effort_min` nas vossas linhas antes de submeter.
