# Decisões funcionais de validação e ocupação — 2026-12-05

Fonte: respostas da equipa nesta conversa, transcritas em `Documentation/evidence/prompts/2026-12-05-conversa.md`.

| Questão | Decisão confirmada | Consequência para implementação |
|---|---|---|
| Q-02 | A validade de todos os tipos começa na primeira passagem num validador e dura 1h30. O bilhete simples permite 1 viagem; os tipos atualmente chamados diário e mensal permitem viagens ilimitadas nessa janela. | Snapshot de 90 minutos no bilhete adquirido após a mudança do catálogo; primeiro aceite fixa `activated_at`. O simples consome um direito; os outros mantêm a janela. Bilhetes já emitidos preservam as condições adquiridas até a equipa decidir uma migração de direitos. |
| Q-03 | Mostrar a contagem exata de ocupação a todos. | Cada validação aceite nova incrementa uma vez a estimativa da viagem; retry não incrementa. A contagem não equivale a passageiros presentes se não houver saídas registadas. |
| Q-06 | Usar a hora enviada pelo validador, com tolerância máxima de 5 minutos face à receção no Core. Fora dessa janela, recusar sem consumir direito. | O Core compara a diferença absoluta entre instantes; recebe e grava ambos. Não confiar apenas no relógio do cliente. |

**Questão residual:** os nomes “passe diário” e “passe mensal” e as descrições de 24 horas/30 dias no catálogo entram em conflito com a decisão de 90 minutos. A próxima migração deve alterar o catálogo para novas compras sem modificar bilhetes já emitidos; a equipa deve aprovar nomes e preços finais antes de produção. Para a demonstração, podem ser renomeados provisoriamente como modalidades fictícias com a mesma janela e condições de utilização distintas.
