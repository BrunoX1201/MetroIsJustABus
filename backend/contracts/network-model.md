# Contrato do modelo de rede e seed

**Estado:** proposta para revisão pelas funcionalidades consumidoras.

**Responsável:** David, dono de `network-consultation` e `staff-management` (DV-06). Cada dono assegura especificação, backend, frontend, testes e a sua secção do relatório.

**Requisitos associados:** FR-1, FR-2 e FR-3, com D-05 e §§9.1–9.2 dos requisitos do projeto. Preserva as referências necessárias a FR-4/FR-8, FR-5, FR-12 a FR-17 e FR-23 nas funcionalidades consumidoras.

## Objetivo e âmbito

Definir as entidades do plano original da rede no Core, a sua identidade, as relações e versões e o conjunto de dados partilhado pelos testes. O contrato cobre linhas, paragens, horários recorrentes e viagens concretas com as passagens previstas. O Core é a autoridade destes dados. Os serviços independentes usam as interfaces publicadas pelo Core, em conformidade com os princípios de propriedade dos dados.

A consulta da rede e o plano original pertencem a `network-consultation` (NET). A aplicação de perturbações pertence a `disruptions` e a alteração autorizada do plano pertence a `staff-management`. Bilhética, ocupação e capacidade seguem os respetivos contratos.

### Estado das decisões

