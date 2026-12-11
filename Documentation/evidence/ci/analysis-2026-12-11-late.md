# Verificação atualizada de CI e evidências — 11/12/2026 (após as 19h06 UTC)

**Âmbito:** fotografia da API do GitHub Actions, após o run [48851185946](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48851185946). Dados exportados em `Documentation/evidence/ci/runs.csv` (410 execuções distintas, com histórico desde 10/11/2026). Não é uma medição de runners nem uma leitura direta da VM.

## Método e resultados

A API `/actions/runs?per_page=100&page=N` foi consultada nas páginas 1–5. Foram deduplicados os `run_id` e exportados `run_id,created_at,updated_at,duration_s,event,branch,head_sha,status,conclusion,title`, ordenados por `created_at` decrescente. A duração é `updated_at - created_at` em segundos; inclui fila/aprovações, pelo que **não mede só execução**. O CSV foi verificado com 10 colunas em todas as 411 linhas (1 cabeçalho, 410 execuções).

Na janela a partir de **05/12/2026**, foram observadas **393 execuções concluídas**: **318 com sucesso**, **12 com falha** e **63 canceladas**. Não se presume que uma execução cancelada tenha concluído o deploy, nem que uma execução com sucesso seja prova individual de todos os requisitos funcionais.

O último run de `main` observado, [48851185946](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48851185946), sobre o commit `66a50167431560465449cc2bd021c3f850d925e1`, terminou com **sucesso**. Os jobs `source-checks`, `container-smoke`, publicação/verificação das quatro imagens, `deploy-development`, `system-tests-development` e `deploy-production` estão assinalados como `success`.

## Evidência do deploy (fotografia, não versão final)

O log do job `deploy-production` (ID `150221045373`) regista às **19:06:22 UTC**:

```text
Production deployment verified: sha-66a50167431560465449cc2bd021c3f850d925e1 (blue)
```

O log mostra os contentores da cor `blue` como saudáveis, o smoke HTTP do proxy e os endpoints básicos, mas **não demonstra** por si só o SHA no rodapé visual da web. É preciso repetir a verificação depois do último merge destinado à entrega (e, se necessário, confirmar na VM). A cor `blue` e o commit acima só são garantidos para a execução registada, não para alterações futuras.

## Integridade de `ai-sessions.csv`

A versão de `main` consultada nesta verificação contém **158 sessões**, **18 colunas por linha**, **um cabeçalho** e **zero `session_id` duplicados**. Não foram preenchidos automaticamente `effort_min` nem intervenções humanas em falta, pois isso exige confirmação das pessoas que fizeram o trabalho.

## Limites para a entrega

A versão atual da especificação de observabilidade ainda regista como pendentes os testes integrados que dependem do fluxo funcional de validação entre `validation-service` e `core-api`, bem como evidência operacional de Prometheus/Grafana, falhas e rollback. O facto de um pipeline estar verde não converte estes testes pendentes em resultados concluídos. As secções de relatório escritas antes desta fotografia têm dados históricos e devem ser revistas antes da submissão.
