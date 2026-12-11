# Relatório final: CI/CD, deploy e operação (Gonçalo)

> Rascunho para integração no relatório da equipa, atualizado a 11/12/2026 depois das 12:26 UTC. As contagens reproduzíveis estão em [`analysis-2026-12-11.md`](../evidence/ci/analysis-2026-12-11.md) e a exportação em [`runs.csv`](../evidence/ci/runs.csv). Os estados de PR e de produção abaixo são fotografias do instante indicado; confirmar novamente antes da entrega.

## CI/CD e rastreabilidade

O repositório usa GitHub Actions com duas portas de verificação em PR: `source-checks` (lint, tipos, testes e build, com PostgreSQL e RabbitMQ de teste) e `container-smoke` (constrói as quatro imagens, sobe a stack com Compose e verifica saúde e proxy). Um push em `main` publica as imagens no GHCR com uma tag `sha-<commit>`, volta a verificá-las, faz deploy na VM de desenvolvimento, executa o smoke e os testes de sistema disponíveis, e só então permite o job de produção no ambiente `production`, sujeito à aprovação humana configurada nesse ambiente. O workflow manual de rollback usa a versão anterior guardada no estado da VM. O SHA no rodapé da web e o `installed-commit` ajudam a ligar commit, imagem e versão instalada.

```text
PR → source-checks + container-smoke
main → publicar 4 imagens → verificar imagens → deploy dev → testes de sistema dev
     → aprovação do ambiente production → deploy prod blue-green
manual → rollback-production
```

Na fotografia exportada a 11/12, há **326 runs** no CSV; **306** concluídos desde 5/12. Destes, **252** tiveram sucesso, **3** falharam e **51** foram cancelados. Nos PRs, **241/244 (98,8%)** concluídos tiveram sucesso; nos pushes em `main` não cancelados, **11/11** tiveram sucesso. A mediana `updatedAt - createdAt` dos sucessos foi **110 s** para todos os runs, **109 s** para PRs e **942 s** para pushes em `main`. Esta duração inclui esperas por runner e aprovação. As falhas e os cancelamentos não são tratados como deploys concluídos. A exportação e o método estão documentados na análise de CI ligada acima.

Nos 51 runs cancelados de `main`, o job cancelado foi `deploy-production`: um run mais recente substituiu o anterior no grupo `production` depois de os checks, a publicação, o deploy em desenvolvimento e os testes de sistema passarem. Estes cancelamentos não representam 51 falhas dos testes nem 51 deploys de produção.