David adotou o modelo de oito tabelas após a [segunda revisão de Miguel no PR #20](https://github.com/BrunoX1201/MetroIsJustABus/pull/20#issuecomment-7525895865). O [ADR-0006](../../Documentation/adr/0006-versioned-schedules-and-operational-overlays.md) regista a decisão técnica submetida à aprovação da equipa. O esquema separa os horários recorrentes das ocorrências concretas, reduz os discriminadores e as verificações entre linhas e preserva as referências e os UUIDs já definidos.

João confirmou as regras de contexto do validador, capacidade e referência da validação. Os limites da janela, as previsões sem persistência e respostas HTTP, a vigência inicial do seed e a revisão de ocorrências materializadas são propostas técnicas do responsável NET submetidas à revisão dos consumidores. A aprovação formal decorre no PR #20.

## Esquema PostgreSQL

Todas as tabelas incluem as três colunas comuns abaixo. A tabela indica a obrigatoriedade de cada campo específico. «Sem default» significa que o valor é fornecido por quem escreve. Os UUIDs são do tipo PostgreSQL `uuid` e os identificadores são fornecidos em UUID v7 conforme as convenções.

| Coluna comum | Tipo | Obrigatória | Default | Restrição ou semântica |
|---|---|---|---|---|
| `id` | `uuid` | Sim | Sem default | PK da tabela, UUID v7. |
| `created_at` | `timestamptz` | Sim | `CURRENT_TIMESTAMP` | Instante de criação. |
| `updated_at` | `timestamptz` | Sim | `CURRENT_TIMESTAMP` | Instante da última alteração, atualizado na escrita. |

Todas as FKs são sem cascata na eliminação ou na alteração das chaves referenciadas (`NO ACTION`). As chaves de identidade permanecem estáveis.

| Tabela | Coluna | Tipo | Obrigatória | Default | FK ou outra restrição |
|---|---|---|---|---|---|
| `lines` | `source_code` | `text` | Sim | Sem default | Único. Código original estável, por exemplo `U1`. |
| `lines` | `line_type` | `text` | Sim | Sem default | `CHECK (line_type IN ('urban', 'suburban'))`. |
| `lines` | `name` | `text` | Sim | Sem default | Nome de apresentação. |
| `stops` | `source_stop_id` | `text` | Sim | Sem default | Único. Identificador original textual. |
| `stops` | `source_code` | `text` | Sim | Sem default | Único. Código original, distinto do ID. |
| `stops` | `name` | `text` | Sim | Sem default | Nome de apresentação. |
| `line_stops` | `line_id` | `uuid` | Sim | Sem default | FK para `lines(id)`. |
| `line_stops` | `stop_id` | `uuid` | Sim | Sem default | FK para `stops(id)`. |
| `line_stops` | `direction` | `text` | Sim | Sem default | `CHECK (direction IN ('P-S', 'S-P'))`. |
| `line_stops` | `pattern_no` | `integer` | Sim | Sem default | `CHECK (pattern_no > 0)`. Identifica um percurso na linha e sentido. |
| `line_stops` | `position` | `integer` | Sim | Sem default | `CHECK (position > 0)`. |
| `trips` | `line_id` | `uuid` | Sim | Sem default | FK para `lines(id)`. |
| `trips` | `service_date` | `date` | Sim | Sem default | Data de serviço imutável da identidade concreta. |
| `trips` | `schedule_id` | `uuid` | Sim | Sem default | Identidade do horário recorrente. A FK da revisão garante a referência a uma versão desse horário. |
| `trip_stop_times` | `trip_version_id` | `uuid` | Sim | Sem default | FK para `trip_versions(id)`. |
| `trip_stop_times` | `stop_id` | `uuid` | Sim | Sem default | FK para `stops(id)`. |
| `trip_stop_times` | `position` | `integer` | Sim | Sem default | `CHECK (position > 0)`. |
| `trip_stop_times` | `planned_at` | `timestamptz(0)` | Sim | Sem default | Instante concreto de passagem prevista. |
| `schedule_versions` | `schedule_id` | `uuid` | Sim | Sem default | UUID v7 da identidade lógica do horário, partilhado pelas revisões. |
| `schedule_versions` | `line_id` | `uuid` | Sim | Sem default | FK para `lines(id)`. |
| `schedule_versions` | `source_trip_id` | `text` | Sim para importados | Sem default | ID original integral em todas as revisões do horário importado. Pode ser nulo em horários criados no Core. |
| `schedule_versions` | `direction` | `text` | Sim | Sem default | Mesmo domínio de `line_stops.direction`. |
| `schedule_versions` | `final_destination` | `text` | Sim | Sem default | Rótulo de destino preservado na revisão. Na importação coincide com o nome da última paragem. |
| `schedule_versions` | `version` | `integer` | Sim | Sem default | `CHECK (version > 0)`. |
| `schedule_versions` | `day_variant` | `text` | Sim | Sem default | Domínio DV-11: `CHECK (day_variant IN ('weekday', 'saturday', 'sunday'))`. |
| `schedule_versions` | `time_zone` | `text` | Sim | Sem default | `CHECK (time_zone = 'Europe/Lisbon')` (DV-11). |
| `schedule_versions` | `effective_from` | `date` | Sim | Sem default | Primeira data de serviço abrangida. |
| `schedule_versions` | `published_at` | `timestamptz` | Na publicação | Sem default | Instante UTC; nulo enquanto estiver em rascunho. |
| `schedule_stop_times` | `schedule_version_id` | `uuid` | Sim | Sem default | FK para `schedule_versions(id)`. |
| `schedule_stop_times` | `stop_id` | `uuid` | Sim | Sem default | FK para `stops(id)`. |
| `schedule_stop_times` | `position` | `integer` | Sim | Sem default | `CHECK (position > 0)`. |
| `schedule_stop_times` | `local_time` | `time(0) without time zone` | Sim | Sem default | Hora local recorrente ao segundo. `CHECK (local_time < TIME '24:00:00')`. |
| `schedule_stop_times` | `day_offset` | `smallint` | Sim | `0` | `CHECK (day_offset >= 0)`. |
| `trip_versions` | `trip_id` | `uuid` | Sim | Sem default | Parte da FK composta para `trips`. |
| `trip_versions` | `schedule_version_id` | `uuid` | Sim | Sem default | Parte da FK composta para `schedule_versions`. |
| `trip_versions` | `line_id` | `uuid` | Sim | Sem default | Coluna comum às duas FKs compostas. |
| `trip_versions` | `schedule_id` | `uuid` | Sim | Sem default | Coluna comum às duas FKs compostas. |
| `trip_versions` | `version` | `integer` | Sim | Sem default | `CHECK (version > 0)`. |
| `trip_versions` | `service_date` | `date` | Sim | Sem default | Data de serviço atribuída ao plano concreto, parte da FK composta para `trips`. |
| `trip_versions` | `is_current` | `boolean` | Sim | `false` | Estado da revisão publicada. |

### Restrições de unicidade e FKs compostas

| Tabela | Restrição | Finalidade |
|---|---|---|
| `line_stops` | `UNIQUE (line_id, direction, pattern_no, position)` | Uma entrada por posição em cada sequência da linha. |
| `trips` | `UNIQUE (id, line_id, schedule_id, service_date)` | Chave referenciada pela FK composta. |
| `trips` | `UNIQUE (schedule_id, service_date)` | Uma identidade concreta por horário recorrente e data. |
| `schedule_versions` | `UNIQUE (id, line_id, schedule_id)` | Chave referenciada pela FK composta. |
| `schedule_versions` | `UNIQUE (schedule_id, version)` | Número de revisão único por horário lógico. |
| `schedule_stop_times` | `UNIQUE (schedule_version_id, position)` | Uma passagem por posição por versão do horário. |
| `trip_versions` | `UNIQUE (trip_id, version)` | Número de revisão único por viagem. |
| `trip_stop_times` | `UNIQUE (trip_version_id, position)` | Uma passagem por posição por versão da viagem. |

| Origem em `trip_versions` | Destino | Garantia |
|---|---|---|
| `(trip_id, line_id, schedule_id, service_date)` | `trips (id, line_id, schedule_id, service_date)` | A revisão preserva viagem, linha, horário lógico e data. |
| `(schedule_version_id, line_id, schedule_id)` | `schedule_versions (id, line_id, schedule_id)` | A versão pertence à mesma linha e ao mesmo horário lógico. |

A importação agrupa percursos pela linha, sentido e sequência completa de IDs de paragem. O catálogo corrente em `line_stops` guarda uma sequência por percurso, reutilizável pelas variantes semanais. `pattern_no` é local à linha e ao sentido. As versões guardam as próprias passagens por posição para conservar o percurso publicado perante alterações ao catálogo. Sentido e destino de uma versão de viagem são recuperáveis pela sua versão de horário.

A operação de publicação verifica na transação que cada horário lógico conserva a linha, a variante semanal e o ID original e que um ID original importado pertence a um único `schedule_id` em todo o histórico. A verificação e a escrita são serializadas pelo horário lógico e, para importados, também pelo identificador original para impedir associações concorrentes incompatíveis. A importação resolve previamente os nomes das passagens contra o catálogo e conserva IDs e códigos. `stops.lines` é derivável dos percursos e `isSuburbanOnly` dos tipos das linhas que servem a paragem. Os campos de origem evitam usar nomes editáveis como chaves. A associação por horário e data, validada pelas FKs compostas, impede transferir uma identidade concreta para outra data ou outro horário lógico.

### Diagrama entidade-relacionamento

```mermaid
erDiagram
    LINES ||--o{ LINE_STOPS : agrupa_por_sentido_e_percurso
    STOPS ||--o{ LINE_STOPS : integra
    LINES ||--o{ TRIPS : identifica
    LINES ||--o{ SCHEDULE_VERSIONS : programa
    SCHEDULE_VERSIONS ||--o{ SCHEDULE_STOP_TIMES : define
    STOPS ||--o{ SCHEDULE_STOP_TIMES : recebe
    TRIPS ||--o{ TRIP_VERSIONS : versiona
    SCHEDULE_VERSIONS ||--o{ TRIP_VERSIONS : fixa_horario_e_sentido
    LINE_STOPS {
        text direction
        integer pattern_no
        integer position
    }
    SCHEDULE_VERSIONS {
        uuid schedule_id
        text source_trip_id
        text direction
        text final_destination
        date effective_from
        timestamptz published_at
    }
    TRIPS {
        uuid schedule_id
        date service_date
    }
    TRIP_VERSIONS ||--o{ TRIP_STOP_TIMES : materializa
    STOPS ||--o{ TRIP_STOP_TIMES : recebe
```

As relações de `TRIP_VERSIONS` com `TRIPS` e `SCHEDULE_VERSIONS` correspondem às FKs compostas acima.

## Identidades e publicação (NET OQ-5)

| Identidade | Coluna | Estabilidade |
|---|---|---|
| Horário recorrente | `schedule_versions.schedule_id` | UUID lógico, comum a todas as revisões do horário de uma variante semanal e independente da data de ocorrência. A série é mantida pelo Core; cada revisão tem FK própria a partir do plano concreto. |
| Viagem concreta | `trips.id` | UUID público da ocorrência, estável para o par `(schedule_id, service_date)`. |
| Versão do horário | `schedule_versions.id` | UUID interno da revisão, referenciado por `trip_versions.schedule_version_id` para recuperar o horário exato. |
| Versão da viagem | `trip_versions.id` | UUID interno da revisão concreta, pai das passagens previstas dessa revisão. |

As chaves e FKs compostas suportam as quatro identidades. Dois horários da mesma linha e sentido com a mesma partida conservam UUIDs lógicos distintos e produzem duas ocorrências distintas na mesma data. O Core garante a existência de pelo menos uma revisão completa para cada ocorrência que persiste.

- Para cada horário lógico da variante aplicável, selecionar a versão com `published_at IS NOT NULL` e maior `effective_from <= service_date`. Uma versão publicada para data futura entra em vigor nessa data.
- A publicação normal rejeita `effective_from` anterior à data civil em Lisboa no momento de publicar. A publicação e a materialização são coordenadas por horário lógico para ordenar escritas concorrentes e obter uma revisão consistente. O índice parcial único rejeita uma segunda publicação para o mesmo horário e vigência. Uma repetição da publicação já confirmada pode devolver a revisão existente, preservando-a.
- Uma publicação e as suas passagens ficam confirmadas em conjunto. O plano publicado e a respetiva vigência conservam-se com as versões anteriores. Se for revista uma viagem concreta, a nova revisão e as suas passagens são publicadas numa transação com o mesmo `tripId`, um novo ID interno e a FK para a versão de horário efetivamente usada. `trip_versions.is_current` seleciona o plano concreto publicado e a troca é atómica.

### Revisão de ocorrências materializadas

Proposta NET para revisão dos consumidores. Uma publicação afeta as ocorrências para as quais a nova versão se torna aplicável pela data de serviço e cuja partida prevista no plano concreto vigente ainda é posterior ao instante da publicação. Cada ocorrência afetada já materializada recebe nova revisão concreta, com o mesmo `trips.id`, todas as passagens recalculadas e a referência exata à versão de horário publicada. As revisões e passagens anteriores são preservadas.

Se a partida vigente já ocorreu, ou se a nova partida calculada for anterior ou igual ao instante da publicação, a ocorrência mantém a revisão vigente e as respetivas passagens. Neste segundo caso, o horário publicado continua aplicável às outras ocorrências elegíveis. O Core coordena publicação e materialização concorrentes por horário lógico para que uma ocorrência elegível use a versão aplicável ou receba a revisão correspondente. A mudança de versão e as passagens são atómicas e a auditoria da publicação regista o resultado relevante segundo DV-10. A implementação e os pormenores da auditoria serão definidos em `staff-management`.

A revisão altera o plano original apenas para ocorrências elegíveis. As perturbações continuam a sobrepor efeitos operacionais segundo DV-03, preservando o plano publicado. As validações já registadas mantêm o significado e o UUID da ocorrência. A publicação autorizada com histórico recuperável concretiza D-05, FR-5 e FR-23, com auditoria DV-10 e retenção DV-12.

## Data de serviço e representação temporal (NET OQ-3)

A data de serviço é a data de calendário original da ocorrência, inclusive quando a primeira passagem ou parte do percurso ocorre depois da meia-noite. A variante deriva dessa data: `weekday` de segunda a sexta-feira, `saturday` ao sábado e `sunday` ao domingo. Os feriados seguem a variante semanal normal (DV-11).

A importação representa cada hora estendida por `day_offset` (quociente inteiro de horas por 24) e `local_time` (hora módulo 24, minutos e segundos). O Core soma o desvio em dias de calendário à data de serviço e converte a hora civil no fuso `Europe/Lisbon`. Em março, uma hora inexistente avança uma hora. Em outubro, uma hora repetida usa a primeira ocorrência (DV-11). Os instantes concretos são persistidos e apresentados ao segundo em UTC, em ISO 8601 com `Z`.

A consulta por linha e data seleciona pela data de serviço. A consulta por paragem e data seleciona as passagens previstas pela data civil local, usando o intervalo UTC entre a meia-noite local desse dia e a meia-noite local seguinte. Para descobrir ocorrências ainda por materializar numa pesquisa por paragem, consideram-se as datas de serviço candidatas dadas pelos desvios das passagens, seguidas de filtragem pelo instante convertido. Isso inclui passagens com origem no dia de serviço anterior.

## Materialização a pedido pelo Core

1. Obter uma ocorrência existente pela chave `(schedule_id, service_date)` ou resolver pelo seu UUID se este já for conhecido. A data de serviço determina a variante semanal.
2. Para criar uma ocorrência, verificar a janela de admissão e selecionar a revisão publicada aplicável por vigência. Criar a identidade concreta em UUID v7, preservando os UUIDs já definidos para as ocorrências de referência.
3. Na mesma transação, persistir a ocorrência, a primeira revisão concreta com a referência exata ao horário e todas as passagens previstas. A restrição única da ocorrência arbitra pedidos concorrentes. A tentativa concorrente recupera a ocorrência confirmada e devolve o mesmo `tripId`. Uma falha reverte a escrita completa.
4. Entregar o UUID concreto depois da confirmação. O Core pode resolver ou materializar a partir do horário lógico e da data no fluxo interno. O UUID de uma ocorrência desconhecida, por si só, não identifica o horário e a data necessários à materialização.

### Contexto do validador e ocupação

João confirmou que a página web do validador obtém o `tripId` na consulta de viagens por linha e data, e que os testes usam os UUIDs fixos dos conjuntos isolados. O fluxo interno pode resolver ou materializar a ocorrência quando necessário, sem depender de consulta anterior por um passageiro. A página só pode selecionar itens com `materialized = true`. A validação exige um `trips.id` existente e dispensa guardar ou expor `trip_version_id`. As revisões permanecem no Core e a identidade concreta mantém-se estável.

A capacidade pertence a `occupancy-usage`, que aplica uma capacidade standard única por omissão associada a `trips.id`. Uma previsão sem UUID concreto não é contexto de validação nem de ocupação. Mantêm-se o token de serviço na chamada interna (DV-17), o acesso sem renovação (DV-18), o consumo no módulo `tickets` (DV-19) e o papel `staff` no POST de validação (DV-20). A gestão de frota e a distinção por tipo de veículo ficam fora deste âmbito. O esquema de rede permanece sem colunas ou tabelas de capacidade.

### Janela de criação e respostas HTTP

A proposta do responsável NET fixa **N = 1 dia** e **M = 30 dias**. A janela inclusiva `[hoje − 1 dia, hoje + 30 dias]` avança automaticamente. O Core determina hoje pela data civil em `Europe/Lisbon`, uma vez por pedido, e aplica os limites à **data de serviço original** de cada ocorrência por criar. Os testes usam relógio controlado. A janela limita exclusivamente novas ocorrências. As ocorrências persistidas e as respetivas versões continuam consultáveis e conservadas fora da janela (DV-12).

Os quatro JSON confirmam um `day_offset` máximo de 1. A hora estendida máxima é `25:29:28` em DU. Assim, um dia de recuo cobre as passagens da madrugada de hoje cujo serviço começou ontem.

Para uma consulta por linha e data, o Core reúne as ocorrências persistidas e os horários publicados aplicáveis à data de serviço. Por paragem, pesquisa as passagens persistidas no intervalo civil pedido e considera todas as datas de serviço candidatas dos horários publicados, com base nos seus `day_offset`. A conversão DV-11 e o filtro pelo intervalo civil local determinam quais as passagens a incluir. A data civil da passagem decorre do instante em Lisboa, enquanto a ocorrência mantém a data de serviço original.

Para cada par `(scheduleId, serviceDate)`, prevalece o plano persistido vigente, incluindo quando uma revisão posterior do horário teria outro percurso. Para um par sem ocorrência, o Core escolhe a variante e a versão publicada aplicável e calcula todas as passagens. Dentro da janela materializa transacionalmente as ocorrências necessárias. Fora da janela devolve o plano calculado sem escrever ocorrências, versões ou passagens. Uma resposta pode misturar ambos os formatos, sem duplicar o par nem omitir passagens relevantes. Uma previsão é calculada a partir da publicação aplicável na leitura e pode mudar com novas publicações. O histórico de planos persistidos permanece disponível.

Por exemplo, com hoje a 9 de dezembro de 2026, uma passagem em 9 de janeiro de 2027 pode vir do serviço elegível de 8 de janeiro. Uma passagem em 8 de dezembro pode vir do serviço de 7 de dezembro, já fora da janela. Se houver plano aplicável para esse serviço e faltar a ocorrência, o Core inclui a previsão. A janela é avaliada por data de serviço, inclusive numa coleção com passagens provenientes de vários dias de serviço.

O detalhe por `(scheduleId, serviceDate)` usa a mesma resolução: devolve o plano persistido se existir, materializa dentro da janela se necessário e devolve a previsão completa fora da janela sem escritas. O detalhe direto por UUID concreto continua disponível. Os paths definitivos, a forma das coleções e os schemas serão fixados no OpenAPI da spec NET.

| Cenário | Resposta proposta |
|---|---|
| Consulta pública por linha ou paragem e data com plano aplicável, dentro ou fora da janela | `200 OK`, coleção completa de planos persistidos e previsões. Só são materializadas ocorrências em falta com data de serviço dentro da janela. Repetições preservam os UUIDs já atribuídos. |
| Consulta pública por data sem serviço ou passagens aplicáveis, para recurso existente e data válida | `200 OK`, coleção vazia. Inclui datas anteriores à vigência inicial sem plano persistido aplicável. |
| Detalhe por horário e data com plano aplicável | `200 OK`, plano completo persistido ou calculado segundo a regra acima. |
| Detalhe por horário e data sem ocorrência nem plano aplicável, ou horário inexistente | `404 Not Found`, Problem Details `schedule-occurrence-not-found`. |
| Data de calendário inválida | `400 Bad Request`, Problem Details `invalid-date`. |
| Detalhe por UUID de viagem existente | `200 OK`, com o plano e as passagens ordenadas, independentemente da janela. |
| UUID válido de viagem inexistente | `404 Not Found`, Problem Details `trip-not-found`, sem tentativa de materialização. |
| Operação que exige uma ocorrência concreta para um horário e data com plano aplicável, sem ocorrência e fora da janela | `400 Bad Request`, Problem Details `materialization-window-exceeded`, sem criar a ocorrência. Este erro é exclusivo de operações que exigem identidade concreta. |

Os erros usam `application/problem+json`. Os códigos estáveis correspondem ao último segmento de `type`. Exemplos ilustrativos, com data civil de Lisboa igual a 9 de dezembro de 2026 no segundo caso:

```json
{
  "type": "https://metroisjustabus.example/problems/invalid-date",
  "title": "Data inválida",
  "status": 400,
  "detail": "2026-02-30 não é uma data de calendário válida.",
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736"
}
```

```json
{
  "type": "https://metroisjustabus.example/problems/materialization-window-exceeded",
  "title": "Data de serviço fora da janela de criação",
  "status": 400,
  "detail": "A operação exige uma ocorrência concreta ainda por criar com data de serviço 2027-01-09. A janela de criação vai de 2026-12-08 a 2027-01-08, inclusive.",
  "traceId": "9e3b4b692b8c4a6ba0c0ab631fbefc13"
}
```

```json
{
  "type": "https://metroisjustabus.example/problems/trip-not-found",
  "title": "Viagem não encontrada",
  "status": 404,
  "detail": "Não existe uma viagem com o identificador indicado.",
  "traceId": "dfe1ea470f7142d6ae1c2be41e7e192a"
}
```

### Compatibilidade com consultas obrigatórias

FR-1 mantém a consulta do catálogo e das sequências ordenadas sem janela. A seleção por variante e vigência preserva FR-2. As coleções completas e o detalhe ordenado por UUID ou por horário e data permitem consultar as viagens planeadas e as horas previstas exigidas por FR-3, incluindo o plano aplicável fora da janela (REQ-NET-03 a REQ-NET-05 e §9.1). A vista efetiva conserva o plano de referência e aplica as perturbações em separado (D-05). A cobertura continua condicionada à existência de um plano publicado aplicável ou persistido. A aprovação da representação, o alinhamento PL6/OpenAPI e a validação da vista efetiva ainda estão pendentes.

## Dados de origem

Foram analisados `stops.json`, `trips-DU.json`, `trips-Sab.json` e `trips-Dom.json`, excluindo `__MACOSX`. São 39 paragens, 1 025 horários recorrentes e 16 162 passagens (7 461, 4 654 e 4 047 por variante). Os 1 025 IDs de viagem são únicos e os seus prefixos coincidem com linha, variante e sentido (`0 = P-S`, `1 = S-P`). A importação mantém a cadeia integral como ID de origem. O catálogo tem IDs, códigos e nomes únicos. As passagens só trazem nome e hora. Os nomes resolvem exatamente para uma paragem e as associações observadas coincidem com as linhas e a classificação suburbana do catálogo.

| Linha | Sentido | DU | Sab | Dom | Percursos DU/Sab/Dom |
| --- | --- | --- | --- | --- | --- |
| S1 | P-S | 30 | 14 | 11 | 3/2/1 |
| S1 | S-P | 33 | 14 | 10 | 3/2/1 |
| S2 | P-S | 28 | 13 | 9 | 3/1/1 |
| S2 | S-P | 30 | 13 | 10 | 3/1/1 |
| U1 | P-S | 54 | 49 | 46 | 1/1/1 |
| U1 | S-P | 45 | 37 | 48 | 1/1/1 |
| U2 | P-S | 43 | 30 | 29 | 1/1/1 |
| U2 | S-P | 47 | 39 | 27 | 1/1/1 |
| U3 | P-S | 72 | 42 | 38 | 1/1/1 |
| U3 | S-P | 77 | 51 | 36 | 1/1/1 |

Há 18 percursos distintos quando agrupados por linha, sentido e sequência. U1, U2 e U3 têm uma sequência por sentido em cada variante. Em S1 e S2, o serviço aos dias úteis inclui percursos curtos que começam ou terminam em Corvo ou Lousã - Estação, além dos que servem Serpins. O sábado conserva o percurso curto de Lousã - Estação em S1 e ao domingo ambas as linhas suburbanas usam os percursos completos. Cada destino coincide com a última paragem. No sentido inverso podem existir paragens distintas das do sentido de ida, como República (asc) e República (desc).

As passagens estão estritamente ordenadas na escala horária da origem, sem paragens repetidas na mesma viagem nem planos integralmente duplicados na mesma linha, variante e sentido. Em dias úteis, há 12 pares de partidas à mesma hora na mesma linha e sentido, seis em S1 e seis em S2, todos no sentido S-P e com percursos diferentes. Hora de partida por si só é insuficiente como chave. Das 16 162 passagens, 14 873 têm segundos diferentes de zero.

| Variante | Viagens que atravessam a meia-noite | Viagens que já começam em hora ≥ 24 | Passagens em hora ≥ 24 | Última hora literal |
|---|---|---|---|---|
| DU | 4 | 6 | 147 | `25:29:28` |
| Sab | 3 | 7 | 139 | `25:12:28` |
| Dom | 4 | 8 | 154 | `25:13:28` |

A hora estendida é uma representação da origem. Por exemplo, `24:00:20` de `s1-DU-0-567` em Lobazes corresponde a `local_time = 00:00:20` e `day_offset = 1`. A importação extrai o quociente inteiro de horas por 24 para `day_offset` e mantém a hora módulo 24, minutos e segundos. A variante e o ID continuam a ser os do ficheiro de origem. Com data de serviço de sexta-feira, `2026-07-10`, essa passagem aparece na consulta de Lobazes no sábado, `2026-07-11`, com `plannedAt = 2026-07-10T23:00:20Z`. No horário `s1-DU-0-595`, a própria partida de Coimbra B é `24:25:00`: para a mesma sexta-feira, conserva `weekday` e converte-se em `2026-07-10T23:25:00Z`, com data civil local de sábado.

## Seed operacional

O script de seed do Core importa a rede completa dos quatro JSON do Metrobus fornecidos por Gonçalo. Os originais foram analisados localmente em `metrobus-json-filtrados/`. O local previsto para os originais na implementação é `backend/core-api/seed/metrobus/`. As migrações criam o esquema. O script valida e importa os dados numa transação idempotente, preservando a sequência e a precisão de todas as passagens. A data de publicação e a vigência original do conjunto estão por confirmar. Como proposta NET, o seed operacional publica as versões iniciais com vigência desde a data civil de Lisboa da primeira instalação menos N dias (um dia). Este carregamento inicial numa base vazia é distinto da publicação operacional normal. O seed isolado usa vigência fixa e relógio controlado, cobrindo D0, D1 e as restantes datas de serviço dos cenários, incluindo as candidatas às passagens da madrugada.

| Variante | Linhas | Paragens servidas | Percursos | Entradas de percurso | Horários | Passagens recorrentes |
|---|---:|---:|---:|---:|---:|---:|
| DU (`weekday`) | 5 | 39 | 18 | 412 | 459 | 7 461 |
| Sab (`saturday`) | 5 | 39 | 12 | 258 | 302 | 4 654 |
| Dom (`sunday`) | 5 | 39 | 10 | 200 | 264 | 4 047 |
| Total com catálogo deduplicado | 5 | 39 | 18 | 412 | 1 025 | 16 162 |

O total de percursos e de entradas do catálogo usa a união das sequências das três variantes. Cada horário tem uma primeira versão com as suas passagens. O seed operacional inicializa o calendário recorrente. As viagens, versões concretas e passagens UTC são criadas pelo Core a pedido. Conjuntos isolados de testes podem importar um subconjunto consistente e fixar o relógio e a vigência para reproduzir cenários, incluindo D0/D1.

### Mapa de identidades fixas

Para os sufixos numéricos abaixo, o UUID v7 literal é o prefixo `01900000-0000-7000-8000-` seguido do sufixo com 12 algarismos, preenchido à esquerda com zeros. Os nomes de linha do seed usam o código original. U1, U2 e U3 são `urban`. S1 e S2 são `suburban`.

| Código da linha | Sufixo UUID |
| --- | --- |
| `U1` | 101 |
| `U2` | 102 |
| `U3` | 103 |
| `S1` | 104 |
| `S2` | 105 |

| ID original | Código original | Nome | Sufixo UUID |
| --- | --- | --- | --- |
| `229` | `cbr_mm048` | República (desc) | 429 |
| `230` | `cbr_mm047` | Mercado (desc) | 430 |
| `231` | `cbr_mm045` | Câmara (desc) | 431 |
| `232` | `cbr_mm032` | Loja de Cidadão | 432 |
| `233` | `cbr_mm026` | Portagem | 433 |
| `234` | `cbr_mm025` | Parque | 434 |
| `235` | `cbr_mm024` | Colégios | 435 |
| `236` | `cbr_mm023` | Arregaça | 436 |
| `237` | `cbr_mm022` | Norton de Matos | 437 |
| `238` | `cbr_mm021` | São José | 438 |
| `239` | `cbr_mm020` | Solum | 439 |
| `240` | `cbr_mm019` | Fernando Namora | 440 |
| `241` | `cbr_mm018` | Casa Branca | 441 |
| `242` | `cbr_mm017` | Vale das Flores | 442 |
| `269` | `cbr_mm027` | Aeminium | 469 |
| `270` | `cbr_mm028` | Arnado | 470 |
| `271` | `cbr_mm029` | Açude | 471 |
| `272` | `cbr_mm030` | Casa do Sal | 472 |
| `273` | `cbr_mm031` | Coimbra B | 473 |
| `274` | `cbr_mm033` | Câmara (asc) | 474 |
| `275` | `cbr_mm034` | Mercado (asc) | 475 |
| `276` | `cbr_mm035` | República (asc) | 476 |

### Percursos de referência

Cada percurso desta tabela tem `pattern_no = 1` dentro da sua linha e sentido. Com posição `p` iniciada em 1 e número de percurso na tabela `r`, o sufixo de `line_stops.id` é `6000 + 100 × r + p`.

| r | Linha | Sentido | Destino | Sequência de IDs originais |
| --- | --- | --- | --- | --- |
| 1 | U1 | P-S | Vale das Flores | 273 → 272 → 271 → 270 → 269 → 233 → 234 → 235 → 236 → 237 → 238 → 239 → 240 → 241 → 242 |
| 2 | U1 | S-P | Coimbra B | 242 → 241 → 240 → 239 → 238 → 237 → 236 → 235 → 234 → 233 → 269 → 270 → 271 → 272 → 273 |
| 3 | U2 | P-S | Vale das Flores | 229 → 230 → 231 → 232 → 233 → 234 → 235 → 236 → 237 → 238 → 239 → 240 → 241 → 242 |
| 4 | U2 | S-P | República (asc) | 242 → 241 → 240 → 239 → 238 → 237 → 236 → 235 → 234 → 233 → 232 → 274 → 275 → 276 |
| 5 | U3 | P-S | República (asc) | 273 → 272 → 271 → 270 → 232 → 274 → 275 → 276 |
| 6 | U3 | S-P | Coimbra B | 229 → 230 → 231 → 232 → 270 → 271 → 272 → 273 |

### Horários recorrentes de referência

A coluna `n` identifica a linha da tabela. Os sufixos são `400 + n` para `schedule_id`, `500 + n` para `schedule_versions.id` e `70000 + 100 × n + p` para `schedule_stop_times.id`. As passagens correspondem posição a posição ao percurso `r`. Os horários estão em `Europe/Lisbon`, com a precisão original.

| n | r | Variante | ID original | Horas por posição |
| --- | --- | --- | --- | --- |
| 1 | 1 | `weekday` | `u1-DU-0-854` | `05:05:00, 05:06:18, 05:07:25, 05:08:38, 05:09:47, 05:11:04, 05:12:28, 05:14:01, 05:15:04, 05:16:25, 05:17:29, 05:19:13, 05:20:24, 05:21:37, 05:22:53` |
| 2 | 2 | `weekday` | `u1-DU-1-773` | `04:43:00, 04:44:37, 04:45:48, 04:47:10, 04:48:45, 04:49:48, 04:51:09, 04:52:12, 04:53:43, 04:55:18, 04:56:24, 04:57:31, 04:58:49, 04:59:55, 05:01:26` |
| 3 | 3 | `weekday` | `u2-DU-0-619` | `06:35:00, 06:36:39, 06:38:01, 06:39:07, 06:40:35, 06:41:59, 06:43:32, 06:44:35, 06:45:56, 06:47:00, 06:48:44, 06:49:55, 06:51:08, 06:52:24` |
| 4 | 4 | `weekday` | `u2-DU-1-846` | `05:47:00, 05:48:37, 05:49:48, 05:51:10, 05:52:45, 05:53:48, 05:55:09, 05:56:12, 05:57:43, 05:59:18, 06:00:47, 06:01:45, 06:03:08, 06:04:12` |
| 5 | 5 | `weekday` | `u3-DU-0-856` | `05:25:00, 05:26:18, 05:27:25, 05:28:38, 05:30:10, 05:31:08, 05:32:31, 05:33:35` |
| 6 | 6 | `weekday` | `u3-DU-1-842` | `05:45:00, 05:46:39, 05:48:01, 05:49:07, 05:50:27, 05:51:45, 05:52:51, 05:54:22` |
| 7 | 1 | `saturday` | `u1-Sab-0-512` | `06:05:00, 06:06:18, 06:07:25, 06:08:38, 06:09:47, 06:11:04, 06:12:28, 06:14:01, 06:15:04, 06:16:25, 06:17:29, 06:19:13, 06:20:24, 06:21:37, 06:22:53` |
| 8 | 2 | `saturday` | `u1-Sab-1-372` | `06:37:00, 06:38:37, 06:39:48, 06:41:10, 06:42:45, 06:43:48, 06:45:09, 06:46:12, 06:47:43, 06:49:18, 06:50:24, 06:51:31, 06:52:49, 06:53:55, 06:55:26` |
| 9 | 3 | `saturday` | `u2-Sab-0-463` | `06:40:00, 06:41:39, 06:43:01, 06:44:07, 06:45:35, 06:46:59, 06:48:32, 06:49:35, 06:50:56, 06:52:00, 06:53:44, 06:54:55, 06:56:08, 06:57:24` |
| 10 | 4 | `saturday` | `u2-Sab-1-514` | `06:00:00, 06:01:37, 06:02:48, 06:04:10, 06:05:45, 06:06:48, 06:08:09, 06:09:12, 06:10:43, 06:12:18, 06:13:47, 06:14:45, 06:16:08, 06:17:12` |
| 11 | 5 | `saturday` | `u3-Sab-0-516` | `06:23:00, 06:24:18, 06:25:25, 06:26:38, 06:28:10, 06:29:08, 06:30:31, 06:31:35` |
| 12 | 6 | `saturday` | `u3-Sab-1-351` | `06:56:00, 06:57:39, 06:59:01, 07:00:07, 07:01:27, 07:02:45, 07:03:51, 07:05:22` |
| 13 | 1 | `sunday` | `u1-Dom-0-124` | `06:05:00, 06:06:18, 06:07:25, 06:08:38, 06:09:47, 06:11:04, 06:12:28, 06:14:01, 06:15:04, 06:16:25, 06:17:29, 06:19:13, 06:20:24, 06:21:37, 06:22:53` |
| 14 | 2 | `sunday` | `u1-Dom-1-263` | `06:26:00, 06:27:37, 06:28:48, 06:30:10, 06:31:45, 06:32:48, 06:34:09, 06:35:12, 06:36:43, 06:38:18, 06:39:24, 06:40:31, 06:41:49, 06:42:55, 06:44:26` |
| 15 | 3 | `sunday` | `u2-Dom-0-126` | `07:35:00, 07:36:39, 07:38:01, 07:39:07, 07:40:35, 07:41:59, 07:43:32, 07:44:35, 07:45:56, 07:47:00, 07:48:44, 07:49:55, 07:51:08, 07:52:44` |
| 16 | 4 | `sunday` | `u2-Dom-1-231` | `06:00:00, 06:01:37, 06:02:48, 06:04:10, 06:05:45, 06:06:48, 06:08:09, 06:09:12, 06:10:43, 06:12:18, 06:13:47, 06:14:45, 06:16:08, 06:17:42` |
| 17 | 5 | `sunday` | `u3-Dom-0-210` | `06:23:00, 06:24:18, 06:25:25, 06:26:38, 06:28:10, 06:29:08, 06:30:31, 06:31:35` |
| 18 | 6 | `sunday` | `u3-Dom-1-212` | `06:40:00, 06:41:39, 06:43:01, 06:44:07, 06:45:27, 06:46:45, 06:47:51, 06:49:22` |

### Extensão do mapa de UUIDs

Os registos das tabelas de referência mantêm os sufixos publicados. Para as 17 paragens restantes usar `200 + ID original numérico`, como no subconjunto original. Para os 12 percursos restantes, atribuir `r = 7…18` por ordem lexicográfica de linha e sentido e ordem numérica lexicográfica da sequência de IDs de paragem. Numa linha e sentido, numerar os novos `pattern_no` consecutivamente a partir de 1, preservando os números existentes. Aplicar a mesma fórmula de `line_stops.id` a cada posição.

Para os 1 007 horários restantes, atribuir `k = 1…1007` ordenando o ID original integral em ordem ASCII. Usar o prefixo de UUID v7 acima e os sufixos `10000 + k` para o horário lógico, `20000 + k` para a primeira versão e `1000000 + 100 × k + p` para a respetiva passagem, com `p` de base 1. Estas fórmulas aplicam-se ao conjunto inicial dos quatro JSON. O mapa produzido fica congelado por chave de origem. Futuros dados e revisões recebem UUIDs v7 próprios sem recalcular atribuições existentes. O Core reutiliza os UUIDs já definidos para as ocorrências concretas de referência sempre que materializa o mesmo par de horário e data; as restantes recebem UUID v7 na primeira materialização.

### Viagens concretas em testes isolados

No conjunto reduzido de CI, usar `D0 = 2026-07-10` (sexta-feira) e `D1 = 2026-07-11` (sábado). Numa demonstração com este conjunto isolado, `D0` é a data local de Lisboa escolhida na preparação e `D1` o dia civil seguinte. Materializam-se seis viagens por data, uma de cada percurso, com os horários da variante aplicável. A mesma regra permite preparar outras datas em bases isoladas.

O UUID v7 de cada viagem concreta é `01900000-0000-7000-8001-AAAAMMDDnn00`, em que `nn` é `n` com dois algarismos e a data é a da viagem do seed. Para a primeira versão usa-se o grupo `8002` com o mesmo sufixo. Para cada passagem concreta usa-se o grupo `8003` e substitui-se `00` pela posição com dois algarismos. Assim, a tabela de horários mais a data dão o mapa integral, com 12 viagens distintas mesmo quando D0 e D1 partilham a variante. Novas revisões operacionais recebem UUIDs próprios.

Por exemplo, `u1-DU-0-854` em D0 corresponde a `01900000-0000-7000-8001-202607100100`, referencia a versão de horário com sufixo `501` e passa em Coimbra B às `2026-07-10T04:05:00Z`, em Casa do Sal às `2026-07-10T04:06:18Z` e em Portagem às `2026-07-10T04:11:04Z`. Em D1, o primeiro horário U1 P-S é `u1-Sab-0-512`, com viagem `01900000-0000-7000-8001-202607110700` e primeira passagem às `2026-07-11T05:05:00Z`.

Neste conjunto isolado, as versões iniciais têm `version = 1` e as versões concretas publicadas têm `is_current = true`. O conjunto contém 3 linhas, 22 paragens, 74 entradas de percurso, 18 versões de horário, 222 passagens recorrentes, 12 viagens, 12 versões de viagem e 148 passagens concretas.

### Transação e idempotência

1. A primeira execução insere o catálogo completo, as primeiras versões recorrentes publicadas e as passagens numa transação. No arranque inicial, o início de vigência do conjunto define a data a partir da qual o calendário está disponível. O carregamento inicial numa base vazia é distinto da operação normal de publicação.
2. Numa repetição, o script verifica pelos IDs fixos as identidades, os vínculos estáveis, as versões iniciais imutáveis e as suas passagens. Uma instalação compatível termina sem escritas e mantém a vigência inicial persistida, sem a recalcular a cada arranque. Uma instalação incompatível falha integralmente. Nomes editáveis e composição corrente de `line_stops` podem divergir legitimamente da origem; a repetição preserva as alterações operacionais e as revisões posteriores.
3. As chaves únicas impedem duplicação quando duas inicializações concorrem. A tentativa em conflito reverte e pode verificar o conjunto já confirmado. Datas de referência diferentes para cenários de teste usam bases isoladas.

## Índices previstos

| Tabela e chave | Predicado | Fundamentação |
|---|---|---|
| `schedule_versions (schedule_id, effective_from DESC)`, único | `published_at IS NOT NULL` | Impõe uma publicação por horário e vigência e suporta a seleção da mais recente até à data de serviço. |
| `schedule_versions (line_id, day_variant, schedule_id, effective_from DESC)` | `published_at IS NOT NULL` | Descobre horários publicados de uma linha por variante. |
| `trip_versions (trip_id)`, único | `is_current` | Impõe uma revisão concreta vigente por viagem. |
| `trip_versions (line_id, service_date)` | `is_current` | Consulta o plano concreto por linha e data de serviço. |
| `trip_stop_times (stop_id, planned_at)` | — | Filtra passagens pelo intervalo UTC do dia civil local, associando-as às versões concretas selecionadas. |

As chaves únicas por versão e posição suportam a leitura ordenada. A chave única em `trips (schedule_id, service_date)` suporta a resolução da ocorrência e a materialização idempotente.

## Representações JSON para consumidores

Os nomes abaixo são a proposta para as interfaces do Core. Os endpoints e schemas OpenAPI serão definidos na respetiva spec. Uma ocorrência concreta conserva o campo `id` já publicado, igual a `tripId`. Uma previsão tem `id: null`, `tripId: null` e `materialized: false`. O par `(scheduleId, serviceDate)` identifica o plano datado nas duas formas. Nenhum UUID é atribuído à previsão. Cada passagem inclui `passageLocalDate`, a data civil de `plannedAt` em Lisboa.

| Recurso | Campos públicos |
|---|---|
| Linha | `id`, `code`, `name`, `lineType` (`urban` ou `suburban`). No detalhe, `patterns` contém `direction`, `patternNo` e `stopIds` por ordem. |
| Paragem | `id`, `code`, `name`. |
| Horário recorrente | `id` lógico, `lineId`, `dayType`, `direction`, `finalDestination` e `stopTimes` ordenadas. |
| Passagem recorrente | `position`, `stopId`, `localTime` (`HH:MM:SS` em Lisboa), `dayOffset` (dias após a data local de referência). |
| Plano datado | `id`, `tripId`, `materialized`, `scheduleId`, `lineId`, `serviceDate` (`YYYY-MM-DD`), `direction`, `departureAt` (instante da primeira passagem prevista), `finalDestination` e `stopTimes` ordenadas. Se `materialized` for verdadeiro, `id = tripId` e ambos contêm o UUID concreto. |
| Passagem de plano datado | `position`, `stopId`, `plannedAt` (instante UTC ISO 8601 com `Z`, tal como `departureAt`) e `passageLocalDate` (`YYYY-MM-DD`, data civil em Lisboa). |

O Core conserva internamente o `scheduleVersionId`, o ID da revisão da viagem e os IDs das linhas de passagem para integridade e histórico. Estes identificadores de revisão ficam fora das representações públicas acima. Um consumidor que precise da revisão exata para auditoria deve acordar essa referência no seu próprio contrato.

Exemplos completos para U3 P-S, horário `u3-DU-0-856`, com relógio a 10 de julho de 2026 e a mesma versão publicada aplicável nas duas datas. A ocorrência de D0 usa o UUID de referência. A previsão de 14 de agosto é devolvida sem escrita.

```json
{
  "id": "01900000-0000-7000-8001-202607100500",
  "tripId": "01900000-0000-7000-8001-202607100500",
  "materialized": true,
  "scheduleId": "01900000-0000-7000-8000-000000000405",
  "lineId": "01900000-0000-7000-8000-000000000103",
  "serviceDate": "2026-07-10",
  "direction": "P-S",
  "departureAt": "2026-07-10T04:25:00Z",
  "finalDestination": "República (asc)",
  "stopTimes": [
    {"position": 1, "stopId": "01900000-0000-7000-8000-000000000473", "plannedAt": "2026-07-10T04:25:00Z", "passageLocalDate": "2026-07-10"},
    {"position": 2, "stopId": "01900000-0000-7000-8000-000000000472", "plannedAt": "2026-07-10T04:26:18Z", "passageLocalDate": "2026-07-10"},
    {"position": 3, "stopId": "01900000-0000-7000-8000-000000000471", "plannedAt": "2026-07-10T04:27:25Z", "passageLocalDate": "2026-07-10"},
    {"position": 4, "stopId": "01900000-0000-7000-8000-000000000470", "plannedAt": "2026-07-10T04:28:38Z", "passageLocalDate": "2026-07-10"},
    {"position": 5, "stopId": "01900000-0000-7000-8000-000000000432", "plannedAt": "2026-07-10T04:30:10Z", "passageLocalDate": "2026-07-10"},
    {"position": 6, "stopId": "01900000-0000-7000-8000-000000000474", "plannedAt": "2026-07-10T04:31:08Z", "passageLocalDate": "2026-07-10"},
    {"position": 7, "stopId": "01900000-0000-7000-8000-000000000475", "plannedAt": "2026-07-10T04:32:31Z", "passageLocalDate": "2026-07-10"},
    {"position": 8, "stopId": "01900000-0000-7000-8000-000000000476", "plannedAt": "2026-07-10T04:33:35Z", "passageLocalDate": "2026-07-10"}
  ]
}
```

```json
{
  "id": null,
  "tripId": null,
  "materialized": false,
  "scheduleId": "01900000-0000-7000-8000-000000000405",
  "lineId": "01900000-0000-7000-8000-000000000103",
  "serviceDate": "2026-08-14",
  "direction": "P-S",
  "departureAt": "2026-08-14T04:25:00Z",
  "finalDestination": "República (asc)",
  "stopTimes": [
    {"position": 1, "stopId": "01900000-0000-7000-8000-000000000473", "plannedAt": "2026-08-14T04:25:00Z", "passageLocalDate": "2026-08-14"},
    {"position": 2, "stopId": "01900000-0000-7000-8000-000000000472", "plannedAt": "2026-08-14T04:26:18Z", "passageLocalDate": "2026-08-14"},
    {"position": 3, "stopId": "01900000-0000-7000-8000-000000000471", "plannedAt": "2026-08-14T04:27:25Z", "passageLocalDate": "2026-08-14"},
    {"position": 4, "stopId": "01900000-0000-7000-8000-000000000470", "plannedAt": "2026-08-14T04:28:38Z", "passageLocalDate": "2026-08-14"},
    {"position": 5, "stopId": "01900000-0000-7000-8000-000000000432", "plannedAt": "2026-08-14T04:30:10Z", "passageLocalDate": "2026-08-14"},
    {"position": 6, "stopId": "01900000-0000-7000-8000-000000000474", "plannedAt": "2026-08-14T04:31:08Z", "passageLocalDate": "2026-08-14"},
    {"position": 7, "stopId": "01900000-0000-7000-8000-000000000475", "plannedAt": "2026-08-14T04:32:31Z", "passageLocalDate": "2026-08-14"},
    {"position": 8, "stopId": "01900000-0000-7000-8000-000000000476", "plannedAt": "2026-08-14T04:33:35Z", "passageLocalDate": "2026-08-14"}
  ]
}
```

### Etiquetas de perturbação e alcance

As etiquetas de linha e paragem usam `{id, code}` e `{id, name}`. A etiqueta de horário para eventos segue a segunda revisão de Miguel no PR #20. Exemplo do formato da etiqueta.

```json
{
  "id": "<schedule-uuid>",
  "lineId": "<line-uuid>",
  "dayType": "weekday",
  "departureLocalTime": "07:30:00",
  "dayOffset": 0,
  "finalDestination": "Serpins"
}
```

O `id` da etiqueta e os `tripIds` do evento referenciam os UUIDs lógicos dos horários recorrentes, distintos do `tripId` da validação, que referencia `trips.id`. A primeira passagem da versão recorrente fornece `departureLocalTime` e `dayOffset`. A etiqueta permite apresentar o horário e destino sem consulta adicional ao Core.

Segundo AMB-1 e FD-02 de `disruptions`, o alvo por viagem é o horário do tipo de dia. O instante UTC da primeira passagem prevista da ocorrência seleciona o efeito no intervalo `[startsAt, min(endsAt, endedAt))` de FD-04, tratando limites superiores ausentes como infinito. Assim, um intervalo que cubra uma partida pode atingir uma só ocorrência. Uma perturbação sem data de fim continua representável por um conjunto finito de UUIDs de horários. A vista efetiva recebe `scheduleId`, `serviceDate`, `lineId`, `departureAt` e as paragens do plano. Pode receber `tripId` nulo. Aplica FD-02 tanto aos planos persistidos como às previsões, usando o par horário/data para identificar cada resultado. Para alvos de linha e paragem, usa a linha e o percurso aplicável. A comparação temporal usa a primeira passagem prevista no plano original. A avaliação e a expansão de alvos usam apenas leituras, incluindo o cálculo de partidas quando necessário. Os efeitos são devolvidos em separado do plano original segundo DV-03.

A atualização do contrato de eventos é dependência do PR de Miguel, em seguimento do [PR #18](https://github.com/BrunoX1201/MetroIsJustABus/pull/18). Os schemas, exemplos e README existentes ainda usam `departureTime`. Miguel coordena a alteração e o alinhamento de `disruptions` e `notifications`; se a v1 já tiver sido aceite, uma mudança incompatível exige nova versão.

### Integridade do alvo recorrente

`schedule_versions.schedule_id` repete-se por revisão e não serve, sozinho, de destino de FK. As opções abaixo são propostas de coordenação com Miguel. O esquema de rede permanece com oito tabelas.

| Opção | Garantias e custos |
|---|---|
| **Recomendada:** ancorar o alvo à primeira revisão retida, com FK composta para `schedule_versions (schedule_id, version)` e valor de versão fixo em 1 na tabela de alvos. | Reutiliza a chave única existente e garante a existência da série sem novas tabelas de rede. A série tem de ter a sua revisão inicial publicada e retida. A transação de registo verifica a publicação e a validade do alvo. O Core coordena a verificação com publicações concorrentes, a FK impede referências pendentes e a retenção sem cascata preserva a âncora. A revisão 1 comprova a existência, enquanto o efeito usa o UUID lógico e o plano aplicável à data. |
| Guardar a revisão publicada que comprova a existência do alvo, com FK composta para a chave existente `(id, line_id, schedule_id)`. | A FK protege a correspondência entre revisão, linha e horário sob concorrência. Preserva a referência à revisão conhecida no registo, à custa de mais campos e seleção transacional dessa revisão. O efeito continua a ser avaliado pelo horário lógico. |
| Validar a existência no Core com escritas coordenadas e retenção das revisões. | Mantém só o UUID lógico na tabela de alvos. Para proteger contra corridas, todas as escritas relevantes têm de respeitar a mesma serialização por horário lógico e verificar a existência de publicação na transação. A base não assegura por FK o vínculo e escritas fora desse caminho podem quebrá-lo. |

Proposta para Miguel. Guardar o UUID lógico como alvo, usar a primeira revisão publicada e retida como âncora declarativa e manter os `tripIds` do evento como IDs lógicos. Confirmar esta opção e o invariante da revisão inicial, incluindo a ordem das duas escritas concorrentes de publicação inicial e de registo, antes de alterar o design de `disruptions`. Se a revisão 1 não puder servir de âncora publicada, a segunda opção preserva uma FK declarativa com a revisão publicada verificada no registo.

## Garantias e questões pendentes

| Responsável | Garantia ou decisão já tomada | Questão pendente |
|---|---|---|
| David, consumidores e equipa | Materialização a pedido, calendário e regras de data consolidados. | Rever a janela, o HTTP, a vigência inicial do seed e a revisão automática propostos. Aprovar as previsões e a resolução por horário/data e alinhar a spec NET e o OpenAPI. |
| David, em `staff-management` | Planos e passagens históricos preservados (DV-12). Autoria e auditoria segundo DV-10. | Detalhar a implementação da revisão de ocorrências e da auditoria, e decidir sobre eventual histórico próprio da topologia corrente. |
| Miguel | Alvos recorrentes de perturbações e respetiva etiqueta definidos. | Atualizar o contrato de eventos e alinhar a expansão, a vista efetiva e as subscrições. Acordar a FK, a chave horário/data em `effectiveFor`, o substituto de `departureTime` e a cobertura da vista efetiva nas listas (REQ-DIS-16). |
| Equipa | Decisão técnica adotada pelo responsável. | Revisão do contrato e aprovação formal do ADR no PR, com revisão PL6 das alterações às specs. |

## Verificações previstas para o contrato

- Conferir o seed completo com os quatro JSON: contagens, mapa de UUIDs globalmente único, todos os percursos, sequências, horários, destinos e passagens ao segundo. Repetir a instalação e verificar transação, concorrência e preservação de alterações legítimas.
- Em base isolada, usar `s1-DU-1-636` (Corvo → Coimbra B, 25 paragens) e `s1-DU-1-851` (Serpins → Coimbra B, 32 paragens), ambas S1, S-P, `weekday`, com partida às `07:30:00` locais. Verificar dois horários e dois `tripId` distintos com a mesma partida UTC, preservando todas as passagens e as posições em cada percurso.
- Materializar D0/D1 no conjunto reduzido e confirmar 12 viagens e 148 passagens concretas. Testar uma data fora do conjunto D0/D1 com variante de domingo e dentro da janela. Testar os dois limites inclusivos com relógio controlado, os quatro cenários de coleção (criação, leitura histórica, ausência de plano e previsão fora da janela sem escritas), o caso misto por paragem, o detalhe por horário/data, os códigos de erro e a leitura por UUID. Testar a obtenção pelo fluxo do validador sem consulta pública e dois pedidos concorrentes para uma ocorrência.
- Verificar a normalização de `24:00:20` e de uma primeira partida igual ou superior a 24:00, a data civil face à data de serviço e ambas as transições de hora de DV-11.
- Verificar publicação futura, escolha por vigência, rejeição de retroatividade e de conflito na mesma vigência, FKs compostas e preservação da revisão exata e das passagens de uma viagem já materializada. Cobrir uma ocorrência futura revista, uma partida já ocorrida e uma partida futura que a nova versão colocaria no passado. Repetir o seed com o relógio avançado e verificar que mantém a vigência inicial.
- Verificar que uma perturbação atua pela partida em planos persistidos e previsões sem materialização, inclusive com fim manual ou sem data de fim, e conserva o plano original. Testar a interoperabilidade com o evento após a atualização do respetivo contrato.

## Referências

- [Enunciado v1.1, pp. 7–8](../../Automated_Software_Development_Project_Complete.v1.1.pdf).
- [Requisitos do projeto, FR-1 a FR-3, D-05 e §§9.1–9.2](../../Documentation/Requirements.md).
- [Índice SDD](../../.ai/sdd/INDEX.md). [Spec NET na versão analisada, commit `ec9dd11`](https://github.com/BrunoX1201/MetroIsJustABus/blob/ec9dd11f3b002dafe9271bc19bb2609aeaed7f4a/.ai/sdd/specs/network-consultation/requirements.md).
- [Plano da equipa e contratos do Dia 0](../../Documentation/plans/2026-12-05-plano-equipa.md) e [decisões da equipa](https://github.com/BrunoX1201/MetroIsJustABus/blob/main/Documentation/plans/duvidas.md).
- [Spec de perturbações (AMB-1, FD-02 e FD-04)](https://github.com/BrunoX1201/MetroIsJustABus/blob/6cf2743/.ai/sdd/specs/disruptions/requirements.md).
- [Convenções](../../.ai/steering/conventions.md) e [princípios](../../.ai/steering/principles.md).
