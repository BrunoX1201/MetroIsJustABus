# Validação — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8 · **Data:** 2026-12-10 (PL7)
**Estado:** implementação e testes ainda não iniciados; revisão humana de FD/DD registada em `review.md` (PR #53).

| Cenário | Tarefa | Resultado |
|---|---|---|
| AC-01 a AC-06 | TASK-OBS-03 a 06 | Não executado. |
| AC-07 a AC-11 | TASK-OBS-07/08 | Não executado; depende dos fluxos integrados. |
| AC-12 | TASK-OBS-06/08 | Não executado; depende do proxy e endpoints implementados. |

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
