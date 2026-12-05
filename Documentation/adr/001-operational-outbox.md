# ADR 001 — Histórico operacional e outbox no Core

**Estado:** adotado na branch `feat-operations`, 2026-12-05.

## Contexto

FR-4/6/7/8 exigem que atrasos e cancelamentos apareçam nas consultas sem destruir o plano original. FR-21 e D-04 exigem publicar alterações por RabbitMQ com recuperação após falha. Uma escrita seguida de publicação direta perderia eventos se o processo falhasse entre as duas operações.

## Decisão

O Core guarda a versão atual da ocorrência, uma linha imutável de auditoria e o evento na outbox numa transação PostgreSQL. As consultas combinam passagens planeadas com a ocorrência ativa mais recente da viagem. Um relay assíncrono publicará a outbox; o serviço de notificações será consumidor idempotente. Desvios ficam fora deste contrato até Q-05 definir as paragens substituídas e os efeitos nos horários.

## Consequências

A publicação pode atrasar sem interromper a consulta pública. Os leitores veem o plano original e a previsão corrente. O outbox ainda não é entregue nesta branch; o relay e a reconciliação pertencem ao PR seguinte. A migração no arranque permanece provisória e requer um job único antes de produção.
