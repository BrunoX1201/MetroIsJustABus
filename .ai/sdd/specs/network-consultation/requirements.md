# Requisitos — Consulta da rede (`network-consultation`)

**Requisitos do projeto cobertos:** FR-1, FR-2, FR-3

**Fluxos da secção 9.1 cobertos:** Consulta da operação (plano original)

**Dono:** David (DV-06) · **Revisor:** por indicar · **Sigla dos IDs:** `NET`

**Estado:** rascunho para revisão (PL6) · 2026-12-07

**Fonte autoritativa:** enunciado v1.1 (`Automated_Software_Development_Project_Complete.v1.1.pdf`). Contexto de projeto em `Documentation/Requirements.md` (§§4, 5, 7, 8 e 9), `.ai/steering/`, `.ai/sdd/INDEX.md`, `Documentation/plans/2026-12-05-plano-equipa.md` e `Documentation/plans/duvidas.md`.

Classificação por requisito: **E** explícito no enunciado · **I** inferência · **A** pressuposto já registado · **D** decisão já registada no projeto · **FD** decisão desta funcionalidade. As FD da secção 5.2 são propostas para revisão da equipa.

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
| Entradas | Identificador da linha, paragem ou viagem conforme a consulta. Data do calendário de serviço nas consultas por linha e data ou por paragem e data. A listagem de linhas dispensa estes parâmetros. A semântica da data para passagens depois da meia-noite está em OQ-3. |
| Saídas | Linhas, detalhes de paragens, sequências de paragens por percurso e sentido, viagens aplicáveis e passagens previstas com a respetiva paragem e instante. Respostas de erro em Problem Details. |
| Componentes | A aplicação web consulta o `core-api`, que tem autoridade sobre a rede, os horários e as viagens (§8.1). |
| Dependências | O índice atribui zero dependências de outras funcionalidades a NET. A plataforma do Core, o modelo de rede e o *seed* são fundações de NET, reutilizadas por `disruptions`, `ticket-validation` e `staff-management`. Os contratos HTTP serão definidos antes da implementação, conforme §9.1 e as convenções do projeto. |

## 4. Ambiguidades e lacunas

| ID | Lacuna/ambiguidade | Tratamento |
|---|---|---|
| AMB-1 | O enunciado indica variação semanal. DV-11 fixa três variantes e o tratamento dos feriados. | FD-01, AC-02 e AC-03. |
| AMB-2 | Uma hora recorrente local e um instante de passagem têm semânticas distintas. Uma transição de hora pode tornar a hora local ambígua ou inexistente. DV-11 resolve as transições de hora. A associação às datas de serviço e de consulta após a meia-noite permanece por decidir. | FD-02, AC-11 e AC-12, OQ-3. |
| AMB-3 | FR-2 admite condições operacionais e o cenário §9.1 inclui perturbações. O índice atribui a NET a parte do plano e a `disruptions` a vista afetada. | FD-04, AC-10 e DV-03 (Q-05). |
| AMB-4 | A secção 9.1 inclui paragem e data. O plano da equipa prevê o detalhe da paragem e explicita a pesquisa por data na linha. | FD-03 explicita o caso por paragem e data. |
| AMB-5 | D-05 e §9.2 ligam uma viagem a uma versão de horário. O ciclo de publicação e a seleção da versão em caso de conflito exigem articulação com `staff-management`. DV-12 fixa a retenção durante o projeto. | REQ-NET-07 e OQ-5. |
| AMB-6 | A secção 9.1 remete os códigos HTTP e formatos para os contratos. | FD-05 propõe as respostas para datas inválidas, identificadores inexistentes e consultas sem viagens. |

## 5. Pressupostos e decisões

### 5.1. Herdados do projeto (não são requisitos do enunciado)

- **A-01:** consulta pública sem conta, conforme a clarificação para esta spec.
- **A-08/DV-11:** interface em português europeu. DV-11 estabelece horários reais do Metrobus para o seed.
- **A-09/A-10 e DV-11:** horários recorrentes em hora local, instantes concretos em UTC e variação semanal.
- **D-02/D-07:** consulta via HTTP ao Core, com notificações fora do caminho crítico.
- **D-05 e §9.2:** preservar o plano original, versionar horários e manter a referência da viagem à versão de horário e às passagens previstas.
- **Convenções HTTP e princípio 13:** respostas de erro em Problem Details e instantes em UTC com sufixo `Z`.

