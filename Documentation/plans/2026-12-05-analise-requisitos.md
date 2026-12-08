# Análise dos requisitos da M1 e decisões propostas

**Data:** 2026-12-05, revista a 2026-12-06 · **Base:** `Documentation/Requirements.md` (documento entregue na M1; o `Requirements.pdf` é idêntico ao PDF em `Deliverable/1/`) e enunciado v1.1.
**Estado:** proposta preparada com assistência de IA (Claude Code). **Tudo o que está marcado "Proposta" tem de ser aceite ou alterado pela equipa** antes de ser usado numa spec.

Objetivo: dizer se a lista de requisitos serve para implementar até 11/12, o que falta, e fechar as questões em aberto (Q-01 a Q-12) com respostas por omissão, para que nenhuma spec nem agente fique bloqueado.

> **Revisão de 2026-12-06:** a primeira versão desta análise usou, por engano, uma versão anterior do documento (com FR-1 a FR-24 e IDs fantasma FR-25/NFR-9). Foi refeita sobre `Requirements.md`. Nessa versão os IDs estão coerentes, o NFR-2 tem um prazo concreto (3 s) e existe uma secção 9 com fluxos, contratos mínimos e invariantes.

## 1. Veredicto

A lista é **boa para implementar**. Cobre todas as funcionalidades da descrição técnica do enunciado, separa bem o explícito (E) da inferência/decisão, os IDs são coerentes (FR-1 a FR-23, NFR-1 a NFR-8, sem referências a IDs inexistentes) e a secção 9 já transforma os requisitos em fluxos, contratos mínimos, invariantes e testes de aceitação previstos — é a base natural das specs.

O que falta é o que o próprio documento diz que falta: **fechar as questões em aberto** antes da lógica que afetam (a secção 9.3 exige Q-02, Q-03, Q-05 e Q-06 fechadas antes de bilhética, ocupação, perturbações e validação). A secção 4 propõe respostas.

## 2. Correções pequenas

| # | Problema | Correção proposta |
|---|---|---|
| E-1 | A tabela 9.2 tem a linha separadora com 2 colunas (`\|---\|---\|`) para 3 cabeçalhos; não aparece como tabela em alguns visualizadores. | Corrigido em `main` pelo PR #1 (`\|---\|---\|---\|`). |
| E-2 | A referência diz "enunciado v1.0"; existe a v1.1 (17/11/2026). | Corrigido em `main` pelo PR #1: nota sobre a v1.1 (única mudança: os VMs podem ser pedidos ao DEI Helpdesk). |
| E-3 | **NFR-2 contradiz as convenções do *steering*.** O `conventions.md`/`principles.md` (princípio 10) pede *retries* com *backoff* e *circuit breaker* em chamadas síncronas. O NFR-2 diz que o `validation-service` **não repete automaticamente** a validação com outra chave, termina com erro em ≤ 3,5 s e que **o primeiro pedido depois da recuperação tem de ser aceite** (um *circuit breaker* aberto rejeitaria esse pedido). | Prevalece o NFR-2 (é o requisito entregue). Proposta: na chamada validation-service → Core, uma tentativa com prazo de 3 s, sem *circuit breaker*; quem repete é o cliente de validação, com a **mesma** chave. Registar como ADR e ajustar o princípio 10 ("salvo onde um NFR defina outra política"). |

Nota sobre o PR #1: usa FR-9/10/11 (bilhética) e FR-18 (contas), que **são os IDs corretos** de `Requirements.md`. A observação anterior de que o PR #1 usava IDs errados estava errada e foi retirada.

## 3. Lacunas face ao enunciado v1.1

