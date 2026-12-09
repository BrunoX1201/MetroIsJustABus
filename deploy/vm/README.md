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

A VM de produção já tinha Docker, o utilizador `metro`, o fuso e o runner registado em 07/12/2026. A capacidade medida ficou abaixo do mínimo recomendado no plano para duas cores e monitorização. O deploy blue-green foi integrado; por isso, antes do próximo deploy, voltar a executar o bootstrap para criar e ativar 2 GiB de swap. O script pode ser repetido e mantém `/swapfile` no `/etc/fstab` e `vm.swappiness=10`. Confirmar com `swapon --show` e `cat /proc/sys/vm/swappiness`. Swap reduz o risco de falta de memória, mas não substitui RAM e espaço em disco suficientes para a stack e a monitorização.

Não ativar `PROD_RUNNER_READY` antes da configuração dos segredos, da proteção do ambiente `production` e do ensaio de restore. Com a variável ativa, o próximo push para `main` pode iniciar um deploy de produção.

Segundo a verificação comunicada pelo Miguel em 08/12, a VM tem 2 GiB de RAM e 30 GB de disco; foi pedido o aumento da RAM para 4 GiB. Confirmar a capacidade antes de executar o bootstrap e registar `free -h`, `df -h /` e `swapon --show` na evidência da VM.
