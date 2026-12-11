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

## TASK-NET-06 — Persistência e seed Red

David Gregório aprovou os cenários A–I, a interface interna `installNetworkSeed(pool, { sourceDirectory, now })`, os auxiliares e o uso de triggers, sequência e advisory locks no ambiente descartável. A branch `test/net-storage` partiu de `61d479b` (NET-05 Green) e `53b7aa7` (NET-04 Red). Antes da execução, o PR #81 continuava aberto. A `main` remota estava 14 commits à frente da base local `7cbd7ec`, sem alterações reportadas nas migrações ou no contrato NET na comparação consultada. A execução usou a branch atual e as suas migrações.

### Originais e rastreabilidade

Os quatro originais foram lidos localmente na etapa de análise. Os SHA-256 conferem com as entradas do ZIP. Os 1 025 horários, as 16 162 passagens, as 39 paragens, as 5 linhas e os 18 percursos com 412 entradas coincidem com o contrato. Foram verificados os destinos, as associações pelo nome exato, as posições, os horários estendidos, as duas partidas S1 das 07:30:00, as referências do subconjunto de CI e a ausência de colisões na aplicação do mapa de UUIDs. Os testes usam `backend/core-api/seed/metrobus/` como caminho relativo por omissão. O acesso aos ficheiros locais pode ser configurado explicitamente em Red por `NET_STORAGE_SOURCE_DIRECTORY`. A integração dos originais no repositório pertence à NET-07.

| Cenário em `test/integration/network-storage.test.ts` | Rastreabilidade | Asserções funcionais escritas para a NET-07 |
|---|---|---|
| A · Esquema e índices | AC-07/15/20 (suporte) | Colunas e defaults, PKs, unicidades, FKs com `NO ACTION`, índices e predicados. |
| A · Controlos positivos e negativos | AC-07/20 (local) | FKs compostas, `23503`, `23505`, `23502`, `23514`, rascunhos, revisões históricas e defaults. |
| B · Histórico local | REQ-NET-07 / AC-07 | Identidade estável, duas revisões, horários exatos, passagens anteriores preservadas, uma revisão corrente. |
| C · Instalação operacional | REQ-NET-09 / AC-15 | Conjunto completo dos originais, UUIDs, vigência, precisão, destinos e zero ocorrências concretas. |
| D · Partidas simultâneas | REQ-NET-09 / AC-15 | Dois IDs fixos e percursos completos de 25 e 32 passagens. |
| E · Fixture D0/D1 | REQ-NET-09 / AC-15 | Subconjunto U1/U2/U3, 12 viagens e 148 passagens concretas, UUIDs e instantes de referência. |
| F · Repetição compatível | REQ-NET-09 / AC-15 | Vigência original, alterações legítimas preservadas e nenhuma tentativa de escrita. Triggers ao nível da instrução e sequência de teste registam tentativas mesmo se a exceção for capturada. |
| G · Instalação incompatível | REQ-NET-09 / AC-15 | Colisão de identidade e alteração de passagem inicial rejeitadas, sem diferenças no estado. A correção de cada incompatibilidade permite instalar ou verificar o conjunto. |
| G · Rollback após escrita | REQ-NET-09 / AC-15 | Trigger `AFTER INSERT` marca a escrita numa sequência e lança a falha. Uma ligação independente observa o estado inicial restaurado. |
| H · Concorrência | REQ-NET-09 / AC-15 | Sessões independentes, bloqueios observados no PostgreSQL, invisibilidade do estado não confirmado e um conjunto final íntegro. |
| I · Retenção histórica | REQ-NET-07 / AC-20 (local) | Eliminações e alterações de chaves referenciadas rejeitadas, sem cascata e sem perda de referências. |

### Execução

Windows PowerShell, Node `24.14.0`, PostgreSQL `17.2`. Fora da sandbox, inicializei um cluster descartável com `initdb.exe -D $netData -U metro_net_test --auth=trust --encoding=UTF8 --no-locale` e arranquei com `pg_ctl.exe -D $netData -l $netLog -o "-h 127.0.0.1 -p $netPort" -w start`. `TEST_DATABASE_URL` apontou à base `postgres` dessa instância em loopback, numa porta dinâmica. O auxiliar criou e removeu um esquema por teste. O servidor foi parado com `pg_ctl.exe -D $netData -m fast -w stop` e o diretório descartável foi removido.

| Comando efetivo | Resultado observado |
|---|---|
| `npx.cmd tsx --test backend/core-api/test/integration/network-storage.test.ts` com `NET_STORAGE_RED=1` e `NET_STORAGE_SOURCE_DIRECTORY=C:/Users/david/metrobus-json-filtrados` | Exit 1. 11 testes, 11 `ERR_ASSERTION`, zero sucessos, zero ignorados e zero `todo`. |
| Mesmo comando sem `NET_STORAGE_RED` e sem `NET_STORAGE_SOURCE_DIRECTORY` | Exit 0. 11 testes executados com as mesmas asserções pendentes, 11 `todo`, zero falhas contabilizadas, zero sucessos e zero ignorados. |
| `npm.cmd run typecheck --workspace backend/core-api` | Exit 0 após corrigir a tipagem das fixtures e a utilização da API disponível no alvo TypeScript do projeto. Primeira tentativa: exit 2. |
| `npx.cmd eslint backend/core-api/test/integration/network-storage.test.ts` | Exit 0. Primeira tentativa: exit 1 por duas variáveis de desestruturação não utilizadas, depois removidas. |
| `git diff --check` | Exit 0. |

Em todos os casos da matriz, as migrações da branch aplicaram com sucesso e a consulta a `information_schema.tables` devolveu `[]` para o conjunto NET. A asserção esperava `line_stops`, `lines`, `schedule_stop_times`, `schedule_versions`, `stops`, `trip_stop_times`, `trip_versions` e `trips`. A execução parou nessa primeira asserção. As asserções funcionais da matriz, incluindo a chamada ao seed e a leitura dos originais pelo teste, ficam por atingir na NET-07. Os resultados de typecheck e lint iniciais não contam como Red.

### Coordenação e provas pendentes

- **Miguel, DIS R-21.** As migrações DIS e outbox existentes continuam a aplicar. A migração aditiva com FKs para NET, incluindo a âncora na revisão 1, requer coordenação após NET-07 e verificação de dados existentes. A ligação do `NetworkReader` real fica para a integração; as fixtures DIS em memória continuam válidas para o seu âmbito.
- **João, VAL/OCC.** VAL-03 requer o esquema NET-07 com `trips.id` estável e as identidades concretas fixas da fixture. As tabelas `ticket_validations` e `trip_occupancy` referenciam essa identidade. OCC-03 depende também da entrega de VAL.
- **NET-16, NET-17/18, NET-22 e STF.** Continuam pendentes o catálogo por HTTP no ambiente de entrega, a materialização, o duplo corte temporal de revisão (OQ-13), a corrida entre publicação e materialização e a auditoria operacional. OQ-11 continua aberta. As provas de serviço e transação complementam as garantias declarativas de armazenamento.

## TASK-NET-07 — Migrações e seed Green

Base limpa `test/net-storage` em `983d56f` (Red, `S-20261211-D07`). A comparação com a `main` remota, 18 commits à frente da base local `7cbd7ec`, não indicava alterações nas migrações ou no contrato NET. No PR #81, Gonçalo aprovou o calendário e assinalou um conflito com `main`; Miguel pediu validação do formato de hora antes da decomposição. A branch manteve a base existente. David autorizou a NET-07 e aprovou a correção da leitura das colunas ordenadas de `UNIQUE` no catálogo. As expectativas e os controlos SQLSTATE mantiveram-se.

`1797000000002_network.sql` acrescenta as oito tabelas NET, as relações e os índices aprovados, na sequência de DIS/outbox e segundo ADR-0006/0010. `network-seed.ts` valida as origens antes de escrever, aplica o mapa fixo e usa a transação partilhada. O bloqueio transacional da tabela `lines` serializa a decisão de primeira instalação por esquema. A repetição compatível verifica as identidades, a publicação inicial e as passagens sem executar DML. A fixture de integração D0/D1 prepara diretamente o subconjunto aprovado com o calendário NET-05.

| Originais em `backend/core-api/seed/metrobus/` | SHA-256 igual à fonte local |
|---|---|
| `stops.json` | `ee1ec83f47b7365983db9c7a205ed30941fd8b6a6e13fa2788a83f126baa5442` |
| `trips-DU.json` | `54da021ed0e832e3594e41f46475eee9912425ee3d757a138607ffe14f10caf1` |
| `trips-Sab.json` | `14dcbd572b69af5c1faf741e79e7d16173ce37f54af3391aa4da41064845c73c` |
| `trips-Dom.json` | `123fa341ec3564f8c2c57550ca9b8f9072f01b322647f16446e7b766fd8dd331` |

| Teste NET-06/07 em `test/integration/network-storage.test.ts` | Rastreabilidade | Código e resultado Green |
|---|---|---|
| A · Esquema e índices | AC-07/15/20 (suporte) | Migração NET. Passaram tipos, defaults, chaves, FKs, ordens e predicados dos índices. |
| A · Restrições e controlos | REQ-NET-07 / AC-07/20 local | Migração NET. Passaram FKs compostas, unicidades, `CHECK`, nulabilidade e controlos positivos. |
| B · Histórico | REQ-NET-07 / AC-07 | Migração NET e fixture SQL. O UUID concreto manteve-se, com duas revisões, passagens anteriores intactas e FK exata para cada horário. |
| C · Instalação operacional | REQ-NET-09 / AC-15 | Seed NET. 5 linhas, 39 paragens, 18 percursos com 412 entradas, 1 025 horários, 16 162 passagens e zero ocorrências concretas. Os 18 668 identificadores previstos, incluindo as identidades lógicas, são distintos e o conteúdo persistido coincide com o mapa. A distribuição corresponde a 459/7 461 em DU, 302/4 654 em Sab e 264/4 047 em Dom. |
| D · Partidas simultâneas | REQ-NET-09 / AC-15 | Seed NET. Os dois horários S1 das 07:30:00 mantiveram UUIDs e percursos distintos, com 25 e 32 passagens. |
| E · Fixture D0/D1 | REQ-NET-09 / AC-15 | Fixture SQL independente e calendário NET-05. 3 linhas, 22 paragens, 6 percursos com 74 entradas, 18 versões recorrentes e 222 passagens. 12 viagens, 12 versões concretas e 148 passagens concretas, com 6/74 por data. |
| F · Repetição | REQ-NET-09 / AC-15 | Seed NET. Preservou vigência, alterações legítimas e revisão posterior. A sequência de observação ficou por chamar sob triggers que detetariam mesmo um `INSERT ... ON CONFLICT DO NOTHING`. |
| G · Incompatibilidades | REQ-NET-09 / AC-15 | Seed NET. A colisão de identidade e a passagem inicial alterada foram rejeitadas, sem mudança do estado. A correção das entradas permitiu a instalação ou verificação. |
| G · Rollback após escrita | REQ-NET-09 / AC-15 | Transação partilhada. O trigger posterior ao `INSERT` marcou a sequência e lançou o erro. Outra ligação observou as oito tabelas no estado inicial. |
| H · Concorrência | REQ-NET-09 / AC-15 | Seed NET. O observador confirmou os bloqueios enquanto a instalação estava suspensa. As duas chamadas terminaram com um único catálogo íntegro e vigência da primeira. |
| I · Retenção | REQ-NET-07 / AC-20 local | Migração NET. As FKs impediram apagar ou alterar chaves referenciadas e o histórico ficou preservado. |

### Execução

Windows PowerShell, Node `24.14.0`, PostgreSQL `17.2`, com `TEST_DATABASE_URL` a apontar apenas à instância local descartável, inicializada e parada pelo mesmo procedimento da NET-06. A execução com `tsx` decorreu fora da sandbox.