| # | O enunciado pede | Situação na M1 | O que fazer |
|---|---|---|---|
| L-1 | Bilhetes validados "quando são usados" | A-02 diz "validador simulado"; a 9.1 define o fluxo, mas não há requisito para a interface do validador. | Incluir um **validador simulado** (página "Validador" na web ou script CLI) que chama o validation-service. Sem isto a validação não é demonstrável no vídeo. |
| L-2 | "Verification of interfaces and interactions between independently deployed components" | SYS-TEST-02 e a 9.1 ("contratos HTTP devem documentar… antes de implementar") cobrem a intenção; ainda não existe nenhum contrato. | Cada fronteira tem um contrato versionado (OpenAPI para HTTP, JSON Schema para eventos) e pelo menos um teste que o valida dos dois lados. |
| L-3 | Produção com estratégia de deployment, validação e recuperação | SYS-DEP-01/03 cobrem; nada existe ainda em produção. | Ver `2026-12-05-plano-deployment.md`. |
| L-4 | Vídeo com cenários **normais e de falha** e prova de que é a versão deployed | Obrigação académica, não está nos requisitos. | Cenários no plano da equipa (secção "Demo"); o SHA do build aparece no rodapé da web. |
| L-5 | Alterações do pessoal "may result in notifications" (inclui horários) | FR-21 cobre "alterações relevantes"; Q-11 em aberto. | D-Q11: no MVP só perturbações geram notificações. |

## 4. Decisões propostas para as questões em aberto

Cada linha é uma **proposta por omissão**, escolhida por ser a mais simples que cumpre o documento e é demonstrável até 11/12. A equipa aceita, altera ou rejeita cada uma por **comentários no GitHub**, através de [`duvidas.md`](duvidas.md), que junta todas as questões em aberto com um ID `DV-nn` e as regras de resposta. A decisão final fica registada em `duvidas.md`; as specs citam o `DV-nn` na secção 5.1 do `requirements.md` e, se a decisão mudar a arquitetura, num ADR curto (ver `Documentation/adr/README.md`, "ADR ou DD?"). Algumas questões já têm outra resposta nas branches `feat-*`; ver 4.1.

