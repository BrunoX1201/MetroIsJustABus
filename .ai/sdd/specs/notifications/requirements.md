# Requisitos — Subscrições e notificações (`notifications`)

**Requisitos do projeto cobertos:** FR-19, FR-20, FR-21; NFR-1; NFR-3 (eventos) (IDs de `Documentation/Requirements.md`; coincidem com `.ai/sdd/INDEX.md`)
**Fluxos da secção 9.1 cobertos:** Notificação
**Dono:** Miguel Pereira · **Revisor:** Gonçalo Silva · **Sigla dos IDs:** `NOT` (REQ-NOT-01, TASK-NOT-01)
**Estado:** rascunho · 2026-12-07; decisões da revisão aplicadas a 2026-12-09; decisões da equipa sobre a FD-04 e a FD-06 aplicadas a 2026-12-10 (`review.md`)
**Fonte autoritativa:** enunciado v1.1 (`Automated_Software_Development_Project_Complete.v1.1.pdf`), secções *Technical Description* (pp. 7–8) e *Application and Architecture* (p. 8). Contexto: `Documentation/Requirements.md` (§4.3, §5, §7, §8, §9), `.ai/steering/*.md`, decisões em `Documentation/plans/duvidas.md` (DV-08, DV-09, DV-12), plano da equipa, contrato do evento (`backend/contracts/events/`, PR #18 e PR #35), modelo de rede (`backend/contracts/network-model.md`, PR #20), contrato do token (`backend/contracts/auth-token.md`, PR #25) e ADR-0003, ADR-0005, ADR-0008 (aceites, PR #33).

> **Nota de processo.** O passo 1 do prompt 1 (análise mostrada antes de escrever) foi feito sem confirmação intermédia, a pedido do Miguel, que pediu ao agente para trabalhar sem parar. Por isso **todas as FD desta spec são propostas** até o Miguel as confirmar (secção 5.2), e a análise está nas secções 1 a 4. **Atualização de 2026-12-09:** o Miguel confirmou ou corrigiu as FD-01 a FD-10 e decidiu os findings R-01 a R-12 (coluna "Decisão" do `review.md`); as alterações estão nesta versão. **Atualização de 2026-12-10:** na revisão do PR #34, o Bruno, o João e o Gonçalo propuseram, e o Miguel aceitou, exigir `Idempotency-Key` na subscrição (FD-04) e seguir a DV-09 à letra, sem avisar quem deixou de ser afetado (FD-06). O Gonçalo (revisor) confirmou as restantes FD e as DD.

Classificação: **E** explícito no enunciado · **I** inferência · **A** pressuposto já registado · **D** decisão já registada no projeto (inclui DV-nn e ADR) · **FD** decisão nova desta funcionalidade (secção 5.2).

## 1. Descrição da funcionalidade

> Como **passageiro com conta**, quero **subscrever linhas, paragens ou viagens** e **escolher que tipos de perturbação me interessam**, para **receber na caixa de notificações da web um aviso, uma só vez, quando uma perturbação me afeta**, mesmo que o serviço de notificações tenha estado em baixo.

O `notification-service` consome os eventos de perturbação publicados pelo Core (contrato do evento), escolhe os passageiros afetados segundo as subscrições e as preferências, e grava no máximo uma notificação por evento e passageiro. Uma falha deste serviço não afeta as consultas nem a validação (NFR-1, ADR-0008).

### 1.1. Dentro do âmbito

- Criar, listar e cancelar subscrições de linhas, paragens e viagens (FR-19, FR-20).
- Preferências globais por tipo de perturbação: atraso, cancelamento, desvio, encerramento (DV-08, FR-20).
- Consumo de `disruption.registered`, `disruption.updated` e `disruption.ended`; seleção dos afetados; uma notificação lógica por evento e passageiro; deduplicação de reentregas (FR-21, NFR-3).
- Caixa de notificações do passageiro (`GET`), que é o canal de entrega (DV-08).
- Eventos inválidos para a *dead-letter*; tolerância a eventos repetidos, atrasados ou fora de ordem (contrato do evento).
- Isolamento de falhas: teste de sistema de NFR-1.
- Páginas web: "Alertas" (subscrições, preferências, caixa) e botão "Subscrever" nas páginas de linha, paragem e viagem.

### 1.2. Fora do âmbito

| Assunto | Onde fica | Porquê |
|---|---|---|
| Produzir os eventos, *outbox*, expansão dos alvos | `disruptions` | O contrato do evento é produzido lá (PR #18). |
| Notificações de horários, ocupação ou bilhetes | Extra (Could) | DV-09: só as perturbações notificam. |
| Email ou outro canal externo | Extra (Could) | DV-08: email só como extra. |
| *Quiet hours*, urgência, ligar/desligar por subscrição | Não existe | DV-08 escolheu 4 preferências globais. |
| Notificar `disruption.ended` quando a perturbação expira sozinha | `disruptions`, Could (TASK-DIS-18) | O evento não existe sem esse job (FD-06 de `disruptions`). |
| Contas, login e tokens | `accounts-access` | Esta funcionalidade usa o token (contrato `auth-token.md`). |
| Nomes das linhas, paragens e viagens na lista de subscrições | Web, a partir da API de `network-consultation` | O serviço não chama o Core (ADR-0008); ver FD-02. |
| Avisar quem deixou de ser afetado numa alteração ("Já não é afetado") | Extra (Could, TASK-NOT-15) | Regra além da DV-09; decisão da equipa de 2026-12-10 (FD-06). |
| Apagar notificações ou subscrições | Não existe | Histórico (FR-23, DV-12, S-8): cancelar uma subscrição marca-a como cancelada (FD-05). |

## 2. Passagens do enunciado que suportam a funcionalidade

| Ref. | Passagem (enunciado v1.1, página) | Uso |
|---|---|---|
| S-1 | p. 7: "*Passengers may create accounts and subscribe to information relevant to them. For example, a passenger may be interested in a particular line, stop, or scheduled trip.*" | Subscrições e alvos (FR-19) |
| S-2 | p. 7: "*When something relevant changes, MetroIsJustABus should determine which passengers are affected and notify them.*" | Seleção dos afetados (FR-21) |
| S-3 | p. 7: "*Passengers should be able to control their subscriptions and notification preferences.*" | Gestão de subscrições e preferências (FR-20) |
| S-4 | p. 7: "*Changes made by operational staff … may result in notifications being generated.*" | Origem nas perturbações |
| S-5 | p. 8: "*…a failure of the notification functionality should not prevent passengers from consulting lines, stops, and schedules or using other unrelated functionality.*" | NFR-1 |
| S-6 | p. 8: "*…without causing unintended effects, such as … sending the same notification multiple times.*" | Deduplicação (FR-21, NFR-3) |
| S-7 | p. 8: "*A notification capability implemented across an independent application boundary*" | Serviço próprio (ADR-0008) |
| S-8 | pp. 7–8: "*…subscriptions, and notifications change over time. Historical information may be relevant…*" | Histórico das notificações |

## 3. Atores, entradas, saídas e dependências

| Elemento | Descrição |
|---|---|
| Atores | **Passageiro** (`passenger`): gere subscrições e preferências, lê a caixa. **`core-api`**: produz os eventos (indiretamente, via RabbitMQ). **Pessoal**: não intervém. |
| Entradas | Pedidos HTTP do passageiro (alvo da subscrição com `Idempotency-Key`; preferências); identidade do token. Eventos `disruption.*` v1 da fila do serviço. |
| Saídas | Subscrições, preferências e notificações do próprio passageiro; registos de eventos processados; mensagens inválidas na *dead-letter*; erros em Problem Details. |
| Componentes | `frontend` → Nginx (`/api/notifications/…`, tarefa de plataforma P-5) → `notification-service` → PostgreSQL `metro_notifications`; RabbitMQ (`metro.events` → fila do serviço). |
| Dependências | **Contrato do evento** (`backend/contracts/events/`, PR #18). **`@metro/shared/events`** (`consume`, `disruptions` TASK-DIS-04). **`accounts-access`**: `requireRole('passenger')`, `signTestToken` (contrato `auth-token.md`, aceite no PR #25). **Plataforma**: PR #17 (CI com RabbitMQ, em `main`), P-5 (rota Nginx). **ADR-0003, ADR-0005, ADR-0008** (aceites, PR #33). |

## 4. Ambiguidades e lacunas

| ID | Lacuna/ambiguidade | Tratamento |
|---|---|---|
| AMB-1 | O serviço não chama o Core (ADR-0008): como valida que a linha, paragem ou viagem subscrita existe? | FD-02. |
| AMB-2 | Uma subscrição de "viagem" é de uma viagem num dia, ou da viagem do horário (que se repete em cada dia desse tipo)? | FD-03. |
| AMB-3 | Subscrever duas vezes o mesmo alvo cria duas subscrições? | FD-04. |
| AMB-4 | Num `disruption.updated` que muda os alvos, quem deixou de ser afetado é avisado? (O contrato dá `previousAffected` e deixa a decisão para esta spec.) | FD-06. |
| AMB-5 | Contam as subscrições e preferências do momento em que o evento ocorreu, ou do momento em que é processado (podem diferir se o serviço esteve em baixo)? | FD-07. |
| AMB-6 | Que texto tem a notificação? | FD-08. |
| AMB-7 | O pessoal pode subscrever? | FD-01. |
| AMB-8 | A notificação tem estado "lida"? O enunciado não o pede. | Fora do âmbito mínimo; FD-09. |
| AMB-9 | Cancelar uma subscrição apaga-a ou marca-a? DV-12 não lista subscrições. | FD-05. |
| AMB-10 | O que acontece a um evento quando a base do serviço está indisponível durante o processamento? | FD-10. |

## 5. Pressupostos e decisões

### 5.1. Herdados do projeto (não são requisitos do enunciado)

- **A-01**: subscrições, preferências e caixa exigem conta.
- **A-06 / DV-08**: canal = caixa de notificações na web, guardada no `notification-service`; entregue = notificação gravada; reentregar o mesmo evento não cria outra; email só como extra. Preferências: 4 globais por passageiro, uma por tipo de perturbação (`delay`, `cancellation`, `diversion`, `closure`), ligadas por omissão.
- **DV-09**: só as perturbações notificam; recebe quem subscreveu a viagem, a linha ou uma paragem afetada; várias subscrições do mesmo passageiro para o mesmo evento dão **uma** notificação.
- **DV-12**: nada se apaga do histórico de operação.
- **D-04 / ADR-0005**: entrega pelo menos uma vez; o consumidor regista o `eventId` processado na mesma transação do efeito, antes do *ack*; ignora versões antigas da mesma perturbação.
- **D-07 / ADR-0008**: o serviço não chama o Core nem é chamado por ele; o evento traz os IDs afetados e as etiquetas.
- **Contrato do evento**: `affected` com `lineIds`, `stopIds`, `tripIds` expandidos; `targets` com etiquetas; `previousAffected` só em `updated`; evento inválido → *dead-letter* sem *requeue*.
- **Princípios 1, 7, 8, 15**: base própria; idempotência; deduplicação; autorização no backend (`userId` do token).
- **Convenções (HTTP) e D-08**: operações repetíveis que criam recursos exigem `Idempotency-Key` (sem ela, `400`); o padrão é o de `ticket-purchase` (âmbito passageiro + chave, `request_hash`, `Idempotency-Replayed`, `409 idempotency-key-reused`).

### 5.2. Decisões desta funcionalidade (confirmadas pelo Miguel a 2026-12-09 e pelo revisor a 2026-12-10; FD-04 e FD-06 decididas pela equipa a 2026-12-10)

| ID | Decisão | Justificação |
|---|---|---|
| FD-01 | Só o papel `passenger` subscreve, define preferências e tem caixa. `staff` recebe `403`. | S-1 e S-3 falam de passageiros; DV-10 tem só dois papéis. |
| FD-02 | Uma subscrição guarda só `targetType` (`line`, `stop`, `trip`) e `targetId` (UUID). O serviço **não** verifica se o alvo existe (não chama o Core, ADR-0008): a web só oferece alvos que obteve da API da rede, e um ID inexistente nunca coincide com nenhum evento. A web mostra os nomes consultando a API de `network-consultation`. | Evita uma dependência síncrona do Core e uma projeção da rede que nenhum evento alimenta. |
| FD-03 | Uma subscrição de viagem é da **viagem do horário** (o `tripId` do modelo de rede), não de uma data: vale para todos os dias em que essa viagem existe. Coincide com os `tripIds` do evento. | Decisão do PR #20 (modelo de rede): as perturbações referem-se ao horário recorrente e a validação à viagem concreta. O evento usa os mesmos IDs: `tripIds` = UUID do horário (PR #35). O `network-model.md` está em `main` (PR #20). |
| FD-04 | O `POST` da subscrição exige `Idempotency-Key`, com o padrão de `ticket-purchase`: âmbito (passageiro, chave); chave de 8 a 128 caracteres de `[A-Za-z0-9_-]`; sem chave ou com chave inválida → `400`. Repetir com a mesma chave e o mesmo corpo devolve a resposta original (`201`, mesmo `id`) com `Idempotency-Replayed: true`, mesmo que a subscrição tenha sido cancelada entretanto; a mesma chave com outro corpo → `409 idempotency-key-reused`. Subscrever com uma chave nova um alvo que já está ativo para o passageiro → `409 already-subscribed`; a web mostra "Já subscrito". O `UNIQUE (passenger_id, target_type, target_id)` parcial, só sobre as subscrições ativas (FD-05), mantém-se contra pedidos concorrentes. A web gera uma chave por clique em "Subscrever". | Princípio 7, convenções (HTTP, `409` *duplicate*) e D-08, sem exceção; com a chave, um `POST` atrasado depois de um `DELETE` devolve a resposta original em vez de voltar a criar a subscrição; um padrão único para o ADR-0009. Decisão da equipa a 2026-12-10 (PR #34: Bruno, João, Gonçalo; aceite pelo Miguel), em vez da chave natural de 2026-12-09 (R-08). |
| FD-05 | Cancelar uma subscrição marca-a como cancelada (`cancelled_at`, `204`); nada se apaga. Deixa de aparecer na lista e de contar para as notificações. Cancelar uma inexistente, já cancelada ou de outro passageiro → `404`. Subscrever de novo o mesmo alvo depois de cancelar cria uma subscrição nova (`201`). As notificações já geradas mantêm-se. | DV-12 (não se apaga nada); S-8 nomeia as subscrições entre a informação com histórico relevante; o enunciado pede controlo das subscrições (S-3). Decisão de 2026-12-09 (R-05). |
| FD-06 | Destinatários de um evento = passageiros com pelo menos uma subscrição ativa cujo alvo está em `affected`, e com a preferência do `type` da perturbação ligada. `previousAffected` não é usado: quem deixou de ser afetado numa alteração não é notificado. O aviso "Já não é afetado" fica como Could (TASK-NOT-15). | DV-09 à letra (já votada). Uma regra nova sobre destinatários precisaria de votação (princípio 22); o caso é raro (só numa alteração que retira alvos), o fim da perturbação já tem `disruption.ended`, e a página da viagem mostra o estado certo pela vista efetiva de `disruptions`. Decisão da equipa a 2026-12-10 (PR #34: Bruno, João, Gonçalo; aceite pelo Miguel), em vez do aviso com texto próprio proposto a 2026-12-09 (R-02, OQ-5). |
| FD-07 | Contam as subscrições e preferências **no momento em que o evento é processado**. | É o único estado que o serviço conhece; depois de uma falha (NFR-1) o evento é processado mais tarde, e notificar quem já cancelou seria pior do que não notificar quem subscreveu entretanto. |
| FD-08 | A notificação guarda um título e um texto em português europeu, gerados no processamento a partir do evento (tipo, etiquetas de `targets`, minutos de atraso, paragens não servidas, intervalo em hora de Lisboa, descrição), e ainda `disruptionId`, `eventType`, `version`, `eventId` e `createdAt`. Exemplo: título "Atraso de 15 min na linha U1"; os modelos exatos estão no DD-06 do `design.md`. | A caixa tem de ser legível sem chamar o Core (ADR-0008); interface em PT-PT (A-08). |
| FD-09 | A caixa lista as notificações do passageiro, da mais recente para a mais antiga, com paginação por cursor. Marcar como lida fica como Could. | DV-08 define entregue = gravada; ler não é pedido no enunciado. |
| FD-10 | Três casos. (1) **Evento inválido** (não cumpre o schema v1 do seu tipo, ignorando propriedades desconhecidas; `eventType` desconhecido; `schemaVersion` ≠ 1): *dead-letter* sem *requeue*. (2) **Base indisponível** (erro de ligação do `pg`, SQLSTATE da classe `08`, `57P01`..`57P03` ou `53300`): a mensagem **não** é confirmada e volta à fila com espera crescente, sem limite de tentativas; nada fica gravado. (3) **Outro erro num evento válido:** o mesmo, mas no máximo **5 tentativas por execução do consumidor** (contadas em memória; um reinício recomeça a contagem, DD-05); à quinta falha vai para a *dead-letter* com o erro no log, e as mensagens seguintes continuam a ser processadas. | ADR-0005 e contrato do evento (incluindo "Validação no consumidor"); uma falha da base não pode perder eventos; um erro determinista não pode bloquear a fila (R-01, R-03). |
| FD-11 | Se o primeiro evento processado de uma perturbação for um `updated` ou um `ended` (o `registered` chega depois e é descartado como antigo), não há caso especial: cada evento usa o seu modelo de texto e os seus destinatários. | O contrato deixa esta escolha à spec; é raro (precisa de ordem trocada) e AC-10 já o cobre. Decisão de 2026-12-09 (D3 do plano). |

## 6. Requisitos da funcionalidade

| ID | Requisito | Classe e origem | Prioridade |
|---|---|---|---|
| REQ-NOT-01 | Um passageiro autenticado deve poder subscrever uma linha, uma paragem ou uma viagem, com `Idempotency-Key`. A subscrição fica associada ao passageiro do token e ao alvo. Repetir o pedido com a mesma chave devolve a resposta original sem criar outra; subscrever com outra chave um alvo já ativo é recusado (`409`) sem criar outra. | E — S-1; FR-19; D — princípio 7, convenções, D-08; FD-02, FD-03, FD-04 | Must |
| REQ-NOT-02 | O passageiro deve poder listar as suas subscrições e cancelar qualquer uma delas. Nunca vê nem cancela subscrições de outro passageiro (`404`). Cancelar não apaga a subscrição (FD-05). | E — S-3; FR-20; FD-05 | Must |
| REQ-NOT-03 | O passageiro deve poder consultar e alterar as suas 4 preferências por tipo de perturbação (ligadas por omissão). Desligar um tipo impede notificações futuras desse tipo. | E — S-3; D — DV-08; FR-20 | Should |
| REQ-NOT-04 | Pedidos inválidos não produzem efeitos: sem token ou token inválido → `401`; papel diferente de `passenger` → `403`; `targetType` fora dos 3 valores, `targetId` que não é UUID, campos não previstos (ex.: `passengerId`), subscrição sem `Idempotency-Key` ou com chave inválida → `400`. | D — convenções, princípio 15; FD-01, FD-04 | Must |
| REQ-NOT-05 | Para cada evento `disruption.*` válido, o serviço deve gravar uma notificação para cada destinatário da FD-06, e **no máximo uma** por (evento, passageiro), mesmo que o passageiro tenha várias subscrições que coincidem. | E — S-2, S-6; D — DV-09; FR-21; FD-06, FD-07 | Must |
| REQ-NOT-06 | Um evento repetido (mesmo `eventId`) não cria notificações novas; um evento com `version` menor ou igual à última processada para a mesma perturbação é confirmado sem efeitos. | E — S-6; D — ADR-0005, contrato do evento; FR-21; NFR-3 | Must |
| REQ-NOT-07 | Um evento que não cumpre o JSON Schema v1 do seu tipo, **ignorando propriedades desconhecidas**, ou que tem `eventType` desconhecido ou `schemaVersion` diferente de 1, vai para a *dead-letter* sem criar notificações nem registo de processado. Um evento com campos a mais é processado normalmente. Com a base indisponível, a mensagem não é confirmada nem deixa efeitos parciais, e o evento é processado quando a base voltar. Outro erro num evento válido é tentado no máximo 5 vezes por execução do consumidor e depois vai para a *dead-letter*, sem bloquear as mensagens seguintes. | D — contrato do evento, ADR-0005; NFR-3; FD-10 | Must |
| REQ-NOT-08 | O passageiro deve poder consultar a sua caixa de notificações (mais recentes primeiro, paginada), com título, texto, tipo, perturbação e instante; nunca vê notificações de outro passageiro. | D — DV-08 (canal); E — S-2; FR-21; FD-08, FD-09 | Must |
| REQ-NOT-09 | Com o `notification-service` parado, as consultas da rede, a validação e o registo de perturbações continuam a funcionar; ao repor o serviço, os eventos publicados entretanto são processados e cada passageiro afetado recebe exatamente uma notificação por evento. | E — S-5, S-6; NFR-1; D — ADR-0008 | Must |
| REQ-NOT-10 | A aplicação web deve ter uma página "Alertas" (subscrições com os nomes dos alvos, preferências e caixa) e um botão "Subscrever" nas páginas de linha, paragem e viagem. | E — S-1, S-3; DV-06 | Should — **bloqueado** pelo login de `accounts-access` e pela rota P-5 |
| REQ-NOT-11 | Com `WORKERS=on`, o `notification-service` deve expor `GET /worker-health` na rede interna: `200` só quando o consumidor está registado na fila; `503` nos outros casos e sempre com `WORKERS=off`. O proxy público não expõe o caminho. Ao receber `SIGTERM`, o consumidor deixa de receber mensagens, termina o evento em curso e devolve já à fila o que está à espera de nova tentativa; o processo sai em até 30 s e, se não conseguir, sai com código diferente de 0 (a mensagem por confirmar volta à fila). | D — ADR-0014; NFR-1, NFR-3; deploy de produção (PR #65); decisões do Miguel a 2026-12-11 (sessão `S-20261211-M16`) | Must — condição para ligar os workers em produção (`PROD_EVENT_WORKERS_ENABLED`) |

## 7. Cenários de aceitação

Dados comuns:

- IDs do *seed* do modelo de rede (`backend/contracts/network-model.md`, PR #20) ou, nos AC que usam os exemplos do contrato do evento, os IDs desses exemplos: `L1` linha; `S1` paragem de `L1`; `T1` viagem de `L1`; `L2` outra linha;
- `P1`, `P2` passageiros e `ST1` pessoal, com tokens de `signTestToken`;
- `E_reg` = exemplo `disruption.registered.v1.example.json` do contrato com `affected` contendo `L1`, `S1`, `T1`; `E_upd` e `E_end` = exemplos `updated` (versão 2) e `ended` (versão 3) da mesma perturbação;
- "publicar" = publicar o evento em `metro.events` com a routing key do tipo, como o *relay* do Core faria; "esperar" = esperar até a condição se verificar, com prazo (sem `sleep` fixo, convenções);
- caminhos da web (`/api/notifications/v1/...`); o serviço monta `/v1/...`;
- cada `POST /subscriptions` leva uma `Idempotency-Key` nova (`K1`, `K2`, …), exceto quando o AC diz que repete uma chave.

| ID | Requisito | Dado / Quando / Então |
|---|---|---|
| AC-01 | REQ-NOT-01 | **Quando** `P1` faz `POST /api/notifications/v1/subscriptions` com `Idempotency-Key: K1` e `{targetType: "line", targetId: L1}`, **então** recebe `201` com `id`, `targetType`, `targetId` e `createdAt`. **E** `GET /api/notifications/v1/subscriptions` de `P1` devolve exatamente essa subscrição. |
| AC-02 | REQ-NOT-01 | **Dado** AC-01, **quando** `P1` repete o mesmo pedido com `K1`, **então** recebe `201` com o mesmo corpo e o cabeçalho `Idempotency-Replayed: true`. **E**, quando `P1` envia o mesmo corpo com `K2`, recebe `409` (Problem Details, `type` termina em `already-subscribed`). **E** `P1` continua com 1 subscrição. |
| AC-03 | REQ-NOT-02 | **Dado** AC-01, **quando** `P2` lista as suas subscrições, **então** recebe uma lista vazia. **E** `DELETE /api/notifications/v1/subscriptions/{id de P1}` feito por `P2` devolve `404` e a subscrição de `P1` continua a existir. |
| AC-04 | REQ-NOT-02 | **Dado** AC-01, **quando** `P1` cancela a subscrição, **então** recebe `204` e a lista fica vazia. **E**, depois de publicar `E_reg`, `P1` não recebe nenhuma notificação. |
| AC-05 | REQ-NOT-04 | **Quando** cada uma das 6 rotas (`POST`/`GET /subscriptions`, `DELETE /subscriptions/{id}`, `GET`/`PUT /preferences`, `GET /notifications`) é chamada sem token e com token de `ST1`, **então** recebe `401` e `403` respetivamente. **E**, quando o pedido de subscrição é feito com `targetType: "zone"`, com `targetId: "abc"` ou com um campo `passengerId`, recebe `400` nos três casos. Nenhum destes pedidos cria nem altera dados. |
| AC-06 | REQ-NOT-05 | **Dado** `P1` subscrito a `L1`, **quando** se publica `E_reg`, **então** `P1` tem exatamente 1 notificação, com `eventType = "disruption.registered"`, o `disruptionId` do evento, `version = 1`, e um título que contém "Atraso" e "U1". **E** o `eventId` fica registado como processado. |
| AC-07 | REQ-NOT-05 | **Dado** `P1` subscrito a `L1`, a `S1` e a `T1`, **quando** se publica `E_reg`, **então** `P1` tem exatamente 1 notificação. |
| AC-08 | REQ-NOT-05 | **Dado** `P1` subscrito a `L1` e `P2` subscrito só a `L2` (fora de `affected`), **quando** se publica `E_reg`, **então** `P1` tem 1 notificação e `P2` nenhuma. |
| AC-09 | REQ-NOT-06 | **Dado** AC-06, **quando** se publica `E_reg` outra vez (mesmo `eventId`), **então** `P1` continua com 1 notificação. |
| AC-10 | REQ-NOT-06 | **Dado** `P1` subscrito a `L1`, **quando** se publica `E_upd` (versão 2) e depois `E_reg` (versão 1), **então** `P1` tem 1 notificação, a de `disruption.updated`. |
| AC-11 | REQ-NOT-05, FD-06 | **Dado** `E_upd2`, uma cópia de `E_upd` com outro `eventId` em que a viagem `T_x` está em `previousAffected.tripIds` mas não em `affected` (nem a sua linha nem as suas paragens), e `P2` subscrito só a `T_x`, **quando** se publica `E_upd2`, **então** `P2` não recebe nenhuma notificação (FD-06, DV-09). **E** o `eventId` fica registado como processado. |
| AC-12 | REQ-NOT-03 | **Dado** `P1` subscrito a `L1`, **quando** `P1` faz `PUT /api/notifications/v1/preferences` com `{delay: false, cancellation: true, diversion: true, closure: true}` e se publica `E_reg` (tipo `delay`), **então** `P1` não recebe notificação. **E** `GET` das preferências devolve os 4 valores gravados. **E**, para um passageiro que nunca gravou preferências, o `GET` devolve as 4 a `true`. |
| AC-13 | REQ-NOT-07 | **Quando** se publica um `disruption.registered` sem `payload.affected` (inválido contra o schema), um evento com `eventType: "disruption.paused"` (casa com o *binding* `disruption.*`) ou um evento com `schemaVersion: 2`, **então**, em cada caso, a mensagem aparece na *dead-letter* do serviço, não é criada nenhuma notificação e o `eventId` não fica registado como processado. |
| AC-14 | REQ-NOT-07 | **Dado** `P1` subscrito a `L1` e a escrita das notificações forçada a falhar no teste com um erro de base indisponível (SQLSTATE `57P03`), **quando** se publica `E_reg`, **então** não fica nenhuma notificação nem registo de processado. **E**, depois de a falha ser retirada, sem novo envio, `P1` acaba com exatamente 1 notificação. |
| AC-15 | REQ-NOT-08 | **Dado** `P1` com notificações de 3 eventos, **quando** `P1` pede `GET /api/notifications/v1/notifications?limit=2`, **então** recebe as 2 mais recentes e um `nextCursor`; com o cursor, recebe a terceira e `nextCursor = null`. **E** `P2` recebe uma lista vazia. |
| AC-16 | REQ-NOT-09 | **Teste de sistema (dev):** **dado** `P1` subscrito a `L1` e o `notification-service` parado, **quando** se consultam linhas e viagens, se valida um bilhete e o pessoal regista um atraso em `L1`, **então** as consultas e a validação respondem com sucesso e o registo devolve `201`. **E**, depois de repor o `notification-service`, `P1` acaba com exatamente 1 notificação desse atraso (contada com `GET /api/notifications/v1/notifications` e o token de `P1`), mesmo que o evento seja reentregue. **E** (verificação manual registada em `validation.md`) com o serviço parado a página da linha `L1` abre e o botão "Subscrever" mostra uma mensagem de erro. (Teste "Notificação" da §9.1.) |
| AC-17 | REQ-NOT-10 | **Dado** `P1` com sessão iniciada na web, **quando** carrega em "Subscrever" na página da linha `L1` e o pessoal regista um atraso em `L1`, **então** a página "Alertas" mostra a subscrição com o código da linha e, na caixa, uma notificação do atraso. |
| AC-18 | REQ-NOT-01, FD-02 | **Quando** `P1` subscreve uma linha com um UUID v7 que não existe na rede, **então** recebe `201`. **E**, depois de publicar `E_reg`, `P1` não tem nenhuma notificação. |
| AC-19 | REQ-NOT-05 | **Dado** `P1` subscrito **só** à paragem `00000000-0000-0000-0002-000000000002`, **quando** se publica `E_div` (exemplo `disruption.registered.v1.diversion.example.json`, essa paragem em `affected.stopIds`), **então** `P1` tem exatamente 1 notificação com `disruptionType = "diversion"`, `eventType = "disruption.registered"` e `version = 1`. |
| AC-20 | REQ-NOT-05, REQ-NOT-06 | **Dado** `P1` subscrito **só** à viagem `00000000-0000-0000-0003-000000000003`, **quando** se publicam, por esta ordem, `E_reg`, `E_upd` e `E_end`, **então** `P1` tem 0 notificações depois de `E_reg` (a viagem não está em `affected` da versão 1), 1 depois de `E_upd` (`disruption.updated`, `version = 2`) e 2 depois de `E_end`, a última com `eventType = "disruption.ended"` e `version = 3`. |
| AC-21 | REQ-NOT-07 | **Dado** `P1` subscrito a `L1`, **quando** se publica o exemplo `disruption.registered.v1.extra-field.example.json` (campos que a v1 não tem), **então** o evento é processado: `P1` tem 1 notificação e o `eventId` fica registado como processado. |
| AC-22 | REQ-NOT-07 | **Dado** `P1` subscrito a `L1`, `P2` subscrito à paragem `00000000-0000-0000-0002-000000000002` e a escrita das notificações forçada a falhar com um erro que não é de ligação, só para o `disruptionId` de `E_reg`, **quando** se publica `E_reg` e depois `E_div`, **então** `E_reg` acaba na *dead-letter* depois de 5 tentativas, sem notificações nem registo de processado, e `P2` recebe 1 notificação de `E_div`. |
| AC-23 | REQ-NOT-03, REQ-NOT-08 | **Quando** `P1` faz `PUT /api/notifications/v1/preferences` sem o campo `closure` ou com um campo a mais, ou `GET /api/notifications/v1/notifications` com `limit=0`, `limit=101` ou `cursor=xyz`, **então** recebe `400` em Problem Details, e o `GET` das preferências continua a devolver os valores anteriores. |
| AC-24 | REQ-NOT-02 | **Dado** o serviço a arrancar com a base de dados inacessível, **quando** `P1` faz `GET /api/notifications/v1/subscriptions`, **então** recebe `503` em Problem Details com o cabeçalho `Retry-After`. |
| AC-25 | REQ-NOT-01, REQ-NOT-02, FD-05 | **Dado** AC-04 (subscrição de `L1` cancelada), **então** a linha continua na base com `cancelled_at` preenchido. **E** `DELETE` do mesmo `id` devolve `404`. **E** `P1` subscrever `L1` outra vez, com uma chave nova, devolve `201` com um `id` novo, e a lista tem 1 subscrição. |
| AC-26 | REQ-NOT-01, REQ-NOT-04, FD-04 | **Dado** AC-01, **quando** `P1` envia `K1` com `{targetType: "stop", targetId: S1}`, **então** recebe `409` (Problem Details, `type` termina em `idempotency-key-reused`). **E**, quando `P1` subscreve `S1` sem `Idempotency-Key` ou com uma chave de 3 caracteres, recebe `400`. **E** `P1` continua só com a subscrição de `L1`. |
| AC-27 | REQ-NOT-01, REQ-NOT-02, FD-04, FD-05 | **Dado** AC-01, **quando** `P1` cancela a subscrição (`204`) e depois repete o `POST` original com `K1` (uma repetição atrasada), **então** recebe `201` com o corpo original e `Idempotency-Replayed: true`. **E** a lista de `P1` continua vazia (a subscrição não volta a ser criada). |
| AC-28 | REQ-NOT-11 | **Dado** o consumidor a arrancar com o RabbitMQ inacessível, **quando** se consulta `GET /worker-health`, **então** recebe `503`; **depois** de o consumidor se registar na fila, recebe `200`. **E** com `WORKERS=off` recebe `503`. `/health` responde `200` em todos os casos. |
| AC-29 | REQ-NOT-11 | **Dado** um evento cujo processamento falha e fica à espera de nova tentativa (DD-05, 30 s), **quando** o consumidor pára (`SIGTERM`), **então** a paragem termina em menos de 5 s e o evento volta à fila, sem *ack* nem *dead-letter*. |

Teste "Notificação" da §9.1: AC-16 (sistema) e, ao nível do serviço, AC-06, AC-09 e AC-14. Cenários de falha: AC-02, AC-03, AC-05, AC-09, AC-10, AC-13, AC-14, AC-16, AC-22, AC-23, AC-24, AC-26, AC-27.

## 8. Requisitos não funcionais aplicáveis

- **NFR-1:** AC-16; nenhuma chamada síncrona entre o `core-api` e este serviço (ADR-0008).
- **NFR-3:** deduplicação por `eventId` e unicidade por (evento, passageiro) na base (AC-07, AC-09).
- **NFR-4:** as notificações convergem de forma assíncrona; o serviço tolera atraso, duplicados e ordem trocada (AC-10, AC-14).
- **NFR-5:** autorização no backend; o passageiro vem do token; o serviço guarda só o `passengerId` (nenhum outro dado pessoal).
- **NFR-6:** o `correlationId` do evento passa para os logs do processamento (critério de conclusão da TASK-NOT-09, verificado e registado em `validation.md`).
- Instantes em UTC; textos para o passageiro em hora de Lisboa e português europeu; IDs UUID v7; erros em Problem Details. Sem metas de latência (DV-13).

## 9. Questões em aberto

| ID | Questão | Bloqueia? |
|---|---|---|
| OQ-1 | ~~O Miguel confirma as FD-01 a FD-10?~~ **Resolvida a 2026-12-09:** confirmadas ou corrigidas (FD-05, FD-06, FD-10; nova FD-11); ver `review.md`. | Não. |
| OQ-2 | ~~Os IDs dos testes dependem do `network-model.md` (David).~~ **Resolvida a 2026-12-10:** o `network-model.md` está em `main` (PR #20); os testes usam os IDs do *seed* e, nos AC com exemplos do contrato do evento, os IDs desses exemplos. | Não. |
| OQ-3 | A rota Nginx `/api/notifications/` (P-5, Gonçalo) tem de existir para a web; o serviço funciona e testa-se sem ela. | Sim, só REQ-NOT-10. |
| OQ-4 | ~~ADR-0003, ADR-0005 e ADR-0008 por aprovar.~~ **Resolvida a 2026-12-10:** aceites e em `main` (PR #33). | Não. |
| OQ-5 | ~~A equipa confirma a FD-06 (avisar quem deixou de ser afetado)?~~ **Resolvida a 2026-12-10:** não; segue-se a DV-09 à letra (só `affected`), o AC-11 espera 0 e o aviso fica como Could (TASK-NOT-15). | Não. |

**Estado das confirmações:** FD-01 a FD-11 e DD-01 a DD-07 confirmadas (dono, revisor e, para a FD-04 e a FD-06, a equipa); ver `review.md`. Não há questões em aberto que bloqueiem o código além das dependências da TASK-NOT-03 e da TASK-NOT-09.
