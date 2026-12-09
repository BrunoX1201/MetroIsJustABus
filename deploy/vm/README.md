# Preparação das VMs

`bootstrap.sh` configura Ubuntu para executar o runner e os contentores. Executar como `root` na VM de produção e, quando possível, na de desenvolvimento. O script mantém as regras de firewall existentes; rever e remover manualmente portas que não sejam necessárias.

```bash
sudo bash deploy/vm/bootstrap.sh
sudo -u metro docker run --rm hello-world
```

Registar o runner no GitHub em **Settings → Actions → Runners → New self-hosted runner**. Instalar o runner em `/home/metro/actions-runner`, como utilizador `metro`, com a label `metro-prod`. O token fornecido pelo GitHub é temporário; não o guardar no repositório, em scripts ou no histórico da shell. Após o registo:

```bash
cd /home/metro/actions-runner
sudo ./svc.sh install metro
sudo ./svc.sh start
sudo ./svc.sh status
```

A VM de produção já tinha Docker, o utilizador `metro`, o fuso e o runner registado em 07/12/2026. A capacidade medida ficou abaixo do mínimo recomendado no plano para duas cores e monitorização. O deployment deve usar a opção de recriação com rollback de imagem enquanto não houver mais recursos. Não ativar `PROD_RUNNER_READY` antes da configuração dos segredos, da proteção do ambiente `production` e do ensaio de restore.
