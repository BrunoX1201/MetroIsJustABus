# Verificação da VM de produção — 07/12/2026

- VM de produção: Ubuntu 24.04.1; capacidade abaixo do mínimo recomendado para duas cores e monitorização. O endereço e os identificadores da VM ficam fora do repositório público.
- Docker Engine 29.10.0 e Compose v5.8.0; `sudo -u metro docker run --rm hello-world` passou.
- Runner GitHub registado com label `metro-prod`; serviço ativo e habilitado. O journal confirmou `Connected to GitHub` e `Listening for Jobs`.
- Saída HTTPS para GitHub e GHCR confirmada. SSH acessível. Fuso `Europe/Lisbon`; `unattended-upgrades` ativo. Bootstrap `deploy/vm/bootstrap.sh` executado sem erros.
- Firewall `ufw` ativa; regras anteriores devem ser revistas antes de expor a aplicação.
- O ambiente GitHub `production` existe, tem *required reviewers* com `prevent_self_review=true` e política de deployment apenas para `main` (API pública do GitHub). Os valores dos segredos não podem ser inspecionados.
- Não havia PostgreSQL, RabbitMQ, proxy ou contentores da aplicação em execução na VM. Não foi realizado deployment nem restore de dados reais nesta sessão.
- O script de inicialização PostgreSQL foi executado num contentor descartável `postgres:17-alpine` com valores de teste. Foram criadas e consultadas as três bases; o contentor foi parado após a verificação.
- Num segundo contentor descartável foi criado um registo de teste na base Core, feito `pg_dump -Fc`, criado outro banco, executado `pg_restore` e confirmado o valor restaurado (`42`). O contentor foi parado após o ensaio.
- Capacidade abaixo dos 4 GiB/20 GiB recomendados para blue-green e Grafana. O PR #19 integrou blue-green; a mitigação de 2 GiB de swap foi acrescentada ao bootstrap após a revisão, mas a sua ativação na VM ainda carece de verificação.
- Em 08/12, o Miguel comunicou 2 GiB de RAM e 30 GB de disco e informou que pediu o aumento da RAM para 4 GiB. Falta anexar a saída de `free -h`, `df -h /` e `swapon --show` recolhida na VM antes de ativar o deploy.
