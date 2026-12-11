# Produção na VM da universidade

Esta configuração segue o **blue-green** de `Documentation/plans/2026-12-05-plano-deployment.md`. Com 4 GiB de RAM e 2 GiB de swap na VM, a cor anterior continua a correr depois de uma troca bem-sucedida, pronta para rollback. PostgreSQL e RabbitMQ ficam em volumes persistentes e não são recriados com a aplicação.

O frontend mostra no rodapé os primeiros 12 caracteres do commit usado para construir a imagem. O workflow de publicação passa o SHA completo como `VITE_COMMIT_SHA`; compare o rodapé com a tag `sha-<commit>` da versão instalada ao gravar a demonstração. As imagens locais mostram `dev`.

## GitHub

O ambiente `production` já existe, exige revisão humana diferente do autor e só permite `main`. Criar **segredos nesse ambiente**: `POSTGRES_PASSWORD`, `CORE_DB_PASSWORD`, `VALIDATION_DB_PASSWORD`, `NOTIFICATIONS_DB_PASSWORD`, `RABBITMQ_PASSWORD`, `AUTH_JWT_SECRET` e `SERVICE_TOKEN`. Gerar cada valor de forma independente com `openssl rand -hex 32`. As quatro passwords de base de dados e broker têm de ser 64 caracteres hexadecimais minúsculos. Não partilhar estes valores no chat nem guardá-los no repositório.

Depois de integrar o workflow, testar a recuperação e confirmar o runner online, criar a variável de repositório `PROD_RUNNER_READY=true`. Enquanto não houver domínio e proxy HTTPS atribuído pelo DEI, a porta 80 serve apenas a rede que alcança o IP privado da VM. Não chamar a isto acesso público.

## Deploy e recuperação

O job de produção descarrega a mesma tag `sha-<commit>` que passou em desenvolvimento, arranca a infraestrutura se necessário e guarda os dumps das três bases em `/srv/metro/backups` (últimos 10 por base). Corre as migrações do Core e de notificações como passos dedicados (ADR-0010). Depois instala o catálogo Metrobus com a imagem alvo do Core e a sua `DATABASE_URL` de `metro_core`, antes de arrancar e verificar a cor alvo. Só após o handoff dos workers, quando aplicável, promove a cor alvo no proxy. O commit instalado fica em `/srv/metro/state/installed-commit`.

### Instalação do catálogo Metrobus

O comando do Core compilado é `node backend/core-api/dist/seed-network.js`. Em produção, o deploy chama-o uma vez na sequência que se segue às migrações:

```bash
app_compose "$target_color" "$IMAGE_TAG" run --rm --no-deps core-api node backend/core-api/dist/seed-network.js
```

Uma primeira instalação escreve o catálogo numa transação. Uma repetição compatível verifica o catálogo e conserva UUIDs, vigência e alterações legítimas sem escritas. Se o seed falhar, o deploy regista `failed-before-switch` e termina antes de arrancar a cor alvo, transferir os workers ou promover o proxy. A tag e o commit ativos mantêm-se. O rollback de imagem conserva as migrações e os dados confirmados, sem invocar o seed.

Em desenvolvimento com Compose, o Core corre a migração, o seed e depois o serviço. Uma falha da migração ou do seed impede o arranque do Core alvo. Na recuperação da tag anterior, o script de desenvolvimento usa `CORE_NETWORK_SEED=off`, mantendo a migração e o arranque compatíveis mesmo com imagens anteriores ao comando. Os dados já confirmados permanecem na base. Para executar manualmente o seed contra a BD local, depois de aplicar as migrações e construir a imagem do Core:

```bash
docker compose --profile container run --rm --no-deps core-api node backend/core-api/dist/seed-network.js
```

Com `npm run dev`, aguardar a preparação da infraestrutura e as migrações locais. Depois de `npm run build`, usar a `DATABASE_URL` local de `metro_core` no ambiente do comando `node backend/core-api/dist/seed-network.js`, a partir da raiz do repositório. As suites com fixtures isoladas continuam a preparar os seus próprios dados.

## Workers de eventos (ADR-0014)

Os contentores HTTP de Core e notificações recebem `WORKERS=off`. O perfil Compose `workers` define `core-worker` e `notification-worker` da mesma imagem, com `WORKERS=on`, sem exposição ao proxy público e com `restart: "no"` para não retomarem trabalho automaticamente após um crash/reboot com dono incerto. Por omissão, a variável do ambiente GitHub `PROD_EVENT_WORKERS_ENABLED` fica `off`; o deploy e o rollback não iniciam os workers. **Só definir `on` depois de Miguel integrar o modo `WORKERS=on|off` nos dois serviços, com `/worker-health` a devolver 200 apenas quando os ciclos estão prontos e SIGTERM a drená-los ou devolver o trabalho à fila em até 30 s.** Ensaiar a passagem real das duas cores e um evento na lacuna antes de ativar produção; o teste de scripts em CI usa Docker simulado e não substitui esse ensaio.

Com os workers ativados, o deploy verifica que só a cor ativa é dona, pára e espera pelos workers antigos, inicia os novos com `docker compose --profile workers ... --wait` e só depois troca o proxy. O rollback faz a passagem inversa e conserva o HTTP da outra cor disponível. Uma falha de arranque repõe os workers anteriores; uma falha de smoke repõe proxy e workers. `/srv/metro/state/event-workers-enabled` guarda o modo aplicado e `/srv/metro/state/handoff-in-progress` bloqueia uma nova troca após falha não recuperada. O diretório `operation.lock` impede operações simultâneas e fica como bloqueio após uma interrupção abrupta. Nesses casos, inspecionar contentores, proxy e estado antes de remover o bloqueio; não arrancar ambos os workers por tentativa. Como os workers têm `restart: "no"`, depois de um reboot da VM ficam parados até ao próximo deploy (os eventos esperam no outbox e na fila, sem perda); para os retomar, arrancar só a cor dona indicada em `/srv/metro/state/active-color`: `COLOR=<cor> IMAGE_TAG=<tag ativa> GITHUB_SHA=<sha> docker compose -p metro-prod-<cor> -f deploy/prod/app.compose.yaml --profile workers up -d --no-build --no-deps --wait core-worker notification-worker`.

Se o smoke falhar antes da troca, a cor ativa não muda. Se falhar depois, o proxy volta à cor anterior. O workflow manual `rollback-production` confirma a saúde da cor anterior antes da troca. Se o smoke do rollback falhar, repõe o proxy na cor ativa e mantém a reserva a correr para diagnóstico e nova tentativa; o estado gravado não muda. Quando o rollback passa, a versão rejeitada não é parada: fica a correr só como HTTP de reserva, fora do proxy e com `WORKERS=off`, até o próximo deploy a substituir; uma segunda execução não volta à versão rejeitada. **Rollback de imagem não reverte migrações SQL.** As migrações devem ser compatíveis com a versão anterior; se não forem, parar escritas e restaurar os dumps num ensaio controlado antes de reabrir o serviço. Ensaiar `pg_restore` numa base descartável antes de ativar o primeiro deploy.

Os dumps ficam limitados aos últimos 10 por base na VM. Definir armazenamento fora da VM antes da entrada em produção. A interface pública por HTTPS e a monitorização completa continuam dependentes de recursos e configuração de rede adicionais.
