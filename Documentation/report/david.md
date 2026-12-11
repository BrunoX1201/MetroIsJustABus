# Relatório final: análise de requisitos, domínio e dados (David Gregório)

> Versão de 11/12/2026 para integrar no relatório único da equipa. A fotografia de código usa `main` em `701236f8` (merge do PR #110 às 20:40:49 UTC), após a integração do Core NET (#104), da interface web (#106), dos endpoints de leitura OCC (#109) e da vista efetiva dos detalhes NET/DIS (#110). O âmbito desta secção segue o [enunciado v1.1](../../Automated_Software_Development_Project_Complete.v1.1.pdf) e o [plano de equipa](../plans/2026-12-05-plano-equipa.md).

Esta contribuição cobre requisitos, domínio, dados e evidência da rede. A rastreabilidade de contas e compra e as métricas comuns de IA estão na [secção do Bruno](bruno.md), o desenho assíncrono e os efeitos operacionais na [secção do Miguel](miguel.md), e a promoção de imagens, a operação e o rollback na [secção do Gonçalo](goncalo.md). As fotografias de estado nesses textos têm instantes de corte próprios. A secção 3 abaixo atualiza o estado da NET.

## 1. Análise do problema e dos requisitos

### 1.1. Domínio e âmbito do problema

O MetroIsJustABus destina-se à gestão e consulta de uma rede de transporte público. O passageiro precisa de conhecer as linhas, as paragens, os horários e as viagens planeadas, comprar e utilizar títulos de transporte e receber informação sobre alterações relevantes. O pessoal operacional necessita de gerir a operação e consultar os registos associados. O sistema distingue o plano original da operação, as perturbações que o afetam e a atividade efetiva de validação de bilhetes.

A consulta pública da rede fornece referências às restantes funcionalidades. A validação necessita de identificar viagens concretas. As perturbações e as notificações identificam os elementos afetados, e a gestão pelo pessoal requer a publicação de alterações com preservação do histórico. A consulta do plano original é pública (A-01) e tem de continuar disponível durante uma falha de notificações (NFR-1, D-07).

O ponto de partida é a [especificação de requisitos da M1](../Requirements.md), que distingue requisitos explícitos do enunciado (E), inferências (I), pressupostos (A) e decisões da equipa (D). A revisão posterior manteve os identificadores FR-1 a FR-23 e NFR-1 a NFR-8, em vez de criar uma nomenclatura independente. O [índice SDD](../../.ai/sdd/INDEX.md) atribui os requisitos a nove funcionalidades, com responsabilidades e dependências explícitas.

| Requisito | Interpretação no domínio da rede | Prioridade / responsabilidade |
|---|---|---|
| FR-1 | Consultar linhas, paragens e sequências ordenadas por percurso e sentido. | Must — NET |
| FR-2 | Consultar horários segundo a variante semanal e a data de serviço. | Must — NET |
| FR-3 | Consultar viagens e passagens previstas por paragem, preservando a ordem e a precisão temporal. | Must — NET |
| FR-4, FR-6–8 | Aplicar efeitos operacionais sobre o plano original, sem substituir o histórico. | Must — DIS, com integração NET |
| FR-5 | Permitir ao pessoal publicar alterações à rede e aos horários, preservando o contexto anterior. | Should — STF; âmbito mínimo parcial |
| FR-12–14 | Usar a identidade concreta da viagem na decisão e no registo de validação. | Must — VAL |
| FR-15–17 | Consultar atividade de validação e estimar ocupação por viagem concreta. | Should — OCC |
| FR-23 | Preservar informação necessária à interpretação de operações passadas. | STF e contratos consumidores; histórico NET fundamentado em D-05 |

A especificação NET concretiza FR-1–3 através de REQ-NET-01 a REQ-NET-11, incluindo os contratos de resposta HTTP, a seleção do plano, a instalação do catálogo e as integrações transversais. A especificação STF (REQ-STF-01 a REQ-STF-09) define a gestão autorizada do plano e a consulta de auditoria. As prioridades Should e Could não constituem prova de implementação.

### 1.2. Revisão da M1 e resolução de ambiguidades

A [análise de 5/12, revista a 6/12](../plans/2026-12-05-analise-requisitos.md) identificou a necessidade de fechar as questões em aberto antes de implementar lógica de negócio. Foram também identificados problemas documentais (formatação da tabela da secção 9.2 e referência à versão 1.0 do enunciado, corrigidos no PR #1) e um conflito entre NFR-2 e a política genérica de retries/circuit breaker, tratado pela decisão DV-05 e pelo ADR-0001. A mesma análise evidenciou a necessidade de contratos versionados, de um validador demonstrável e de provas de deployment e falha. A resolução das questões foi registada nas [decisões DV](../plans/duvidas.md), distinguindo propostas de decisões aceites.

| Questão ou ambiguidade | Decisão e justificação |
|---|---|
| Q-10 / D-Q10 / DV-11: feriados e mudanças de hora | Três variantes (`weekday`, `saturday`, `sunday`); os feriados seguem o dia da semana. A recorrência usa hora local de Lisboa e as ocorrências usam instantes UTC. Evita duplicar calendários sem uma regra de feriados definida. |
| Q-07 / D-Q07 / DV-12: retenção | Preservar durante o projeto os dados históricos necessários. Versões de horários e planos concretos não são substituídas destrutivamente. |
| D-05: alteração do plano | Separar horários recorrentes, ocorrências datadas e sobreposições operacionais. Uma perturbação não altera as passagens previstas originais. |
| Identidade e percursos (PR #20) | Uma partida não identifica univocamente um horário. Preservar o identificador original, o sentido, a sequência de paragens e a identidade lógica estável. |
| Criação de ocorrências (NET FD-06) | Materializar a pedido apenas na janela inclusiva de hoje − 1 a hoje + 30 dias, em Lisboa; fora dela calcular previsões sem escrita. Evita persistir antecipadamente todas as combinações futuras. |
| Consultas inválidas ou vazias (NET FD-05) | Distinguir `400` (entrada inválida), `404` (recurso inexistente), `200` (coleção vazia válida), `500` (erro inesperado) e `503` (indisponibilidade temporária com `Retry-After`), usando Problem Details nos erros. |

As decisões de calendário, versionamento e identidade são detalhadas no [contrato do modelo de rede](../../backend/contracts/network-model.md), aceite no [PR #20](https://github.com/BrunoX1201/MetroIsJustABus/pull/20), e na [revisão NET](../../.ai/sdd/specs/network-consultation/review.md), aprovada no [PR #46](https://github.com/BrunoX1201/MetroIsJustABus/pull/46). As questões residuais mantêm-se explícitas nas especificações: a salvaguarda de intervalos longos/abertos (OQ-9), a formalização do caso de inversão temporal de março (OQ-11) e a assinatura transacional com VAL (OQ-12). Não são apresentadas como requisitos resolvidos ou testes concluídos.

### 1.3. Análise dos dados reais

O conjunto fornecido do Metrobus contém quatro ficheiros JSON (`stops.json`, `trips-DU.json`, `trips-Sab.json`, `trips-Dom.json`). A análise documentada no contrato e a validação da instalação operacional permitiram identificar os seguintes valores:

| Variante | Horários recorrentes | Passagens recorrentes |
|---|---:|---:|
| Dia útil | 459 | 7 461 |
| Sábado | 302 | 4 654 |
| Domingo | 264 | 4 047 |
| **Total** | **1 025** | **16 162** |

O catálogo compreende cinco linhas (U1, U2, U3, S1 e S2), 39 paragens, 18 percursos distintos e 412 posições de percurso. As linhas suburbanas apresentam percursos de extensão diferente. Por exemplo, dois horários S1 com partida às 07:30:00 mantêm percursos de 25 e 32 passagens. Foram identificados 12 pares de partidas simultâneas na mesma linha, variante e sentido. Assim, a hora de partida não pode ser utilizada como chave. Das 16 162 passagens, 14 873 têm segundos diferentes de zero, o que justifica manter a precisão ao segundo. Também existem horários superiores a 24:00, que exigem distinguir a data de serviço da data civil da passagem.

As fixtures isoladas D0/D1 contêm três linhas, 22 paragens, 74 posições de percurso, 18 versões recorrentes, 222 passagens recorrentes e 12 viagens concretas com 148 passagens. Permitem repetir testes com relógio controlado. A instalação operacional cria apenas o catálogo recorrente. Os identificadores de origem e o mapa UUID v7 permanecem estáveis. A repetição da instalação preserva a publicação inicial e alterações posteriores, e uma incompatibilidade é rejeitada atomicamente.

## 2. Desenho: domínio e dados

### 2.1. Modelo de domínio e fronteiras

O Core é a autoridade do catálogo e dos planos da rede. A arquitetura atribui-lhe também a decisão de validação e o consumo de direitos, por chamada do serviço de validação. O serviço de notificações detém as suas subscrições e notificações numa base própria. A separação de propriedade evita escritas diretas de outros serviços na base da rede. A prova da integração do consumidor VAL pertence a NET-22.

No domínio NET, uma **linha** agrupa percursos por sentido; uma **paragem** pode integrar vários percursos; um **horário recorrente** identifica uma série de partidas de determinada variante semanal; uma **viagem concreta** corresponde ao par horário lógico/data de serviço; uma **passagem** representa a presença prevista numa paragem, por posição. A perturbação é uma sobreposição operacional, não uma revisão destrutiva da viagem. A validação utiliza o UUID da ocorrência concreta (`trips.id`), e não o UUID da revisão, preservando a relação com a mesma viagem mesmo quando o plano é revisto.

### 2.2. Modelo relacional e decisão de oito tabelas

A proposta inicial de cinco tabelas foi revista após a análise dos dados e das restrições de versionamento. O [ADR-0006](../adr/0006-versioned-schedules-and-operational-overlays.md) adotou oito tabelas relacionais PostgreSQL, separando o catálogo, a recorrência e as ocorrências concretas. Esta opção permite expressar as relações e preservar versões por chaves estrangeiras, com o custo de três tabelas adicionais e de maior complexidade de consulta.

| Tabela | Responsabilidade |
|---|---|
| `lines` | Identidade estável, código de origem, tipo e nome da linha. |
| `stops` | Identidade, código e nome de cada paragem. |
| `line_stops` | Sequências de paragens por linha, sentido, percurso (`pattern_no`) e posição. |
| `schedule_versions` | Versões publicadas do horário lógico (`schedule_id`), variante, vigência, sentido e destino. |
| `schedule_stop_times` | Passagens recorrentes por versão do horário, posição, hora local e desvio em dias. |
| `trips` | Identidade concreta estável por `schedule_id` e `service_date`. |
| `trip_versions` | Revisões da viagem e referência à versão exata do horário utilizado. |
| `trip_stop_times` | Passagens concretas por revisão, posição, paragem e instante UTC previsto. |

```mermaid
erDiagram
    LINES ||--o{ LINE_STOPS : agrupa
    STOPS ||--o{ LINE_STOPS : integra
    LINES ||--o{ SCHEDULE_VERSIONS : programa
    LINES ||--o{ TRIPS : identifica
    SCHEDULE_VERSIONS ||--o{ SCHEDULE_STOP_TIMES : define
    STOPS ||--o{ SCHEDULE_STOP_TIMES : recebe
    TRIPS ||--o{ TRIP_VERSIONS : versiona
    SCHEDULE_VERSIONS ||--o{ TRIP_VERSIONS : fundamenta
    TRIP_VERSIONS ||--o{ TRIP_STOP_TIMES : conserva
    STOPS ||--o{ TRIP_STOP_TIMES : recebe
```

A identidade concreta é protegida por `UNIQUE (schedule_id, service_date)`. As chaves estrangeiras compostas de `trip_versions` garantem que uma revisão corresponde à mesma linha e horário lógico da versão recorrente e à mesma linha, horário e data da viagem. A unicidade das posições impede passagens ambíguas numa revisão; índices únicos parciais protegem a publicação por horário/data de vigência e a revisão concreta corrente. As chaves de origem evitam usar nomes editáveis como identidade. As FKs não eliminam os registos dependentes em cascata.

A alternativa mais compacta de cinco tabelas foi abandonada porque a representação de recorrência, ocorrências e versões exigiria mais discriminação e verificações de integridade na aplicação. A solução adotada também evita guardar a sequência de paragens numa única estrutura opaca, permitindo referências relacionais e consultas por paragem. O esquema não introduz uma tabela separada de capacidade: as regras de ocupação pertencem ao contrato OCC.

### 2.3. Calendário, materialização e consistência

Os horários recorrentes guardam `local_time` e `day_offset`, permitindo representar uma hora como 24:31:04 através de 00:31:04 e um desvio de um dia. A data de serviço determina a variante semanal, enquanto uma consulta de passagens por paragem considera a data civil de Lisboa de cada instante. A conversão para UTC usa `Europe/Lisbon`: segundo DV-11, uma hora inexistente em março avança uma hora e uma hora repetida em outubro utiliza a primeira ocorrência. A ordem do percurso é dada pela posição, não por uma ordenação que altere a sequência original; a prova integrada da inversão de março permanece condicionada por OQ-11.

Para resolver um plano por horário e data, o Core procura primeiro a ocorrência persistida. Se não existir, seleciona a versão publicada aplicável por vigência e variante. Dentro da janela inclusiva de materialização cria a viagem, a revisão inicial e as passagens numa única transação; fora da janela devolve uma previsão completa em memória. Os campos `id` e `tripId` são iguais ao UUID de `trips` nas ocorrências concretas e ambos nulos nas previsões. Uma ocorrência persistida mantém a identidade e continua consultável fora da janela. Nos 12 pares de referência D0/D1, a primeira materialização reutiliza o mapa fixo de UUIDs da viagem, revisão inicial e passagens definido no contrato; nos restantes, atribui UUID v7. Esta correção foi integrada no PR #104.

O [ADR-0015](../adr/0015-transaction-scoped-coordination-for-network-schedule-writes.md), integrado no [PR #92](https://github.com/BrunoX1201/MetroIsJustABus/pull/92), define um advisory lock transacional por horário lógico. O materializador adquire o lock e relê a ocorrência numa instrução SQL separada sob `READ COMMITTED`, para observar a escrita de uma transação concorrente. A restrição de unicidade e o tratamento do conflito constituem uma proteção adicional. O lock é libertado com o commit ou rollback. O desenho prevê a utilização do mesmo protocolo pela futura publicação STF, mas a prova conjunta dessa publicação pertence a NET-22 e não é substituída pelos testes locais de materialização.

A publicação STF deve preservar o UUID concreto e acrescentar uma revisão elegível quando as condições temporais aprovadas forem satisfeitas. Desde o [PR #110](https://github.com/BrunoX1201/MetroIsJustABus/pull/110), os dois detalhes HTTP consultam `disruptionsService.effectiveFor()` sobre o plano aplicável, com a chave `scheduleId|serviceDate`. A seleção e precedência dos efeitos permanecem na DIS. A NET preserva identidade, percurso, ordem e `plannedAt`, acrescentando `expectedAt = plannedAt + delayMinutes` em UTC e ao segundo apenas no estado `delayed`. Erros de persistência não são ocultados por uma resposta `scheduled`. Não há escritas adicionais associadas à vista efetiva, nem alterações ao modelo de dados. As listas mantêm o plano base; a vista efetiva nas listas permanece uma extensão Should. As oito interfaces NET/DIS são de leitura e não materializam previsões. O [PR #99](https://github.com/BrunoX1201/MetroIsJustABus/pull/99) introduziu o `NetworkReader`, reutilizado na NET-11. O Core expõe as quatro consultas do [OpenAPI](../../backend/contracts/openapi/core-api.yaml): `GET /v1/lines/{id}/trips?date=`, `GET /v1/stops/{id}/passages?date=`, `GET /v1/trips/{id}` e `GET /v1/schedules/{scheduleId}/trips/{serviceDate}`. O browser usa o prefixo `/api`, removido pelo proxy antes de encaminhar o pedido ao Core.

## 3. Estado da implementação e evidência

### 3.1. Capacidades e limites da entrega

A fonte de verdade para os resultados por tarefa é o [validation.md da NET](../../.ai/sdd/specs/network-consultation/validation.md). A integração do [PR #104](https://github.com/BrunoX1201/MetroIsJustABus/pull/104) foi confirmada em 11/12/2026 às 19:38:54 UTC, no merge `60a223b777b1e2f90df2a5771dd8d93218576602`. O CI do HEAD revisto `c3ef2f0` terminou com sucesso ([run 48859976231](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48859976231)). Os registos históricos de execução anteriores ao merge mantêm a cronologia original. O [PR #110](https://github.com/BrunoX1201/MetroIsJustABus/pull/110) foi integrado às 20:40:49 UTC de 11/12/2026, no merge `701236f8aae5c524ca4f4020fca571b982a71a88`, após nova aprovação do Miguel e sucesso do [CI do HEAD `3a914f8`](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48870957708).

O [run de main 48860421135](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48860421135) passou os checks e os testes de sistema em desenvolvimento. O [log de desenvolvimento](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48860421135/job/150253070392) regista o sucesso do catálogo com seed real, dos perfis e do registo de perturbação no P-4. O cenário `notifications-nfr1` foi ignorado por falta das credenciais de teste ou de uma stack Compose local. O [log de produção](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48860421135/job/150253271289) regista a conclusão do seed e a verificação de `60a223b` na cor verde às 19:45:59 UTC. Esta prova cobre o deploy desse SHA, não o de `701236f8`. Na consulta anterior do [run do merge #106](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48861332994), os checks e o smoke de contentores estavam verdes e a publicação das imagens ainda decorria. A prova de browser da interface #106 é local. No corte do #110, o deploy do novo SHA e a prova conjunta DIS no browser ainda não estavam confirmados.

| Capacidade | Evidência / estado nesta fotografia |
|---|---|
| Revisão humana e contratos | PR #20 e PR #46; NET-01 concluída. |
| Fundação, calendário, persistência e catálogo | NET-02/03 concluídas por reutilização da fundação já integrada. NET-04–09 integradas: calendário [#81](https://github.com/BrunoX1201/MetroIsJustABus/pull/81), persistência [#84](https://github.com/BrunoX1201/MetroIsJustABus/pull/84), catálogo [#88](https://github.com/BrunoX1201/MetroIsJustABus/pull/88). |
| Materialização | NET-17/18 integradas no PR #94 (`c1a3fa3`); 12 testes ativos da materialização aprovados, um ignorado por OQ-11. |
| Leituras NET/DIS | NetworkReader integrado no PR #99 e reutilizado no #104; as oito leituras e o teste direto de `effectiveFor()` passaram na NET-10. |
| Consultas HTTP e UUIDs de referência | NET-10/11 integradas no #104; quatro endpoints, 13 testes de consultas aprovados após a revisão e 141 testes de regressão NET/DIS aprovados, um ignorado por OQ-11. |
| Interface web | NET-12/13 integradas no [PR #106](https://github.com/BrunoX1201/MetroIsJustABus/pull/106), merge `9f5e090` às 19:44:03 UTC de 11/12/2026 (GitHub). A validação após #104 regista 12 testes NET no frontend, incluídos nas 43 aprovações desse workspace, e AC-08 reproduzido no browser local com Core real e PostgreSQL descartável: catálogo, 149 viagens de U3 em 11/12, 311 passagens em Coimbra B, detalhe concreto e previsto e erro para UUID inexistente. |
| Vista efetiva | NET-14/20 integradas no #110: Red reproduzido (9 falhas funcionais esperadas), Green HTTP 12/12 e regressão NET/DIS/OCC após sincronização 163 aprovados, 0 falhas, 1 ignorado por OQ-11. A integração NET/DIS-12 está implementada e validada localmente (AC-10/21, DIS AC-13/19 nos casos exercitados). A web #106 tem testes de apresentação com respostas simuladas; a prova conjunta no browser DIS-15/16 e AC-26 permanece pendente neste corte. |
| Isolamento, observabilidade e consumidores | NET-15: existe cenário NFR-1 de sistema. A prova específica AC-09 para catálogo, listas e detalhes durante falhas independentes de notificações e RabbitMQ continua por confirmar. NET-19/21: existe infraestrutura de observabilidade partilhada e a NET reutiliza-a. A validação específica AC-19 no contexto NET permanece pendente. O [PR #105](https://github.com/BrunoX1201/MetroIsJustABus/pull/105) integrou contrato, configuração e cálculo unitário de ocupação; o [PR #109](https://github.com/BrunoX1201/MetroIsJustABus/pull/109) acrescentou as leituras de ocupação por viagem e histórico de validações no Core. NET-22 e validação final NET-16 continuam a exigir as provas integradas de publicação e VAL, operação e entrega. |
| Gestão pelo pessoal | STF está especificada, com revisão PL6 documentada. A criação e publicação de horários, a revisão concreta associada e a interface STF de auditoria previstas nessa spec ficaram por implementar nesta base. A [validação STF](../../.ai/sdd/specs/staff-management/validation.md) continua em PL7 pendente. |

Esta fotografia tem evidência para 17 das 22 tarefas NET (01–14, 17, 18 e 20), incluindo preparação, revisão, testes, reutilização e implementação. A contagem não equivale a uma percentagem de requisitos cumpridos nem a uma validação integral das 17 tarefas: NET-20 conserva a prova conjunta no browser pendente. As cinco tarefas sem prova final específica são NET-15/16/19/21/22. As questões OQ-9, OQ-11 e OQ-12 permanecem registadas, assim como o relógio do sistema em `findTrips` e o comportamento a confirmar perante versões exclusivamente futuras. A confirmação do duplo corte temporal de publicação (OQ-13) e a prova conjunta de publicação e materialização (NET-22) continuam pendentes.

### 3.2. Processo SDD/TDD e revisão independente

A abordagem de desenvolvimento foi SDD, com requisitos e decisões revistos antes de escrever código, preparação de testes, execução Red, implementação Green e registo de resultados. Um exemplo concreto de revisão humana é a questão dos UUIDs fixos levantada por Bruno no PR #94: os testes de ocorrências já persistidas não provavam a identidade atribuída na primeira materialização. A sessão D23 confirmou a divergência e a D24 corrigiu-a. Os dois cenários que passaram na fase Red verificavam leituras NET/DIS e `effectiveFor()` já integrados por outro membro; não se forçou uma falha artificial nem se duplicou a implementação existente.

| Fase / sessão | Resultado observado |
|---|---|
| D21 — preparação | 12 cenários de integração preparados. |
| D23 — Red | 12 executados: 2 aprovados, 10 falhas funcionais, 0 ignorados; exit 1. Nove cenários interrompidos por falta das rotas e um pela divergência dos UUIDs fixos. |
| D24 — Green | 12/12 aprovados; regressão NET/DIS: 140 aprovados, 0 falhas, 1 ignorado por OQ-11. |
| D25 — revalidação após sincronização | 12/12 aprovados; regressão NET/DIS: 140 aprovados, 0 falhas, 1 ignorado. |
| D26 — otimização após revisão | Novo caso M falhou por asserção antes da correção; depois, 13/13 aprovados e regressão NET/DIS com 141 aprovados, 0 falhas, 1 ignorado. Lint, typecheck, build e `git diff --check` com exit 0. |
| D30 — Red da vista efetiva | 12 executados: 3 controlos aprovados, 9 falhas funcionais por asserção (B–J), 0 ignorados; exit 1. A função DIS já calculava os efeitos corretos, mas o HTTP devolvia a vista base. |
| D31 — Green da vista efetiva | 12/12 aprovados; consultas NET 13/13; regressão NET/DIS 157 aprovados, 0 falhas, 5 ignorados (OQ-11 e quatro dependentes de RabbitMQ); frontend NET 12/12; lint, typecheck, build e diff check aprovados. |
| D32 — sincronização com main | Resolução do conflito de evidência sem modificar código funcional ou asserções NET; vista efetiva 12/12, consultas 13/13, regressão NET/DIS/OCC 163 aprovados, 0 falhas, 1 ignorado por OQ-11; lint, typecheck, build e diff check aprovados. |

A suite global de D24 não terminou verde: a falha AC-39 no encerramento por SIGTERM e o `todo` VAL-05/OBS-05 foram reproduzidos na base `375d530`; casos dependentes de RabbitMQ foram ignorados. Não se apresenta esta execução local como prova de sucesso da suite global. A revisão independente do Miguel ([19:26](https://github.com/BrunoX1201/MetroIsJustABus/pull/104#pullrequestreview-6305082381) e [19:37](https://github.com/BrunoX1201/MetroIsJustABus/pull/104#pullrequestreview-6305227886)) confirmou os contratos HTTP, reproduziu o Red e o Green, validou a correção do filtro e obteve 13/13 na suite de consultas e 102 aprovações, uma omissão por OQ-11 e zero falhas na sua seleção de regressão. Esta seleção não é idêntica à regressão de D26. A [revisão do Gonçalo](https://github.com/BrunoX1201/MetroIsJustABus/pull/104#pullrequestreview-6305243251) confirmou os invariantes do código, sem novos bloqueios, condicionando a aprovação ao CI verde.

A revisão humana também identificou uma questão de processo: a expectativa de Lobazes no caso J tinha sido corrigida durante Green para incluir duas previsões provenientes do serviço de quinta-feira. O responsável aprovou a alteração posteriormente, na D26, sem reescrever a cronologia de D24. A correção da expectativa de Portagem no Red foi igualmente documentada. A evidência ilustra a importância de verificar fixtures contra os dados originais e de explicitar a aprovação humana de mudanças nos testes (princípio 20).

Na [revisão independente do #110](https://github.com/BrunoX1201/MetroIsJustABus/pull/110#pullrequestreview-6306064219), Miguel reproduziu as nove falhas Red, os 12 casos Green e uma seleção de regressão com 150 aprovações, zero falhas e uma omissão por OQ-11. Confirmou a preservação do plano, a ausência de escritas adicionais e o tratamento de falha DIS com `500 internal-error` por meio de um teste descartável. Registou duas limitações de processo não bloqueantes: Red e Green foram publicados num único commit, embora a cronologia e as provas se mantenham nos registos D30/D31, e o trailer D30 não é reconhecido por `git interpret-trailers` devido à separação dos trailers em parágrafos. Sugeriu ainda testes permanentes para a falha isolada de leitura DIS e para o fim de um atraso antes da partida (cenário exato DIS AC-26). Não se apresentam essas sugestões como testes concluídos. A sincronização D32 preservou as sessões dos dois ramos, reconciliando o CSV sem perder as atualizações de `main`. Miguel [renovou a aprovação](https://github.com/BrunoX1201/MetroIsJustABus/pull/110#pullrequestreview-6306168410) após o commit `3a914f8`. O primeiro CI do #110 falhou na obtenção de imagens PostgreSQL/RabbitMQ por erros HTTP 500/504 do Docker Hub; a repetição passou e o CI do commit sincronizado terminou verde. A prova conjunta no browser foi assumida por Miguel após o merge, mas ainda não estava confirmada neste corte.

### 3.3. Análise crítica: desempenho e preservação do contrato

A revisão do Miguel identificou uma seleção excessiva de candidatos à consulta por paragem: a pesquisa dos horários publicados considerava variantes inaplicáveis à data de serviço, provocando transações e locks desnecessários na resolução. A D26 acrescentou um filtro SQL pela variante de `civilDate - day_offset`, preservando o ramo de ocorrências persistidas e a resolução do plano aplicável. O caso M demonstrou cinco candidatos indevidos em Portagem ao domingo antes da correção e verificou também os serviços anteriores em Lobazes e o feriado de 8/12 (variante de dia útil).

A medição registada na [evidência D26](../evidence/sessions/2026-12-11-net-plans-stop-variants.md) utilizou o seed operacional, PostgreSQL 17.2 descartável em loopback, relógio fixo e o mesmo pedido de Portagem para 10/12/2026. Cada versão foi medida em seis pedidos sequenciais, num esquema novo; o primeiro materializou os planos e os cinco seguintes leram o estado resultante.

| Medição | Antes | Depois | Redução |
|---|---:|---:|---:|
| Queries, primeiro pedido | 5 744 | 3 042 | 47,0% |
| Latência, primeiro pedido | 999 ms | 782 ms | 21,7% |
| Queries, cinco pedidos seguintes (mediana) | 3 008 | 306 | 89,8% |
| Latência, cinco pedidos seguintes (mediana) | 372 ms | 131 ms | 64,8% |

As duas versões devolveram 304 passagens e a mesma impressão digital SHA-256 do conteúdo após excluir os UUIDs concretos gerados independentemente em cada execução. A otimização reduz trabalho redundante sem alterar o conteúdo funcional observado. A primeira consulta continua mais dispendiosa por materializar planos. Estas medições locais não estabelecem um SLO de produção, não demonstram comportamento sob carga concorrente e não são uma amostra de latência da VM. A avaliação final deve distinguir estes resultados dos ensaios de produção.

### 3.4. Contributo individual e fecho

O contributo de David Gregório compreende a análise e especificação NET e STF, a negociação do contrato partilhado da rede, a análise dos dados originais, o calendário, a persistência e seed, o catálogo público, a resolução e materialização de planos, as consultas datadas e a integração da vista efetiva DIS nos detalhes HTTP da NET. A colaboração com Miguel permitiu reutilizar o leitor NET/DIS e a função `effectiveFor()`, evitando duplicar a lógica operacional, e beneficiar de revisão independente; Bruno e Gonçalo contribuíram para a revisão de identidade, coordenação e integração. As sessões e os comandos estão documentados no [validation.md NET](../../.ai/sdd/specs/network-consultation/validation.md) e no [registo de sessões](../evidence/ai-sessions.csv). Não se atribuem como trabalho implementado as extensões STF ou os testes de integração ainda pendentes.

A evidência de entrega deve identificar o SHA instalado e a demonstração da consulta da rede na cena 1 do plano de equipa. O merge, a aprovação do CI do PR, os testes em desenvolvimento e a disponibilidade em produção são marcos distintos. A demonstração de efeitos operacionais no browser (DIS-15/16 e AC-26) e a confirmação do deploy do SHA atualizado devem ser registadas quando houver evidência verificável. Os valores de esforço humano pertencem ao CSV e não são inferidos a partir do tempo de execução dos agentes.
