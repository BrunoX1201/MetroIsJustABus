# Requisitos — Perturbações da operação (`disruptions`)

**Requisitos do projeto cobertos:** FR-4, FR-6, FR-7, FR-8 (IDs de `Documentation/Requirements.md`; coincidem com `.ai/sdd/INDEX.md`)
**Fluxos da secção 9.1 cobertos:** Registo de perturbação; Consulta da operação (parte da perturbação). Produz o evento de que depende o fluxo Notificação.
**Dono:** Miguel Pereira · **Revisor:** David Gregório · **Sigla dos IDs:** `DIS` (REQ-DIS-01, TASK-DIS-01)
**Estado:** rascunho · 2026-12-07
**Fonte autoritativa:** enunciado v1.1 (`Automated_Software_Development_Project_Complete.v1.1.pdf`), secção *Technical Description – MetroIsJustABus* (pp. 7–8). Contexto: `Documentation/Requirements.md` (§4, §5, §7, §8, §9), `.ai/steering/*.md`, decisões da equipa em `Documentation/plans/duvidas.md` (DV-nn), plano da equipa (`Documentation/plans/2026-12-05-plano-equipa.md`) e contratos em `backend/contracts/README.md`.

Classificação usada em cada requisito (igual à de `Documentation/Requirements.md`): **E** explícito no enunciado · **I** inferência · **A** pressuposto já registado · **D** decisão já registada no projeto (inclui DV-nn) · **FD** decisão nova desta funcionalidade (secção 5.2).

## 1. Descrição da funcionalidade

> Como **pessoal operacional**, quero **registar, alterar e terminar perturbações** (atraso, cancelamento, desvio, encerramento) que afetam linhas, paragens ou viagens durante um intervalo de tempo, para que **a informação dada aos passageiros reflita a operação real**.
>
> Como **passageiro** (com ou sem conta), quero **ver, ao consultar uma viagem, a situação em vigor além do plano original**, e consultar as perturbações conhecidas.

Cada registo, alteração ou fim de uma perturbação grava a auditoria e um evento no *outbox* na mesma transação. O evento é o que permite a `notifications` avisar os passageiros afetados.

### 1.1. Dentro do âmbito

- Registo, alteração e fim de perturbações pelo pessoal (`staff`), com `Idempotency-Key` e controlo de versão.
- Validação dos alvos (linhas, paragens, viagens do modelo de rede), do intervalo e do efeito de cada tipo.
- Estado da perturbação calculado a partir do intervalo e do instante do fim manual.
- Vista efetiva de uma viagem numa data: plano original mais a alteração aplicável, segundo a precedência da DV-03.
- Consulta pública das perturbações em vigor e previstas; consulta pelo pessoal de todas, incluindo terminadas e expiradas.
- Eventos `disruption.registered`, `disruption.updated` e `disruption.ended` gravados no *outbox* e publicados no RabbitMQ por um *relay* (inclui a mensageria partilhada `@metro/shared/events`, que o plano da equipa atribui a esta funcionalidade).
- Páginas web: gestão de perturbações pelo pessoal e apresentação da alteração na consulta de uma viagem.

### 1.2. Fora do âmbito

| Assunto | Onde fica | Porquê |
|---|---|---|
| Seleção dos passageiros afetados, preferências, caixa de notificações | `notifications` | Consome o evento desta funcionalidade (DV-08, DV-09). |
| Manutenção de rede, horários e viagens (FR-5) | `staff-management` | O plano não é alterado por uma perturbação (D-05). |
| Cálculo do plano: linhas, paragens, viagens e horas (FR-1 a FR-3) | `network-consultation` | Esta funcionalidade só sobrepõe a alteração (FD-09). |
| Tabela `audit_log`, autenticação e `requireRole` | `accounts-access` | Esta funcionalidade usa-os (DV-10). |
| Consulta da auditoria pelo pessoal (FR-22) e estado de uma viagem num instante passado (FR-23) | `staff-management` | FR-22 (consulta) e FR-23 (Could) são dessa pasta no INDEX. |
| Validar um bilhete numa viagem cancelada | `ticket-validation` | Regra de validação; ver OQ-1. A DV-03 só diz que os bilhetes já validados continuam válidos. |
| Cancelamentos parciais e percurso alternativo calculado | Excluídos | DV-03. |
| Deteção automática de perturbações (GPS, feeds externos) | Fora do produto | A-04; `product.md`. |
| Apagar perturbações | Não existe | DV-12: as perturbações terminam, não são apagadas. |
| Publicar `disruption.ended` quando uma perturbação expira sozinha (job periódico) | Could | FD-06. |

## 2. Passagens do enunciado que suportam a funcionalidade