O [run 48752900697](https://github.com/BrunoX1201/MetroIsJustABus/actions/runs/48752900697) demonstra a cadeia completa para `90cb19e664508ac92d674db9346ab3a113a2f6a2`: checks, publicação das quatro imagens, verificação, deploy e smoke em desenvolvimento e deploy de produção terminaram com sucesso. O log da produção registou a cor **green** às 09:40 UTC de 11/12. Um run mais recente do SHA `17a89d6` já tinha passado os jobs até aos testes em desenvolvimento, mas o deploy de produção ainda estava pendente na consulta; por isso não é contado como produção instalada.

### Limite do gate funcional

O job `system-tests-development` verifica a stack com `scripts/smoke.mjs`. Em seguida percorre `scripts/e2e/*.mjs`, mas o checkout consultado ainda não tinha cenários nessa pasta. Assim, o sucesso desse job prova saúde e disponibilidade básica, **não** os fluxos de compra, validação, perturbação e notificação da secção 9.1. O [PR #32](https://github.com/BrunoX1201/MetroIsJustABus/pull/32) permanece draft para que um gate sem cenários venha a falhar. Antes da demonstração final faltam os E2E reais e uma prova de que uma falha impede a promoção a produção.

## Deploy blue-green e recuperação

Desenvolvimento e produção correm em VMs distintas, com runners `metro-dev` e `metro-prod`. Em produção, duas cores partilham a rede Docker, PostgreSQL, RabbitMQ e o proxy Nginx. As imagens dos serviços não publicam portas no host. O deploy faz backup, corre migrações compatíveis com a versão anterior, instala o catálogo Metrobus com a imagem alvo do Core, arranca e verifica a cor inativa, muda o proxy, faz novo smoke e grava `active-color`, tags e SHA. Uma falha do seed interrompe o deploy antes da promoção. A cor anterior mantém-se como reserva para rollback. O script de rollback verifica a reserva, muda o proxy, confirma o smoke e atualiza o estado; se o smoke falhar, repõe o proxy anterior. As migrações SQL não são revertidas automaticamente.

Na [verificação por SSH de 10/12](../evidence/production-vm-2026-12-10.md), a VM tinha **3,8 GiB de RAM**, **2 GiB de swap ativo**, `vm.swappiness=10` e **2,9 GiB de RAM disponível** com ambas as cores ligadas; o swap usado era **0 B**. Os oito contentores da aplicação, PostgreSQL, RabbitMQ e o proxy estavam `healthy`. Foram obtidos HTTP 200 na cor de reserva e pelo proxy, sem mudar a cor ativa nesse ensaio. A persistência do swap após reboot e um rollback real ainda não foram ensaiados nessa evidência.

O [ADR-0014](../adr/0014-single-active-background-worker-color.md) acrescenta uma restrição ao blue-green simultâneo: só uma cor pode processar eventos. O [PR #65](https://github.com/BrunoX1201/MetroIsJustABus/pull/65), integrado em `main`, separa os contentores de worker dos HTTP, pára e verifica os antigos antes de iniciar os novos e restaura o dono anterior se a passagem falhar. O [PR #83](https://github.com/BrunoX1201/MetroIsJustABus/pull/83), também integrado, acrescenta `/worker-health` e drenagem em SIGTERM nos dois serviços. A ativação em produção permanece em `off` até um ensaio real com um evento colocado durante a passagem. Os testes atuais do handoff usam Docker simulado; não demonstram por si só entrega de eventos numa VM.

## Observabilidade e operação

Os testes de aceitação de observabilidade entraram no [PR #58](https://github.com/BrunoX1201/MetroIsJustABus/pull/58). O [PR #64](https://github.com/BrunoX1201/MetroIsJustABus/pull/64), integrado em `main` a 11/12, acrescentou `X-Trace-Id` e logs JSON com campos fixos aos três backends, incluindo as aplicações usadas em produção; um ID fornecido pelo cliente é substituído na fronteira pública, e um ID interno só é adotado depois da autenticação do serviço. O [PR #67](https://github.com/BrunoX1201/MetroIsJustABus/pull/67), também integrado, acrescentou `/metrics` e `/ready`, métricas de pedidos e de processo, readiness de PostgreSQL no Core e nas notificações, e bloqueou os caminhos de monitorização no Nginx público. A propagação por chamadas internas e eventos (OBS-05), Prometheus/Grafana (OBS-07) e a demonstração de falhas (OBS-08) ainda não estão concluídas.

Para operação, a rota `/health` mede se o processo responde; `/ready` mede se as dependências do processo HTTP estão disponíveis. O estado dos consumidores de eventos pertence ao `/worker-health` dos contentores de worker, segundo o ADR-0014. A porta de monitorização não é exposta pelo proxy público; os endpoints internos ficam na rede Docker. Os logs podem ser pesquisados por `traceId` nas duas cores, mas a cadeia completa entre validação, Core e consumidor ainda depende da integração OBS-05.

## Verificações pendentes e limites desta secção

- Confirmar o SHA e a cor diretamente na VM após o último deploy; a fotografia do GitHub Actions só prova o último run observado.
- Evitar que um deploy à espera de aprovação ocupe indefinidamente o grupo `production` e atrase runs posteriores: isto ocorreu de 10/12 12:39 a 11/12 09:37 e novamente de 11/12 11:08 a 12:45. Com `prevent self-review`, quem fez o merge não pode aprovar o deploy desse commit.
- Executar e cronometrar um rollback real, incluindo recuperação após smoke falhado, e confirmar a persistência de swap após reboot.
- Integrar E2E funcionais em desenvolvimento e demonstrar um gate a bloquear uma promoção com falha.
- Ativar os workers só depois do ensaio exigido no ADR-0014; confirmar recolha e dashboard Prometheus/Grafana e cenários de falha de OBS-08.

Nesta sessão não houve acesso SSH à VM. A API de runners devolveu HTTP 403, pelo que o estado online atual dos runners não foi confirmado diretamente; o sucesso dos jobs em runners self-hosted confirma que os runners executaram aqueles runs, não que estão online agora.
