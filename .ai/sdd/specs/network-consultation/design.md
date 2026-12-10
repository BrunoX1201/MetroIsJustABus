# Design preliminar — Consulta da rede (`network-consultation`)

**Requisitos do projeto cobertos:** FR-1, FR-2, FR-3 · NFR-1, NFR-5, NFR-6 e NFR-8 transversais · **Estado:** preliminar (PL6, Parte 3) · 2026-12-09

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

O Core, o serviço de validação e o serviço de notificações expõem atualmente apenas `GET /health`. O Core exporta `app` e trata o arranque em `index.ts`. Ainda não tem configuração de BD, pool, migrações ou módulos de domínio. O SQL de infraestrutura cria as bases e os papéis locais. A aplicação web concentra a navegação em estado de `App.tsx`, consulta `/api/health` e usa `demoData.ts`. Vite e Nginx já encaminham `/api` para o Core e removem esse prefixo. Antes da implementação, confirmar com `ticket-purchase` e com a plataforma se alguma peça comum entretanto entrou em `main`.

| Componente | Responsabilidade nesta funcionalidade | Alteração prevista |
|---|---|---|
| `backend/core-api/src/config.ts`, `index.ts` | Validar ambiente no arranque, incluindo `DATABASE_URL`, `MIGRATE_ON_START`, porta e host. Coordenar arranque e fecho do servidor e do pool. Preservar a importação de `app` nos testes. | Novo e alterado |
| `backend/core-api/src/infra/` e migrações do Core | Pool PostgreSQL com prazos explícitos de ligação e consulta. `withTransaction` usa a mesma ligação, confirma ou reverte e liberta-a. Integrar `node-pg-migrate` e a execução condicionada no arranque. | Novo, reutilizável pelos restantes módulos |
| `backend/core-api/src/http/problem.ts` | Traduzir `DomainError` para Problem Details e dar tratamento coerente às falhas de infraestrutura. | Novo |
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

1. Obter o relógio do Core uma vez e calcular hoje em Lisboa. A data de serviço escolhe `weekday`, `saturday` ou `sunday`. Feriados seguem a variante semanal.
2. Decompor a hora de origem em `dayOffset = floor(horas / 24)` e hora local módulo 24, mantendo minutos e segundos. Somar dias de calendário à data de serviço e converter cada passagem em `Europe/Lisbon`. Em março, avançar uma hora para a hora inexistente. Em outubro, escolher a primeira ocorrência da hora repetida. Serializar ao segundo em UTC com `Z` e calcular `passageLocalDate` em Lisboa.
3. Na lista por linha, combinar ocorrências existentes e horários aplicáveis à data de serviço. Por paragem, obter passagens persistidas no intervalo civil semiaberto entre duas meias-noites de Lisboa e derivar as datas candidatas pelos desvios dos horários. Converter e filtrar os instantes pelo intervalo, contemplando transições de hora. Unir pelos pares horário/data, preferir sempre a revisão concreta corrente e filtrar as passagens dessa revisão. Incluir passagens relevantes de um percurso histórico mesmo que o horário publicado agora tenha outro percurso. O detalhe por horário/data segue a mesma resolução. O detalhe por UUID realiza leitura direta.
4. Num par em falta com plano aplicável, se a data de serviço estiver em `[hoje − 1 dia, hoje + 30 dias]`, coordenar a seleção com publicação, confirmar de novo a existência e persistir identidade, revisão e todas as passagens na mesma transação. A unicidade arbitra tentativas concorrentes. A tentativa perdedora relê a ocorrência confirmada e a falha parcial reverte tudo.
5. Fora da janela, calcular a previsão em memória com `id: null`, `tripId: null`, `materialized: false`, partida e passagens ordenadas. A data de serviço determina se cada par de uma coleção mista pode ser criado. Devolver vazio quando o recurso existe e falta plano ou passagem. O contexto interno que requer criação concreta devolve `400 materialization-window-exceeded` se a ocorrência estiver em falta fora da janela e houver plano aplicável.

