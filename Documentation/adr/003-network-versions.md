# ADR 003 — Substituição versionada da rede e horários

**Estado:** adotado na branch `feat-network-management`, 2026-12-05.

O pessoal mantém linhas e a sequência de paragens por operações autorizadas. Uma mudança na sequência desativa horários ativos dessa linha até ser publicada uma nova versão, evitando viagens a apontar para um percurso diferente. O horário de um dia é substituído numa transação: versões anteriores e respetivas viagens permanecem no PostgreSQL para histórico, mas só a nova versão é pública. Cada mudança grava um snapshot com o autor e um evento `network.changed` na outbox. Os consumidores selecionam subscritores por linha, paragem e viagem.

O editor atual publica uma viagem por pedido na interface, embora a API aceite várias. Não há edição de viagens anteriores: publica-se nova versão do horário. Horas devem crescer ao longo da sequência de paragens, sem atravessar a meia-noite; viagens noturnas exigirão um contrato próprio.
