# Requisitos — Consulta da rede (`network-consultation`)

**Requisitos do projeto cobertos:** FR-1, FR-2, FR-3 · NFR-1, NFR-5, NFR-6 e NFR-8 transversais

**Fluxos da secção 9.1 cobertos:** Consulta da operação (plano original)

**Dono:** David (DV-06) · **Revisor:** por indicar · **Sigla dos IDs:** `NET`

**Estado:** rascunho para revisão (PL6) · 2026-12-09

**Fonte autoritativa:** enunciado v1.1 (`Automated_Software_Development_Project_Complete.v1.1.pdf`). Contexto de projeto em `Documentation/Requirements.md` (§§4, 5, 7, 8 e 9), `.ai/steering/`, `.ai/sdd/INDEX.md`, `Documentation/plans/2026-12-05-plano-equipa.md` e `Documentation/plans/duvidas.md`.

Classificação por requisito: **E** explícito no enunciado · **I** inferência · **A** pressuposto já registado · **D** decisão já registada no projeto · **FD** decisão desta funcionalidade. A secção 5.2 regista as decisões do PR #20 e os pontos de contrato público sujeitos à revisão PL6.

## 1. Descrição da funcionalidade

> Como **passageiro**, quero **consultar linhas, paragens, horários e viagens planeadas**, para **saber onde e quando apanhar o autocarro**.

### 1.1. Dentro do âmbito

- Consulta pública na web das linhas e das suas paragens por ordem.
- Consulta do horário aplicável por linha e data, das viagens planeadas com a hora prevista em cada paragem e das passagens previstas numa paragem por data.
- Preservação do plano original e das versões de horários e viagens. A fundação do Core e o modelo de rede com dados iniciais permitem a consulta e a reutilização pelas funcionalidades dependentes.

### 1.2. Fora do âmbito

| Assunto | Onde fica | Porquê |
|---|---|---|
| Manutenção da rede e publicação de alterações ao plano | `staff-management` (FR-5, FR-22/23) | São operações de escrita e auditoria do pessoal. |
| Registo de perturbações e aplicação dos seus efeitos à consulta | `disruptions` (FR-4, FR-6 a FR-8) | A situação vigente é calculada a partir do plano original e das perturbações aplicáveis. |
| Subscrições, preferências e entrega de notificações | `notifications` (FR-19 a FR-21) | Têm fluxos próprios, independentes das consultas. |
| Contas, bilhética, validação e ocupação | `accounts-access`, `ticket-purchase`, `ticket-validation`, `occupancy-usage` | São fluxos próprios com regras de acesso, utilização ou capacidade. |
| Localização GPS e planeamento multimodal | Fora do âmbito do produto (`product.md`) | A consulta apresenta passagens planeadas. |

## 2. Passagens do enunciado que suportam a funcionalidade

| Ref. | Passagem (enunciado v1.1, página) | Uso |
|---|---|---|
| S-1 | p. 7, “an ordered sequence of stops” | Sequência das paragens de uma linha. |
| S-2 | p. 7, “the expected times at which those trips serve each stop” | Viagens planeadas e horas previstas por paragem. |
| S-3 | p. 7, “the day of the week or other operational conditions” | Variação dos horários. |

A p. 7 também exige a consulta pelo passageiro e a apresentação de alterações conhecidas à operação. A p. 8 indica que uma falha das notificações deve preservar a consulta e que o histórico pode ajudar a compreender a operação anterior.

## 3. Atores, entradas, saídas e dependências

| Elemento | Descrição |
|---|---|
| Atores | Passageiro, incluindo visitante sem conta. O pessoal é responsável pela manutenção futura em `staff-management`. |
| Entradas | Identificador da linha, paragem ou viagem conforme a consulta. Data de serviço para linha e detalhe por horário, data civil em Lisboa para passagens de uma paragem. |
| Saídas | Linhas, detalhes de paragens, sequências de paragens por percurso e sentido, viagens aplicáveis e passagens previstas com a respetiva paragem e instante. Respostas de erro em Problem Details. |
| Componentes | A aplicação web consulta o `core-api`, que tem autoridade sobre a rede, os horários e as viagens (§8.1). |
| Dependências | O índice atribui zero dependências de outras funcionalidades a NET. A plataforma do Core, o modelo de rede e o *seed* são fundações de NET, reutilizadas por `disruptions`, `ticket-validation` e `staff-management`. Os contratos HTTP serão definidos antes da implementação, conforme §9.1 e as convenções do projeto. |

