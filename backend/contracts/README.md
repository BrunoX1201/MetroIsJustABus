# Contratos

Esta pasta é a **fonte de verdade das interfaces** entre serviços e entre funcionalidades. Princípio 3: os serviços só comunicam pelas APIs REST documentadas em OpenAPI ou pelos eventos publicados no RabbitMQ. Princípio 4: nenhuma interface muda sem mudar antes o contrato. O código implementa o contrato; se os dois divergirem, quem está errado é o código, ou então o contrato muda primeiro, num PR revisto por quem o usa.

## Formato

| O que liga | Formato | Ficheiro |
|---|---|---|
| Pedidos HTTP (web → backend, ou entre backends) | OpenAPI 3.1 (YAML) | `openapi/<serviço>.yaml`, um por serviço (ex.: `openapi/core-api.yaml`). Cada funcionalidade acrescenta os seus `paths`; puxa `main` antes de editar. |
| Eventos no RabbitMQ | JSON Schema (draft 2020-12), um ficheiro por tipo e versão | `events/<eventType>.v<schemaVersion>.schema.json` (ex.: `events/disruption.registered.v1.schema.json`) |
| Tabelas do Core usadas por várias funcionalidades, e interfaces internas (funções de serviço exportadas, *middleware*) | Markdown | `<nome>.md` nesta pasta |
| Correlação e endpoints operacionais transversais | Markdown + OpenAPI por serviço | [`observability.md`](observability.md), `openapi/core-api.yaml`, `openapi/validation-service.yaml`, `openapi/notification-service.yaml` (TASK-OBS-02; ADR-0011) |

Todo o contrato tem **pelo menos um exemplo completo e válido** (um pedido e resposta, um evento, umas linhas do *seed*). É o exemplo que os consumidores copiam para os testes.

## Os 4 contratos do Dia 0

São as únicas dependências reais entre funcionalidades (plano da equipa, "Dependências entre funcionalidades"). Escrevem-se primeiro para que cada pessoa trabalhe contra o contrato e não à espera do código de outra.

