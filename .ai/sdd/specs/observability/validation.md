# Validação — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8 · **Data:** 2026-12-10 (PL7)
**Estado:** contratos e testes HTTP vermelhos integrados; OBS-04 implementado em PR; OBS-06 implementado em PR, pendente de revisão e integração; OBS-05 condicionado aos fluxos reais.

| Cenário | Tarefa | Resultado |
|---|---|---|
| AC-01/02/05/06 (HTTP) | TASK-OBS-03 | 13 asserções vermelhas nos três serviços; marcadas `todo` até OBS-04/06. |
| AC-01/02 (logs e adoção interna) | TASK-OBS-04 | 9 testes HTTP dos três serviços e 3 testes do middleware autenticado passaram. |
| AC-03/04 e AC-06 (falha de dependências) | TASK-OBS-05/06 | Testes de integração condicionados aos clientes e fluxos reais. |
| AC-07 a AC-11 | TASK-OBS-07/08 | Não executado; depende dos fluxos integrados. |
| AC-12 | TASK-OBS-06/08 | Não executado; depende do proxy e endpoints implementados. |

## TASK-OBS-02 — contratos e ADR (2026-12-10)

`backend/contracts/observability.md`, os três OpenAPI, `auth-token.md`, o contrato dos eventos e ADR-0011 foram preparados para revisão. A sintaxe YAML dos três OpenAPI foi analisada com Ruby `YAML.load_file` e `git diff --check` passou. Isto verifica apenas os artefactos documentais; **não demonstra** AC-01 a AC-12 nem que o proxy bloqueia os endpoints. Os testes vermelhos de TASK-OBS-03 e a implementação de TASK-OBS-04 a 08 continuam por fazer após a aprovação do ADR/contratos.

## TASK-OBS-03 — testes HTTP vermelhos (2026-12-10)

Foram criados testes de aceitação HTTP para os três serviços: geração de `X-Trace-Id`, rejeição de um ID fornecido pelo cliente, métricas com rótulos normalizados e separação entre `/health` e `/ready`. Core também testa `401` com token de serviço inválido e verifica que o ID fornecido não é adotado. Os testes usam as aplicações reais e portas locais efémeras; não simulam respostas de observabilidade.

Comando vermelho: `OBS_RED=1 node --import tsx --conditions=development --test backend/core-api/src/observability.acceptance.test.ts backend/validation-service/src/observability.acceptance.test.ts backend/notification-service/src/observability.acceptance.test.ts`. Resultado: **13 falhas por `AssertionError`, exit 1**. Exemplos: `X-Trace-Id` ausente (`''` não corresponde a 32 hexadecimais); `POST /v1/internal/validations` devolve `404` em vez de `401`; `/metrics` e `/ready` devolvem `404` em vez de `200`. As portas locais foram autorizadas para esta execução; a primeira tentativa no sandbox falhou por `EPERM` antes das asserções e não é contada como teste vermelho.

Sem `OBS_RED=1`, o mesmo comando termina com **0 falhas e 13 `todo`**. As asserções continuam a executar e serão ativadas removendo o `todo` em OBS-04/06. `npm run typecheck` e `npm run lint` passaram após `npm ci --ignore-scripts` no worktree temporário.

OBS-04 acrescentou testes de JSON em stdout (AC-01). Ainda faltam propagação entre validação e Core e através da outbox (AC-03/04), e readiness com falha real de PostgreSQL/RabbitMQ (AC-06). Estes exigem os pontos de injeção e fluxos de domínio correspondentes; não há evidência de que esses AC estejam cumpridos. OBS-08 cobrirá os cenários integrados e AC-12. PR #58 foi integrado. A execução integrada fica para OBS-08.

## TASK-OBS-04 — trace e logs JSON (2026-12-10)

Foram acrescentadas três asserções de log, uma por backend. Com `OBS_RED=1 node --import tsx --conditions=development --test --test-name-pattern='should log a completed' ...`, **3 falhas por `AssertionError`** (cabeçalho `X-Trace-Id` ausente, exit 1), antes de alterar o middleware. Depois, `node --import tsx --conditions=development --test` nos três `observability.acceptance.test.ts` e em `backend/shared/src/observability.test.ts` terminou com os 9 testes ativos de cabeçalho/log e 3 de autenticação interna verdes; os 7 `todo` de OBS-05/06 e da rota VAL ainda não demonstram implementação. `npm run typecheck`, `npm run lint`, `npm test` e `npm run build` passaram (exit 0; os `todo` continuam listados na saída). O CI será registado quando disponível.

O middleware gera um novo ID público, coloca-o em `X-Trace-Id` e em `response.locals` (usado por Problem Details) e emite um log JSON de conclusão sem URL, cabeçalhos nem corpo. `requireServiceToken()` só adota o ID interno válido depois de validar o token. O teste partilhado cobre ID válido autenticado, token inválido e ID malformado. A rota real `POST /v1/internal/validations` ainda não existe; o respetivo teste de OBS-03 permanece `todo` até VAL-05/OBS-05.

