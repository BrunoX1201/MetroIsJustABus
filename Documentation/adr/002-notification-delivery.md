# ADR 002 — Entrega de alterações por outbox e consumidor idempotente

**Estado:** adotado na branch `feat-notifications`, 2026-12-05.

O Core é a autoridade da ocorrência e grava um evento na outbox juntamente com a alteração. Um relay publica eventos confirmados no exchange durável `metro.events` e só depois marca `published_at`. A fila `metro.notifications` é durável e existe mesmo quando o consumidor está desligado. Uma falha entre a confirmação do broker e a marcação causa reentrega; o serviço de notificações guarda `event_id` em `processed_events` e tem unicidade por evento/passageiro.

O serviço de notificações possui a sua base PostgreSQL: subscrições, preferências e caixa de avisos. Identifica destinatários por linha, paragem ou viagem presentes no evento v1. A web usa o proxy `/notify/` para a API desse serviço. A falha do consumidor não participa na consulta pública do Core. A criação de subscrições ainda não verifica a existência do alvo no Core; isto precisa de contrato de consulta de alvo ou projeção antes de produção.

O evento é um facto imutável. Mudanças incompatíveis usam nova versão. Erros de esquema vão para fila morta, e erros transitórios da base deixam a mensagem por confirmar para recuperação.