| Contrato | Ficheiro(s) | Produz (dono) | Consome (revê o PR) | Depende de | Estado |
|---|---|---|---|---|---|
| Token de autenticação | `auth-token.md` | `accounts-access` (Bruno) | todas; revêem João (token de serviço da validação) e Miguel | DV-07, DV-10; DV-17, DV-18, DV-20 | aceite ([#25](https://github.com/BrunoX1201/MetroIsJustABus/pull/25)) |
| Modelo de rede e *seed* | `network-model.md` | `network-consultation` (David) | `ticket-validation` (João), `disruptions` (Miguel), `staff-management` (David) | DV-11; ADR-0006 (versionamento, D-05), que depende de DV-03 | aceite ([PR #20](https://github.com/BrunoX1201/MetroIsJustABus/pull/20)) |
| Bilhete | `tickets.md` | `ticket-purchase` (Bruno) | `ticket-validation` (João) | DV-01, DV-02; DV-19 | aceite ([#26](https://github.com/BrunoX1201/MetroIsJustABus/pull/26)) |
| Evento de perturbação | `events/disruption.*.v1.schema.json` + `events/README.md` | `disruptions` (Miguel) | `notifications` (Miguel); como o dono é o mesmo, revê David (par de revisão do Miguel) | DV-03, DV-09 | alterado ([#35](https://github.com/BrunoX1201/MetroIsJustABus/pull/35); aceite no [#18](https://github.com/BrunoX1201/MetroIsJustABus/pull/18)) |

Valores de "Estado": `por escrever` · `em PR` (com ligação) · `aceite` · `alterado` (com ligação ao PR da alteração).

## Conteúdo mínimo de cada um

Cada contrato responde a estas perguntas. As marcadas **por resolver** são pontos em que as fontes atuais se contradizem ou são omissas: o contrato decide-os, ou leva-os ao grupo como `DV-nn` novo. Não se inventam regras de negócio.

### `auth-token.md` (Bruno)

- Algoritmo e segredo: HS256, variável `AUTH_JWT_SECRET` (nunca o valor). Claims (`sub` UUID, `role`, `exp`) e tempo de vida (15 min, plano da equipa).
- Papéis válidos (DV-10) e o que cada um pode fazer em termos gerais.
- Como chega o token (`Authorization: Bearer`) e as respostas `401`/`403` em Problem Details.
- *Middleware* partilhado: `requireRole(role)`, `optionalAuth()` e o marcador `publicRoute()` das convenções (rotas sem papel nem `publicRoute()` são recusadas), em `backend/shared/src/auth.ts`. Para testes: `signTestToken({ sub, role })`.
- Compatibilidade com o JWT interino de `ticket-purchase` (FD-04).
- **Resolvido (DV-17):** o token de serviço. `conventions.md` dizia que os serviços internos aceitam chamadas **vindas do** `core-api`; o plano da equipa tem o `validation-service` a chamar o Core (`POST /v1/internal/validations`). Fica só esse sentido, com o segredo partilhado `SERVICE_TOKEN` (`auth-token.md` §5).
- **Resolvido (DV-18):** *refresh tokens*. Não entram na entrega: só o token de 15 minutos (`auth-token.md` §2).

### `network-model.md` (David)

- O [contrato do modelo de rede](network-model.md) descreve as oito tabelas adotadas no [ADR-0006](../../Documentation/adr/0006-versioned-schedules-and-operational-overlays.md): `lines`, `stops`, `line_stops`, `trips`, `trip_stop_times`, `schedule_versions`, `schedule_stop_times` e `trip_versions`. A equipa aprovou o modelo no [PR #20](https://github.com/BrunoX1201/MetroIsJustABus/pull/20), integrado em `2a1a82d`. Aplicam-se as convenções da base de dados, incluindo UUID v7, datas de auditoria em UTC e nomes de tabela no plural em *snake_case*.
- A versão publicada com início de vigência mais recente até à data de serviço determina o horário. A operação normal rejeita publicações retroativas e conflitos na mesma vigência. Cada versão de viagem preserva o vínculo à versão exata do horário. As perturbações sobrepõem-se ao plano e o histórico é preservado (DV-03 e DV-12).
- O horário recorrente usa a variante semanal da data de serviço original, também para viagens noturnas. Os feriados seguem a variante normal. As horas locais, ao segundo, usam `local_time` e `day_offset`. Os instantes concretos são convertidos de `Europe/Lisbon` para UTC segundo DV-11. A consulta por linha usa a data de serviço e a consulta por paragem usa a data civil local da passagem.
- O **seed operacional** importa os quatro JSON reais do Metrobus fornecidos por Gonçalo: `stops.json`, `trips-DU.json`, `trips-Sab.json` e `trips-Dom.json`. São 5 linhas (U1, U2, U3, S1 e S2), 39 paragens, 18 percursos, 412 entradas no catálogo de percursos, 1 025 horários recorrentes e 16 162 passagens. O contrato preserva os UUIDs de referência e define a extensão reprodutível do mapa. Os conjuntos reduzidos de teste são isolados. Na implementação, os originais ficam em `backend/core-api/seed/metrobus/`, as migrações criam o esquema e um script do Core faz a importação transacional e idempotente. A data de publicação e a vigência original dos horários continuam por confirmar.
- O calendário recorrente cobre as datas com uma versão aplicável. O contrato limita a criação a pedido à janela inclusiva `[hoje − 1 dia, hoje + 30 dias]`, pela data de serviço e com hoje em Lisboa. A consulta devolve `200` com o plano completo, combinando ocorrências existentes, criações elegíveis e previsões sem persistência fora da janela. Cada item tem `scheduleId`, `serviceDate` e `materialized`. Numa previsão, `id` e `tripId` são nulos e o detalhe usa o par horário/data. O erro `materialization-window-exceeded` fica reservado às operações que exigem criar uma ocorrência concreta. A ausência de plano aplicável devolve uma coleção vazia. A vigência inicial começa na primeira instalação menos um dia e é preservada nas repetições do seed.
- Nas perturbações, os `tripIds` dos eventos referenciam os UUIDs dos horários recorrentes. A vista efetiva usa `scheduleId` e a partida prevista para planos concretos e previsões, sem escrever ocorrências. A etiqueta usa `departureLocalTime` e `dayOffset` da primeira passagem. Na validação, `tripId` é o UUID da ocorrência concreta.
- João confirmou que a página do validador obtém `tripId` por linha e data, os testes usam UUIDs fixos e o fluxo interno pode resolver ou materializar a ocorrência. A validação exige `trips.id` existente e dispensa guardar ou expor `trip_version_id`. `occupancy-usage` aplica uma capacidade standard única por omissão associada à viagem concreta, fora do esquema de rede.
- A revisão de ocorrências mantém as versões anteriores e o mesmo `trips.id`. Uma ocorrência materializada é revista se tanto a partida vigente como a nova partida forem posteriores à publicação.
- O PR #20 aprovou o modelo e a janela de materialização. O #41 integrou os eventos e o percurso do plano aplicável (DD-13), após #35/#38. Miguel e David confirmaram no #46 as oito leituras e a representação HTTP dos dois detalhes. A aprovação da PL6 NET e a salvaguarda de vigência em intervalos longos continuam em revisão. As listas permanecem extensão Should. Ver [contrato de rede](network-model.md) e [design NET](../../.ai/sdd/specs/network-consultation/design.md).
- Regras de uso: as outras funcionalidades leem e podem criar chaves estrangeiras para estas tabelas; só o dono as altera, sempre por migração nova; funções de serviço exportadas, se houver (convenções: um módulo não importa o *repository* de outro).

### `tickets.md` (Bruno)

- A tabela `tickets` (base em `ticket-purchase/design.md` §2), com `status`, `journeys_used`, `activated_at` e `expires_at`, e as transições de estado permitidas. Pela DV-01, `activated_at` e `expires_at` são preenchidos na 1.ª validação; `expires_at` só existe nos passes com duração. A coluna `status` guarda só `issued`/`active`/`exhausted`. O `expired` é **calculado, não gravado**: a API devolve `expired` quando `expires_at` ≤ hora do Core (DV-02), tanto na validação como na leitura da carteira (FR-10). É a mesma abordagem da FD-06 de `disruptions`; assim nunca há dois valores que discordem.
- A função `ticketsService.consumeForValidation(tx, ticketId, at)`: entradas, resultado (aceite, ou recusado com um código de motivo estável), erros, e o facto de correr dentro da transação de quem chama. É a única forma de `ticket-validation` mudar o estado de um bilhete.
- O significado de `at`: a hora do Core (DV-02).
- **Resolvido (DV-19):** quem implementa a função. Fica no módulo `tickets`, implementada em `ticket-purchase` (REQ-TP-13); `ticket-validation` chama-a (`tickets.md` §3).

### `events/` (Miguel)

- Envelope comum das convenções: `eventId`, `eventType`, `schemaVersion`, `occurredAt`, `producer`, `correlationId`, `payload`.
- Tipos de evento com o padrão `<aggregate>.<past-fact>` (as convenções já usam `disruption.registered`): um ficheiro de JSON Schema por tipo, para o registo, a alteração e o fim de uma perturbação.
- *Payload* com tudo o que o notification-service precisa sem chamar o Core: `lineIds`, `stopIds` e `tripIds` afetados (já expandidos), tipo, efeito, intervalo e versão da perturbação.
- Transporte: *exchange* `metro.events` (*topic*), *routing key* = `eventType`.
- Garantias para quem consome: entrega pelo menos uma vez, duplicados possíveis, ordem não garantida. O consumidor deduplica por `eventId` e usa a versão da perturbação para ignorar um evento mais antigo do que o que já processou.
- `events/README.md` com a lista dos eventos, quem os publica e quem os consome, e um exemplo válido de cada um.

## Como se faz um contrato do Dia 0

1. **Quando:** depois do merge das decisões (`duvidas.md`) e do **prompt 1** da funcionalidade que o produz, e antes do **prompt 2**. O `design.md` cita o contrato em vez de o repetir.
2. **Branch:** `docs/contract-<nome>` (ex.: `docs/contract-network-model`).
3. **Prompt de contrato** do guia `Documentation/plans/2026-12-05-fluxo-spec-agente.md` (secção "Prompt C"), trocando só `{FUNCIONALIDADE}`. O agente mostra o esboço e os pontos por resolver antes de escrever.
4. **PR pequeno** `docs(contracts): <nome>`, revisto por quem consta da coluna "Consome". Faz-se merge quando pelo menos um consumidor aprovar e não houver nenhum ponto "por resolver".
5. **Implementação:** a migração, o *seed*, o *middleware* ou o publicador têm de coincidir com o contrato, e há um teste que o verifica (ex.: os IDs do *seed* existem depois da migração; cada evento publicado valida contra o seu JSON Schema).

## Mudar um contrato

- Muda-se primeiro o contrato, num PR revisto pelos consumidores, e só depois o código (princípio 4).
- Por omissão, as mudanças são compatíveis com a versão anterior: acrescentar campos ou colunas, nunca remover nem mudar o significado. Uma mudança incompatível num evento cria um `schemaVersion` novo (convenções); numa tabela, faz-se em duas migrações, a segunda numa versão seguinte (plano de deployment, *blue-green*).

## Outros contratos (não são do Dia 0)

Cada endpoint novo tem o seu OpenAPI escrito na fase de spec da funcionalidade, antes do código (`tech-stack.md`, *contract-first*). Exemplos: `ticket-validation` escreve os dois endpoints de validação e os códigos de motivo de recusa, revistos por Bruno e David; `network-consultation` escreve os endpoints de FR-1 a FR-3 que a web usa.

Ficheiros OpenAPI já escritos:

- `openapi/core-api.yaml`: `core-api` (`ticket-purchase`, TASK-TP-02; `accounts-access`, TASK-ACC-02; `disruptions`, TASK-DIS-02; `network-consultation`, PL6; `observability`, TASK-OBS-02; `ticket-validation`, TASK-VAL-02 — `POST /v1/internal/validations`).
- `openapi/notification-service.yaml`: `notification-service` (`notifications`, TASK-NOT-02; `observability`, TASK-OBS-02): subscrições, preferências e caixa de notificações; a web chega-lhe por `/api/notifications`.
- `openapi/validation-service.yaml`: `validation-service` (`observability`, TASK-OBS-02; `ticket-validation`, TASK-VAL-02 — `POST /v1/validations`); a web chega-lhe por `/api/validation`. Os esquemas JSON derivados (draft 2020-12) para validação com `ajv` sem dependências adicionais ficam em `openapi/schemas/ticket-validation/`.