### 5.2. Decisões e propostas desta funcionalidade

As decisões oficiais constam de [`duvidas.md` em main](https://github.com/BrunoX1201/MetroIsJustABus/blob/main/Documentation/plans/duvidas.md). A seleção do seed e as propostas desta spec seguem para revisão com os consumidores do [contrato do modelo de rede](../../../../backend/contracts/network-model.md).

- **DV-03:** cancelamento integral > desvio/encerramento > atraso. Entre atrasos sobrepostos aplica-se o maior. O desvio identifica as paragens não servidas. Os bilhetes previamente validados continuam válidos. A aplicação destas regras cabe a `disruptions`.
- **DV-06:** David é responsável por `network-consultation` e `staff-management`. Cada dono assegura a especificação, o backend, o frontend, os testes e a sua secção do relatório.
- **DV-12:** preservar os dados históricos durante o projeto, incluindo versões e passagens do plano publicado.

| ID | Decisão | Justificação |
|---|---|---|
| FD-01 | **DV-11:** usar `weekday` de segunda a sexta-feira, `saturday` ao sábado e `sunday` ao domingo. Um feriado segue a variante do dia da semana. | Concretiza FR-2. |
| FD-02 | **DV-11:** guardar os horários recorrentes em hora local de Lisboa. Calcular as passagens concretas com `Europe/Lisbon` e guardar os instantes em UTC. Em março uma hora inexistente avança uma hora. Em outubro uma hora repetida usa a primeira ocorrência. | Distingue a recorrência do instante e aplica as regras locais de conversão. |
| FD-03 | **Proposta:** incluir a consulta de passagens previstas por paragem e data, com a viagem, a linha e o instante previsto de cada passagem. | Concretiza a consulta por paragem e data da §9.1. |
| FD-04 | A NET fornece o plano original e preserva as suas versões (D-05, DV-12). A vista efetiva usa esse plano e aplica DV-03 em `disruptions`. | Permite verificar as duas partes do fluxo §9.1 e preservar o histórico. |
| FD-05 | **Proposta:** devolver HTTP `400` com Problem Details para datas inválidas, HTTP `404` com Problem Details para identificadores válidos inexistentes e HTTP `200` com lista vazia quando o recurso existe e a data válida não tem viagens ou passagens aplicáveis. | Aplica as convenções HTTP e distingue uma pesquisa vazia de um recurso inexistente. |

## 6. Requisitos da funcionalidade

| ID | Requisito | Classe e origem | Prioridade |
|---|---|---|---|
| REQ-NET-01 | O sistema deve disponibilizar na web a lista de linhas e o detalhe de uma linha e de uma paragem. O detalhe da linha deve devolver as sequências ordenadas de paragens por percurso e sentido, com as paragens intermédias de cada percurso. | E — S-1, p. 7, FR-1 | Must |
| REQ-NET-02 | A consulta do plano original deve estar disponível sem autenticação. | A — A-01 | Must |
| REQ-NET-03 | A consulta por linha e data deve devolver as viagens do plano original aplicável à data. A escolha da variante semanal segue DV-11 (FD-01). | E — S-2/S-3, FR-2; FD — FD-01 | Must |
| REQ-NET-04 | O detalhe da viagem planeada deve apresentar as horas previstas para as suas paragens pela ordem de passagem. Os horários recorrentes usam hora local e as passagens concretas são devolvidas como instantes UTC, conforme FD-02. | E — S-1/S-2, FR-3; FD — FD-02 | Must |
| REQ-NET-05 | A consulta por paragem e data deve devolver as passagens previstas para essa paragem na data pedida, com a linha, a viagem e o instante da passagem. | FD — FD-03; FR-2/FR-3, §9.1 | Must |
| REQ-NET-06 | As consultas por data devem rejeitar uma data de calendário inválida com HTTP `400` e um corpo Problem Details. A proposta FD-05 acrescenta HTTP `404` com Problem Details para identificadores válidos inexistentes e HTTP `200` com lista vazia para um recurso existente e uma data válida sem resultados. | FD — FD-05; convenções HTTP | Must |
| REQ-NET-07 | O sistema deve preservar durante o projeto (DV-12) as versões dos horários e das viagens, incluindo as suas passagens previstas. Cada viagem deve continuar ligada à versão de horário aplicável ao seu próprio plano, preservando as passagens e horas da versão anterior quando existir uma versão posterior. | D — D-05, §9.2; FD — FD-04; FR-2/FR-3, articulação com FR-23 | Must |

## 7. Cenários de aceitação

Dados comuns: seed reduzido real de U1, U2 e U3, definido no contrato do modelo. CI usa 10 e 11 de julho de 2026. Para outros dias, o teste materializa a mesma seleção em bases isoladas com a data-base indicada. Os casos AC-11 e AC-12 usam horários de teste isolados para exercer diretamente a conversão, sem depender da associação das passagens noturnas reais à data de serviço.

| ID | Requisito | Dado / Quando / Então |
|---|---|---|
| AC-01 | REQ-NET-01, 02 | **Dado** o seed, **quando** um visitante sem autenticação consulta a lista, U2 e Loja de Cidadão (ID original `232`, código `cbr_mm032`), **então** as três respostas são `200`. A lista contém U1, U2 e U3. O detalhe de U2 apresenta as duas sequências completas na ordem do contrato, com República (desc) no início de P-S e República (asc) no final de S-P. A paragem tem o UUID e nome do mapa. |
| AC-02 | REQ-NET-02, 03 | **Dados** 10, 11 e 12 de julho de 2026, **quando** um cliente sem autenticação consulta U1 nessas datas materializadas, **então** cada resposta é `200` e contém exatamente duas viagens. Os horários de origem são, respetivamente, `u1-DU-0-854` e `u1-DU-1-773`, `u1-Sab-0-512` e `u1-Sab-1-372`, `u1-Dom-0-124` e `u1-Dom-1-263`. |
| AC-03 | REQ-NET-03 | **Dado** o seed de 8 de dezembro de 2026 (feriado à terça-feira), **quando** o cliente consulta U1 para essa data, **então** recebe `200` com as duas viagens `weekday` e os instantes desse dia. A primeira passagem de `u1-DU-0-854` é `2026-12-08T05:05:00Z`. |
| AC-04 | REQ-NET-02, 04 | **Dada** a viagem de `u1-DU-0-854` a 10 de julho de 2026, **quando** o cliente consulta a viagem sem autenticação, **então** recebe `200` com as 15 paragens e passagens na ordem do contrato. As primeiras são Coimbra B às `2026-07-10T04:05:00Z` e Casa do Sal às `2026-07-10T04:06:18Z`. |
| AC-05 | REQ-NET-02, 05 | **Dado** o seed de CI, **quando** o cliente consulta Portagem (ID original `233`) em 10 de julho sem autenticação, **então** recebe `200` com exatamente as quatro passagens dos dois sentidos de U1 e U2, identificadas por linha e viagem, às `03:55:18Z`, `04:11:04Z`, `04:59:18Z` e `05:40:35Z` dessa data. |
| AC-06 | REQ-NET-06 | **Dados** identificadores válidos de linha e paragem, **quando** o cliente envia `2026-02-30` ou `abc` como data em qualquer uma das consultas, **então** recebe `400` com `Content-Type: application/problem+json`, `status: 400` e informação que identifica a data como entrada inválida. |
| AC-07 | REQ-NET-07 | **Dados** um horário e uma viagem de teste com uma versão inicial e uma sequência de passagens conhecida, **quando** o teste prepara uma versão posterior com horas diferentes, **então** a leitura do estado persistido encontra ambas as versões, com as passagens originais da versão anterior intactas e cada versão da viagem associada à respetiva versão de horário. O teste prepara os dados sem uma operação de pessoal. |
| AC-08 | REQ-NET-01 a REQ-NET-05 | **Dada** a aplicação web ligada ao Core com os dados de teste, **quando** um visitante usa os percursos de consulta de linha, paragem, data e viagem, **então** os pedidos da web obtêm `200` e a página mostra os nomes, a sequência e as horas correspondentes às respostas. |
| AC-09 | REQ-NET-01 a REQ-NET-05; NFR-1 (transversal) | **Dado** um conjunto de respostas de referência para linhas, paragens, horários e viagens, **quando** o `notification-service` está parado e as mesmas consultas são repetidas, **então** cada resposta devolve `200` com os mesmos dados do plano. |
| AC-10 | REQ-NET-03, 04, 07; FR-4/6/7/8 e D-05 (integração §9.1) | **Dada** uma viagem planeada com horas conhecidas, **quando** se publica um atraso aplicável e se consulta a viagem, **então** a resposta é `200` e o corpo indica as horas originais e as ajustadas pelo atraso. **Quando** se encerra o atraso e se volta a consultar, **então** a resposta é `200` e as horas vigentes voltam a coincidir com o plano original. O estado persistido conserva a versão original do plano e o registo da perturbação encerrada. |
| AC-11 | REQ-NET-04 (DV-11) | **Dada** uma passagem recorrente de teste às `01:20:15`, com data de referência `2026-03-29` e `day_offset = 0`, **quando** o Core calcula a passagem em `Europe/Lisbon`, **então** usa `02:20:15` locais e devolve `2026-03-29T01:20:15Z` na viagem concreta. |
| AC-12 | REQ-NET-04 (DV-11) | **Dada** uma passagem recorrente de teste às `01:20:15`, com data de referência `2026-10-25` e `day_offset = 0`, **quando** o Core calcula a passagem em `Europe/Lisbon`, **então** usa a primeira ocorrência local e devolve `2026-10-25T00:20:15Z`. |
| AC-13 | REQ-NET-06 (proposta FD-05) | **Dados** UUIDs válidos inexistentes para linha, paragem e viagem, **quando** se consultam os detalhes ou as listas por data aplicáveis, **então** as respostas são `404` com `Content-Type: application/problem+json`, `status: 404` e `traceId`. |
| AC-14 | REQ-NET-03, 05, 06 (proposta FD-05) | **Dados** uma linha e uma paragem que existem e uma data válida para a qual o cenário de teste não tem plano aplicável, **quando** se consultam as viagens e as passagens dessa data, **então** ambas as respostas são `200` com a respetiva lista vazia. |

AC-01 a AC-08 e AC-11 a AC-14 verificam o plano original e as respostas da funcionalidade. AC-09 contribui para a demonstração de isolamento de falhas de `notifications`. AC-10 depende de `disruptions`. Os testes de precedência, maior atraso, cancelamento integral, paragens não servidas e preservação dos bilhetes validados pertencem aos cenários de DV-03 dessa funcionalidade.

## 8. Requisitos não funcionais aplicáveis

- **NFR-1, D-07 e princípio 9:** a indisponibilidade das notificações preserva as consultas do plano (AC-09). O índice atribui a demonstração principal de NFR-1 a `notifications`.
- **NFR-6 e NFR-8:** integrar a consulta com a observabilidade do Core. Usar logs JSON estruturados com `level`, `service`, `traceId` e `msg`, e correlacionar os erros Problem Details com os logs pelo mesmo `traceId`. Verificar com `observability` que pedidos e erros do Core surgem nas métricas operacionais e que uma falha de dependência pode ser diagnosticada. A rastreabilidade das alterações operacionais e eventos pertence aos respetivos fluxos.
- **NFR-5:** a autorização das escritas é responsabilidade do backend e os logs não incluem segredos, tokens ou dados pessoais desnecessários.
- **Convenções HTTP, princípio 13 e DV-11:** os instantes de passagem são UTC em ISO 8601 com `Z`. Os erros observáveis seguem Problem Details.
- **Q-08/Q-12 e DV-13:** ficam dispensadas metas numéricas obrigatórias adicionais. Um teste curto de consulta com k6 é opcional e sem limiar de aprovação. O prazo de NFR-2 aplica-se ao fluxo de validação.
- **Rastreabilidade:** manter a ligação FR/NFR → REQ/AC → contrato e evidência nos passos PL6 e PL7. Registar as verificações de observabilidade e isolamento quando executadas.

## 9. Questões em aberto

| ID | Questão | Bloqueia? |
|---|---|---|
| OQ-3 | A que data de serviço pertencem as viagens que atravessam a meia-noite ou já começam com hora de origem igual ou superior a 24:00? Em que consulta por paragem e data aparece a passagem após as 00:00? | Sim, para os casos noturnos em REQ-NET-03 e REQ-NET-05. |
| OQ-5 | Como é publicada e selecionada a versão aplicável quando versões de um horário concorrem para a mesma data de serviço? Como se tratam publicação futura e sobreposições? | Sim, para mudanças de horário em `staff-management`. REQ-NET-07 estabelece a preservação das versões. |
| OQ-8 | Quem é o revisor PL6 da spec? | A designação fica pendente para a revisão. |

OQ-1 e OQ-2 foram resolvidas por DV-11, OQ-4 por DV-03, OQ-6 por DV-12 e OQ-7 por DV-13. A atribuição de responsabilidades da OQ-8 foi resolvida por DV-06.
