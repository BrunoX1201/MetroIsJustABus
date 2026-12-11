# Guião do vídeo: cenas do Miguel (4 e 5)

> Sessão S-20261211-M14, 11/12. Estado de `main` em `7cbd7ec`; produção em `90cb19e` (ver `Documentation/report/miguel.md` §2.7). **Nada deste guião foi ensaiado nesta sessão:** os comandos são os do repositório, mas ninguém os correu para o vídeo.

## O que não dá para mostrar hoje, e porquê

- **Registar uma perturbação pela API ou pela web dá `422` em todos os ambientes.** O `core-api` arranca com `createApp({ pool })`, que usa o `networkNotAvailable`: não há módulo `network` em `main` (R-21 de DIS). Não há evento real para seguir.
- **A viagem não mostra o efeito:** sem `GET /v1/lines`, `/v1/stops` e as viagens, não há página de viagem onde o atraso apareça.
- **Em produção, o *relay* e o consumidor estão desligados** (`WORKERS: "off"`, ADR-0014) até ao PR #65.

Por isso, as cenas 4 e 5 **não podem ser gravadas em produção** nem como fluxo de ponta a ponta "pessoal → viagem → passageiro". Dizer isto no vídeo, numa frase, antes da cena 4.

## Alternativa honesta (recomendada)

Mostrar as duas metades que existem e dizer onde está a costura:

1. **Core (a metade do registo):** os testes de aceitação de DIS com rede em memória, PostgreSQL e RabbitMQ reais. Provam o registo, o *outbox* e a publicação.
2. **Notificações (a metade da entrega):** o `notification-service` real em `npm run dev`, a receber um evento de perturbação **publicado à mão** no RabbitMQ, conforme o contrato (`backend/contracts/events/examples/`). Dizer no vídeo: "o evento é injetado à mão porque o Core ainda não tem a rede para o registar".

Assim nada é encenado como se fosse o fluxo completo, e mostra-se o comportamento real do serviço.

## Cena 4: perturbação → notificação (≈ 2 min)

| # | Ecrã | Ação | Fala (resumo) |
|---|---|---|---|
| 4.1 | Terminal | `docker compose up -d postgres rabbitmq` e correr com `TEST_DATABASE_URL`/`TEST_AMQP_URL` (credenciais em `compose.yaml`): `npx tsx --test --test-name-pattern "AC-01\|AC-22" backend/core-api/test/integration/disruptions.acceptance.test.ts backend/core-api/test/integration/outbox.relay.test.ts` | "O pessoal regista um atraso: versão 1, linha de auditoria e evento no *outbox*, publicado pelo *relay* (ADR-0005)." |
| 4.2 | Browser, `127.0.0.1:5173` | `npm run dev`; entrar como passageiro; abrir as notificações (caixa vazia) | "O passageiro tem a caixa vazia." |
| 4.3 | Terminal | Subscrever pela API a linha do exemplo (`POST /api/notifications/v1/subscriptions` com o token do passageiro e `Idempotency-Key`). A página web não consegue, porque não há lista de linhas. | "Subscreve a linha afetada." |
| 4.4 | RabbitMQ UI `:15672` | *Exchanges* → `metro.events` → *Publish message*, *routing key* `disruption.registered`, corpo = `disruption.registered.v1.example.json` | "Este é o evento que o Core publica; aqui injeto-o à mão." |
| 4.5 | Browser | Atualizar a caixa: **1** notificação, com o texto em português | "Uma notificação, fora do caminho crítico do registo (NFR-1, ADR-0008)." |
| 4.6 | RabbitMQ UI → Browser | Publicar **o mesmo** evento outra vez; atualizar: continua **1** | "O consumidor é idempotente pelo `eventId` (AC-09)." |

## Cena 5: falha do notification-service (≈ 1,5 min)

| # | Ecrã | Ação | Fala (resumo) |
|---|---|---|---|
| 5.1 | Terminal | Parar só o `notification-service` (Ctrl+C no processo dele, ou `docker compose --profile container stop notification-service` se for em contentores) | "O serviço de notificações cai." |
| 5.2 | Browser | Comprar um bilhete e ver a carteira: funciona | "A compra e a carteira não dependem dele." |
| 5.3 | RabbitMQ UI | Publicar um segundo evento (outro `eventId`, por exemplo `disruption.updated.v1.example.json`); a fila `notification-service.disruption-events` fica com 1 mensagem *ready* | "O evento fica na fila durável." |
| 5.4 | Terminal → Browser | Arrancar o serviço outra vez; a fila esvazia; a caixa passa a ter **2** notificações, sem duplicados | "Quando volta, entrega cada evento uma vez." |
| 5.5 | Terminal (opcional) | `--test-name-pattern "AC-14\|AC-09"` em `disruption-events.consumer.test.ts` | "O mesmo comportamento está nos testes de aceitação." |

## A verificar antes de gravar

- [ ] Ensaiar 4.3–4.6 e 5.1–5.4 em `npm run dev`. Confirmar que o `lineId`/`eventId` dos exemplos e a subscrição coincidem, e que o `disruption.updated` do exemplo não é ignorado por versão (AC-10). Se for, usar um segundo `registered` com outro `eventId` e `disruptionId`.
- [ ] Confirmar que as credenciais de teste batem com o PostgreSQL/RabbitMQ do `compose.yaml`.
- [ ] Noutra cena (ou no início do vídeo), mostrar o SHA em produção: o `/health` não o devolve, por isso mostrar a corrida do `deploy-production` no GitHub Actions e, na VM, `docker ps` com as imagens `sha-<commit>` e dizer que as cenas 4 e 5 correm localmente sobre esse mesmo SHA de `main`.
