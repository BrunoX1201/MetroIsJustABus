# MetroIsJustABus — Relatório unificado (versão de integração)

**Estado: RASCUNHO DE INTEGRAÇÃO (5 contributos, pendente revisão do João), 11/12/2026. Não submeter sem revisão da equipa.** Este documento junta as secções disponíveis na `main` de `bruno.md`, `miguel.md`, `david.md` e `goncalo.md`, organizadas segundo `Documentation/plans/2026-12-05-plano-equipa.md` §Relatório final. Mantêm-se os textos e as fotografias de estado dos autores, **que podem estar desatualizados** (por exemplo, as referências ao PR #32 como draft); a evidência mais recente deve prevalecer nas conclusões finais.

**Integrados cinco contributos:** a parte do João foi incorporada a partir do PR #115, ainda sujeito a revisão e merge; a do David veio de `Documentation/report/david.md` em `main`. Os números históricos dos autores têm cortes diferentes e carecem de reconciliação no fecho. A secção de produção só pode ser fechada depois da última PR e da confirmação da versão entregue.

---

## 1. Análise de problema e requisitos (parte de perturbações e notificações)

**[David]** Introdução comum: o domínio da rede (linhas, paragens, horários recorrentes, viagens concretas), o *seed* com a rede real do Metrobus (DV-11) e as correções à M1 do lado da rede (D-Qxx). Esta parte trata só das funcionalidades `disruptions` (DIS) e `notifications` (NOT).

### 1.0. Domínio, análise de requisitos e dados — David

#### Análise do problema e dos requisitos

##### Domínio e âmbito do problema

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

##### Revisão da M1 e resolução de ambiguidades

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

##### Análise dos dados reais

O conjunto fornecido do Metrobus contém quatro ficheiros JSON (`stops.json`, `trips-DU.json`, `trips-Sab.json`, `trips-Dom.json`). A análise documentada no contrato e a validação da instalação operacional permitiram identificar os seguintes valores:

| Variante | Horários recorrentes | Passagens recorrentes |
|---|---:|---:|
| Dia útil | 459 | 7 461 |
| Sábado | 302 | 4 654 |
| Domingo | 264 | 4 047 |
| **Total** | **1 025** | **16 162** |

O catálogo compreende cinco linhas (U1, U2, U3, S1 e S2), 39 paragens, 18 percursos distintos e 412 posições de percurso. As linhas suburbanas apresentam percursos de extensão diferente. Por exemplo, dois horários S1 com partida às 07:30:00 mantêm percursos de 25 e 32 passagens. Foram identificados 12 pares de partidas simultâneas na mesma linha, variante e sentido. Assim, a hora de partida não pode ser utilizada como chave. Das 16 162 passagens, 14 873 têm segundos diferentes de zero, o que justifica manter a precisão ao segundo. Também existem horários superiores a 24:00, que exigem distinguir a data de serviço da data civil da passagem.

As fixtures isoladas D0/D1 contêm três linhas, 22 paragens, 74 posições de percurso, 18 versões recorrentes, 222 passagens recorrentes e 12 viagens concretas com 148 passagens. Permitem repetir testes com relógio controlado. A instalação operacional cria apenas o catálogo recorrente. Os identificadores de origem e o mapa UUID v7 permanecem estáveis. A repetição da instalação preserva a publicação inicial e alterações posteriores, e uma incompatibilidade é rejeitada atomicamente.



### 1.1. O que o enunciado pede

O enunciado pede três coisas que se ligam (B1, pp. 7–8):

- o pessoal regista atrasos, cancelamentos, desvios e outras perturbações, e identifica linhas, paragens, viagens ou períodos afetados (FR-6, FR-7);
- as consultas dos passageiros refletem as alterações conhecidas, incluindo quando uma perturbação muda ou acaba (FR-4, FR-8);
- os passageiros subscrevem linhas, paragens ou viagens, controlam as preferências e são avisados das alterações relevantes, **sem duplicados quando há *retries*** (FR-19, FR-20, FR-21), numa capacidade de notificação com **fronteira de aplicação independente** cuja falha não impede as consultas nem as outras funções (NFR-1, p. 8).

FR-20 é *Should*; os outros são *Must*.

### 1.2. Lacunas e como foram tratadas

A análise (prompt 1 de cada spec, revista por mim) encontrou 11 ambiguidades em DIS e 10 em NOT. As que mudaram o desenho:

| Lacuna | Decisão | Onde |
|---|---|---|
| Uma perturbação numa "viagem" afeta um dia ou todos? As viagens do *seed* derivam de um horário que se repete. | O alvo é o **horário recorrente**; o intervalo `[startsAt, min(endsAt, endedAt))` escolhe as ocorrências pela hora de partida. Uma perturbação sem fim é um alvo só, e não uma lista de datas. | DIS FD-02; discussão com o David no PR #20; ADR-0006 |
| Que alvos fazem sentido para cada tipo? O que é "encerramento"? | Atraso, cancelamento e desvio → linhas e/ou viagens; encerramento → paragens. | DIS FD-01 |
| Como se mostra uma viagem com várias perturbações? | Um só estado, o de maior precedência (`scheduled` < `delayed` < `diverted` < `cancelled`, DV-03). | DIS FD-03 |
| O que acontece quando o fim previsto passa sem ação do pessoal? | O estado é **calculado** a partir do instante (`scheduled`, `active`, `expired`, `ended`), não guardado. | DIS FD-04, FD-06 |
| Alteração e fim também precisam de identificador de operação? E alterações concorrentes? | `Idempotency-Key` nas três operações; concorrência otimista com `expectedVersion` (`409`). | DIS FD-07, DD-02, DD-03 |
| Uma subscrição de viagem é de um dia ou do horário? | Do horário recorrente, como na DIS FD-02. | NOT FD-03 |
| O serviço de notificações não chama o Core: como valida o alvo? | Não valida; guarda `targetType` + UUID. | NOT FD-02; ADR-0008 |
| Quem deixou de ser afetado por uma alteração é avisado? | Não: segue-se a DV-09 à letra (só `affected`). Decisão da equipa a 10/12. | NOT FD-06 |
| Contam as subscrições do momento do evento ou do processamento? | Do processamento (é o único estado que o serviço conhece depois de uma falha). | NOT FD-07 |
| O que fazer a um evento inválido ou com a base em baixo? | Inválido → *dead-letter*; base em baixo → *retry* sem limite. | NOT FD-10 |

### 1.3. Decisões da equipa usadas

DV-03 (precedência dos efeitos e o que guarda um desvio), DV-08 (caixa de notificações na web; entregue = notificação gravada; 4 preferências globais, uma por tipo de perturbação; email só como extra), DV-09 (eventos `disruption.registered`, `.updated`, `.ended`; destinatários pelo `affected`), DV-11 (rede real) e DV-12 (retenção) vêm de `Documentation/plans/duvidas.md`. As FD de cada spec foram confirmadas por mim como dono e pelo revisor no `review.md`.

### 1.4. O que ficou fora ou em aberto

- Uma viagem cancelada aceita validações? (DIS OQ-1, decidida pelo `ticket-validation` no PR #45: aceita; fechada na spec DIS no PR #77.)
- Representação dos efeitos nas listas de viagens por linha e por paragem (REQ-DIS-16, *Should*). Fiz a escolha sem o David (a mesma `effectiveView` por item, com `expectedAt` só em `delayed`; NET OQ-9). **[a rever: David]**
- Aviso a quem deixou de ser afetado (TASK-NOT-15, *Could*) e "marcar como lida" (*Could*).

**[David]** Rastreabilidade FR → REQ das duas specs: está nas matrizes dos `review.md` (o Bruno junta-as na secção de rastreabilidade).

---


## 2. Desenho do sistema

### 2.1. Domínio, dados, arquitetura e interfaces — David

Texto integrado de `Documentation/report/david.md` (versão de `main` em 11/12/2026):

#### Desenho: domínio e dados

##### Modelo de domínio e fronteiras

O Core é a autoridade do catálogo e dos planos da rede. A arquitetura atribui-lhe também a decisão de validação e o consumo de direitos, por chamada do serviço de validação. O serviço de notificações detém as suas subscrições e notificações numa base própria. A separação de propriedade evita escritas diretas de outros serviços na base da rede. A prova da integração do consumidor VAL pertence a NET-22.

No domínio NET, uma **linha** agrupa percursos por sentido; uma **paragem** pode integrar vários percursos; um **horário recorrente** identifica uma série de partidas de determinada variante semanal; uma **viagem concreta** corresponde ao par horário lógico/data de serviço; uma **passagem** representa a presença prevista numa paragem, por posição. A perturbação é uma sobreposição operacional, não uma revisão destrutiva da viagem. A validação utiliza o UUID da ocorrência concreta (`trips.id`), e não o UUID da revisão, preservando a relação com a mesma viagem mesmo quando o plano é revisto.

##### Modelo relacional e decisão de oito tabelas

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

##### Calendário, materialização e consistência

Os horários recorrentes guardam `local_time` e `day_offset`, permitindo representar uma hora como 24:31:04 através de 00:31:04 e um desvio de um dia. A data de serviço determina a variante semanal, enquanto uma consulta de passagens por paragem considera a data civil de Lisboa de cada instante. A conversão para UTC usa `Europe/Lisbon`: segundo DV-11, uma hora inexistente em março avança uma hora e uma hora repetida em outubro utiliza a primeira ocorrência. A ordem do percurso é dada pela posição, não por uma ordenação que altere a sequência original; a prova integrada da inversão de março permanece condicionada por OQ-11.

Para resolver um plano por horário e data, o Core procura primeiro a ocorrência persistida. Se não existir, seleciona a versão publicada aplicável por vigência e variante. Dentro da janela inclusiva de materialização cria a viagem, a revisão inicial e as passagens numa única transação; fora da janela devolve uma previsão completa em memória. Os campos `id` e `tripId` são iguais ao UUID de `trips` nas ocorrências concretas e ambos nulos nas previsões. Uma ocorrência persistida mantém a identidade e continua consultável fora da janela. Nos 12 pares de referência D0/D1, a primeira materialização reutiliza o mapa fixo de UUIDs da viagem, revisão inicial e passagens definido no contrato; nos restantes, atribui UUID v7. Esta correção foi integrada no PR #104.

O [ADR-0015](../adr/0015-transaction-scoped-coordination-for-network-schedule-writes.md), integrado no [PR #92](https://github.com/BrunoX1201/MetroIsJustABus/pull/92), define um advisory lock transacional por horário lógico. O materializador adquire o lock e relê a ocorrência numa instrução SQL separada sob `READ COMMITTED`, para observar a escrita de uma transação concorrente. A restrição de unicidade e o tratamento do conflito constituem uma proteção adicional. O lock é libertado com o commit ou rollback. O desenho prevê a utilização do mesmo protocolo pela futura publicação STF, mas a prova conjunta dessa publicação pertence a NET-22 e não é substituída pelos testes locais de materialização.

A publicação STF deve preservar o UUID concreto e acrescentar uma revisão elegível quando as condições temporais aprovadas forem satisfeitas. Desde o [PR #110](https://github.com/BrunoX1201/MetroIsJustABus/pull/110), os dois detalhes HTTP consultam `disruptionsService.effectiveFor()` sobre o plano aplicável, com a chave `scheduleId|serviceDate`. A seleção e precedência dos efeitos permanecem na DIS. A NET preserva identidade, percurso, ordem e `plannedAt`, acrescentando `expectedAt = plannedAt + delayMinutes` em UTC e ao segundo apenas no estado `delayed`. Erros de persistência não são ocultados por uma resposta `scheduled`. Não há escritas adicionais associadas à vista efetiva, nem alterações ao modelo de dados. As listas mantêm o plano base; a vista efetiva nas listas permanece uma extensão Should. As oito interfaces NET/DIS são de leitura e não materializam previsões. O [PR #99](https://github.com/BrunoX1201/MetroIsJustABus/pull/99) introduziu o `NetworkReader`, reutilizado na NET-11. O Core expõe as quatro consultas do [OpenAPI](../../backend/contracts/openapi/core-api.yaml): `GET /v1/lines/{id}/trips?date=`, `GET /v1/stops/{id}/passages?date=`, `GET /v1/trips/{id}` e `GET /v1/schedules/{scheduleId}/trips/{serviceDate}`. O browser usa o prefixo `/api`, removido pelo proxy antes de encaminhar o pedido ao Core.



#### 2.1.1. Evidência de implementação da rede — David

#### Estado da implementação e evidência

##### Capacidades e limites da entrega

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

##### Processo SDD/TDD e revisão independente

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

##### Análise crítica: desempenho e preservação do contrato

A revisão do Miguel identificou uma seleção excessiva de candidatos à consulta por paragem: a pesquisa dos horários publicados considerava variantes inaplicáveis à data de serviço, provocando transações e locks desnecessários na resolução. A D26 acrescentou um filtro SQL pela variante de `civilDate - day_offset`, preservando o ramo de ocorrências persistidas e a resolução do plano aplicável. O caso M demonstrou cinco candidatos indevidos em Portagem ao domingo antes da correção e verificou também os serviços anteriores em Lobazes e o feriado de 8/12 (variante de dia útil).

A medição registada na [evidência D26](../evidence/sessions/2026-12-11-net-plans-stop-variants.md) utilizou o seed operacional, PostgreSQL 17.2 descartável em loopback, relógio fixo e o mesmo pedido de Portagem para 10/12/2026. Cada versão foi medida em seis pedidos sequenciais, num esquema novo; o primeiro materializou os planos e os cinco seguintes leram o estado resultante.

| Medição | Antes | Depois | Redução |
|---|---:|---:|---:|
| Queries, primeiro pedido | 5 744 | 3 042 | 47,0% |
| Latência, primeiro pedido | 999 ms | 782 ms | 21,7% |
| Queries, cinco pedidos seguintes (mediana) | 3 008 | 306 | 89,8% |
| Latência, cinco pedidos seguintes (mediana) | 372 ms | 131 ms | 64,8% |

As duas versões devolveram 304 passagens e a mesma impressão digital SHA-256 do conteúdo após excluir os UUIDs concretos gerados independentemente em cada execução. A otimização reduz trabalho redundante sem alterar o conteúdo funcional observado. A primeira consulta continua mais dispendiosa por materializar planos. Estas medições locais não estabelecem um SLO de produção, não demonstram comportamento sob carga concorrente e não são uma amostra de latência da VM. A avaliação final deve distinguir estes resultados dos ensaios de produção.

##### Contributo individual e fecho

O contributo de David Gregório compreende a análise e especificação NET e STF, a negociação do contrato partilhado da rede, a análise dos dados originais, o calendário, a persistência e seed, o catálogo público, a resolução e materialização de planos, as consultas datadas e a integração da vista efetiva DIS nos detalhes HTTP da NET. A colaboração com Miguel permitiu reutilizar o leitor NET/DIS e a função `effectiveFor()`, evitando duplicar a lógica operacional, e beneficiar de revisão independente; Bruno e Gonçalo contribuíram para a revisão de identidade, coordenação e integração. As sessões e os comandos estão documentados no [validation.md NET](../../.ai/sdd/specs/network-consultation/validation.md) e no [registo de sessões](../evidence/ai-sessions.csv). Não se atribuem como trabalho implementado as extensões STF ou os testes de integração ainda pendentes.

A evidência de entrega deve identificar o SHA instalado e a demonstração da consulta da rede na cena 1 do plano de equipa. O merge, a aprovação do CI do PR, os testes em desenvolvimento e a disponibilidade em produção são marcos distintos. A demonstração de efeitos operacionais no browser (DIS-15/16 e AC-26) e a confirmação do deploy do SHA atualizado devem ser registadas quando houver evidência verificável. Os valores de esforço humano pertencem ao CSV e não são inferidos a partir do tempo de execução dos agentes.


### 2.2. Interação síncrona — João

**Nota de corte:** texto do João transcrito do PR #115, com números históricos de `main` em `701236f`; #111, #116 e #117 foram posteriormente integrados. Os números não equivalem à versão atual nem às provas de produção.

#### Desenho: interação síncrona e decisões arquiteturais

##### Fronteira pública vs. fronteira interna

A arquitetura distribui os pedidos síncronos por uma fronteira pública atrás de *reverse proxy* e uma fronteira interna exclusiva à rede Docker, sem acesso externo direto:

- **Proxy público ([`frontend/nginx.conf`](../../frontend/nginx.conf) em contentores e [`frontend/vite.config.ts`](../../frontend/vite.config.ts) em desenvolvimento):** o browser invoca `/api/*` → `core-api`, `/api/validation/*` → `validation-service` e `/api/notifications/*` → `notification-service`, retirando cada prefixo antes de encaminhar para o Express (`/v1/...`). A separação de `/api/validation/*` (`FD-07` de [`ticket-validation`](../../.ai/sdd/specs/ticket-validation/requirements.md)) evita a colisão de prefixo entre `POST /v1/validations` (no `validation-service`) e `GET /v1/validations` (no `core-api`, `occupancy-usage`, `FR-15`).
- **Bloqueio de rotas internas e operacionais:** no [`frontend/nginx.conf`](../../frontend/nginx.conf), duas regras `location ~*` anteriores às rotas gerais respondem `404` a `/api/v1/internal` (com ou sem barra final, subcaminhos e variações de maiúsculas) e a `/api/(?:notifications/|validation/)?(?:metrics|ready|worker-health)/?# MetroIsJustABus — Relatório unificado (versão de integração)

**Estado: RASCUNHO DE INTEGRAÇÃO (4 de 5 contributos), 11/12/2026. Não submeter sem revisão da equipa.** Este documento junta as secções disponíveis na `main` de `bruno.md`, `miguel.md`, `david.md` e `goncalo.md`, organizadas segundo `Documentation/plans/2026-12-05-plano-equipa.md` §Relatório final. Mantêm-se os textos e as fotografias de estado dos autores, **que podem estar desatualizados** (por exemplo, as referências ao PR #32 como draft); a evidência mais recente deve prevalecer nas conclusões finais.

**A completar:** `joao.md` (testes e interação síncrona), ainda fora de `main` no PR #115. O conteúdo de David foi integrado nesta revisão a partir de `Documentation/report/david.md` em `main`. Os marcadores `[POR INTEGRAR]` não são resultados demonstrados. A secção de produção só pode ser fechada depois da última PR e da confirmação da versão entregue.

---

## 1. Análise de problema e requisitos (parte de perturbações e notificações)

**[David]** Introdução comum: o domínio da rede (linhas, paragens, horários recorrentes, viagens concretas), o *seed* com a rede real do Metrobus (DV-11) e as correções à M1 do lado da rede (D-Qxx). Esta parte trata só das funcionalidades `disruptions` (DIS) e `notifications` (NOT).

### 1.0. Domínio, análise de requisitos e dados — David

#### Análise do problema e dos requisitos

##### Domínio e âmbito do problema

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

##### Revisão da M1 e resolução de ambiguidades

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

##### Análise dos dados reais

O conjunto fornecido do Metrobus contém quatro ficheiros JSON (`stops.json`, `trips-DU.json`, `trips-Sab.json`, `trips-Dom.json`). A análise documentada no contrato e a validação da instalação operacional permitiram identificar os seguintes valores:

| Variante | Horários recorrentes | Passagens recorrentes |
|---|---:|---:|
| Dia útil | 459 | 7 461 |
| Sábado | 302 | 4 654 |
| Domingo | 264 | 4 047 |
| **Total** | **1 025** | **16 162** |

O catálogo compreende cinco linhas (U1, U2, U3, S1 e S2), 39 paragens, 18 percursos distintos e 412 posições de percurso. As linhas suburbanas apresentam percursos de extensão diferente. Por exemplo, dois horários S1 com partida às 07:30:00 mantêm percursos de 25 e 32 passagens. Foram identificados 12 pares de partidas simultâneas na mesma linha, variante e sentido. Assim, a hora de partida não pode ser utilizada como chave. Das 16 162 passagens, 14 873 têm segundos diferentes de zero, o que justifica manter a precisão ao segundo. Também existem horários superiores a 24:00, que exigem distinguir a data de serviço da data civil da passagem.

As fixtures isoladas D0/D1 contêm três linhas, 22 paragens, 74 posições de percurso, 18 versões recorrentes, 222 passagens recorrentes e 12 viagens concretas com 148 passagens. Permitem repetir testes com relógio controlado. A instalação operacional cria apenas o catálogo recorrente. Os identificadores de origem e o mapa UUID v7 permanecem estáveis. A repetição da instalação preserva a publicação inicial e alterações posteriores, e uma incompatibilidade é rejeitada atomicamente.



### 1.1. O que o enunciado pede

O enunciado pede três coisas que se ligam (B1, pp. 7–8):

- o pessoal regista atrasos, cancelamentos, desvios e outras perturbações, e identifica linhas, paragens, viagens ou períodos afetados (FR-6, FR-7);
- as consultas dos passageiros refletem as alterações conhecidas, incluindo quando uma perturbação muda ou acaba (FR-4, FR-8);
- os passageiros subscrevem linhas, paragens ou viagens, controlam as preferências e são avisados das alterações relevantes, **sem duplicados quando há *retries*** (FR-19, FR-20, FR-21), numa capacidade de notificação com **fronteira de aplicação independente** cuja falha não impede as consultas nem as outras funções (NFR-1, p. 8).

FR-20 é *Should*; os outros são *Must*.

### 1.2. Lacunas e como foram tratadas

A análise (prompt 1 de cada spec, revista por mim) encontrou 11 ambiguidades em DIS e 10 em NOT. As que mudaram o desenho:

| Lacuna | Decisão | Onde |
|---|---|---|
| Uma perturbação numa "viagem" afeta um dia ou todos? As viagens do *seed* derivam de um horário que se repete. | O alvo é o **horário recorrente**; o intervalo `[startsAt, min(endsAt, endedAt))` escolhe as ocorrências pela hora de partida. Uma perturbação sem fim é um alvo só, e não uma lista de datas. | DIS FD-02; discussão com o David no PR #20; ADR-0006 |
| Que alvos fazem sentido para cada tipo? O que é "encerramento"? | Atraso, cancelamento e desvio → linhas e/ou viagens; encerramento → paragens. | DIS FD-01 |
| Como se mostra uma viagem com várias perturbações? | Um só estado, o de maior precedência (`scheduled` < `delayed` < `diverted` < `cancelled`, DV-03). | DIS FD-03 |
| O que acontece quando o fim previsto passa sem ação do pessoal? | O estado é **calculado** a partir do instante (`scheduled`, `active`, `expired`, `ended`), não guardado. | DIS FD-04, FD-06 |
| Alteração e fim também precisam de identificador de operação? E alterações concorrentes? | `Idempotency-Key` nas três operações; concorrência otimista com `expectedVersion` (`409`). | DIS FD-07, DD-02, DD-03 |
| Uma subscrição de viagem é de um dia ou do horário? | Do horário recorrente, como na DIS FD-02. | NOT FD-03 |
| O serviço de notificações não chama o Core: como valida o alvo? | Não valida; guarda `targetType` + UUID. | NOT FD-02; ADR-0008 |
| Quem deixou de ser afetado por uma alteração é avisado? | Não: segue-se a DV-09 à letra (só `affected`). Decisão da equipa a 10/12. | NOT FD-06 |
| Contam as subscrições do momento do evento ou do processamento? | Do processamento (é o único estado que o serviço conhece depois de uma falha). | NOT FD-07 |
| O que fazer a um evento inválido ou com a base em baixo? | Inválido → *dead-letter*; base em baixo → *retry* sem limite. | NOT FD-10 |

### 1.3. Decisões da equipa usadas

DV-03 (precedência dos efeitos e o que guarda um desvio), DV-08 (caixa de notificações na web; entregue = notificação gravada; 4 preferências globais, uma por tipo de perturbação; email só como extra), DV-09 (eventos `disruption.registered`, `.updated`, `.ended`; destinatários pelo `affected`), DV-11 (rede real) e DV-12 (retenção) vêm de `Documentation/plans/duvidas.md`. As FD de cada spec foram confirmadas por mim como dono e pelo revisor no `review.md`.

### 1.4. O que ficou fora ou em aberto

- Uma viagem cancelada aceita validações? (DIS OQ-1, decidida pelo `ticket-validation` no PR #45: aceita; fechada na spec DIS no PR #77.)
- Representação dos efeitos nas listas de viagens por linha e por paragem (REQ-DIS-16, *Should*). Fiz a escolha sem o David (a mesma `effectiveView` por item, com `expectedAt` só em `delayed`; NET OQ-9). **[a rever: David]**
- Aviso a quem deixou de ser afetado (TASK-NOT-15, *Could*) e "marcar como lida" (*Could*).

**[David]** Rastreabilidade FR → REQ das duas specs: está nas matrizes dos `review.md` (o Bruno junta-as na secção de rastreabilidade).

---


## 2. Desenho do sistema

### 2.1. Domínio, dados, arquitetura e interfaces — David

Texto integrado de `Documentation/report/david.md` (versão de `main` em 11/12/2026):

#### Desenho: domínio e dados

##### Modelo de domínio e fronteiras

O Core é a autoridade do catálogo e dos planos da rede. A arquitetura atribui-lhe também a decisão de validação e o consumo de direitos, por chamada do serviço de validação. O serviço de notificações detém as suas subscrições e notificações numa base própria. A separação de propriedade evita escritas diretas de outros serviços na base da rede. A prova da integração do consumidor VAL pertence a NET-22.

No domínio NET, uma **linha** agrupa percursos por sentido; uma **paragem** pode integrar vários percursos; um **horário recorrente** identifica uma série de partidas de determinada variante semanal; uma **viagem concreta** corresponde ao par horário lógico/data de serviço; uma **passagem** representa a presença prevista numa paragem, por posição. A perturbação é uma sobreposição operacional, não uma revisão destrutiva da viagem. A validação utiliza o UUID da ocorrência concreta (`trips.id`), e não o UUID da revisão, preservando a relação com a mesma viagem mesmo quando o plano é revisto.

##### Modelo relacional e decisão de oito tabelas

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

##### Calendário, materialização e consistência

Os horários recorrentes guardam `local_time` e `day_offset`, permitindo representar uma hora como 24:31:04 através de 00:31:04 e um desvio de um dia. A data de serviço determina a variante semanal, enquanto uma consulta de passagens por paragem considera a data civil de Lisboa de cada instante. A conversão para UTC usa `Europe/Lisbon`: segundo DV-11, uma hora inexistente em março avança uma hora e uma hora repetida em outubro utiliza a primeira ocorrência. A ordem do percurso é dada pela posição, não por uma ordenação que altere a sequência original; a prova integrada da inversão de março permanece condicionada por OQ-11.

Para resolver um plano por horário e data, o Core procura primeiro a ocorrência persistida. Se não existir, seleciona a versão publicada aplicável por vigência e variante. Dentro da janela inclusiva de materialização cria a viagem, a revisão inicial e as passagens numa única transação; fora da janela devolve uma previsão completa em memória. Os campos `id` e `tripId` são iguais ao UUID de `trips` nas ocorrências concretas e ambos nulos nas previsões. Uma ocorrência persistida mantém a identidade e continua consultável fora da janela. Nos 12 pares de referência D0/D1, a primeira materialização reutiliza o mapa fixo de UUIDs da viagem, revisão inicial e passagens definido no contrato; nos restantes, atribui UUID v7. Esta correção foi integrada no PR #104.

O [ADR-0015](../adr/0015-transaction-scoped-coordination-for-network-schedule-writes.md), integrado no [PR #92](https://github.com/BrunoX1201/MetroIsJustABus/pull/92), define um advisory lock transacional por horário lógico. O materializador adquire o lock e relê a ocorrência numa instrução SQL separada sob `READ COMMITTED`, para observar a escrita de uma transação concorrente. A restrição de unicidade e o tratamento do conflito constituem uma proteção adicional. O lock é libertado com o commit ou rollback. O desenho prevê a utilização do mesmo protocolo pela futura publicação STF, mas a prova conjunta dessa publicação pertence a NET-22 e não é substituída pelos testes locais de materialização.

A publicação STF deve preservar o UUID concreto e acrescentar uma revisão elegível quando as condições temporais aprovadas forem satisfeitas. Desde o [PR #110](https://github.com/BrunoX1201/MetroIsJustABus/pull/110), os dois detalhes HTTP consultam `disruptionsService.effectiveFor()` sobre o plano aplicável, com a chave `scheduleId|serviceDate`. A seleção e precedência dos efeitos permanecem na DIS. A NET preserva identidade, percurso, ordem e `plannedAt`, acrescentando `expectedAt = plannedAt + delayMinutes` em UTC e ao segundo apenas no estado `delayed`. Erros de persistência não são ocultados por uma resposta `scheduled`. Não há escritas adicionais associadas à vista efetiva, nem alterações ao modelo de dados. As listas mantêm o plano base; a vista efetiva nas listas permanece uma extensão Should. As oito interfaces NET/DIS são de leitura e não materializam previsões. O [PR #99](https://github.com/BrunoX1201/MetroIsJustABus/pull/99) introduziu o `NetworkReader`, reutilizado na NET-11. O Core expõe as quatro consultas do [OpenAPI](../../backend/contracts/openapi/core-api.yaml): `GET /v1/lines/{id}/trips?date=`, `GET /v1/stops/{id}/passages?date=`, `GET /v1/trips/{id}` e `GET /v1/schedules/{scheduleId}/trips/{serviceDate}`. O browser usa o prefixo `/api`, removido pelo proxy antes de encaminhar o pedido ao Core.



#### 2.1.1. Evidência de implementação da rede — David

#### Estado da implementação e evidência

##### Capacidades e limites da entrega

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

##### Processo SDD/TDD e revisão independente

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

##### Análise crítica: desempenho e preservação do contrato

A revisão do Miguel identificou uma seleção excessiva de candidatos à consulta por paragem: a pesquisa dos horários publicados considerava variantes inaplicáveis à data de serviço, provocando transações e locks desnecessários na resolução. A D26 acrescentou um filtro SQL pela variante de `civilDate - day_offset`, preservando o ramo de ocorrências persistidas e a resolução do plano aplicável. O caso M demonstrou cinco candidatos indevidos em Portagem ao domingo antes da correção e verificou também os serviços anteriores em Lobazes e o feriado de 8/12 (variante de dia útil).

A medição registada na [evidência D26](../evidence/sessions/2026-12-11-net-plans-stop-variants.md) utilizou o seed operacional, PostgreSQL 17.2 descartável em loopback, relógio fixo e o mesmo pedido de Portagem para 10/12/2026. Cada versão foi medida em seis pedidos sequenciais, num esquema novo; o primeiro materializou os planos e os cinco seguintes leram o estado resultante.

| Medição | Antes | Depois | Redução |
|---|---:|---:|---:|
| Queries, primeiro pedido | 5 744 | 3 042 | 47,0% |
| Latência, primeiro pedido | 999 ms | 782 ms | 21,7% |
| Queries, cinco pedidos seguintes (mediana) | 3 008 | 306 | 89,8% |
| Latência, cinco pedidos seguintes (mediana) | 372 ms | 131 ms | 64,8% |

As duas versões devolveram 304 passagens e a mesma impressão digital SHA-256 do conteúdo após excluir os UUIDs concretos gerados independentemente em cada execução. A otimização reduz trabalho redundante sem alterar o conteúdo funcional observado. A primeira consulta continua mais dispendiosa por materializar planos. Estas medições locais não estabelecem um SLO de produção, não demonstram comportamento sob carga concorrente e não são uma amostra de latência da VM. A avaliação final deve distinguir estes resultados dos ensaios de produção.

##### Contributo individual e fecho

O contributo de David Gregório compreende a análise e especificação NET e STF, a negociação do contrato partilhado da rede, a análise dos dados originais, o calendário, a persistência e seed, o catálogo público, a resolução e materialização de planos, as consultas datadas e a integração da vista efetiva DIS nos detalhes HTTP da NET. A colaboração com Miguel permitiu reutilizar o leitor NET/DIS e a função `effectiveFor()`, evitando duplicar a lógica operacional, e beneficiar de revisão independente; Bruno e Gonçalo contribuíram para a revisão de identidade, coordenação e integração. As sessões e os comandos estão documentados no [validation.md NET](../../.ai/sdd/specs/network-consultation/validation.md) e no [registo de sessões](../evidence/ai-sessions.csv). Não se atribuem como trabalho implementado as extensões STF ou os testes de integração ainda pendentes.

A evidência de entrega deve identificar o SHA instalado e a demonstração da consulta da rede na cena 1 do plano de equipa. O merge, a aprovação do CI do PR, os testes em desenvolvimento e a disponibilidade em produção são marcos distintos. A demonstração de efeitos operacionais no browser (DIS-15/16 e AC-26) e a confirmação do deploy do SHA atualizado devem ser registadas quando houver evidência verificável. Os valores de esforço humano pertencem ao CSV e não são inferidos a partir do tempo de execução dos agentes.


### 2.2. Interação síncrona — João

. Estas barreiras são verificadas automaticamente em [`scripts/smoke.mjs`](../../scripts/smoke.mjs) (com exceção controlada por `SMOKE_CHECK_VALIDATION=off` e `SMOKE_CHECK_MONITORING=off` apenas durante *rollback* para imagens antigas).
- **Fronteira de autenticação e correlação (`X-Trace-Id`):**
  - Na rota pública `POST /v1/validations` (vista pelo browser como `POST /api/validation/v1/validations`), o `validation-service` exige `requireRole('staff')` (`AUTH_JWT_SECRET`, `DV-20`, [`auth-token.md`](../../backend/contracts/auth-token.md)), recusando pedidos sem token, com token inválido/expirado ou com `SERVICE_TOKEN` com `401` (`WWW-Authenticate: Bearer`) e tokens `passenger` com `403`. Segundo o [ADR-0011](../adr/0011-trace-correlation-and-blue-green-monitoring.md), a fronteira pública gera sempre um novo `X-Trace-Id` (32 hexadecimais minúsculos não nulos), ignorando qualquer valor enviado pelo cliente externo.
  - Na rota privada `POST /v1/internal/validations`, o `core-api` exige exclusivamente `requireServiceToken()` (`SERVICE_TOKEN` distinto de `AUTH_JWT_SECRET`, comparado em tempo constante, `DV-17`), adotando o `X-Trace-Id` interno apenas depois da autenticação bem-sucedida. O identificador do operador (`staffAccountId`, extraído da *claim* `sub` do JWT `staff` validado pelo `validation-service`) segue no corpo interno — exceção explicitamente documentada em [`backend/contracts/auth-token.md`](../../backend/contracts/auth-token.md) (§§5–6).

##### Chamada síncrona `validation-service → core-api` (`NFR-2` e `ADR-0001`)

Um validador necessita de decisão imediata e autoritativa antes de permitir o embarque (`D-02`, [ADR-0003](../adr/0003-http-for-requests-rabbitmq-for-events.md)). Contudo, a análise de requisitos (`E-3` em [`2026-12-05-analise-requisitos.md`](../plans/2026-12-05-analise-requisitos.md)) identificou um conflito direto entre o princípio 10 do *steering* ([`principles.md`](../../.ai/steering/principles.md)), que recomenda *retries* com *backoff* exponencial e *circuit breaker* em chamadas síncronas entre serviços, e o requisito `NFR-2` ([`Requirements.md`](../Requirements.md) §5):

- `NFR-2` proíbe o `validation-service` de repetir automaticamente com nova chave ou de aceitar validações localmente;
- limita o tempo de falha controlada a um prazo inicial de **3 s** (`≤ 3,5 s` no teste de falha);
- exige que **o primeiro pedido válido após a recuperação do `core-api` seja aceite sem reiniciar serviços** — o que um *circuit breaker* aberto bloquearia durante a janela de arrefecimento.

A decisão da equipa (`DV-05` em [`duvidas.md`](../plans/duvidas.md)) foi formalizada no **[ADR-0001](../adr/0001-validation-service-core-call.md)** como exceção explícita ao princípio 10:

1. `validation-service` executa **exatamente uma tentativa** HTTP síncrona para `POST /v1/internal/validations` com `fetch` nativo do Node 24 e `AbortSignal.timeout(CORE_TIMEOUT_MS)` (`3000 ms` por omissão, `DD-04`), **sem *retry* automático** e **sem *circuit breaker***.
2. Se o `core-api` exceder o prazo ou estiver inacessível, o `validation-service` devolve `503 Service Unavailable` em Problem Details com cabeçalho `Retry-After: 5` e **zero aceitações locais** (`A-02`).
3. Assim que o `core-api` regressa, o **1.º pedido novo** é encaminhado de imediato e aceite sem reiniciar nenhum processo.
4. Se a resposta se perdeu depois de o Core ter feito *commit*, é o **cliente de validação** quem repete o pedido com a **mesma `Idempotency-Key`**, recuperando a decisão original sem novo consumo (`FR-14`, `NFR-2`).

```mermaid
sequenceDiagram
  participant W as "Validador (staff)"
  participant P as "Nginx / Vite (/api/validation)"
  participant V as "validation-service"
  participant VDB as "PostgreSQL metro_validation"
  participant C as "core-api (/v1/internal/validations)"
  participant CDB as "PostgreSQL metro_core"

  W->>P: "POST /api/validation/v1/validations (JWT staff, Idempotency-Key K)"
  P->>V: "POST /v1/validations"
  V->>V: "requireRole('staff'), zod strict, novo X-Trace-Id, request_hash canonico"
  V->>VDB: "UPSERT validation_attempts (operation_id=K, nao-regressao de completed)"
  alt "Conflito de request_hash em metro_validation"
    V-->>W: "409 idempotency-key-reused (sem chamar Core)"
  else "Hash valido"
    V->>C: "1 tentativa HTTP (SERVICE_TOKEN, K, X-Trace-Id, timeout 3000 ms)"
    alt "Core inacessivel ou timeout > 3 s"
      V->>VDB: "UPDATE status = core_timeout / core_unavailable (se <> completed)"
      V-->>W: "503 Service Unavailable + Retry-After (<= 3,5 s, 0 aceitacoes)"
    else "Core responde"
      C->>CDB: "BEGIN ACID (ordem FD-03: idempotencia -> trips -> anti-passback -> consumeForValidation -> ticket_validations + trip_occupancy + audit.record) COMMIT"
      C-->>V: "200 (accepted/rejected) ou 401/404/409/500"
      V->>VDB: "UPDATE status = completed / rejected_request / core_error (se <> completed)"
      V-->>W: "Propaga resposta, X-Trace-Id e Idempotency-Replayed (se replay)"
    end
  end
```

##### Separação de bases de dados e autoridade única no Core (`ADR-0004`)

O **[ADR-0004](../adr/0004-private-data-and-validation-authority.md)** estabelece propriedade exclusiva de dados por serviço (princípio 1): `metro_validation` pertence ao `validation-service` e guarda apenas estado técnico e de correlação (`validation_attempts`, sem chaves estrangeiras para `metro_core` nem saldos de títulos); `metro_core` pertence ao `core-api`, que detém a autoridade exclusiva sobre rede, bilhetes, validações, auditoria e ocupação.

Toda a decisão de negócio executa numa **única transação ACID** no `core-api` segundo a ordem determinística **`FD-03`** ([`ticket-validation/requirements.md`](../../.ai/sdd/specs/ticket-validation/requirements.md) §5.2, [`ticket-validation/design.md`](../../.ai/sdd/specs/ticket-validation/design.md) §5):

1. **Idempotência primeiro:** pesquisa `operation_id` em `ticket_validations`; se existir com o mesmo `request_hash`, devolve `200` com `response_body` original e `Idempotency-Replayed: true`; se o *hash* divergir, devolve `409 idempotency-key-reused`.
2. **Existência da viagem concreta:** verifica `trips.id` através do módulo `network` usando o cliente da transação `tx` (sem SQL direto sobre `trips` no módulo `validations`); se não existir, faz `ROLLBACK` e responde `404 trip-not-found` sem gravar validação.
3. **Anti-passback por viagem (`DV-01`, `DD-02`):** adquire `pg_advisory_xact_lock(hashtextextended(ticket_id::text || ':' || trip_id::text, 0))` e verifica se já existe uma validação `accepted` para `(ticket_id, trip_id)` (garantido também em BD pelo índice único parcial `uq_ticket_validations_accepted_trip ON ticket_validations (ticket_id, trip_id) WHERE outcome = 'accepted'`). Se já existir, grava `ticket_validations` com `outcome = 'rejected'` e `reason = 'already-validated-on-trip'`, chama `audit.record(tx, ...)` e devolve `200` (`ticket: null`) sem chamar `consumeForValidation`.
4. **Consumo atómico, ocupação e auditoria:** invoca `ticketsService.consumeForValidation(tx, ticketId, coreNow)` ([`tickets.md`](../../backend/contracts/tickets.md) §3, relógio UTC do Core `DV-02`, com `SELECT … FOR UPDATE` sobre `tickets`).
   - Se `accepted`: insere `ticket_validations`, incrementa `trip_occupancy` por *upsert* atómico (`accepted_validations + 1`, `FD-08`, `DD-05`, `DV-04`) e regista a auditoria com `audit.record(tx, { actorId: staffAccountId, action: 'validation.record', entity: 'ticket_validation', entityId: validationId, after })` (`FD-09`).
   - Se `rejected` (`ticket-not-found`, `ticket-exhausted`, `ticket-expired`): insere `ticket_validations` (`ticket: null`) e chama `audit.record(tx, ...)` sem alterar o bilhete nem `trip_occupancy`.

Duas escolhas adicionais protegem a integridade e evitam *deadlocks*:

- **`FD-04` (`DV-12`):** na migração [`1797015306000_ticket-validations-and-occupancy.sql`](../../backend/core-api/migrations/1797015306000_ticket-validations-and-occupancy.sql), `ticket_validations.trip_id` tem FK para `trips(id)` (`ON DELETE NO ACTION`), mas `ticket_id` não tem FK rígida para `tickets(id)` para permitir persistir recusas `ticket-not-found` no histórico permanente.
- **Ordem fixa de bloqueios e consistência de conta `staff`:** os bloqueios seguem sempre `advisory(ticketId, tripId)` → `tickets(ticketId)` → `trip_occupancy(tripId)` (`DD-02`). Se `staffAccountId` não existir em `accounts`, a FK `audit_log.actor_id → accounts(id)` falha (`FD-12` de `accounts-access`), revertendo a transação inteira e devolvendo `401 unauthenticated`. Em falha interna de BD, toda a transação reverte e responde `500` Problem Details genérico.
- **Prazos de BD:** o *pool* do `validation-service` ([`backend/validation-service/src/infra/db.ts`](../../backend/validation-service/src/infra/db.ts)) usa `connectionTimeoutMillis: 1000` e `statement_timeout: 2000` (`query_timeout: 3000`); no `core-api` ([`backend/core-api/src/infra/db.ts`](../../backend/core-api/src/infra/db.ts)), o *pool* partilhado mantém `2000 ms` / `5000 ms` (verificado por `db.test.ts` para `TASK-TP-11`), enquanto a implementação de `TASK-VAL-05` (no PR #111) aplica `set_config('statement_timeout', '1500ms', true)` no âmbito exclusivo da transação de validação, mantendo o corte duro dos 3 s no `AbortSignal.timeout(CORE_TIMEOUT_MS)` do `validation-service` (`design.md` §7).

##### Idempotência ligada ao *payload* (`ADR-0009`), validador simulado (`ADR-0007`) e *default-deny* (`ADR-0012`)

Três ADRs transversais fecham o modelo síncrono:

| ADR | Regra aplicada na validação e ocupação | Consequência prática verificável |
|---|---|---|
| **[ADR-0009](../adr/0009-payload-bound-idempotency-keys-with-unique-constraints.md)** | `Idempotency-Key` (`8–128` carateres de `[A-Za-z0-9_-]`) ligada a `request_hash` SHA-256 canónico e imposta por restrição `UNIQUE` em BD na transação do efeito. | Em `ticket-validation` (`FD-05`, `R-08`), o âmbito é global (`operation_id UNIQUE`) porque a chave atravessa serviços, e o *hash* cobre `{ clientTime, staffAccountId, ticketId, tripId, validatorId }` com UUIDs em minúsculas e `clientTime` normalizado via `toISOString()`. A inclusão de `staffAccountId` impede que outro operador reutilize a chave (`409 idempotency-key-reused`). Em `metro_core`, `response_body jsonb` (`DD-01`) garante *replay* exato do *snapshot* original mesmo depois de um passe sofrer novas validações ou expirar. Em `metro_validation`, [`1797015306000_validation-attempts.sql`](../../backend/validation-service/migrations/1797015306000_validation-attempts.sql) aplica a regra de **não-regressão (`DD-03`, `R-03`)**: uma operação `completed` nunca regride de estado em repetições, `409`, `500` (`core_error`) ou `503` (atualiza apenas `attempt_count`, `last_trace_id` e `updated_at`), mantém o `request_hash` ligado após `404` e encaminha sempre repetições válidas ao Core (sem *cache* autoritativa local). |
| **[ADR-0007](../adr/0007-simulated-payment-and-validators.md)** | Sem *gateway* de pagamento nem torniquetes físicos; o validador é qualquer cliente HTTP autenticado como `staff`, sempre *online* (`A-02`). | `validatorId` é validado pelo esquema (`1–64` `[A-Za-z0-9_:-]`, `FD-06`) sem registo de dispositivos; a página web **Validador** (`REQ-VAL-13`, `TASK-VAL-11`) simula o terminal com botão *"Repetir mesma operação"* reutilizando a mesma `Idempotency-Key` e `clientTime` (incluindo após `503`), gerando nova chave ao alterar campos do formulário (`R-11`). |
| **[ADR-0012](../adr/0012-default-deny-routing-and-shared-problem-details.md)** | Registo de rotas exclusivamente via `createRouter()` (`@metro/shared/auth`) com recusa por omissão (`denyAll` → `401`/`403`) + regra ESLint `no-restricted-syntax`; erros unificados via `configureProblem({ publicPathPrefix })` + `sendProblem` (`@metro/shared/problem`). | Todas as rotas de `core-api` (prefixo `/api`), `validation-service` (`/api/validation`, já aplicado em [`backend/validation-service/src/app.ts`](../../backend/validation-service/src/app.ts)) e `notification-service` (`/api/notifications`) têm marcador explícito (`requireRole`, `optionalAuth`, `publicRoute`, `requireServiceToken`) e emitem `application/problem+json` com `instance` coerente (e sem prefixo em `/v1/internal/*`). |

##### Desenho de `ticket-validation` e `occupancy-usage`

- **`ticket-validation` (`FR-12`, `FR-13`, `FR-14`, `NFR-2`, `NFR-4`):**
  - Distingue decisões de negócio (`200 OK` com `outcome: "accepted" | "rejected"`, `reason` no domínio fechado `already-validated-on-trip | ticket-not-found | ticket-exhausted | ticket-expired` e `ticket: null` quando recusada, `FD-01`) de erros de protocolo/infraestrutura (`400`, `401`, `403`, `404 trip-not-found`, `409`, `500`, `503 + Retry-After` em Problem Details).
  - Não bloqueia validações por capacidade cheia (sem registo de saídas, a ocupação é estimativa, `A-03`), por janela horária da viagem nem por perturbações ativas (`FD-02`, fechando `OQ-1` em coordenação com `disruptions`).
  - Contratos OpenAPI 3.1 integrados em [`backend/contracts/openapi/validation-service.yaml`](../../backend/contracts/openapi/validation-service.yaml) e [`backend/contracts/openapi/core-api.yaml`](../../backend/contracts/openapi/core-api.yaml), acompanhados de cinco esquemas JSON draft 2020-12 em `backend/contracts/openapi/schemas/ticket-validation/` (PR #97, `292427b`).
- **`occupancy-usage` (`FR-15`, `FR-16`, `FR-17`):**
  - Camada exclusivamente de leitura sobre `metro_core` (sem duplicar tabelas nem alterar o esquema de rede), adicionando apenas o índice *expand-only* `idx_ticket_validations_validated_at (validated_at DESC, id DESC)` (`DD-03`, compatível com [ADR-0010](../adr/0010-production-migrations-blue-green.md)).
  - **Capacidade padrão e cálculo exato (`FD-01`, `FD-02`, `DD-04`):** `DEFAULT_TRIP_CAPACITY` por omissão igual a **`50`** (inteiro decimal estrito `/^\d+$/` em `1..2147483647`, vazio/espaços → `50`, *fail-fast* com `ConfigError` e código de saída `1` se inválido). O nível de ocupação em [`occupancy.service.ts`](../../backend/core-api/src/modules/occupancy/occupancy.service.ts) (`computeOccupancyLevel`) usa **aritmética inteira exata sem arredondamento e sem *clamp* acima de 100%**:
    - `acceptedValidations * 100 < 50 * capacity` → `"low"` (`< 50%`);
    - `50 * capacity <= acceptedValidations * 100 <= 85 * capacity` → `"medium"` (`50%..85%` inclusivo);
    - `acceptedValidations * 100 > 85 * capacity` → `"high"` (`> 85%`, incluindo contagens acima de `capacity`).
    O limite superior `2147483647` garante que `85 * capacity` permanece abaixo de `2^53`, preservando exatidão inteira em JavaScript.
  - **Visibilidade por perfil (`GET /v1/trips/{id}/occupancy`, `optionalAuth()`):** valida `:id` como UUID **v7** (`400 invalid-id`, decisão `R-12` alinhada com `NET`), devolve `404 trip-not-found` para viagem inexistente, trata ausência de linha em `trip_occupancy` como `0/50/low` sem escrever na BD (`FD-03`) e projeta no backend `{ level }` para visitantes/`passenger` vs. `{ acceptedValidations, capacity, level }` para `staff` (`FD-04`).
  - **Histórico de validações (`GET /v1/validations`, `requireRole('staff')`):** leitura pura sem escrita em `audit_log` (`FD-05`, redação de `auth-token.md` §1 alinhada em `TASK-OCC-02`), filtros `ticketId`/`tripId` (`z.uuid()`) e `outcome`, validação `zod` estrita (rejeita `offset`, vazios, repetidos e desconhecidos com `400 invalid-request`) e paginação *keyset* (`DD-02`, `R-02`) com precisão de microssegundos via `to_char(validated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`, cursor `base64url` validado por `/^[A-Za-z0-9_-]+$/`, **vinculado aos filtros ativos** e `LIMIT (limit + 1)`.
  - **Desvio temporário aprovado em `main` ([PR #109](https://github.com/BrunoX1201/MetroIsJustABus/pull/109)):** para integrar as leituras de `OCC-04/05` sem colidir com o módulo `validations` em curso no PR #111, as leituras ficaram temporariamente em [`backend/core-api/src/modules/occupancy/occupancy.repository.ts`](../../backend/core-api/src/modules/occupancy/occupancy.repository.ts) (marcadas com `shortcut:`) e a existência da viagem usa `readPersistedPlan` da rede, com seguimento previsto para convergir com `modules/validations` após merge da `VAL-05`.

---



#### 2.3.3. Interação assíncrona — Miguel

#### 2.3.1. Porque há uma interação assíncrona e onde

O enunciado pede comunicação síncrona **e** assíncrona, justificadas (pp. 8–9). Usamos HTTP/JSON quando quem chama precisa da resposta para continuar (a web, a validação → Core) e eventos em RabbitMQ quando outros componentes reagem a uma mudança sem que o produtor espere por eles (**ADR-0003**). No sistema, a interação assíncrona é uma só: o **Core publica as mudanças de perturbações e o `notification-service` consome-as**. O Core nunca chama o serviço de notificações, e este nunca chama o Core (**ADR-0008**).

```mermaid
sequenceDiagram
  participant W as Web (pessoal)
  participant C as core-api
  participant DB as metro_core
  participant X as RabbitMQ metro.events
  participant N as notification-service
  participant NDB as metro_notifications
  W->>C: POST /v1/disruptions (Idempotency-Key)
  C->>DB: BEGIN; perturbação + auditoria + outbox_events; COMMIT
  C-->>W: 201 (não espera pelas notificações)
  loop relay (1 s)
    C->>DB: SELECT … FOR UPDATE SKIP LOCKED
    C->>X: publish (confirm), routing key = eventType
    C->>DB: published_at = now()
  end
  X->>N: mensagem (prefetch 1)
  N->>NDB: BEGIN; lock por disruptionId; dedup; versão; notificações; processed_events; COMMIT
  N->>X: ack
```

#### 2.3.2. *Outbox* transacional (ADR-0005)

Escrever na base e publicar no RabbitMQ são dois sistemas. Publicar antes do *commit* pode anunciar uma mudança que depois é desfeita; publicar depois perde o evento se o processo parar entre os dois passos. Por isso:

- o evento é escrito na tabela `outbox_events` **na mesma transação** que a perturbação e a sua linha de auditoria;
- um *relay* dentro do `core-api` lê as linhas pendentes com `FOR UPDATE SKIP LOCKED`, publica num canal com *publisher confirms* e só marca `published_at` depois da confirmação;
- a entrega é **pelo menos uma vez**: pode haver duplicados, nunca perdas nem eventos "fantasma".

Alternativas rejeitadas: publicar depois do *commit* (perde eventos, NFR-4), publicar dentro da transação (eventos de mudanças desfeitas), 2PC (o RabbitMQ não entra em XA), CDC com Debezium (infraestrutura nova), *relay* como serviço à parte (mais uma imagem e um job sem volume que o justifique), `LISTEN/NOTIFY` (perde notificações sem ouvinte, continua a precisar da tabela).

Com o blue-green simultâneo do PR #48, as duas cores do `core-api` ficavam a correr. O `SKIP LOCKED` evita que publiquem a mesma linha, mas não evita que uma versão antiga continue a tratar eventos novos. O **ADR-0014** (Gonçalo) resolve isso: o trabalho em segundo plano corre só numa cor, com `WORKERS=on|off`. Em produção está `off` até haver contentores de *worker* e a passagem entre cores no *script* de deploy.

#### 2.3.3. RabbitMQ e o contrato do evento

- Um *exchange* durável do tipo *topic*, `metro.events`; *routing key* = `eventType`; mensagens persistentes com `messageId = eventId`.
- Envelope comum (`conventions.md`): `eventId` (UUID v7), `eventType`, `schemaVersion`, `occurredAt` (UTC), `producer`, `correlationId`, `payload`.
- Um JSON Schema por tipo e versão em `backend/contracts/events/` (contratos primeiro, princípio 4), com exemplos que os testes validam.
- O `payload` traz `affected` **já expandido** (`lineIds`, `stopIds`, `tripIds`), para o consumidor encontrar subscrições sem perguntar nada ao Core, e etiquetas de apresentação (código da linha, nome da paragem, hora e destino da viagem) para escrever o texto da notificação. O custo aceite é que as etiquetas podem ficar desatualizadas se a rede mudar depois do evento.
- O desvio de uma linha só afeta as viagens que passam por uma paragem não servida (R-05, PR #35).

#### 2.3.4. Consumidor tolerante e idempotente

O contrato é estrito para o produtor e tolerante para o consumidor:

- **Produtor:** os eventos são verificados contra o schema estrito (`additionalProperties: false`) nos testes, com `ajv` só como *devDependency*; não há validação em *runtime* no produtor (DD-09 de DIS).
- **Consumidor:** valida com `zod` **não estrito**, que espelha o schema v1 e descarta campos desconhecidos a qualquer nível. Um produtor mais recente pode acrescentar campos sem partir o consumidor. O contrato tem um exemplo com campos a mais (`extra-field`) que o consumidor tem de aceitar. Um evento que não cumpre o schema, com `eventType` desconhecido ou `schemaVersion` ≠ 1 vai para a *dead-letter queue* sem *requeue*.
- **Idempotência:** numa só transação, o consumidor obtém um *advisory lock* por `disruptionId`, verifica se o `eventId` já está em `processed_events`, compara a versão com a última processada dessa perturbação (a ordem não é garantida; versões antigas ou iguais são descartadas), grava as notificações com `ON CONFLICT (event_id, passenger_id) DO NOTHING` e grava o `eventId`. Só depois faz *ack*. Um evento reentregue não cria segunda notificação (FR-21).
- **Erros:** base indisponível → *rollback*, espera com *backoff* (1 s a 30 s) e *nack* com *requeue*, sem limite; outro erro → até 5 tentativas, depois *dead-letter*. O contador de tentativas está em memória, por isso o limite é por execução do processo (limitação aceite na DD-05 de NOT).

#### 2.3.5. NFR-1: a notificação fora do caminho crítico (ADR-0008)

O `notification-service` é uma aplicação à parte, com base própria (`metro_notifications`). Nenhuma consulta, validação ou operação de perturbação espera por ele:

- se o `notification-service` parar, o Core continua a registar perturbações (o *outbox* guarda os eventos e a fila durável guarda as mensagens) e a web continua a mostrar rede, horários e bilhetes; só as páginas de subscrições e da caixa mostram erro;
- se o RabbitMQ parar, o registo continua a funcionar e os eventos saem quando ele voltar (AC-23 de DIS);
- quando o serviço volta, consome a fila e cria **uma** notificação por passageiro e evento.

É a cena 5 da demo (parar o `notification-service` → o resto continua → repor → a notificação chega).

#### 2.3.6. Decisões de arquitetura

| ADR | Decisão | Autor |
|---|---|---|
| 0003 | HTTP/JSON para pedidos com resposta; RabbitMQ para eventos | Miguel |
| 0005 | *Outbox* transacional no Core; consumidores idempotentes | Miguel |
| 0008 | Notificações fora do caminho crítico; sem chamadas síncronas entre Core e notificações | Miguel |
| 0014 | Um só conjunto ativo de *workers* no blue-green simultâneo (`WORKERS=on|off`) | Gonçalo; aceite por mim no PR #56 |

Os três primeiros foram redigidos por um agente a partir das decisões da M1 (D-02, D-04, D-07), revistos por mim e aceites pela equipa no PR #33.

#### 2.3.7. Estado da implementação

Conferido a 11/12 às 07:20 UTC: `origin/main` em `6b4350f` (merge do PR #72). Produção: o último *deploy* com sucesso é o de `846e59b` (10/12, 02:36 UTC); o job `deploy-production` do run 48709329981 (`6b4350f`) estava `pending` desde as 04:09 UTC à espera do *runner* `metro-prod`, e os runs de `ce2d32e`, `91724f0`, `cf9f974` e `d3c722f` foram cancelados por serem substituídos pelo seguinte. As imagens `sha-6b4350f` foram publicadas e verificadas, e passaram em `deploy-development` e `system-tests-development` no mesmo run.

| Peça | Estado a 11/12 | Evidência |
|---|---|---|
| `@metro/shared/events` (envelope, `publish`, `consume`) | Em `main`; ainda não em produção | PR #68 (`ce2d32e`) |
| `notification-service` (subscrições, preferências, caixa, consumidor) | Em `main`; ainda não em produção; quando entrar, consumidor desligado (`WORKERS: "off"` em `deploy/prod/app.compose.yaml`, ADR-0014) | PR #69 (`91724f0`); `notifications/validation.md` |
| Passo `migrate` do `notification-service` no `deploy-production.sh` | Em `main` (feito pelo Bruno no TASK-TP-13) | PR #70 (`b4a0ffe`) |
| Contrato OpenAPI de NOT (TASK-NOT-02) | PR aberto, aprovado pelo Bruno (08:14 UTC) | PR #75 (`2e6501b`) |
| Contrato OpenAPI de DIS (TASK-DIS-02) e vista efetiva (TASK-DIS-08) | Incluídos no PR #76 (sem PR próprio) | PR #76; branches `docs/disruptions-openapi`, `feat/disruptions-effective-view` |
| Tabelas, registo, *outbox* e *relay* de DIS (TASK-DIS-05..07, 09..11) | PR aberto, aprovado pelo Bruno (08:14 UTC); R-21..R-24 aprovados por mim (R-21 e R-24(a) a rever pelo David) | PR #76 (`520cbde`) |
| Testes AC-27..34, 36, 37 e TASK-DIS-12..19 | Por fazer (em curso noutra sessão a 11/12) | — |
| Páginas web de notificações (TASK-NOT-12) | PR aberto, aprovado pelo Bruno; sem verificação no browser | PR #78 (depende do #75) |
| Teste de sistema de NFR-1 (TASK-NOT-13, `scripts/e2e/`) | Não existe | — |
| Contentores de *worker* e passagem entre cores (ADR-0014) | Por integrar | PR #65 (aberto) |
| Fecho de OQ-1, OQ-3 e TASK-DIS-03; salvaguarda de vigência (DD-14) | PR aberto, aprovado pelo Bruno; DD-14 a rever pelo David | PR #77 |

Estado dos PRs atualizado às 08:34 UTC (o resto da tabela é das 07:20).

**Limite da demonstração:** o `core-api` arranca sem leitor de rede (`createApp({ pool })` usa sempre o `networkNotAvailable`), por isso qualquer registo de perturbação dá `422` em todos os ambientes em execução, incluindo dev e `npm run dev` (R-21 de DIS), e em produção o *relay* e o consumidor estão desligados (`WORKERS: "off"`) até ao PR #65. Sem `GET /v1/lines` e `/v1/stops` em `main`, a página de alertas também não consegue subscrever linhas. O fluxo perturbação → evento → notificação só se demonstra nos testes de aceitação (rede em memória, PostgreSQL e RabbitMQ reais), até o módulo de rede implementar o `NetworkReader`.

---

## 3. Rastreabilidade e teste por requisito — Bruno

### 3.1. Como se lê a cadeia

Cada requisito do projeto (`Documentation/Requirements.md`) tem **uma** funcionalidade dona (`.ai/sdd/INDEX.md`). Dentro da pasta da funcionalidade, a cadeia usa sempre os mesmos IDs:

`FR/NFR` → `REQ-<sigla>-nn` (`requirements.md`) → `AC-nn` (`requirements.md`) → `TASK-<sigla>-nn` (`tasks.md`) → teste com o ID do AC no título (`should … when … (AC-nn)`) → linha do `validation.md` com o comando e o resultado → PR revisto por outro membro → merge commit → *pipeline* em `main` (imagens, `deploy-development`, testes de sistema, produção).

As tabelas completas, AC a AC, estão em `.ai/sdd/specs/<funcionalidade>/validation.md` ("Âmbito e rastreabilidade"); as matrizes REQ → AC da revisão estão nos `review.md`. Aqui resume-se ao nível do requisito do projeto.

### 3.2. `ticket-purchase` (TP): FR-9 (catálogo para o passageiro), FR-10, FR-11; NFR-3 (compra), NFR-7

| FR/NFR | REQ | AC / testes | Tarefas | PR (merge) |
|---|---|---|---|---|
| FR-9 (consulta do catálogo) | REQ-TP-01 | AC-01 (`ticket-purchase.acceptance.test.ts`); `503` do catálogo (`tickets.routes.test.ts`) | TP-02, TP-04, TP-07 | #40 (`846e59b`), #43 (`ab006cf`), #61 (`f540dc7`) |
| FR-10 (compra) | REQ-TP-02, REQ-TP-12 | AC-02, AC-16; paginação da carteira (teste `(TASK-TP-09)`) | TP-08, TP-09 | #66 (`d95f379`) |
| FR-11 (idempotência da compra) | REQ-TP-04, REQ-TP-05 | AC-03, AC-04, AC-05, AC-07, AC-13, AC-14; 3 testes `PR #66` (corrida chave × fim de venda, UUID em maiúsculas) | TP-05, TP-08 | #44 (`9c0b9ca`), #66 |
| NFR-3 (compra), NFR-4 | REQ-TP-06, REQ-TP-09 | AC-06 (20/20 execuções seguidas); AC-12 (`503` + `Retry-After`, depois a mesma chave conclui uma vez) | TP-08, TP-10, TP-11 | #66, #71 (`d3c722f`) |
| NFR-7 (versão do catálogo) | REQ-TP-03 | AC-11 (o bilhete fica na versão 1 a 200 cêntimos; compra nova na versão 2 a 250) | TP-04, TP-12 | #43, #71 |
| FR-18 (carteira só do próprio) | REQ-TP-07 | AC-10 (detalhe de bilhete alheio → `404`) | TP-09 | #66 |
| — (convenções: `401`/`403`, Problem Details) | REQ-TP-08 | AC-08, AC-09, AC-15 | TP-06, TP-08 | #61, #66 |
| FR-23, NFR-5, NFR-6 (registo sem eliminação) | REQ-TP-10 | parcial: testes da migração (`ticketing.migration.test.ts`); a linha de log não tem teste | TP-04, TP-08 | #43, #66 |
| FR-13 (função usada pela validação) | REQ-TP-13 | AC-17, AC-18 (com `FOR UPDATE`, 20/20; sem `FOR UPDATE`, falha 5/5) | TP-16 | #66 |
| Aplicação web (S-3) | REQ-TP-11 | `ticketsApi.test.ts` (8 casos); demonstração manual da resposta perdida no browser | TP-14 | #72 (`6b4350f`) |
| Plataforma (DD-04, DD-06, ADR-0010) | — | `migrate.test.ts`; `smoke.mjs` com `GET /api/v1/ticket-types` = `200` | TP-03, TP-13 | #42 (`f6c14f0`), #70 (`cf9f974`) |

Tarefas sem PR de código: TP-01 (decisões humanas, PR #21) e TP-15 (evidência, PR #71). Os contratos vêm antes: `tickets.md` (PR #26) e o OpenAPI (#40).

O REQ-TP-10 não tem AC próprio e está **parcialmente coberto**: os testes da migração provam o registo sem eliminação e as restrições da tabela; a linha de log da compra não tem teste automático.

### 3.3. `accounts-access` (ACC): FR-18; NFR-5; FR-22 (base)

| FR/NFR | REQ | AC / testes | Tarefas | PR (merge) |
|---|---|---|---|---|
| FR-18 (registo) | REQ-ACC-01 | AC-01..AC-04 (`accounts.acceptance.test.ts`); restrições da migração (`accounts.migration.test.ts`) | ACC-02, ACC-06, ACC-07, ACC-09 | #63 (`4630850`), #60 (`c094efa`) |
| FR-18 (login) | REQ-ACC-03 | AC-06, AC-07; FD-06 (`accounts.service.test.ts`, *hash* fictício) | ACC-07, ACC-08, ACC-09 | #63 |
| FR-18 (só os próprios dados) | REQ-ACC-04 | AC-09, AC-10; AC-11 com tokens do login real contra a carteira (`accounts.wallet.acceptance.test.ts`) | ACC-09, ACC-12 | #63, #71 |
| FR-18 (web) | REQ-ACC-12 | AC-23: `apiFetch.test.ts` (8 casos, incluindo o teste do Miguel da sessão expirada) e demonstração manual | ACC-13 | #72 |
| NFR-5 (passwords) | REQ-ACC-02 | AC-05; `password.test.ts` (5 testes) | ACC-08 | #63 |
| NFR-5 (autorização no backend) | REQ-ACC-05 | AC-12..AC-16 (`backend/shared/src/auth.test.ts`) | ACC-03, ACC-04 | #59 (`3218140`) |
| NFR-5 (recusa por omissão, ADR-0012) | REQ-ACC-06 | AC-17; DD-03 (`router.use` com função); regra do ESLint verificada com ficheiros temporários | ACC-03, ACC-04, ACC-16 | #57 (`b854d89`), #59 |
| NFR-5 (pessoal só por script) | REQ-ACC-07 | AC-08 (`create-staff.integration.test.ts`) | ACC-11 | #63 |
| NFR-5 (configuração dos segredos) | REQ-ACC-09 | AC-19 (`auth.test.ts` e `index.test.ts`, 4 casos); DD-04 (`auth.unconfigured.test.ts`) | ACC-03, ACC-04, ACC-05 | #59, #63 |
| NFR-5 (sem segredos em logs, repositório e imagens) | REQ-ACC-10 | AC-20 (logs); AC-21 (comandos de `design.md` §8 sobre o repositório e as 3 imagens) | ACC-09, ACC-14 | #63, #71 |
| — (convenções: `503`) | REQ-ACC-11 | AC-22 | ACC-09 | #63 |
| FR-22 (base: `audit_log`) | REQ-ACC-08 | AC-18 (rollback não deixa linha), AC-24 (*append-only*) (`audit.integration.test.ts`) | ACC-06, ACC-10 | #60 |

Tarefas sem PR de código: ACC-01 (confirmação das FD/DD pelo João, **por fazer**), ACC-15 (evidência, PR #71), ACC-17 (ADR-0013, PR #62 `1e9a8d1`). O contrato `auth-token.md` entrou no PR #25, a spec no #49 (`a354cbf`) e o ADR-0012 no #57.

### 3.4. Do merge à produção

- O PR #72 (`6b4350f`), o último de ACC e TP, correu o *pipeline* em `main` (run `48709329981`): `source-checks` (com os testes de integração contra PostgreSQL, `TEST_DATABASE_URL` no job), `container-smoke`, publicação e verificação das quatro imagens, `deploy-development` e `system-tests-development` com sucesso. O `deploy-production` desse run não chegou a correr.
- **Produção:** o último `deploy-production` com sucesso é o do run `48752900697`, sobre `90cb19e` (merge do PR #79), concluído às 09:40 UTC de 11/12. `6b4350f` é antecessor de `90cb19e`, por isso **o código de ACC e TP está em produção** nessa versão.
- O `deploy-production` corre no *environment* `production`, que exige a aprovação manual de um membro, e tem `concurrency: production`: cada merge em `main` cria um deploy que fica à espera e substitui o que estava em fila, que aparece como cancelado. Por isso, nos runs de 11/12, todos os *jobs* até `system-tests-development` passaram e o `deploy-production` aparece cancelado, à espera ou em fila. Às 14:22 UTC, o run do `02bc518` esperava aprovação e o do `35864f6` estava em fila. O SHA servido na entrega está na secção de CI/CD e *deployment* (Gonçalo).

### 3.5. O que não fecha a cadeia

- **ACC-01:** as FD-01..12 e DD-01..10 de `accounts-access` ainda não têm a confirmação do João em `review.md`. O código avançou antes, por decisão do Bruno a 10/12 (prazo), registada no `validation.md`.
- **Testes escritos depois do código:** AC-06 (20 execuções), AC-11 e AC-12 de TP e AC-11 de ACC passaram à primeira, porque o código já existia. A prova de que detetam regressões é a contraprova com o código partido de propósito, e não um vermelho antes da implementação.
- **Verificações manuais:** AC-23 (sessão da web) e a resposta perdida da TP-14 foram demonstradas no browser, sem teste E2E (o Playwright continua *Planned*). O AC-21 correu sobre imagens construídas localmente, não sobre as publicadas pelo CI.
- O `tasks.md` de TP ainda descreve a TP-06 com `requirePassenger`; a mudança para `requireRole('passenger')` está nos "Seguimentos" de `accounts-access/tasks.md` e no `validation.md` de TP.

---

## 4. Processo com IA e agentes — Bruno

Esta é a parte comum da secção; cada membro descreve as suas sessões (a do Miguel está no `miguel.md`, §3). Os exemplos daqui são das funcionalidades do Bruno.

### 4.1. De onde partimos: a tentativa sem spec (PRs #3 a #13)

A 5/12, o Gonçalo pediu ao Codex que implementasse o sistema todo de uma vez, sem planeamento. O resultado foi uma pilha de onze branches `feat-*`: PRs #3 a #13, abertos entre as 15:13 e as 20:16 UTC, sem nenhum comentário. Sem spec nem revisão, e com 4 542 linhas acrescentadas (segundo o GitHub) que não deu para rever, o resultado não serviu: a equipa fechou os onze sem merge a 6/12, às 12:29 UTC (`2026-12-05-plano-equipa.md`). Ficaram só as respostas a algumas questões em aberto, guardadas como sugestões na secção 4.1 de `2026-12-05-analise-requisitos.md`. Esta sessão não tem linha no `ai-sessions.csv`, por isso não entra nos números da §3.

Só depois o Gonçalo, como o resto da equipa, passou a trabalhar pouco a pouco: uma funcionalidade de cada vez, com spec, e uma tarefa por PR.

Foi este contraste que levou ao fluxo SDD por funcionalidade, adotado no plano da equipa de 5/12.

### 4.2. O fluxo SDD que se seguiu

O fluxo está em `.ai/sdd/INDEX.md` e no guia `Documentation/plans/2026-12-05-fluxo-spec-agente.md`. Nas duas funcionalidades do Bruno correu assim:

| Passo | O que acontece | Quem decide | Exemplo (ACC) | Exemplo (TP) |
|---|---|---|---|---|
| 1. Análise | O agente lê o enunciado, os requisitos e o *steering* e faz perguntas ao dono | Dono | 10 perguntas, as 10 recomendações aceites pelo Bruno (`S-20261210-06`) | spec do PL6 (`S-20261124-01`, PR #1) |
| 2. Spec | `requirements.md`, `design.md`, `tasks.md` | Dono | REQ-ACC-01..12, AC-01..24, TASK-ACC-01..17 | REQ-TP-01..13, AC-01..18, TASK-TP-01..16 |
| 3. Revisão independente | Outra sessão, sem o contexto da que escreveu, produz `review.md` | Dono aceita ou rejeita cada *finding* | 17 *findings*, todos aceites (`S-20261210-07`), mais R-18..R-21 da revisão humana dos PRs #49 e #57 | revisão do Gonçalo com Codex (`S-20261205-01`) |
| 4. Decisões | FD/DD confirmadas, ADR para o que é arquitetura (princípio 21) | Equipa / revisor | ADR-0012 (#57) e ADR-0013 (#62); FD/DD ainda por confirmar pelo João (ACC-01) | TP-01 (#21); ADR-0009 e ADR-0007 (#62) |
| 5. Testes primeiro | Testes dos AC escritos e corridos; têm de falhar **por asserção** | Dono aprova os testes | ACC-03: 12 de 12 a falhar por `AssertionError` | TP-05: 14 testes propostos e aprovados antes da escrita (#44) |
| 6. Implementação | Uma tarefa de cada vez; o agente pára antes do commit | Dono faz (ou pede) o commit | ACC-04, 06, 10, 02, 05, 07, 08, 09, 11, 12, 13, 14 | TP-02..16 |
| 7. Evidência | Comandos e resultados reais no `validation.md` e linha no `ai-sessions.csv` | Dono revê | `accounts-access/validation.md` | `ticket-purchase/validation.md` |
| 8. PR | Revisto e aprovado por outro membro, CI verde (princípio 18) | Revisor | #59, #60, #63 (Miguel) | #61, #66 (Miguel, Gonçalo, João), #70–#72 (Miguel) |

Duas regras vieram de decisões do Bruno durante o trabalho, não do guia:

- **O agente pára antes do commit** (10/12, porque o prompt 5 do guia e o `AGENTS.md` não diziam o mesmo). Em tarefas concretas, o Bruno pediu depois ao agente o commit e o PR (ex.: #40 e a pilha #42 → #43 → #44).
- **Avançar com o código antes da confirmação das FD/DD pelo João** (ACC-01), por causa do prazo; registado no `validation.md` de ACC.

### 4.3. Defeitos da IA e correções humanas

Ordenados pela forma como o defeito foi apanhado. Todos têm registo no `validation.md` ou na revisão do PR.

**Apanhados pelo próprio agente, por contraprova**

- **O teste do AC-18 passava sem `FOR UPDATE`** (TASK-TP-16, sessão `S-20261210-49`, PR #66). O AC-18 pede que duas validações simultâneas de um bilhete de uma viagem deem uma aceite e uma recusada. Como contraprova, tirou-se o `FOR UPDATE`, e o teste **continuou a passar** (5 de 5): sem coordenação, as duas transações corriam uma depois da outra. O teste passou a forçar a sobreposição (a transação A só faz `COMMIT` quando a B está à espera de um *lock*, observado em `pg_stat_activity`, sem `sleep`). Sem `FOR UPDATE` falha 5 de 5; com ele, passa 20 de 20. O Miguel confirmou-o na revisão do #66. *Lição:* um teste de concorrência verde não prova nada até se ver que fica vermelho sem o mecanismo que quer testar.
- **O ciclo de 20 execuções que contava mal** (TASK-TP-10, sessão `S-20261211-23`, PR #71). A primeira versão do ciclo procurava `^# pass 1` (formato TAP), mas o `node --test` num terminal usa o *reporter* `spec` (`ℹ pass 1`), e contou 20 falhas. O agente leu os 20 *logs*, viu `ℹ pass 1` em todos e repetiu com a verificação certa: `pass=20 fail=0`. *Lição:* o comando de verificação também é código; aqui o erro foi no sentido seguro (falso vermelho), o inverso daria um falso verde.
- **Testes que passam à primeira** (AC-06 20×, AC-11 e AC-12 de TP; AC-11 de ACC): o agente partiu o código de propósito (nunca o teste) e repôs depois. No AC-12, partir um sítio não bastou: o `503` é dado em `unavailableOrThrow` e em `handleError`, e foi preciso partir os dois.

**Apanhados pelo CI**

- **Testes da migração em paralelo** (TASK-TP-05, PR #44, `S-20261210-05`): o `source-checks` falhou porque dois ficheiros de teste migravam ao mesmo tempo e um apanhava o *advisory lock* do `node-pg-migrate`. Localmente não aparecia; reproduziu-se segurando o *lock* e corrigiu-se com `advisoryLockMode: 'wait'`.

**Apanhados na revisão humana dos PRs**

- **A corrida da idempotência** (Gonçalo, revisão do PR #66). Em `purchaseTicket()`, a primeira procura da chave acontecia fora da transação. Se outro pedido confirmasse a mesma chave depois dessa procura e o tipo saísse de venda antes do `FOR SHARE`, o segundo pedido respondia `422` em vez da resposta original (mesmo corpo) ou de `409` (outro corpo), contra o AC-14 e o ADR-0009. Os testes não o apanhavam: o AC-06 testa só pedidos iguais com o tipo à venda. Confirmou-se primeiro com dois testes de concorrência novos, vermelhos por asserção; a correção foi um `422` voltar a consultar a chave. No mesmo PR, o Miguel apontou que o UUID em maiúsculas dava `409` em vez de repetição (o `ticketTypeId` passou a minúsculas antes do *hash*). Depois, os testes novos, o AC-06 e o AC-14 passaram 20 vezes seguidas, e o #66 foi aprovado pelo Miguel, pelo Gonçalo e pelo João.
- **A sessão expirada que não terminava na interface** (Miguel, revisão do PR #72, ajuste obrigatório). Aos 15 minutos, com a página aberta, `readSession()` apagava o token, o pedido seguia sem `Authorization`, recebia `401` e não avisava ninguém: o cabeçalho continuava com o email e "Sair" e "Comprar" não fazia nada. A demonstração manual do AC-23 não o apanhava, porque guardava um token já expirado no servidor com um `expiresAt` local no futuro. O Miguel escreveu o teste (vermelho: `ended` fica `0`) e propôs a correção mínima; o agente acrescentou o teste, registou o vermelho e corrigiu.

*Lição comum:* a revisão humana apanhou o que os AC não descreviam (uma ordem de acontecimentos concorrente; uma sessão que expira sozinha). Nos dois casos, a correção começou por um teste vermelho.

**Desvios de processo do agente, corrigidos por humanos** (a revisão também apanha defeitos na evidência)

- TASK-TP-05: o agente começou sem ler o guia nem o *steering*; o Bruno perguntou, e a leitura corrigiu o branch e o fluxo de commit.
- Linha `S-20261210-02` do CSV: `effort_min` vazio e nota errada sobre quem fez o commit; o Miguel apanhou-a nos PRs #40 e #42 (`a404a77`).

### 4.4. Sessões paralelas coordenadas por uma sessão principal

Nos dias 10 e 11/12, o Bruno trabalhou com uma **sessão de coordenação** (`S-20261210-44`, Claude Code desktop) que, além da sua tarefa (ACC-03/04), lançou sessões filhas, cada uma numa *worktree* própria e com uma tarefa fechada:

| Sessão | Tarefas | PR |
|---|---|---|
| `S-20261210-45` | ACC-06, ACC-10 | #60 |
| `S-20261210-46` | ADR-0013, ADR-0009, ADR-0007 (esboço confirmado pelo Bruno antes de cada um) | #62 |
| `S-20261210-47` | TP-06, TP-07 | #61 |
| `S-20261210-48` | ACC-02, 05, 07, 08, 09, 11 | #63 |
| `S-20261210-49` | TP-16, TP-08, TP-09 | #66 |
| `S-20261211-21` | TP-13 | #70 |
| `S-20261211-22` | ACC-13, TP-14 | #72 |
| `S-20261211-23` | TP-10, 11, 12, 15; ACC-12, 14, 15 | #71 |

Cada sessão recebia um *brief* com os ficheiros e o critério de "feito", não fazia commit e deixava o `validation.md`, a linha do CSV e o texto do PR prontos; a sessão principal tratava da ordem de merge e das respostas às revisões (ex.: as correções do #66).

O que correu mal:

- **Conflitos no `ai-sessions.csv`:** quase todos os pares de PRs conflituavam nesse ficheiro, e cada resolução fazia cair a aprovação (`require_last_push_approval`). Obrigou a fazer merge um a um.
- **Ambiente partilhado:** as sessões partilham o PostgreSQL do Compose e as portas. O *smoke* da TP-13 ocupou as portas 3001–3003, e a sessão da web correu o `core-api` na 3101; o AC-12 usou uma porta fechada em vez de parar o contentor, para não afetar as outras sessões.
- **`node_modules` desatualizados** nas *worktrees* criadas antes dos PRs #68/#69 (`ERR_MODULE_NOT_FOUND`), resolvido com `npm ci`.

- **As sessões filhas não trabalhavam sozinhas nem sem parar.** Avançavam por passos com pausas: paravam para perguntar quando a spec não decidia, para mostrar a análise ou o plano antes de escrever, e antes do commit. Cada resultado era revisto por um humano antes de seguir. As poucas intervenções registadas no CSV (0 a 1 por sessão) contam decisões, não esta revisão contínua. O custo de coordenação ficou sobretudo na sessão principal: a ordem de merge, os conflitos repetidos no CSV e as respostas às revisões.

### 4.5. Onde a IA ajudou e onde falhou

- **Ajudou:** com AC concretos (dados de teste, códigos de estado, chaves), os testes saíram quase escritos; a revisão em sessão separada encontrou 17 *findings* na spec de ACC antes de haver código; o agente encontrou e corrigiu os seus próprios testes fracos quando a tarefa pedia contraprova.
- **Falhou:** casos de concorrência e de tempo que os AC não descreviam só foram apanhados por revisores humanos; a evidência (notas e `effort_min` do CSV) teve erros apanhados por humanos.
- **O que os apanhou:** testes vermelhos antes do código, contraprova com o código partido, CI com PostgreSQL real e revisão do PR por outro membro. O padrão bate com o que o Miguel descreve (`miguel.md` §3.4): os testes e a autorrevisão apanham defeitos dentro do que o agente fez; o que depende de coordenação ou de casos não escritos só foi apanhado por pessoas.

---

### 4.6. Experiência do Miguel

**[Bruno]** junta esta parte à secção comum (fluxo SDD, tentativa sem planeamento das branches `feat-*`, métricas da equipa).

#### 4.6.1. Como trabalhei

Usei o Claude Code (Claude Opus 5.5) em quase todo o trabalho, com o fluxo SDD de `Documentation/plans/2026-12-05-fluxo-spec-agente.md`:

1. **Spec por prompts separados:** análise e `requirements.md` (prompt 1), `design.md` e `tasks.md` (prompt 2), e uma **revisão independente num subagente** que não viu a conversa de autoria (prompt 3). As revisões de DIS e NOT deram 16 e 12 findings.
2. **Decisões uma a uma:** para cada finding ou FD, o agente dava um resumo, opções e uma recomendação, e eu escolhia. Assim decidi os 16 findings de DIS (15 como recomendado, 1 diferente, o R-10) e as FD/findings de NOT.
3. **Contratos antes de código:** o contrato do evento (JSON Schema, exemplos, regras de expansão e de tolerância) entrou em `main` antes de qualquer produtor ou consumidor.
4. **Implementação com testes primeiro**, primeiro numa sessão autónoma (S-20261210-30) e depois em sessões curtas por branch, em *worktrees* separados para correrem em paralelo.
5. **Revisões de PRs dos colegas** preparadas com o agente e publicadas por mim com a nota "preparada com apoio de IA".

#### 4.6.2. Números (do `ai-sessions.csv`, linhas do Miguel)

27 linhas em `main` a 11/12 (mais a S-20261210-M02, que está num branch por publicar, e esta sessão). Contagens das 27:

- Autonomia: 19 em A2, 7 em A3, 1 em A1.
- Fases (uma sessão pode ter várias): `review` 17, `docs` 14, `design` 10, `requirements` 9, `implementation` 3, `testing` 2, `ci-cd` 2.
- 66 intervenções humanas; 85 findings ou sugestões da IA aceites e 5 rejeitados (com campos em branco em 7 e 9 linhas, por isso são mínimos); 47 defeitos registados; 11 iterações de retrabalho; cerca de 940 minutos de esforço humano registado.
- Quem detetou os defeitos: sobretudo a revisão pela própria IA (o subagente do prompt 3 deu 28 dos 47), pessoas em 4 sessões e testes numa.

Cuidado ao agregar: a coluna `defects_by` usa `ai` em duas linhas e `ai-self-review` noutras, e algumas sessões de revisão contam em `ai_findings_accepted` os pontos que o autor do PR aceitou, não os meus. **[a rever: Bruno]**, que faz a análise das sessões da equipa.

#### 4.6.3. Onde a IA ajudou

- **Revisão independente:** o subagente sem a conversa de autoria encontrou 28 problemas nas duas specs que eu não tinha visto (por exemplo, a regra do desvio de uma linha, R-05, que obrigou a mudar o contrato do evento).
- **Revisões de PRs:** encontrou defeitos que o CI não apanha, como o `prepare` do `backend/shared` que partia o `npm ci` em Windows (PR #17) e o cenário de falha da spec `observability` que não demonstrava o requisito (PR #22).
- **Trabalho repetitivo com regras claras:** *rebases* com troca de fundações, resolução de conflitos no CSV, OpenAPI e testes de integração com PostgreSQL e RabbitMQ reais.
- **Volume:** o serviço de notificações completo e testado numa sessão autónoma de uma tarde, porque a spec e o contrato já estavam fechados.

#### 4.6.4. Onde falhou e o que o apanhou

| Falha | Quem a apanhou | Sessão |
|---|---|---|
| Construiu um `@metro/shared/auth` próprio enquanto o Bruno tinha outro em curso; trabalho deitado fora. | Eu e o Bruno, no *rebase* | S-20261210-30, M01 |
| Escolheu `CONSUMER_ENABLED`, que não servia o blue-green simultâneo; corrigido para `WORKERS=on|off` (ADR-0014). | Revisão do Bruno no PR #69 | S-20261210-M03 |
| Dados de teste errados no AC-09 e AC-22 (os testes falhavam com o código certo). | Testes; correção do teste segundo o texto do AC, por rever | S-20261210-30 |
| Testes de integração instáveis por filas paralelas na mesma *exchange*. | Testes | S-20261210-30 |
| Um `sed` em massa mudou exemplos de bilhetes de outra funcionalidade. | A própria IA, no diff | S-20261210-M02 |
| Reescreveu aspas de linhas de outros membros no CSV; *trailer* com ID fora do formato. | A própria IA, antes do push | S-20261208-21 |
| IDs de sessão repetidos entre pessoas (`S-20261207-02`, `-04`, `-05`). | Eu, nas revisões | várias |

O padrão: os testes e a revisão própria apanham defeitos **dentro** do que o agente fez; as falhas de **coordenação** com o trabalho dos outros (fundações duplicadas, decisões de plataforma) só foram apanhadas por pessoas, na revisão dos PRs.

#### 4.6.5. O que mudaria

- Num pedido autónomo, listar as fundações partilhadas que estão em curso noutro branch e proibir o agente de as fazer.
- Fixar desde o início um esquema de IDs de sessão por pessoa (passámos a usar o sufixo `M`).
- Registar as linhas do CSV no fim de cada sessão, e não dias depois: as linhas de 8/12 foram reconstruídas a 11/12 a partir do histórico dos PRs (S-20261208-M01..M04).
- Publicar logo as respostas preparadas a PRs que mudam depressa (o texto da S-20261210-M05 ficou obsoleto em poucas horas).

#### 4.6.6. Sessões registadas em pormenor

`Documentation/evidence/sessions/`: `2026-12-10-dis-not-autonomo.md` (S-20261210-30), `2026-12-10-rebase-notificacoes.md` (M01), `2026-12-10-decisoes-contratos.md` (M02), `2026-12-10-estado-revisoes.md` (M05) e `2026-12-11-disruptions-persistencia.md` (S-20261211-M03, esboço).

## 5. Testes e verificação — João

**Nota de corte:** texto do João transcrito do PR #115, com números históricos de `main` em `701236f`; #111, #116 e #117 foram posteriormente integrados. Os números não equivalem à versão atual nem às provas de produção.

#### Testes e verificação do projeto

##### Estratégia global em camadas

A verificação do sistema organiza-se em seis camadas complementares, alinhadas com o enunciado (*Testing and Verification*, p. 9) e executadas no *pipeline* ([`.github/workflows/pipeline.yml`](../../.github/workflows/pipeline.yml)) usando `node:test` via `tsx` (sem Vitest nem *mocks* de base de dados):

1. **Análise estática e compilação (`source-checks`):** `npm run lint` (ESLint único na raiz, incluindo a regra `no-restricted-syntax` do [ADR-0012](../adr/0012-default-deny-routing-and-shared-problem-details.md)), `npm run typecheck` (compila `@metro/shared` e valida código + testes com `tsconfig.test.json`), `npm run build` em todas as 5 *workspaces*, `docker compose ... config --quiet` (incluindo o perfil `monitoring`) e `git diff --check`.
2. **Testes unitários puros e de arranque de processo (`src/**/*.test.ts` e `frontend/`):** cobrem lógica pura determinística (`computeOccupancyLevel`, `computeEffectiveView`, calendário `Europe/Lisbon` sob múltiplos `TZ`, `password.ts`, `message-text.ts`, `auth.ts`, `problem.ts`, `config.ts`, `db.ts`, clientes web `apiFetch`, `ticketsApi`, `disruptionsApi`, `notificationsApi`, `network-navigation`) e processos filho reais em `index.test.ts` (*fail-fast* sem segredos/configuração inválida e drenagem em `SIGTERM`).
3. **Testes de integração contra PostgreSQL 17 e RabbitMQ 4 reais (`test/integration/**/*.test.ts`):** cada suite de BD cria, migra e remove o seu próprio *schema* isolado (com `advisoryLockMode: 'wait'` no `node-pg-migrate` para correr ficheiros em paralelo sem colisões de *lock*, corrigido após falha no CI do PR #44). O `validation-service` aceita `TEST_VALIDATION_DATABASE_URL` com *fallback* para um *schema* isolado em `TEST_DATABASE_URL` no CI (`DD-06`). No `notification-service`, o *script* de teste usa `--test-concurrency=1` para evitar interferência entre filas ligadas à mesma *exchange* `metro.events`. Os cenários críticos de concorrência foram verificados em **20 execuções consecutivas** (TP `AC-06` e `AC-18` com sincronização determinística via `pg_stat_activity`, ACC `AC-04`, DIS `AC-09`/`AC-27`/`AC-28`, NOT `AC-09`/`AC-10`).
4. **Testes de contrato (OpenAPI 3.1 e `Ajv` / `Ajv2020`):** os eventos de perturbação são verificados com `ajv` estrito no produtor (`disruption-events.contract.test.ts`) e consumidor tolerante `zod` + exemplo `extra-field` (`event-schemas.contract.test.ts`). Os ficheiros OpenAPI são verificados localmente com `@redocly/cli` (e meta-schemas OpenAPI 3.1 na NET); em `ticket-validation`, `Ajv2020` com formatos `uuid` e `date-time` registados manualmente valida os pedidos e respostas contra os 5 esquemas JSON derivados em `backend/contracts/openapi/schemas/ticket-validation/` sem introduzir dependências não autorizadas (`DD-07`, `R-06`, atualmente no PR #111).
5. **Fase vermelha antes da implementação (*red-first*) e contraprova por mutação:** cada funcionalidade regista em `validation.md` a falha inicial por `AssertionError` antes de escrever código de produção. Em PRs preparatórios de testes, o projeto adotou variáveis de ativação explícitas (`OBS_RED=1`, `NET_CALENDAR_RED=1`, `NET_STORAGE_RED=1` e `VAL_RED=1` no PR #111) combinadas com marcadores `todo` no modo normal, permitindo demonstrar o vermelho sem quebrar o *ruleset* do CI. Nos poucos casos em que o teste foi escrito depois do código (ex.: TP `AC-11`/`AC-12`, ACC `AC-11`, DIS `AC-27..37`), aplicou-se contraprova/mutação temporária do código para comprovar que o teste falha quando a garantia desaparece.
6. **Testes de plataforma, *smoke* de contentores e cenários E2E:** scripts unitários/shell da plataforma (`scripts/dev-secrets.test.mjs`, `scripts/monitoring-targets.test.mjs`, `scripts/test-rollback-production.sh`, `scripts/test-worker-handoff.sh`), [`scripts/smoke.mjs`](../../scripts/smoke.mjs) contra as 4 imagens reais em Compose (saúde direta e por proxy, bloqueio `404` de `/api/v1/internal*` e endpoints de monitorização, leitura real de `/api/v1/ticket-types` e `/api/v1/disruptions`, página web) e três cenários E2E reais em `scripts/e2e/` (`network-and-public.mjs`, `passenger-purchase.mjs` e `notifications-nfr1.mjs`), executados em `container-smoke` (com `E2E_COMPOSE=on`) e no *gate* `system-tests-development` (tornado não-vazio no [PR #32](https://github.com/BrunoX1201/MetroIsJustABus/pull/32), `66a5016`).

##### Fotografia histórica das suites e `validation.md` em `main` (`701236f`)

A inspeção direta do repositório em `701236f` contabiliza **76 ficheiros de teste e verificação**: **71** ficheiros `.test.ts`/`.test.mjs` (`@metro/shared`: 6 [5 unitários + 1 integração]; `core-api`: 42 [13 unitários/processo + 29 integração]; `validation-service`: 6 [5 unitários/processo + 1 integração]; `notification-service`: 10 [6 unitários/processo + 4 integração]; `frontend`: 5 unitários; `scripts`: 2 `.test.mjs`), **2** *scripts* shell de verificação de *deploy*/*rollback*/*handoff* (`scripts/test-*.sh`) e **3** cenários E2E (`scripts/e2e/*.mjs`). Oito das nove pastas em `.ai/sdd/specs/` têm `validation.md` em `main`; `.ai/sdd/specs/ticket-validation/validation.md` ainda **não existe em `main`** (encontra-se no PR aberto #111).

| Funcionalidade | Evidência em `main` (`701236f`) | Ficheiro `validation.md` | Estado verificado vs. pendente / PR aberto |
|---|---|---|---|
| **ACC** (`accounts-access`) | `backend/shared/src/{auth,auth.unconfigured,problem}.test.ts`, `core-api` (`password`, `accounts.service`, `accounts.migration`, `audit.integration`, `create-staff.integration`, `accounts.acceptance`, `accounts.wallet.acceptance`, `index.test.ts`), `frontend/src/auth/apiFetch.test.ts` | [`accounts-access/validation.md`](../../.ai/sdd/specs/accounts-access/validation.md) | **Concluída em `main`:** `AC-01..22` e `AC-24` verdes com PostgreSQL real (`AC-04` 20/20); `AC-23` via `apiFetch.test.ts` (8 testes) + demonstração manual; `TASK-ACC-01` fechada no PR #93 (`79e1c26`). *Nota:* `AC-21` correu sobre imagens locais `:acc14`, não sobre as publicadas no GHCR. |
| **TP** (`ticket-purchase`) | `core-api` (`config`, `infra/db`, `infra/migrate`, `tickets.routes`, `db.integration`, `ticketing.migration`, `ticket-purchase.acceptance` [20 testes], `tickets.consume.integration`), `frontend/src/tickets/ticketsApi.test.ts`, E2E `passenger-purchase.mjs` | [`ticket-purchase/validation.md`](../../.ai/sdd/specs/ticket-purchase/validation.md) | **Concluída em `main`:** `AC-01..18` verdes com PostgreSQL real (`AC-06`, `AC-18` e corrida PR #66 em 20/20); `TP-14` via `ticketsApi.test.ts` (8 testes) + demonstração manual. Sem tarefas em falta. |
| **NET** (`network-consultation`) | `core-api` (`network-calendar`, `network-storage`, `seed-network.integration`, `network-catalog`, `network-catalog-ordering`, `network-materialization`, `network-plans`, `network-reader`, `core-api-network`, `network-disruptions`), `frontend/test/network-navigation.test.ts`, E2E `network-and-public.mjs` | [`network-consultation/validation.md`](../../.ai/sdd/specs/network-consultation/validation.md) | **Integrada em `main` até PR #110 (`701236f`):** calendário (8), persistência/*seed* (16+2), catálogo/ordenação (15), materialização (12 pass + 1 skip `OQ-11`), planos/consultas (13), frontend real sem `demoData.ts` (12, `AC-08` no browser) e ligação da vista efetiva DIS (`NET-14/20`, 12/12 no PR #110). **Pendentes:** `OQ-9`/`OQ-11`/`OQ-12`, provas `NET-15/16/19/21/22` e browser de `AC-26`. |
| **DIS** (`disruptions`) | `backend/shared` (`events/envelope`, `events.integration`), `core-api` (`effective-view` [28], `disruptions.migration`, `disruptions.acceptance`, `disruptions.effective`, `disruptions.more`, `outbox.relay`, `disruption-events.contract`, `disruption-trace.integration`), `frontend/src/disruptions/disruptionsApi.test.ts` | [`disruptions/validation.md`](../../.ai/sdd/specs/disruptions/validation.md) | **Backend e cliente web em `main`:** `AC-01..24`, `AC-27..34`, `AC-36..39`, contrato `Ajv` (`DIS-13`), `NetworkReader` + FKs (`PR #99`) e vista efetiva no detalhe HTTP (`NET-20`/`DIS-12`, PR #110). **Pendentes:** verificação no browser de `AC-25`/`AC-26`, `TASK-DIS-19` (*Should*, listas efetivas); `TASK-DIS-18` (*Could*) explicitamente descartada. |
| **NOT** (`notifications`) | `notification-service` (`config`, `event-schemas.contract`, `message-text`, `notifications.migration`, `subscriptions.acceptance`, `disruption-events.consumer`, `worker-health`), `frontend/src/notifications/notificationsApi.test.ts`, E2E `notifications-nfr1.mjs` | [`notifications/validation.md`](../../.ai/sdd/specs/notifications/validation.md) | **Serviço, cliente web e E2E NFR-1 em `main`:** 53+ testes com PostgreSQL e RabbitMQ reais (`AC-09`/`AC-10` 20/20), `/worker-health` e drenagem (`AC-28`/`AC-29`), `notifications-nfr1.mjs` verde em `container-smoke` com paragem do serviço e reentrega. **Pendentes:** `AC-17` no browser; no script NFR-1 faltam consultas de linhas/viagens e validação; `WORKERS` desligado por omissão em produção até ensaio real do `ADR-0014`. |
| **OBS** (`observability`) | `shared/src/observability.test.ts`, `observability.acceptance.test.ts` nos 3 backends, `observability.readiness.test.ts` (`core-api`, `notification-service`), `disruption-trace.integration.test.ts`, `scripts/monitoring-targets.test.mjs` | [`observability/validation.md`](../../.ai/sdd/specs/observability/validation.md) | **Parcial em `main`:** `OBS-03`, `OBS-04` (trace/logs JSON), `OBS-06` (`/metrics`, `/ready`, bloqueio no Nginx), `OBS-05` parcial (`disruption-trace` + compra `AC-10`) e preparação `OBS-07` (`file_sd`, Prometheus/Grafana opt-in). Mantém **1 teste `todo`** em `core-api/src/observability.acceptance.test.ts` (`pending TASK-VAL-05/OBS-05`, pois `app` sem BD não monta `/v1/internal/validations`). **Pendentes:** propagação na validação (`AC-03`), recolha/dashboard reais na VM e demonstração de falhas (`OBS-08`). |
| **OCC** (`occupancy-usage`) | `core-api` (`config.test.ts`, `index.test.ts` `AC-11`, `modules/occupancy/occupancy.test.ts`, `test/integration/occupancy-usage.acceptance.test.ts` [10 testes]) | [`occupancy-usage/validation.md`](../../.ai/sdd/specs/occupancy-usage/validation.md) | **Parcial em `main` (PRs #105 e #109):** `TASK-OCC-02` (OpenAPI, sem esquemas JSON derivados), `TASK-OCC-03` (unitários + 10 integração `AC-03..10` e `AC-12` local), `TASK-OCC-04` (`GET /v1/trips/{id}/occupancy`) e `TASK-OCC-05` (`GET /v1/validations` + índice de leitura). **Pendentes:** `AC-01`/`AC-02` integrados com escrita real de `VAL-05` (`TASK-OCC-06`), `AC-13` (`Ajv`), parte `X-Trace-Id`/logs de `AC-12` e web `AC-14` (`TASK-OCC-07`). |
| **VAL** (`ticket-validation`) | **Em `main` (`701236f`):** contratos (`PR #97`), proxy/smoke (`PR #101`), infra + migrações `TASK-VAL-03` (`PR #103`: `validation-service` 25 unitários/processo + 5 migração `validation_attempts`, `core-api` 6 migração `ticket_validations`/`trip_occupancy`). **Sem `validation.md` nem endpoints de negócio em `main`.** | Ausente em `main`; presente no PR aberto #111 (`origin/feat/val-core-decision`) | **No PR aberto #111 (`a0bbb63` + `9500315`, não integrado em `main`):** `TASK-VAL-04` (vermelho `VAL_RED=1`: `core-api` 1 pass estático `Ajv2020` + 17 `AssertionError`, `validation-service` 1 pass estático + 11 `AssertionError`) e `TASK-VAL-05` (`core-api` `POST /v1/internal/validations` + `tripExists` em `network`: **22/22 pass** locais — 4 unitários, 16 aceitação, 2 contrato `Ajv2020` contra PostgreSQL real). **Por fazer mesmo após #111:** `TASK-VAL-06` (20× concorrência), `TASK-VAL-07..09` (`validation-service` HTTP/NFR-2/contrato live), `TASK-VAL-11` (`ValidatorPage.tsx`), `TASK-VAL-12` (`scripts/demo/validation-nfr2.mjs`). |
| **STF** (`staff-management`) | Apenas especificação e revisão PL6 (`PR #52`, `PR #96`) | [`staff-management/validation.md`](../../.ai/sdd/specs/staff-management/validation.md) | **PL7 pendente:** nenhum código, migração nem teste de implementação em `main`. |

##### Execução no CI Linux vs. limitações conhecidas

O *pipeline* corre em `ubuntu-latest` (Node 24 via `.nvmrc`, `postgres:17-alpine` e `rabbitmq:4`), onde todos os testes de integração contra PostgreSQL e RabbitMQ e os cenários de contentores correm sem necessidade de adaptação manual. Na fotografia atual existem, porém, limitações concretas e documentadas:

- **`SIGTERM` e carga paralela no Windows (`core-api/src/index.test.ts`):** em Windows, `child.kill('SIGTERM')` termina o processo sem executar o *handler*, fazendo falhar `AC-39` (`disruptions`, código `null` em vez de `0`), e a execução paralela da suíte completa do `core-api` provocou localmente *timeouts* pontuais de 10 s no arranque de processos filho e um `Query read timeout` em `network-plans.test.ts` (que passam isolados e no CI Linux).
- **Timeouts de BD vs. orçamento de 3 s do `NFR-2`:** no `core-api`, o *pool* global mantém `connectionTimeoutMillis: 2000` e `statement_timeout: 5000` (`src/infra/db.ts`, exigido por `db.test.ts`); no PR #111, a transação de validação restringe localmente `statement_timeout = 1500ms`. Mesmo assim, como uma transação executa várias *queries*, os *timeouts* de BD não garantem matematicamente o limite de 3 s — a barreira vinculativa continua a ser o `AbortSignal.timeout(CORE_TIMEOUT_MS)` no `validation-service`.
- **Cobertura de interface web sem Playwright:** o Playwright permanece *Planned* em `tech-stack.md`; as páginas web têm testes unitários dos clientes HTTP/estado (`frontend/src/**/*.test.ts` e `frontend/test/network-navigation.test.ts`, 43 testes no total) complementados por verificações manuais no browser, sem automação E2E de UI.
- **Comportamento condicional de `notifications-nfr1.mjs`:** em `container-smoke` (`E2E_COMPOSE=on`), o script cria uma conta `staff` descartável, pára `notification-service` e comprova entrega única na reposição; no *job* `system-tests-development` da VM partilhada (sem `STAFF_EMAIL`/`STAFF_PASSWORD` nem `E2E_COMPOSE=on`), sai com `SKIP` (código 0) para não interromper o ambiente partilhado.
- **Lacuna de integração síncrona fim-a-fim em `main`:** à data do corte `701236f`, o fluxo `validation-service → core-api` e o cenário de falha `NFR-2` ainda não estão integrados em `main` (o núcleo do Core está pronto no PR #111; a rota e o cliente HTTP do `validation-service` pertencem à `TASK-VAL-07`/`08`).

---




## 6. CI/CD, deployment e operação — Gonçalo

> Rascunho para integração no relatório da equipa, atualizado a 11/12/2026 depois das 12:26 UTC. As contagens reproduzíveis estão em [`analysis-2026-12-11.md`](../evidence/ci/analysis-2026-12-11.md) e a exportação em [`runs.csv`](../evidence/ci/runs.csv). Os estados de PR e de produção abaixo são fotografias do instante indicado; confirmar novamente antes da entrega.

### 6.1. CI/CD e rastreabilidade

O repositório usa GitHub Actions com duas portas de verificação em PR: `source-checks` (lint, tipos, testes e build, com PostgreSQL e RabbitMQ de teste) e `container-smoke` (constrói as quatro imagens, sobe a stack com Compose e verifica saúde e proxy). Um push em `main` publica as imagens no GHCR com uma tag `sha-<commit>`, volta a verificá-las, faz deploy na VM de desenvolvimento, executa o smoke e os testes de sistema disponíveis, e só então permite o job de produção no ambiente `production`, sujeito à aprovação humana configurada nesse ambiente. O workflow manual de rollback usa a versão anterior guardada no estado da VM. O SHA no rodapé da web e o `installed-commit` ajudam a ligar commit, imagem e versão instalada.

```text
PR → source-checks + container-smoke
main → publicar 4 imagens → verificar imagens → deploy dev → testes de sistema dev
     → aprovação do ambiente production → deploy prod blue-green
manual → rollback-production
```

Na fotografia exportada a 11/12, há **326 runs** no CSV; **306** concluídos desde 5/12. Destes, **252** tiveram sucesso, **3** falharam e **51** foram cancelados. Nos PRs, **241/244 (98,8%)** concluídos tiveram sucesso; nos pushes em `main` não cancelados, **11/11** tiveram sucesso. A mediana `updatedAt - createdAt` dos sucessos foi **110 s** para todos os runs, **109 s** para PRs e **942 s** para pushes em `main`. Esta duração inclui esperas por runner e aprovação. As falhas e os cancelamentos não são tratados como deploys concluídos. A exportação e o método estão documentados na análise de CI ligada acima.

Nos 51 runs cancelados de `main`, o job cancelado foi `deploy-production`: um run mais recente substituiu o anterior no grupo `production` depois de os checks, a publicação, o deploy em desenvolvimento e os testes de sistema passarem. Estes cancelamentos não representam 51 falhas dos testes nem 51 deploys de produção.

O [run 48752900697](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48752900697) demonstra a cadeia completa para `90cb19e664508ac92d674db9346ab3a113a2f6a2`: checks, publicação das quatro imagens, verificação, deploy e smoke em desenvolvimento e deploy de produção terminaram com sucesso. O log da produção registou a cor **green** às 09:40 UTC de 11/12. Um run mais recente do SHA `17a89d6` já tinha passado os jobs até aos testes em desenvolvimento, mas o deploy de produção ainda estava pendente na consulta; por isso não é contado como produção instalada.

#### 6.1.1. Limite do gate funcional (fotografia histórica)

O job `system-tests-development` verifica a stack com `scripts/smoke.mjs`. Em seguida percorre `scripts/e2e/*.mjs`, mas o checkout consultado ainda não tinha cenários nessa pasta. Assim, o sucesso desse job prova saúde e disponibilidade básica, **não** os fluxos de compra, validação, perturbação e notificação da secção 9.1. O [PR #32](https://github.com/BrunoX1201/MetroIsJustABus/pull/32) permanece draft para que um gate sem cenários venha a falhar. Antes da demonstração final faltam os E2E reais e uma prova de que uma falha impede a promoção a produção.

### 6.2. Deploy blue-green e recuperação

Desenvolvimento e produção correm em VMs distintas, com runners `metro-dev` e `metro-prod`. Em produção, duas cores partilham a rede Docker, PostgreSQL, RabbitMQ e o proxy Nginx. As imagens dos serviços não publicam portas no host. O deploy faz backup, corre migrações compatíveis com a versão anterior, instala o catálogo Metrobus com a imagem alvo do Core, arranca e verifica a cor inativa, muda o proxy, faz novo smoke e grava `active-color`, tags e SHA. Uma falha do seed interrompe o deploy antes da promoção. A cor anterior mantém-se como reserva para rollback. O script de rollback verifica a reserva, muda o proxy, confirma o smoke e atualiza o estado; se o smoke falhar, repõe o proxy anterior. As migrações SQL não são revertidas automaticamente.

Na [verificação por SSH de 10/12](../evidence/production-vm-2026-12-10.md), a VM tinha **3,8 GiB de RAM**, **2 GiB de swap ativo**, `vm.swappiness=10` e **2,9 GiB de RAM disponível** com ambas as cores ligadas; o swap usado era **0 B**. Os oito contentores da aplicação, PostgreSQL, RabbitMQ e o proxy estavam `healthy`. Foram obtidos HTTP 200 na cor de reserva e pelo proxy, sem mudar a cor ativa nesse ensaio. A persistência do swap após reboot e um rollback real ainda não foram ensaiados nessa evidência.

O [ADR-0014](../adr/0014-single-active-background-worker-color.md) acrescenta uma restrição ao blue-green simultâneo: só uma cor pode processar eventos. O [PR #65](https://github.com/BrunoX1201/MetroIsJustABus/pull/65), integrado em `main`, separa os contentores de worker dos HTTP, pára e verifica os antigos antes de iniciar os novos e restaura o dono anterior se a passagem falhar. O [PR #83](https://github.com/BrunoX1201/MetroIsJustABus/pull/83), também integrado, acrescenta `/worker-health` e drenagem em SIGTERM nos dois serviços. A ativação em produção permanece em `off` até um ensaio real com um evento colocado durante a passagem. Os testes atuais do handoff usam Docker simulado; não demonstram por si só entrega de eventos numa VM.

### 6.3. Observabilidade e operação

Os testes de aceitação de observabilidade entraram no [PR #58](https://github.com/BrunoX1201/MetroIsJustABus/pull/58). O [PR #64](https://github.com/BrunoX1201/MetroIsJustABus/pull/64), integrado em `main` a 11/12, acrescentou `X-Trace-Id` e logs JSON com campos fixos aos três backends, incluindo as aplicações usadas em produção; um ID fornecido pelo cliente é substituído na fronteira pública, e um ID interno só é adotado depois da autenticação do serviço. O [PR #67](https://github.com/BrunoX1201/MetroIsJustABus/pull/67), também integrado, acrescentou `/metrics` e `/ready`, métricas de pedidos e de processo, readiness de PostgreSQL no Core e nas notificações, e bloqueou os caminhos de monitorização no Nginx público. A propagação por chamadas internas e eventos (OBS-05), Prometheus/Grafana (OBS-07) e a demonstração de falhas (OBS-08) ainda não estão concluídas.

Para operação, a rota `/health` mede se o processo responde; `/ready` mede se as dependências do processo HTTP estão disponíveis. O estado dos consumidores de eventos pertence ao `/worker-health` dos contentores de worker, segundo o ADR-0014. A porta de monitorização não é exposta pelo proxy público; os endpoints internos ficam na rede Docker. Os logs podem ser pesquisados por `traceId` nas duas cores, mas a cadeia completa entre validação, Core e consumidor ainda depende da integração OBS-05.

### 6.4. Verificações pendentes e limites

- Confirmar o SHA e a cor diretamente na VM após o último deploy; a fotografia do GitHub Actions só prova o último run observado.
- Evitar que um deploy à espera de aprovação ocupe indefinidamente o grupo `production` e atrase runs posteriores: isto ocorreu de 10/12 12:39 a 11/12 09:37 e novamente de 11/12 11:08 a 12:45. Com `prevent self-review`, quem fez o merge não pode aprovar o deploy desse commit.
- Executar e cronometrar um rollback real, incluindo recuperação após smoke falhado, e confirmar a persistência de swap após reboot.
- Integrar E2E funcionais em desenvolvimento e demonstrar um gate a bloquear uma promoção com falha.
- Ativar os workers só depois do ensaio exigido no ADR-0014; confirmar recolha e dashboard Prometheus/Grafana e cenários de falha de OBS-08.

Nesta sessão não houve acesso SSH à VM. A API de runners devolveu HTTP 403, pelo que o estado online atual dos runners não foi confirmado diretamente; o sucesso dos jobs em runners self-hosted confirma que os runners executaram aqueles runs, não que estão online agora.

## 7. Evidência das sessões de IA, métricas e análise crítica

### 7.1. Fontes e avisos

Cada número diz de onde vem. Fontes: `ai-sessions.csv` (128 linhas, 18 colunas em todas, IDs únicos, verificado por script), `gh pr list` / `gh pr view`, `git log origin/main` e as tabelas dos `validation.md`. Nenhum valor foi acertado à mão.

- **Os valores do CSV são registados por quem conduziu a sessão**, e as definições variam. Como o Miguel avisa (`miguel.md` §3.2), `defects_by` usa `ai` em duas linhas e `ai-self-review` noutras, e algumas sessões de revisão contam em `ai_findings_accepted` os pontos que o autor do PR aceitou. As comparações entre membros são indicativas.
- **Campos vazios não são zero:** em cada tabela diz-se em quantas linhas o campo está preenchido.
- **`effort_min`:** 64 de 128 linhas têm valor; 64 não têm (Gonçalo 34, David Gregório 29, Miguel 1). A IA não estimou o esforço dos outros membros.
- Duas linhas são retroativas (outubro e novembro, reconstruídas do git); a `S-20261209-11` foi acrescentada a 11/12 a partir do git, sem contagens.
- A sessão das branches `feat-*` (5/12) não tem linha e não entra nestes números.
- O David Gregório aparece no CSV com dois nomes: "David" (20 linhas, 7 a 10/12) e "David Gregório" (9). É a mesma pessoa; as tabelas somam as duas formas.

### 7.2. Sessões por membro e ferramenta (CSV)

| Membro | Sessões | Ferramentas | Autonomia (A1 / A2 / A3) |
|---|---:|---|---|
| Miguel Pereira | 35 | Claude Code / Claude Opus 5.5 (34, 3 com subagentes); Claude + ChatGPT (1, retroativa) | 1 / 27 / 7 |
| Gonçalo Silva | 34 | Codex (34) | 1 / 4 / 29 |
| Bruno Sampaio | 23 | Claude Code / app, Claude Opus 5.5 (23) | 0 / 15 / 7 (+1 A2→A3) |
| David Gregório | 29 | Codex (29) | 0 / 29 / 0 |
| João Santos | 7 | Antigravity / Gemini (7) | 0 / 5 / 2 |
| **Total** | **128** | | 2 / 80 / 45 (+1) |

Por dia: 13/10 (1), 10/11 (1), 24/11 (1), 5/12 (2), 6/12 (1), 7/12 (16), 8/12 (18), 9/12 (24), 10/12 (42), 11/12 (22). **122 das 128 sessões** são de 7 a 11/12.

### 7.3. Sessões por fase (CSV)

Uma sessão pode ter várias fases, por isso a coluna não soma 128.

| Fase | Sessões | Intervenções humanas (soma / linhas preenchidas) | Média |
|---|---:|---:|---:|
| docs | 85 | 128 / 70 | 1,8 |
| review | 64 | 108 / 56 | 1,9 |
| design | 40 | 86 / 30 | 2,9 |
| testing | 31 | 14 / 30 | 0,5 |
| implementation | 28 | 14 / 27 | 0,5 |
| requirements | 23 | 69 / 19 | 3,6 |
| ci-cd | 9 | 6 / 8 | 0,8 |
| deployment | 6 | 4 / 6 | 0,7 |
| merge | 4 | 7 / 4 | 1,8 |
| contracts | 2 | 6 / 2 | 3,0 |
| deploy | 1 | 0 / 1 | 0 |

`merge`, `contracts` e `deploy` não estão na lista de fases do `Documentation/evidence/README.md` (6 linhas).

**Leitura:** as sessões de especificação (requisitos, desenho) pediram 3 a 4 decisões humanas em média; as de implementação e testes, menos de uma. Bate com o fluxo SDD: as decisões tomam-se na spec, e a implementação segue `tasks.md`.

### 7.4. Autonomia, intervenções, *findings* e defeitos (CSV)

| Nível | Sessões | Intervenções (soma / preenchidas) | Defeitos registados |
|---|---:|---:|---:|
| A1 | 2 | 0 / 0 | 0 |
| A2 | 80 | 65 / 60 | 95 |
| A3 | 45 | 86 / 43 | 60 |
| A2→A3 | 1 | 5 / 1 | 2 |

| Membro | Intervenções (soma / preenchidas) | *Findings* aceites / rejeitados | Defeitos (soma / preenchidas) | Retrabalho (iterações) | `effort_min` (soma / preenchidas) |
|---|---:|---:|---:|---:|---:|
| Miguel Pereira | 70 / 34 | 101 / 5 | 52 / 34 | 14 | 1 105 / 34 |
| Bruno Sampaio | 44 / 22 | 58 / 2 | 46 / 21 | 18 | 955 / 23 |
| Gonçalo Silva | 20 / 30 | 19 / 0 | 24 / 26 | 18 | — / 0 |
| João Santos | 13 / 7 | 41 / 0 | 22 / 7 | 3 | 335 / 7 |
| David Gregório | 9 / 11 | 5 / 0 | 13 / 10 | 2 | — / 0 |
| **Total** | **156 / 104** | **224 / 7** | **157 / 98** | **55** | **2 395 / 64** |

- *Findings* da IA: 224 aceites e 7 rejeitados (preenchidos em 65 e 61 linhas). A taxa alta vem sobretudo das revisões de specs em sessão separada, em que o dono decide cada *finding*.
- Defeitos: 48 sessões registam pelo menos um, 50 registam zero, 30 não preencheram.
- Intervenções por sessão: A3 2,0; A2 1,1.

### 7.5. Quem detetou os defeitos (CSV)

Sessões que indicam cada detetor em `defects_by` (uma sessão pode indicar vários; não se somam defeitos por detetor, porque o CSV não os separa):

| Detetor | Sessões |
|---|---:|
| `ai-self-review` | 26 |
| `human` | 17 |
| `tests` | 12 |
| `ai-review` / `ai` | 5 |
| `ci` | 1 |
| `n/a` | 41 |
| vazio | 31 |

A autorrevisão do agente é o detetor mais frequente, mas os defeitos mais graves de ACC e TP foram apanhados por humanos na revisão dos PRs (#66, #72) ou pelo agente por contraprova pedida na tarefa (AC-18); ver §2.3.

### 7.6. Métricas de ACC e TP (repositório e GitHub)

**PRs integrados** (`gh pr list --state merged`, todos do Bruno, todos com merge commit):

| Funcionalidade | Especificação, contratos e decisões | Código e testes | Total |
|---|---|---|---:|
| TP | #1 (spec PL6), #21 (TP-01), #26 (`tickets.md`), #40 (OpenAPI), #62 (ADR-0009, ADR-0007) | #42, #43, #44, #61, #66, #70, #71, #72 | 13 |
| ACC | #25 (`auth-token.md`), #49 (spec), #57 (ADR-0012), #62 (ADR-0013) | #59, #60, #63, #71, #72 | 9 |

O #62 (três ADR) e os #71 e #72 (as duas funcionalidades) contam nas duas linhas; sem repetições são 19 PRs.

**Revisões** (`gh pr view <n> --json reviews`) dos 15 PRs de código, contratos e ADR de 10 e 11/12 (#40, #42–#44, #49, #57, #59–#63, #66, #70–#72): todos aprovados por pelo menos um outro membro antes do merge (Miguel em 14, todos menos o #49; João em #49 e #66; Gonçalo em #42, #61 e #66; David em #42). Em 7 deles (#42, #43, #44, #57, #61, #66, #71) uma aprovação foi descartada por um *push* posterior e teve de ser repetida. Defeitos de código apanhados na revisão e corrigidos com um teste vermelho primeiro: 2 (#66, Gonçalo e Miguel; #72, Miguel). Outros reparos aplicados: #57 (R-20, R-21) e #70 (asserção do `migrate.test.ts`, princípio 20).

**Commits** (`git log --no-merges origin/main -- <caminhos>`, contando só os ficheiros de cada funcionalidade: spec, contrato, módulos, migração, testes e páginas web): TP 21, ACC 15 (um commit que mexe nas duas conta nas duas). No total, `main` tem 241 commits sem merge; 53 são do Bruno, que aparece no git com dois nomes e o mesmo email ("Bruno Sampaio" 38, "SampYuno" 15).

**AC verdes** (tabelas "Âmbito e rastreabilidade" dos `validation.md`, coluna "Resultado final"):

| Funcionalidade | AC na spec | AC com "Pass" na tabela | Fora da tabela |
|---|---:|---:|---|
| TP | 18 | 18 (AC-01..AC-18) | — |
| ACC | 24 | 23 (AC-01..AC-22, AC-24) | AC-23 (web): 8 testes do `apiFetch` e demonstração manual, na secção da ACC-13 |

Os "Pass" foram obtidos localmente com PostgreSQL real e estão registados com o comando e a saída; no CI, os mesmos testes correm no `source-checks` com o serviço `postgres` (§1.4). Execuções repetidas: AC-04 de ACC, AC-06 e AC-18 de TP, e os testes `PR #66`, 20 vezes seguidas sem falhas.

**Sessões de IA de ACC e TP** (CSV, linhas do Bruno): 23 sessões, todas com Claude Opus 5.5; 11 de implementação ou testes (10 e 11/12), em que o agente registou testes vermelhos por asserção antes do código, sem commit pelo agente. Nessas 11: 7 intervenções humanas no total (preenchidas nas 11) e 0 a 1 por sessão a partir de 10/12 à tarde, quando as decisões já estavam na spec.

### 7.7. O que falta para os números serem melhores

- `effort_min` em falta em 64 linhas (Gonçalo, David Gregório e 1 do Miguel).
- Linha da sessão das branches `feat-*` (5/12) em falta.
- Nome do David Gregório em duas formas no CSV; autor do git do Bruno em duas formas.
- Fases fora da lista do `README.md` (`merge`, `contracts`, `deploy`) e detetores com dois nomes (`ai`, `ai-self-review`).
- Definição de "defeito" e de "*finding* aceite" diferente entre membros.


### 7.8. Fotografia mais recente de CI (11/12/2026)

O export de `Documentation/evidence/ci/runs.csv` atualizado a partir da API do GitHub contém **410 execuções** no total. Na janela desde 05/12, estão **393 concluídas**: **318 com sucesso**, **12 falhadas** e **63 canceladas**. `duration_s` é `updated_at − created_at` e inclui tempo de espera, pelo que não mede duração de CPU. Estes totais diferem deliberadamente da fotografia histórica do texto do Gonçalo e do Bruno.

O run de `main` [48851185946](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48851185946) concluiu `source-checks`, `container-smoke`, publicação/verificação das quatro imagens, deploy de desenvolvimento, testes de sistema e `deploy-production` com sucesso. O log da produção registou `sha-66a50167431560465449cc2bd021c3f850d925e1 (blue)` às **19:06 UTC**. Isto documenta esse deploy, **não** prova que seja o SHA final após eventuais merges posteriores, nem substitui uma verificação independente do rodapé/VM. A PR #32 já foi integrada na `main` (11/12, 18:47 UTC), logo a descrição histórica "draft" noutras secções está ultrapassada.



## 8. Contribuições da equipa e fronteiras da entrega

A atribuição de responsabilidades segue `Documentation/plans/2026-12-05-plano-equipa.md`: Bruno (contas, compra, rastreabilidade e processo de IA), João (validação, ocupação, testes e interação síncrona), David (rede, gestão operacional, domínio e dados), Miguel (perturbações, notificações e interação assíncrona), Gonçalo (plataforma, CI/CD, deploy e observabilidade). Esta atribuição **não equivale a conclusão** dos trabalhos. Antes da entrega, cada responsável deve confirmar o seu contributo, estado da integração, limitações e evidência.

**Pendências desta versão:** revisão editorial cruzada e remoção de duplicações; incorporação de `david.md` e `joao.md`; atualização dos estados de código/testes das 9 funcionalidades; conferência final do SHA da produção, do vídeo e das evidências; decisão explícita sobre trabalhos que não entraram antes do corte de merges.

---

*Gerado por consolidação assistida; as secções atribuídas aos autores provêm dos ficheiros de origem e mantêm os respetivos avisos e fotografias históricas.*

---

## Anexo A — Processo com IA e contributo individual de João Santos (texto histórico de PR #115)

**Nota de corte:** texto do João transcrito do PR #115, com números históricos de `main` em `701236f`; #111, #116 e #117 foram posteriormente integrados. Os números não equivalem à versão atual nem às provas de produção.

#### Processo com IA: as minhas sessões (João Santos)

##### Forma de trabalho e coordenação de sessões

Todo o meu trabalho assistido por IA utilizou **Antigravity / Gemini** (incluindo Gemini 4 Neon (High) nas sessões de testes e implementação de `TASK-VAL-04` e `TASK-VAL-05`), seguindo o fluxo SDD definido em [`2026-12-05-fluxo-spec-agente.md`](../plans/2026-12-05-fluxo-spec-agente.md) e as regras do `AGENTS.md`:

1. **ADRs antes de código (`ADR-0001`, `ADR-0004`):** utilização do *Prompt ADR* com confirmação explícita do contexto, alternativas rejeitadas e exceção ao princípio 10 antes de gerar os ficheiros.
2. **Especificação em duas etapas + revisão independente:** para `ticket-validation` e `occupancy-usage`, as sessões de autoria (*Prompts 1 e 2*) produziram `requirements.md`, `design.md` e `tasks.md`; em seguida, uma **sessão separada sem contexto da autoria** (*Prompt 3*) produziu `review.md` com *findings* ordenados por severidade, matriz de rastreabilidade e desafio de testabilidade. Só após decisão humana sobre cada *finding* foram aplicadas as correções.
3. **Coordenação entre sessão principal e sessões trabalhadoras:** a partir de 11/12, uma sessão principal acompanhou o estado de `main`, revisões de PRs dos colegas (`#49`, `#57`, `#89`, `#90`), fechos formais (`TASK-ACC-01`, `TASK-OCC-01`, `STF FD-04`) e desbloqueios de CI, enquanto sessões trabalhadoras focadas executaram tarefas delimitadas em branches próprias (`docs/val-contracts` para `VAL-02`, `feat/val-infra-migrations` para `VAL-03`, `feat/val-core-decision` para `VAL-04` e `VAL-05`), sempre com controlo de contratos antes do código, paragem antes de *commit* e registo no [`ai-sessions.csv`](../evidence/ai-sessions.csv).

##### Resumo verificável das minhas sessões no `ai-sessions.csv`

No corte de `main` (`701236f`), o [`Documentation/evidence/ai-sessions.csv`](../evidence/ai-sessions.csv) contém **174 linhas** no total, das quais **11** são de João Santos:

| Sessão | Data | Fase(s) | Autonomia | Interv. | *Findings* (ac./rej.) | Defeitos (`by`) | Retrabalho | `effort_min` | PR / Branch |
|---|---|---|---:|---:|---:|---|---:|---:|---|
| `S-20261209-41` | 2026-12-09 | `design;docs` | A2 | 1 | 1 / 0 | 0 (`n/a`) | 0 | 20 | PR #36 (`ADR-0001`) |
| `S-20261209-42` | 2026-12-09 | `design;docs` | A2 | 1 | 1 / 0 | 0 (`n/a`) | 0 | 20 | PR #37 (`ADR-0004`) |
| `S-20261210-41` | 2026-12-10 | `requirements;design;docs` | A2 | 2 | 9 / 0 | 0 (`n/a`) | 0 | 60 | PR #45 (`VAL` PL6) |
| `S-20261210-42` | 2026-12-10 | `review;requirements;design;docs` | A3 | 2 | 12 / 0 | 12 (`ai-review`) | 1 | 80 | PR #45 (`VAL` revisão) |
| `S-20261210-43` | 2026-12-10 | `review;contracts;docs;merge` | A3 | 4 | 2 / 0 | 0 (`human`) | 1 | 45 | PR #45 (2 rondas + #49/#57) |
| `S-20261211-41` | 2026-12-11 | `requirements;design;docs` | A2 | 2 | 6 / 0 | 0 (`n/a`) | 0 | 30 | PR #51 (`OCC` PL6) |
| `S-20261211-42` | 2026-12-11 | `review;requirements;design;docs` | A2 | 1 | 10 / 0 | 10 (`ai-review`) | 1 | 80 | PR #51 (`OCC` revisão) |
| `S-20261211-43` | 2026-12-11 | `review;docs` | A2 | 3 | 1 / 0 | 0 (`n/a`) | 0 | *(vazio)* | PRs #93, #95, #96 |
| `S-20261211-44` | 2026-12-11 | `contracts;docs` | A2 | 0 | 0 / 0 | 0 (`ai-review`) | 1 | *(vazio)* | PR #97 (`VAL-02`) |
| `S-20261211-45` | 2026-12-11 | `implementation;testing` | A2 | 0 | 0 / 0 | 0 (`ai-review`) | 1 | *(vazio)* | PR #103 (`VAL-03`) |
| `S-20261211-46` | 2026-12-11 | `ci;debugging;review` | A2 | 1 | *(vazio)* | 2 (`ci`) | 2 | *(vazio)* | PR #103 (CI + Princípio 20) |
| **Total em `main`** | | **11 sessões** | **9 A2 / 2 A3** | **17 / 11** | **42 / 0** *(10/11)* | **24 / 11** | **7 / 11** | **335** *(7/11)* | |

**Sessões em PR aberto ainda por integrar (`origin/feat/val-core-decision`, PR #111):** fora do total de `main` acima existem duas sessões adicionais — `S-20261211-47` (`TASK-VAL-04`, testes vermelhos `VAL_RED=1` e `validation.md`, `A2`, 1 intervenção humana, 40 min) e `S-20261211-48` (`TASK-VAL-05`, módulo `validations` no `core-api`, `A2`, 1 intervenção humana, 60 min) — bem como o preenchimento retroativo de `effort_min` humano nas sessões `S-20261211-43` (20), `-44` (30), `-45` (70) e `-46` (20), o que perfaria 13 sessões e 575 min após integração.

##### Intervenções humanas e desvios ou defeitos apanhados

- **Revisão independente das specs (`S-20261210-42` e `S-20261211-42`):** os 22 *findings* (`R-01..R-12` em VAL e `R-01..R-10` em OCC, todos decididos por mim) apanharam erros técnicos que teriam bloqueado a implementação: assinatura SQL inválida `pg_advisory_xact_lock(uuid, uuid)` (corrigida para `hashtextextended` → `bigint`), sobrescrita destrutiva de `status = 'completed'` em `validation_attempts` (`DD-03`), colisão de prefixo no proxy (`/api/validation/*`), colocação indevida de teste destrutivo em `scripts/e2e/` em vez de `scripts/demo/`, truncagem silenciosa de microssegundos no cursor *keyset* de `GET /v1/validations` (`to_char(..., 'US')`), função `getTripAcceptedValidations` órfã entre specs e omissão de `DEFAULT_TRIP_CAPACITY` em `compose.yaml`.
- **Revisões humanas entre pares (`PR #45`, `PR #51`):** duas rondas no PR #45 (Bruno, Miguel, Gonçalo e David) trouxeram a inclusão de `staffAccountId` no `request_hash` canónico, a integração de `audit.record(tx, ...)` com resposta `401` para conta `staff` inexistente (`FD-09`/`FD-12`), o estado `core_error` em `500` e o bloqueio de `/api/validation/metrics` e `/ready` no Nginx. No PR #51, a segunda leitura (`R-11` e `R-12`, Miguel e Bruno) corrigiu a inconsistência de validação UUID em `/v1/trips/{id}/occupancy` para UUID v7 (`400 invalid-id`, alinhado com `NET`).
- **Falhas de CI e Princípio 20 no PR #103 (`S-20261211-46`, commit `b42b3a4`):** ao integrar a migração `ticket_validations` em `metro_core`, o CI falhou em `ticketing.migration.test.ts` porque o filtro existente `name.startsWith('ticket')` capturava também a nova tabela `ticket_validations`. Em cumprimento do princípio 20, o ajuste do filtro para `name.startsWith('ticket') && name !== 'ticket_validations'` foi registado e aprovado pelo Bruno no PR #103 (sem alterar a verificação das 3 tabelas de bilhética). No mesmo PR, a conciliação com `main` (PRs #101 e #102) corrigiu variáveis de ambiente e `MIGRATE_ON_START='true'` no `compose.yaml` para passar `dev-secrets.test.mjs` e `container-smoke`.
- **Decisões humanas antes dos testes e implementação (`PR #111`, `S-20261211-47`/`48`):** antes de escrever `TASK-VAL-04`, aprovei quatro decisões em aberto (duplo HTTP na fronteira interna do Core nos testes de `validation-service`, passagem de `CORE_API_URL`/`CORE_TIMEOUT_MS` via `process.env` sem alterar `src/`, esquema `VAL_RED=1` + `todo`, e campos de topo nos logs JSON de `AC-22` + asserções de `audit_log`). Na implementação de `TASK-VAL-05`, optou-se por preservar `2000/5000 ms` no *pool* partilhado (`db.ts`) para não quebrar `db.test.ts`, aplicando `statement_timeout=1500ms` por transação no repositório de validações.

##### Reflexão crítica

- **Onde a IA acelerou:** na produção estruturada de ADRs, especificações SDD, OpenAPI 3.1 e esquemas JSON draft 2020-12; na revisão independente em sessão limpa (22 *findings* substantivos detetados antes da primeira linha de código); e na geração rápida de suites de aceitação e código de infraestrutura a partir de critérios fechados.
- **Onde falhou ou abrandou:** na coordenação com alterações paralelas noutros branches (`ai-sessions.csv`, `compose.yaml`, e o filtro de `ticketing.migration.test.ts` que só rebentou no CI do PR #103); em pressupostos de ambiente local (Docker Desktop desligado em `VAL-03`, `node` fora do `PATH` por omissão nalgumas sessões, e testes `SIGTERM` falhando em Windows); e em detalhes subtis entre módulos partilhados (como `db.test.ts` vs. *timeout* específico de validação, ou a evolução de `main` entre rondas de revisão).
- **O que mudaria num projeto futuro:** (1) fechar contratos e fundações de migração/infraestrutura (`VAL-02`/`VAL-03`) nos primeiros dias para evitar acumulação de PRs e merges no último dia; (2) evitar filtros por prefixo em testes de migração partilhados (verificar antes a presença exata do subconjunto esperado); (3) substituir o registo único em `ai-sessions.csv` por ficheiros por membro consolidados no CI para eliminar conflitos repetitivos de merge; e (4) garantir ambiente Docker/PostgreSQL local ativo desde o primeiro PR de código para não diferir validações de BD para o CI.

---

#### Contributo individual (João Santos)

| Área | Trabalho realizado e estado verificável em `701236f` | Evidência (PRs / ficheiros) |
|---|---|---|
| **Requisitos iniciais (M1)** | Criação e edição inicial da especificação de requisitos do projeto. | Commits `0c07ce1`, `268aabd`, `246c0e0`, `eeb9ee3` em `main`. |
| **Decisões arquiteturais (ADRs)** | Autoria do **ADR-0001** (chamada síncrona 3 s / 1 tentativa / sem *circuit breaker* e atualização do princípio 10) e do **ADR-0004** (bases privadas e transação ACID única no Core). | [PR #36](https://github.com/BrunoX1201/MetroIsJustABus/pull/36) (`a35315b`), [PR #37](https://github.com/BrunoX1201/MetroIsJustABus/pull/37) (`38cbf45`); [`0001-validation-service-core-call.md`](../adr/0001-validation-service-core-call.md), [`0004-private-data-and-validation-authority.md`](../adr/0004-private-data-and-validation-authority.md). |
| **Especificação e contratos `ticket-validation` (`VAL`)** | Especificação PL6 completa (`requirements.md`, `design.md`, `tasks.md`, `review.md` com 12 *findings* e 2 rondas de revisão da equipa) e contratos `TASK-VAL-02` (OpenAPI 3.1 em `validation-service.yaml`/`core-api.yaml`, alinhamento de `auth-token.md`/`conventions.md` e 5 esquemas JSON draft 2020-12). | [PR #45](https://github.com/BrunoX1201/MetroIsJustABus/pull/45) (`675329e`), [PR #97](https://github.com/BrunoX1201/MetroIsJustABus/pull/97) (`292427b`). |
| **Implementação e testes `ticket-validation` (`VAL`)** | **Em `main`:** `TASK-VAL-03` (infraestrutura do `validation-service`, `config.ts`, `db.ts`, `migrate.ts`, `migrate-cli.ts`, migrações em `metro_validation` e `metro_core`, 25 testes unitários/processo + 11 testes de migração, e correção de CI/Princípio 20). **Em PR aberto #111 (`origin/feat/val-core-decision`, por integrar):** `TASK-VAL-04` (testes vermelhos `VAL_RED=1` e `Ajv2020` + `validation.md`) e `TASK-VAL-05` (módulo `validations` no `core-api`, `tripExists` em `network`, 22/22 testes do Core a verde). *Nota:* a preparação de proxy/smoke (`VAL-10`) foi integrada pelo Gonçalo no PR #101 (`75bd15e`); `TASK-VAL-06..09`, `VAL-11` e `VAL-12` permanecem por concluir no corte `701236f`. | Em `main`: [PR #103](https://github.com/BrunoX1201/MetroIsJustABus/pull/103) (`b919b38`). Em PR aberto: `origin/feat/val-core-decision` (`a0bbb63`, `9500315`). |
| **Especificação e fecho `occupancy-usage` (`OCC`)** | Decisão funcional (`FD-01..06`, capacidade `50`, aritmética inteira exata), consolidação PL6 e revisão independente (`R-01..R-10`) sobre o rascunho inicial do Gonçalo; fecho formal de `TASK-OCC-01` e aceitação de `R-12` (UUID v7 `400 invalid-id`). *Nota:* a implementação das fases 1 e 2 de OCC em `main` (PRs #105 e #109) foi realizada pelo Bruno sobre esta spec. | [PR #51](https://github.com/BrunoX1201/MetroIsJustABus/pull/51) (`bd0bb34`), [PR #95](https://github.com/BrunoX1201/MetroIsJustABus/pull/95) (`bd1568d`). |
| **Revisões e confirmações transversais** | Confirmação formal das 22 decisões `FD/DD` de `accounts-access` (`TASK-ACC-01`), confirmação de `FD-04` em `staff-management`, revisões/aprovações de PRs dos colegas (`#49`, `#57`, `#66`, comentários de conciliação nos `#89` e `#90`). | [PR #93](https://github.com/BrunoX1201/MetroIsJustABus/pull/93) (`79e1c26`), [PR #96](https://github.com/BrunoX1201/MetroIsJustABus/pull/96) (`36a5b2e`), [`ai-sessions.csv`](../evidence/ai-sessions.csv). |
| **Relatório final** | Redação das secções de interação síncrona/decisões arquiteturais, testes e verificação globais, processo com IA (sessões individuais) e contributo individual. | [`Documentation/report/joao.md`](joao.md) (branch `docs/joao-final-report`). |