Atualização de 11/12: a branch foi conciliada com `main` após a integração de workers do Core e da API de notificações. O `requestTrace` foi aplicado também ao `createApp({ pool })` que a produção usa nas notificações, e o teste de aceitação passou a usar essa aplicação. `npm run build`, `npm run lint`, `npm run typecheck` e `npm test` passaram; os testes de integração sem `TEST_DATABASE_URL`/`TEST_AMQP_URL` ficaram saltados. Os testes `todo` de OBS-06 continuam pendentes neste PR #64.

## TASK-OBS-06 — métricas, readiness e bloqueio público (2026-12-10)

Antes da implementação, `OBS_RED=1 node --import tsx --conditions=development --test --test-name-pattern='should (expose normalized|keep)' backend/core-api/src/observability.acceptance.test.ts backend/core-api/src/observability.readiness.test.ts backend/validation-service/src/observability.acceptance.test.ts backend/notification-service/src/observability.acceptance.test.ts` terminou com **7 falhas por `AssertionError`**: `/metrics` e `/ready` responderam `404` em vez de `200`; o teste de PostgreSQL indisponível esperava `503` e recebeu `404`. Saída guardada em `/private/tmp/metro-obs06-red.log` durante a implementação.

Com os endpoints implementados, as 6 asserções de métricas/readiness foram ativadas (sem `todo`); a falha de PostgreSQL foi coberta por aplicação real com pool injetado. `npm run typecheck`, `npm test` e `npm run build` passaram. O primeiro `npm run lint` detetou duas constantes `pending` já sem uso nos testes de validation/notification; foram removidas e o lint foi repetido. O smoke de contentores verifica `404` para caminhos públicos de Core, notificações e validação, incluindo maiúsculas e barra final. O CI confirma esta verificação quando correr.

Readiness de validation-service e notification-service responde por agora pela saúde do processo; estes serviços ainda não criam clientes de PostgreSQL/RabbitMQ em `main`. Assim que os fluxos respetivos forem integrados, acrescentar checks das dependências reais e testes de falha antes de declarar AC-06 completo. Também falta confirmar AC-12 no proxy real/CI; esta sessão não demonstra ainda essa execução.

A revisão do smoke identificou um risco de rollback para uma imagem anterior que ainda não bloqueia `/metrics`: o script novo rejeitaria essa imagem apesar de estar saudável. O smoke do CI e do deploy novo mantém a verificação; o rollback define `SMOKE_CHECK_MONITORING=off` apenas para a imagem anterior e continua a testar a saúde HTTP e a página.

Atualização de 11/12 após revisão de Miguel: integraram-se `main` e o #64 no branch. Foram acrescentadas métricas de processo (`collectDefaultMetrics`) e o teste de `process_cpu_user_seconds_total` nos três serviços. O `/ready` de notification-service passou para o `createApp({ pool })` que a produção usa, verifica PostgreSQL e devolve 503 com `dependencies: ['postgres']` sem expor o erro. Um teste novo confirma que `/health` continua 200 quando a BD falha. Antes da alteração, quatro testes falharam por `AssertionError` (métrica de processo ausente, `/metrics` e `/ready` 404 no `createApp`, 404 em vez de 503 na falha de BD); depois, os quatro passaram. Comandos e saídas: `/private/tmp/metro-obs06-red-20261211.log` e `/private/tmp/metro-obs06-green-20261211.log` na sessão local. O RabbitMQ é verificado pelo `/worker-health` do contentor worker, conforme ADR-0014, e não pelo `/ready` HTTP.

## Pesquisa de um trace nas duas cores (por executar)

Depois de instalar os serviços e obter um `traceId` real, usar os nomes de contentor correspondentes no Compose de produção e pesquisar ambas as cores. Substituir `TRACE_ID_AQUI` pelo valor devolvido na resposta; guardar o comando e a saída relevante na evidência, sem tokens ou dados pessoais.

```sh
TRACE_ID=TRACE_ID_AQUI
for service in core-api validation-service notification-service; do
  for color in blue green; do
    docker logs "metro-${color}-${service}" 2>&1 | grep -F "$TRACE_ID" || true
  done
done
```

Os nomes seguem `deploy/prod/app.compose.yaml`; o comando acima é um roteiro, não um resultado de teste.


## TASK-OBS-05 — propagação da correlação na perturbação (11/12/2026)

A branch `feat/obs05-disruption-trace-20261211` substitui a
identificação provisória da operação por `currentTraceId()` na criação
dos eventos de perturbação, com fallback para o identificador da operação
em chamadas ao serviço sem contexto HTTP. O `eventId` e as regras de
idempotência são preservados. O relay regista `eventId` e
`correlationId` na publicação confirmada pelo RabbitMQ (e na falha).
O consumidor de notificações já regista `correlationId`.

