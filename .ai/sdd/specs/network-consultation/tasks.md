# Tarefas — Consulta da rede (`network-consultation`)

**Requisitos do projeto cobertos:** FR-1, FR-2, FR-3 · NFR-1, NFR-5, NFR-6 e NFR-8 transversais · **Estado:** PL6 aprovada no PR #46. TASK-NET-01 concluída · 2026-12-11

Referências: [requisitos](requirements.md), [design](design.md), [revisão](review.md) e [OpenAPI](../../../../backend/contracts/openapi/core-api.yaml). David é dono de NET. NET-01 ficou concluída com a aprovação humana da PL6 do plano base pelo Bruno, registada em `review.md`. David confirmou no Step 5 as oito leituras da DD-13, a divisão de responsabilidades e o HTTP dos dois detalhes, na sequência do acordo com Miguel. OQ-9 fica restrita à salvaguarda de vigência e às listas Should. Os acordos de integração, a infraestrutura que os suporta e as provas conjuntas são dependências nas tarefas indicadas.

Regras para quem executa (humano ou agente):

- Uma tarefa de cada vez em commit/PR pequeno, com Conventional Commits e trailer `Agent-Session` para commits de agente.
- Testes primeiro. Executar os casos antes da implementação e registar a falha por asserção em `validation.md`. Falhas de ambiente ou carregamento não demonstram uma falha de aceitação.
- Alterações a testes e critérios de aceitação exigem justificação registada e aprovação humana.
- Os comandos abaixo são condições futuras de conclusão. `npx tsx --test` usa o executor existente e os caminhos propostos para os novos testes. A execução de integração requer PostgreSQL descartável configurado por `TEST_DATABASE_URL`.

**Alvo mínimo NET:** TASK-NET-01 a 13 e TASK-NET-15 a 19 e TASK-NET-21 nas partes NET. Demonstrar os AC do plano base, incluindo consulta pública na web por linha/paragem e viagem com horas ordenadas, materialização e previsão, dados operacionais, histórico local, erros e isolamento. **Aceitação integrada da §9.1:** AC-10 e AC-21 no detalhe exigem TASK-NET-14 e 20 com Miguel. A evidência de AC-19 (métricas), AC-20 (publicação) e AC-22 (validador) depende ainda dos respetivos módulos.

## Cobertura

| Projeto | Requisito | AC | Design | Tarefas de implementação | Tarefas de validação |
|---|---|---|---|---|---|
| FR-1 | REQ-NET-01 | AC-01, 08, 09 | §§2–4 | NET-09, 13 | NET-08, 12, 15, 16 |
| A-01, NFR-5 | REQ-NET-02 | AC-01, 02, 04, 05, 08, 09, 22 | §§4, 7 | NET-09, 11, 13, 18 (resolução local de AC-22) | NET-08, 10, 12, 15–17, 22 |
| FR-2 | REQ-NET-03 | AC-02, 03, 08, 09, 10, 14, 16, 18 | §§3–5 | NET-05, 11, 13, 20 | NET-04, 10, 12, 14–16, 17 |
| FR-3 | REQ-NET-04 | AC-04, 08, 09–12, 16, 17 | §§3–5 | NET-05, 11, 13, 18, 20 | NET-04, 10, 12, 14–17 |
| FR-2/3 | REQ-NET-05 | AC-05, 08, 09, 14, 18 | §§3–4 | NET-11, 13 | NET-04, 10, 12, 15–17 |
| FR-2/3, convenções | REQ-NET-06 | AC-06, 13, 14, 17, 19 | §§4, 7 | NET-03, 09, 11, 18, 19 | NET-02, 08, 10, 16, 17, 21 |
| D-05, DV-12, FR-23 | REQ-NET-07 | AC-07, 10, 20 | §§3–4, 7 | NET-07, 18, 20 | NET-06, 14, 16, 22 |
| FR-2/3 | REQ-NET-08 | AC-16–18, 22 | §§3–5, 7 | NET-11, 18 | NET-10, 16, 17, 22 |
| FR-1/2/3, DV-11 | REQ-NET-09 | AC-15 | §3 | NET-07 | NET-06, 16 (catálogo no ambiente de entrega) |
| NFR-1/5/6/8 | REQ-NET-10 | AC-09, 19 | §§7–9 | NET-03, 11, 19 | NET-02, 15, 16, 21 |
| FR-4/6/7/8 (integração) | REQ-NET-11 | AC-10, 21 | §4 | NET-11, 20 | NET-10, 14, 16, 20 |