| Ref. | Passagem (enunciado v1.1, página) | Uso |
|---|---|---|
| S-1 | p. 7: "*Information presented to passengers should consider known changes to normal operation.*" | Vista efetiva (FR-4) |
| S-2 | p. 7: "*During operation, scheduled trips may be delayed, cancelled, diverted, or otherwise disrupted.*" | Tipos de perturbação (FR-6) |
| S-3 | p. 7: "*Disruptions may affect a complete line, individual stops, particular trips, or periods of operation.*" | Alvos e intervalo (FR-7) |
| S-4 | p. 7: "*Information about disruptions should be reflected in the information provided to passengers.*" | Consultas refletem as perturbações (FR-8) |
| S-5 | p. 7: "*Operational staff require mechanisms for … registering and managing disruptions.*" | Registo, alteração e fim pelo pessoal |
| S-6 | p. 7: "*Changes made by operational staff may affect information already being used by passengers and may result in notifications being generated.*" | Evento para `notifications` |
| S-7 | pp. 7–8: "*…schedules, trips, disruptions, … change over time. Historical information may be relevant for understanding previous system activity and operation.*" | Histórico (DV-12, FR-23) |
| S-8 | p. 8: "*The system should also handle communication failures without causing unintended effects…*" | Idempotência dos pedidos e dos eventos |
| S-9 | p. 9: "*Appropriate handling of retries and duplicate messages or operations*" | Idempotência e *outbox* |

## 3. Atores, entradas, saídas e dependências

| Elemento | Descrição |
|---|---|
| Atores | **Pessoal** (`staff`): regista, altera e termina perturbações; vê todas. **Passageiro** ou **anónimo**: consulta viagens e perturbações em vigor (A-01). **`notification-service`**: consome os eventos (sem chamar o Core). |
| Entradas | Tipo (`delay`, `cancellation`, `diversion`, `closure`); alvos (`lineIds`, `stopIds`, `tripIds`); `startsAt` e `endsAt` opcional (UTC); efeito (minutos de atraso, paragens não servidas); descrição opcional; `Idempotency-Key`; `expectedVersion` na alteração e no fim. O autor vem do token. |
| Saídas | Perturbação com ID, versão e estado calculado; vista efetiva de uma viagem numa data; listas de perturbações; linha em `audit_log` por operação; evento no *outbox* por operação, publicado em `metro.events`; erros em Problem Details. |
| Componentes | `frontend` → Nginx → `core-api` (módulo `disruptions`) → PostgreSQL `metro_core`; *relay* do *outbox* → RabbitMQ (`metro.events`) → `notification-service`. |
| Dependências | **`network-consultation`** (David): tabelas `lines`, `stops`, `line_stops`, `trips`, `trip_stop_times` e *seed* com IDs fixos (contrato `network-model.md`); endpoint da viagem onde entra a vista efetiva (FD-09). **`accounts-access`** (Bruno): `requireRole('staff')`, `optionalAuth`/`public()`, `signTestToken` (contrato `auth-token.md`) e `audit.record(tx, …)` (DV-10). **Plataforma** (Gonçalo): `@metro/shared` e CI com PostgreSQL e RabbitMQ (P-F1, P-F2). **Contrato do evento** (`backend/contracts/events/`, produzido por esta funcionalidade no prompt C). **ADR** por escrever: ADR-0003 (HTTP + RabbitMQ), ADR-0005 (*outbox*), ADR-0006 (sobreposição ao plano). |

## 4. Ambiguidades e lacunas

| ID | Lacuna/ambiguidade | Tratamento |
|---|---|---|
| AMB-1 | As viagens do *seed* derivam do horário do tipo de dia e existem em qualquer data (contrato do modelo de rede). Uma perturbação numa "viagem" afeta todos os dias ou um só? | FD-02: o intervalo seleciona as ocorrências pela partida. |
| AMB-2 | "*periods of operation*" (S-3): dimensão temporal de um alvo, ou perturbação de toda a rede sem alvo? | FD-02: é o intervalo; toda a perturbação tem pelo menos um alvo. |
| AMB-3 | Encerramento de quê? De uma paragem, ou de uma linha (que na prática é um cancelamento)? | FD-01: o encerramento aplica-se a paragens. |
| AMB-4 | Que alvos fazem sentido para cada tipo (ex.: atraso numa paragem)? | FD-01. |
| AMB-5 | A DV-03 fixa a precedência, mas não diz como se mostra uma viagem com vários tipos ao mesmo tempo, nem se o atraso continua a aparecer numa viagem desviada. | FD-03. |
| AMB-6 | "*Alteração/encerramento atualiza âmbito e aplicação temporal*" (FR-7): o que se pode alterar? E o tipo? | FD-05. |
| AMB-7 | A §9.1 pede identificador da operação no registo. E na alteração e no fim? E alterações concorrentes? | FD-07. |
| AMB-8 | O estado `active`/`ended` da §9.2 não diz o que acontece quando o fim previsto passa sem ação do pessoal, nem a uma perturbação ainda por começar. | FD-04, FD-06 (decisão do Miguel, 7/12). |
| AMB-9 | Depois de terminada, a perturbação continua a aparecer nas viagens que já tinham partido? (§9.1: "volta a mostrar a situação vigente sem perder o histórico".) | FD-04: intervalo efetivo `[startsAt, min(endsAt, endedAt))`. |
| AMB-10 | Onde entra a vista efetiva, se o endpoint da viagem pertence a `network-consultation`? | FD-09. |
| AMB-11 | Uma viagem cancelada aceita validações? | OQ-1 (decide `ticket-validation`). |

