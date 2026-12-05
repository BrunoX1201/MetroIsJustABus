# Promoção e recuperação em produção

Esta configuração é proposta para o ambiente da equipa. Ainda não foi executada num runner de produção. O workflow publica quatro imagens `sha-<commit>` apenas após source checks e testes em contentores, verifica as imagens descarregadas do GHCR e instala-as em desenvolvimento. `deploy-production` depende dessa verificação e do deployment de desenvolvimento e usa exatamente a mesma tag; não reconstrói imagens.

## Preparação da equipa

1. Criar um ambiente GitHub `production` com **required reviewers** e impedir que o autor aprove a própria execução. Restringir a origem a `main`. O job usa `environment: production`; sem esta regra externa não existe aprovação humana efetiva.
2. Disponibilizar runner Linux isolado com labels `self-hosted`, `linux`, `metro-prod`, Docker Compose, Node 24, `pg_dump` compatível com PostgreSQL 17 e acesso de saída ao GHCR. Configurar armazenamento privado e espaço suficiente para backups e imagens.
3. Criar segredos **no ambiente production**: `AUTH_JWT_SECRET` (mínimo 32 caracteres, distinto de desenvolvimento), `CORE_DATABASE_URL`, `NOTIFICATION_DATABASE_URL`, `RABBITMQ_URL`. Bases e utilizadores PostgreSQL devem ser distintos dos de desenvolvimento. Usar transporte cifrado e permissões mínimas. A rede deve permitir apenas o frontend por proxy/HTTPS; o Compose não publica portas dos backends nem das bases.
4. Após ensaio de restore e revisão das regras de retenção, definir `PROD_RUNNER_READY=true` em variáveis do repositório. `PROD_FRONTEND_BIND_ADDRESS` fica em `127.0.0.1` por omissão para o proxy local; configurar explicitamente se a rede da equipa exigir outro bind.

## Execução e rastreabilidade

O job `verify-published-images` guarda `release/manifest.json` com commit e nomes das quatro imagens. O job de produção descarrega essas tags, executa `pg_dump` das duas bases, inicia `compose.production.yaml`, verifica serviços, rede pública e `/api/version`. O Core responde com `imageTag` e `commit`; o script exige `sha-<commit>` e regista o commit instalado em `~/.local/state/metroisjustabus/production/installed-commit` no runner. O proxy HTTPS público e qualquer balanceador são configuração da equipa e devem ser testados no respetivo ambiente.

## Migrações e rollback

As migrações SQL atuais são aplicadas no arranque do Core e o Compose usa uma instância Core. Isto é suficiente para o ensaio local, mas exige revisão de compatibilidade antes de cada promoção para produção; um rollback da imagem pode não reverter o esquema ou os dados. Antes do `up`, `deploy-production.sh` guarda backups `pg_dump` privados de Core e Notificações. Se a atualização falhar, tenta repor a tag anterior e repete o smoke; conserva os backups e termina o job com erro. Se o esquema impedir o rollback da imagem, a equipa deve parar escritas, restaurar as bases a partir dos dumps correspondentes e validar o estado com o smoke antes de reabrir o serviço. Testar `pg_restore` e os tempos de recuperação num ambiente isolado antes de ativar produção. A política de retenção/eliminação de backups e dados pessoais continua dependente de Q-07.

## Evidência e limitações

O Compose de produção não contém credenciais locais nem inicia PostgreSQL/RabbitMQ de desenvolvimento. `docker compose -f compose.production.yaml config --quiet`, `bash -n scripts/deploy-production.sh` e o teste da rota de versão verificam apenas sintaxe e configuração local. A evidência de instalação, restauração e disponibilidade real depende do runner, bases, broker, proxy e aprovação do ambiente fornecidos pela equipa.