## Ordem e dependências

```text
01 → 02 → 03 → 06 → 07
01 → 04 → 05
01 + 03 → 08; 07 + 08 + ACC-04 → 09
05 + 07 → 17 → 18
05 + 07 + 08 → 10; 09 + 10 + 18 → 11 (partes base e leituras DIS confirmadas)
01 + 08 → 12; 09 + 11 + 12 → 13
03 + 11 → 21 → 19 (instrumentação partilhada ADR-0011/OBS)
11 + 13 → 15 (stack OBS para os ensaios)
11 (oito leituras DIS confirmadas) → DIS-09 → DIS-11
11 → 14; 14 + 13 + DIS-11 → 20 (prova conjunta DIS-12/16)
07 + 18 → 22 (local)
07 → VAL-03; 07 (fixtures concretas) → VAL-04; 09 + 11 → VAL-11
22 (integrada) requer publicação STF, VAL e ocupação conforme o cenário
03 + 05 + 07 + 09 + 11 + 13 → 16 (plano base)
15 + 19 + OBS-06/08 → 16 (evidência OBS/stack)
```

Os números abreviam `TASK-NET-nn`. As dependências locais seguem a tabela. As evidências de 15, 19, 20 e 22 juntam-se a 16 para os cenários integrados correspondentes. A decisão sobre a inversão de março condiciona somente os subcasos de NET-04/05, NET-17/18 e a prova específica de seed/publicação e efeitos. As conversões individuais AC-11/12 seguem DV-11.

## Lista