## 5. Pressupostos e decisões

### 5.1. Herdados do projeto (não são requisitos do enunciado)

- **A-01**: a consulta é pública, sem conta.
- **A-04**: sem GPS nem feeds externos; o pessoal introduz as perturbações.
- **A-09 / DV-11**: instantes em UTC; horários em hora local de Lisboa, com os instantes das viagens calculados com `Europe/Lisbon`.
- **D-04**: *outbox* transacional, *relay* e consumidores idempotentes.
- **D-05**: as perturbações sobrepõem-se ao plano sem o apagar.
- **D-08**: chave de idempotência ligada ao conteúdo; mesma chave com dados diferentes é conflito.
- **D-Q05 / DV-03**: tipos `delay`, `cancellation`, `diversion`, `closure`; precedência cancelamento > desvio/encerramento > atraso; atrasos sobrepostos → conta o maior; sem cancelamentos parciais (a viagem inteira); o desvio guarda a lista das paragens não servidas, sem percurso calculado; bilhetes já validados continuam válidos.
- **DV-08**: os 4 tipos de perturbação são também as 4 preferências de notificação; o evento tem de levar o tipo.
- **DV-09**: só as perturbações geram notificações (`disruption.registered`, `disruption.updated`, `disruption.ended`); o *payload* leva os alvos já expandidos (plano da equipa, contrato do evento).
- **DV-10**: papéis `passenger` e `staff`; cada operação de pessoal grava `actor_id`, `action`, `entity`, `entity_id`, `at` e o estado novo em JSON em `audit_log`.
- **DV-12**: nada se apaga; as perturbações terminam.
- **Princípios 6, 7, 8, 15, 16**: *outbox*; idempotência; consumidores deduplicam; autorização no backend; só o pessoal altera perturbações.

### 5.2. Decisões desta funcionalidade

Propostas pelo agente e aceites pelo Miguel a 7/12, salvo indicação. **FD-01 e FD-03 têm de ser confirmadas pelo revisor (David) em `review.md`**, porque definem regras de negócio que a DV-03 não fixou e o que o endpoint da viagem dele mostra.

