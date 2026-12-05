# Guião de demonstração — 10 minutos

Preparação local: stack saudável em `http://127.0.0.1:8080`, `.env` local com credenciais fictícias e `node scripts/seed-local-staff.mjs` seguido de `node scripts/seed-local-demo.mjs`. Usar duas sessões do browser, uma como passageiro e outra como pessoal. Os dados e a hora de execução são fictícios. Não mostrar passwords nem `.env` no ecrã.

| Tempo | Ação no website / terminal | Evidência a recolher |
|---|---|---|
| 0:00–1:00 | Abrir **Rede e horários**; mudar entre sábado e segunda-feira; mostrar linhas e paragens ordenadas. | Horários 09:12/09:18 no sábado e 08:12/08:18 na segunda, conforme smoke local. |
| 1:00–2:00 | Escolher a viagem afetada da linha 12 no sábado; mostrar plano, hora prevista e descrição do atraso. | `trip-sat-12`, atraso fictício; o plano original mantém-se visível. |
| 2:00–3:30 | Entrar como passageiro; abrir **Bilhetes**, comprar um título com pagamento simulado e atualizar a página; mostrar o novo título na carteira e a validade de 90 min após ativação. | ID e versão do bilhete, persistência após refresh. O teste de sistema recuperou uma compra depois de ignorar a primeira resposta. |
| 3:30–5:00 | Na sessão operacional, copiar o ID e passar no **Validador simulado** para uma viagem de hoje. Repetir com uma operação nova para mostrar direito esgotado; atualizar a carteira. | Primeiro aceite, segunda tentativa recusada, `remainingJourneys=0`; retry com a mesma chave devolve a decisão original no teste PostgreSQL. |
| 5:00–6:00 | Voltar à consulta pública; mostrar **Validações aceites** na viagem. Mostrar o histórico de validações no ecrã operacional. | Contagem exata sem duplicados; não equivale a passageiros fisicamente presentes. |
| 6:00–7:30 | Como passageiro, abrir **Avisos** e mostrar a subscrição da linha 12. Como pessoal, criar/atualizar um atraso; regressar à caixa de avisos. | Aviso entregue pelo outbox → RabbitMQ → notification-service; `scripts/system-notifications.mjs` verificou reentrega sem duplicado. |
| 7:30–8:45 | Cenário de falha ensaiado em stack de teste: `SYSTEM_TEST=true node scripts/system-notifications.mjs` pára o consumidor, confirma consulta pública, reinicia e verifica entrega. Explicar que o validador devolve `503` quando o Core não responde em 3 s e a mesma chave permite recuperar a decisão. | Log do teste de sistema e teste HTTP do prazo/recuperação. Não parar serviços numa demonstração partilhada. |
| 8:45–10:00 | Mostrar `GET /api/version` e o manifesto do workflow para relacionar commit, tag das imagens e versão instalada. Apresentar os PRs empilhados e os checks. | Localmente a tag é `dev`; a prova `sha-<commit>` depende de merge e deployment. O PR #10 prepara essa identificação e o gate de produção. |

O teste E2E local executado foi `SYSTEM_TEST=true node scripts/system-validation.mjs`; confirmou compra recuperada, carteira, autorização, validação, retry, esgotamento e ocupação. A sequência com notificações também passou localmente em `SYSTEM_TEST=true node scripts/system-notifications.mjs`. O browser automatizado não esteve disponível nesta sessão; validar a apresentação visual manualmente antes da avaliação.
