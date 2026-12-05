# Relatório final — rascunho verificável

**Estado:** rascunho em 2026-12-05, antes dos merges e de deployments desta pilha. Não substituir lacunas por resultados estimados.

## Âmbito e decisões

O âmbito vem do enunciado v1.1 e de `Requirements.md`. FD-04 (JWT interino) e FD-05 (idempotência por passageiro) foram aceites no `review.md` do PR #1. Q-02, Q-03 e Q-06 foram decididas nesta conversa e estão transcritas em `decisions/validation-2026-12-05.md`: 90 min após primeira validação para todos, simples 1 viagem, modalidades diária/mensal anteriores ilimitadas nessa janela, contagem exata a todos e tolerância de 5 min na hora do validador. Q-05 foi decidida em `decisions/diversion-2026-12-05.md`: mesmas paragens e bilhetes validados mantidos. O desvio foi implementado com uma diferença estimada em minutos e descrição da via alternativa. O catálogo novo oferece simples e Livre 90; títulos históricos conservam o snapshot. FD-01–03, FD-06–08, DD-01–07, Q-07, Q-08 e Q-12 continuam a exigir decisão ou dados da equipa. A [matriz por ID](implementation-status.md) discrimina o que está parcial.

## Arquitetura e rastreabilidade

React/Vite comunica por HTTP com Core, validation-service e notification-service. Core é autoridade de contas, rede, compra, decisão de validação, direitos e ocupação; notification-service tem a própria base. PostgreSQL persiste entidades; outbox transacional publica eventos no RabbitMQ; o consumidor deduplica por `eventId`. Contratos OpenAPI e esquemas v1 estão em `contracts/`. Os PRs são empilhados e não foram fundidos: #3 consulta pública, #4 compra/frontend, #5 perturbações, #6 avisos, #7 manutenção da rede, #8 validação, #9 catálogo, #10 promoção de artefactos, #11 demonstração, #12 alvos de subscrição e #13 desvios. Cada PR contém âmbito, testes e trabalho aberto.

## Evidência de verificação

- Lint, TypeScript, build e suites HTTP passaram nas branches #3–#10. Os testes PostgreSQL cobriram rede, compra, acesso entre contas, histórico, versões, concorrência do último direito e snapshot de catálogo. O sistema local passou pelo proxy do website para compra, validação e ocupação; o ensaio RabbitMQ cobriu falha do consumidor, consulta pública durante a falha, recuperação e reentrega sem duplicado.
- O CI dos PRs #3–#12 tinha `source-checks` e `container-smoke` verdes na última consulta. A primeira execução do PR #8 falhou por um pressuposto de três bilhetes à venda; a correção foi aplicada e a execução seguinte passou. Os jobs de publicação/deployment são ignorados em PRs por desenho do workflow. O PR #13 ainda não tinha resultado de CI no momento desta redação.
- As quatro imagens locais e o smoke da stack passaram. Não há deployment destas branches em desenvolvimento ou produção porque o merge está reservado à equipa. O workflow de `main` publica tags `sha-<commit>` e contém deployment de desenvolvimento; o PR #10 acrescenta promoção gated para produção, sem execução real. A versão instalada e o ensaio de `pg_restore` dependem de acesso à infraestrutura da equipa.
- `node scripts/seed-local-demo.mjs` foi executado repetidamente na stack local; criou e depois reutilizou uma compra, subscrição, perturbação e recusa fictícias. As asserções confirmaram uma única instância de cada dado identificado e um aviso na caixa do passageiro.

## Uso de IA e intervenção humana

Os prompts do utilizador e as respostas que fixaram regras estão em `evidence/prompts/2026-12-05-conversa.md`. O CSV `evidence/ai-sessions.csv` regista fases, autonomia, defeitos e verificações. Nesta sessão, a IA propôs/implementou fluxos, contratos, testes, documentação e pipeline sob autonomia A2, com decisões funcionais explícitas do utilizador para Q-02/03/06. A revisão crítica detetou e corrigiu uma migração não repetível, um erro de tipos e um teste CI preso ao catálogo antigo. Os testes PostgreSQL, CI e sistema deram evidência independente do texto gerado. A revisão visual automatizada não esteve disponível.

**Dados humanos por preencher pela equipa:** esforço por membro e por fase, contribuições individuais, tempo de revisão e retrabalho, aprovação das FD/DD pendentes, nomes/preços finais, política de retenção, capacidade física, ambiente de carga, screenshots visuais, configurações e resultados do deployment/restore real, e decisão Q-05 sobre desvios. Estes valores não foram inferidos pela IA.
