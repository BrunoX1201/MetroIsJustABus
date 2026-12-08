# Contrato do modelo de rede e seed

**Estado:** proposta para revisão pelas funcionalidades consumidoras.

**Responsável:** David, dono de `network-consultation` e `staff-management` (DV-06). Cada dono assegura especificação, backend, frontend, testes e a sua secção do relatório.

**Requisitos associados:** FR-1, FR-2 e FR-3, com D-05 e §§9.1–9.2 dos requisitos do projeto. Preserva as referências necessárias a FR-4/FR-8, FR-5, FR-12 a FR-17 e FR-23 nas funcionalidades consumidoras.

## Objetivo e âmbito

Definir as entidades do plano original da rede no Core, a sua identidade, as relações e versões e o conjunto de dados partilhado pelos testes. O contrato cobre linhas, paragens, horários recorrentes e viagens concretas com as passagens previstas. O Core é a autoridade destes dados. Os serviços independentes usam as interfaces publicadas pelo Core, em conformidade com os princípios de propriedade dos dados.

A consulta da rede e o plano original pertencem a `network-consultation` (NET). A aplicação de perturbações pertence a `disruptions` e a alteração autorizada do plano pertence a `staff-management`. Bilhética, ocupação e capacidade seguem os respetivos contratos.

### Estado das decisões

FR-1 a FR-3, D-05, as convenções do projeto e a fundação do Dia 0 são a base registada no projeto. A análise e o rascunho de requisitos NET foram aceites para PL6. A proposta das oito tabelas, a topologia do seed e os refinamentos técnicos foram aceites como base para redigir este documento. O esquema de oito tabelas mantém-se nesta revisão do contrato. A alternativa de cinco tabelas está proposta no ADR-0006. O esquema, os índices e os dados concretos ficam **em revisão pelos consumidores**. As decisões do PR #15 são as registadas em [`duvidas.md` em main](https://github.com/BrunoX1201/MetroIsJustABus/blob/main/Documentation/plans/duvidas.md).

As cinco tabelas previstas no Dia 0 representam a rede e as passagens concretas. As três adicionais dão identidade própria à versão do horário recorrente, às suas passagens e à revisão de uma viagem. Isto permite ligar cada revisão ao horário que lhe deu origem e conservar o mesmo `tripId` para quem referencia a viagem.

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
| `trip_stop_times` | `planned_at` | `timestamptz` | Sim | Sem default | Instante concreto de passagem prevista. |
| `schedule_versions` | `schedule_id` | `uuid` | Sim | Sem default | UUID v7 da identidade lógica do horário, partilhado pelas revisões. |
| `schedule_versions` | `line_id` | `uuid` | Sim | Sem default | FK para `lines(id)`. |
| `schedule_versions` | `source_trip_id` | `text` | Sim para importados | Sem default | ID original integral em todas as revisões do horário importado. Pode ser nulo em horários criados no Core. |
| `schedule_versions` | `direction` | `text` | Sim | Sem default | Mesmo domínio de `line_stops.direction`. |
| `schedule_versions` | `final_destination` | `text` | Sim | Sem default | Rótulo de destino preservado na revisão. Na importação coincide com o nome da última paragem. |
| `schedule_versions` | `version` | `integer` | Sim | Sem default | `CHECK (version > 0)`. |
| `schedule_versions` | `day_variant` | `text` | Sim | Sem default | Domínio DV-11: `CHECK (day_variant IN ('weekday', 'saturday', 'sunday'))`. |
| `schedule_versions` | `time_zone` | `text` | Sim | Sem default | `CHECK (time_zone = 'Europe/Lisbon')` (DV-11). |
| `schedule_versions` | `is_current` | `boolean` | Sim | `false` | Estado da revisão publicada. |
| `schedule_stop_times` | `schedule_version_id` | `uuid` | Sim | Sem default | FK para `schedule_versions(id)`. |
| `schedule_stop_times` | `stop_id` | `uuid` | Sim | Sem default | FK para `stops(id)`. |
| `schedule_stop_times` | `position` | `integer` | Sim | Sem default | `CHECK (position > 0)`. |
| `schedule_stop_times` | `local_time` | `time(0) without time zone` | Sim | Sem default | Hora local recorrente ao segundo, inferior a `24:00:00`. |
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

