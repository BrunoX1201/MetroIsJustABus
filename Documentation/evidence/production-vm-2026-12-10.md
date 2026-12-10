# Verificação da VM de produção — 10/12/2026

Verificação por SSH na VM da universidade após o aumento de RAM, sem guardar o IP ou credenciais neste repositório.

| Medida | Antes | Depois |
|---|---:|---:|
| RAM total (`free -h`) | 3,8 GiB | 3,8 GiB |
| RAM disponível | 3,0 GiB | 2,9 GiB com as duas cores ligadas |
| Swap ativo (`swapon --show`) | 1,5 GiB em `/swap.img`, 0 B usados | 2 GiB em `/swapfile`, 0 B usados |
| `vm.swappiness` | 60 | 10, persistido em `/etc/sysctl.d/99-metro-swappiness.conf` |
| Espaço livre na raiz (`df -h /`) | 15 GiB | — |

O novo swap foi criado e ativado **antes** de desativar o antigo. O `/etc/fstab` passou a apontar para `/swapfile`, e o ficheiro antigo, já inativo, foi removido. `free -h`, `swapon --show` e `/proc/sys/vm/swappiness` confirmaram a configuração ativa. Não houve reboot nesta sessão; a persistência após reboot ainda precisa de ensaio.

A cor azul estava ativa com o SHA `846e59bbc34b7cd000a7fd95f36fecff52ecb6a7`; a cor verde anterior (`67d21fac44ceeda6e3974293b6a21d7ff6f65071`) estava parada pelo script de deploy. Os quatro contentores verdes foram iniciados por ordem de dependência. Os oito contentores da aplicação, PostgreSQL, RabbitMQ e proxy ficaram `healthy`. O proxy continuou a apontar para azul. Através da cor verde, `GET /api/health` devolveu `200` do Core; através do proxy público, `/health`, `/api/health` e `/api/notifications/health` devolveram `200`. O swap permaneceu em 0 B usados e a RAM disponível em 2,9 GiB.

O script em `main` ainda pára a cor anterior no fim de um deploy bem-sucedido. O PR desta sessão remove essa paragem e atualiza a documentação. A configuração de **ambas as cores em execução** foi verificada na VM, mas o script corrigido ainda não foi usado num deploy nem foi executado o workflow de rollback. Essas verificações ficam para depois do merge, com aprovação normal do ambiente de produção.