| ID | Decisão | Justificação |
|---|---|---|
| FD-01 | Alvos permitidos por tipo: **atraso** → linhas e/ou viagens; **cancelamento** → linhas e/ou viagens; **desvio** → linhas e/ou viagens, com `notServedStopIds` não vazio, e cada paragem não servida tem de pertencer a cada linha alvo e à linha de cada viagem alvo; **encerramento** → paragens. Outra combinação é recusada (`422`). Uma perturbação tem pelo menos um alvo. | Cobre "linha completa, paragens, viagens" (S-3) sem combinações sem significado (ex.: atraso numa paragem). O encerramento de uma linha inteira é um cancelamento da linha. |
| FD-02 | Uma **ocorrência** de viagem (viagem + data de serviço) é afetada por uma perturbação se o instante UTC da sua **partida** (primeira paragem) estiver no intervalo efetivo (FD-04) e: a viagem é alvo; ou a sua linha é alvo; ou (encerramento) a viagem serve uma paragem alvo. "*Periods of operation*" é o intervalo; não há perturbações sem alvo. Para uma viagem concreta, o pessoal indica o `tripId` e um intervalo que cubra essa partida. | As viagens existem em qualquer data (contrato do modelo de rede); a partida é um critério único e verificável. |
| FD-03 | **Vista efetiva** de uma ocorrência: um único estado `scheduled` < `delayed` < `diverted` < `cancelled` (estados do `product.md`), o de maior precedência entre as perturbações que a afetam. Encerramento conta como `diverted`; as paragens não servidas são a união das de desvios e encerramentos. Os minutos de atraso (o maior, DV-03) só se mostram quando `delayed` é o estado efetivo. O atraso desloca uniformemente todas as passagens da viagem. A resposta mantém as horas planeadas, acrescenta as previstas quando há atraso e lista as perturbações aplicadas (ID, tipo, versão). | Aplica a precedência da DV-03 com um estado único, como no `product.md`; o plano original continua visível (FR-4, "além do plano original"). |
| FD-04 | **Intervalo:** `startsAt` obrigatório; `endsAt` opcional (sem `endsAt`, vale até ser terminada); se existir, `startsAt < endsAt`. `startsAt` no passado é permitido (registar uma perturbação já em curso). **Intervalo efetivo** = `[startsAt, min(endsAt, endedAt))`, onde `endedAt` só existe depois do fim manual e os valores em falta contam como infinito. | Decisão do Miguel (7/12). O fim previsto funciona sem ação do pessoal; terminar não apaga o efeito nas viagens que já tinham partido, o que mantém o histórico (S-7). |
| FD-05 | **Alteração:** pode mudar alvos, `startsAt`, `endsAt`, efeito e descrição; **não** o tipo (para mudar o tipo, termina-se e regista-se outra). Uma perturbação terminada (`endedAt` preenchido) não pode ser alterada (`409`). Uma expirada pode (ex.: prolongar `endsAt`). As regras da FD-01 e FD-04 aplicam-se ao resultado. | FR-7 ("atualiza âmbito e aplicação temporal"); mudar o tipo mudaria a preferência de notificação de quem já foi avisado (DV-08). |
| FD-06 | **Estado calculado, não guardado**, para um instante `now`: `ended` se `endedAt` preenchido; senão `expired` se `endsAt ≤ now`; senão `scheduled` se `startsAt > now`; senão `active`. O **fim manual** ("Terminar") grava `endedAt = now`, serve para perturbações sem `endsAt` e para terminar mais cedo, e publica `disruption.ended`. A **expiração** por `endsAt` não publica evento (não há job agendado); um job periódico que publique `disruption.ended` na expiração fica como Could. | Decisão do Miguel (7/12, sessão lateral). Evita um job e estados guardados que ficam desatualizados. |
| FD-07 | **Repetições e concorrência:** registo, alteração e fim exigem `Idempotency-Key` (sem ela, `400`), com o formato e a resposta de repetição de `ticket-purchase` (FD-08 e FD-07 dessa spec: 8–128 caracteres `[A-Za-z0-9_-]`; repetição devolve o mesmo código e corpo com `Idempotency-Replayed: true`). Âmbito da chave: (membro do pessoal, chave). Mesma chave com conteúdo diferente → `409`. Alteração e fim levam `expectedVersion`: se não for a versão atual → `409`, sem efeitos. A versão começa em 1 e sobe 1 em cada alteração e no fim. | D-08; AGENTS.md (registo de perturbação exige chave); a §9.1 devolve "ID/versão". A versão evita que duas alterações concorrentes se sobreponham sem aviso. |
| FD-08 | **Consulta das perturbações:** a lista pública devolve as perturbações `active` e `scheduled` (as "*known changes*" de S-1), filtráveis por linha, paragem ou viagem; o detalhe de uma perturbação é público. O pessoal pode pedir também `expired` e `ended`. | A-01; S-1; o histórico é sobretudo para o pessoal (FR-23). |
| FD-09 | **Integração com a consulta da viagem:** o módulo `disruptions` exporta uma função de serviço que devolve a vista efetiva de uma ou mais ocorrências; o endpoint da viagem de `network-consultation` chama-a e junta o resultado à resposta. A assinatura é combinada com o David e fica escrita no `design.md` (ou no ADR-0006). Até a função real existir, o David usa uma versão que devolve "sem perturbações". | Resposta única para o passageiro e regra de precedência num só sítio; respeita "um módulo não importa o *repository* de outro" (convenções). Decidido pelo Miguel a 7/12 (era a OQ-1 da análise). |
| FD-10 | Uma perturbação pode ter uma **descrição** em texto livre para os passageiros (opcional; limite de tamanho no `design.md`). | O pessoal precisa de explicar a causa ou alternativa (ex.: desvio sem percurso calculado, DV-03); a notificação pode mostrá-la. |

## 6. Requisitos da funcionalidade