A operação de publicação verifica na transação que cada horário lógico conserva a linha e o ID original e que um ID original importado pertence a um único `schedule_id` em todo o histórico. A verificação e a escrita são serializadas pelo identificador original para impedir associações concorrentes a horários diferentes. A importação resolve previamente os nomes das passagens contra o catálogo e conserva IDs e códigos. `stops.lines` é derivável dos percursos e `isSuburbanOnly` dos tipos das linhas que servem a paragem. Os campos de origem evitam usar nomes editáveis como chaves. A associação por horário e data, validada pelas FKs compostas, impede transferir uma identidade concreta para outra data ou outro horário lógico.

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
    }
    TRIPS {
        uuid schedule_id
        date service_date
    }
    TRIP_VERSIONS ||--o{ TRIP_STOP_TIMES : materializa
    STOPS ||--o{ TRIP_STOP_TIMES : recebe
```

As relações de `TRIP_VERSIONS` com `TRIPS` e `SCHEDULE_VERSIONS` correspondem às FKs compostas acima.

## Versionamento e representação temporal

- `trips.id` é o `tripId` público e permanece estável entre revisões. A primeira revisão usa `version = 1`. Uma nova revisão recebe um identificador e um número de versão próprios e novas passagens. A criação publica a versão e as passagens na mesma transação.
- Uma revisão publicada conserva a sua versão de horário, data de serviço, sequência e horas. Uma revisão de horário conserva a sua variante, fuso e passagens recorrentes. A publicação altera a marca de vigência e o respetivo `updated_at`, mantendo os dados históricos do plano. As perturbações aplicam-se sobre esse plano.
- Dois **índices únicos parciais** impõem na BD o limite de uma revisão com `is_current = true` por identidade: um em `schedule_versions (schedule_id)` e outro em `trip_versions (trip_id)`, ambos com o predicado `WHERE is_current`.
- A troca de revisão vigente é atómica. Na mesma transação, a escrita desmarca a revisão anterior, marca a nova e termina com exatamente uma revisão vigente. A unicidade parcial garante o máximo de uma mesmo com escritas concorrentes. Caso haja conflito, a transação não publica uma revisão parcial.
- `is_current` identifica a revisão publicada como vigente. A escolha da versão aplicável a uma data de serviço, incluindo publicação futura, continua em aberto.
- `local_time` é uma hora de relógio no fuso de `schedule_versions.time_zone`. `day_offset` é o número de dias de calendário a somar à data local de referência da partida. Uma passagem às `00:10` com `day_offset = 1` ocorre no dia local seguinte ao da referência.
- `service_date` é uma data de calendário. `planned_at`, `created_at` e `updated_at` representam instantes. O Core apresenta os instantes em UTC, em ISO 8601 com `Z`. A data de referência mais `day_offset` determina a data civil usada na conversão. Em `Europe/Lisbon`, uma hora inexistente em março avança uma hora e uma hora repetida em outubro usa a primeira ocorrência (DV-11). A associação da data de referência à data de serviço e à data pedida numa consulta por paragem permanece em aberto (OQ-3). Durante o projeto, as revisões, passagens e referências históricas são preservadas (DV-12).

O calendário recorrente usa `weekday` de segunda a sexta-feira, `saturday` ao sábado e `sunday` ao domingo. Os feriados seguem a variante semanal normal, sem variantes especiais (DV-11).

## Materialização a pedido pelo Core

**Proposta de desenho para revisão.** D0 e D1 dão dados imediatos para CI e demonstração. Para qualquer data coberta pelo calendário semanal, uma operação interna do Core obtém ou materializa as ocorrências dos horários aplicáveis. A proposta não fixa novos endpoints.

1. Determinar a variante semanal da data de serviço e selecionar a revisão publicada de cada horário lógico com início de vigência mais recente anterior ou igual à data pedida. A marca `is_current` do esquema atual é insuficiente para essa seleção. O campo de vigência e o procedimento de publicação serão consolidados após a revisão do [ADR-0006](../../Documentation/adr/0006-versioned-schedules-and-operational-overlays.md) e de OQ-5.
2. Usar a identidade do horário lógico e a data de serviço como chave da ocorrência recorrente. Os UUIDs concretos já definidos no seed são preservados. Para as restantes ocorrências, o Core atribui um UUID v7 na primeira materialização. Partidas à mesma hora com horários lógicos distintos conservam identidades distintas.
3. Na mesma transação, selecionar a revisão aplicável, gravar a identidade e a revisão concreta com a referência exata ao horário e gravar todas as passagens calculadas com `Europe/Lisbon`, `day_offset` e as regras de DV-11. A seleção tem de ser consistente com publicações concorrentes. A unicidade da ocorrência arbitra duas materializações simultâneas. Em caso de conflito, recuperar a ocorrência confirmada e devolver o mesmo `tripId`. Uma falha reverte a escrita completa.
4. Persistir a ocorrência antes de comunicar o `tripId` a um consumidor. O Core resolve posteriormente o identificador por leitura. Um UUID desconhecido não fornece os dados necessários para reconstruir uma ocorrência.
5. Conservar as revisões e as respetivas passagens. Uma revisão publicada mantém o horário de que derivou. As correções às ocorrências existentes exigem uma nova revisão com o mesmo `tripId`, segundo a política ainda por acordar em OQ-5. A vista efetiva sobrepõe perturbações ao plano original (DV-03).

A preparação do contexto do validador pode usar a mesma operação interna a partir da data e horário ou selecionar uma ocorrência já materializada. O modo de atribuição de contexto deve ser acordado com **João**. A decisão de validação continua a resolver o `tripId` no Core, sem depender de uma consulta pública anterior e segundo DV-05.

Acordar com **Miguel** como expandir perturbações sem data de fim. Uma lista finita de `tripIds` não representa todas as ocorrências futuras. Uma opção é manter os `lineIds` ou `stopIds` como alcance persistente, aplicar a perturbação às viagens materializadas depois e limitar a enumeração de viagens ao alcance finito acordado. As implicações para subscrições por viagem ficam em revisão.

Comparada com um job, a materialização a pedido evita depender de uma janela pré-calculada, com custo adicional na primeira consulta. Comparada com a criação pelo pessoal, cobre o calendário sem intervenção manual. A equipa deve rever o custo de consultas amplas e a retenção dos registos gerados (DV-12).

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

A hora estendida é uma representação da origem. Por exemplo, `24:00:20` de `s1-DU-0-567` em Lobazes corresponde a `local_time = 00:00:20` e `day_offset = 1`. A importação extrai o quociente inteiro de horas por 24 para `day_offset` e mantém a hora módulo 24, minutos e segundos. A variante e o ID continuam a ser os do ficheiro de origem. A regra de inclusão nas consultas continua em OQ-3.

## Seed partilhado

Os quatro ficheiros de origem são os JSON de horários do Metrobus fornecidos à equipa por Miguel. A data de recolha ou publicação e o período de vigência original estão por confirmar. As datas de CI são datas de teste.

Propõe-se guardar os originais em `backend/core-api/seed/metrobus/`. As migrações criam o esquema. Um script de seed do Core valida os quatro ficheiros e importa a seleção em transação idempotente, segundo as regras desta secção. Na importação, `DU`, `Sab` e `Dom` passam a `weekday`, `saturday` e `sunday`, e os valores `urbana` e `suburbana` passam a `urban` e `suburban`. As passagens são resolvidas pelo nome no catálogo validado, preservando IDs originais, percursos completos, precisão ao segundo e o mapa de UUIDs. Os originais mantêm a sua estrutura e valores.

### Seleção proposta para revisão dos consumidores

O limite de 12 paragens do plano da equipa é incompatível com três linhas e percursos completos. A menor união, escolhendo um percurso por linha entre todas as combinações possíveis, tem 19 paragens (U1/U2/U3). Com os dois sentidos das três linhas, a união tem 22. Propõem-se **U1, U2 e U3, 22 paragens, seis percursos e 18 horários recorrentes**. A seleção usa a primeira partida de cada combinação linha/sentido/variante, com desempate pelo ID original. Mantém as paragens intermédias e as horas da origem. Outros percursos e partidas integram o conjunto completo analisado. As horas do seed têm `day_offset = 0`. Portagem é partilhada por U1 e U2 e Loja de Cidadão por U2 e U3.

### Mapa de identidades fixas

Para os sufixos numéricos abaixo, o UUID v7 literal é o prefixo `01900000-0000-7000-8000-` seguido do sufixo com 12 algarismos, preenchido à esquerda com zeros. Os nomes de linha do seed usam o código original. As três têm tipo `urban`.

| Código da linha | Sufixo UUID |
| --- | --- |
| `U1` | 101 |
| `U2` | 102 |
| `U3` | 103 |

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

### Percursos

Cada percurso tem `pattern_no = 1` dentro da sua linha e sentido. Com posição `p` iniciada em 1 e número de percurso na tabela `r`, o sufixo de `line_stops.id` é `6000 + 100 × r + p`.

| r | Linha | Sentido | Destino | Sequência de IDs originais |
| --- | --- | --- | --- | --- |
| 1 | U1 | P-S | Vale das Flores | 273 → 272 → 271 → 270 → 269 → 233 → 234 → 235 → 236 → 237 → 238 → 239 → 240 → 241 → 242 |
| 2 | U1 | S-P | Coimbra B | 242 → 241 → 240 → 239 → 238 → 237 → 236 → 235 → 234 → 233 → 269 → 270 → 271 → 272 → 273 |
| 3 | U2 | P-S | Vale das Flores | 229 → 230 → 231 → 232 → 233 → 234 → 235 → 236 → 237 → 238 → 239 → 240 → 241 → 242 |
| 4 | U2 | S-P | República (asc) | 242 → 241 → 240 → 239 → 238 → 237 → 236 → 235 → 234 → 233 → 232 → 274 → 275 → 276 |
| 5 | U3 | P-S | República (asc) | 273 → 272 → 271 → 270 → 232 → 274 → 275 → 276 |
| 6 | U3 | S-P | Coimbra B | 229 → 230 → 231 → 232 → 270 → 271 → 272 → 273 |

### Horários recorrentes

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

### Viagens concretas

Em CI, usar `D0 = 2026-07-10` (sexta-feira) e `D1 = 2026-07-11` (sábado). Na demonstração, `D0` é a data local de Lisboa escolhida na preparação e `D1` o dia civil seguinte. Materializam-se seis viagens por data, uma de cada percurso, com os horários da variante aplicável. A mesma regra permite preparar outras datas em bases isoladas.

O UUID v7 de cada viagem concreta é `01900000-0000-7000-8001-AAAAMMDDnn00`, em que `nn` é `n` com dois algarismos e a data é a da viagem do seed. Para a primeira versão usa-se o grupo `8002` com o mesmo sufixo. Para cada passagem concreta usa-se o grupo `8003` e substitui-se `00` pela posição com dois algarismos. Assim, a tabela de horários mais a data dão o mapa integral, com 12 viagens distintas mesmo quando D0 e D1 partilham a variante. Novas revisões operacionais recebem UUIDs próprios.

Por exemplo, `u1-DU-0-854` em D0 corresponde a `01900000-0000-7000-8001-202607100100`, referencia a versão de horário com sufixo `501` e passa em Coimbra B às `2026-07-10T04:05:00Z`, em Casa do Sal às `2026-07-10T04:06:18Z` e em Portagem às `2026-07-10T04:11:04Z`. Em D1, o primeiro horário U1 P-S é `u1-Sab-0-512`, com viagem `01900000-0000-7000-8001-202607110700` e primeira passagem às `2026-07-11T05:05:00Z`.

Na primeira execução, as versões iniciais têm `version = 1` e `is_current = true`. O seed contém 3 linhas, 22 paragens, 74 entradas de percurso, 18 versões de horário, 222 passagens recorrentes, 12 viagens, 12 versões de viagem e 148 passagens concretas.

### Transação e idempotência

1. A primeira execução insere o conjunto completo numa transação. Uma falha reverte toda a escrita.
2. Numa repetição, o seed verifica pelos IDs fixos as identidades e os vínculos estáveis das linhas, paragens, horários e viagens, bem como as versões iniciais imutáveis dos horários e das viagens, incluindo as respetivas passagens. A comparação exclui os metadados mutáveis de publicação e atualização. Os nomes de linhas e paragens e a composição e ordem de `line_stops` podem ter mudado legitimamente e ficam fora da comparação com os valores iniciais.
3. Uma repetição compatível termina sem escritas. Preserva as revisões vigentes e todas as alterações posteriores, incluindo renomeações e entradas de `line_stops` acrescentadas, removidas ou reordenadas. Se a data-base for diferente da inicial ou se uma identidade estável ou versão inicial esperada estiver ausente ou for incompatível, a execução falha sem alterar o estado. As datas das viagens iniciais permitem reconhecer a janela instalada mesmo com UUIDs dependentes da data. Para preparar viagens para uma data-base diferente, usa-se uma nova base isolada de demonstração ou testes.
4. Se duas inicializações concorrerem sobre uma base vazia, as chaves únicas impedem duplicação. A tentativa em conflito reverte e pode repetir a verificação do conjunto já confirmado.

## Índices previstos

| Tabela e chave | Predicado | Fundamentação |
|---|---|---|
| `schedule_versions (schedule_id)`, único | `is_current` | Impõe uma revisão vigente por horário lógico. |
| `trip_versions (trip_id)`, único | `is_current` | Impõe uma revisão vigente por viagem. |
| `trip_versions (line_id, service_date)` | `is_current` | Pesquisa do plano publicado por linha e data de serviço. |
| `trip_versions (service_date)` | `is_current` | Filtra viagens publicadas quando a pesquisa por paragem usa a data de serviço. |
| `trip_stop_times (stop_id, trip_version_id)` | — | Liga a paragem às versões selecionadas por data de serviço. |
| `trip_stop_times (stop_id, planned_at)`, condicional | — | Se a pesquisa usar o dia civil local da passagem, permite filtrar a paragem por intervalo UTC, mantendo a seleção das versões publicadas. |

Os índices de unicidade por versão e posição já suportam a leitura das passagens ordenadas. A data civil local, caso seja escolhida, converte-se em intervalo entre limites locais de dias consecutivos. A escolha dos índices da pesquisa por paragem depende dessa semântica. A verificação de desempenho usa dados representativos quando a semântica estiver fechada.

## Representações JSON para consumidores

Os nomes abaixo são a proposta para as interfaces do Core. Os endpoints e schemas OpenAPI serão definidos na respetiva spec. O próprio recurso usa `id`; as referências usam `lineId`, `stopId` e `tripId`. `trip.id` é o mesmo UUID que o validador envia em `tripId`.

| Recurso | Campos públicos |
|---|---|
| Linha | `id`, `code`, `name`, `lineType` (`urban` ou `suburban`). No detalhe, `patterns` contém `direction`, `patternNo` e `stopIds` por ordem. |
| Paragem | `id`, `code`, `name`. |
| Horário recorrente | `id` lógico, `lineId`, `dayType`, `direction`, `finalDestination` e `stopTimes` ordenadas. |
| Passagem recorrente | `position`, `stopId`, `localTime` (`HH:MM:SS` em Lisboa), `dayOffset` (dias após a data local de referência). |
| Viagem concreta | `id` lógico, `lineId`, `serviceDate` (`YYYY-MM-DD`), `direction`, `departureAt` (instante da primeira passagem prevista), `finalDestination` e `stopTimes` ordenadas. |
| Passagem concreta | `position`, `stopId`, `plannedAt` (instante UTC ISO 8601 com `Z`, tal como `departureAt`). |

O Core conserva internamente o `scheduleVersionId`, o ID da revisão da viagem e os IDs das linhas de passagem para integridade e histórico. Estes identificadores de revisão ficam fora das representações públicas acima. Um consumidor que precise da revisão exata para auditoria deve acordar essa referência no seu próprio contrato.

Exemplo composto com U3 P-S, Loja de Cidadão, as oito passagens do horário de origem `u3-DU-0-856` e a viagem materializada para D0 (`2026-07-10`). São apresentados os resumos de linha e paragem e as representações completas do horário e da viagem.

```json
{
  "line": {
    "id": "01900000-0000-7000-8000-000000000103",
    "code": "U3",
    "name": "U3",
    "lineType": "urban"
  },
  "stop": {
    "id": "01900000-0000-7000-8000-000000000432",
    "code": "cbr_mm032",
    "name": "Loja de Cidadão"
  },
  "schedule": {
    "id": "01900000-0000-7000-8000-000000000405",
    "lineId": "01900000-0000-7000-8000-000000000103",
    "dayType": "weekday",
    "direction": "P-S",
    "finalDestination": "República (asc)",
    "stopTimes": [
      {"position": 1, "stopId": "01900000-0000-7000-8000-000000000473", "localTime": "05:25:00", "dayOffset": 0},
      {"position": 2, "stopId": "01900000-0000-7000-8000-000000000472", "localTime": "05:26:18", "dayOffset": 0},
      {"position": 3, "stopId": "01900000-0000-7000-8000-000000000471", "localTime": "05:27:25", "dayOffset": 0},
      {"position": 4, "stopId": "01900000-0000-7000-8000-000000000470", "localTime": "05:28:38", "dayOffset": 0},
      {"position": 5, "stopId": "01900000-0000-7000-8000-000000000432", "localTime": "05:30:10", "dayOffset": 0},
      {"position": 6, "stopId": "01900000-0000-7000-8000-000000000474", "localTime": "05:31:08", "dayOffset": 0},
      {"position": 7, "stopId": "01900000-0000-7000-8000-000000000475", "localTime": "05:32:31", "dayOffset": 0},
      {"position": 8, "stopId": "01900000-0000-7000-8000-000000000476", "localTime": "05:33:35", "dayOffset": 0}
    ]
  },
  "trip": {
    "id": "01900000-0000-7000-8001-202607100500",
    "lineId": "01900000-0000-7000-8000-000000000103",
    "serviceDate": "2026-07-10",
    "direction": "P-S",
    "departureAt": "2026-07-10T04:25:00Z",
    "finalDestination": "República (asc)",
    "stopTimes": [
      {"position": 1, "stopId": "01900000-0000-7000-8000-000000000473", "plannedAt": "2026-07-10T04:25:00Z"},
      {"position": 2, "stopId": "01900000-0000-7000-8000-000000000472", "plannedAt": "2026-07-10T04:26:18Z"},
      {"position": 3, "stopId": "01900000-0000-7000-8000-000000000471", "plannedAt": "2026-07-10T04:27:25Z"},
      {"position": 4, "stopId": "01900000-0000-7000-8000-000000000470", "plannedAt": "2026-07-10T04:28:38Z"},
      {"position": 5, "stopId": "01900000-0000-7000-8000-000000000432", "plannedAt": "2026-07-10T04:30:10Z"},
      {"position": 6, "stopId": "01900000-0000-7000-8000-000000000474", "plannedAt": "2026-07-10T04:31:08Z"},
      {"position": 7, "stopId": "01900000-0000-7000-8000-000000000475", "plannedAt": "2026-07-10T04:32:31Z"},
      {"position": 8, "stopId": "01900000-0000-7000-8000-000000000476", "plannedAt": "2026-07-10T04:33:35Z"}
    ]
  }
}
```

Para o [PR #18](https://github.com/BrunoX1201/MetroIsJustABus/pull/18), a proposta é manter as etiquetas de linha `{id, code}` e de paragem `{id, name}` e usar `{id, lineId, serviceDate, departureAt, finalDestination}` como etiqueta de viagem concreta, em vez de `dayType` e `departureTime`. Miguel coordena a alteração nos schemas, nos exemplos e no guia dos eventos antes da aceitação da v1. Se a v1 já tiver sido aceite, uma alteração incompatível exige nova versão. O serviço de notificações continua a receber a etiqueta sem consultar o Core.

## Garantias para os consumidores

| Consumidor | Garantia do modelo | Articulação pendente |
|---|---|---|
| `ticket-validation` | `tripId` estável no Core, versões recuperáveis e paragens/instantes do plano. A API do Core resolve a referência. DV-01 e DV-02 regem a validação. | Acordar com `occupancy-usage` onde fica a capacidade fixa no modelo (viagem lógica, revisão do plano ou estado operacional próprio). Acordar se o registo da decisão deve guardar a versão consultada. |
| `disruptions` | IDs de linha, paragem e viagem, sequências e instantes para identificar alvos, preservando o plano original. DV-03 estabelece cancelamento integral > desvio/encerramento > atraso, o maior atraso sobreposto, a lista de paragens não servidas e a validade dos bilhetes já validados. | Acordar o alcance de uma perturbação quando a viagem é revista. A vista efetiva pertence a `disruptions`. |
| `occupancy-usage` | Identidade estável para associar validações aceites. DV-04 estabelece capacidade fixa e divulgação por nível ao passageiro e por números ao pessoal. | Acordar com `ticket-validation` a origem e a localização da capacidade fixa no modelo, e como se consulta a atividade perante uma revisão. |
| `staff-management` | Plano anterior recuperável, com retenção durante o projeto (DV-12). A autoria e auditoria das operações seguem DV-10. | Acordar a publicação por data e a eventual reconstrução histórica da topologia como entidade autónoma. |

## Decisões pendentes

- **OQ-3 (NET).** A que data de serviço pertence uma viagem que atravessa a meia-noite ou cuja partida de origem é igual ou superior a 24:00? Se uma passagem ocorrer no dia civil seguinte, em que data deve aparecer na consulta por paragem?
- **OQ-5 (NET).** Como se seleciona a versão aplicável a uma data de serviço e se tratam publicações futuras, retroativas ou concorrentes para a mesma data? Quando se revê uma viagem já materializada? A regra de início de vigência mais recente é uma proposta do ADR-0006. A topologia histórica exige articulação com `staff-management`.
- **Validação e perturbações.** Acordar a atribuição do contexto do validador com João e a expansão de perturbações sem fim e o alcance das subscrições por viagem com Miguel.
- **Revisão do contrato.** Validar com os consumidores o esquema, o seed de 22 paragens e os UUIDs propostos. Designação do revisor PL6 pendente.
- DV-13 torna o teste de carga com k6 opcional e dispensa metas numéricas adicionais. NFR-6 e NFR-8 continuam a aplicar-se transversalmente com `observability`.

## Verificações previstas para o contrato

- Conferir o mapa de UUIDs e as contagens. Comparar todas as sequências e horas com os 18 horários originais, incluindo os dois sentidos e as paragens partilhadas.
- Numa base de teste isolada, usar as viagens reais `s1-DU-1-636` (Corvo → Coimbra B, 25 paragens) e `s1-DU-1-851` (Serpins → Coimbra B, 32 paragens), ambas S1, S-P, `weekday`, com partida às `07:30:00` locais de paragens distintas. Verificar que os dois horários se materializam na mesma data com `tripId` distintos e o mesmo instante de partida. Confirmar que cada viagem conserva todas as paragens e horas da sua sequência de origem, e que o catálogo permite duas sequências com o mesmo número de posição na mesma linha e sentido. Estes dados ficam fora do seed principal.
- Materializar D0/D1 e verificar as 12 viagens e 148 passagens, incluindo as horas UTC de exemplo. Preparar domingo numa base isolada e verificar os horários `sunday`. Verificar os casos de mudança de hora da spec NET.
- Verificar a normalização de `24:00:20` e a conservação do ID/variante de origem sem fixar a semântica de consulta pendente.
- Rejeitar por FK composta uma versão de viagem associada a um horário de outra linha, a outro horário lógico da mesma linha ou a outra data da mesma viagem.
- Rejeitar uma segunda versão vigente do mesmo horário ou viagem pelo índice parcial. Publicar atomicamente uma nova revisão e verificar uma única versão vigente, o mesmo `tripId` e a preservação da referência e das passagens do plano anterior.
- Renomear uma paragem, alterar um percurso e publicar uma nova revisão. Repetir o seed da mesma data-base e verificar que termina sem escritas e preserva todas as alterações. Verificar reversão integral após falha, ausência de duplicados com inicializações concorrentes e rejeição de outra data-base na mesma base.

## Referências

- [Enunciado v1.1, pp. 7–8](../../Automated_Software_Development_Project_Complete.v1.1.pdf).
- [Requisitos do projeto, FR-1 a FR-3, D-05 e §§9.1–9.2](../../Documentation/Requirements.md).
- [Índice SDD](../../.ai/sdd/INDEX.md). [Spec NET na versão analisada, commit `ec9dd11`](https://github.com/BrunoX1201/MetroIsJustABus/blob/ec9dd11f3b002dafe9271bc19bb2609aeaed7f4a/.ai/sdd/specs/network-consultation/requirements.md).
- [Plano da equipa e contratos do Dia 0](../../Documentation/plans/2026-12-05-plano-equipa.md) e [decisões da equipa](https://github.com/BrunoX1201/MetroIsJustABus/blob/main/Documentation/plans/duvidas.md).
- [Convenções](../../.ai/steering/conventions.md) e [princípios](../../.ai/steering/principles.md).