| ID | Questão | Proposta | Porquê |
|---|---|---|---|
| D-Q01 | Conta na compra; pagamento real | Compra exige conta (A-01). Pagamento simulado, sempre aprovado, sem dados financeiros (A-05). | Já é o pressuposto do documento e do `product.md`. |
| D-Q02 | Catálogo e ciclo de vida do bilhete (FR-9/12/13) | 3 tipos: **viagem simples** (1 viagem), **passe diário** (24 h a partir da 1.ª validação, viagens ilimitadas), **passe mensal** (30 dias a partir da 1.ª validação). Estados: `issued` → `active` (1.ª validação) → `exhausted` (viagens esgotadas) ou `expired` (fim do período, calculado na validação). Sem transbordos, sem validação à saída, sem reembolsos nem transferências. **Anti-passback:** o mesmo bilhete não é aceite duas vezes na mesma viagem. | Cobre "preço, validade, condições e n.º de viagens" com regras testáveis. O PR #1 já usa estes 3 tipos (FD-03). |
| D-Q03 | Ocupação (FR-16/17) | Ocupação de uma viagem = n.º de validações aceites nessa viagem; capacidade fixa por viagem (`capacity`). Sem saídas: só sobe e fecha no fim da viagem. Pessoal vê números; passageiro vê nível **baixa** (< 50%), **média** (50–85%), **alta** (> 85%). O contador é incrementado **na mesma transação do Core** que regista a validação aceite, por isso um retry nunca incrementa duas vezes. | Simples e honesta (A-03: é estimativa). O NFR-4 permite convergência assíncrona, mas isso acrescentava um consumidor sem ganho para a demo; o fluxo assíncrono fica nas notificações. |
| D-Q04 | Canal de notificação (FR-20/21) | **Caixa de notificações na web** (guardadas no notification-service, `GET /notifications`). Preferências: ligar/desligar por subscrição. Sem quiet hours nem urgência. Entrega = notificação gravada; reentrega do evento não cria nova (unicidade evento + destinatário, como pede a 9.2). | Demonstrável sem serviços externos. Email (ex.: Mailpit) fica como extra. |
| D-Q05 | Sobreposição de perturbações (FR-4/6/7/8) | Perturbação com alvo (linha, paragem ou viagem), tipo (`delay`, `cancellation`, `diversion`, `closure`), início/fim, estado (`active`/`ended`) e versão (9.2). Estado efetivo: **cancelamento > desvio/encerramento > atraso**; atrasos sobrepostos → o maior. Sem cancelamentos parciais (viagem inteira). Desvio guarda as paragens substituídas como lista; sem percurso alternativo calculado. | É a precedência já proposta em Q-05; fechar "parcial" e "percurso" evita casos difíceis. |
| D-Q06 | Hora e repetição na validação (FR-12/13/14) | Instante autoritativo = hora do servidor do Core; a hora recebida do cliente fica registada (a 9.1 pede "instante recebido") mas não decide. Sem tolerância. O validador envia uma `Idempotency-Key` por tentativa; repetir com a mesma chave devolve a decisão original (NFR-2, FR-14). | Separa "repetir a mesma operação" (idempotente) de "nova validação" (regra anti-passback). |
| D-Q07 | Retenção (FR-15/22/23) | Durante o projeto não se apaga nada: aquisições, validações (aceites e recusadas) e perturbações são históricas; perturbações terminam, não são apagadas. Dados pessoais mínimos: email e hash da password. | Dados fictícios; simplifica FR-23. |
| D-Q08 / D-Q12 | Metas de desempenho | **Sem metas numéricas além do prazo de 3 s do NFR-2.** Como evidência, um teste de carga curto (k6: 20 utilizadores virtuais, 1 min, consulta de horários) cujo resultado se reporta sem meta de aprovação. Extra. | O documento já rejeitou metas sem fundamento (AI-03). |
| D-Q09 | Perfis e auditoria (FR-22) | Só dois papéis: `passenger` e `staff` (sem `operator`/`admin`). Cada operação de pessoal grava `actor_id`, `action`, `entity`, `entity_id`, `at` (UTC) e o estado novo em JSON numa tabela `audit_log` no Core. | Cumpre FR-22 sem inventar permissões. |
| D-Q10 | Feriados e mudança de hora (FR-2/3) | Horários com 3 variantes: `weekday`, `saturday`, `sunday`. **Sem feriados.** Horas guardadas como hora local de Lisboa; instantes das viagens calculados com fuso `Europe/Lisbon` e guardados em UTC (A-09). | Cumpre FR-2 ("dia da semana") com o mínimo. |
| D-Q11 | Quem é afetado (FR-19/20/21) | Uma perturbação notifica quem subscreveu a viagem afetada, a linha afetada (ou a linha da viagem afetada) ou uma paragem afetada. Eventos: `disruption.registered`, `disruption.updated`, `disruption.ended`. Sem notificações de horários, ocupação ou bilhetes no MVP. Várias subscrições do mesmo passageiro que batem na mesma perturbação → **uma** notificação. | Dá o fluxo Core → outbox → RabbitMQ → Notificações completo (9.1, linha "Notificação"). |

### 4.1. Respostas diferentes já dadas nas branches `feat-*`

