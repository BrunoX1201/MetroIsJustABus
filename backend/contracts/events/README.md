# Eventos

Contratos dos eventos publicados no RabbitMQ (princípios 3 a 5; formato em `../README.md`). Cada tipo de evento tem um JSON Schema (draft 2020-12) por versão, `<eventType>.v<schemaVersion>.schema.json`, e pelo menos um exemplo válido em `examples/`.

**Estado:** contrato do Dia 0 de `disruptions`, versão 1, 2026-12-07; revisto a 2026-12-09 (viagens = horários recorrentes do #20, etiqueta com `departureLocalTime` e `dayOffset`), antes de haver produtor ou consumidor. Esta revisão é incompatível e foi feita na própria v1, como exceção única (ver "Exceção antes da implementação"). Fontes: `Documentation/Requirements.md` §9.1 (fluxo Notificação), DV-03, DV-08, DV-09 e DV-12 (`Documentation/plans/duvidas.md`), `.ai/steering/conventions.md` (secção Events), plano da equipa ("Dependências entre funcionalidades") e `.ai/sdd/specs/disruptions/requirements.md` (REQ-DIS-09, REQ-DIS-10, FD-01 a FD-06).

## Lista de eventos

| `eventType` | Schema | Publica | Consome | Quando |
|---|---|---|---|---|
| `disruption.registered` | [`disruption.registered.v1.schema.json`](disruption.registered.v1.schema.json) | `core-api` (`disruptions`) | `notification-service` (`notifications`) | O pessoal regista uma perturbação (REQ-DIS-01). |
| `disruption.updated` | [`disruption.updated.v1.schema.json`](disruption.updated.v1.schema.json) | `core-api` (`disruptions`) | `notification-service` (`notifications`) | O pessoal altera alvos, intervalo, efeito ou descrição (REQ-DIS-03). |
| `disruption.ended` | [`disruption.ended.v1.schema.json`](disruption.ended.v1.schema.json) | `core-api` (`disruptions`) | `notification-service` (`notifications`) | O pessoal termina a perturbação com "Terminar" (REQ-DIS-04). **Não** é publicado quando a perturbação expira sozinha por `endsAt` (FD-06). |

Os schemas são autossuficientes: cada ficheiro tem o envelope completo e as suas definições em `$defs`, sem `$ref` para outros ficheiros. Usam `pattern` em vez de `format`, para validarem sem extensões (por exemplo, sem `ajv-formats`).

## Envelope

Igual em todos os eventos (convenções).

| Campo | Tipo | Regra |
|---|---|---|
| `eventId` | string, UUID v7 | Único por evento. Chave de deduplicação do consumidor. Repete-se igual em cada reentrega. |
| `eventType` | string | Um dos tipos da lista. É também a *routing key*. |
| `schemaVersion` | inteiro | `1` nestes schemas. |
| `occurredAt` | string, ISO 8601 UTC com `Z` | Instante da operação no Core (o mesmo que fica na perturbação e na auditoria). |
| `producer` | string | `"core-api"`. |
| `correlationId` | string, 1–128 caracteres no schema v1 | Nos eventos novos, o `traceId` efetivo do pedido do pessoal que originou o evento: 32 hex minúsculos não nulos (`observability.md`, ADR-0011). O schema mantém a margem 1–128 para eventos v1 já gravados e compatibilidade; o teste do produtor impõe o novo formato. |
| `payload` | objeto | Ver abaixo. |

## Payload

A mesma forma nos três eventos: é sempre o estado da perturbação **depois** da operação.

| Campo | Tipo | Regra |
|---|---|---|
| `disruptionId` | UUID v7 | ID da perturbação. |
| `version` | inteiro | `1` em `registered`; `≥ 2` em `updated` e `ended`. Sobe 1 em cada operação (FD-07). |
| `type` | `delay` · `cancellation` · `diversion` · `closure` | Não muda numa alteração (FD-05). Corresponde às 4 preferências de notificação (DV-08). |
| `startsAt` | instante UTC | Início do intervalo. |
| `endsAt` | instante UTC ou `null` | Fim previsto; `null` = até ser terminada (FD-04). |
| `endedAt` | instante UTC ou `null` | Só preenchido em `disruption.ended`. |
| `effect` | objeto | Depende do tipo: `delay` → `{delayMinutes}` (inteiro ≥ 1); `diversion` → `{notServedStops: [{id, name}]}` (não vazio); `cancellation` e `closure` → `{}`. Na API o desvio recebe `notServedStopIds`; no evento vão também os nomes. |
| `description` | string ou `null` | Texto livre para os passageiros (FD-10). |
| `targets` | objeto | Os alvos tal como o pessoal os registou, com etiquetas para mostrar (ver abaixo). |
| `affected` | objeto | `lineIds`, `stopIds` e `tripIds` afetados, já expandidos (ver "Expansão dos alvos"). Os `tripIds` são UUIDs de horários recorrentes (ver "Viagens = horários recorrentes"). É o que o consumidor usa para encontrar subscrições. |
| `previousAffected` | objeto | **Só** em `disruption.updated`: o `affected` da versão anterior. O contrato só dá os dados; se quem deixou de ser afetado é avisado decide a spec de `notifications`. |

Os estados `scheduled`/`active`/`expired`/`ended` **não** vão no evento, porque dependem do instante em que se leem (FD-06). Quem precisar deles calcula-os a partir de `startsAt`, `endsAt` e `endedAt`.

### Alvos e etiquetas (`targets`)

O `notification-service` não chama o Core (plano da equipa), por isso o evento leva os nomes necessários para escrever a notificação:

| Lista | Cada elemento |
|---|---|
| `lines` | `{id, code}`, por exemplo `{"code": "U1"}` |
| `stops` | `{id, name}` |
| `trips` | `{id, lineId, dayType, departureLocalTime, dayOffset, finalDestination}`; `id` é o UUID do horário recorrente; `dayType` ∈ `weekday`/`saturday`/`sunday`; `departureLocalTime` é a hora local de Lisboa da primeira paragem, `HH:MM:SS`, sempre abaixo de `24:00:00`; `dayOffset` (inteiro ≥ 0) é o número de dias depois da data de serviço em que essa hora acontece (DV-11). Uma partida de origem `24:25:00` fica `{"departureLocalTime": "00:25:00", "dayOffset": 1}` |

Regras por tipo (FD-01), verificadas pelo schema: `delay`, `cancellation` e `diversion` têm pelo menos uma linha ou viagem e nenhuma paragem; `closure` tem pelo menos uma paragem e nenhuma linha ou viagem. As regras que dependem da rede (a paragem não servida pertence à linha) só o Core as verifica.

Os nomes dos campos `code`, `name`, `dayType`, `departureLocalTime`, `dayOffset` e `finalDestination` têm de coincidir com o contrato do modelo de rede (`../network-model.md`). Se esse contrato usar outros nomes, este muda antes de haver código.

### Viagens = horários recorrentes

No evento, uma "viagem" é sempre um **horário recorrente** do modelo de rede (`schedule_versions.schedule_id` no `network-model.md`, PR #20), não uma viagem concreta numa data (`trips.id`). Isto vale para `targets.trips[].id` e para `affected.tripIds`, que usam o mesmo UUID. As perturbações aplicam-se ao horário recorrente; a viagem concreta só existe na validação (decisão do #20). As etiquetas vêm da versão do horário em vigor quando o evento é gravado. Quem subscreve uma viagem subscreve, por isso, o horário recorrente.

### Expansão dos alvos (`affected`)

Calculada pelo Core **dentro da transação** da operação, com o plano em vigor nesse momento. Uma ocorrência conta se a sua partida estiver no intervalo efetivo (FD-02, FD-04).

| Tipo e alvo | `lineIds` | `tripIds` | `stopIds` |
|---|---|---|---|
| `delay` ou `cancellation` de uma linha L | L | Viagens de L com pelo menos uma ocorrência no intervalo efetivo (sem `endsAt`: as viagens de L com plano aplicável a alguma data de serviço do intervalo) | Todas as paragens de L |
| `delay` ou `cancellation` de uma viagem T | A linha de T | T | Todas as paragens de T |
| `diversion` de uma linha L | L | Viagens de L com pelo menos uma ocorrência no intervalo efetivo (sem `endsAt`: as viagens de L com plano aplicável a alguma data de serviço do intervalo) **e que servem pelo menos uma paragem de `notServedStops`** | Só as paragens de `notServedStops` |
| `diversion` de uma viagem T | A linha de T | T | Só as paragens de `notServedStops` |
| `closure` de uma paragem S | Linhas com viagens que servem S no intervalo efetivo | Essas viagens | S |

Com vários alvos, faz-se a união, sem repetidos.

Num desvio de uma linha, as viagens que não passam em nenhuma paragem não servida (outro sentido ou outra variante do percurso, `line_stops.direction` e `pattern_no` no `network-model.md`) não são afetadas e não entram em `tripIds` (R-05 de `disruptions`).

**Percurso de cada ocorrência** (DD-13 de `disruptions`): "servir uma paragem" (desvio e encerramento) avalia-se no percurso do plano aplicável a cada ocorrência no intervalo efetivo, pela regra do `network-model.md` (plano persistido vigente; senão, a versão publicada com maior `effective_from` ≤ data de serviço), com as versões publicadas no instante da operação. Uma viagem entra em `tripIds` se pelo menos uma das suas ocorrências cumprir a regra. Uma publicação de horário posterior não altera um evento já gravado nem gera eventos novos; o evento seguinte da perturbação usa o plano novo.

**Em `disruption.ended`**, `affected` é o da versão anterior, calculado **sem** `endedAt`. Terminar encolhe o intervalo efetivo, mas são precisamente as viagens que deixam de ser afetadas que interessam a quem recebe o aviso do fim.

## Transporte

- *Exchange* `metro.events`, tipo `topic`, durável. Declarado pelo produtor e pelos consumidores com os mesmos argumentos.
- *Routing key* = `eventType` (por exemplo, `disruption.registered`). Um consumidor de todas as perturbações liga a sua fila com `disruption.*`.
- Mensagens persistentes (`deliveryMode: 2`), `contentType: application/json`, corpo = o evento completo (envelope + *payload*), propriedade `messageId` = `eventId`.
- O produtor **não** cria filas. Cada consumidor cria e liga a sua fila durável, com a sua *dead-letter*, e confirma (*ack*) manualmente.
- Publicação a partir do *outbox* do Core (D-04, ADR-0005): o evento é gravado na mesma transação que a perturbação e a auditoria, e o *relay* publica-o depois.
- O Core guarda `correlationId` com o ID efetivo no outbox; o *relay* preserva-o ao publicar e em reentregas. O consumidor usa-o para correlacionar os seus logs; `eventId` continua a chave de deduplicação (`observability.md`, ADR-0011). Exemplo: `correlationId: "4bf92f3577b34da6a3ce929d0e0e4736"` num evento liga os logs do pedido, do *relay* e do consumidor.

## Garantias para quem consome (política de reentrega)

- **Pelo menos uma vez.** O *relay* volta a publicar um evento enquanto não tiver confirmação do *broker*; um consumidor pode receber o mesmo evento mais do que uma vez.
- **Ordem não garantida**, nem entre eventos da mesma perturbação.
- **Deduplicação por `eventId`:** o consumidor regista os `eventId` processados antes de confirmar e ignora os repetidos (princípio 8; convenções).
- **Versão:** o consumidor guarda a última `version` processada por `disruptionId` e ignora um evento com `version` menor ou igual. Assim, um `registered` que chegue depois de um `updated` não repõe dados antigos. Consequência: o primeiro evento que o consumidor vê de uma perturbação pode ser um `updated` ou um `ended`, e o `registered` que chegar depois é descartado. Que notificação se envia nesse caso decide a spec de `notifications`.
- **Tolerância:** o produtor é verificado contra o schema estrito (`additionalProperties: false`) nos testes (TASK-DIS-13); não há validação em *runtime* no produtor (DD-09, R-14 de `disruptions`). O consumidor ignora campos que não conheça, para que acrescentar um campo opcional seja compatível com a versão 1. Uma mudança incompatível cria `schemaVersion` 2 e ficheiros novos; os ficheiros da v1 nunca se editam de forma incompatível (princípio 5). A única exceção foi a revisão de 2026-12-09, antes da implementação (ver "Exceção antes da implementação"). Como o consumidor valida, ver "Validação no consumidor".
- Um evento a que falte um campo obrigatório, ou com um valor que viola o schema, é rejeitado pelo consumidor para a *dead-letter*, sem *requeue*. Campos desconhecidos não tornam um evento inválido para o consumidor (ver o ponto anterior). Um `eventType` ou `schemaVersion` que o consumidor não conhece também vai para a *dead-letter*.

### Exceção antes da implementação

A revisão de 2026-12-09 (PR #35) mudou a v1 de forma incompatível: os `tripIds` passaram a ser UUIDs de horários recorrentes, e a etiqueta de viagem trocou `departureTime` por `departureLocalTime` + `dayOffset`. Não se criou a v2 porque, nessa data, não havia produtor nem consumidor, e nenhum evento v1 tinha sido publicado nem gravado num *outbox*. O princípio 5 protege eventos publicados, e uma v2 deixaria uma v1 que ninguém iria produzir.

A exceção vale só esta vez. A partir do primeiro *merge* em `main` de código que produza ou consuma estes eventos (TASK-DIS-13 ou o consumidor de `notifications`), a regra volta a ser estrita: uma mudança incompatível cria `schemaVersion` 2.

### Validação no consumidor

Os schemas têm `additionalProperties: false` em todos os objetos, também dentro dos `if`/`then` e dos `$defs`. Por isso, o consumidor **não** valida com o schema tal como está:

1. Ao arrancar (e no teste de contrato), o consumidor deriva uma **cópia tolerante** de cada schema: percorre o JSON e retira todas as ocorrências de `additionalProperties: false`, a qualquer profundidade. Tudo o resto fica igual (campos obrigatórios, tipos, `pattern`, regras por tipo). Valida o evento com essa cópia ou com um validador equivalente, desde que o teste de contrato verifique a equivalência: aceita os mesmos exemplos (incluindo o `extra-field`) e recusa as mesmas variações inválidas. Como o `ajv` só está autorizado como *devDependency*, o `notification-service` valida em *runtime* com `zod` não estrito e usa a cópia tolerante só no teste (DD-03 de `notifications`).
2. Não usar a opção `removeAdditional` do `ajv` em vez disso. Com estes schemas, `removeAdditional: "all"` apaga o `payload` inteiro, mesmo num evento válido, e o evento é depois recusado por faltarem campos obrigatórios (verificado a 2026-12-07).
3. O teste de contrato do consumidor tem de aceitar [`examples/disruption.registered.v1.extra-field.example.json`](examples/disruption.registered.v1.extra-field.example.json). Esse exemplo tem campos que não existem na v1 (no envelope, no `payload` e dentro de `targets.lines`) e por isso o schema estrito **recusa-o**. Serve para provar que o consumidor tolera campos novos.

## Exemplos

Os IDs de linhas, paragens e viagens dos exemplos são **ilustrativos** (`00000000-0000-0000-000x-…`), tal como os nomes "Paragem Exemplo …". Passam a ser os IDs fixos do *seed* quando o contrato do modelo de rede for aceite.

| Ficheiro | Caso |
|---|---|
| [`examples/disruption.registered.v1.example.json`](examples/disruption.registered.v1.example.json) | Atraso de 10 min na linha U1, das 07:00 às 10:00 UTC |
| [`examples/disruption.updated.v1.example.json`](examples/disruption.updated.v1.example.json) | O mesmo atraso passa a 15 min e a acabar às 11:00; entra mais uma viagem em `affected` |
| [`examples/disruption.ended.v1.example.json`](examples/disruption.ended.v1.example.json) | O pessoal termina o atraso às 09:30; `affected` é o da versão 2 |
| [`examples/disruption.registered.v1.diversion.example.json`](examples/disruption.registered.v1.diversion.example.json) | Desvio de uma viagem que deixa de servir uma paragem, sem `endsAt` |
| [`examples/disruption.registered.v1.extra-field.example.json`](examples/disruption.registered.v1.extra-field.example.json) | O atraso do primeiro exemplo com três campos que a v1 não tem (`tenant`, `payload.severity`, `colour` numa linha). **Inválido** para o schema estrito, válido para a cópia tolerante (ver "Validação no consumidor") |

## Verificação

- Os exemplos validam contra os schemas com `ajv` 8 (`ajv/dist/2020`, `strict: true`), e 14 variações inválidas são recusadas (atraso numa paragem, encerramento de uma linha, `delayMinutes = 0`, `occurredAt` sem `Z`, `eventId` que não é v7, campo a mais, `updated` sem `previousAffected`, `ended` sem `endedAt`, entre outras). Corrido a 2026-12-07, fora do repositório; o teste automático entra com a tarefa do publicador.
- A 2026-12-07, também fora do repositório: o exemplo `extra-field` é recusado pelo schema estrito e aceite pela cópia tolerante; os outros quatro exemplos passam nas duas; a cópia tolerante continua a recusar um evento sem `version`, com `delayMinutes = 0` e um atraso com paragens. Os `$defs` dos três schemas são idênticos.
- A 2026-12-09, depois da mudança para horários recorrentes, fora do repositório, com `ajv` 8.20.0 (`ajv/dist/2020`, `strict: true`): os quatro exemplos válidos passam no schema estrito e na cópia tolerante; o `extra-field` é recusado pelo estrito e aceite pela tolerante; são recusadas 7 etiquetas de viagem inválidas (o campo antigo `departureTime`, `departureLocalTime` = `24:25:00`, sem `dayOffset`, `dayOffset` negativo, decimal ou em texto, sem `departureLocalTime`) e aceite `00:25:00` com `dayOffset: 1`. Os `$defs` dos três schemas continuam idênticos.
- Implementação (`../README.md`, passo 5): cada evento que o *relay* publica valida contra o seu schema estrito num teste de integração (`disruptions`), e o consumidor tem um teste de contrato com estes exemplos e a cópia tolerante (`notifications`). O teste de `disruptions` confirma também que os `$defs` dos três schemas continuam iguais, porque cada ficheiro tem a sua cópia. O `ajv` está autorizado só como *devDependency* para estes testes.
