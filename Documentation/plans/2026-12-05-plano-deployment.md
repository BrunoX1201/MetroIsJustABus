# Plano de deployment: duas VMs Ubuntu (desenvolvimento e produção)

> **Para agentes:** implementar fase a fase; cada fase acaba com uma verificação executada. Use superpowers:executing-plans. Dono: Gonçalo, plataforma (ver `2026-12-05-plano-equipa.md`). A plataforma não tem pasta SDD: não é uma funcionalidade do produto. A observabilidade visível (NFR-6, NFR-8) tem spec própria em `.ai/sdd/specs/observability/`.

**Objetivo:** cumprir o que o enunciado v1.1 exige em "Deployment and Infrastructure" e "CI/CDE/CD" com as duas VMs da universidade: ambientes separados, runner self-hosted e testes de sistema em desenvolvimento, produção com estratégia de deployment, gates antes de produção, validação do deploy e recuperação.

**Arquitetura:** a VM 1 é **sempre desenvolvimento** e a VM 2 é **sempre produção**. A produção usa **blue-green dentro da própria VM**: duas cópias da aplicação (azul e verde) partilham PostgreSQL e RabbitMQ; um proxy de entrada envia o tráfego para uma delas; a outra fica com a versão anterior, pronta para rollback instantâneo.

**Stack:** Docker Engine + Compose plugin, GitHub Actions (runners self-hosted `metro-dev` e `metro-prod`), GHCR, Nginx como proxy de entrada, Prometheus + Grafana.

## 1. Qual a melhor solução para as duas VMs?

Três opções consideradas:

| | **A. Dev fixa + Prod fixa com blue-green na VM de prod** (recomendada) | B. Trocar papéis a cada versão (sugestão do outro grupo) | C. Uma VM por cor, sem dev separado |
|---|---|---|---|
| Separação dev/prod (o enunciado exige) | Sim: cada VM tem um papel, configuração e segredos próprios. | Fraca: a mesma máquina é dev numa semana e prod na seguinte; o runner de dev passa a correr na produção. | Não há ambiente de desenvolvimento. **Não cumpre.** |
| Runner self-hosted e testes de sistema em dev | Sim, sempre na VM 1. | O runner e os testes andam de máquina em máquina, ou correm em produção. | Não. |
| Dados persistentes (PostgreSQL) | Ficam na VM de prod; as duas cores usam a mesma base. | **Problema principal:** a base de produção tem de ser copiada para a outra VM a cada versão, ou a nova produção arranca com os dados de dev. Ambos são arriscados. | Mesmo problema entre VMs. |
| Rollback | Instantâneo: o proxy volta à cor anterior, que ainda está a correr. | "Voltar" para a outra VM, mas os dados entretanto escritos ficam na VM nova. | Igual a B. |
| Complexidade | Média: um proxy e um script. | Alta: DNS/IP de produção muda, segredos nas duas VMs, cópia de dados. | Média. |

**Recomendação: A.** A ideia boa da opção B — ter a versão anterior pronta como reserva — é exatamente o que o blue-green dá, sem misturar ambientes nem mover dados entre máquinas. É também uma das estratégias que o enunciado nomeia ("rolling, blue-green, canary…"), o que facilita justificar no relatório e na defesa.

O que cada VM corre:

| VM 1 — desenvolvimento (já existe, runner `metro-dev`) | VM 2 — produção (nova) |
|---|---|
| Runner self-hosted `metro-dev` | Runner self-hosted `metro-prod` (só executa o job de deploy de produção) |
| Stack `metro-dev` (como hoje), redeploy a cada push em `main` | Infra: PostgreSQL, RabbitMQ, proxy de entrada, Prometheus, Grafana |
| Testes de sistema/E2E contra a stack de dev (gate antes de produção) | App em duas cores: `metro-prod-blue` e `metro-prod-green` |
| Dados de teste (podem ser repostos) | Dados de produção (fictícios mas persistentes), backup antes de cada deploy |

## 2. Pipeline alvo

```
PR ──► source-checks (lint, typecheck, unit + integração com Postgres/RabbitMQ) ──► container-smoke
main ──► publish (GHCR, sha-<commit>) ──► verify-published-images
     ──► deploy-development (VM 1) ──► system-tests (VM 1, contra a stack de dev)
     ──► [aprovação manual: environment "production"] ──► deploy-production (VM 2, blue-green)
manual ──► rollback-production (VM 2: volta à cor anterior)
```

Gates antes de produção: testes de PR, smoke das imagens publicadas, deploy em dev bem-sucedido, testes de sistema em dev e aprovação humana. A versão em produção é sempre uma imagem `sha-<commit>` que passou por dev, o que dá a rastreabilidade commit → artefacto → deploy que o enunciado pede.