| ID | Requisito | Classe e origem | Prioridade |
|---|---|---|---|
| REQ-DIS-01 | O pessoal deve poder registar uma perturbação com tipo, alvos, intervalo, efeito e descrição opcional. O registo devolve o ID, a versão 1 e o estado calculado. Efeito obrigatório por tipo: atraso → minutos de atraso (inteiro positivo); desvio → paragens não servidas; cancelamento e encerramento → nenhum. | E — S-2, S-3, S-5; FR-6, FR-7; D — DV-03, §9.1; FD-01, FD-10 | Must |
| REQ-DIS-02 | Um registo ou alteração inválidos não produzem efeitos: corpo mal formado, campos não previstos ou efeito com formato errado → `400`; alvo inexistente no modelo de rede, combinação tipo × alvo fora da FD-01, paragem não servida que não pertence à linha, ou `endsAt ≤ startsAt` → `422`. | I — §9.1 ("valida alvo e intervalo"); FD-01, FD-04; convenções | Must |
| REQ-DIS-03 | O pessoal deve poder alterar os alvos, o intervalo, o efeito e a descrição de uma perturbação não terminada, indicando a versão que conhece. A alteração sobe a versão em 1. O tipo não muda. Versão desatualizada ou perturbação terminada → `409`, sem efeitos. | E — S-5; FR-7; FD-05, FD-07 | Must |
| REQ-DIS-04 | O pessoal deve poder terminar uma perturbação ("Terminar"), indicando a versão que conhece: grava `endedAt` com o instante do servidor e sobe a versão. A perturbação nunca é apagada e continua consultável. Terminar uma perturbação já terminada → `409`. | E — S-5, S-7; FR-7; D — DV-12; FD-04, FD-06 | Must |
| REQ-DIS-05 | O estado de uma perturbação é calculado em cada leitura segundo a FD-06 (`scheduled`, `active`, `expired`, `ended`) e não depende de nenhuma ação periódica. | D — §9.2; FD-06 | Must |
| REQ-DIS-06 | Registo, alteração e fim exigem `Idempotency-Key` válida (`400` sem ela). Repetir com a mesma chave e o mesmo conteúdo, pelo mesmo membro do pessoal, devolve a resposta original com `Idempotency-Replayed: true`, sem nova perturbação, versão, auditoria ou evento. Mesma chave com conteúdo diferente → `409`, sem efeitos. | E — S-8, S-9; D — D-08, NFR-3; FD-07 | Must |
| REQ-DIS-07 | Só o papel `staff` regista, altera e termina perturbações: sem token ou token inválido → `401`; passageiro → `403`; em ambos os casos sem efeitos. As consultas (lista pública, detalhe, vista efetiva) não exigem conta. | D — princípios 15, 16; A-01; DV-10 | Must |
| REQ-DIS-08 | Cada registo, alteração e fim grava, na mesma transação, o estado da perturbação, uma linha em `audit_log` (autor do token, ação, `disruption`, ID, instante UTC, estado novo em JSON) e um evento no *outbox*. Se alguma escrita falhar, nenhuma fica. | D — §9.1, D-04, DV-10; FR-22 (base); princípio 6 | Must |
| REQ-DIS-09 | O evento gravado é `disruption.registered`, `disruption.updated` ou `disruption.ended`, com o envelope das convenções e um *payload* com tipo, efeito, intervalo, versão da perturbação e os `lineIds`, `stopIds` e `tripIds` afetados já expandidos, segundo o contrato em `backend/contracts/events/`. A expiração por `endsAt` não gera evento. | D — DV-09, DV-08, plano da equipa (contrato do evento); E — S-6; FD-06 | Must |
| REQ-DIS-10 | Um *relay* publica no *exchange* `metro.events` (routing key = `eventType`) cada evento confirmado no *outbox*, pelo menos uma vez, mesmo depois de reiniciar; um evento de uma transação abortada nunca é publicado. Com o RabbitMQ indisponível, o registo continua a ser aceite e o evento é publicado quando o RabbitMQ voltar. | D — D-04, NFR-4; E — S-8; NFR-1 (o pessoal não depende do *broker*) | Must |
| REQ-DIS-11 | A consulta de uma viagem numa data deve apresentar a vista efetiva da FD-03 (estado, horas planeadas, horas previstas com atraso, paragens não servidas e perturbações aplicadas), considerando só as perturbações cujo intervalo efetivo (FD-04) contém a partida da ocorrência (FD-02). O plano guardado não é alterado. | E — S-1, S-4; FR-4, FR-8; D — D-05, DV-03; FD-02, FD-03, FD-04, FD-09 | Must |
| REQ-DIS-12 | Qualquer pessoa deve poder consultar a lista das perturbações `active` e `scheduled`, filtrável por linha, paragem ou viagem, e o detalhe de uma perturbação (com versão e estado). O pessoal pode incluir `expired` e `ended`. | E — S-1, S-4; FR-8; FD-08 | Should |
| REQ-DIS-13 | O histórico de uma perturbação mantém-se: perturbações terminadas e expiradas continuam na base e consultáveis pelo pessoal, e cada versão pode ser reconstruída a partir das linhas de `audit_log` dessa perturbação. | E — S-7; D — DV-12, DV-10; FR-23 (parte desta funcionalidade) | Should |
| REQ-DIS-14 | A aplicação web deve ter uma página do pessoal para listar, registar, alterar e terminar perturbações através da API, reutilizando a mesma chave quando repete um pedido que falhou. | E — S-5; DV-06 (o dono faz as páginas) | Should — **bloqueado** pelo login de `accounts-access` |
| REQ-DIS-15 | A página de consulta de uma viagem deve mostrar o estado efetivo, as horas previstas e as paragens não servidas, além do plano original. | E — S-1, S-4; FR-4 | Should — depende da página de viagem de `network-consultation` |