Na conversa com Codex de 05/12 (branches `feat-*`, PRs #3–#13 fechados sem merge; registo em `Documentation/evidence/prompts/2026-12-05-conversa.md` dessas branches), algumas questões já receberam resposta. Estão registadas como "resposta da equipa", mas foram dadas numa sessão individual. Onde diferem destas propostas, **a equipa escolhe uma** nos comentários (`duvidas.md`, DV-01 a DV-04) e a spec da funcionalidade cita a decisão.

| Questão | Proposta desta análise | Resposta nas branches `feat-*` | Notas para decidir |
|---|---|---|---|
| Q-02 (D-Q02) | Viagem simples (1 viagem); passe diário 24 h; passe mensal 30 dias, a contar da 1.ª validação. | **Todos** os tipos valem 1h30 a partir da 1.ª validação; o simples permite 1 viagem, os outros viagens ilimitadas nessa janela. O "passe mensal" saiu de venda e o "diário" passou a "Livre 90". | A resposta das branches simplifica as regras, mas contradiz os nomes e os preços FD-03 de `ticket-purchase` e a demo atual. Qualquer das duas cumpre FR-9 ("tipos distintos"). |
| Q-03 (D-Q03) | Pessoal vê números; passageiro vê nível baixa/média/alta. | Contagem exata para todos. | FR-17 diz "quando apropriado, passageiros". As duas são defensáveis; a das branches é mais simples. |
| Q-06 (D-Q06) | Hora do servidor do Core decide; a hora do cliente só fica registada. | Hora enviada pelo validador, com tolerância de 5 min face à receção no Core; fora dela, recusa sem consumo. | A resposta das branches aceita validações atrasadas (ex.: validador que reenvia), mas acrescenta um motivo de recusa e um teste. |
| Q-05 (D-Q05) | Precedência cancelamento > desvio/encerramento > atraso; desvio guarda as paragens substituídas. | Desvio mantém as mesmas paragens, com descrição e diferença estimada em minutos; bilhetes já validados continuam válidos. | Compatíveis: a resposta das branches é uma versão mais restrita do desvio. A precedência continua por decidir. |

As restantes D-Qxx não têm resposta nas branches. FD-04 e FD-05 de `ticket-purchase` foram confirmadas pelo Gonçalo no `review.md` do PR #1, que está em `main`.

## 5. Prioridade dos requisitos para 11/12

A ordem segue o `product.md` (consulta primeiro, depois bilhética e validação, depois perturbações/ocupação, notificações, ferramentas do pessoal) e o que o vídeo e a avaliação exigem (interações entre componentes e cenários de falha). Os 5 fluxos da tabela 9.1 são todos Must: são os testes de aceitação previstos no documento entregue.

| Nível | Requisitos | Critério |
|---|---|---|
| **Must** | FR-1, FR-2, FR-3, FR-4, FR-6, FR-7, FR-8, FR-9, FR-10, FR-11, FR-12, FR-13, FR-14, FR-18, FR-19, FR-21; NFR-1, NFR-2, NFR-3, NFR-4, NFR-5 | Os 5 fluxos da 9.1 e os seus testes de aceitação; uma interação síncrona (validação → Core) e uma assíncrona (Core → RabbitMQ → Notificações); os cenários de falha de NFR-1 e NFR-2. |
| **Should** | FR-5 (mínimo: criar/editar viagem), FR-15, FR-16, FR-17, FR-20, FR-22; NFR-6, NFR-8 | Completa o domínio, o pessoal e a observabilidade. |
| **Could** | FR-23 além do que sai naturalmente (auditoria, perturbações terminadas, versões), NFR-7 além do *snapshot* do bilhete, teste de carga, email | Só se sobrar tempo. |

FR-22 está em Should como funcionalidade completa, mas o mínimo (papel `staff` obrigatório e autoria gravada) é necessário logo no registo de perturbações (Must), porque a 9.1 pede "pessoal autorizado" e "autoria".

A rede, horários e viagens iniciais entram por **seed**, para que a bilhética e a validação não esperem pelas ferramentas do pessoal. Desde a DV-11 (7/12), o *seed* usa a **rede e os horários reais do Metrobus** (linhas, paragens e horas de passagem), em vez de dados inventados. Passageiros, bilhetes, preços (FD-03), validações e perturbações continuam fictícios. Isto não contraria o pressuposto A-08 ("dados fictícios"), cujo objetivo é a privacidade: os horários são informação pública e não têm dados pessoais. O relatório deve dizer de onde vêm os horários.
