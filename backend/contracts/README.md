# Contratos

Esta pasta é a **fonte de verdade das interfaces** entre serviços e entre funcionalidades. Princípio 3: os serviços só comunicam pelas APIs REST documentadas em OpenAPI ou pelos eventos publicados no RabbitMQ. Princípio 4: nenhuma interface muda sem mudar antes o contrato. O código implementa o contrato; se os dois divergirem, quem está errado é o código, ou então o contrato muda primeiro, num PR revisto por quem o usa.

## Formato

| O que liga | Formato | Ficheiro |
|---|---|---|
| Pedidos HTTP (web → backend, ou entre backends) | OpenAPI 3.1 (YAML) | `openapi/<serviço>.yaml`, um por serviço (ex.: `openapi/core-api.yaml`). Cada funcionalidade acrescenta os seus `paths`; puxa `main` antes de editar. |
| Eventos no RabbitMQ | JSON Schema (draft 2020-12), um ficheiro por tipo e versão | `events/<eventType>.v<schemaVersion>.schema.json` (ex.: `events/disruption.registered.v1.schema.json`) |
| Tabelas do Core usadas por várias funcionalidades, e interfaces internas (funções de serviço exportadas, *middleware*) | Markdown | `<nome>.md` nesta pasta |

Todo o contrato tem **pelo menos um exemplo completo e válido** (um pedido e resposta, um evento, umas linhas do *seed*). É o exemplo que os consumidores copiam para os testes.

## Os 4 contratos do Dia 0

São as únicas dependências reais entre funcionalidades (plano da equipa, "Dependências entre funcionalidades"). Escrevem-se primeiro para que cada pessoa trabalhe contra o contrato e não à espera do código de outra.

| Contrato | Ficheiro(s) | Produz (dono) | Consome (revê o PR) | Depende de | Estado |
|---|---|---|---|---|---|
| Token de autenticação | `auth-token.md` | `accounts-access` (Bruno) | todas; revêem João (token de serviço da validação) e Miguel | DV-07, DV-10 | por escrever |
| Modelo de rede e *seed* | `network-model.md` | `network-consultation` (David) | `ticket-validation` (João), `disruptions` (Miguel), `staff-management` (David) | DV-11; ADR-0006 (versionamento, D-05), que depende de DV-03 | por escrever |
| Bilhete | `tickets.md` | `ticket-purchase` (Bruno) | `ticket-validation` (João) | DV-01, DV-02 | por escrever |
| Evento de perturbação | `events/disruption.*.v1.schema.json` + `events/README.md` | `disruptions` (Miguel) | `notifications` (Miguel); como o dono é o mesmo, revê David (par de revisão do Miguel) | DV-03, DV-09 | por escrever |

Valores de "Estado": `por escrever` · `em PR` (com ligação) · `aceite` · `alterado` (com ligação ao PR da alteração).

## Conteúdo mínimo de cada um

Cada contrato responde a estas perguntas. As marcadas **por resolver** são pontos em que as fontes atuais se contradizem ou são omissas: o contrato decide-os, ou leva-os ao grupo como `DV-nn` novo. Não se inventam regras de negócio.

### `auth-token.md` (Bruno)

- Algoritmo e segredo: HS256, variável `AUTH_JWT_SECRET` (nunca o valor). Claims (`sub` UUID, `role`, `exp`) e tempo de vida (15 min, plano da equipa).
- Papéis válidos (DV-10) e o que cada um pode fazer em termos gerais.
- Como chega o token (`Authorization: Bearer`) e as respostas `401`/`403` em Problem Details.
- *Middleware* partilhado: `requireRole(role)`, `optionalAuth()` e o marcador `public()` das convenções (rotas sem papel nem `public()` são recusadas), em `backend/shared/src/auth.ts`. Para testes: `signTestToken({ sub, role })`.
- Compatibilidade com o JWT interino de `ticket-purchase` (FD-04).
- **Por resolver:** o token de serviço. `conventions.md` diz que os serviços internos aceitam chamadas **vindas do** `core-api` com token de serviço; o plano da equipa tem o `validation-service` a chamar o Core (`POST /v1/internal/validations`) com token de serviço, ou seja, no sentido inverso. O contrato diz em que sentido, como se emite e como se valida.
- **Por resolver:** *refresh tokens*. As convenções falam em *refresh tokens* rotativos; FD-04 e o plano não. Dizer se entram na entrega.

### `network-model.md` (David)

- As tabelas `lines`, `stops`, `line_stops`, `trips` e `trip_stop_times`: colunas, tipos, nulos, chaves primárias e estrangeiras, restrições únicas. Segue as convenções da base (`id` UUID v7, `created_at`/`updated_at` em UTC, nomes no plural em *snake_case*).
- Como se representa a **ordem das paragens** de uma linha (FR-1) e os **tipos de dia** (`weekday`/`saturday`/`sunday`, e o que acontece nos feriados: DV-11).
- Como se guardam as horas: instante UTC, ou hora local de serviço convertida de `Europe/Lisbon`; o que acontece na mudança de hora (DV-11).
- Se horários e viagens são versionados e como uma perturbação se sobrepõe ao plano sem o apagar (ADR-0006, D-05). Afeta as tabelas, por isso decide-se antes do contrato.
- **Seed** com IDs fixos: as 3 linhas, as 12 paragens e as viagens, cada uma com o UUID literal e o nome. Os testes dos outros usam estes IDs.
- **Por resolver:** o plano pede viagens "para hoje e amanhã". Um *seed* com datas fixas deixa de ter viagens de hoje no dia seguinte, e os testes que dependem disso falham sem ninguém ter mudado nada. O contrato diz como o *seed* garante que há sempre viagens no dia corrente (ex.: viagens derivadas de um horário por tipo de dia).
- Regras de uso: as outras funcionalidades leem e podem criar chaves estrangeiras para estas tabelas; só o dono as altera, sempre por migração nova; funções de serviço exportadas, se houver (convenções: um módulo não importa o *repository* de outro).

### `tickets.md` (Bruno)

- A tabela `tickets` (base em `ticket-purchase/design.md` §2), com `status` alargado aos estados de DV-01 e `journeys_used`, e as transições de estado permitidas.
- A função `ticketsService.consumeForValidation(tx, ticketId, at)`: entradas, resultado (aceite, ou recusado com um código de motivo estável), erros, e o facto de correr dentro da transação de quem chama. É a única forma de `ticket-validation` mudar o estado de um bilhete.
- O significado de `at`: hora do validador, do Core ou com tolerância (DV-02).
- **Por resolver:** quem implementa a função. O plano deixa em aberto se é um REQ novo em `ticket-purchase` ou uma tarefa de `ticket-validation`. O contrato diz quem.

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
