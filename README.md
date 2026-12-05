# MetroIsJustABus

Monorepositório para o projeto de Automated Software Engineering 2026/2027. A [especificação inicial](Documentation/Requirements.md) define os requisitos e a arquitetura proposta.

O enunciado em vigor é a [versão 1.1](Automated_Software_Development_Project_Complete.v1.1.pdf). Os ficheiros de *steering* do SDD (PL5) estão em [`.ai/steering/`](.ai/steering/) e as especificações por funcionalidade (PL6/PL7) em [`.ai/sdd/specs/`](.ai/sdd/specs/).

## Estrutura

| Pasta | Responsabilidade |
|---|---|
| `frontend/` | Aplicação React e TypeScript para passageiros e pessoal |
| `backend/core-api/` | Autoridade sobre rede, bilhética e decisão de validação |
| `backend/validation-service/` | Entrada dos clientes de validação e comunicação com o Core |
| `backend/notification-service/` | Subscrições, preferências e entrega de notificações |
| `backend/infra/` | Inicialização dos recursos de desenvolvimento local |
| `.ai/` | Contexto para agentes: *steering* do projeto e especificações SDD por funcionalidade |
| `Documentation/evidence/` | Evidência do uso de IA e do pipeline (registo de sessões, exportação de execuções de CI) |
| `CLAUDE.md` | Instruções de entrada para agentes de IA |

Cada aplicação é um workspace npm com build próprio. O frontend fala com o Core por HTTP; o proxy de desenvolvimento envia `/api/*` para `http://127.0.0.1:3001/*`. Os serviços não partilham bases de dados. O PostgreSQL local contém três bases e três utilizadores separados. RabbitMQ está disponível para os eventos previstos na arquitetura.

## Requisitos locais

- Node.js 24 (ver `.nvmrc`) e npm
- Docker com Compose para PostgreSQL e RabbitMQ

## Arranque

Cria primeiro um `.env` local com um segredo de assinatura único:

```bash
printf 'AUTH_JWT_SECRET=%s\n' "$(openssl rand -hex 32)" > .env
```

Não copies este ficheiro para ambientes partilhados. No deployment, configura `AUTH_JWT_SECRET` como secret do ambiente; o Core recusa arrancar sem ele.

```bash
npm ci
npm run dev
```

O frontend fica em `http://127.0.0.1:5173`. Os endpoints de saúde ficam em:

| Serviço | URL |
|---|---|
| Core | `http://127.0.0.1:3001/health` |
| Validação | `http://127.0.0.1:3002/health` |
| Notificações | `http://127.0.0.1:3003/health` |

`npm run dev` inicia PostgreSQL e RabbitMQ com Docker Compose, espera que fiquem saudáveis e depois inicia as quatro aplicações. `Ctrl+C` encerra os processos das aplicações, incluindo os filhos dos watchers, e executa `docker compose down`. Os volumes de dados locais são preservados.

Também se pode iniciar cada aplicação separadamente com `npm run dev:frontend`, `npm run dev:core`, `npm run dev:validation` ou `npm run dev:notifications`; nesse caso, use `docker compose up -d` e `docker compose down` para gerir a infraestrutura. `npm run build` compila os quatro workspaces e `npm run typecheck` verifica TypeScript sem gerar artefactos.

## Pipeline da Milestone 2

O workflow [`.github/workflows/pipeline.yml`](.github/workflows/pipeline.yml) corre em `pull_request`, em pushes para `main` e manualmente com `workflow_dispatch`. Os jobs de verificação e publicação usam runners temporários do GitHub; apenas `deploy-development` usa o runner self-hosted da VM de desenvolvimento. A execução segue esta ordem:

| Job | Quando corre | O que faz |
|---|---|---|
| `source-checks` | PR e `main` | `npm ci`, ESLint, TypeScript, testes e build dos quatro workspaces |
| `container-smoke` | PR e `main` | Constrói as quatro imagens, arranca PostgreSQL, RabbitMQ e aplicações com Compose, executa `scripts/smoke.mjs` e remove a stack de teste |
| `publish-<serviço>` | Só `main`, após os dois checks | Publica uma imagem por aplicação no GHCR |
| `verify-published-images` | Só `main`, após a publicação | Descarrega as quatro imagens, arranca-as com Compose, repete o smoke test e guarda `release/manifest.json` como artefacto |
| `deploy-development` | Só `main`, após a verificação, quando `DEV_RUNNER_READY=true` | Atualiza a stack persistente na VM, repete o smoke test e tenta repor a última versão validada se a nova falhar |
| `deploy-production` | Só `main`, após verificação e desenvolvimento, quando `PROD_RUNNER_READY=true` e com aprovação do ambiente `production` | Promove as mesmas imagens, faz backup das bases, verifica a versão instalada e tenta rollback da imagem se falhar |

### O que é testado

