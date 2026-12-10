# Validação — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8 · **Data:** 2026-12-10 (PL7)
**Estado:** implementação e testes ainda não iniciados; revisão humana de FD/DD registada em `review.md` (PR #53).

| Cenário | Tarefa | Resultado |
|---|---|---|
| AC-01 a AC-06 | TASK-OBS-03 a 06 | Não executado. |
| AC-07 a AC-11 | TASK-OBS-07/08 | Não executado; depende dos fluxos integrados. |
| AC-12 | TASK-OBS-06/08 | Não executado; depende do proxy e endpoints implementados. |

## TASK-OBS-02 — contratos e ADR (2026-12-10)

`backend/contracts/observability.md`, os três OpenAPI, `auth-token.md`, o contrato dos eventos e ADR-0011 foram preparados para revisão. A sintaxe YAML dos três OpenAPI foi analisada com Ruby `YAML.load_file` e `git diff --check` passou. Isto verifica apenas os artefactos documentais; **não demonstra** AC-01 a AC-12 nem que o proxy bloqueia os endpoints. Os testes vermelhos de TASK-OBS-03 e a implementação de TASK-OBS-04 a 08 continuam por fazer após a aprovação do ADR/contratos.

Ainda não há testes vermelhos nem implementação desta funcionalidade. Registar aqui os comandos, falhas iniciais por asserção, runs de CI, SHA e resultados finais quando as tarefas forem executadas.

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