## 4. Interfaces e interações

Nos detalhes, planos por linha e passagens por paragem, `materialized: true` exige `id = tripId = trips.id`. Nas previsões, ambos os campos são nulos e `materialized` é falso. O contrato descreve a igualdade entre campos como um invariante semântico, verificado por asserções de contrato.

O [OpenAPI 3.1](../../../../backend/contracts/openapi/core-api.yaml) especifica o plano base. Os caminhos já indicados no plano da equipa são preservados. Os caminhos de catálogo de paragens, passagens e detalhe por horário/data e a coleção em array são decisões da spec para revisão, nos pontos delegados pelo contrato de rede. Vite/Nginx retiram `/api`.

| Interação | Contrato e resultado | Falhas ou condição |
|---|---|---|
| `GET /v1/lines`, `GET /v1/lines/{id}` | Catálogo e sequências ordenadas por percurso e sentido. | `404` para linha inexistente no detalhe. |
| `GET /v1/stops`, `GET /v1/stops/{id}` | Catálogo e detalhe da paragem. | `404` para paragem inexistente no detalhe. |
| `GET /v1/lines/{id}/trips?date=` | Coleção completa por data de serviço. | `400 invalid-date`, `404` linha inexistente. |
| `GET /v1/stops/{id}/passages?date=` | Uma entrada por passagem na data civil, com identidade do plano, linha e horário da passagem. | `400 invalid-date`, `404` paragem inexistente. |
| `GET /v1/trips/{id}` | Ocorrência concreta e todas as passagens. | `404 trip-not-found`. |
| `GET /v1/schedules/{scheduleId}/trips/{serviceDate}` | Plano completo persistido ou calculado. | `400 invalid-date`, `404 schedule-occurrence-not-found`. |
| `ticket-validation` | Serviço NET resolve ou materializa por horário/data quando o contexto o permite. A web do validador só seleciona itens com `materialized: true`. `POST /v1/internal/validations` usa apenas `trips.id` existente como identidade de viagem. | João coordena o fluxo, sem derivar horário/data de um UUID desconhecido. |
| `occupancy-usage` | João associa capacidade padrão por omissão a `trips.id` no módulo de ocupação. | Uma previsão não pode ter ocupação associada pelo identificador concreto. |
| `staff-management` | Serviço de rede coordena a escrita sobre horários. O módulo dono da publicação gere autorização e auditoria. | Critérios de publicação da §3. |

DV-17 usa token de serviço na chamada Validation → Core, DV-18 usa sessão sem renovação, DV-19 delega o consumo a `ticketsService.consumeForValidation(tx, ticketId, at)` na transação do validador, com hora do Core, e DV-20 exige `staff` na entrada de validação. O [ADR-0001](../../../../Documentation/adr/0001-validation-service-core-call.md) fixa uma tentativa síncrona de validation-service → Core, com timeout inicial de 3 s, sem retry automático nem circuit breaker. Timeout ou indisponibilidade devolve `503` com `Retry-After` ao cliente de validação, que repete com a mesma `Idempotency-Key`. A exceção ao princípio 10 aplica-se a essa chamada interna.

O [ADR-0004](../../../../Documentation/adr/0004-private-data-and-validation-authority.md) mantém cada base privada ao respetivo serviço. O Core decide a validação e reúne consumo, registo autoritativo e incremento de ocupação numa transação ACID. NET fornece a resolução por horário/data ou a leitura por `trips.id` através do seu serviço. Quando integrado numa transação em curso, o acesso usa o cliente dessa transação, sem gerir o seu commit. O módulo de validação coordena a transação e os módulos de bilhética e ocupação executam as respetivas escritas.

### Vista efetiva e alvos