## 7. Cenários de aceitação

Dados comuns a todos os cenários:

- base de dados com o *seed* do modelo de rede (contrato `network-model.md`, IDs fixos): `L1` é uma linha; `S_in` e `S_in2` são paragens de `L1` que não são a primeira; `S_out` é uma paragem que não pertence a `L1`; `T1` e `T2` são viagens de `L1` num dia útil, com partidas `T1` antes de `T2`, ambas a servir `S_in`;
- `D` é uma data de dia útil; `dep(T, D)` é o instante UTC da partida da ocorrência de `T` em `D`;
- `ST1` e `ST2` são membros do pessoal e `P1` é um passageiro, com tokens de `signTestToken` (contrato `auth-token.md`);
- `K1`…`K9` são chaves válidas e distintas (FD-07);
- "contagens" são as linhas de `disruptions`, de `audit_log` com `entity = 'disruption'` e de `outbox_events` (nomes finais no `design.md`);
- as horas "agora" são controladas pelo teste (relógio injetado) quando o cenário depende delas.

Os caminhos são os da web (`/api/v1/...`); o backend monta `/v1/...`. A forma exata do endpoint da viagem vem do contrato do modelo de rede e do `design.md`.

| ID | Requisito | Dado / Quando / Então |
|---|---|---|
| AC-01 | REQ-DIS-01, 05, 08, 09 | **Dado** nenhuma perturbação, **quando** `ST1` faz `POST /api/v1/disruptions` com `K1` e `{type: "delay", tripIds: [T1], startsAt: dep(T1,D) − 1 h, endsAt: dep(T1,D) + 1 h, delayMinutes: 10}`, **então** recebe `201` com `id`, `version = 1`, `status = "active"` (agora entre `startsAt` e `endsAt`) e os dados enviados. **E** há 1 perturbação, 1 linha de auditoria com `actor_id = ST1` e `action` de registo, e 1 evento `disruption.registered` no *outbox* cujo *payload* valida contra o JSON Schema e contém `T1` em `tripIds`, `type = "delay"` e `version = 1`. |
| AC-02 | REQ-DIS-06 | **Dado** AC-01 concluído, **quando** `ST1` repete o mesmo pedido com `K1`, **então** recebe `201` com o mesmo corpo e `Idempotency-Replayed: true`. **E** as contagens continuam 1, 1, 1. |
| AC-03 | REQ-DIS-06 | **Dado** AC-01 concluído, **quando** `ST1` envia `K1` com `delayMinutes: 20`, **então** recebe `409` (Problem Details). **E** as contagens continuam 1, 1, 1. |
| AC-04 | REQ-DIS-06 | **Quando** `ST1` regista sem `Idempotency-Key`, ou com uma chave de 3 caracteres, **então** recebe `400` e as contagens ficam a 0. |
| AC-05 | REQ-DIS-07 | **Quando** o registo é feito sem token, ou com token de `P1`, **então** recebe `401` e `403` respetivamente, e as contagens ficam a 0. **E** `GET /api/v1/disruptions` sem token responde `200`. |
| AC-06 | REQ-DIS-02 | **Quando** `ST1` regista (cada caso com chave nova): (a) `endsAt = startsAt`; (b) `lineIds` com um UUID inexistente; (c) `{type: "delay", stopIds: [S_in]}`; (d) `{type: "diversion", lineIds: [L1], notServedStopIds: [S_out]}`; (e) `{type: "closure", lineIds: [L1]}`, **então** recebe `422` em cada caso. **E**, com `delayMinutes: 0` ou um campo `actorId` no corpo, recebe `400`. **E** as contagens ficam a 0. |
| AC-07 | REQ-DIS-03, 08, 09 | **Dado** AC-01 concluído, **quando** `ST2` faz `PATCH /api/v1/disruptions/{id}` com `K2` e `{expectedVersion: 1, delayMinutes: 15, endsAt: dep(T2,D) + 1 h}`, **então** recebe `200` com `version = 2` e os novos valores. **E** há 2 linhas de auditoria (a nova com `actor_id = ST2`) e um evento `disruption.updated` com `version = 2`. |
| AC-08 | REQ-DIS-03 | **Dado** AC-07 concluído, **quando** `ST1` altera com `K3` e `expectedVersion: 1`, **então** recebe `409` e a perturbação continua na versão 2, sem nova auditoria nem evento. |
| AC-09 | REQ-DIS-03 | **Dado** AC-01 concluído, **quando** dois pedidos de alteração com chaves diferentes e `expectedVersion: 1` são enviados ao mesmo tempo, **então** um recebe `200` e o outro `409`. **E** a versão final é 2, com 2 linhas de auditoria e 1 evento `disruption.updated`. |
| AC-10 | REQ-DIS-03, 02 | **Dado** AC-01 concluído, **quando** `ST1` altera com `{expectedVersion: 1, type: "cancellation"}`, **então** recebe `400` e nada muda. |
| AC-11 | REQ-DIS-04, 05, 08, 09, 13 | **Dado** AC-01 concluído, **quando** `ST1` faz `POST /api/v1/disruptions/{id}/end` com `K4` e `{expectedVersion: 1}`, **então** recebe `200` com `status = "ended"`, `endedAt` igual ao instante do servidor e `version = 2`. **E** há um evento `disruption.ended` com `version = 2`. **E** `GET /api/v1/disruptions/{id}` continua a devolver a perturbação. |
| AC-12 | REQ-DIS-03, 04 | **Dado** AC-11 concluído, **quando** `ST1` tenta alterar (com `expectedVersion: 2`) ou terminar de novo com chaves novas, **então** recebe `409` em ambos, sem nova auditoria nem evento. **E** repetir o pedido de AC-11 com `K4` devolve a resposta original com `Idempotency-Replayed: true`. |
| AC-13 | REQ-DIS-11 | **Dado** AC-01 concluído, **quando** um cliente sem token consulta `T1` na data `D`, **então** a viagem vem com `status = "delayed"`, `delayMinutes = 10`, as horas planeadas iguais às de uma consulta sem perturbações, cada hora prevista = planeada + 10 min, e a perturbação de AC-01 na lista das aplicadas. **E** consultar `T1` noutro dia útil fora do intervalo devolve `status = "scheduled"`. |
| AC-14 | REQ-DIS-11 | **Dado** dois atrasos ativos sobre `T1` em `D`, de 5 e 15 min, **quando** se consulta `T1` em `D`, **então** `status = "delayed"` e `delayMinutes = 15`. |
| AC-15 | REQ-DIS-11 | **Dado** um atraso de 10 min sobre `L1` e um cancelamento de `T1`, ambos a cobrir `dep(T1,D)`, **quando** se consulta `T1` em `D`, **então** `status = "cancelled"`, sem horas previstas, com as duas perturbações na lista das aplicadas. **E** `T2` (só com o atraso) vem `delayed`. |
| AC-16 | REQ-DIS-11 | **Dado** um desvio de `L1` com `notServedStopIds: [S_in]` e um encerramento de `S_in2`, ambos a cobrir `dep(T1,D)`, **quando** se consulta `T1` em `D`, **então** `status = "diverted"` e as paragens não servidas são exatamente `S_in` e `S_in2`. |
| AC-17 | REQ-DIS-11, FD-02 | **Dado** um encerramento de `S_in` com `startsAt` entre `dep(T1,D)` e `dep(T2,D)` e sem `endsAt`, **quando** se consultam `T1` e `T2` em `D`, **então** `T1` vem `scheduled` e `T2` vem `diverted` com `S_in` não servida. |
| AC-18 | REQ-DIS-05, 09, 11 | **Dado** um atraso sobre `L1` com `endsAt` entre `dep(T1,D)` e `dep(T2,D)`, e "agora" depois de `endsAt`, **quando** se consulta a perturbação e as viagens em `D`, **então** a perturbação vem `status = "expired"`, `T1` vem `delayed` e `T2` vem `scheduled`. **E** não há nenhum evento `disruption.ended` no *outbox*. |
| AC-19 | REQ-DIS-04, 11 | **Dado** um atraso sobre `L1` sem `endsAt` que começa antes de `dep(T1,D)`, **quando** o pessoal o termina num instante entre `dep(T1,D)` e `dep(T2,D)`, **então** a consulta em `D` mostra `T1` `delayed` e `T2` `scheduled`. **E** a perturbação continua consultável com `status = "ended"` (teste "Consulta da operação" da §9.1). |
| AC-20 | REQ-DIS-05, 12 | **Dado** quatro perturbações sobre `L1`, uma em cada estado (`scheduled`, `active`, `expired`, `ended`), **quando** um cliente sem token pede `GET /api/v1/disruptions?lineId=L1`, **então** recebe só a `scheduled` e a `active`, cada uma com o seu `status`. **E**, quando `ST1` pede a lista incluindo terminadas e expiradas, recebe as quatro. **E** o mesmo pedido feito por `P1` não inclui as terminadas nem as expiradas. |
| AC-21 | REQ-DIS-08 | **Dado** que a escrita do evento no *outbox* é forçada a falhar no teste, **quando** `ST1` regista uma perturbação válida com `K5`, **então** o pedido falha com erro do servidor em Problem Details e as contagens de perturbações, auditoria e *outbox* ficam a 0. |
| AC-22 | REQ-DIS-10 | **Dado** um evento confirmado no *outbox* e um evento escrito numa transação abortada, **quando** o *relay* corre, **então** só o primeiro chega a uma fila ligada a `metro.events` com routing key `disruption.registered`, com o mesmo `eventId`, e fica com `published_at` preenchido. **E**, se o *relay* for parado antes de publicar e reiniciado, o evento confirmado é publicado. |
| AC-23 | REQ-DIS-10 | **Dado** o RabbitMQ parado, **quando** `ST1` regista uma perturbação com `K6`, **então** recebe `201` e o evento fica no *outbox* sem `published_at`. **E**, depois de o RabbitMQ voltar, o evento é publicado sem novo pedido nem reinício do `core-api`. |
| AC-24 | REQ-DIS-13 | **Dado** AC-07 e AC-11 concluídos para a mesma perturbação, **quando** se leem as linhas de `audit_log` dessa perturbação por ordem de instante, **então** há 3 linhas, com versões 1, 2 e 3 no estado novo em JSON, e os autores `ST1`, `ST2`, `ST1`. |
| AC-25 | REQ-DIS-14 | **Dado** `ST1` com sessão iniciada na web, **quando** regista na página "Perturbações" um atraso de 10 min em `L1` e a primeira tentativa falha por erro de rede depois de chegar ao Core, e a página repete o pedido, **então** a lista da página mostra a perturbação uma vez, com versão 1, e a base tem 1 perturbação (a repetição usou a mesma chave). **E**, depois de "Terminar" na página, a perturbação aparece como terminada. |
| AC-26 | REQ-DIS-15 | **Dado** o atraso de AC-01, **quando** um visitante sem conta abre a página da viagem `T1` na data `D`, **então** vê a indicação de atraso de 10 min, as horas planeadas e as horas previstas. **E**, depois de o pessoal terminar o atraso antes de `dep(T1,D)`, a mesma página mostra só o plano. |