- Os testes HTTP automatizados dos três backends verificam que `GET /health` devolve `200` com a identidade correta do serviço e que uma rota inexistente devolve `404`. São testes de superfície HTTP, não de regras de negócio.
- `npm run lint` verifica o código com ESLint; `npm run typecheck` verifica TypeScript sem gerar ficheiros; `npm run build` compila os quatro workspaces.
- O smoke test em contentores consulta `/health` no Core, Validação, Notificações e frontend, verifica `/api/health` através do proxy Nginx e confirma que a página inicial responde e contém `MetroIsJustABus`.
- O último job repete o smoke test com as imagens **descarregadas do GHCR**, comprovando que os artefactos publicados podem ser instalados.

Os health checks confirmam apenas os processos HTTP. O smoke também verifica linhas, viagens e catálogo através do proxy. Testes de integração PostgreSQL cobrem a rede, contas, compra, validação concorrente, retry, ocupação e acessos entre contas. `scripts/system-validation.mjs` atravessa os proxies de compra e validação; `scripts/system-notifications.mjs` ensaia falha, recuperação e reentrega de eventos no RabbitMQ.

### Artefactos e gates

As imagens publicadas seguem o padrão `ghcr.io/brunox1201/metroisjustabus/<serviço>:sha-<commit>`, para `frontend`, `core-api`, `validation-service` e `notification-service`. O namespace é calculado a partir do nome atual do repositório. As labels das imagens e o artefacto `manifest.json` registam o SHA do commit, permitindo relacionar fonte e versão instalável. Os jobs usam `GITHUB_TOKEN` para autenticar no GHCR; a leitura fora do workflow depende das permissões dos pacotes.

A publicação só começa se `source-checks` e `container-smoke` passarem. Para bloquear merges com checks falhados, é necessário configurar a proteção da branch `main` e exigir ambos os checks; o workflow, por si só, não bloqueia um merge.

Para verificar localmente a versão contentorizada antes de publicar:

```bash
docker compose --profile container build
docker compose --profile container up -d --no-build --wait
node scripts/smoke.mjs
docker compose --profile container down
```

Para instalar uma versão já publicada numa máquina com Docker e acesso ao GHCR, faça checkout do commit correspondente e defina `IMAGE_PREFIX=ghcr.io/brunox1201/metroisjustabus` e `IMAGE_TAG=sha-<commit>` no ambiente. Depois execute `docker compose --profile container pull` e `docker compose --profile container up -d --no-build --wait`. O Compose usa volumes para preservar os dados do PostgreSQL e do RabbitMQ.

### Deployment no ambiente de desenvolvimento

O job `deploy-development` está preparado para um runner Linux com as labels `self-hosted`, `linux` e `metro-dev`. Fica desativado até a variável de repositório `DEV_RUNNER_READY` ter o valor `true`, para não deixar pipelines em espera quando a VM não está acessível. Depois de ativado, cada push para `main` que passe os checks publica as imagens e atualiza a VM. Commits em branches de trabalho continuam a fazer apenas os checks de pull request.

Preparação necessária na VM:

1. Garantir acesso SSH ou VPN à rede do departamento, Docker Engine com `docker compose` e espaço para as imagens e volumes. O utilizador que executa o runner precisa de acesso ao daemon Docker. A VM tem de conseguir estabelecer ligações HTTPS de saída ao GitHub e ao GHCR.
2. No repositório GitHub, em **Settings → Actions → Runners → New self-hosted runner**, seguir as instruções para Linux e acrescentar a label `metro-dev`. Instalar o runner como serviço do sistema para arrancar após reinícios. Não configurar os jobs de PR para correr neste runner.
3. Em **Settings → Secrets and variables → Actions → Variables**, criar `DEV_RUNNER_READY=true` apenas depois de o runner aparecer como online. Opcionalmente, criar `DEV_FRONTEND_BIND_ADDRESS=0.0.0.0` para disponibilizar a porta 8080 na rede, após configurar a firewall. Por omissão, o frontend fica limitado a `127.0.0.1:8080`; pode ser consultado com um túnel SSH: `ssh -L 8080:127.0.0.1:8080 <utilizador>@<ip-da-vm>`.

O deploy usa `IMAGE_TAG=sha-<commit>` e `COMPOSE_PROJECT_NAME=metro-dev`, pelo que os volumes PostgreSQL e RabbitMQ se mantêm entre execuções. `scripts/deploy-development.sh` guarda a tag da última versão que passou no smoke test no diretório de estado do utilizador do runner. Se a atualização falhar, tenta restaurar essa versão e o job termina com erro. O token de acesso ao GHCR vem do `GITHUB_TOKEN` do job e a sessão Docker é terminada no fim. A password da VM não é guardada no repositório.

**Estado atual:** o runner self-hosted está ativo na VM de desenvolvimento e `DEV_RUNNER_READY=true`. O deployment para desenvolvimento correu com sucesso pela primeira vez a 17/11/2026 (execução `44117131119`, commit `6f49046`).

A promoção para produção está descrita em [Documentation/deployment-production.md](Documentation/deployment-production.md). O runner, os segredos, a proteção do ambiente, o ensaio de restore e a validação do deployment real ainda dependem da equipa. Não há evidência de instalação desta branch em produção.

