# Validação — Consulta da rede (`network-consultation`)

**Estado:** TASK-NET-01 documentada, TASK-NET-02 concluída por reutilização de testes existentes e TASK-NET-03 concluída por reutilização integral da fundação. Validação dos AC NET de ponta a ponta pendente.

## Âmbito e rastreabilidade

TASK-NET-01 regista a aprovação de Bruno em OQ-8 e verifica a alteração editorial do OpenAPI. A matriz em [tasks.md](tasks.md#cobertura) conserva 11 REQ, 22 AC e 22 tarefas. Os critérios de implementação serão verificados nas tarefas respetivas.

## Evidência de execução

| Comando ou verificação | Resultado |
|---|---|
| Redocly 2.89.0 CLI, `lint backend/contracts/openapi/core-api.yaml` | Código 0. Cinco avisos sobre ausência de resposta 4xx em `/metrics`, `/ready`, `/v1/ticket-types`, `/v1/lines` e `/v1/stops`. |
| Redocly `bundle` para JSON temporário e `jsonschema 4.25.1` | Passaram os meta-schemas oficiais OpenAPI 3.1 `schema/2025-11-23` e `schema-base/2025-11-23`, usando as referências oficiais. |
| Comparação estrutural dos dois bundles, antes e depois | A única diferença foi em seis `description` de erros NET. Operações, schemas, códigos e exemplos preservados. |
| Verificação documental e `git diff --check` | IDs, cobertura REQ/AC/TASK, referências locais e grafo sem ciclos verificados. CSV com 18 colunas e IDs únicos. |

A proposta OQ-11 continua pendente e só condiciona o cenário de inversão.

## TASK-NET-02 — Auditoria e prova da fundação

David Gregório aprovou expressamente a conclusão da NET-02 sem criar testes Red redundantes. A auditoria e a reexecução não identificaram uma lacuna funcional da fundação que exija alteração de produção. A prova de regressão reutiliza os testes de TP, ACC e da biblioteca partilhada.

| Componente | Testes e cobertura reutilizada | Limite |
|---|---|---|
| Configuração e arranque | `config.test.ts` e `index.test.ts` verificam configuração e recusa de arranque inválido. `index.ts` injeta o pool em `createApp` e fecha-o após o servidor. | O fecho com ligação em uso foi inspecionado no código; não há prova dedicada de sinais. |
| Pool e transações | `infra/db.test.ts` prova configuração de timeouts e classificação de ligações. `db.integration.test.ts` prova commit, rollback, propagação e devolução ao pool. | O descarte do cliente quando falha o próprio rollback foi inspecionado no código. Atomicidade do domínio NET fica nas tarefas de persistência e materialização. |
| Migrações e fixtures | `infra/migrate.test.ts` executa o runner duas vezes em esquema isolado. O runner e as fixtures esperam pelo advisory lock. `ticketing.migration.test.ts` compara as três tabelas apenas depois de filtrar nomes `ticket*`. | A regra TP não abrange as oito tabelas NET. O comportamento da futura migração conjunta fica em NET-06/07. |
| HTTP partilhado | `auth.test.ts` e `problem.test.ts` cobrem rotas públicas, recusa por omissão, Problem Details e prefixo `/api` sem query. TP AC-12, ACC AC-22 e `tickets.routes.test.ts` cobrem `503` com `Retry-After`. O Core também tem um tratamento genérico de 500. | Os tipos específicos NET e os 400 de data/UUID exigem as rotas reais. Atribuídos a NET-08/10. |
| Isolamento e OBS | O Core expõe `/health`. Problem Details inclui `traceId` quando disponível. Há cinco testes OBS com `todo` na suite do Core. | Isolamento com a stack é NET-15. Trace e logs são NET-21/19 e dependem de OBS-04/#64. Métricas/readiness dependem de OBS-06/#67 e a prova de stack coordena-se com OBS-08. |

### Execução

Node `24.14.0`, PostgreSQL nativo `17.2`, branch `test/net-foundation` em `1d862d0`. O daemon Docker não estava acessível. Foram usadas instâncias temporárias em loopback, com porta livre, `initdb.exe -D $data -U metro_net_test --auth=trust --encoding=UTF8 --no-locale` e `pg_ctl.exe -D $data -l $pglog -o "-h 127.0.0.1 -p $port" -w start`. `TEST_DATABASE_URL` apontou apenas à base `postgres` da instância temporária; as fixtures criaram esquemas isolados. A instância foi parada com `pg_ctl.exe -D $data -m fast -w stop`.

| Comando | Resultado observado |
|---|---|
| `npm.cmd test --workspace @metro/core-api` — tentativa inicial autorizada | Exit 1. Módulos ausentes, incluindo `@metro/shared` e `pg`; resultado de ambiente. |
| `node.exe node_modules/tsx/dist/cli.mjs --conditions=development --test backend/shared/src/auth.test.ts backend/shared/src/auth.unconfigured.test.ts backend/shared/src/problem.test.ts` — tentativa inicial | Exit 1. `jose` ausente; resultado de ambiente. |
| `npm.cmd run typecheck --workspace @metro/core-api` — tentativa inicial | Exit 2. `TS2307` para dependências ausentes e diagnósticos associados. |
| `npm.cmd ci` | Exit 0. Dependências instaladas a partir do lockfile, sem alterações de versões ou ficheiros versionados. O npm reportou 10 vulnerabilidades na auditoria, sem correções nesta tarefa. |
| `npm.cmd test --workspace @metro/core-api` — PostgreSQL descartável após `npm ci` | Exit 0. 88 testes: 83 passaram, 0 falharam, 0 ignorados, 5 `todo` de OBS. |
| `npm.cmd test --workspace @metro/shared` | Exit 0. 26 testes: 19 passaram, 0 falharam, 7 ignorados por falta de `TEST_AMQP_URL`. |
| `npm.cmd run typecheck --workspace @metro/core-api` — após `npm ci` | Exit 0. |

Os cinco `todo` do Core são três casos de trace (OBS-04) e dois de métricas/readiness (OBS-06). Estes casos e os sete testes RabbitMQ ignorados ficam fora da evidência de aprovação. **AC-06** tem suporte partilhado verificado e requer prova específica nas rotas NET em NET-08/10. **AC-09** permanece pendente em NET-15. **AC-19** permanece pendente em NET-21/19 e OBS.

## TASK-NET-03 — Encerramento por reutilização integral

David Gregório, responsável NET, aprovou expressamente o encerramento da TASK-NET-03 por reutilização integral. A execução da NET-02 verificou as condições de conclusão: PostgreSQL descartável, 83 testes Core e 19 testes Shared passaram, zero falhas e typecheck do Core com exit 0. A inspeção de `index.ts` confirmou um único arranque e pool, injetado em `createApp({ pool })`.

A decisão preserva a configuração, transações, migrações, fixtures, autenticação e Problem Details existentes. A auditoria não identificou lacunas funcionais da fundação que exijam alterações de produção ou novos testes Red. O encerramento reutiliza a execução já registada em NET-02. Nesta sessão foram repetidas apenas as verificações documentais e do CSV.

## TASK-NET-04 — Calendário Red

Em 2026-12-11, David Gregório aprovou os sete testes, as quatro assinaturas internas, o módulo mínimo com `export {}`, a ativação `NET_CALENDAR_RED=1` (precedente do PR #58) e a execução de processos com fusos distintos. A aprovação mantém OQ-11 pendente e prevê remover os marcadores `todo` e a variável de ativação na NET-05, preservando as asserções funcionais.

| Teste unitário | Rastreabilidade e valores esperados | Primeira operação em falta no Red |
|---|---|---|
| Variante semanal | AC-02, FD-01. De `2026-07-06` a `2026-07-10`: `weekday`; `2026-07-11`: `saturday`; `2026-07-12`: `sunday`. | `getDayVariant` |
| Feriado e sazonalidade | AC-03, FD-01/02. Feriado `2026-12-08` é `weekday`; `05:05:00` locais dá `2026-12-08T05:05:00Z`. No verão, `2026-07-10` às `05:05:37` locais dá `2026-07-10T04:05:37Z`. Ambos com desvio zero e data civil igual à de serviço. | `getDayVariant` |
| Lacuna de março | AC-11, FD-02/DD-04. Em `2026-03-29`, com desvio zero, `01:20:15` avança para `02:20:15` e dá `2026-03-29T01:20:15Z`. Data civil `2026-03-29`. | `resolvePassageTime` |
| Repetição de outubro | AC-12, FD-02/DD-04. Em `2026-10-25`, com desvio zero, a primeira ocorrência de `01:20:15` dá `2026-10-25T00:20:15Z`. Data civil `2026-10-25`. | `resolvePassageTime` |
| Horas estendidas | AC-18, FD-01/02. As horas `24:00:20`, `24:25:00` e `25:29:28` dão `00:00:20`, `00:25:00` e `01:29:28`, todas com desvio 1. Serviço `2026-07-10` (`weekday`), data civil `2026-07-11`, instantes `2026-07-10T23:00:20Z`, `2026-07-10T23:25:00Z` e `2026-07-11T00:29:28Z`, respetivamente. | `splitExtendedTime` |
| Intervalos civis em Lisboa | FD-03/DD-04, suporte a AC-18. `[2026-07-09T23:00:00Z, 2026-07-10T23:00:00Z)` (24 h), `[2026-03-29T00:00:00Z, 2026-03-29T23:00:00Z)` (23 h) e `[2026-10-24T23:00:00Z, 2026-10-26T00:00:00Z)` (25 h). Em cada caso verifica a inclusão da abertura e do último segundo e a exclusão do segundo anterior à abertura e da meia-noite final. | `getCivilDayBounds` |
| Independência de `TZ` | DD-04, suporte a AC-03/11/12/18. As conversões de inverno, verão, março, outubro e da passagem `24:00:20` devem devolver os mesmos valores literais em `UTC`, `America/New_York` e `Asia/Tokyo`. | `resolvePassageTime` |

### Execução

Node `24.14.0`, Windows PowerShell, branch `test/net-calendar` sobre `7cbd7ec`. Nos comandos com `tsx`, a execução final decorreu fora da sandbox porque o seu arranque usa `os.userInfo()`.

| Comando efetivo | Resultado observado |
|---|---|
| Define `$env:NET_CALENDAR_RED = '1'` e executa `npx.cmd tsx --test backend/core-api/src/modules/network/network-calendar.test.ts` | Exit 1. Sete testes, sete `ERR_ASSERTION`, zero sucessos, zero `todo`, zero ignorados. |
| Remove a variável com `Remove-Item Env:NET_CALENDAR_RED -ErrorAction SilentlyContinue` e executa `npx.cmd tsx --test backend/core-api/src/modules/network/network-calendar.test.ts` | Exit 0. Sete testes executados com as mesmas asserções pendentes, sete `todo`, zero sucessos, zero falhas contabilizadas, zero ignorados. |
| `npm.cmd run typecheck --workspace backend/core-api` | Exit 0 após correção da tipagem do auxiliar de teste e reposição das dependências do lockfile. |
| `npx.cmd eslint backend/core-api/src/modules/network/network-calendar.ts backend/core-api/src/modules/network/network-calendar.test.ts` | Exit 0. |
| `npm.cmd ci --offline --no-audit --no-fund` | Exit 0. Reposição das dependências declaradas, sem alterações ao manifesto ou lockfile. |
| `git diff --check` e leitura do CSV com `TextFieldParser` | Exit 0. CSV com 117 sessões, 18 colunas, IDs únicos, registos anteriores preservados byte a byte e `effort_min` vazio na nova sessão. |

Em cada falha Red esperava-se uma função e observou-se `undefined` para a operação indicada na matriz. Os três processos do teste de `TZ` confirmaram o respetivo fuso predefinido pelo `Intl`, importaram o módulo real e terminaram com exit 0. A asserção no processo principal encontrou `resolvePassageTime` ausente. As restantes comparações temporais estão escritas e serão atingidas na NET-05, incluindo a execução real em cada subprocesso. O Red prova a ausência das operações. A correção dos resultados temporais e a execução em Linux continuam por verificar.

As primeiras chamadas a `npx` e `npm` pelos ficheiros `.ps1` foram bloqueadas pela política de execução do PowerShell, sem executar as ferramentas. As chamadas iniciais a `npx.cmd tsx` na sandbox terminaram com exit 1 por `uv_os_get_passwd returned ENOMEM`. A primeira chamada a `npm.cmd run typecheck --workspace backend/core-api` terminou com exit 2, por `TS2322` no auxiliar de teste e `TS2307` no suporte existente de DIS (instalação local com AJV 6 onde era exigido AJV 8). Estes resultados ficam fora da evidência Red.

### Aceitação integrada pendente

- **NET-10/11, HTTP com PostgreSQL.** Provar os `200`, as duas viagens U1 e a origem dos horários em cada variante e no feriado (AC-02/03), e o resultado por linha e paragem na madrugada (AC-18). AC-11/12 ainda requerem verificar os instantes nas viagens concretas com fixtures de transição.
- **NET-17/18, serviço e repositório com PostgreSQL.** Provar a janela de materialização aplicada à data de serviço e o cenário misto de passagens persistidas e projetadas sem duplicação (AC-18).
- **OQ-11.** A passagem de `01:50` local para `01:50Z`, seguida de `02:10` local para `01:10Z` em 29 de março, continua pendente como prova integrada. A equipa ainda tem de confirmar a proposta de manter a ordem por posição. As conversões individuais seguem DV-11.

## TASK-NET-05 — Calendário Green

Base limpa `test/net-calendar` em `53b7aa7` (Red, `S-20261211-D05`). David Gregório aprovou as quatro assinaturas e os sete cenários na NET-04 e autorizou a remoção da infraestrutura Red na NET-05. Foram mantidos os valores esperados e as asserções funcionais. Na revisão do PR #46 e na `main` consultada, OQ-11 continua pendente.

O módulo `backend/core-api/src/modules/network/network-calendar.ts` usa aritmética de calendário com campos UTC, aplica os offsets de `Europe/Lisbon` com `Intl.DateTimeFormat` e devolve instantes ao segundo. A reconversão para Lisboa determina a data civil e permite escolher o primeiro instante no outono e avançar a hora local na lacuna de março. Os limites civis resultam da conversão independente de duas meias-noites consecutivas. O módulo mantém as conversões individuais de DV-11.

| Teste em `network-calendar.test.ts` (NET-04/05) | REQ / AC | Operações | Resultado Green |
|---|---|---|---|
| Variante semanal | REQ-NET-03 / AC-02 | `getDayVariant` | Passou nos sete dias. |
| Feriado e sazonalidade | REQ-NET-03/04 / AC-03 | `getDayVariant`, `resolvePassageTime` | Passou na variante e nos instantes de inverno e verão. |
| Lacuna de março | REQ-NET-04 / AC-11 | `resolvePassageTime` | Passou com `02:20:15` locais e `2026-03-29T01:20:15Z`. |
| Repetição de outubro | REQ-NET-04 / AC-12 | `resolvePassageTime` | Passou com a primeira ocorrência, `2026-10-25T00:20:15Z`. |
| Horas estendidas | REQ-NET-03/05 / AC-18 | `splitExtendedTime`, `getDayVariant`, `resolvePassageTime` | Passou nas três horas, com variante de sexta e passagem civil no sábado. |
| Intervalos civis em Lisboa | REQ-NET-05 / suporte a AC-18 | `getCivilDayBounds` | Passou nos limites semiabertos e nas durações de 24, 23 e 25 horas. |
| Independência de `TZ` | REQ-NET-04/05 / suporte a AC-03/11/12/18 | `resolvePassageTime` | Passou em `UTC`, `America/New_York` e `Asia/Tokyo`. Cada subprocesso confirmou o fuso predefinido, importou a implementação real, executou cinco conversões e terminou com exit 0. Os 15 resultados coincidiram com os valores literais esperados. |

### Execução e regressão

Node `24.14.0`, Windows PowerShell. A execução com `tsx` decorreu fora da sandbox, conforme documentado na NET-04.

| Comando efetivo | Resultado observado |
|---|---|
| `npx.cmd tsx --test backend/core-api/src/modules/network/network-calendar.test.ts`, sem a variável de ativação | Exit 0. Sete passaram, zero falhas, zero ignorados e zero `todo`. O Red original em `53b7aa7` registou sete asserções por operações ausentes, exit 1. |
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0 em todas as workspaces. |
| `npm.cmd test` | Exit 0. 269 testes: 221 passaram, zero falharam, 35 ignorados, 13 `todo`. |
| `npm.cmd run build` | Exit 0 em todas as workspaces. |
| `docker info --format '{{.ServerVersion}}'` | Exit 1. O pipe do daemon Docker Desktop não estava disponível. |
| `git diff --check` | Exit 0. |

Para `npm.cmd test`, foi usado PostgreSQL 17.2 descartável. Foi inicializado com `initdb.exe -D $netData -U metro_net_test --auth=trust --encoding=UTF8 --no-locale` e iniciado com `pg_ctl.exe -D $netData -l $netLog -o "-h 127.0.0.1 -p $netPort" -w start` numa porta local dinâmica. `TEST_DATABASE_URL` apontou apenas à base `postgres` dessa instância. A instância foi parada com `pg_ctl.exe -D $netData -m fast -w stop` e a pasta temporária foi removida após a execução. Os 35 ignorados dependiam de RabbitMQ (`TEST_AMQP_URL` ausente): sete em Shared, dois no Core e 26 em Notifications. Os 13 `todo` existentes pertencem a OBS: cinco no Core, quatro em Validation e quatro em Notifications. As asserções pendentes de OBS continuam a aparecer na saída do runner sob `todo`.

NET-10/11 mantêm as provas HTTP e PostgreSQL, incluindo as viagens U1 e a passagem de madrugada. NET-17/18 mantêm a prova de materialização por data de serviço e a combinação de passagens persistidas e projetadas. A inversão temporal integrada de OQ-11 e a execução desta suite em Linux ficam por verificar.

## TASK-NET-17 — Materialização Red

David Gregório aprovou a matriz local, as três capacidades de serviço, as fixtures, a concorrência, o rollback e a ativação temporária. Corrigiu os casos 5 e 11 da proposta para usarem `u1-Sab-0-512` em `2027-01-09` (`saturday`, sufixos `407` e `507`). O horário tem 15 passagens, de `2027-01-09T06:05:00Z` a `2027-01-09T06:22:53Z`. A previsão de `2026-12-07` usa `u1-DU-0-854`. Os dois planos têm vigência a partir de `2026-12-06`. O caso de materialização obrigatória confirma primeiro a previsão completa do sábado e só depois exige o UUID concreto.

| Casos preparados em `test/integration/network-materialization.test.ts` | Rastreabilidade local | Asserções preparadas |
|---|---|---|
| A · Limites inclusivos e domingo | AC-16, REQ-NET-03/04/08, FD-01/02/06, DD-03/04 | Criação em `2026-12-08`, `2027-01-08` e no domingo `2026-12-13`. UUID v7 concreto, igualdade de IDs, revisão exata e passagens completas. |
| B · Repetição e concorrência | AC-16, REQ-NET-08, FD-06, DD-03/06 | UUID estável, uma revisão corrente por ocorrência e passagens sem duplicados. Duas ligações de trabalho distintas, bloqueio observado por uma terceira, prazos limitados e libertação em `finally`. |
| C · Rollback após escrita | AC-16, REQ-NET-08, DD-03/06 | O trigger posterior à inserção de uma passagem avança uma sequência e lança o erro identificável. Uma ligação independente confirma o rollback integral; a nova tentativa persiste o plano completo. |
| D · Previsão e ausência | AC-17, REQ-NET-04/06/08, FD-05/06 | Previsões com os dois IDs nulos nos dois lados da janela e ausência de plano antes da vigência. Triggers ao nível da instrução e sequência detetam tentativas de escrita mesmo se revertidas. |
| E · Preservação histórica | AC-17, REQ-NET-04/08, FD-06, DD-02/03 | Fora da janela, ambas as chaves devolvem o UUID, a revisão original e todas as passagens. A segunda versão preparada em SQL serve apenas para testar precedência do histórico. |
| F · Horas estendidas e pares mistos | AC-18, REQ-NET-03/05/08, FD-01/02/03/06 | Lobazes em `2026-07-11`, incluindo `2026-07-10T23:00:20Z` para o serviço de sexta. Verificação local dos pares persistido, previsto e elegível, com janela por data de serviço e sem duplicação de ocorrências. |
| G · Resolução concreta requerida | AC-22 local e AC-17, REQ-NET-02/06/08, FD-06 | UUID concreto confirmado numa segunda ligação sem consulta HTTP prévia. `materialization-window-exceeded` para o sábado com plano aplicável mas fora da janela, sem escritas. |
| H · Inversão de março | OQ-11/R-06, FD-02, DD-04 | Caso separado, ignorado até confirmação formal. Posições 1 e 2 conservam `01:50Z` e `01:10Z`, respetivamente. |

O relógio principal fica em `2026-12-09T00:30:00Z`. Os vetores de horas e posições esperados foram fixados a partir da fixture de referência e dos horários originais do PR #84. O teste não chama o calendário de produção para calcular os resultados esperados. Foi preparada a projeção recorrente de inverno em SQL de teste e, para julho, a utilização do instalador da NET-07 depois de integrado. As três capacidades são locais ao Core. A assinatura partilhada com VAL continua em OQ-12.

| Comando efetivo | Resultado observado |
|---|---|
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0 em todas as workspaces. A primeira tentativa deu exit 2 por alargamento do tipo da opção `skip`, corrigido antes da reexecução. |
| `npx.cmd tsx --conditions=development --test backend/core-api/test/integration/network-materialization.test.ts` com `CI=true`, sem `NET_MATERIALIZATION_RED` e sem `TEST_DATABASE_URL` | Exit 0. 13 casos ignorados explicitamente: 12 pela ativação e pré-requisito NET-07 e um pela confirmação de OQ-11. Zero executados, zero falhas, sem preparação da BD. |
| `git diff --check` e validação do CSV | Exit 0. Cabeçalho e 18 colunas preservados, IDs únicos e `effort_min` vazio para a nova sessão. |

A branch `test/net-materialization` partiu de `35864f6`. A NET-07 não estava integrada nesta base. **A execução Red, a preparação PostgreSQL e todas as provas funcionais acima permanecem pendentes.** Após integração, executar a suite com `NET_MATERIALIZATION_RED=1` e `TEST_DATABASE_URL` exclusivamente descartável. Falhas de fixture, ligação ou importação não contam como Red. As provas HTTP de coleção, intervalo civil e deduplicação ficam em NET-10/11. As provas de publicação e de integração VAL ficam nas tarefas próprias, incluindo NET-22.

## Uso de IA

Sessões `S-20261211-D02` (PL6), `S-20261211-D03` (auditoria e execução da NET-02), `S-20261211-D04` (encerramento da NET-03), `S-20261211-D05` (calendário Red) e `S-20261211-D06` (calendário Green). A aprovação humana original da PL6 está ligada em [review.md](review.md).
