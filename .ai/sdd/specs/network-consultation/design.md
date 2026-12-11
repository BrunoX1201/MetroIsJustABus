# Design preliminar — Consulta da rede (`network-consultation`)

**Requisitos do projeto cobertos:** FR-1, FR-2, FR-3 · NFR-1, NFR-5, NFR-6 e NFR-8 transversais · **Estado:** desenho PL6 aprovado no PR #46; estado das dependências atualizado em 2026-12-11

Deriva de [requirements.md](requirements.md) e do steering. O [PR #20](https://github.com/BrunoX1201/MetroIsJustABus/pull/20), integrado em `2a1a82d`, aprovou o [contrato de rede](../../../../backend/contracts/network-model.md) e o ADR-0006. A [confirmação do Miguel às 18h36](https://github.com/BrunoX1201/MetroIsJustABus/pull/20#issuecomment-7561805493) fecha a interface da vista efetiva. O PR #35 integra as etiquetas dos eventos e o PR #38 integra o desenho DIS. Os ADR-0001 e ADR-0004 foram integrados nos PRs #36 e #37. As DD e o OpenAPI seguem para revisão PL6.

## 1. Mapeamento requisito → design

| Requisito | Elemento de design |
|---|---|
| REQ-NET-01 | Catálogo de linhas e paragens, percursos ordenados e navegação (§§2–4). |
| REQ-NET-02 | Rotas explicitamente públicas, cliente web sem sessão (§§4 e 7). |
| REQ-NET-03 | Variante semanal, seleção do plano, consulta por linha e data (§§3–5). |
| REQ-NET-04 | Viagem concreta, passagens ordenadas e conversão Lisboa → UTC (§§3–5). |
| REQ-NET-05 | Consulta por paragem e data e resolução das referências da passagem (§§3–4). |
| REQ-NET-06 | Validação de entrada e mapeamento central de erros (§§2, 4 e 7). |
| REQ-NET-07 | Identidade estável, revisão exata do horário, histórico e plano original (§§3 e 7). |
| REQ-NET-08 | Resolução por horário/data, janela, concorrência e detalhe (§§3–5 e 7). |
| REQ-NET-09 | Importação de fontes e idempotência (§3). |
| REQ-NET-10 | Isolamento, segurança e telemetria (§§2, 7–9). |
| REQ-NET-11 | Integração da vista efetiva no Core (§4). |

## 2. Componentes e responsabilidades

A main entrega configuração do Core, acesso PostgreSQL, migração inicial de bilhética e fixtures (#42–#44). `index.ts` carrega configuração e autenticação, configura Problem Details, injeta um pool em `createApp` e fecha-o após o servidor. #59/#63 entregam autenticação partilhada e do Core. #72 entrega login e bilhética web. NET-02/03 partem desta fundação e verificam as lacunas NET em vez de duplicarem o arranque. Vite e Nginx removem o prefixo público `/api`.

| Componente | Responsabilidade nesta funcionalidade | Alteração prevista |
|---|---|---|
| `backend/core-api/src/config.ts`, `index.ts` e `createApp` | Reutilizar `loadConfig` (porta, host e `DATABASE_URL`) e o arranque comum. Reutilizar a injeção em `createApp({ pool })` e o fecho após o servidor, já existentes. O contrato de segredos e os marcadores de rota cabem a ACC. | Verificar e complementar apenas lacunas. |
| `backend/core-api/src/infra/db.ts`, migrações e utilitários de teste | Reutilizar `createPool()`, `withTransaction()`, `isConnectionError()`, `node-pg-migrate` e a infraestrutura de esquemas isolados. Preservar `001_ticketing.sql` e coordenar a numeração NET. Reutilizar o comando de migração do Core, executado separadamente em dev e deployment. | Fundação existente. NET acrescenta apenas as suas migrações e verificações. |
| `@metro/shared/auth` e `@metro/shared/problem` | Usar `createRouter()` e `publicRoute()`, e mapear erros de domínio para `sendProblem`. Reutilizar `configureProblem({ publicPathPrefix: "/api" })`, já chamado no arranque partilhado. | ADR-0012, TASK-ACC-04 e integração no Core. |
| `backend/core-api/src/modules/network/` | `routes` valida e mapeia HTTP. `service` seleciona planos, converte horas, resolve viagens e orquestra materialização. `repository` é o único ponto de acesso aos dados do módulo. | Novo |
| `frontend/src/api.ts` e navegação de consulta | Abstrair chamadas a `/api/v1`, ligar a página inicial ao backend e apresentar lista, detalhe de linha e paragem, horários por data e detalhe de viagem. Reutilizar o layout atual e distinguir carregamento, vazio e erro. | Novo e alterado |
| Outros módulos do Core e serviços independentes | Usar o serviço exportado do módulo ou as interfaces publicadas conforme a fronteira. O serviço de notificações fica fora do percurso de leitura. | Articulação nas respetivas specs |

## 3. Entidades e dados

O Core é dono das oito tabelas em `metro_core`. Aplicar migrações aditivas segundo as colunas, restrições e índices do contrato de rede.

| Tabela | Propriedade e restrições principais |
|---|---|
| `lines` | UUID v7 e código de origem único. Tipo `urban` ou `suburban`. |
| `stops` | UUID v7 e ID e código de origem únicos. |
| `line_stops` | FKs de linha/paragem e unicidade por linha, sentido, percurso e posição. |
| `schedule_versions` | UUID interno por revisão, UUID lógico `schedule_id`, número de revisão e vigência. Unicidade `(schedule_id, version)` e índice parcial único da vigência publicada por horário. |
| `schedule_stop_times` | FK da revisão recorrente, paragem e posição única nessa revisão, hora local ao segundo e desvio em dias. |
| `trips` | UUID público concreto estável, unicidade `(schedule_id, service_date)`. |
| `trip_versions` | UUID interno da revisão, número único por viagem, índice parcial para no máximo uma revisão corrente. FKs compostas para viagem `(trip_id, line_id, schedule_id, service_date)` e horário `(schedule_version_id, line_id, schedule_id)`. |
| `trip_stop_times` | FK da revisão concreta, posição única e instante `timestamptz(0)`. |

Indexar a leitura por linha/data, paragem/instante, seleção publicada por horário/vigência e travessia das FKs segundo o contrato. A revisão 1 publicada nunca volta a rascunho. Reter as revisões e passagens durante o projeto, com referências sem cascata. A resolução do plano recorrente seleciona por vigência `effective_from <= serviceDate` mais recente e só considera versões publicadas da variante aplicável. Rejeita retroatividade perante a data civil atual de Lisboa e conflito de vigência. A publicação e a materialização ordenam as escritas pelo horário lógico. Na transação de publicação, a rede verifica que linha, variante e ID original se mantêm por horário. Para horários importados, serializa também por identificador original e verifica que esse ID pertence a um único horário lógico em todo o histórico, conforme o contrato de rede. Sob essa coordenação, revê apenas as viagens cuja data seleciona a nova versão e cuja partida vigente **e** recalculada são posteriores à publicação. A troca da revisão corrente e a escrita de passagens são atómicas e conservam `tripId`. A escrita de pessoal e a auditoria DV-10 cabem a `staff-management`. A futura spec STF deve exigir estas garantias na publicação e verificar a disputa por uma identidade original e os dois ordenamentos da corrida com materialização.

### Importação

Na implementação, guardar os originais em `backend/core-api/seed/metrobus/`. O script do Core valida os quatro ficheiros, resolve passagens pelo nome exato da paragem e verifica códigos únicos, associações linha/paragem, destinos, horas estendidas e sequência. Usa o ID integral do horário como identidade de origem e agrupa percursos por linha, sentido e sequência completa. Aplica o mapa de UUIDs fixos e a extensão reprodutível do contrato. O seed instala 5 linhas, 39 paragens, 18 percursos, 412 entradas, 1 025 horários e 16 162 passagens recorrentes. A instalação inicial publica com vigência na data civil da instalação em Lisboa menos um dia. Importar numa transação. As chaves únicas impedem duplicação na instalação concorrente; a tentativa em conflito reverte e pode verificar o conjunto confirmado. Uma repetição compatível verifica pelo mapa fixo as identidades, os vínculos estáveis e as versões e passagens iniciais e termina sem escritas. Preserva UUIDs, vigência, revisões e alterações legítimas. Um conjunto incompatível falha integralmente. As fixtures isoladas têm data-base e relógio controlados, incluindo D0/D1 com 12 viagens e 148 passagens concretas.

### Calendário e resolução

Para a inversão de março, o acordo de Bruno, David e Miguel é aplicar DV-11 e conservar a ordem por posição. A confirmação formal da equipa e a prova de persistência em NET-17/18 e na publicação aplicável continuam pendentes. Ver [OQ-11](requirements.md).

1. Obter o relógio do Core uma vez e calcular hoje em Lisboa. A data de serviço escolhe `weekday`, `saturday` ou `sunday`. Feriados seguem a variante semanal.
2. Decompor a hora de origem em `dayOffset = floor(horas / 24)` e hora local módulo 24, mantendo minutos e segundos. Somar dias de calendário à data de serviço e converter cada passagem em `Europe/Lisbon`. Em março, avançar uma hora para a hora inexistente. Em outubro, escolher a primeira ocorrência da hora repetida. Serializar ao segundo em UTC com `Z` e calcular `passageLocalDate` em Lisboa.
3. Na lista por linha, combinar ocorrências existentes e horários aplicáveis à data de serviço. Por paragem, obter passagens persistidas no intervalo civil semiaberto entre duas meias-noites de Lisboa e derivar as datas candidatas pelos desvios dos horários. Converter e filtrar os instantes pelo intervalo, contemplando transições de hora. Unir pelos pares horário/data, preferir sempre a revisão concreta corrente e filtrar as passagens dessa revisão. Incluir passagens relevantes de um percurso histórico mesmo que o horário publicado agora tenha outro percurso. O detalhe por horário/data segue a mesma resolução. O detalhe por UUID realiza leitura direta.
4. Num par em falta com plano aplicável, se a data de serviço estiver em `[hoje − 1 dia, hoje + 30 dias]`, coordenar a seleção com publicação, confirmar de novo a existência e persistir identidade, revisão e todas as passagens na mesma transação. A unicidade arbitra tentativas concorrentes. A tentativa perdedora relê a ocorrência confirmada e a falha parcial reverte tudo.
5. Fora da janela, calcular a previsão em memória com `id: null`, `tripId: null`, `materialized: false`, partida e passagens ordenadas. A data de serviço determina se cada par de uma coleção mista pode ser criado. Devolver vazio quando o recurso existe e falta plano ou passagem. O contexto interno que requer criação concreta devolve `400 materialization-window-exceeded` se a ocorrência estiver em falta fora da janela e houver plano aplicável.

## 4. Interfaces e interações

Nos detalhes, planos por linha e passagens por paragem, `materialized: true` exige `id = tripId = trips.id`. Nas previsões, ambos os campos são nulos e `materialized` é falso. O contrato descreve a igualdade entre campos como um invariante semântico, verificado por asserções de contrato.

O [OpenAPI 3.1](../../../../backend/contracts/openapi/core-api.yaml) especifica o plano base e a representação dos efeitos nos dois detalhes. Os caminhos já indicados no plano da equipa são preservados. Os caminhos de catálogo de paragens, passagens e detalhe por horário/data e a coleção em array são decisões da spec para revisão, nos pontos delegados pelo contrato de rede. Vite/Nginx retiram `/api`.

| Interação | Contrato e resultado | Falhas ou condição |
|---|---|---|
| `GET /v1/lines`, `GET /v1/lines/{id}` | Catálogo e sequências ordenadas por percurso e sentido. | `404` para linha inexistente no detalhe. |
| `GET /v1/stops`, `GET /v1/stops/{id}` | Catálogo e detalhe da paragem. | `404` para paragem inexistente no detalhe. |
| `GET /v1/lines/{id}/trips?date=` | Coleção completa por data de serviço. | `400 invalid-date`, `404` linha inexistente. |
| `GET /v1/stops/{id}/passages?date=` | Uma entrada por passagem na data civil, com identidade do plano, linha e horário da passagem. | `400 invalid-date`, `404` paragem inexistente. |
| `GET /v1/trips/{id}` | Ocorrência concreta, passagens ordenadas e `effectiveView`. | `404 trip-not-found`. |
| `GET /v1/schedules/{scheduleId}/trips/{serviceDate}` | Plano completo persistido ou calculado, com `effectiveView`. | `400 invalid-date`, `404 schedule-occurrence-not-found`. |
| `ticket-validation` | O validador seleciona itens com `materialized: true` na consulta pública por linha/data, conforme João no #45. A validação verifica `trips.id` via serviço NET usando a transação em curso. | Assinatura a alinhar com João. A capacidade interna de resolver por horário/data continua local ao Core. |
| `occupancy-usage` | João associa capacidade padrão por omissão a `trips.id` no módulo de ocupação. | Uma previsão não pode ter ocupação associada pelo identificador concreto. |
| `staff-management` | Serviço de rede coordena a escrita sobre horários. O módulo dono da publicação gere autorização e auditoria. | Critérios de publicação da §3. |

DV-17 usa token de serviço na chamada Validation → Core, DV-18 usa sessão sem renovação, DV-19 delega o consumo a `ticketsService.consumeForValidation(tx, ticketId, at)` na transação do validador, com hora do Core, e DV-20 exige `staff` na entrada de validação. O [ADR-0001](../../../../Documentation/adr/0001-validation-service-core-call.md) fixa uma tentativa síncrona de validation-service → Core, com timeout inicial de 3 s, sem retry automático nem circuit breaker. Timeout ou indisponibilidade devolve `503` com `Retry-After` ao cliente de validação, que repete com a mesma `Idempotency-Key`. A exceção ao princípio 10 aplica-se a essa chamada interna.

O [ADR-0004](../../../../Documentation/adr/0004-private-data-and-validation-authority.md) mantém cada base privada ao respetivo serviço. O Core decide a validação e reúne consumo, registo autoritativo e incremento de ocupação numa transação ACID. NET fornece a resolução por horário/data ou a leitura por `trips.id` através do seu serviço. Quando integrado numa transação em curso, o acesso usa o cliente dessa transação, sem abrir outra transação nem gerir commit ou rollback. VAL decide a validação, aplica anti-passback e coordena a transação e os módulos de bilhética e ocupação executam as respetivas escritas.

### Vista efetiva e alvos

As assinaturas seguintes reproduzem o [design DIS §4.3](../disruptions/design.md), integrado no [PR #41](https://github.com/BrunoX1201/MetroIsJustABus/pull/41). Miguel confirmou este conjunto no #46 e David aceitou as oito assinaturas e a DD-13 no Step 5. `findTrips` omite `stopIds`, `occurrences` inclui `stopIds` do plano aplicável, `routesInInterval` devolve os percursos aplicáveis no intervalo e `tripsServingStop` devolve candidatos sujeitos ao filtro DD-13. Todas são de leitura e preservam o cliente `db` da transação em curso quando fornecido.

```ts
// exportado por modules/network (David) — leitura apenas
networkService.findLines(db, ids)  → { id, code }[]
networkService.findStops(db, ids)  → { id, name }[]
// "horário" = horário recorrente; id = schedule_versions.schedule_id (PR #20)
// etiquetas: da versão publicada em vigor no instante da operação (contrato do evento)
networkService.findTrips(db, scheduleIds) → { id, lineId, dayType, departureLocalTime, dayOffset, finalDestination }[]
//   departureLocalTime 'HH:MM:SS' < 24:00:00 e dayOffset ≥ 0: da primeira passagem da versão (DV-11)
networkService.lineStopIds(db, lineId) → uuid[]                 // ordem da linha (validação FD-01)
networkService.tripsOfLine(db, lineId) → uuid[]                 // scheduleIds da linha
networkService.tripsServingStop(db, stopId) → { scheduleId, lineId }[]
//   candidatos: horários com alguma versão publicada ou plano persistido que serve a paragem; o filtro final é o da DD-13
networkService.occurrences(db, scheduleIds, from, to) → { scheduleId, serviceDate, departureAt, stopIds }[]
//   partida em UTC (DV-11); stopIds = percurso do plano aplicável à ocorrência (DD-13);
//   só leituras: inclui planos não materializados, sem criar trips (network-model.md)
networkService.routesInInterval(db, scheduleIds, from, to | null) → { scheduleId, stopIds }[]
//   um item por percurso distinto dos planos aplicáveis a alguma data de serviço de [from, to) (to null = sem fim):
//   versões publicadas no instante da chamada e planos persistidos (DD-13); usado quando o intervalo não se enumera

// exportado por modules/disruptions (Miguel) — chamado pelo endpoint da viagem
disruptionsService.effectiveFor(db, plans: { scheduleId, tripId: uuid | null, lineId, serviceDate, departureAt, stopIds }[])
  → Map<`${scheduleId}|${serviceDate}`, EffectiveView>
//   tripId = trips.id se o plano estiver materializado, null numa previsão; não entra no cálculo (FD-02 usa scheduleId)
//   stopIds = percurso do plano que o endpoint mostra para essa ocorrência (o mesmo da DD-13)
// EffectiveView = { status: 'scheduled'|'delayed'|'diverted'|'cancelled', delayMinutes: number|null,
//                   notServedStopIds: uuid[], applied: { id, type, version }[] }
```

DIS usa `scheduleId` como alvo recorrente, inclusive no campo `tripIds`. `tripId` é o UUID concreto de `trips.id`, usado por VAL. DIS rejeita esse UUID como alvo com `422 disruption-target-not-found` (FD-02, AC-36). Conserva-se a FK de DIS ancorada na revisão 1 publicada e a etiqueta da primeira passagem.

**DD-13.** O percurso vem do plano concreto vigente ou, em previsão, da publicação aplicável à data de serviço. A expansão conhece os planos no instante da operação e usa `occurrences` para intervalos finitos curtos ou `routesInInterval` para os percursos em intervalos abertos ou de pelo menos oito dias. `tripsServingStop` fornece candidatos. O filtro final usa o percurso aplicável. O evento agrega horários recorrentes. Um `scheduleId` incluído em `affected.tripIds` pode ter outra ocorrência `scheduled`. `effectiveFor` avalia pelo par horário/data e pela partida UTC no intervalo efetivo semiaberto `[startsAt, min(endsAt, endedAt))`, tratando fim ausente como infinito. AC-37 DIS fixa a prova por ocorrência e o agregado.

**Publicações posteriores.** O evento gravado é preservado. Uma publicação de horário não gera automaticamente evento DIS ou notificação (DV-09). A vista efetiva usa o novo plano quando aplicável e a operação DIS seguinte usa os planos conhecidos nesse instante.

**Salvaguarda proposta para intervalos longos e abertos.** A presença dos três tipos semanais não demonstra uma ocorrência aplicável por horário. David e Miguel devem confirmar o filtro que exclui vigência iniciada depois do intervalo finito e horários sem partida aplicável. Considerar partidas UTC efetivas, datas de serviço, variantes, desvios em dias e planos persistidos. Para um intervalo aberto, verificar existência por segmentos de vigência e pelas ocorrências persistidas, sem enumeração infinita nem materialização. A proposta fica em OQ-9 e não altera DD-13 ou o contrato de eventos integrado.

### HTTP dos efeitos

Miguel confirmou no #46 a representação para os dois detalhes e David aceitou-a no Step 5. Conservar `stopTimes[].plannedAt`, a ordem das passagens e as identidades do plano. A resposta contém `effectiveView: { status, delayMinutes, notServedStopIds, applied }` conforme o tipo acima. `applied` representa as perturbações aplicáveis por ordem de `startsAt`. Só em `delayed` se acrescenta `stopTimes[].expectedAt`, igual a `plannedAt + delayMinutes` em UTC. Nos restantes estados `delayMinutes` é nulo. O cancelamento prevalece, seguido de desvio/encerramento e atraso. Entre atrasos aplica-se o máximo. As paragens afetadas em `diverted` restringem-se às servidas pelo percurso.

Na divisão confirmada por Miguel e David, DIS implementa `effectiveFor`, precedência, seleção e expansão. NET chama DIS, integra o HTTP e apresenta plano e efeitos na web. A demonstração da §9.1 e DIS AC-26 é conjunta. A mesma vista por item nas listas é proposta Should de REQ-DIS-16 e fica fora do mínimo.

## 5. Fluxo principal

```mermaid
sequenceDiagram
    participant Web
    participant Core as Rotas e serviço NET
    participant Repo as Repositório NET
    Web->>Core: GET /api/v1/lines/{id}/trips?date=
    Core->>Repo: Obter plano publicado e ocorrências
    alt Ocorrência em falta dentro da janela
        Core->>Repo: Criar ou reler ocorrência concorrente em transação
        Repo-->>Core: Identidade confirmada e passagens
    else Plano aplicável em falta fora da janela
        Core->>Core: Calcular previsão em memória
    end
    Core-->>Web: 200 com o plano completo
```

## 6. Decisões, alternativas e questões

| ID | Decisão | Alternativas consideradas | Porquê |
|---|---|---|---|
| DD-01 | Fundação comum no Core, com pool, transações e erros reutilizáveis. | Fundação por funcionalidade. | A base foi entregue em TP-03 (#42) e é reutilizada por NET. |
| DD-02 | Encapsular as oito tabelas no repositório de rede. | Acesso direto pelas funcionalidades consumidoras. | Mantém propriedade de dados e identidade estável segundo o ADR-0006. |
| DD-03 | Resolver a pedido, persistindo apenas criações elegíveis. | Job periódico ou criação pelo pessoal. | Mantém o plano consultável para toda a vigência com criação limitada à janela. |
| DD-04 | Conversão central de calendário e instantes segundo DV-11. | Offset UTC fixo ou conversão independente no browser. | Garante a regra de mudança de hora e o mesmo plano para todos os consumidores. |
| DD-05 | Navegação por URL e cliente web único com a infraestrutura atual. | Continuar apenas com estado da demo ou introduzir uma dependência de router. | Permite voltar, recarregar e partilhar a consulta. O desenho propõe usar a navegação do browser e React existentes. |
| DD-06 | Testes no executor existente, com PostgreSQL real para persistência e concorrência. | Simular toda a BD ou introduzir novo executor. | Restrições e atomicidade precisam de verificação na BD. |
| DD-07 | OpenAPI 3.1 antes das rotas e Problem Details centralizado. | Especificar a API após o código ou mapear erros em cada rota. | Reutiliza a fundação e protege os consumidores contra divergência de contrato. |

**Questões residuais:** ver OQ-9 a OQ-13 em requisitos. O acordo NET/DIS da FD-08 e o fecho de OQ-8 estão em `review.md`.

## 7. Falhas, segurança e consistência

- As rotas NET são públicas e validam a data e a sintaxe, versão 7 e variante RFC dos UUID de caminho. O Core gera UUID v7 para novas ocorrências. O OpenAPI reutiliza `Uuid` e AC-06/16 verificam a garantia semântica. Usar `createRouter()` de `@metro/shared/auth` e `publicRoute()` como marcador (ADR-0012 e TASK-ACC-04).
- Usar `sendProblem` de `@metro/shared/problem` com `configureProblem({ publicPathPrefix: "/api" })`. `instance` usa o caminho público sem query. O corpo usa o schema comum `Problem`. Por ADR-0012, `sendProblem` inclui `traceId` quando definido pela infraestrutura OBS. Após essa integração, ADR-0011 exige `X-Trace-Id` em respostas e o mesmo ID em Problem Details e logs JSON. O ID tem 32 caracteres hexadecimais minúsculos e não é todo zero. Na fronteira pública gera-se outro ID ignorando o fornecido pelo cliente. Uma chamada interna autenticada pode propagar um ID válido. Logs incluem `timestamp`, `level`, `service`, `traceId`, `msg` e código de domínio nos erros. Filtrar dados pessoais, segredos, corpos e cabeçalhos de autorização.
- O OpenAPI reutiliza as respostas `InternalError` e `ServiceUnavailable`, incluindo o header `Retry-After` da segunda. As descrições das referências NET identificam os tipos de domínio. O mapeador converte entrada inválida em `400` (`invalid-date` ou `invalid-id` nas rotas públicas), recurso inexistente em `404` com o código do recurso, falha interna inesperada em `500 internal-error` e dependência temporariamente indisponível em `503 service-unavailable` com `Retry-After`. Falha de ligação ou timeout da BD classificado como indisponibilidade temporária segue o último caso. O prazo de 3 s de NFR-2 aplica-se ao fluxo validação → Core, sem criar um SLA para as consultas de NET. A indisponibilidade de notificações preserva a leitura do plano.
- A materialização usa unicidade da ocorrência, transação sobre plano e passagens e releitura da ocorrência confirmada em conflito. Coordena a seleção com a publicação concorrente. A chave de ocorrência é interna às consultas GET. A operação de perturbação e os respetivos eventos seguem idempotência e outbox no módulo dono.

## 8. Estratégia de verificação

| AC ou objetivo | Nível e evidência prevista |
|---|---|
| AC-01, AC-02, AC-03, AC-04, AC-05 | Integração HTTP com PostgreSQL e fixtures isoladas. Ordem, IDs, variante, feriado, instantes e cruzamento de linhas numa paragem. |
| AC-06, AC-13, AC-14 | Contrato e integração HTTP. Devolver os códigos previstos para data inválida ou ausente, UUID inválido, recurso inexistente, erro inesperado, dependência indisponível com Retry-After e pesquisa válida vazia. |
| AC-07 | Integração com PostgreSQL. Gravar revisões e verificar vínculo exato e passagens históricas. |
| AC-08 | Sistema, browser → proxy → Core. Navegação pública e conteúdo correspondente ao HTTP. |
| AC-09 | Sistema. Repetir consultas com notificações indisponíveis e depois com RabbitMQ indisponível, em cenários independentes coordenados com OBS. |
| AC-10 | Sistema com `disruptions`. Comparar plano original, plano afetado e recuperação após cessação. |
| AC-11 e AC-12 | Testes de conversão isolados e integração do plano. Casos de março e outubro do requisito. |
| Fundação e invariantes do contrato | PostgreSQL vazio, rollback e fecho de ligação, Problem Details, contagens e UUIDs do seed, repetição do seed. AC-15 cobre também concorrência, repetição sem escrita, incompatibilidade com rollback e o catálogo de cinco linhas no ambiente de entrega. |
| AC-16 a AC-18 | PostgreSQL real, relógio injetado, sessões concorrentes e verificação de estado antes/depois; validação semântica HTTP de igualdade dos IDs concretos e nulidade dos IDs previstos, incluindo as passagens. |
| AC-19 | NET-21/19 verificam correlação e filtragem locais com o contrato OBS. Métricas, latência por rota e diagnóstico causal são prova integrada com OBS-06/08 e NET-16. |
| AC-20 | Repositório em PostgreSQL, seguido de corrida nas duas ordens, proteção de identidade original, publicação e auditoria com `staff-management`. |
| AC-21 e AC-22 | Adaptador e resolução com fixtures isoladas; fluxo integrado com `disruptions` e `ticket-validation` quando disponíveis. |

A web abre o detalhe por UUID para uma ocorrência concreta e por horário/data para uma previsão, incluindo ligações a partir das passagens de uma paragem. Apresenta a data civil e a hora em Lisboa, conservando a data de serviço na navegação. Reutiliza o layout e o cliente HTTP normal da web.

O [plano de tarefas](tasks.md) liga os comandos futuros aos cenários. Em PL7, registar falhas iniciais por asserção, resultados reais e verificações pendentes.

## 9. Impacto em configuração, CI e deployment

`DATABASE_URL` já é exigida por `loadConfig()`. Dev usa a migração one-shot de `scripts/dev.mjs` e #70 integra migrações em contentores e deployments. Reutilizar o comando e os esquemas isolados de `TEST_DATABASE_URL`. O teste TP migra todo o diretório e compara exatamente as três tabelas de nome iniciado por `ticket`. As oito tabelas NET ficam fora desse filtro; a asserção não bloqueia a sua introdução. Verificar a migração conjunta na fase própria. Em produção ADR-0010 exige passo dedicado, bloqueio, backups verificados e compatibilidade entre cores; o rollback da aplicação conserva o schema. Coordenar numeração da migração NET e carregamento do seed com a plataforma.