| ID | Tarefa | Requisitos / AC | Área | Depende de | Concluída quando… |
|---|---|---|---|---|---|
| TASK-NET-01 | **Revisão humana e contratos — concluída.** Bruno aprovou FD-01 a FD-08, DD-01 a DD-07, OpenAPI e tarefas sobre `56ad4b2` no PR #46. | Todos | Spec NET e OpenAPI | Revisão humana concluída | OQ-8 fechado em `review.md`; reparos documentais e verificações em `validation.md`. |
| TASK-NET-02 | **Fundação Red — concluída por reutilização.** Auditoria de TP-03/04/05, ACC e #70. David confirmou que não se criam testes Red sem lacuna funcional demonstrada. Os testes existentes do Core e da biblioteca partilhada e o typecheck do Core passaram; ver `validation.md`. A asserção TP restringe-se a tabelas `ticket*`. | AC-06/09/19 (suporte) | Core partilhado | 01 | Fundação existente verificada; lacunas dos AC atribuídas a NET-08/10, NET-15 e NET-21/19. |
| TASK-NET-03 | **Fundação Green — concluída por reutilização integral.** David aprovou o encerramento com base na NET-02. Reutilizam-se a configuração, o arranque e fecho do Core, o pool, as transações, as migrações one-shot, as fixtures, a autenticação e Problem Details partilhados. | REQ-NET-06/10 | Core partilhado | 02 | Verificações aplicáveis de 02 passaram em PostgreSQL descartável e o typecheck do Core passou. A inspeção confirmou um único arranque e pool. Ver `validation.md`. |
| TASK-NET-04 | **Calendário Red — concluída.** David aprovou os sete testes: variante semanal (AC-02), feriado e conversão sazonal (AC-03), lacuna de março (AC-11), repetição de outubro (AC-12), horas estendidas (AC-18), limites civis (FD-03/DD-04) e independência de `TZ` (DD-04). OQ-11 continua pendente. | AC-02/03/11/12/18 (parcelas unitárias) | Calendário | 01 | Com `NET_CALENDAR_RED=1`, sete asserções falharam por operações ausentes (exit 1). Modo normal: sete `todo` (exit 0). Ver [matriz e provas pendentes](validation.md#task-net-04--calendário-red). |
| TASK-NET-05 | **Calendário Green — concluída.** Seleção da variante semanal, decomposição das horas estendidas, conversão em Lisboa e limites civis. Removidos os marcadores `todo` e `NET_CALENDAR_RED`. Preservadas as asserções funcionais aprovadas. | AC-02/03/11/12/18 (parcelas unitárias) | Calendário | 04 | Sete testes passaram, zero falhas e zero `todo`. OQ-11 continua pendente. Ver [evidência Green](validation.md#task-net-05--calendário-green). |
| TASK-NET-06 | **Persistência e seed Red — concluída.** David aprovou os cenários A–I e a execução Red em PostgreSQL descartável. Os quatro JSON originais foram conferidos. Ficaram escritos 11 testes de esquema, histórico, seed, fixture, repetição sem escritas, incompatibilidade, rollback, concorrência e retenção. | AC-07/15/20 (local) | PostgreSQL real | 03, ADR-0006 aceite | Com `NET_STORAGE_RED=1`, 11 asserções de catálogo observaram a ausência das oito tabelas NET (exit 1). Modo normal: 11 `todo` (exit 0). Ver [evidência Red](validation.md#task-net-06--persistência-e-seed-red). |
| TASK-NET-07 | **Migrações e seed Green — integração operacional preparada e verificada em simulação.** Oito tabelas, instalação transacional, fixture D0/D1 independente, seed one-shot em produção e seed após migração no Compose de desenvolvimento. | AC-07/15/20 (local) | Core, seed e deployment | 06 | 26 testes NET passaram em PostgreSQL descartável. A simulação comprovou ordenação, falha antes da promoção e recuperação sem novo seed. O ensaio real em contentores e a prova do catálogo no ambiente de entrega continuam pendentes. Ver [integração operacional](validation.md#task-net-07--integração-operacional-do-seed). |
| TASK-NET-08 | **Catálogo Red — concluída.** Os 12 casos HTTP aprovados por David falharam por asserção funcional após as migrações e a validação da fixture em PostgreSQL descartável. | AC-01/13; UUIDs inválidos | HTTP Core | 01, 03, 07 | Red com exit 1 e 12 falhas esperadas. Em modo normal, 12 casos ignorados com exit 0 e sem preparar a BD. A prova Green fica em NET-09. Ver [validação NET-08](validation.md#task-net-08--catálogo-red). |
| TASK-NET-09 | **Catálogo Green — concluída.** Listagens e detalhes públicos de linhas e paragens no Core, com consultas só de leitura e os 12 casos na suite normal de integração. A revisão do PR #88 acrescentou ordenação determinística por código e por sentido/número de percurso. | AC-01 e componente de catálogo do AC-13 | HTTP Core | 07, 08, TASK-ACC-04 | 12 casos HTTP e 3 testes adicionais de ordenação passaram em PostgreSQL descartável. A prova do catálogo operacional no ambiente de entrega fica em NET-16. Ver [validação NET-09](validation.md#task-net-09--catálogo-green). |
| TASK-NET-10 | **Consultas Red — concluída localmente.** Validar contrato, variantes, detalhe concreto e por horário/data, vazio, previsão e resultados mistos por paragem. Verificar a igualdade `id = tripId = trips.id` em concretos e nulidade dos dois IDs em previsões, nos detalhes, lista por linha e passagens, e testar as entradas inválidas de AC-06. Exercitar com fixtures as oito funções NET/DIS, incluindo ausência de escrita em `occurrences` e distinção dos UUIDs recorrente e concreto e percursos por ocorrência (DD-13). | AC-02–06/13/14/16–18 | HTTP Core | 05, 07, 08 | D23 verificou 2 aprovações e 10 falhas funcionais nos 12 cenários. Ver [execução Red](validation.md#task-net-10--execução-red). |
| TASK-NET-11 | **Consultas Green — concluída localmente, integração pendente de revisão e PR.** Ligar a resolução de planos às listas, detalhes e passagens por data civil, reutilizar as oito leituras NET/DIS integradas no PR #99 e aplicar os UUIDs fixos de referência. | AC-02–06/13/14/16–18 | HTTP Core | 09, 10, 18 | D24 verificou 12/12 em PostgreSQL descartável. Os dois detalhes expõem a vista base `scheduled`; a aplicação dos efeitos DIS fica em NET-14/20. Ver [execução Green](validation.md#task-net-11--consultas-green). |
| TASK-NET-12 | **Frontend Red.** Navegação e estados de carregamento, vazio, erro e detalhe por ambas as identidades. | AC-08 | Web | 01, 08 | `npx tsx --test frontend/test/network-navigation.test.ts` falha por asserção. |
| TASK-NET-13 | **Frontend Green.** Ligar a web ao catálogo, horários e detalhes públicos. | AC-08 | Web | 09, 11, 12 | Comando de 12 e build web passam. AC-08 é reproduzido no browser pelo proxy. |
| TASK-NET-14 | **Perturbações Red — execução local aprovada.** Exercitar detalhe persistido e previsão, esquema HTTP, `plannedAt` e `expectedAt`, precedência, cessação, chave horária/data e zero escritas pelas leituras. Articular DIS AC-36/37 com as leituras e a prova agregada. | AC-10/21 | Core, DIS | 11; OQ-9 apenas para o subcaso da salvaguarda | D30: 12 executados, 3 aprovados, 9 falhas funcionais na vista HTTP, 0 ignorados. Resultado aprovado por David antes do Green. |
| TASK-NET-15 | **Isolamento.** Comparar respostas de referência em ensaios independentes com notificações e com RabbitMQ indisponíveis. | AC-09 | Sistema | 11, 13, stack e coordenação OBS-06/08 | `npx tsx --test backend/core-api/test/integration/network-isolation.test.ts` confirma equivalência. Registar paragem e reposição. |
| TASK-NET-16 | **Validação final.** Correlacionar AC, comandos e resultados. Registar integrações pendentes separadamente. | Todos | Spec NET e CI | 03, 05, 07, 09, 11, 13; 15/19 e OBS-06/08 para isolamento/telemetria; 20 para AC-10/21; 22 para AC-20/22 integrados; infraestrutura OBS para métricas de AC-19 | `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` executados e resultados em `validation.md`. Verificar em ambiente de entrega, após carregar o seed operacional, que `GET /api/v1/lines` devolve U1, U2, U3, S1 e S2. Registar ambiente e resultado; confirmar CI com PostgreSQL e smoke conforme disponibilidade. |
| TASK-NET-17 | **Materialização Red — concluída.** Os 12 casos ativos aprovados por David falharam por asserção de existência do módulo após migrações e preparação das fixtures em PostgreSQL descartável. | AC-16/17/18/22 (local) | Serviço/repositório | 05, 07; OQ-11 apenas para o subcaso da inversão persistida | Red com exit 1, 12 falhas esperadas e um caso ignorado por OQ-11. Modo normal com 13 casos ignorados e exit 0. As provas de comportamento ficam em NET-18. Ver [validação NET-17](validation.md#task-net-17--materialização-red). |
| TASK-NET-18 | **Materialização Green — concluída.** Resolução local, leitura histórica e identidade concreta com seleção publicada e coordenação por horário segundo ADR-0015. | AC-16/17/18/22 (local) | Serviço/repositório | 17, ADR-0015; OQ-11 para o caso de março | 12 casos ativos passaram em PostgreSQL descartável, incluindo concorrência, rollback após escrita e previsões sem tentativas de escrita. A prova de março e as integrações HTTP, STF, VAL e DIS continuam pendentes. Ver [validação NET-18](validation.md#task-net-18--materialização-green). |
| TASK-NET-19 | **Observabilidade Green.** Ligar a NET à instrumentação partilhada ADR-0011 e a Problem Details ADR-0012. A integração de métricas, latência por rota, diagnóstico e ensaios de falhas de stack fica em NET-16 com OBS-06/08. | AC-19 | Core, OBS | 21, fundação partilhada OBS e ACC aplicável | Asserções locais de 21 passam para logs, filtragem e correlação. |
| TASK-NET-20 | **Perturbações Green — componente HTTP validada localmente com DIS-12.** Os dois detalhes usam `effectiveFor` e preservam o plano original. DIS calcula e seleciona os efeitos. O frontend #106 já apresenta os campos. | AC-10/21 | Core, web, DIS | 14, 13, TASK-DIS-11; prova com DIS-12/16 | D31: 12/12 casos HTTP com PostgreSQL real. A prova conjunta no browser de §9.1/DIS-15/16 e AC-26 continua pendente. A vista nas listas pertence à extensão Should REQ-DIS-16. |
| TASK-NET-21 | **Observabilidade Red.** Com a infraestrutura OBS integrada, exercitar os pedidos NET de sucesso e erro, ignorar o trace externo, formato do novo ID, correlação de cabeçalho, Problem Details e logs JSON, filtro de dados sensíveis e caminho público de `instance` sem query. | AC-19 | Core | 03, 11; contrato ADR-0011/0012 | `npx tsx --test backend/core-api/test/integration/network-observability.test.ts` falha por asserção nas lacunas. |
| TASK-NET-22 | **Consumidores integrados.** Verificar publicação elegível e ambos os ordenamentos da corrida com materialização, invariantes de linha, variante e origem, e disputa concorrente da mesma identidade original por horários distintos. No fluxo VAL, verificar seleção por linha/data, `materialized: true`, FKs concretas, verificação por serviço NET com o cliente da transação em curso, chamada única de 3 s, `503` com `Retry-After`, repetição idempotente pelo cliente e a fronteira ACID de decisão, consumo, registo e ocupação. Preparar os casos antes das ligações. | AC-20/22 (integrados) | Sistema, STF e VAL | 07, 18, ADR-0001/0004; OQ-12/13; David (STF), João (VAL/ocupação) e Bruno (autenticação/bilhete) | Os cenários ponta a ponta de AC-20/22 passam com serviços e transações reais e os comandos ficam em PL7. |

## Tarefas bloqueadas ou condicionadas

- **NET-06/07:** coordenar numeração e compatibilidade da migração, conservando 001 e seguindo ADR-0010. A asserção TP já restringe o conjunto a nomes `ticket*`; futura execução integrada valida a combinação.
- **NET-09/11 e HTTP subsequente:** ACC-04 foi entregue em #59; #63 integra autenticação real no Core. Mantém-se a dependência NET-09 → ACC-04 e são aplicáveis ADR-0012 e as dependências NET locais.

- **OQ-11 (NET-17/18 e publicação):** Bruno, David e Miguel concordaram em manter a ordem por posição ao aplicar DV-11. A confirmação formal da equipa e a prova integrada da ordem persistida continuam pendentes. O teste de calendário cobre os dois instantes da inversão sem depender da materialização.
- **NET-10/11 e NET-14/20 (integração DIS):** as oito leituras e o HTTP dos detalhes estão confirmados. OQ-9 condiciona apenas o cenário da salvaguarda residual e a extensão Should. #41 integrou FD-02, DD-13 e a expansão de desvios. DIS-09 consome as leituras entregues por NET-11. NET-20 consome DIS-11 e prova a §9.1 com DIS-12/16. A representação dos detalhes foi confirmada por Miguel. As listas mantêm-se uma extensão Should.
- **NET-19/21:** OBS-04 (#64) e OBS-06 (#67) continuam em PR, pelo que a instrumentação, métricas e readiness em causa não estão confirmadas na main. NET-15/16 coordenam a evidência de falhas com OBS-06/08 e a stack. #68 e #69 entregam a biblioteca de eventos e notificações; a vista efetiva continua dependente de DIS.
- **NET-22:** publicação e auditoria são de David em `staff-management`. O fluxo do validador e a capacidade são de João em `ticket-validation` e `occupancy-usage`. João confirmou a seleção pela consulta pública e a verificação de `trips.id` por NET na transação em curso. Alinhar a assinatura exata (OQ-12). A entrega do plano base é independente.
- **NET-16:** a prova de catálogo no ambiente de entrega requer seed operacional carregado. Em produção aplica-se o passo dedicado por base do ADR-0010 integrado, coordenado com a plataforma. A validação local pode decorrer independentemente.
