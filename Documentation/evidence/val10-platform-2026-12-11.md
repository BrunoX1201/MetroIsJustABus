# TASK-VAL-10 — preparação da plataforma de validação (11/12/2026)

**Âmbito:** alterações de infraestrutura/proxy executáveis de forma independente do módulo de negócio em desenvolvimento pelo João. Esta evidência documenta a alteração de configuração; **não certifica a aceitação funcional de tickets**.

## Alterações de plataforma propostas

- `frontend/nginx.conf`: rota `/api/validation/` para o upstream do `validation-service`, removendo esse prefixo; `404` explícito para `/api/v1/internal` e respetiva árvore (com e sem barra, sem distinção entre maiúsculas e minúsculas). O bloqueio existente de `/api/validation/metrics`, `/ready` e `/worker-health` permanece prioritário.
- `frontend/Dockerfile`: variável `VALIDATION_UPSTREAM` com valor por defeito apenas para o ambiente Compose local.
- `frontend/vite.config.ts`: proxy de desenvolvimento `/api/validation` → `127.0.0.1:3002`, antes de `/api`.
- `compose.yaml`: `DATABASE_URL` específica de `metro_validation`, `CORE_API_URL`, `CORE_TIMEOUT_MS=3000`, `AUTH_JWT_SECRET`, `SERVICE_TOKEN` (Compose `${VAR:-}`, conservando a validação obrigatória no arranque, P-1), `MIGRATE_ON_START=true`; dependências de PostgreSQL/Core e frontend dependente da saúde da validação.
- `deploy/prod/app.compose.yaml`: upstream de validação ligado à mesma cor `blue/green` do frontend e Core.
- `scripts/smoke.mjs`: verifica `/api/validation/health` pelo proxy e confirma `404` nas rotas internas do Core; ambas as verificações estão sujeitas a `SMOKE_CHECK_VALIDATION` para permitir o rollback de imagens anteriores.
- `scripts/rollback-production.sh`: o smoke de rollback tolera a imagem anterior que ainda não conhece o novo proxy (`SMOKE_CHECK_VALIDATION=off` apenas nesse ensaio). A validação normal do deployment novo continua ativa.

## Dependências pendentes de implementação e verificação

Este PR **não** fornece `POST /v1/validations`, `POST /v1/internal/validations`, migrações `validation_attempts`/`ticket_validations` nem a transação de consumo. Isso pertence a `TASK-VAL-03/05/07` do João. O teste de `POST /api/validation/v1/validations` com sessão `staff`, timeout `503`, repetição idempotente e `X-Trace-Id` precisa do código funcional e ficará para a integração coordenada VAL-08/10/12/OBS-08.

**Migração em desenvolvimento:** o `scripts/dev.mjs` não executa ainda uma migração do `validation-service`, porque a tarefa VAL-03 e o respetivo script `migrate` ainda não estão disponíveis nesta base. Coordenar essa chamada com o João antes do merge final. O Dockerfile de backend já copia `migrations/` e o `dist` do workspace, por isso não é modificado sem a implementação efetiva.

**Verificação pendente:** executar o pipeline com a configuração nova (incluindo `container-smoke` e Nginx) e testar `/api/validation/health` no proxy. Não houve nesta sessão acesso à VM nem execução local de Docker/Node. Um CI verde da infraestrutura não comprova NFR-2 nem a implementação do validador.
