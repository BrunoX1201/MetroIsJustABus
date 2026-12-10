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

A VM de produção já tinha Docker, o utilizador `metro`, o fuso e o runner registado em 07/12/2026. Em 10/12/2026, depois do aumento de RAM, foram medidos 3,8 GiB de RAM, 15 GiB livres na raiz e 2 GiB de swap ativo em `/swapfile`, com `vm.swappiness=10`. O ficheiro está no `/etc/fstab`. O bootstrap pode ser repetido sem criar outro swap. Confirmar com `free -h`, `swapon --show` e `cat /proc/sys/vm/swappiness` após reiniciar a VM.

Não ativar `PROD_RUNNER_READY` antes da configuração dos segredos, da proteção do ambiente `production` e do ensaio de restore. Com a variável ativa, o próximo push para `main` pode iniciar um deploy de produção.

O aumento de RAM para 4 GiB foi confirmado na VM em 10/12/2026. A execução simultânea das duas cores deve ser acompanhada por `free -h`, `swapon --show` e `docker stats` no primeiro deploy com o script atualizado.