## 3. Fases

### Fase 0 — Verificar as VMs (30 min, Dom 6/12)

- [ ] Confirmar qual VM já tem o runner `metro-dev` (essa fica dev) e anotar IP/hostname das duas em `Documentation/evidence/` (sem passwords).
- [ ] Na VM de produção: `nproc`, `free -h`, `df -h /`. **Mínimo recomendado: 4 GB de RAM e 20 GB livres** para duas cores + PostgreSQL + RabbitMQ + Prometheus + Grafana. Se tiver menos de 4 GB: a cor inativa fica **parada** (não removida) depois do deploy — o rollback passa a demorar ~30 s em vez de ser instantâneo — e o Grafana pode ficar de fora.
- [ ] Confirmar acesso: SSH (e VPN do DEI, se for preciso) e saída HTTPS para `github.com` e `ghcr.io`.
- [ ] Confirmar que porta fica acessível aos avaliadores/vídeo (normalmente 80 na rede do DEI).

Verificação: as três respostas registadas.

### Fase 1 — Preparação reproduzível das VMs (Seg 7/12)

**Ficheiros:**
- Criar: `deploy/vm/bootstrap.sh` — idempotente, corre em qualquer das VMs.
- Criar: `deploy/vm/README.md` — passos manuais que não dá para automatizar (registar o runner).

`bootstrap.sh` faz: instala Docker Engine e o plugin Compose a partir do repositório oficial da Docker; cria o utilizador `metro` no grupo `docker`; fuso `Europe/Lisbon`; `ufw` com SSH e 80 abertos (e nada mais); `unattended-upgrades`; diretórios `/srv/metro/{state,backups,edge}`.

- [ ] Correr `bootstrap.sh` na VM de prod (e na de dev, para provar reprodutibilidade).
- [ ] Registar o runner na VM de prod: GitHub → Settings → Actions → Runners → New self-hosted runner (Linux), utilizador `metro`, labels `self-hosted,linux,metro-prod`, instalado como serviço (`./svc.sh install metro && ./svc.sh start`).
- [ ] GitHub → Settings → Environments → `production`: *required reviewers* = pelo menos 1 membro diferente de quem fez o push; *deployment branches* = só `main`. Segredos do environment: `AUTH_JWT_SECRET`, `SERVICE_TOKEN`, `POSTGRES_PASSWORD`, `CORE_DB_PASSWORD`, `VALIDATION_DB_PASSWORD`, `NOTIFICATIONS_DB_PASSWORD`, `RABBITMQ_PASSWORD`, `GRAFANA_ADMIN_PASSWORD` (gerados com `openssl rand -hex 32`, nunca no repositório).
- [ ] Variável de repositório `PROD_RUNNER_READY=true` só depois de o runner aparecer online.

Verificação: runner `metro-prod` online; `sudo -u metro docker run --rm hello-world` funciona.

### Fase 2 — Configuração por ambiente (Seg 7/12, junto com P-1)