Teste "Registo de perturbação" da §9.1: AC-01, AC-07 e AC-11 (alvo, intervalo, efeito, autoria e versão). Teste "Consulta da operação" da §9.1, parte desta funcionalidade: AC-13 e AC-19. Cenários de falha: AC-02, AC-03, AC-05, AC-08, AC-09, AC-21, AC-22, AC-23.

## 8. Requisitos não funcionais aplicáveis

- **NFR-1:** o registo de perturbações não depende do `notification-service` nem do RabbitMQ estar disponível (AC-23); as consultas de viagens não dependem dos eventos.
- **NFR-3 / NFR-4:** idempotência dos pedidos (REQ-DIS-06) e *outbox* com publicação pelo menos uma vez (REQ-DIS-10); os consumidores deduplicam por `eventId` (contrato do evento; `notifications`).
- **NFR-5:** autorização no backend; o autor vem do token, nunca do corpo (AC-06).
- **NFR-6:** o `correlationId` do evento e os logs da operação ligam o pedido do pessoal, a perturbação e o evento (demonstrado em `observability`).
- Instantes em UTC, ISO 8601 com `Z`; IDs UUID v7; erros em Problem Details (convenções). Não se fixam metas de latência (DV-13).

## 9. Questões em aberto

| ID | Questão | Bloqueia? |
|---|---|---|
| OQ-1 | Uma viagem cancelada aceita validações de bilhetes? Decide `ticket-validation` (João). Sugestão enviada: não acrescentar a regra (aceitar), para a transação da validação não depender das perturbações. | Não bloqueia esta funcionalidade. |
| OQ-2 | Como se expandem os alvos no *payload* do evento (ex.: que `tripIds` leva uma perturbação de linha, e que `lineIds` leva um encerramento de paragem). Decidido no contrato do evento (`backend/contracts/events/README.md`, "Expansão dos alvos", PR #18). | Sim: REQ-DIS-09 até o PR #18 ser aceite. |
| OQ-3 | Assinatura da função da vista efetiva (FD-09), a combinar com o David. | Sim: REQ-DIS-11 até estar no `design.md` ou no ADR-0006. |
| OQ-4 | ADR-0003, ADR-0005 (dono: Miguel) e ADR-0006 (David com Miguel) estão "por escrever" em `Documentation/adr/README.md`. | Sim: as tarefas de mensageria, *outbox* e vista efetiva (princípio 21). Não bloqueia a spec. |

**A confirmar pela equipa:** FD-01 e FD-03 (revisor David, em `review.md`). As restantes FD foram aceites pelo Miguel a 7/12; a FD-04 e a FD-06 vêm da decisão tomada numa sessão lateral.