| Comando efetivo | Resultado observado |
|---|---|
| `npx.cmd tsx --test backend/core-api/test/integration/network-storage.test.ts` | Green final, exit 0. 11 passaram, zero falhas, zero ignorados e zero `todo`. O Red de `983d56f` registou 11 falhas de catálogo, exit 1. |
| `node --import tsx --input-type=module` com diagnóstico de catálogo e cópias temporárias das origens | Exit 0. Confirmou `UNIQUE (line_id, direction, pattern_no, "position")`. Rejeitou `ab`, `1:2:3`, `07:60:00` e `07:30:60` antes de escrever. Aceitou `26:29:28` como `02:29:28` com desvio 1. Os originais não foram alterados. |
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0. |
| `npm.cmd test` | Exit 0. 280 testes: 232 passaram, zero falhas, 35 ignorados e 13 `todo`. |
| `npm.cmd run build` | Exit 0. |
| `docker info --format '{{.ServerVersion}}'` | Exit 1. O pipe do daemon Docker Desktop não estava disponível. |
| `git diff --check` e validação do CSV | Exit 0. 120 sessões, 18 colunas, IDs únicos, registos anteriores preservados e `effort_min` vazio na nova sessão. |

A primeira execução Green teve 10 sucessos e uma falha devido às aspas de `position` na representação textual da restrição. A primeira regressão teve a mesma falha. A leitura corrigida usa `pg_constraint.conkey` e `pg_attribute.attname`. O teste de rollback produziu um aviso de depreciação do cliente `pg` e passou.

Na regressão final, sete testes de Shared, dois do Core e 26 de Notifications ficaram ignorados por ausência de `TEST_AMQP_URL`. Os 13 `todo` existentes pertencem a OBS (cinco no Core, quatro em Validation e quatro em Notifications). A execução em Linux e a instalação no ambiente de entrega continuam por verificar.

### Entrega e provas pendentes

- **Miguel, DIS.** Estão disponíveis as tabelas de catálogo e horário necessárias às FKs adiadas e a migração NET aplica depois de DIS/outbox. Integrar as FKs e a âncora na revisão 1 por migração aditiva coordenada, com verificação dos dados existentes. A ligação do `NetworkReader` requer as consultas NET.
- **João, VAL/OCC.** Está disponível `trips.id` estável para as FKs de VAL-03 e o mapa concreto D0/D1 para testes. OCC-03 continua dependente das tabelas de VAL. A fixture NET é exclusiva de testes.
- **NET-16, NET-17/18, NET-22 e STF.** Continuam pendentes o catálogo por HTTP após instalação no ambiente de entrega, a materialização a pedido, a prova de publicação e revisão por duplo corte, as corridas publicação/materialização e a auditoria operacional. OQ-11 continua aberta. A ordem por posição conserva-se.

## TASK-NET-07 — Comando de instalação operacional