## 4. Ambiguidades e lacunas

| ID | Lacuna/ambiguidade | Tratamento |
|---|---|---|
| AMB-1 | O enunciado indica variação semanal. DV-11 fixa três variantes e o tratamento dos feriados. | FD-01, AC-02 e AC-03. |
| AMB-2 | Uma hora recorrente local e um instante de passagem têm semânticas distintas. Uma transição de hora pode tornar a hora local ambígua ou inexistente. DV-11 resolve as transições de hora. O contrato do modelo de rede distingue a data de serviço da data civil de passagem. | FD-02, AC-11, AC-12 e AC-18. |
| AMB-3 | FR-2 admite condições operacionais e o cenário §9.1 inclui perturbações. O índice atribui a NET a parte do plano e a `disruptions` a vista afetada. | FD-04, AC-10 e DV-03 (Q-05). |
| AMB-4 | A secção 9.1 inclui paragem e data. O plano da equipa prevê o detalhe da paragem e explicita a pesquisa por data na linha. | FD-03 explicita o caso por paragem e data. |
| AMB-5 | D-05 e §9.2 ligam uma viagem a uma versão de horário. O PR #20 fixa vigência, conflitos e revisão de ocorrências futuras. A operação de publicação cabe a `staff-management`. DV-12 fixa a retenção durante o projeto. | REQ-NET-07 e AC-20. |
| AMB-6 | A secção 9.1 remete os códigos HTTP e formatos para os contratos. | FD-05 fixa as respostas para datas inválidas, identificadores inexistentes e consultas sem viagens. |

## 5. Pressupostos e decisões

### 5.1. Herdados do projeto (não são requisitos do enunciado)

- **A-01:** consulta pública sem conta, conforme a clarificação para esta spec.
- **A-08/DV-11:** interface em português europeu. DV-11 estabelece horários reais do Metrobus para o seed.
- **A-09/A-10 e DV-11:** horários recorrentes em hora local, instantes concretos em UTC e variação semanal.
- **D-02/D-07:** consulta via HTTP ao Core, com notificações fora do caminho crítico.
- **D-05 e §9.2:** preservar o plano original, versionar horários e manter a referência da viagem à versão de horário e às passagens previstas.
- **Convenções HTTP e princípio 13:** respostas de erro em Problem Details e instantes em UTC com sufixo `Z`.

### 5.2. Decisões e propostas desta funcionalidade

