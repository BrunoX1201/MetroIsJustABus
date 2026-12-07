# Produção na VM da universidade

Esta configuração segue a opção de **recriação com rollback de imagem** prevista em `Documentation/plans/2026-12-05-plano-deployment.md` para VMs pequenas. A capacidade medida em 07/12/2026 ficou abaixo da recomendação do plano para duas cores ativas mais monitorização. A atualização pode causar uma breve interrupção. PostgreSQL e RabbitMQ ficam em volumes persistentes e não são recriados com a aplicação.

## GitHub

O ambiente `production` já existe, exige revisão humana diferente do autor e só permite `main`. Criar **segredos nesse ambiente**: `POSTGRES_PASSWORD`, `CORE_DB_PASSWORD`, `VALIDATION_DB_PASSWORD`, `NOTIFICATIONS_DB_PASSWORD`, `RABBITMQ_PASSWORD`, `AUTH_JWT_SECRET` e `SERVICE_TOKEN`. Gerar cada valor de forma independente com `openssl rand -hex 32`. As quatro passwords de base de dados e broker têm de ser 64 caracteres hexadecimais minúsculos. Não partilhar estes valores no chat nem guardá-los no repositório.

Depois de integrar o workflow, testar a recuperação e confirmar o runner online, criar a variável de repositório `PROD_RUNNER_READY=true`. Enquanto não houver domínio e proxy HTTPS atribuído pelo DEI, a porta 80 serve apenas a rede que alcança o IP privado da VM. Não chamar a isto acesso público.

## Deploy e recuperação

O job de produção descarrega a mesma tag `sha-<commit>` que passou em desenvolvimento, arranca a infraestrutura se necessário, guarda dumps das três bases em `/srv/metro/backups`, atualiza a aplicação e verifica `/health`, os três backends através do frontend e a página inicial através do proxy na porta 80. O commit instalado fica em `/srv/metro/state/installed-commit`.

Se o smoke falhar, o script tenta repor a imagem anterior. O workflow manual `rollback-production` faz o mesmo sob aprovação do ambiente. **Rollback de imagem não reverte migrações SQL.** As migrações devem ser compatíveis com a versão anterior; se não forem, parar escritas e restaurar os dumps num ensaio controlado antes de reabrir o serviço. Ensaiar `pg_restore` numa base descartável antes de ativar o primeiro deploy.

Os backups não são eliminados automaticamente. Definir retenção e armazenamento fora da VM antes da entrada em produção, dado o espaço disponível. A interface pública por HTTPS e a monitorização completa continuam dependentes de recursos e configuração de rede adicionais.