A auditoria de `111fbcc` encontrou três lacunas de entrega: faltava um ponto de entrada para o instalador, o estágio final do Dockerfile omitia os JSON e o deploy não chamava o seed. David Gregório aprovou o comando e o empacotamento, autorizou serializar as consultas do observador de teste e reservou a integração do deploy para coordenação com Gonçalo (PR #65, aberto à data da verificação). A fixture D0/D1 permanece isolada do instalador.

`backend/core-api/src/seed-network.ts` valida `DATABASE_URL`, reutiliza `createPool`, resolve os JSON relativamente ao módulo compilado, chama `installNetworkSeed` com o relógio real e aguarda `pool.end()` em `finally`. Os diagnósticos usam mensagens fixas para evitar divulgar credenciais. O comando existe separadamente do migrador e do arranque do Core. O Dockerfile partilhado prepara um conjunto de artefactos por serviço. Só o Core recebe os quatro JSON em `/app/backend/core-api/seed/metrobus/`.

### Procedimento de instalação

Em local, disponibilizar PostgreSQL, definir `DATABASE_URL` para a base do Core e executar, a partir da raiz:

```sh
npm run build
node backend/core-api/dist/migrate.js
node backend/core-api/dist/seed-network.js
```

Uma base local que já tenha as migrações aplicadas pode executar só o último comando depois do build. O caminho dos originais é calculado a partir do módulo, permitindo invocar o processo com o caminho absoluto do ficheiro compilado a partir de outro diretório. `npm run dev` e o arranque dos contentores permanecem separados da instalação do catálogo.

Em CI, `npm test` executa os testes do comando com um esquema descartável, compilando o ponto de entrada isoladamente antes do build global. Se o smoke de contentores passar a exigir o catálogo, deve arrancar a infraestrutura, aplicar as migrações do Core e executar `docker compose --profile container run --rm --no-deps core-api node backend/core-api/dist/seed-network.js` antes da prova. A prova de catálogo por HTTP de NET-16 ainda está pendente.

Após coordenação com Gonçalo, a chamada proposta para `scripts/deploy-production.sh` é:

```bash
app_compose "$target_color" "$IMAGE_TAG" run --rm --no-deps core-api node backend/core-api/dist/seed-network.js
```

Inserir após a migração bem-sucedida do Core e antes do arranque da cor alvo, na sequência que aborta em caso de falha. Os backups, o migrador dedicado e o encaminhamento para a cor antiga seguem ADR-0010. A chamada usa apenas o processo one-shot e deixa a transição da cor proprietária dos workers para a sequência do ADR-0014. O script de produção ficou por alterar e não foi executado qualquer deployment.

Para VAL-04, a interface a coordenar com João é um auxiliar de teste do tipo `prepareNetworkReferenceFixture(pool)`, com as datas D0/D1, as identidades concretas e a preparação SQL em esquema isolado. O auxiliar permanece privado ao teste NET nesta entrega. OQ-11 continua aberta.

### Verificação da correção

O Red foi executado antes de criar `seed-network.ts`. `npx.cmd tsx --test backend/core-api/test/integration/seed-network.integration.test.ts` terminou com exit 1. Os dois testes ficaram bloqueados pela mesma asserção de preparação, que verificava a existência do ponto de entrada operacional. As verificações funcionais correm em subprocessos Node reais no Green.

Nos testes de armazenamento, `readNetworkState` passou a aguardar cada consulta na ligação do observador, na mesma ordem e com as mesmas comparações. O trigger, a sequência e os advisory locks dos testes de rollback e concorrência foram preservados.

| Comando ou verificação | Resultado observado |
|---|---|
| `node backend/core-api/dist/migrate.js` com `DATABASE_URL` a apontar apenas ao PostgreSQL descartável | Exit 0. |
| `node <caminho absoluto>/backend/core-api/dist/seed-network.js`, a partir de outro diretório e com a mesma base descartável | Primeira instalação e repetição em subprocessos reais, ambas com exit 0. |
| `npx.cmd tsx --test backend/core-api/test/integration/network-storage.test.ts backend/core-api/test/integration/seed-network.integration.test.ts` | Exit 0. 13 passaram, zero falhas, zero ignorados e zero `todo`. O comando compilado confirmou contagens, UUIDs, vigência, repetição sem tentativas de escrita e saída 1 para dados incompatíveis e URL ausente ou inválido, sem expor credenciais. O aviso de depreciação de `pg` deixou de surgir. |
| `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` | Exit 0 em cada comando. |
| `npm.cmd test` | Exit 0. 282 testes, 234 passaram, zero falhas, 35 ignorados (RabbitMQ indisponível) e 13 `todo` existentes de OBS. O aviso de `pg` não surgiu. |
| SHA-256 dos quatro JSON no checkout, `git diff --check` e validação do CSV | Os quatro hashes mantêm a correspondência com os originais. Verificação de diff sem erros. CSV com 121 sessões, 18 colunas, IDs únicos, histórico preservado e `effort_min` vazio na nova linha. |
| `docker info --format '{{.ServerVersion}}'` | Exit 1, pipe do daemon indisponível. Construção das três imagens, hashes no runtime e ensaio blue-green por executar. |

A primeira tentativa Green teve dois erros de preparação (`TS5112` do TypeScript 6 ao receber simultaneamente um ficheiro e encontrar o `tsconfig.json`) e 11 sucessos de armazenamento. A configuração temporária passou a estender o `tsconfig.json` do Core e a selecionar apenas o ponto de entrada. As asserções funcionais mantiveram-se. O PostgreSQL 17.2 foi iniciado em loopback, numa porta dinâmica, e desligado e removido após o ensaio. A execução foi verificada em Windows com Node 24.14.0.

## Seguimento da terceira revisão do PR #81

A validação das horas pertence à fronteira da NET-07. `readSchedule` exige o formato de horas estendidas com pelo menos dois algarismos e minutos e segundos entre 00 e 59, verifica o desvio e a ordem na origem, e só então chama `splitExtendedTime`. `installNetworkSeed` termina a leitura e a construção do conjunto antes de abrir a transação. O importador já consta de `111fbcc` na branch remota `test/net-storage`. [Terceira revisão de Miguel](https://github.com/BrunoX1201/MetroIsJustABus/pull/81#issuecomment-7621734728)

Os testes permanentes do calendário e do armazenamento cobrem `24:00:20` e `25:29:28` com os originais. Uma verificação com cópias temporárias num PostgreSQL 17.2 descartável repetiu a rejeição de `ab`, `1:2:3`, `07:60:00` e `07:30:60`, verificou as oito tabelas NET vazias após as rejeições e confirmou a aceitação de `26:29:28` como `02:29:28` com desvio 1. Estas cinco entradas foram depois automatizadas na sessão `S-20261211-D11`, conforme o registo abaixo.

Bruno, David e Miguel concordaram em manter a ordem por posição e aplicar DV-11 literalmente. A confirmação formal da equipa fica pendente. O novo teste unitário verifica as conversões na ordem de entrada, sem reordenar resultados: a posição 1 às `01:50` locais dá `2026-03-29T01:50:00Z`; a posição 2 às `02:10` locais dá `2026-03-29T01:10:00Z`, anterior ao primeiro instante. A prova de preservar as posições em armazenamento é de NET-17/18 e das provas de publicação aplicáveis. Os registos anteriores nesta validação descrevem o estado das suas respetivas sessões.

| Comando ou verificação | Resultado observado |
|---|---|
| `npx.cmd tsx --test backend/core-api/src/modules/network/network-calendar.test.ts backend/core-api/test/integration/network-storage.test.ts backend/core-api/test/integration/seed-network.integration.test.ts` | Exit 0. 21 passaram, zero falhas, zero ignorados e zero `todo`. Oito testes de calendário (sete existentes e um novo), 11 de armazenamento e dois do seed operacional. |
| `node --import tsx --input-type=module` com o diagnóstico dos formatos e cópias temporárias | Exit 0. Quatro formatos rejeitados antes de escrever e `26:29:28` aceite. |
| `npx.cmd eslint backend/core-api/src/modules/network/network-calendar.test.ts backend/core-api/src/modules/network/network-calendar.ts backend/core-api/src/modules/network/network-seed.ts` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0 em todas as workspaces após `npm.cmd ci --no-audit --no-fund` (exit 0), sem alterações ao lockfile. As tentativas iniciais de typecheck do Core e da raiz deram exit 2 por artefactos Shared desatualizados e pela dependência `prom-client` ainda ausente após o merge. |
| `git diff --check` e validação do CSV | Exit 0. Foram preservados os registos anteriores, com 18 colunas, IDs únicos e `effort_min` vazio na nova sessão. |

A suite NET e o diagnóstico usaram Node 24.14.0 em Windows e PostgreSQL descartável em loopback, com `TEST_DATABASE_URL` temporário. A instância foi parada e removida após a execução.

### Cobertura permanente dos formatos de origem

David Gregório aprovou automatizar os quatro casos inválidos e a aceitação de `26:29:28`. O teste em `backend/core-api/test/integration/network-storage.test.ts` usa um esquema descartável por caso e cópias temporárias dos quatro JSON originais. Em cada cópia altera só a passagem de Serpins de `s1-DU-0-595` e remove o diretório no fim. O código de produção e os originais foram preservados.

| Entrada no JSON temporário | Resultado observado |
|---|---|
| `ab`, `1:2:3`, `07:60:00` e `07:30:60` | Todos rejeitados com a mensagem exata da validação de `s1-DU-0-595.stops[31].time`, incluindo o valor testado. As oito tabelas NET estavam vazias após cada rejeição. |
| `26:29:28` | Instalação concluída e passagem de posição 32 persistida com `local_time = 02:29:28` e `day_offset = 1`. |

| Comando | Resultado observado |
|---|---|
| `npx.cmd tsx --test backend/core-api/src/modules/network/network-calendar.test.ts backend/core-api/test/integration/network-storage.test.ts backend/core-api/test/integration/seed-network.integration.test.ts` | Exit 0. 26 passaram, zero falhas, zero ignorados e zero `todo`. Oito de calendário, 16 de armazenamento e dois do seed operacional. |
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0. |
| `git diff --check` e validação do CSV | Exit 0. CSV com 131 sessões, 18 colunas, IDs únicos, registos anteriores preservados e `effort_min` vazio na nova sessão. |

A execução usou Node 24.14.0 em Windows e PostgreSQL 17.2 descartável via `TEST_DATABASE_URL` em loopback. A instância foi parada e removida após a execução. O estado da OQ-11 continua a ser acordo entre Bruno, David e Miguel, com confirmação formal da equipa pendente.

## TASK-NET-07 — Integração operacional do seed

Base `test/net-storage` em `3e369be`, com a `main` `411db13` integrada e 133 sessões de evidência preservadas. Bruno aprovou o esquema, a segurança do comando e o empacotamento dos originais e assinalou a falta de integração no deployment. Gonçalo aprovou a execução one-shot pela imagem alvo, após as migrações, e pediu testes de sucesso e falha e instalação em desenvolvimento. David autorizou a integração e a verificação local. [Revisão de Bruno](https://github.com/BrunoX1201/MetroIsJustABus/pull/84#pullrequestreview-6300248159) · [Revisão de Gonçalo](https://github.com/BrunoX1201/MetroIsJustABus/pull/84#pullrequestreview-6300547404)

Em produção, o seed corre com a `DATABASE_URL` de `metro_core` da imagem alvo, depois dos migradores de Core e notificações e antes de arrancar a cor alvo. Mantém o bloqueio e os backups antes da escrita (ADR-0010) e o handoff depois do arranque e do smoke da cor alvo (ADR-0014). O rollback de produção conserva o catálogo confirmado e não volta a executar o seed.

No Compose de desenvolvimento, o serviço Core corre migração, seed e só depois inicia o HTTP. Uma falha da migração ou do seed impede o arranque alvo. O deploy de desenvolvimento força `CORE_NETWORK_SEED=on` no destino e, na recuperação da tag anterior, usa `CORE_NETWORK_SEED=off` para suportar imagens anteriores ao comando. O fluxo local sem contentor de aplicação continua com instalação manual documentada após a migração. As suites com fixtures isoladas conservam a preparação própria. [Procedimento operacional](../../../../deploy/prod/README.md#instalação-do-catálogo-metrobus)

| Prova | Resultado observado |
|---|---|
| Primeira execução do teste simulado antes da alteração do deploy | Exit 1. A asserção não encontrou a chamada one-shot no registo. |
| `bash -n` em `deploy-production.sh`, `deploy-development.sh` e `test-worker-handoff.sh` | Exit 0 nos três. |
| `bash scripts/test-worker-handoff.sh` | Exit 0. Produção: migrações → uma chamada ao seed → arranque alvo → handoff → promoção. A falha de seed registou `failed-before-switch` e preservou cor, tag, commit, proxy e workers ativos. O reload inicial para a cor ativa foi distinguido da promoção. Os três cenários de rollback ficaram sem chamadas ao seed. Mantiveram-se as provas de falha dos workers alvo e do smoke público. Desenvolvimento: o comando extraído do Compose verificou migração → seed → HTTP → smoke, e a recuperação de falha de migração ou seed arrancou a imagem anterior com seed desativado. |
| `bash scripts/test-rollback-production.sh` | Exit 0. A falha de rollback restaurou a rota ativa e manteve a cor de reserva. |
| `npx.cmd tsx --test backend/core-api/src/modules/network/network-calendar.test.ts backend/core-api/test/integration/network-storage.test.ts backend/core-api/test/integration/seed-network.integration.test.ts` | Exit 0. 26 passaram, zero falhas, zero ignorados e zero `todo`. PostgreSQL descartável em loopback. |
| `node backend/core-api/dist/migrate.js` e `node backend/core-api/dist/seed-network.js` | Exit 0 na migração, primeira instalação e repetição, em subprocessos Node na mesma instância descartável. O seed foi invocado por caminho absoluto a partir de outro diretório. |
| `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` | Exit 0 em cada comando. |
| `npm.cmd test` | Exit 0. 315 testes: 279 passaram, zero falharam, 35 foram ignorados por ausência de RabbitMQ e um era `todo` existente de OBS. |
| `git diff --check` e validação do CSV | Exit 0. 134 sessões, 18 colunas, IDs únicos, 133 registos anteriores preservados e `effort_min` vazio na nova sessão. |
| `docker info --format '{{.ServerVersion}}'` | Exit 1. Pipe do Docker Desktop indisponível. |

O [CI do commit 6a1b27c](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48798087333) registou sucesso em `source-checks` e `container-smoke`, incluindo a construção das quatro imagens e o arranque da stack. Essa execução é anterior a esta integração do seed. Continuam por verificar a construção das imagens no estado final, os hashes dos JSON dentro do runtime, a instalação e a repetição em contentor e o deploy real. A prova de catálogo por HTTP fica na NET-16. OQ-11 e OQ-12 continuam abertas.

## TASK-NET-08 — Catálogo Red

David Gregório aprovou os 12 casos, a projeção da fixture reduzida e a ativação temporária `NET_CATALOG_RED=1` na sessão `S-20261211-D12`. Os testes foram preparados em `test/net-catalog` a partir de `35864f6` (merge do PR #81), antes da integração da NET-07.

| Casos em `test/integration/network-catalog.test.ts` | Rastreabilidade | Asserções preparadas |
|---|---|---|
| 4 pedidos públicos de catálogo | AC-01, REQ-NET-01/02 | `200` nos quatro pedidos sem token, U1/U2/U3, percursos completos de U2 e igualdade entre a entrada de Loja de Cidadão na listagem e o detalhe. A ordem é verificada nas paragens de cada percurso. |
| 6 pedidos de detalhe com ID inválido | NET-08, REQ-NET-06 / FD-05 | `400 invalid-id` para UUID malformado, versão 4 e variante RFC inválida, em linhas e paragens. |
| 2 pedidos de recursos inexistentes | AC-13, REQ-NET-06 / FD-05 | `404 line-not-found` e `404 stop-not-found` com UUIDs v7 RFC ausentes. |

As respostas de erro verificam `application/problem+json`, o URI de domínio exato, `title`, `status` e o `instance` público com prefixo `/api`. A fixture em SQL de teste projeta 3 linhas, 22 paragens, 6 percursos e 74 posições de catálogo com o mapa do contrato. O modo ativo aplica as migrações reais em esquema isolado, verifica a precondição de catálogo, insere e verifica a fixture e arranca o Core para os pedidos HTTP. A preparação e a limpeza são exclusivas do teste.

| Comando ou verificação | Resultado observado |
|---|---|
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0. Todas as workspaces. |
| `npx.cmd tsx --conditions=development --test backend/core-api/test/integration/network-catalog.test.ts`, com `CI=true` e sem `NET_CATALOG_RED` nem `TEST_DATABASE_URL` | Exit 0. 12 casos ignorados com o motivo explícito de ativação e dependência NET-07, zero falhas, zero casos executados. O ramo de preparação da BD ficou inativo. |
| `git diff --check` | Exit 0. |

### Prova Red executada — S-20261211-D15

David autorizou a execução após a integração de `186cb18` (PR #84), em `test/net-catalog`, HEAD `b9995f5`. Foi criado um cluster temporário PostgreSQL 17.2 com `initdb`, escuta exclusiva em `127.0.0.1` e porta livre. `TEST_DATABASE_URL` foi definido apenas no processo de execução para a BD nova `net08_disposable`, confirmada por `psql`. O helper aplicou todas as migrações num esquema isolado. O hook da suite completou as inserções e confirmou 3 linhas, 22 paragens, 6 percursos, 74 posições e a ausência dos UUIDs v7 de linha e paragem com sufixos 9901 e 9902. Os pedidos chegaram ao Core depois dessas verificações.

| Comando ou verificação | Resultado observado |
|---|---|
| `npx.cmd tsx --test backend/core-api/test/integration/network-catalog.test.ts` com `NET_CATALOG_RED=1` | Exit 1. 12 testes, 12 falhas `ERR_ASSERTION`, zero sucessos, ignorados, cancelados ou todo. |
| Mesmo comando sem `NET_CATALOG_RED` e sem `TEST_DATABASE_URL` | Exit 0. 12 casos explicitamente ignorados, zero executados. O ramo de preparação da BD ficou inativo. |
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0 em todas as workspaces. |
| `git diff --check` | Exit 0. |

| Caso | Esperado | Observado |
|---|---|---|
| Listagem pública de linhas | `200`, U1/U2/U3 | `404` na listagem. |
| Detalhe público de U2 | `200`, dois percursos completos | `404` no detalhe. |
| Listagem pública de paragens | `200`, inclui Loja de Cidadão | `404` na listagem. |
| Detalhe público de Loja de Cidadão | `200`, dados iguais aos da listagem | `404` no detalhe. |
| Linha, UUID malformado | `400 invalid-id` | `404`. |
| Linha, UUID v4 | `400 invalid-id` | `404`. |
| Linha, bits v7 com variante RFC inválida | `400 invalid-id` | `404`. |
| Paragem, UUID malformado | `400 invalid-id` | `404`. |
| Paragem, UUID v4 | `400 invalid-id` | `404`. |
| Paragem, bits v7 com variante RFC inválida | `400 invalid-id` | `404`. |
| Linha ausente, UUID v7 | `404 application/problem+json`, `line-not-found` | `404 text/html`. A asserção do tipo de media falhou antes da asserção do código. |
| Paragem ausente, UUID v7 | `404 application/problem+json`, `stop-not-found` | `404 text/html`. A asserção do tipo de media falhou antes da asserção do código. |

O Core ainda não monta as rotas do catálogo. Dez casos falharam na asserção de status e dois na de tipo de media. As asserções posteriores de conteúdo, ordenação e códigos específicos ficam para o Green. A primeira tentativa no sandbox Windows terminou com exit 1 por falhas de ambiente no `initdb` e no arranque do `tsx`. A repetição com permissões de execução local produziu os resultados acima. A ativação e o URL de teste foram removidos em `finally`, e o cluster temporário foi encerrado e removido.

**NET-08 concluída em Red.** Na sessão D15, AC-01 e AC-13 ficaram por comprovar em Green.

## TASK-NET-09 — Catálogo Green

David autorizou implementar as quatro rotas da matriz aprovada em D12, com prova Red em D15 (`594d295`, exit 1, 12 falhas funcionais). `createApp` monta `network-catalog.routes.ts`, que usa `createRouter`, `publicRoute` e `sendProblem` segundo ADR-0012. `network-catalog.service.ts` expõe as operações de consulta. `network-catalog.repository.ts` reutiliza o pool do Core e lê apenas `lines`, `stops` e `line_stops`. O detalhe agrupa por sentido e número de percurso e ordena apenas o array de paragens por `position`. Os esquemas `Line`, `LineDetail`, `LinePattern`, `Stop` e `Problem` orientam a implementação. As migrações, o seed, as fixtures e as asserções aprovadas foram preservados.

| Caso de `network-catalog.test.ts` | Rastreabilidade | Resultado Green |
|---|---|---|
| Listagem pública de linhas | AC-01, REQ-NET-01/02 | Passou. `200`, U1/U2/U3. |
| Detalhe público de U2 | AC-01, REQ-NET-01/02 | Passou. `200`, dois percursos completos na ordem de passagem. |
| Listagem pública de paragens | AC-01, REQ-NET-01/02 | Passou. `200`, inclui Loja de Cidadão. |
| Detalhe público de Loja de Cidadão | AC-01, REQ-NET-01/02 | Passou. `200`, dados iguais aos da listagem. |
| Linha, UUID malformado | FD-05 | Passou. `400 invalid-id`. |
| Linha, UUID v4 | FD-05 | Passou. `400 invalid-id`. |
| Linha, bits v7 com variante RFC inválida | FD-05 | Passou. `400 invalid-id`. |
| Paragem, UUID malformado | FD-05 | Passou. `400 invalid-id`. |
| Paragem, UUID v4 | FD-05 | Passou. `400 invalid-id`. |
| Paragem, bits v7 com variante RFC inválida | FD-05 | Passou. `400 invalid-id`. |
| Linha ausente, UUID v7 | AC-13, REQ-NET-06 / FD-05 | Passou. `404 line-not-found`. |
| Paragem ausente, UUID v7 | AC-13, REQ-NET-06 / FD-05 | Passou. `404 stop-not-found`. |

| Comando ou verificação | Resultado observado |
|---|---|
| `npx.cmd tsx --test backend/core-api/test/integration/network-catalog.test.ts` com `NET_CATALOG_RED=1` | Exit 0, 12/12, antes da remoção da ativação temporária. |
| Mesmo comando sem a variável de ativação, com `CI=true` e `TEST_DATABASE_URL` | Exit 0, 12/12, zero skips ou todos. |
| Mesmo comando em modo local sem `CI` nem `TEST_DATABASE_URL` | Exit 0, 12 ignorados com motivo explícito e sem preparar a BD. |
| `npx.cmd tsx --test backend/core-api/src/modules/network/network-calendar.test.ts backend/core-api/test/integration/network-storage.test.ts backend/core-api/test/integration/seed-network.integration.test.ts` | Exit 0, 26/26, zero skips ou todos. |
| `npm.cmd test` | Exit 0. 327 casos: 291 sucessos, 35 ignorados por falta de RabbitMQ, 1 todo no Core, zero falhas ou cancelamentos. Os 12 casos de catálogo foram executados pelo comando normal do Core. |
| Diagnóstico HTTP do Core compilado, `node --input-type=module` | Exit 0. Com erros de BD simulados, ligação recusada e dois tipos de timeout deram `503 service-unavailable` com `Retry-After: 5`. Um erro SQL inesperado deu `500 internal-error`. O diagnóstico verificou tipo de media, URI, `instance` e ausência dos detalhes internos. |
| `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build`, `git diff --check` | Exit 0 em cada comando na verificação final. O primeiro typecheck encontrou quatro parâmetros implícitos nas duas rotas de listagem. Foram anotados como `Request` e `Response`. |

As provas com BD usaram PostgreSQL 17.2 em clusters temporários na interface loopback, com limpeza das variáveis e dos clusters no fim. O ensaio com `CI=true` reproduziu a seleção dos testes do catálogo, localmente. AC-01 e a componente de linhas/paragens do AC-13 ficaram comprovados pelos testes HTTP com a fixture reduzida. Os erros de viagens e horários pertencem às tarefas posteriores. A prova do catálogo operacional de cinco linhas no ambiente de entrega continua em NET-16.

### Ordenação do catálogo — revisão do PR #88

Bruno sugeriu tornar previsível a ordem das listagens e dos percursos. David aprovou código de origem ascendente nas duas listagens, sentido e número ascendentes no array de percursos, e a manutenção da ordem por posição dentro de cada percurso. A ordenação por código é uma melhoria técnica para consumo pelo frontend. REQ-NET-01, AC-01 e os contratos aprovados foram preservados. [Revisão de Bruno](https://github.com/BrunoX1201/MetroIsJustABus/pull/88#pullrequestreview-6302151446).

Os três testes de `network-catalog-ordering.test.ts` executam o repositório real num esquema isolado PostgreSQL 17.2 com as migrações do Core. A fixture insere códigos e nomes em ordens diferentes da esperada. Contém dois percursos P-S com números distintos e um S-P, com posições inseridas fora de sequência.

| Caso | Esperado | Antes do SQL | Depois do SQL |
|---|---|---|---|
| Linhas | U1, U2, U3 | Falhou. U3, U1, U2. | Passou. |
| Paragens | stop01, stop02, stop03 | Falhou. stop03, stop01, stop02. | Passou. |
| Percursos e paragens por percurso | P-S/1, P-S/2, S-P/1, com `stopIds` por posição | Passou. O plano escolhido devolveu os grupos na ordem esperada nessa execução. | Passou. |

O caso dos percursos documenta a ordem esperada. Antes da alteração, a coincidência dependia do plano de execução e a consulta não garantia a ordem do array. Em produção, a alteração está limitada a `ORDER BY source_code ASC` nas duas listagens e a `ORDER BY pattern.direction ASC, pattern.pattern_no ASC` dentro de `json_agg`. Mantém-se `array_agg(stop_id ORDER BY position)`. Os 12 casos HTTP originais estão intactos.

| Comando | Resultado observado |
|---|---|
| `npx.cmd tsx --test backend/core-api/test/integration/network-catalog-ordering.test.ts` antes da alteração SQL | Exit 1. Dois casos falharam por asserção, um passou. |
| `npx.cmd tsx --test backend/core-api/test/integration/network-catalog-ordering.test.ts backend/core-api/test/integration/network-catalog.test.ts` | Exit 0. 15/15, sem skips ou todos. |
| `npx.cmd tsx --test backend/core-api/src/modules/network/network-calendar.test.ts backend/core-api/test/integration/network-storage.test.ts backend/core-api/test/integration/seed-network.integration.test.ts` | Exit 0. 26/26, sem skips ou todos. |
| `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build`, `git diff --check` | Exit 0 em cada comando. |
| `npm.cmd test` | Exit 1. 337 casos: 294 sucessos, 41 ignorados sem RabbitMQ, 1 todo preexistente e 1 falha. A primeira recolha foi interrompida pelo tratamento de stderr do PowerShell. A repetição recolheu as contagens completas. |
| `node.exe <tsx-cli> --conditions=development --test --test-name-pattern SIGTERM backend/core-api/src/index.test.ts` numa cópia descartável de `acb5cb5` | Exit 1. A falha AC-39 no Windows também devolveu `null` em vez de `0` no teste isolado da main. |

O caso AC-39 foi a única falha da regressão completa. Os ensaios PostgreSQL usaram clusters descartáveis em loopback, eliminados no fim.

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

A branch `test/net-materialization` partiu de `35864f6`. A NET-07 não estava integrada nessa base. A execução Red e a preparação PostgreSQL ficaram pendentes na sessão D13. As provas HTTP de coleção, intervalo civil e deduplicação ficam em NET-10/11. As provas de publicação e de integração VAL ficam nas tarefas próprias, incluindo NET-22.

### Prova Red executada — S-20261211-D17

David autorizou a prova com `1b0ddf7` integrado em `test/net-materialization` (HEAD `21471e6)). A suite coincide com `11e1dda`. Foi inicializado um cluster temporário PostgreSQL 17.2 em loopback. `psql` confirmou a BD nova `net17_disposable`, único destino de `TEST_DATABASE_URL`. Cada caso ativo aplicou as migrações num esquema próprio e confirmou as oito tabelas NET. Os dez casos de inverno verificaram três versões e 45 passagens. As identidades de inverno foram conferidas no SQL da fixture contra o mapa do contrato: `u1-DU-0-854` (401/501), `u1-Sab-0-512` (407/507) e `u1-Dom-0-124` (413/513), todos na primeira revisão. Os dois casos de julho usaram o seed NET-07 e verificaram no PostgreSQL as identidades lógicas e de versão (10001/20001, 10002/20002 e 10091/20091), variantes e vigência em `2026-07-09`. Todos os casos ativos confirmaram zero viagens, revisões e passagens concretas antes do carregamento do módulo.

| Comando ou verificação | Resultado observado |
|---|---|
| `npx.cmd tsx --test backend/core-api/test/integration/network-materialization.test.ts` com `NET_MATERIALIZATION_RED=1` e `TEST_DATABASE_URL` descartável | Exit 1. 13 casos, 12 falhas `ERR_ASSERTION`, 1 ignorado por OQ-11, zero sucessos, cancelamentos ou todo. |
| Mesmo comando sem `NET_MATERIALIZATION_RED` e sem `TEST_DATABASE_URL` | Exit 0. 13 ignorados explicitamente, 12 pela ativação temporária e um por OQ-11. Zero executados, sem preparação da BD. |
| `npm.cmd run lint`, `npm.cmd run typecheck` e `git diff --check` | Exit 0 em cada comando. |

| Caso | Critério e comportamento preparado | Resultado Red |
|---|---|---|
| A1 | AC-16, materialização nos dois limites inclusivos | Falhou na asserção de existência do módulo. |
| A2 | AC-16, plano de domingo fora de D0/D1 | Falhou na mesma asserção. |
| B1 | AC-16, UUID concreto estável em repetição | Falhou na mesma asserção. |
| B2 | AC-16, uma materialização sob concorrência | Falhou na mesma asserção. |
| C | AC-16, rollback após escrita e nova tentativa | Falhou na mesma asserção. |
| D1 | AC-17, previsões de dia útil e sábado fora da janela sem escritas | Falhou na mesma asserção. |
| D2 | AC-17, ausência de plano antes da vigência | Falhou na mesma asserção. |
| E | AC-17, preservação histórica e leitura pelas duas identidades | Falhou na mesma asserção. |
| F1 | AC-18, horas estendidas de sexta com passagens civis de sábado | Falhou na mesma asserção. |
| F2 | AC-18, pares persistidos, previstos e elegíveis sem duplicação | Falhou na mesma asserção. |
| G1 | AC-22 local, UUID confirmado sem consulta HTTP anterior | Falhou na mesma asserção. |
| G2 | AC-17/22 local, `materialization-window-exceeded` para sábado com plano aplicável | Falhou na mesma asserção. |
| H | OQ-11, preservação das posições na inversão de março | Ignorado explicitamente até confirmação formal. |

A asserção em `network-materialization.test.ts:132` falhou antes do import dinâmico nos 12 casos. A execução comprova a ausência de `network-materialization` após as precondições. As verificações de `createNetworkMaterialization`, `resolvePlan`, `readPersistedPlan`, `requireConcreteOccurrence` e as asserções de comportamento só serão atingidas no Green. Não houve falhas de infraestrutura, importação, migração, fixture ou timeout. O bloco `finally` removeu as variáveis temporárias, encerrou o servidor e eliminou o cluster.

**NET-17 concluída em Red.** AC-16/17/18/22 local permanecem por comprovar em NET-18. OQ-11 e OQ-12 continuam abertas.

## TASK-NET-18 — Materialização Green

David autorizou retomar a tarefa após a aprovação formal do ADR-0015 por Bruno e a integração do PR #92 em `d143d8b`. A execução Red anterior (`124f1d8`, D17) registou 12 asserções falhadas pela ausência do módulo e um caso ignorado por OQ-11. A prova Green correu primeiro com a suite original e a ativação Red. Depois, apenas a seleção dos casos por ambiente foi alterada para seguir a convenção PostgreSQL do Core.

O serviço `network-materialization.ts` fornece `resolvePlan`, `readPersistedPlan` e `requireConcreteOccurrence`. A revisão concreta corrente prevalece por par horário/data ou UUID concreto. Na ausência de ocorrência, a seleção usa a variante semanal e a publicação de maior `effective_from` até à data de serviço. A janela inclusiva usa a data civil de Lisboa calculada uma vez por resolução. As previsões fora da janela são calculadas em memória, com IDs concretos nulos e passagens por posição.

O repositório usa `withTransaction` e fixa `READ COMMITTED` na transação local antes de qualquer consulta dessa transação. `lockNetworkSchedule` usa `pg_advisory_xact_lock(integer, integer)`, com namespace `0x4E455401` e os primeiros quatro bytes do SHA-256 do UUID canónico como `int32` com sinal em big-endian. A releitura é uma instrução separada, com snapshot posterior à aquisição. Se for preciso criar, seleciona a publicação, grava a ocorrência UUID v7, a revisão 1 corrente ligada à versão exata e todas as passagens pelo mesmo cliente. A transação só devolve o resultado após commit. O tratamento de conflito restringe-se ao par `(schedule_id, service_date)` e relê a ocorrência confirmada. O namespace `0x4E455402` fica reservado para STF.

| Caso | Critério | Resultado Green |
|---|---|---|
| A1 | AC-16 | Passou nos dois limites inclusivos com revisões e passagens completas. |
| A2 | AC-16 | Passou para a variante de domingo fora de D0/D1. |
| B1 | AC-16 | A repetição devolveu o UUID original e manteve o estado. |
| B2 | AC-16 | Duas sessões de trabalho independentes devolveram o mesmo UUID. O observador confirmou o bloqueio e que a escrita em curso não era visível. Ficaram uma viagem, uma revisão e 15 passagens. |
| C | AC-16 | O trigger avançou a sequência após uma inserção efetiva e lançou o erro esperado. O observador confirmou o rollback das três tabelas. A nova tentativa persistiu o plano completo. |
| D1 | AC-17 | Dia útil e sábado fora da janela devolveram previsões completas, sem tentativas de escrita. |
| D2 | AC-17 | O horário conhecido antes da vigência devolveu ausência de plano, sem escritas. |
| E | AC-17 | As duas chaves devolveram o UUID, a versão e as passagens persistidas, sem revisão adicional. |
| F1 | AC-18 | O serviço de sexta manteve a data de serviço e as passagens civis de sábado. |
| F2 | AC-18 | Passou para pares persistidos, previstos e elegíveis, com os controlos de não escrita e sem duplicados. |
| G1 | AC-22 local | Uma segunda ligação confirmou o UUID e a ocorrência completa, sem consulta HTTP prévia. |
| G2 | AC-17/22 local | O sábado com plano aplicável fora da janela devolveu `materialization-window-exceeded`, sem tentativas de escrita. |
| H | OQ-11 | Ignorado explicitamente até confirmação formal. |

| Comando ou verificação | Resultado observado |
|---|---|
| `npx.cmd tsx --test backend/core-api/test/integration/network-materialization.test.ts` com `NET_MATERIALIZATION_RED=1` | Exit 0. 12 sucessos, 1 ignorado por OQ-11, zero falhas ou todos. |
| `npx.cmd tsx --test` com `CI=true`, sem ativação Red, sobre `backend/core-api/src/modules/network/network-calendar.test.ts` e, em `backend/core-api/test/integration/`, `network-materialization.test.ts`, `network-storage.test.ts`, `seed-network.integration.test.ts`, `network-catalog.test.ts` e `network-catalog-ordering.test.ts` | Exit 0. 53 sucessos: 12 materialização, 26 calendário/persistência/seed, 12 catálogo HTTP e 3 ordenação. Um ignorado por OQ-11, zero falhas ou todos. |
| Suite de materialização em modo local sem `TEST_DATABASE_URL` e sem `CI` | Exit 0. 13 ignorados, incluindo o caso de OQ-11. |
| `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` e `git diff --check` | Exit 0 em cada comando. |
| `npm.cmd test` | Exit 1. 350 casos, 306 sucessos, 42 ignorados (41 dependentes de RabbitMQ e um OQ-11), 1 todo VAL/OBS e 1 falha AC-39 no Windows. |
| `node.exe <tsx-cli> --conditions=development --test --test-name-pattern SIGTERM backend/core-api/src/index.test.ts` numa cópia descartável da main `d143d8b` | Exit 1. AC-39 reproduziu o mesmo resultado `null !== 0`, anterior à NET-18. |

As provas com BD usaram clusters PostgreSQL 17.2 descartáveis em loopback, eliminados no fim. A execução com `CI=true` foi local. As provas da materialização são locais ao Core. A preservação das posições é exercida nos percursos testados e a prova específica da inversão de março permanece pendente. Os dois ordenamentos da corrida publicação/materialização e a coordenação de identidades importadas pertencem a STF/NET-22. Os fluxos HTTP, a integração VAL na transação do consumidor e a vista efetiva DIS continuam nas respetivas tarefas. OQ-9, OQ-11 e OQ-12 continuam abertas.

### Verificação pendente para NET-10/11 — UUIDs fixos de referência

Na questão n.º 1 da revisão do PR #94, Bruno assinalou que a materialização local gera um UUID v7 novo quando a ocorrência ainda não existe. As fixtures com ocorrências já persistidas verificam a preservação da identidade existente. Fica por verificar em NET-10/11 que, ao materializar pela primeira vez um par de referência `(scheduleId, serviceDate)` sem ocorrência concreta, o Core reutiliza o UUID fixo definido no mapa do contrato. Esta condição continua pendente. [Revisão de Bruno no PR #94](https://github.com/BrunoX1201/MetroIsJustABus/pull/94#pullrequestreview-6303358819) · [Contrato de rede, extensão do mapa de UUIDs](../../../../backend/contracts/network-model.md#extensão-do-mapa-de-uuids).

## TASK-NET-10 — Preparação das consultas Red

Sessão **S-20261211-D21**. A branch `test/net-plans` começou limpa em `36a5b2e` e avançou por *fast-forward* para `375d530`, confirmado contra `origin/main` (0/0). Essa base já inclui `networkReader`, as FKs NET/DIS e os testes integrados do leitor. As rotas HTTP de planos continuam por ligar. A preparação usa o Core real, um esquema PostgreSQL por cenário, o instalador do seed com seleção de horários e o relógio já injetável. A série de testes abaixo ainda aguarda revisão humana e execução Red.

| Cenário | Rastreabilidade | Resultado esperado | Motivo de falha possível na base |
|---|---|---|---|
| A · Variantes U1 | AC-02/03, REQ-NET-02/03, FD-01/02, DV-11 | Dois horários de referência por data de serviço, incluindo feriado com variante de dia útil e hora de inverno. | Falta a rota de viagens por linha. |
| B · Detalhe concreto e Portagem | AC-04/05/17, REQ-NET-02/04/05/08, FD-02/03/04, OpenAPI | As 15 passagens de U1 por posição. Quatro passagens UTC por ordem, cada uma com posição, linha e horário corretos. Ambos os detalhes encontram a mesma ocorrência. Os IDs verificam-se em `trips`. | Faltam as três rotas de detalhe e passagens exercitadas. |
| C · Entradas inválidas, ausências e vazios | AC-06/13/14, REQ-NET-03/05/06, FD-05, OpenAPI | 400 por data ou UUID inválido, 404 por recurso ou ocorrência ausente, 200 vazio para linha e paragem existentes sem plano ou passagem. Problem Details inclui o caminho público sem query. | As rotas ausentes ainda devolvem o 404 genérico. |
| D · Falhas PostgreSQL | AC-06, REQ-NET-06, FD-05, OpenAPI | 500 e 503 com `Retry-After` em segundos para 503, sem detalhes internos. Uma vista no esquema de teste injeta os erros no acesso SQL real. | Falta o acesso PostgreSQL na rota de planos por linha. |
| E · Primeira materialização de referência | AC-16/17, REQ-NET-08, mapa de UUIDs em `network-model.md`, ADR-0006/0015, revisão do PR #94 | Com apenas o horário 401 e relógio em D0, a primeira resolução persiste a viagem 8001, revisão inicial 8002, FK 501 e as 15 passagens 8003 nas posições definidas no mapa. A releitura pelas duas chaves conserva o plano e o estado, sem novas escritas. | O repositório integrado chama `uuidv7()` para a viagem, a revisão e cada passagem. A divergência vem da inspeção do código e o teste dará a prova de execução. |
| F · Janela e pedidos concorrentes | AC-16, REQ-NET-03/04/08, FD-06, ADR-0006/0015 | Domingo e limites inclusivos 8/12 e 8/1. Pedidos concorrentes à lista e ao detalhe partilham a identidade, revisão e 15 passagens. NET-17 já prepara a prova de bloqueio entre sessões independentes. | Falta a ligação HTTP à materialização. |
| G · Rollback pela consulta | AC-16/06, REQ-NET-06/08, ADR-0015 | Trigger confirma que a escrita chegou às passagens, a resposta é 500 e as três tabelas ficam vazias. Uma nova consulta materializa um único plano. | Falta a rota que dispara a escrita. |
| H · Previsões fora dos dois limites | AC-17, REQ-NET-04/05/06/08, FD-03/05/06 e OpenAPI | Coleções e detalhe com ambos os IDs nulos, itinerário e instantes de referência. Na operação interna, erro de domínio `materialization-window-exceeded`. Triggers e sequência detetam até tentativas revertidas. | Faltam as rotas públicas. A operação que exige UUID concreto já existe. |
| I · História | AC-17, REQ-NET-04/08, ADR-0006 e DD-13 DIS | Uma publicação com percurso encurtado aplica-se à previsão quando não há plano persistido. Para a sexta já persistida, os dois detalhes e as duas coleções continuam a mostrar o percurso anterior e a mesma identidade. A parte de seleção da previsão é exercitada em K. | Faltam as rotas públicas. |
| J · Lobazes | AC-18/17, REQ-NET-03/05/08, FD-02/03/06, DV-11 | A sexta de serviço produz as passagens civis de sábado. A lista da paragem mistura a ocorrência histórica, uma previsão de sexta e uma nova ocorrência elegível de sábado, ordenadas por instante UTC e sem pares duplicados. | Falta o cruzamento HTTP entre data civil e datas de serviço. |
| K · Oito leituras NET | FD-08, NET §4, DIS §4.3/DD-13, contrato de rede e de eventos | `findLines`, `findStops`, `findTrips`, `lineStopIds`, `tripsOfLine`, `tripsServingStop`, `occurrences` e `routesInInterval` têm as formas previstas e leem alterações ainda por confirmar no mesmo cliente. Cobre rascunho excluído, IDs concretos excluídos dos alvos recorrentes, candidato que serve a paragem apenas num plano persistido, versão publicada e plano vigente, partida estendida, limite UTC semiaberto e percursos distintos em intervalo finito ou aberto. | O leitor está integrado. Os testes podem detetar seleção incorreta de percurso ou perda do cliente transacional. |
| L · Leitura de retorno DIS | FD-07/08, DIS §4.3/DD-13, FD-02/03/04 DIS | `effectiveFor` lê efeitos ainda por confirmar, devolve o mapa por horário/data e aplica o percurso e o limite exclusivo. O alvo recorrente funciona com e sem UUID concreto. | A função está integrada. Os testes podem detetar perda do cliente ou seleção incorreta de efeitos. |

Os detalhes verificam o plano base da NET-11. A prova de integração da vista efetiva no HTTP, incluindo `expectedAt`, pertence a NET-14/20 e AC-10. O cenário L exercita diretamente a interface DIS já integrada.

### Questões pendentes

- **OQ-9** mantém pendentes a salvaguarda adicional de vigência/partida em intervalos longos ou abertos e a extensão Should REQ-DIS-16 nas listas. K exerce apenas os percursos acordados em DD-13, com datas em que a aplicabilidade do plano é conhecida.
- **OQ-11** tem o caso da inversão de março preparado em NET-17, ainda ignorado até confirmação formal. A preparação NET-10 mantém essa condição. As conversões de verão, inverno e meia-noite de DV-11 estão em A, B, H e J.
- **OQ-12** deixa pendente a assinatura transacional VAL. H exercita a operação interna já existente e o seu erro de domínio, sem presumir um endpoint ou uma assinatura nova. A tradução do erro para HTTP 400 só se aplica a uma operação que exija a criação concreta.

### Verificações da preparação

- `npm.cmd run lint` e `npm.cmd run typecheck` terminaram com código 0. Em PowerShell, as tentativas iniciais com `npm` foram bloqueadas pela política de execução de `npm.ps1`. O executável `npm.cmd` permitiu efetuar ambas as verificações.
- `git diff --check` e a verificação de espaços dos novos ficheiros foram executados. O CSV foi verificado quanto às 18 colunas e à unicidade da sessão.
- Comando previsto após revisão humana, com `TEST_DATABASE_URL` configurado: `npx tsx --test backend/core-api/test/integration/network-plans.test.ts`. A execução Red e os resultados PostgreSQL continuam pendentes.


## TASK-NET-10 — Execução Red

Sessão **S-20261211-D23**. David autorizou a execução após D21 e pediu a revisão das hipóteses M20 do PR #99. Base `375d530`, branch `test/net-plans`, com as alterações D21 preservadas. O cenário D testa o mapeamento HTTP do próprio Core conforme AC-06. L chama diretamente a leitura DIS integrada. A integração HTTP/web de `effectiveFor` e `expectedAt` continua em NET-14/20. H usa apenas a operação interna de NET-18, sem exigir a fronteira VAL de NET-22.

### Ambiente e resultados

Em cada execução, `initdb.exe` e `pg_ctl.exe` criaram uma instância PostgreSQL descartável numa porta livre, com escuta em `127.0.0.1`. O `psql.exe` confirmou `net10_disposable|17.2|127.0.0.1`. `TEST_DATABASE_URL` apontou à base descartável só no processo de execução. O auxiliar criou e removeu um esquema por cenário. Os servidores foram parados e os diretórios removidos. O daemon Docker estava indisponível e o PostgreSQL nativo permitiu executar toda a prova.

| Execução de `npx.cmd tsx --test backend/core-api/test/integration/network-plans.test.ts` | Resultado observado |
|---|---|
| Primeira | Exit 1. 12 executados, 1 aprovado (L), 11 falhados (10 funcionais e 1 defeito da fixture em K), 0 ignorados, 0 cancelados. |
| Após corrigir K | Exit 1. 12 executados, 2 aprovados (K/L), 10 falhados por `ERR_ASSERTION`, 0 ignorados, 0 cancelados, 0 todo. Duração do runner 11,71 s. |

| Caso | Classificação | Primeira asserção que falhou ou comportamento aprovado na repetição |
|---|---|---|
| A · AC-02/03 | Falha funcional esperada | Viagens de U1 em 10/7 devolveram 404 HTML; esperado 200. |
| B · AC-04/05 | Falha funcional esperada | Detalhe por UUID concreto devolveu 404 HTML; esperado 200. A consulta de Portagem ainda não foi alcançada. |
| C · AC-06/13/14 | Falha funcional esperada | A data 30/2 na lista por linha devolveu 404 HTML; esperado 400. Os restantes subcasos aguardam a rota. |
| D · AC-06 | Falha funcional esperada | A vista PostgreSQL para injeção de erros foi criada. A rota ausente devolveu 404 HTML antes de chegar ao SQL; esperado 500. O ramo 503 e `Retry-After` não foi executado. |
| E · AC-16/17, mapa de referência | Falha funcional confirmada | A primeira materialização criou UUIDs v7 diferentes dos de referência nos três níveis. As restantes asserções de persistência e releitura anteriores à comparação final passaram. |
| F · AC-16 | Falha funcional esperada | Os pedidos concorrentes ao detalhe e à lista devolveram 404. A primeira asserção de detalhe esperava 200. |
| G · AC-16/06 | Falha funcional esperada | O detalhe por horário/data devolveu 404 HTML; esperado 500. A rota ainda não chega à inserção com o trigger de rollback. |
| H · AC-17 | Falha funcional esperada | A primeira lista por linha fora da janela devolveu 404 HTML; esperado 200. A operação interna do mesmo cenário não foi alcançada. |
| I · AC-17 | Falha funcional esperada | O detalhe histórico por UUID devolveu 404 HTML; esperado 200. |
| J · AC-18 | Falha funcional esperada | A primeira lista de S1 por serviço devolveu 404 HTML; esperado 200. As verificações HTTP de Lobazes ficaram por alcançar. |
| K · FD-08, DD-13 DIS | Aprovado após corrigir o teste | Os oito métodos respeitaram o cliente transacional e as asserções de forma, percurso, vigência, limites e leitura sem materialização. Na primeira execução, Portagem devolveu também o horário S1 `s1-DU-0-595` (10002), omitido por erro na expectativa. O JSON do seed confirma a passagem às `24:31:04`. Foi corrigida a lista esperada para exigir ambos os candidatos, em ordem independente do SQL. |
| L · FD-07/08, DD-13 DIS | Aprovado nas duas execuções | `effectiveFor` respeitou a transação em curso, o percurso, a chave recorrente/data, o limite exclusivo e as asserções de leitura. |

### UUIDs fixos do PR #94

Na repetição, o par 401/2026-07-10 produziu a viagem `01a26675-be26-7133-ac27-cc1454ff4687` em lugar de `01900000-0000-7000-8001-202607100100`. A revisão corrente 1 recebeu `01a26675-be29-76a7-8df8-e5df3b6235de` em lugar de `01900000-0000-7000-8002-202607100100`. As 15 passagens receberam UUIDs gerados em lugar da série `01900000-0000-7000-8003-202607100101` a `01900000-0000-7000-8003-202607100115`. A FK permaneceu ligada à versão contratual 501. Antes da asserção final, passaram a igualdade `id = tripId = trips.id`, as 15 passagens esperadas, a contagem 1/1/15, as releituras pelas duas chaves e a ausência de escritas subsequentes. Os UUIDs gerados diferiram também entre execuções em bases limpas.

A origem é `resolvePlan` em `network-materialization.ts:59–80`, que entrega a primeira escrita a `insertInitialPlan`. As chamadas independentes de `uuidv7()` em `network-materialization.repository.ts:81,90,101` ignoram o mapa fixo. Na fase Green, aplicar o mapa apenas às primeiras criações dos pares contratuais, preservando a precedência do plano existente, o UUID v7 dos restantes pares e a transação existente.

### Revisão das regras M20 e reutilização do leitor

| Regra ou fronteira | Verificação e implicação |
|---|---|
| Plano persistido prevalece | Compatível com DD-13 e o contrato de rede. K provou o percurso persistido corrente em data com publicação divergente e a versão publicada em data sem ocorrência. Há seleção duplicada: `versionOn` escolhe primeiro por vigência e depois valida a variante, enquanto `findPublishedSchedule` filtra a variante antes de escolher. Coincidem para revisões válidas do mesmo horário, cuja variante é invariável. Em dados inconsistentes podem divergir. `routesInInterval` volta a representar a regra por segmentos. Na NET-11, reutilizar o leitor e manter uma única regra de seleção de percurso/plano ao compor as consultas HTTP, preservando o caminho transacional de escrita. |
| Instante de `findTrips` | A data de Lisboa é coerente com DV-11 para uma vigência expressa em data. Contudo, `new Date()` em `network.reader.ts:80` pode escolher outra revisão face ao `now` que DIS captura para a mesma operação, com relógio injetado ou viragem de dia. O contrato de eventos pede a versão em vigor na gravação. O fallback para a primeira versão publicada com vigência futura não consta dessa regra. K prova a etiqueta e a transação, sem validar a fronteira de vigência ou o fallback. A revisão estática identifica a diferença de relógio; alinhar a fonte de tempo sem mudar a assinatura acordada e decidir explicitamente a etiqueta do horário apenas futuro se for necessária. |
| Intervalos curtos e horas estendidas | `occurrences` recua pelo máximo `day_offset` da **partida**, reaplica a variante à data de serviço e filtra o instante UTC em `[from,to)` com `resolvePassageTime`. K confirmou a partida `24:25:00` à sexta de serviço, `2026-07-10T23:25:00Z` já no sábado civil de Lisboa, além dos limites inclusivo/exclusivo. Para a futura coleção de passagens HTTP, considerar o desvio de cada passagem na paragem e os limites entre meias-noites de Lisboa, como exige o contrato. |
| Intervalos longos ou abertos | `routesInInterval` usa as datas civis tocadas pelo intervalo e exclui a data final quando `to` é meia-noite de Lisboa. K passou a seleção finita/aberta, a deduplicação e a precedência no caso testado. Por inspeção, não recua a data inicial para partidas estendidas nem valida a hora de partida nas datas de fronteira. Pode omitir um percurso que só parte dentro do intervalo vindo do serviço anterior, ou incluir um percurso cujo serviço nessa data parte antes de `from`. A semântica adicional da salvaguarda continua condicionada por OQ-9/DD-14. Não se alterou o leitor nesta sessão. |
| Leitura exclusiva | Oito métodos inspecionados, apenas `SELECT` via cliente fornecido e cálculo em memória. K completou as chamadas com triggers de rejeição nas tabelas NET e verificou a ausência de tentativas, inclusive nas tabelas concretas. `effectiveFor` passou a prova análoga em L. |

O calendário existente já expõe `getLisbonCivilDate`, `addCivilDays`, `getCivilDayBounds` e `resolvePassageTime`. O leitor reutiliza a conversão de passagens e a variante. As funções locais de data/adição em `network.reader.ts` duplicam os dois primeiros auxiliares; reutilizá-los na NET-11 mantém a mesma semântica civil. A correção mínima de Green inclui montar as quatro rotas, validar parâmetros e mapear Problem Details, ligar a seleção/materialização/previsão existentes e corrigir a geração dos identificadores fixos.

Nenhuma falha da suite foi de infraestrutura. OQ-9, OQ-11 e OQ-12 permanecem pendentes e não correspondem a testes ignorados nesta execução. `npm.cmd run lint`, `npm.cmd run typecheck --workspace backend/core-api` e `git diff --check` passaram.


## TASK-NET-11 — Consultas Green

Sessão **S-20261211-D24**, branch `test/net-plans`, base `375d530`. Preservadas as evidências D21/D23. A comparação com `origin/main` em `66a5016` identificou 13 commits adicionais de contratos VAL, convenções e CI. As operações NET do OpenAPI e a implementação de base da rede não foram alteradas nesse intervalo. A branch de trabalho manteve a base de D23.

### Implementação e rastreabilidade

- **AC-02–06/13/14.** Quatro rotas públicas montadas no Core, com validação UUID v7 RFC e data real, resultados vazios e Problem Details. O mapeamento partilhado devolve `500 internal-error` e `503 service-unavailable` com `Retry-After`. A prova D atingiu ambos os ramos, usando falhas PostgreSQL injetadas no esquema isolado.
- **AC-16/17.** As coleções descobrem chaves candidatas e reutilizam a resolução da NET-18. Esta mantém o plano persistido corrente, a revisão exata e a transação do ADR-0015. A elegibilidade das passagens é verificada no plano aplicável, incluindo antes de escrever uma primeira ocorrência. Fora da janela os IDs concretos são nulos e as previsões não escrevem.
- **AC-18.** As passagens usam os limites UTC do dia civil de Lisboa, descobrem candidatas pelo desvio de cada passagem e conservam a data de serviço. Os pares são deduplicados antes de resolver e as passagens são ordenadas por instante. A primeira execução Green revelou um erro na expectativa D21 do caso J. O seed tem vigência desde 9/7, quinta-feira, e contém duas passagens desse serviço que são civis em 10/7. A asserção de vazio foi substituída pela verificação exata das duas previsões, respetivos horários, instantes, posição, data civil e IDs nulos. O caso misto original de sábado mantém-se.
- **Mapa de referência.** O primeiro INSERT reconhece apenas os pares contratuais de 10/7 (401–406) e 11/7 (407–412). Reserva os IDs 8001, 8002 e 8003 da viagem, revisão inicial e passagens por posição. A criação dos demais pares continua com UUID v7. A releitura de ocorrências existentes mantém os IDs persistidos. E comprovou a primeira materialização de referência, com a FK 501, as 15 passagens, a releitura e a ausência de duplicados.
- **Vista efetiva base.** Os detalhes devolvem `effectiveView` conforme o schema aprovado, com `scheduled`, `delayMinutes: null`, `notServedStopIds: []` e `applied: []`. Os testes de detalhe passaram a exigir explicitamente este objeto. A ligação funcional a `effectiveFor`, as horas `expectedAt` e a integração web ficam para NET-14/20.

### NetworkReader e M20

O leitor do PR #99 continua a fornecer as oito leituras DIS, com as assinaturas existentes e queries no cliente recebido. A consulta HTTP reutiliza as suas leituras de linha/paragem e a materialização existente para resolver planos, evitando uma segunda seleção aplicável no serviço HTTP. Mantém-se a prioridade DD-13. A diferença de ordem do filtro de variante só diverge em dados que violem a variante invariável de um horário. O leitor e a materialização reutilizam agora os mesmos auxiliares de calendário civil de Lisboa. K/L e a regressão DIS passaram, incluindo a prova da partida estendida e de ausência de escritas.

Revisto o relógio de `findTrips`: o leitor recebe o cliente da transação, mas o instante capturado por DIS não faz parte da assinatura. A chamada usa ainda o relógio do sistema. O comportamento da primeira versão com vigência futura mantém a questão registada em D23 até decisão que o justifique. Os intervalos longos e abertos mantêm a semântica integrada, condicionada por OQ-9. OQ-11 continua a condicionar a prova persistida da inversão de março e OQ-12 a integração VAL.

### Comandos e resultados observados

Ambiente Windows, Node 24, PostgreSQL nativo 17.2 descartável. `psql` confirmou `net11_disposable|17.2|127.0.0.1` nos dois clusters. A base foi usada apenas durante a prova e os clusters foram parados e removidos no fim.

| Verificação | Resultado |
|---|---|
| Red D23, `npx.cmd tsx --test backend/core-api/test/integration/network-plans.test.ts` | 12 casos, 2 aprovações, 10 falhas funcionais, 0 ignorados, exit 1. |
| Primeira Green, mesmo comando | 11 aprovações, 1 defeito da expectativa em J, 0 ignorados, exit 1. |
| Green final, mesmo comando | 12 aprovações, 0 falhas, 0 ignorados, exit 0. |
| `npx.cmd tsx --conditions=development --test` com `backend/core-api/test/integration/network-*.test.ts`, `core-api-network.test.ts`, `seed-network.integration.test.ts`, `network-calendar.test.ts`, `disruptions.*.test.ts` e `effective-view.test.ts` nos respetivos diretórios | 141 casos, 140 aprovações, 0 falhas, 1 ignorado por OQ-11, exit 0. |
| `npm.cmd test` | Exit 1. Core: 243 casos, 236 aprovações, 1 falha AC-39, 5 ignorados e 1 todo. VAL: 7/7. Notifications: 62 casos, 33 aprovações e 29 ignorados. Os testes dependentes de AMQP foram ignorados por ausência de `TEST_AMQP_URL`. |
| Baseline `375d530` extraída em diretório descartável. `node <tsx-cli> --conditions=development --test --test-name-pattern 'SIGTERM while the relay\|reject a bad service token' backend/core-api/src/index.test.ts backend/core-api/src/observability.acceptance.test.ts` | Exit 1. Reproduziu a mesma falha AC-39 (`null !== 0` após SIGTERM) e o mesmo todo VAL-05/OBS-05 (`404 !== 401`). Os dois já ocorriam sem as alterações NET-11. |
| `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build`, `git diff --check` | Exit 0 em cada comando. |

As quatro operações estão disponíveis para o frontend local através do prefixo público `/api/v1`. A implementação frontend, os ensaios de entrega e a integração por PR continuam pendentes.


### Revalidação após sincronização — S-20261211-D25

Branch `test/net-plans` sincronizada com `origin/main` em `66a5016`. O merge preservou as entradas do CSV de ambos os ramos. A revisão do diff confirmou as quatro operações do OpenAPI, a resolução de planos existente, o `NetworkReader` do PR #99 e os 12 pares de referência segundo o contrato. As expectativas corrigidas de Portagem e Lobazes mantêm a prova de passagem e de calendário.

- `npx.cmd tsx --test backend/core-api/test/integration/network-plans.test.ts` em PostgreSQL 17.2 descartável. 12 aprovados, 0 falhas, 0 ignorados, exit 0.
- Regressão NET/DIS com a mesma seleção de D24. 140 aprovados, 0 falhas, 1 ignorado por OQ-11, exit 0. O cluster foi encerrado e removido.
- `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` e `git diff --check origin/main...HEAD` terminaram com exit 0.

A suite global da D24 e a reprodução da falha AC-39 no commit base mantêm o registo acima. A D25 repetiu a suite dirigida e a regressão NET/DIS. O estado local das tarefas mantém-se sujeito à revisão e à integração do PR.

### Seguimento da revisão do PR #104 — S-20261211-D26

David Gregório aprovou explicitamente nesta sessão a alteração da asserção de Lobazes no cenário J, que passou a exigir as duas previsões provenientes do serviço de quinta-feira. **A aprovação humana foi posterior à execução Green da D24.** O registo histórico de D24 mantém a cronologia original.

A revisão aprovada do Miguel ([PR #104, sessão M25](https://github.com/BrunoX1201/MetroIsJustABus/pull/104#pullrequestreview-6305082381)) identificou transações desnecessárias para candidatos de variantes inaplicáveis. A parte publicada da consulta passa a filtrar pela variante semanal DV-11 de `civilDate - day_offset`. O ramo dos planos concretos mantém a seleção pela passagem UTC. O `UNION` mantém a deduplicação por horário/data e a escolha do plano aplicável continua na resolução NET.

O caso M exige apenas os pares aplicáveis. Cobre Lobazes no sábado civil com serviços de sexta e sábado, Portagem ao domingo com exclusão de variantes de dia útil e sábado, e o feriado de 8/12 com variante de dia útil e desvio de um dia. Antes da alteração, `npx.cmd tsx --test --test-name-pattern 'NET-10 M:' backend/core-api/test/integration/network-plans.test.ts` falhou por asserção, com cinco candidatos indevidos em Portagem ao domingo. Após a alteração, `npx.cmd tsx --test backend/core-api/test/integration/network-plans.test.ts` passou com 13 aprovações, 0 falhas e 0 ignorados. A regressão NET/DIS com a mesma seleção de D24 passou com 141 aprovações, 0 falhas e um ignorado por OQ-11. Os clusters descartáveis foram encerrados e removidos. `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` e `git diff --check` terminaram com exit 0.

#### Medição local em Portagem

O mesmo pedido `GET /v1/stops/01900000-0000-7000-8000-000000000433/passages?date=2026-12-10` foi executado seis vezes sequenciais por versão, em Windows com PostgreSQL 17.2 em loopback, esquema novo, seed operacional completo e relógio do Core fixo em `2026-12-11T12:00:00Z`. O primeiro pedido materializou os planos e os cinco seguintes leram o estado resultante. A instrumentação temporária contou as chamadas a `pg.Client.prototype.query`, incluindo transações, e mediu com `performance.now()` do envio HTTP até à leitura do JSON. As duas séries devolveram 304 passagens e a mesma impressão digital SHA-256 após excluir os IDs concretos gerados independentemente em cada esquema.

| Pedido | Queries antes | Queries depois | Latência antes | Latência depois |
|---|---:|---:|---:|---:|
| Primeiro | 5 744 | 3 042 | 999 ms | 782 ms |
| Cinco seguintes, mediana | 3 008 | 306 | 372 ms | 131 ms |

As cinco latências seguintes foram 374, 405, 372, 361 e 328 ms antes, e 137, 133, 131, 125 e 126 ms depois. São tempos locais observados. A comparação reproduz o cenário do Miguel com instrumentação e ambiente próprios, sem impor um objetivo de latência.

## TASK-NET-12 — Frontend Red

Sessão `S-20261211-M25`, branch `feat/net-web` a partir de `origin/main` `66a5016`. Os testes estão em `frontend/test/network-navigation.test.ts` e usam respostas simuladas com as formas de `core-api.yaml` (`Line`, `LineDetail`, `Stop`, `DatedPlan`, `DatedTripDetail`/`EffectiveView`). O módulo `frontend/src/network/networkApi.ts` só tem os tipos e funções vazias, para que a falha seja por asserção e não por importação.

| Casos | Rastreabilidade | O que verificam |
|---|---|---|
| 2 (visitante, passageiro com sessão) | AC-08 | `GET /api/v1/lines` chega com o caminho certo; o estado é `ready` com os dados do Core; só o passageiro envia `Authorization`. |
| Vazio | AC-08, AC-14 | `200 []` é o estado vazio, não um erro. |
| Erro | REQ-NET-06 | `404` e `5xx`/falha de rede dão mensagens diferentes em PT-PT. |
| Pesquisa | AC-08 | Por código/nome de linha e por nome de paragem servida, sem acentos nem maiúsculas. |
| Detalhe da linha | AC-08, REQ-NET-01 | Percurso pela ordem de `stopIds` de cada sentido. |
| Horas | AC-08, DV-11 | Hora e data civil em `Europe/Lisbon`, verão e inverno. |
| Navegação | DD-05 | Cada página tem um endereço (`#/...`) que se recarrega para a mesma página. |
| Identidades | AC-08, design §"web" | Viagem concreta por `GET /v1/trips/{id}`, previsão por `GET /v1/schedules/{scheduleId}/trips/{serviceDate}`. |
| 3 (detalhe da viagem) | AC-08; DIS AC-26 | Sem perturbação só a hora planeada; com atraso a planeada e a prevista (`expectedAt`); desviada marca as paragens não servidas sem as retirar. |

| Comando | Resultado observado |
|---|---|
| `npx tsx --test frontend/test/network-navigation.test.ts` (Node 22.20.0; o `.nvmrc` pede 24) | Exit 1. 12 testes, 12 falhas `AssertionError`, zero sucessos. |

Miguel aprovou os testes na mesma sessão, antes da implementação.

## TASK-NET-13 — Frontend Green

Sessão `S-20261211-M25`. `frontend/src/network/networkApi.ts` (pedidos por `apiFetch`, estados, pesquisa, percurso, horas de Lisboa, rotas por *hash*, identidade da viagem) e `NetworkView.tsx` (lista e pesquisa, detalhe da linha com o percurso ordenado e as viagens do dia, detalhe da paragem com as passagens do dia, página da viagem por UUID ou por horário/data). `App.tsx` deixou de usar dados de exemplo: `frontend/src/demoData.ts` foi apagado, o painel "Próximas partidas" ilustrativo saiu, os números da página inicial vêm de `/api/v1/lines`, `/api/v1/stops` e `/api/v1/disruptions`, e os avisos de serviço vêm de `GET /api/v1/disruptions` (ativos e previstos). O `npm test` do frontend passa a incluir `test/**/*.test.ts`, e o `tsconfig` inclui `test/`.

As viagens, as passagens e a página da viagem estão escritas contra o contrato, mas a `main` (`66a5016`) ainda não tem `GET /v1/lines/{id}/trips`, `/v1/stops/{id}/passages`, `/v1/trips/{id}` nem `/v1/schedules/{scheduleId}/trips/{serviceDate}` (TASK-NET-10/11, David). Um `404` sem JSON é tratado como rota indisponível: a página mostra "A informação da rede está indisponível…", sem dados inventados.

| Comando ou verificação | Resultado observado |
|---|---|
| `npx tsx --test frontend/test/network-navigation.test.ts` | Exit 0. 12 sucessos, zero falhas. |
| `npm run lint` | Exit 0. |
| `npm run typecheck` | Exit 0, depois de `npm ci` (a primeira execução falhou com `Cannot find module 'prom-client'` porque o `node_modules` local era anterior à `main`). |
| `npm run build` | Exit 0. |
| `npm test` | Exit 0. Frontend 43/43; nas outras workspaces zero falhas, com os casos de PostgreSQL/RabbitMQ ignorados (sem `TEST_DATABASE_URL`) e 1 `todo` VAL/OBS. |
| Browser (Vite `127.0.0.1:5173` → core-api local, PostgreSQL 17 descartável na porta 55433 com migrações e `seed-network`; não se usou `npm run dev` porque as portas 55432/5672 estavam ocupadas por outra *worktree*) | Lista com S1, S2, U1, U2, U3 do seed; pesquisa "republica" devolve S2, U2, U3 e as paragens República (asc/desc); U3 mostra Ida (Coimbra B → República (asc), 8 paragens) e Volta pela ordem; Coimbra B mostra as linhas S1, U1, U3; avisos vazios ("Não há avisos de serviço…"). Viagens do dia, passagens e `#/viagens/{id}` mostram o estado indisponível (rotas `404 text/html` no Core). |

### Depois da integração da NET-10/11 (#104)

`main` `60a223b` (merge do #104) juntada em `feat/net-web` sem alterações ao código da web; conflitos só por acréscimo no CSV e neste ficheiro, resolvidos mantendo as duas partes.

| Comando ou verificação | Resultado observado |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm run build`, `git diff --check` | Exit 0 em cada um. |
| `npm test` | Exit 0. Frontend 43/43 (inclui os 12 da NET-12); nas outras workspaces zero falhas, com os casos de PostgreSQL/RabbitMQ ignorados e 1 `todo` VAL/OBS. |
| Browser, mesmo ambiente (core-api reiniciado pelo `tsx watch` com o código do #104; seed já instalado) | **AC-08 reproduzido:** U3 em 2026-12-11 lista 149 viagens (a API devolve 149; primeira às 05:25, `departureAt` `05:25:00Z`, inverno); `#/viagens/{id}` concreto mostra as 8 paragens pela ordem com as horas planeadas e "Conforme o plano"; `#/horarios/{scheduleId}/2027-03-01` (fora da janela) mostra a previsão; Coimbra B em 2026-12-11 lista as passagens (a API devolve 311), incluindo serviços com partida no dia anterior; um UUID v7 inexistente em `#/viagens/` mostra "Não encontrámos o que procuras na rede." (`404 trip-not-found`). |

**Atualização (sessão `S-20261211-M26`):** ultrapassado pelo #110 (NET-14/20): os dois detalhes da viagem chamam `effectiveFor()`, e o DIS AC-26 foi verificado no browser (secção "DIS AC-26 no browser" abaixo). Na altura: DIS-12/15 e DIS AC-26: o detalhe da viagem devolvia sempre `effectiveView.status = scheduled` (`network-plans.service.ts`), porque o `effectiveFor()` ainda não estava ligado (NET-20). A apresentação do atraso e das paragens não servidas está coberta pelos testes da NET-12 com respostas simuladas, mas não foi verificada de ponta a ponta. Não verificado: `npm run dev` completo e serviço de notificações.

## TASK-NET-14 — Vista efetiva Red

Sessão **S-20261211-D30**, branch `test/net-effective-view`, base `00d1343`. David aprovou a matriz A–L antes da escrita e execução. A suite usa o Core e o `NetworkReader` reais, o seed operacional, o endpoint DIS autenticado com conta de teste `staff` e chaves de idempotência para o registo e fim, e consultas NET sem token. Cada caso usa um esquema isolado migrado e relógio controlado. Nos casos B–J a fixture é confirmada por uma chamada independente a `disruptionsService.effectiveFor` sobre o plano real. A asserção seguinte compara o HTTP com a expectativa explícita do caso.

| Caso | Rastreabilidade | Resultado observado |
|---|---|---|
| A · Plano sem perturbação | NET AC-10; controlo DIS AC-13 | Passou. Detalhe concreto preservado, `scheduled` e sem `expectedAt`. |
| B · Atraso concreto | NET AC-10; DIS AC-13 | Falhou. Identidade e plano preservados, vista HTTP `scheduled` em lugar de `delayed` com 10 min. |
| C · Equivalência dos detalhes | NET AC-10/21; DIS AC-13 | Falhou. Os dois detalhes devolveram o mesmo plano e a mesma vista base. Para a ocorrência afetada esperava-se `delayed` com 10 min. |
| D · Previsão afetada | NET AC-21; DIS AC-13 | Falhou. A previsão manteve ambos os IDs nulos, sem tentativa de escrita concreta. A vista ficou `scheduled` em lugar de `delayed`. |
| E · Atraso máximo | NET AC-10; DIS AC-14 | Falhou. Para atrasos de 5 e 15 min, a vista HTTP ficou `scheduled` em lugar de `delayed` com 15 min. |
| F · Precedência | NET AC-10/21; DIS AC-15/16 | Falhou. As duas leituras HTTP devolveram `scheduled`, quando se esperava `diverted` antes do cancelamento e `cancelled` depois. |
| G · Percurso por ocorrência | NET AC-21; parte HTTP de DIS AC-16/34/37 | Falhou. Para o mesmo `scheduleId` com partidas de 10/7 e 13/7 dentro do intervalo, a DIS confirma o desvio histórico em Portagem e a ausência desse efeito no percurso encurtado. Um segundo desvio confirma a interseção do percurso encurtado com Casa do Sal. Os detalhes HTTP afetados continuaram `scheduled`. |
| H · Fim entre partidas | NET AC-10; DIS AC-19 | Falhou. O endpoint DIS terminou o atraso às 12:00Z de 11/7, entre as partidas de 10/7 e 13/7, e devolveu a versão seguinte. A segunda viagem passou como `scheduled`. O HTTP da primeira perdeu o atraso histórico que a função DIS ainda calculava. |
| I · Limites e fim aberto | NET AC-21; DIS AC-17/18 e FD-04 | Falhou. O fim exclusivo deu `scheduled`, como esperado. As duas leituras afetadas, no início inclusivo e no intervalo aberto, deram `scheduled` em lugar de `delayed` e `diverted`. |
| J · Mesmo horário, datas distintas | NET AC-21; parte HTTP de DIS AC-36 | Falhou. A data fora do intervalo ficou `scheduled`. A data afetada continuou `scheduled` nas duas leituras em lugar de `delayed`. |
| K · Problem Details | NET AC-06/13; OpenAPI | Passou. Ambos os detalhes verificaram os `400` e `404` aplicáveis e os `500`/`503` injetados em PostgreSQL, com `Retry-After` no `503` e sem detalhes internos. |
| L · Escritas | NET AC-16/21; DIS FD-09; ADR-0015 | Passou. A primeira leitura elegível fez uma instrução de escrita por tabela concreta e criou uma viagem, uma revisão e 15 passagens. As releituras e a previsão não escreveram. Triggers e snapshots confirmaram a ausência de escritas adicionais nas tabelas auditadas do catálogo, DIS, auditoria e outbox. |

Em Windows com PostgreSQL nativo 17.2, `initdb.exe` e `pg_ctl.exe` criaram uma instância com porta livre e escuta em `127.0.0.1` para cada execução. `psql.exe` confirmou `net14_disposable|17.2|127.0.0.1`. O URL de teste foi limitado ao processo e os clusters foram parados e removidos.

- `npx.cmd tsx --test backend/core-api/test/integration/network-disruptions.test.ts`: as duas execuções terminaram com exit 1. Na execução final, **12 executados, 3 aprovados, 9 falhas funcionais, 0 ignorados, 0 cancelados e 0 todo**. As nove falhas foram `ERR_ASSERTION` na vista HTTP, depois de confirmados os efeitos pela função DIS. Não houve falhas de infraestrutura, autenticação ou preparação dos dados. As asserções de `expectedAt` dos detalhes afetados ficam por alcançar até a vista HTTP correta passar a comparação.
- `npm.cmd run lint`: a primeira tentativa identificou uma variável de desestruturação não utilizada no teste. Corrigida sem alterar a expectativa. A repetição, `npm.cmd run typecheck` e `git diff --check` passaram. O ficheiro novo foi também verificado diretamente quanto a espaços.

G instala a segunda versão publicada com uma fixture SQL, seguindo a técnica já usada em NET-10. Esta prova HTTP não substitui a publicação STF transacional nem a prova da sua corrida com a materialização. O agregado `affected.tripIds`, a rejeição do UUID concreto como alvo e a preservação do evento já gravado continuam nas provas DIS AC-34/36/37. Ficam pendentes a ligação NET-20/DIS-12, a prova no browser DIS-15/16 e AC-26, a publicação integrada STF e a salvaguarda OQ-9. REQ-DIS-16 mantém-se Should, fora desta suite.

## TASK-NET-20 — Vista efetiva Green no HTTP

Sessão **S-20261211-D31**, branch `test/net-effective-view`, base `00d1343`. David aprovou os resultados Red de D30 antes da implementação. A comparação no início confirmou `origin/main` na mesma base e o PR recente #108 de Miguel limitado a evidência; não havia sobreposição na implementação. A suite Red e a evidência individual D30 foram preservadas.

Ambos os detalhes chamam `disruptionsService.effectiveFor` com a identidade, partida e paragens ordenadas do plano aplicável. A resposta é obtida pela chave `scheduleId|serviceDate`. Apenas `delayed` acrescenta `expectedAt` ao segundo em UTC. Identidade, percurso, ordem e `plannedAt` são preservados. Os erros de persistência propagam-se pelo tratamento HTTP existente. A ligação não altera as listas, a materialização, os UUIDs de referência ou as regras DIS.

| Verificação | Resultado observado |
|---|---|
| `npx.cmd tsx --test backend/core-api/test/integration/network-disruptions.test.ts` | 12 aprovados, 0 falhas, 0 ignorados, exit 0. Os 9 casos que falharam em D30 passaram e os 3 controlos mantiveram-se verdes. |
| `npx.cmd tsx --test backend/core-api/test/integration/network-plans.test.ts` | 13 aprovados, 0 falhas, 0 ignorados, exit 0. |
| `npx.cmd tsx --conditions=development --test` com as suites `network-*.test.ts`, `core-api-network`, `seed-network.integration`, `network-calendar`, `disruptions.*.test.ts` e `effective-view` | 153 aprovados, 0 falhas, 1 ignorado por OQ-11, exit 0. |
| `npx.cmd tsx --conditions=development --test` com `disruption-events.contract.test.ts`, `disruption-trace.integration.test.ts` e `outbox.relay.test.ts` | 4 aprovados, 0 falhas, 4 ignorados por ausência de `TEST_AMQP_URL`, exit 0. |
| `npx.cmd tsx --test frontend/test/network-navigation.test.ts` | 12 aprovados, 0 falhas, 0 ignorados, exit 0. A primeira tentativa no sandbox Windows falhou ao iniciar o `tsx` (`uv_os_get_passwd: ENOMEM`). A repetição fora do sandbox passou sem alterar os testes. |
| `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` e `git diff --check` | Exit 0. |

As suites Core usaram PostgreSQL 17.2 descartável em loopback, base `net20_disposable`, migrações e esquemas isolados. Os clusters foram encerrados e removidos.

- **NET-20/DIS-12:** integração e prova HTTP locais. Os casos B–J confirmam os efeitos esperados. L verifica as escritas legítimas da primeira materialização e a ausência de escritas adicionais. K verifica a preservação de Problem Details.
- **DIS-15/16 e AC-26:** a renderização dos campos já está coberta pelos testes do frontend #106. A prova em browser com o Core enriquecido foi feita depois do merge (sessão `S-20261211-M26`, secção seguinte).
- **Publicação STF integrada:** continua pendente. G usa uma versão preparada por fixture e valida o percurso aplicável pelo detalhe HTTP.
- **OQ-9:** salvaguarda de intervalos longos ou abertos pendente. Os efeitos nas listas permanecem na extensão Should REQ-DIS-16.

## DIS AC-26 no browser (sessão `S-20261211-M26`)

| Passo | Resultado observado |
|---|---|
| Ambiente | Worktree em `origin/main` `701236f` (merge do #110). PostgreSQL 17 descartável na porta 55433 (`init.sql`, migrações, `seed-network`), core-api com `npm run dev --workspace backend/core-api` (`WORKERS=off`, RabbitMQ inexistente), Vite em `127.0.0.1:5173`. As portas 55432/5672 eram de outra *worktree* (`metro-m16`) e não foram tocadas. |
| Viagem | U3 S-P de 2026-12-11, partida `23:01:00Z` (`trips.id` `01a266d7-0e41-7494-b7dd-8d89f78cb53f`, `scheduleId` `01900000-0000-7000-8000-000000010819`), 8 paragens, República (desc) → Coimbra B. |
| Registo | Conta `staff` criada com `create-staff` (`tsx`), login `POST /api/v1/auth/login` → 200. `POST /api/v1/disruptions` com `Idempotency-Key`, `type: delay`, `tripIds: [scheduleId]`, `startsAt` 20:41:48Z, `delayMinutes: 10` → `201`, `status: active`, `version: 1`. `GET /api/v1/trips/{id}` → `effectiveView.status: delayed`, `delayMinutes: 10`. |
| Browser, sem sessão (botões "Entrar"/"Registar" visíveis) | `#/viagens/{trips.id}` e `#/horarios/{scheduleId}/2026-12-11`: "Atrasada 10 min"; as 8 paragens mostram a hora planeada e "Prevista" = planeada + 10 (23:01 → 23:11 … 23:10 → 23:20). |
| Fim antes de dep(T1,D) | `POST /api/v1/disruptions/{id}/end` com `expectedVersion: 1` às 20:42:04Z → `200`, `status: ended`, `version: 2`. `GET /api/v1/trips/{id}` → `scheduled`, `delayMinutes: null`. |
| Browser depois do fim | As duas páginas recarregadas mostram "Conforme o plano" e só as horas planeadas; nenhum "Prevista". |

**AC-26: passa** (verificação manual no browser, 2026-12-11, `701236f`). Observação fora do AC: o painel "Avisos de serviço" só carrega quando a aplicação arranca (`App.tsx`), por isso depois do fim continuou a mostrar "Atraso · 10 min · Em curso" até a página ser recarregada de facto (`location.reload()`); depois disso desapareceu (`GET /api/v1/disruptions` → lista vazia). Não verificado: o AC-25 pela página "Perturbações" do pessoal (DIS-14), o *script* `scripts/e2e/disruptions.mjs` e o ambiente de dev publicado.

## Uso de IA

Sessões `S-20261211-D02` (PL6), `S-20261211-D03` (auditoria e execução da NET-02), `S-20261211-D04` (encerramento da NET-03), `S-20261211-D05` (calendário Red), `S-20261211-D06` (calendário Green), `S-20261211-D07` (persistência e seed Red), `S-20261211-D08` (migrações e seed Green), `S-20261211-D09` (instalação operacional), `S-20261211-D10` (terceira revisão do PR #81), `S-20261211-D11` (cobertura permanente das horas no seed), `S-20261211-D12` (preparação do catálogo Red) e `S-20261211-D15` (execução do catálogo Red). A aprovação humana original da PL6 está ligada em [review.md](review.md).

A sessão `S-20261211-D18` regista a ordenação do catálogo aprovada no seguimento da revisão do PR #88.

A sessão `S-20261211-D13` regista a preparação e a aprovação humana da matriz da NET-17.

A sessão `S-20261211-D17` regista a execução Red da NET-17 após integração da NET-07.

A sessão `S-20261211-D19` regista a implementação Green e as provas locais da NET-18.

A sessão `S-20261211-D22` regista o comentário sobre a ordem da instrução de isolamento e a verificação de UUIDs remetida para NET-10/11.
