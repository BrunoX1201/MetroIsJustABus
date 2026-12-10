# Validação — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8 · **Data:** 2026-12-10 (PL7)
**Estado:** contratos integrados no PR #55; testes HTTP vermelhos de OBS-03 criados, implementação pendente.

| Cenário | Tarefa | Resultado |
|---|---|---|
| AC-01/02/05/06 (HTTP) | TASK-OBS-03 | 13 asserções vermelhas nos três serviços; marcadas `todo` até OBS-04/06. |
| AC-01 (logs), AC-03/04 e AC-06 (falha de dependências) | TASK-OBS-03/05/06 | Testes de integração condicionados aos logger, clientes e fluxos reais. |
| AC-07 a AC-11 | TASK-OBS-07/08 | Não executado; depende dos fluxos integrados. |
| AC-12 | TASK-OBS-06/08 | Não executado; depende do proxy e endpoints implementados. |

## TASK-OBS-02 — contratos e ADR (2026-12-10)

`backend/contracts/observability.md`, os três OpenAPI, `auth-token.md`, o contrato dos eventos e ADR-0011 foram preparados para revisão. A sintaxe YAML dos três OpenAPI foi analisada com Ruby `YAML.load_file` e `git diff --check` passou. Isto verifica apenas os artefactos documentais; **não demonstra** AC-01 a AC-12 nem que o proxy bloqueia os endpoints. Os testes vermelhos de TASK-OBS-03 e a implementação de TASK-OBS-04 a 08 continuam por fazer após a aprovação do ADR/contratos.

## TASK-OBS-03 — testes HTTP vermelhos (2026-12-10)

Foram criados testes de aceitação HTTP para os três serviços: geração de `X-Trace-Id`, rejeição de um ID fornecido pelo cliente, métricas com rótulos normalizados e separação entre `/health` e `/ready`. Core também testa `401` com token de serviço inválido e verifica que o ID fornecido não é adotado. Os testes usam as aplicações reais e portas locais efémeras; não simulam respostas de observabilidade.

Comando vermelho: `OBS_RED=1 node --import tsx --conditions=development --test backend/core-api/src/observability.acceptance.test.ts backend/validation-service/src/observability.acceptance.test.ts backend/notification-service/src/observability.acceptance.test.ts`. Resultado: **13 falhas por `AssertionError`, exit 1**. Exemplos: `X-Trace-Id` ausente (`''` não corresponde a 32 hexadecimais); `POST /v1/internal/validations` devolve `404` em vez de `401`; `/metrics` e `/ready` devolvem `404` em vez de `200`. As portas locais foram autorizadas para esta execução; a primeira tentativa no sandbox falhou por `EPERM` antes das asserções e não é contada como teste vermelho.

Sem `OBS_RED=1`, o mesmo comando termina com **0 falhas e 13 `todo`**. As asserções continuam a executar e serão ativadas removendo o `todo` em OBS-04/06. `npm run typecheck` e `npm run lint` passaram após `npm ci --ignore-scripts` no worktree temporário.

Ainda faltam testes de JSON em stdout (AC-01), propagação entre validação e Core e através da outbox (AC-03/04), e readiness com falha real de PostgreSQL/RabbitMQ (AC-06). Estes exigem os pontos de injeção e fluxos de domínio correspondentes; não há evidência de que os AC estejam cumpridos. OBS-08 cobrirá os cenários integrados e AC-12. PR #58 aberto; os checks de CI ainda estão a correr. A execução integrada fica para OBS-08.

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