O PostgreSQL está em `127.0.0.1:55432` e o RabbitMQ em `127.0.0.1:5672`; a interface de gestão do broker está em `http://127.0.0.1:15672` (`metro` / `metro_dev`). Os utilizadores e bases de desenvolvimento são `metro_core`, `metro_validation` e `metro_notifications`, com passwords `<nome>_dev` definidas em `backend/infra/postgres/init.sql`. Estas credenciais destinam-se apenas ao ambiente local.

## Demonstração atual

Abre `http://127.0.0.1:5173` com `npm run dev`, ou `http://127.0.0.1:8080` com `docker compose --profile container up -d --no-build --wait` após construir as imagens. Em **Rede e horários**, escolhe uma data e consulta as paragens por ordem. Em **Entrar**, cria uma conta com email fictício e uma palavra-passe de pelo menos 12 caracteres. Em **Bilhetes**, compra um tipo com pagamento simulado e confirma o título na carteira; ao atualizar o browser no mesmo separador, a carteira é recuperada da API. Os dados ficam nos volumes PostgreSQL até serem removidos explicitamente.

Os preços e horários são fictícios. Atrasos, cancelamentos e desvios são persistidos. Um desvio descreve a via alternativa e a diferença estimada, mantendo as mesmas paragens e os bilhetes validados. Passageiros podem seguir linhas, paragens e viagens existentes e consultar avisos criados após uma alteração operacional. O serviço de notificações confirma o alvo no Core antes de guardar uma subscrição e recebe os eventos pelo RabbitMQ. A ocupação apresenta a contagem exata de validações aceites por viagem e dia; não representa saídas ou passageiros fisicamente presentes. O [estado por requisito](Documentation/implementation-status.md) distingue o que está testado do que falta.

Para demonstrar a operação local, acrescenta `STAFF_EMAIL=operador-demo@example.test` e uma `STAFF_PASSWORD` aleatória com pelo menos 12 caracteres ao `.env`, depois executa `node scripts/seed-local-staff.mjs`. A conta é criada apenas na base local e as credenciais ficam no `.env` ignorado pelo Git. Entra no website com esta conta para registar e encerrar atrasos, cancelamentos e desvios e consultar o histórico. O desvio mantém a sequência das paragens e permite uma diferença estimada de zero ou mais minutos.

Na área **Operação**, também podes criar/alterar linhas e paragens ordenadas, publicar uma nova versão de horário por dia e consultar o histórico. Alterar a sequência de paragens desativa os horários antigos até publicares versões compatíveis. Uma alteração de horário gera um aviso para passageiros que seguem a linha afetada.

Para validar um bilhete, compra um título com uma conta de passageiro e copia o ID apresentado na carteira. Entra depois com a conta operacional, escolhe a viagem do dia na secção **Validador simulado** e introduz esse ID. O primeiro uso ativa a janela de 90 minutos; o bilhete simples aceita uma viagem e uma segunda tentativa nova é recusada. O histórico e a contagem pública são atualizados. Se uma resposta falhar, o botão reutiliza a mesma chave e os mesmos dados da tentativa. O teste reproduzível é `SYSTEM_TEST=true node scripts/system-validation.mjs`, apenas numa stack local de teste: cria duas contas fictícias e promove uma delas a pessoal na base local.

Em **Operação → Catálogo operacional**, o pessoal pode criar modalidades fictícias, alterar preço e número de viagens ou retirar uma modalidade de venda. Todas mantêm a janela aprovada de 90 minutos. A edição cria uma nova versão com autoria em auditoria; os bilhetes comprados antes da alteração conservam o preço e as condições da versão adquirida.

Para demonstrar notificações: cria uma conta de passageiro, abre **Avisos**, segue a linha 7; numa sessão de pessoal cria um atraso para uma viagem da linha 7; regressa à caixa de avisos do passageiro. Para repetir o ensaio automático de falha e recuperação num ambiente de teste local descartável, executa `SYSTEM_TEST=true node scripts/system-notifications.mjs`. Este script pára e reinicia temporariamente o contentor de notificações e cria contas fictícias de teste; não o executes num ambiente partilhado.

Para preparar os dados da demonstração sem partilhar credenciais, acrescenta ao `.env` local `DEMO_SEED=true`, `DEMO_PASSENGER_EMAIL=...@example.test` e `DEMO_PASSENGER_PASSWORD` aleatória com pelo menos 12 caracteres, além das credenciais `STAFF_*`. Executa `node scripts/seed-local-staff.mjs` e `node scripts/seed-local-demo.mjs` com a stack local pronta. O script verifica que o website é localhost e cria/reutiliza um bilhete simples por ativar, uma validação recusada, uma subscrição da linha 12, um atraso e um aviso. Repeti-lo reutiliza a compra enquanto o bilhete ainda é utilizável; após o uso, prepara a próxima compra fictícia sem duplicar uma operação. Para repor todos os dados de uma stack **exclusivamente local e descartável**, pára-a com `docker compose --profile container down --volumes` e volta a iniciar. Esse comando remove todos os dados dos volumes dessa stack. O [guião de 10 minutos](Documentation/demo-10-min.md) e o [rascunho do relatório](Documentation/final-report-draft.md) indicam evidência e lacunas reais.