O novo teste
`backend/core-api/test/integration/disruption-trace.integration.test.ts`
verifica que o `X-Trace-Id` devolvido na resposta coincide com o
`correlationId` efetivamente persistido no outbox.

**Verificação:** teste criado e submetido para execução no CI com
PostgreSQL real; não executado localmente pelo agente (sem checkout /
serviços). Não houve inspeção de logs reais do relay/consumidor em
produção. O AC-11 integrado e os cenários AC-03/08 dependentes do
validador continuam por demonstrar. Esta alteração é **parcial de
OBS-05**, não valida por si só todo o requisito NFR-6.

### AC-10 — compra rastreável sem dados pessoais

Foi acrescentado um registo de resultado de compra ao `ticketsRouter`
(`Ticket purchase completed`, código estável `issued`/`replayed`).
O logger `@metro/shared/observability` reutiliza o `traceId` do
contexto do pedido e **não regista** token, passageiro, chave idempotente
ou identificadores dos bilhetes. O teste
`disruption-trace.integration.test.ts` usa um passageiro de teste
com PostgreSQL e verifica, numa compra HTTP real, a correspondência
entre `X-Trace-Id` e a mensagem de conclusão, bem como a ausência
de dados pessoais.

O teste foi escrito antes da alteração em `tickets.routes.ts`.
**Prova Red real:** [CI 48828873173](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48828873173), sobre `0349d180`, executou `npm test` com a nova asserção **antes** do logger de resultado; falhou por `AssertionError: The business result must be correlated to the HTTP response trace`, tal como esperado. **Prova Green real:** [CI 48828915908](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48828915908), sobre `e9e288eb`, concluiu `source-checks` com sucesso, incluindo `npm test`, `lint`, `typecheck` e `build`. A revisão da PR deve confirmar também `container-smoke`. Não foi feita observação de logs da VM nesta sessão.

## TASK-OBS-07 — preparação da monitorização (11/12/2026)

A branch `feat/obs07-monitoring-stack-20261211` acrescenta:
- Descoberta `file_sd` com as seis instâncias HTTP das duas cores, rótulos
  de serviço/cor/atividade e substituição atómica do ficheiro;
- Serviços Prometheus (scrape de 15 segundos) e Grafana num perfil Compose
  opcional, sem exposição externa, com dashboard e datasource versionados;
- Atualização do ficheiro de descoberta depois da promoção e do rollback;
- Testes `node --test scripts/monitoring-targets.test.mjs` no CI,
  documentando os casos azul/verde, cor inválida e escrita completa.

**Estado da verificação:** os testes foram definidos na branch e adicionados
ao job `source-checks`; a execução do CI e a validação do Compose serão
registadas após o resultado real da PR. Não houve acesso à VM de produção,
ativação de Prometheus/Grafana, observação de alvos ou rollback real nesta
sessão. Por isso **AC-07 e AC-09 não estão concluídos**; OBS-08 e OBS-09
continuam pendentes de evidência funcional e de ambiente.


## Preparação OBS-05/06/08/09 — 11/12/2026 (sem fecho prematuro)

As seguintes verificações foram propostas em PRs distintos; **o código e os testes de aceitação só podem ser declarados aprovados após o respetivo CI e revisão**:

- [PR #123](https://github.com/BrunoX1201/MetroIsJustABus/pull/123), OBS-06: teste de aplicação real do `validation-service` com pool PostgreSQL injetado, incluindo `/health=200` com BD em falha, `/ready=503`, recuperação `200` sem reinício e métricas sem diagnósticos internos.
- [PR #124](https://github.com/BrunoX1201/MetroIsJustABus/pull/124), OBS-05: teste de correlação da resposta pública ao `validation-service`, cabeçalho autenticado dirigido ao Core, `validation_attempts.last_trace_id` e log JSON, rejeitando o `X-Trace-Id` escolhido pelo cliente. É empilhado sobre VAL-07 (#116).
- [PR #125](https://github.com/BrunoX1201/MetroIsJustABus/pull/125), OBS-08: amplia o smoke de contentores para consultar o `/ready` real dos três backends e acrescenta variantes de maiúsculas, barra final e query string ao bloqueio público `AC-12`.

**Por demonstrar para encerrar OBS-08 e OBS-09:** sucesso dos checks sobre os SHAs integrados, traço completo da validação pelo Core real (e não apenas o seu *double* HTTP), perturbação e notificação com paragem/reposição, dashboard Prometheus/Grafana nas duas cores, pesquisa de `traceId` nos contentores reais e evidência com comandos/saídas/SHAs na VM. Os PRs acima não demonstram por si só estas ações.