O [design DIS integrado](../disruptions/design.md#43-interface-interna-com-network-consultation-a-combinar-oq-3) apresenta estas assinaturas. `db` é o cliente da transação em curso ou o pool. O formato de `effectiveFor`, as identidades e as etiquetas foram confirmados no PR #20. As sete assinaturas NET e a integração final seguem para acordo conjunto (DIS OQ-3 e NET OQ-9).

```ts
// exportado por modules/network (David) — leitura apenas
networkService.findLines(db, ids)  → { id, code }[]
networkService.findStops(db, ids)  → { id, name }[]
// "horário" = horário recorrente; id = schedule_versions.schedule_id (PR #20)
// etiquetas e stopIds vêm da versão publicada em vigor no instante da operação (contrato do evento)
networkService.findTrips(db, scheduleIds) → { id, lineId, dayType, departureLocalTime, dayOffset, finalDestination, stopIds }[]
//   departureLocalTime 'HH:MM:SS' < 24:00:00 e dayOffset ≥ 0: da primeira passagem da versão (DV-11)
networkService.lineStopIds(db, lineId) → uuid[]                 // ordem da linha
networkService.tripsOfLine(db, lineId) → uuid[]                 // scheduleIds da linha
networkService.tripsServingStop(db, stopId) → { scheduleId, lineId }[]
networkService.occurrences(db, scheduleIds, from, to) → { scheduleId, serviceDate, departureAt }[]
//   partida em UTC (DV-11); só leituras: inclui planos não materializados, sem criar trips (network-model.md)

// exportado por modules/disruptions (Miguel) — chamado pelo endpoint da viagem
disruptionsService.effectiveFor(db, plans: { scheduleId, tripId: uuid | null, lineId, serviceDate, departureAt, stopIds }[])
  → Map<`${scheduleId}|${serviceDate}`, EffectiveView>
//   tripId = trips.id se o plano estiver materializado, null numa previsão; não entra no cálculo (FD-02 usa scheduleId)
// EffectiveView = { status: 'scheduled'|'delayed'|'diverted'|'cancelled', delayMinutes: number|null,
//                   notServedStopIds: uuid[], applied: { id, type, version }[] }
```

DIS recebe o identificador lógico `scheduleId` pelos serviços de leitura e no alvo recorrente, inclusive quando o nome do campo no evento é `tripIds`. A validação usa o UUID concreto `trips.id` como `tripId`. O par horário/data permite obter a ocorrência, mas os dois UUIDs têm domínios distintos. A FD-02 de DIS continua a referir `tripId` e é ação a cargo de Miguel.

O serviço do Miguel expõe `effectiveFor(db, plans)` com planos `{ scheduleId, tripId, lineId, serviceDate, departureAt, stopIds }`, em que `tripId` admite nulo. O resultado é um mapa pela chave `scheduleId|serviceDate`. A avaliação usa o horário lógico e a primeira partida prevista no intervalo efetivo `[startsAt, min(endsAt, endedAt))`, com fim ausente tratado como infinito. O módulo NET chama o serviço exportado de DIS para sobrepor os efeitos de DV-03 ao detalhe, preservando o plano publicado. A expansão e avaliação só leem dados e podem calcular previsões sem materialização. O alargamento às listas e a forma HTTP dos efeitos aguardam articulação no Prompt 3.

No módulo `disruptions`, `disruption_trips` grava `schedule_id` e `schedule_version` com `CHECK (schedule_version = 1)` e FK composta para `schedule_versions(schedule_id, version)`, sem cascata. O registo ou alteração verifica a revisão 1 publicada em transação com `FOR SHARE`, e trata ausência ou rascunho como alvo desconhecido (`422`). A etiqueta usa `departureLocalTime` e `dayOffset` da primeira passagem da versão em vigor. Os PRs #35 e #38 integram respetivamente o contrato das etiquetas (com a exceção pré-publicação da v1) e este desenho DIS. David confirmou R-05. A vista efetiva só aplica um desvio se o percurso servir alguma das paragens não servidas e devolve a interseção. A regra correspondente de expansão no evento requer atualização por Miguel.

### Proposta HTTP para revisão conjunta

Nos dois detalhes, conservar `stopTimes[].plannedAt` e acrescentar `effectiveView: { status, delayMinutes, notServedStopIds, applied }`. Usar os estados DIS `scheduled`, `delayed`, `diverted` e `cancelled`. `applied` contém `{ id, type, version }` e `notServedStopIds` identifica as paragens afetadas do percurso. Apenas em `delayed`, acrescentar `stopTimes[].expectedAt` em UTC, calculado como `plannedAt` mais o maior atraso. Nos outros estados, omitir `expectedAt` e usar `delayMinutes: null`. Por exemplo, com atraso de 10 minutos, `plannedAt: 2026-07-10T04:25:00Z` mantém-se e `expectedAt: 2026-07-10T04:35:00Z` apresenta a passagem ajustada. Encerramentos produzem `diverted` e o cancelamento prevalece. A proposta segue FD-02 a FD-04 e §4.3 de DIS. Os schemas base do OpenAPI continuam a descrever o plano original até aprovação. REQ-DIS-16 permanece em aberto.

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
| DD-01 | Fundação comum no Core, com pool, transações e erros reutilizáveis. | Fundação por funcionalidade. | A plataforma foi atribuída a NET e é partilhada com bilhética. |
| DD-02 | Encapsular as oito tabelas no repositório de rede. | Acesso direto pelas funcionalidades consumidoras. | Mantém propriedade de dados e identidade estável segundo o ADR-0006. |
| DD-03 | Resolver a pedido, persistindo apenas criações elegíveis. | Job periódico ou criação pelo pessoal. | Mantém o plano consultável para toda a vigência com criação limitada à janela. |
| DD-04 | Conversão central de calendário e instantes segundo DV-11. | Offset UTC fixo ou conversão independente no browser. | Garante a regra de mudança de hora e o mesmo plano para todos os consumidores. |
| DD-05 | Navegação por URL e cliente web único com a infraestrutura atual. | Continuar apenas com estado da demo ou introduzir uma dependência de router. | Permite voltar, recarregar e partilhar a consulta. O desenho propõe usar a navegação do browser e React existentes. |
| DD-06 | Testes no executor existente, com PostgreSQL real para persistência e concorrência. | Simular toda a BD ou introduzir novo executor. | Restrições e atomicidade precisam de verificação na BD. |
| DD-07 | OpenAPI 3.1 antes das rotas e Problem Details centralizado. | Especificar a API após o código ou mapear erros em cada rota. | Reutiliza a fundação e protege os consumidores contra divergência de contrato. |

**Por decidir:** OQ-8 a OQ-10 em requisitos. O contrato de efeitos na resposta HTTP integrada será revisto com Miguel antes de implementar o enriquecimento.

## 7. Falhas, segurança e consistência

- As rotas de consulta são públicas, conforme REQ-NET-02, e validam UUID e data de calendário. Usar `publicRoute()` da infraestrutura de autenticação partilhada. Operações futuras de pessoal têm autorização própria no backend.
- Data inválida devolve `400`. FD-05 estabelece `404` para um UUID válido inexistente e `200` com lista vazia para um recurso existente sem resultados. Erros usam `application/problem+json`, com `traceId`, e os logs estruturados permitem correlação. Registar `level`, `service`, `traceId` e `msg` e incluir o código de domínio nos erros. Medir pedidos, erros e latência por rota normalizada conforme a infraestrutura de observabilidade. O cliente apresenta mensagens em português europeu. Segredos, dados de ligação e detalhes da BD ficam fora da resposta e dos logs públicos.
- O mapeador converte entrada inválida em `400` (`invalid-date` ou `invalid-id` nas rotas públicas), recurso inexistente em `404` com o código do recurso, falha interna inesperada em `500 internal-error` e dependência temporariamente indisponível em `503 service-unavailable` com `Retry-After`. Falha de ligação ou timeout da BD classificado como indisponibilidade temporária segue o último caso. O prazo de 3 s de NFR-2 aplica-se ao fluxo validação → Core, sem criar um SLA para as consultas de NET. A indisponibilidade de notificações preserva a leitura do plano.
- A materialização usa unicidade da ocorrência, transação sobre plano e passagens e releitura da ocorrência confirmada em conflito. Coordena a seleção com a publicação concorrente. A chave de ocorrência é interna às consultas GET. A operação de perturbação e os respetivos eventos seguem idempotência e outbox no módulo dono.

## 8. Estratégia de verificação

| AC ou objetivo | Nível e evidência prevista |
|---|---|
| AC-01, AC-02, AC-03, AC-04, AC-05 | Integração HTTP com PostgreSQL e fixtures isoladas. Ordem, IDs, variante, feriado, instantes e cruzamento de linhas numa paragem. |
| AC-06, AC-13, AC-14 | Contrato e integração HTTP. Devolver os códigos previstos para data inválida ou ausente, UUID inválido, recurso inexistente, erro inesperado, dependência indisponível com Retry-After e pesquisa válida vazia. |
| AC-07 | Integração com PostgreSQL. Gravar revisões e verificar vínculo exato e passagens históricas. |
| AC-08 | Sistema, browser → proxy → Core. Navegação pública e conteúdo correspondente ao HTTP. |
| AC-09 | Sistema com o serviço de notificações parado. Comparar dados antes e depois. |
| AC-10 | Sistema com `disruptions`. Comparar plano original, plano afetado e recuperação após cessação. |
| AC-11 e AC-12 | Testes de conversão isolados e integração do plano. Casos de março e outubro do requisito. |
| Fundação e invariantes do contrato | PostgreSQL vazio, rollback e fecho de ligação, Problem Details, contagens e UUIDs do seed, repetição do seed. AC-15 cobre também concorrência, repetição sem escrita, incompatibilidade com rollback e o catálogo de cinco linhas no ambiente de entrega. |
| AC-16 a AC-18 | PostgreSQL real, relógio injetado, sessões concorrentes e verificação de estado antes/depois; validação semântica HTTP de igualdade dos IDs concretos e nulidade dos IDs previstos, incluindo as passagens. |
| AC-19 | Logs locais e correlação de erros. Métricas do Core após integração de `observability`. |
| AC-20 | Repositório em PostgreSQL, seguido de corrida nas duas ordens, proteção de identidade original, publicação e auditoria com `staff-management`. |
| AC-21 e AC-22 | Adaptador e resolução com fixtures isoladas; fluxo integrado com `disruptions` e `ticket-validation` quando disponíveis. |

A web abre o detalhe por UUID para uma ocorrência concreta e por horário/data para uma previsão, incluindo ligações a partir das passagens de uma paragem. Apresenta a data civil e a hora em Lisboa, conservando a data de serviço na navegação. Reutiliza o layout e o cliente HTTP normal da web.

O [plano de tarefas](tasks.md) liga os comandos futuros aos cenários. Em PL7, registar falhas iniciais por asserção, resultados reais e verificações pendentes.

## 9. Impacto em configuração, CI e deployment

`DATABASE_URL` e `MIGRATE_ON_START` são configuração proposta para o Core. `TEST_DATABASE_URL` separa a BD descartável de integração, com ligação compatível com o executor atual. Não expor credenciais. A execução por arranque fica limitada a ambientes não produtivos quando configurada. O ADR-0010 integrado exige que a produção execute migrações num passo dedicado, uma vez por base e sob bloqueio, após backups verificados e antes de arrancar a nova cor. As migrações preservam compatibilidade com a cor ativa. Uma falha interrompe a troca e o rollback aplicacional conserva o schema compatível. Coordenar com a plataforma o carregamento operacional do seed e o ponto de verificação do catálogo. Rever Compose, Dockerfile, script dev e pipeline com a equipa de plataforma antes de os alterar. Reutilizar a cobertura de CI existente e coordenar PostgreSQL real e carregamento do seed com a plataforma. Os proxies existentes suportam os caminhos propostos.