As decisões oficiais constam de [`duvidas.md` em main](https://github.com/BrunoX1201/MetroIsJustABus/blob/main/Documentation/plans/duvidas.md). O PR #20, integrado em `2a1a82d`, aprovou o [contrato do modelo de rede](../../../../backend/contracts/network-model.md).

- **DV-03:** cancelamento integral > desvio/encerramento > atraso. Entre atrasos sobrepostos aplica-se o maior. O desvio identifica as paragens não servidas. Os bilhetes previamente validados continuam válidos. A aplicação destas regras cabe a `disruptions`.
- **DV-06:** David é responsável por `network-consultation` e `staff-management`. Cada dono assegura a especificação, o backend, o frontend, os testes e a sua secção do relatório.
- **DV-12:** preservar os dados históricos durante o projeto, incluindo versões e passagens do plano publicado.

| ID | Decisão | Justificação |
|---|---|---|
| FD-01 | **DV-11:** usar `weekday` de segunda a sexta-feira, `saturday` ao sábado e `sunday` ao domingo. Um feriado segue a variante do dia da semana. | Concretiza FR-2. |
| FD-02 | **DV-11:** guardar os horários recorrentes em hora local de Lisboa. Calcular as passagens concretas com `Europe/Lisbon` e guardar os instantes em UTC. Em março uma hora inexistente avança uma hora. Em outubro uma hora repetida usa a primeira ocorrência. | Distingue a recorrência do instante e aplica as regras locais de conversão. |
| FD-03 | Incluir a consulta de passagens previstas por paragem e data, com a viagem, a linha e o instante previsto de cada passagem. | Concretiza a consulta por paragem e data da §9.1. |
| FD-04 | A NET fornece o plano original e preserva as suas versões (D-05, DV-12). A vista efetiva usa esse plano e aplica DV-03 em `disruptions`. | Permite verificar as duas partes do fluxo §9.1 e preservar o histórico. |
| FD-05 | Usar HTTP `400` para entrada inválida, `404` para recurso inexistente, `500` para falha interna inesperada e `503` com cabeçalho `Retry-After` para indisponibilidade temporária de uma dependência. Preservar os códigos de domínio existentes. Usar Problem Details nos erros e devolver HTTP `200` com lista vazia quando o recurso existe e a data válida não tem viagens ou passagens aplicáveis. | Aplica as convenções HTTP e distingue uma pesquisa vazia de um recurso inexistente. |
| FD-06 | Resolver primeiro a ocorrência persistida. Criar ocorrências em falta apenas na janela de serviço inclusiva `[hoje − 1 dia, hoje + 30 dias]`, com hoje em Lisboa. Fora dela, devolver previsões completas sem escrita. | PR #20, contrato de rede; FR-2/FR-3. |
| FD-07 | Preservar publicação, revisões e âncora do alvo recorrente. A vista efetiva usa horário lógico e partida e associa efeitos por `scheduleId\|serviceDate`. | D-05, DV-03, DV-12 e confirmação do Miguel no PR #20. |

## 6. Requisitos da funcionalidade

| ID | Requisito | Classe e origem | Prioridade |
|---|---|---|---|
| REQ-NET-01 | O sistema deve disponibilizar na web as listas de linhas e paragens e os respetivos detalhes. O detalhe da linha deve devolver as sequências ordenadas de paragens por percurso e sentido, com as paragens intermédias de cada percurso. | E — S-1, p. 7, FR-1 | Must |
| REQ-NET-02 | A consulta do plano original deve estar disponível sem autenticação. | A — A-01 | Must |
| REQ-NET-03 | A consulta por linha e data deve devolver as viagens do plano original aplicável à data. A escolha da variante semanal segue DV-11 (FD-01). | E — S-2/S-3, FR-2; FD — FD-01 | Must |
| REQ-NET-04 | O detalhe da viagem planeada deve apresentar as horas previstas para as suas paragens pela ordem de passagem. Os horários recorrentes usam hora local e as passagens concretas são devolvidas como instantes UTC, conforme FD-02. | E — S-1/S-2, FR-3; FD — FD-02 | Must |
| REQ-NET-05 | A consulta por paragem e data deve devolver as passagens previstas para essa paragem na data civil pedida em Lisboa, com a linha, o plano datado e o instante da passagem. | FD — FD-03; FR-2/FR-3, §9.1 | Must |
| REQ-NET-06 | As consultas por data devem rejeitar uma data de calendário inválida com HTTP `400` e um corpo Problem Details. A FD-05 estabelece HTTP `404` com Problem Details para identificadores válidos inexistentes e HTTP `200` com lista vazia para um recurso existente e uma data válida sem resultados. Também se aplicam a classificação de falhas de FD-05 e os códigos de domínio do OpenAPI. | FD — FD-05; convenções HTTP | Must |
| REQ-NET-07 | O sistema deve preservar durante o projeto (DV-12) as versões dos horários e das viagens, incluindo as suas passagens previstas. Cada viagem deve continuar ligada à versão de horário aplicável ao seu próprio plano, preservando as passagens e horas da versão anterior quando existir uma versão posterior. | D — D-05, §9.2; FD — FD-04; FR-2/FR-3, articulação com FR-23 | Must |
| REQ-NET-08 | O Core deve resolver planos por horário/data, criar os elegíveis em falta de forma transacional e idempotente sob concorrência e devolver previsões sem escrita fora da janela. A ocorrência existente mantém o seu UUID mesmo fora da janela. Na resposta concreta, materialized é true e id e tripId são iguais a trips.id. Nas previsões ambos são nulos e materialized é false. | D — FD-06, FR-2/FR-3; contexto VAL: ADR-0001/0004 | Must |
| REQ-NET-09 | O seed operacional deve importar as quatro fontes completas com referências estáveis, preservando percursos e segundos. Repetir a instalação preserva a publicação inicial e alterações posteriores. | D — DV-11, PR #20, FR-1/2/3 | Must |
| REQ-NET-10 | A consulta deve continuar disponível com notificações paradas e emitir logs JSON correlacionáveis com Problem Details e métricas segundo as convenções do Core. | D — D-07; NFR-1/5/6/8 transversais | Must |
| REQ-NET-11 | A consulta integrada do detalhe deve preservar e apresentar o plano original e os efeitos aplicáveis a ocorrências concretas e previsões. A partida prevista e o horário recorrente determinam o alcance, segundo DV-03 e o design DIS integrado no PR #38. A expansão é só de leitura. R-05, confirmado por David, limita o desvio a viagens que sirvam pelo menos uma paragem não servida. REQ-DIS-16 continua em revisão. | D — FD-04/07, D-05, §9.1; integração FR-4/6/7/8 | Must no detalhe |

## 7. Cenários de aceitação

O seed operacional importa U1, U2, U3, S1 e S2, 39 paragens, 18 percursos, 412 entradas no catálogo, 1 025 horários recorrentes e 16 162 passagens recorrentes. AC-01 a AC-05 usam o conjunto reduzido isolado de U1, U2 e U3 do contrato. CI usa 10 e 11 de julho de 2026. Para outros dias, o teste materializa a mesma seleção em bases isoladas com a data-base indicada. Os casos AC-11 e AC-12 usam horários de teste isolados para exercer diretamente a conversão, sem depender da associação das passagens noturnas reais à data de serviço.

| ID | Requisito | Dado / Quando / Então |
|---|---|---|
| AC-01 | REQ-NET-01, 02 | **Dada** a fixture reduzida, **quando** um visitante sem autenticação consulta as listas de linhas e paragens e os detalhes de U2 e Loja de Cidadão (ID original `232`, código `cbr_mm032`), **então** as quatro respostas são `200`. A lista contém U1, U2 e U3. A listagem de paragens inclui Loja de Cidadão com os mesmos dados do detalhe. O detalhe de U2 apresenta as duas sequências completas na ordem do contrato, com República (desc) no início de P-S e República (asc) no final de S-P. A paragem tem o UUID e nome do mapa. |
| AC-02 | REQ-NET-02, 03 | **Dados** 10, 11 e 12 de julho de 2026, **quando** um cliente sem autenticação consulta U1 nessas datas, com a fixture materializada separadamente para cada dia, **então** cada resposta é `200` e contém exatamente duas viagens. Os horários de origem são, respetivamente, `u1-DU-0-854` e `u1-DU-1-773`, `u1-Sab-0-512` e `u1-Sab-1-372`, `u1-Dom-0-124` e `u1-Dom-1-263`. |
| AC-03 | REQ-NET-03 | **Dada** a fixture de 8 de dezembro de 2026 (feriado à terça-feira), **quando** o cliente consulta U1 para essa data, **então** recebe `200` com as duas viagens `weekday` e os instantes desse dia. A primeira passagem de `u1-DU-0-854` é `2026-12-08T05:05:00Z`. |
| AC-04 | REQ-NET-02, 04 | **Dada** a viagem de `u1-DU-0-854` a 10 de julho de 2026, **quando** o cliente consulta a viagem sem autenticação, **então** recebe `200` com as 15 paragens e passagens na ordem do contrato. As primeiras são Coimbra B às `2026-07-10T04:05:00Z` e Casa do Sal às `2026-07-10T04:06:18Z`. |
| AC-05 | REQ-NET-02, 05 | **Dada** a fixture de CI, **quando** o cliente consulta Portagem (ID original `233`) em 10 de julho sem autenticação, **então** recebe `200` com exatamente as quatro passagens dos dois sentidos de U1 e U2, identificadas por linha e viagem, às `03:55:18Z`, `04:11:04Z`, `04:59:18Z` e `05:40:35Z` dessa data. |
| AC-06 | REQ-NET-06 | **Dados** identificadores válidos de linha, paragem e horário, **quando** o cliente envia `2026-02-30` ou `abc` como data em qualquer consulta por data, incluindo detalhe por horário/data, **então** recebe `400` com `Content-Type: application/problem+json`, `status: 400` e `type` terminado em `invalid-date` e `traceId`. Data obrigatória ausente na query devolve `400 invalid-date` e UUID de caminho inválido devolve `400 invalid-id`. Falha inesperada devolve `500 internal-error`. Dependência temporariamente indisponível devolve `503 service-unavailable` com `Retry-After`. Em ambos os casos de falha, Problem Details inclui `traceId` e omite detalhes internos. |
| AC-07 | REQ-NET-07 | **Dados** um horário e uma viagem de teste com uma versão inicial e uma sequência de passagens conhecida, **quando** o teste prepara uma versão posterior com horas diferentes, **então** a leitura do estado persistido encontra ambas as versões, com as passagens originais da versão anterior intactas e cada versão da viagem associada à respetiva versão de horário. O teste prepara os dados sem uma operação de pessoal. |
| AC-08 | REQ-NET-01 a REQ-NET-05 | **Dada** a aplicação web ligada ao Core com os dados de teste, **quando** um visitante usa os percursos de consulta de linha, paragem, data e viagem, **então** os pedidos da web obtêm `200` e a página mostra os nomes, a sequência e as horas correspondentes às respostas. |
| AC-09 | REQ-NET-01 a REQ-NET-05, REQ-NET-10; NFR-1 (transversal) | **Dado** um conjunto de respostas de referência para linhas, paragens, horários e viagens, **quando** o `notification-service` está parado e as mesmas consultas são repetidas, **então** cada resposta devolve `200` com os mesmos dados do plano. |
| AC-10 | REQ-NET-03, 04, 07, 11; FR-4/6/7/8 e D-05 (integração §9.1) | **Dada** uma viagem planeada com horas conhecidas, **quando** se publica um atraso aplicável e se consulta a viagem, **então** a resposta é `200` e o corpo indica as horas originais e as ajustadas pelo atraso. **Quando** se termina o atraso entre duas partidas, **então** a partida anterior conserva o efeito histórico e a posterior é apresentada segundo o plano original, conforme DIS AC-19. O estado persistido conserva a versão original do plano e o registo da perturbação encerrada. |
| AC-11 | REQ-NET-04 (DV-11) | **Dada** uma passagem recorrente de teste às `01:20:15`, com data de referência `2026-03-29` e `day_offset = 0`, **quando** o Core calcula a passagem em `Europe/Lisbon`, **então** usa `02:20:15` locais e devolve `2026-03-29T01:20:15Z` na viagem concreta. |
| AC-12 | REQ-NET-04 (DV-11) | **Dada** uma passagem recorrente de teste às `01:20:15`, com data de referência `2026-10-25` e `day_offset = 0`, **quando** o Core calcula a passagem em `Europe/Lisbon`, **então** usa a primeira ocorrência local e devolve `2026-10-25T00:20:15Z`. |
| AC-13 | REQ-NET-06 (FD-05) | **Dados** UUIDs válidos inexistentes para linha, paragem e viagem, **quando** se consultam os detalhes ou as listas por data aplicáveis, **então** as respostas são `404` com `Content-Type: application/problem+json`, `status: 404` e `traceId`. O detalhe por UUID concreto devolve `trip-not-found`. Um horário desconhecido ou sem plano aplicável devolve `schedule-occurrence-not-found`. |
| AC-14 | REQ-NET-03, 05, 06 (FD-05) | **Dados** uma linha e uma paragem que existem e uma data válida para a qual o cenário de teste não tem plano aplicável, **quando** se consultam as viagens e as passagens dessa data, **então** ambas as respostas são `200` com a respetiva lista vazia. |
| AC-15 | REQ-NET-09 | **Dados** os quatro JSON originais, **quando** o seed é instalado e repetido com relógio avançado, **então** as contagens operacionais correspondem às fontes numa base inicial e a repetição conserva UUIDs, vigência inicial e dados modificados legitimamente. Duas instalações concorrentes numa base inicial deixam um único conjunto íntegro de catálogo, horários e passagens. Uma repetição compatível termina sem escritas e mantém a vigência original e alterações legítimas; uma instalação incompatível falha integralmente, sem escritas parciais. No ambiente de entrega, `GET /api/v1/lines` apresenta as cinco linhas do catálogo operacional após o carregamento. Em fixture isolada D0/D1 são 12 viagens e 148 passagens concretas. As duas partidas S1 S-P de dia útil às 07:30:00 mantêm IDs distintos e 25 e 32 passagens. |
| AC-16 | REQ-NET-03, 04, 08 | **Dado** hoje em Lisboa a 9/12/2026 e plano aplicável ainda sem ocorrência, **quando** se consulta um domingo fora de D0/D1 ou os limites 8/12/2026 e 8/1/2027, **então** materializa apenas uma ocorrência por horário/data, com `materialized: true`, `id = tripId = trips.id`, revisão exata e passagens completas. Repetições e duas sessões concorrentes devolvem o mesmo UUID. Falha injetada a meio reverte identidade, revisão e passagens. |
| AC-17 | REQ-NET-04, 06, 08 | **Dado** plano aplicável e uma ocorrência em falta fora de cada limite, **quando** se consulta a coleção e o detalhe por horário/data, **então** recebe-se `200` com previsão completa, `id: null`, `tripId: null`, `materialized: false`, horário/data, partida e passagens ordenadas, com zero escritas nas três tabelas concretas. Um plano persistido continua disponível pelas duas chaves e prevalece. Verificar no contrato HTTP que os detalhes, planos por linha e passagens de paragem concretos expõem id e tripId iguais ao mesmo trips.id e que os itens previstos expõem ambos nulos. Uma operação que exige criar a ocorrência devolve `400 materialization-window-exceeded`. |
| AC-18 | REQ-NET-03, 05, 08 | **Dada** a passagem `24:00:20` de `s1-DU-0-567` em Lobazes, com serviço em 10/7/2026, **quando** consultada por linha e por paragem, **então** pertence ao serviço de sexta, aparece na paragem a 11/7 e tem `plannedAt = 2026-07-10T23:00:20Z`. A partida `24:25:00` de `s1-DU-0-595` conserva a variante de sexta. Um cenário misto por paragem compara os pares persistidos e projetados, sem duplicação, aplicando a janela a cada data de serviço. |
| AC-19 | REQ-NET-06, 10 | **Dado** um pedido bem-sucedido e um que devolve erro, **quando** se inspecionam logs e Problem Details, **então** os logs JSON contêm os campos convencionados, o erro correlaciona pelo mesmo `traceId` e nenhuma resposta ou log expõe segredos ou dados pessoais desnecessários. Com `observability` integrada, ambos os pedidos aparecem nas métricas do Core. |
| AC-20 | REQ-NET-07 | **Dada** a publicação de uma versão com vigência válida, **quando** há partidas elegíveis materializadas, **então** a revisão é atómica e mantém UUID, plano anterior e FK exata. Partidas vigentes já ocorridas ou cuja nova partida seria no instante da publicação ou anterior mantêm o plano vigente. Publicação retroativa ou em conflito de vigência é rejeitada. Uma revisão 1 publicada não volta a rascunho e as referências retidas impedem eliminação em cascata. Nos dois ordenamentos da corrida publicação/materialização, o plano elegível fica atualizado. Alterações à linha, variante ou identificador de origem de um horário importado são rejeitadas. Duas escritas concorrentes que tentem associar o mesmo identificador original a horários lógicos distintos não deixam duas associações nem escritas parciais. |
| AC-21 | REQ-NET-11 | **Dados** o mesmo plano como previsão e como ocorrência em cenários independentes, **quando** se avalia uma perturbação de horário aplicável pela partida prevista, **então** os efeitos são equivalentes e associados pela chave horário/data. Cobrir intervalo sem fim e cessação pelo limite efetivo. Confirmar que expansão e avaliação não escrevem ocorrências e aplicar a precedência DV-03. Reutilizar os casos DIS AC-13 a AC-19 para atraso máximo, cancelamento, desvio, encerramento, expiração e fim manual. Para R-05, verificar a vista efetiva dos dois percursos de DIS AC-34. O teste de interoperabilidade distingue o `scheduleId` aceite como alvo recorrente do `tripId` concreto, com ambos presentes e distintos na fixture. A prova de rejeição do UUID concreto enquanto alvo pertence ao registo DIS. A asserção de `affected.tripIds` depende da atualização do contrato de eventos por Miguel. |
| AC-22 | REQ-NET-02, 08 | **Dado** um contexto elegível ainda em falta, **quando** o Core o resolve a partir de horário/data para o validador sem consulta pública anterior, **então** devolve o UUID concreto confirmado. A validação usa exclusivamente `trips.id` e a página só permite selecionar itens concretos. Conforme ADR-0001, a integração VAL verifica indisponibilidade, `503` com `Retry-After` e repetição pelo cliente com a mesma chave. Conforme ADR-0004, a validação autoritativa, o consumo, o registo e a ocupação mantêm-se numa transação no Core, com bases privadas por serviço. NET fornece o contexto de viagem. |

AC-01 a AC-08, AC-11 a AC-18 e a parte local de AC-19 usam calendário, fixtures, seed operacional, API ou web NET. AC-09 usa a stack de sistema com notificações paradas. AC-10 e AC-21 requerem `disruptions`. As métricas de AC-19 requerem `observability`. AC-20 verifica isoladamente invariantes do repositório, e a publicação e auditoria ponta a ponta requerem `staff-management`. AC-22 verifica a resolução no Core isoladamente e a seleção/validação integradas com `ticket-validation`. Cada parte integrada fica por executar até a implementação respetiva estar disponível.

## 8. Requisitos não funcionais aplicáveis

- **NFR-1, D-07 e princípio 9:** a indisponibilidade das notificações preserva as consultas do plano (AC-09). O índice atribui a demonstração principal de NFR-1 a `notifications`.
- **NFR-6 e NFR-8:** integrar a consulta com a observabilidade do Core. Usar logs JSON estruturados com `level`, `service`, `traceId` e `msg`, e correlacionar os erros Problem Details com os logs pelo mesmo `traceId`. Verificar com `observability` que pedidos e erros do Core surgem nas métricas operacionais e que uma falha de dependência pode ser diagnosticada. A rastreabilidade das alterações operacionais e eventos pertence aos respetivos fluxos.
- **NFR-5:** a autorização das escritas é responsabilidade do backend e os logs não incluem segredos, tokens ou dados pessoais desnecessários.
- **Convenções HTTP, princípio 13 e DV-11:** os instantes de passagem são UTC em ISO 8601 com `Z`. Os erros observáveis seguem Problem Details.
- **Q-08/Q-12 e DV-13:** ficam dispensadas metas numéricas obrigatórias adicionais. Um teste curto de consulta com k6 é opcional e sem limiar de aprovação. O prazo de NFR-2 aplica-se ao fluxo de validação.
- **NFR-7 e NFR-4 nas integrações:** manter o UUID concreto e a referência histórica do plano; a preservação de direitos e a atomicidade de consumo/validação são verificadas em `ticket-validation` e `ticket-purchase`.
- **Rastreabilidade:** manter a ligação FR/NFR → REQ/AC → contrato e evidência nos passos PL6 e PL7. Registar as verificações de observabilidade e isolamento quando executadas.

## 9. Questões em aberto

| ID | Questão | Bloqueia? |
|---|---|---|
| OQ-8 | Designar o revisor humano da PL6 e confirmar as FD/DD e o OpenAPI do plano base, conforme NET-01. | Sim, antes da implementação. |
| OQ-9 | Confirmar com Miguel a representação HTTP dos efeitos, a cobertura das listas (REQ-DIS-16) e as interfaces NET/DIS ainda propostas. Miguel consolida no contrato de eventos a regra R-05 já confirmada por David. Os PRs #35 e #38 estão integrados. | Condiciona as assinaturas consumidas por DIS, o enriquecimento do detalhe e o eventual alargamento às listas. |
| OQ-10 | Confirmar a proveniência temporal original do conjunto fornecido e o âmbito de eventual histórico próprio da topologia corrente em `staff-management`. A vigência de instalação segue o PR #20. | Não para o plano NET. |

OQ-3 (datas) e OQ-5 (publicação) foram resolvidas pelo PR #20. OQ-1/2, OQ-4, OQ-6 e OQ-7 foram resolvidas por DV-11, DV-03, DV-12 e DV-13. A responsabilidade NET está definida em DV-06.