- [ ] Os backends leem a configuração de variáveis de ambiente e **falham no arranque com mensagem clara** se faltar uma obrigatória em produção (`NODE_ENV=production`). Em dev local usam valores de dev conhecidos.
- [ ] Não usar `${VAR:?}` no `compose.yaml` partilhado (parte o `npm run dev`; ver revisão do PR #1). Os valores de produção entram pelo ambiente do job, que os lê dos segredos.
- [ ] Credenciais da BD de produção diferentes das de `init.sql`: o `init.sql` de produção é gerado pelo script de deploy a partir dos segredos, ou os utilizadores são criados por um passo `psql` idempotente.

Verificação: `npm run dev` arranca sem segredos; o job de produção falha de forma visível se um segredo faltar.

### Fase 3 — Blue-green na VM de produção (Seg 7 – Ter 8/12)

**Ficheiros:**
- Criar: `deploy/prod/infra.compose.yaml` — projeto `metro-prod-infra`: `postgres`, `rabbitmq`, `edge` (nginx, porta 80), `prometheus`, `grafana`; rede com nome fixo `metro-prod`; volumes nomeados para dados.
- Criar: `deploy/prod/app.compose.yaml` — projeto `metro-prod-${COLOR}`: `core-api`, `validation-service`, `notification-service`, `frontend`; **sem portas no host**; ligados à rede externa `metro-prod`; `container_name: metro-${COLOR}-<serviço>`.
- Criar: `deploy/prod/edge/nginx.conf` e `deploy/prod/edge/active.conf.template`.
- Criar: `scripts/deploy-production.sh` e `scripts/rollback-production.sh`.
- Modificar: `frontend/nginx.conf` → passa a modelo (`/etc/nginx/templates/default.conf.template`) com `${CORE_API_UPSTREAM}` e `${NOTIFICATIONS_UPSTREAM}`; `frontend/Dockerfile` define os valores por omissão (`core-api:3001`, `notification-service:3003`) para dev/CI continuarem iguais.
- Modificar: `scripts/smoke.mjs` → aceita `SMOKE_BASE_URL`; nesse modo só verifica através do proxy (`/health`, `/api/health`, `/api/notifications/health`, página inicial).
- Modificar: `.github/workflows/pipeline.yml` → jobs `system-tests`, `deploy-production`; novo workflow `rollback-production.yml`.

**Porque `container_name` e URLs por variável:** as duas cores estão na mesma rede Docker. Os nomes de serviço (`core-api`) existiriam duas vezes nessa rede e o DNS do Docker podia mandar o frontend azul para o Core verde. Com nomes de contentor por cor (`metro-blue-core-api`) e URLs por variável (`CORE_API_URL=http://metro-blue-core-api:3001`), cada cor só fala consigo própria.

**`scripts/deploy-production.sh`** (entradas: `IMAGE_PREFIX`, `IMAGE_TAG=sha-<40 hex>`, segredos no ambiente):

1. Lê `/srv/metro/state/active-color` (por omissão `green`, para o primeiro deploy ir para `blue`); `idle` = a outra cor.
2. Garante a infra: `docker compose -p metro-prod-infra -f deploy/prod/infra.compose.yaml up -d --wait`.
3. Backup: `pg_dump` das três bases para `/srv/metro/backups/<data>-<tag>.sql.gz` (mantém os últimos 10).
4. Executar as migrações uma só vez, depois do backup e antes de arrancar a cor alvo, conforme o [ADR-0010](../adr/0010-production-migrations-blue-green.md). Depois, `COLOR=$idle docker compose -p metro-prod-$idle -f deploy/prod/app.compose.yaml pull && up -d --no-build --wait`.
5. Smoke à cor nova **antes** de receber tráfego: através da rede `metro-prod` (por exemplo `docker exec metro-edge wget -qO- http://metro-$idle-frontend/api/health`), mais o `smoke.mjs` contra a cor nova.
6. Se falhar: deixa o tráfego onde está, mostra os logs da cor nova, termina com erro. **Produção não foi afetada.**
7. Troca: escreve `active.conf` a apontar para `metro-$idle-frontend` e faz `docker exec metro-edge nginx -s reload`.
8. Smoke através do proxy (`SMOKE_BASE_URL=http://127.0.0.1`). Se falhar: volta a apontar para a cor anterior, recarrega e termina com erro.
9. Grava o estado: `active-color`, `active-tag`, `previous-color`, `previous-tag` e uma linha em `/srv/metro/state/deployments.log` (data, SHA, resultado). A cor anterior **continua a correr** (rollback instantâneo).

**`scripts/rollback-production.sh`**: troca `active.conf` para `previous-color`, recarrega, corre o smoke através do proxy e atualiza o estado.

**Regra para migrações (consequência do blue-green):** durante a troca, a versão anterior continua a correr sobre a mesma base. As migrações têm de ser **compatíveis com a versão anterior** (só acrescentar tabelas/colunas; remover colunas só numa versão seguinte). Registar como ADR e no `conventions.md`.

**Trabalho em segundo plano nas duas cores:** com o blue-green simultâneo do PR #48, os processos HTTP podem continuar em ambas as cores, mas os workers de eventos pertencem apenas à cor ativa ([ADR-0014](../adr/0014-single-active-background-worker-color.md), em revisão). O relay do outbox, o consumidor do notification-service e os ciclos de entrega/retry não arrancam automaticamente em cada processo HTTP. Deploy e rollback transferem os workers com drenagem e verificação antes de concluir a troca; falhas restauram o dono anterior. `FOR UPDATE SKIP LOCKED` e deduplicação por `eventId` continuam necessários para reentregas e concorrência dentro da cor, mas não determinam qual versão pode processar os eventos.

Verificação (registar como evidência):
- [ ] Dois deploys seguidos: o tráfego passa de azul para verde; `curl` em ciclo durante a troca não dá erros.
- [ ] Um deploy com uma imagem que falha o smoke (por exemplo, `/health` a devolver 500 num branch de teste): o tráfego não muda e o job falha.
- [ ] `rollback-production` volta à versão anterior em menos de 1 minuto.

### Fase 4 — Monitorização e diagnóstico (Ter 8 – Qua 9/12)

- [ ] Cada backend expõe `/metrics` (`prom-client`: métricas por omissão + histograma de pedidos HTTP por rota e código) e `/ready` (verifica BD e RabbitMQ; `/health` continua a dizer só que o processo responde).
- [ ] Logs JSON com `level`, `service`, `traceId`, `msg`; o `traceId` passa de serviço para serviço no cabeçalho `traceparent` (ou `X-Trace-Id`).
- [ ] Prometheus (em `metro-prod-infra`) lê `metro-blue-*` e `metro-green-*`; Grafana com *datasource* e um dashboard versionados em `deploy/prod/grafana/` (pedidos/s, erros 5xx, latência p95, `up` por serviço e cor ativa).
- [ ] Grafana e Prometheus só em `127.0.0.1` na VM; acesso por túnel SSH (`ssh -L 3000:127.0.0.1:3000 metro@<vm-prod>`).
- [ ] O mesmo na VM de dev, se houver RAM (opcional).

Verificação: parar o notification-service em produção aparece no dashboard em menos de 1 minuto; um pedido de validação pode ser seguido pelo `traceId` nos logs do validation-service e do Core.

### Fase 5 — Testes de sistema em dev como gate (Qua 9/12)

**Estado em 9/12:** o job já existe e corre o smoke, mas `scripts/e2e/` ainda não contém cenários da secção 9.1. O gate deve falhar quando não houver nenhum cenário; integrar esta proteção só junto com os testes reais, para não bloquear todos os deploys de produção sem um caminho de validação.

- [ ] `scripts/e2e/*.mjs` (Node puro com `fetch`, ou Playwright se houver tempo): cenários da demo 1–6 do plano da equipa, que correspondem aos testes de aceitação da secção 9.1 de `Documentation/Requirements.md` e à verificação prevista de NFR-1 e NFR-2, contra a stack de dev.
- [ ] Job `system-tests` em `runs-on: [self-hosted, linux, metro-dev]`, depois de `deploy-development`. `deploy-production` tem `needs: system-tests`.
- [ ] Os cenários de falha (parar o notification-service, parar o Core) correm na VM de dev com `docker compose stop/start` e repõem o estado no fim.

Verificação: um teste de sistema que falha impede o deploy de produção (provar com um commit de teste num branch e anexar o link do run à evidência).

## 4. Requisitos do enunciado → onde ficam cumpridos

| Enunciado (Deployment and Infrastructure / CI/CDE/CD) | Onde |
|---|---|
| Ambientes de desenvolvimento e produção separados | VM 1 / VM 2, segredos por *environment* |
| Runner self-hosted e testes de integração/sistema em dev | Runner `metro-dev`, job `system-tests` |
| Configuração reproduzível e versionada | `deploy/vm/bootstrap.sh`, `deploy/prod/*.compose.yaml`, workflows |
| Contentores da aplicação e serviços de apoio | Imagens GHCR + Compose |
| Deploy automático pelo pipeline | `deploy-development`, `deploy-production` |
| Gates antes de produção | Testes de sistema em dev + aprovação no *environment* `production` |
| Estratégia de deployment | Blue-green na VM de produção |
| Configuração, segredos, dados persistentes, redes, dependências | Segredos do GitHub, volumes nomeados + backup, rede `metro-prod`, `depends_on`/healthchecks |
| Validar deploys e recuperar de falhas | Smoke antes e depois da troca, troca automática de volta, `rollback-production` |
| Rastreabilidade commit → artefacto → deploy | Tag `sha-<commit>`, `release/manifest.json`, `deployments.log`, SHA no rodapé da web |
| Monitorização e diagnóstico | `/metrics`, `/ready`, Prometheus, Grafana, logs com `traceId` |

## 5. Pontos de atenção

- **Terraform** está "Planned" no `tech-stack.md`, mas as VMs são dadas pela universidade: não há o que provisionar. Substituir por `bootstrap.sh` versionado e dizê-lo no relatório (o `tech-stack.md` do PR #1 já prevê esta alternativa).
- **Traefik** também está "Planned"; o plano usa Nginx no proxy de entrada porque já é usado no frontend e a troca é um `reload`. Atualizar o `tech-stack.md` (decisão a registar).
- O runner de produção executa código do repositório. Limitar o *environment* `production` ao branch `main` e exigir aprovação é o que impede um PR de correr na produção.
- Testar o **primeiro** deploy de produção cedo (terça), mesmo com poucas funcionalidades: os problemas de rede, permissões e segredos aparecem aí, não no código.
