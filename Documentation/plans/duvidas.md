# Dúvidas e decisões (DV-01 a DV-20)

> **Estado a 7/12:** as 16 dúvidas estão decididas, a partir dos comentários do PR #15 (prazo: domingo 6/12, 23h; quem não respondeu conta como tendo aceitado a recomendação). A DV-08 e a DV-11 foram fechadas pelo Miguel. Na DV-11, o desempate cabia ao David, que não respondeu: ele confirma ao rever este PR. As specs citam a decisão pelo `DV-nn`.

> **Estado a 9/12:** a Parte C (DV-17 a DV-20) está decidida, a partir dos comentários do PR #24 (prazo: quarta 9/12, 12h). As quatro ficaram com a opção **A**: Gonçalo e João comentaram A em todas, Miguel concordou com todas, David não respondeu (conta como aceitação). Os contratos `auth-token.md` e `tickets.md` e a spec de `ticket-purchase` já não as marcam como provisórias.

Todas as questões em aberto num só sítio. Cada dúvida tem um ID próprio (`DV-nn`) e indica **de onde vem**: o ID original e o ficheiro.

| Origem | Ficheiro |
|---|---|
| `Q-nn` | `Documentation/Requirements.md`, §7.2 (questões em aberto da M1) |
| `D-Qnn` | `Documentation/plans/2026-12-05-analise-requisitos.md`, §4 (resposta proposta) |
| Sugestão Codex | Mesmo ficheiro, §4.1 (resposta dada na tentativa das branches `feat-*`) |
| `E-3` | Mesmo ficheiro, §2 |
| `FD-nn`, `DD-nn`, `OQ-n` (TP) | `.ai/sdd/specs/ticket-purchase/requirements.md` §5.2 e §9, `design.md` §6 |

## Como responder (comentários no GitHub)

As opiniões dão-se como **comentários no pull request "Decisões das dúvidas"** (link no grupo), para cada dúvida ter a sua conversa e todos poderem responder uns aos outros.

1. No PR, abre o separador **Files changed**. Se o `duvidas.md` aparecer formatado, carrega no ícone `<>` (*Display the source diff*) para ver as linhas.
2. Cada dúvida tem uma linha **Decisão** alterada no PR. Passa o rato por cima dessa linha, carrega no **+** azul e escreve a tua opinião, por exemplo: *"A, porque…"*.
3. Carrega em **Add single comment**, e não em *Start a review*: com *Start a review* o comentário fica pendente e só os outros o veem quando submeteres a revisão.
4. Para responder a alguém, usa **Reply** na mesma conversa. Para só concordar, basta reagir com 👍 ao comentário.
5. **Prazo:** todas as dúvidas até **domingo 6/12 às 23h**; comecem pela parte A (DV-01 a DV-06), que bloqueia o início. Quem não comentar até ao prazo concorda com a recomendação.
6. **Desempate:** se não houver maioria, decide o dono da funcionalidade mais afetada (coluna "Desempata").
7. Segunda de manhã, uma pessoa (sugestão: Miguel) escreve a decisão final no campo **Decisão** de cada dúvida, no mesmo PR, e marca cada conversa como **Resolve conversation**. O ruleset de `main` só deixa fazer merge com todas as conversas resolvidas e com uma aprovação dada depois do último push. As specs passam a citar `DV-nn`.

## Resumo

| ID | Pergunta | Origem | Bloqueia | Desempata | Parte |
|---|---|---|---|---|---|
| DV-01 | Tipos de bilhete e quando começam/acabam | Q-02, D-Q02, Codex, TP OQ-1 | `ticket-purchase`, `ticket-validation` | João | A |
| DV-02 | Que hora conta numa validação | Q-06, D-Q06, Codex | `ticket-validation` | João | A |
| DV-03 | Perturbações sobrepostas e desvios | Q-05, D-Q05, Codex | `disruptions` | Miguel | A |
| DV-04 | Como se calcula e mostra a ocupação | Q-03, D-Q03, Codex | `occupancy-usage`, `ticket-validation` | João | A |
| DV-05 | NFR-2 contra o princípio 10 (retries/circuit breaker) | E-3 | `ticket-validation` | João | A |
| DV-06 | Divisão em 9 funcionalidades e donos | `.ai/sdd/INDEX.md` | todas | — (maioria) | A |
| DV-07 | Conta obrigatória e pagamento simulado | Q-01, D-Q01 | `ticket-purchase`, `accounts-access` | Bruno | B |
| DV-08 | Canal e entrega das notificações | Q-04, D-Q04 | `notifications` | Miguel | B |
| DV-09 | Quem é notificado e por que alterações | Q-11, D-Q11 | `notifications`, `disruptions` | Miguel | B |
| DV-10 | Perfis de utilizador e detalhe da auditoria | Q-09, D-Q09 | `accounts-access`, `staff-management` | Bruno | B |
| DV-11 | Feriados e mudança de hora | Q-10, D-Q10 | `network-consultation` | David | B |
| DV-12 | Retenção de dados | Q-07, D-Q07, TP OQ-3 | todas (histórico) | David | B |
| DV-13 | Metas de desempenho e teste de carga | Q-08, Q-12, D-Q08 | `observability` | Gonçalo | B |
| DV-14 | Decisões pendentes da spec de compra | TP FD-01..03, FD-06..08, DD-01..07 | `ticket-purchase` | Bruno | B |
| DV-15 | Preço se o catálogo mudar a meio da compra | TP OQ-2 | `ticket-purchase` | Bruno | B |
| DV-16 | Limite de bilhetes por passageiro | TP OQ-4 | `ticket-purchase` | Bruno | B |
| DV-17 | Token de serviço entre backends | `backend/contracts/README.md` (por resolver) | `accounts-access`, `ticket-validation` | João | C |
| DV-18 | *Refresh tokens* | `backend/contracts/README.md` (por resolver) | `accounts-access`, web | Bruno | C |
| DV-19 | Quem implementa `consumeForValidation` | `backend/contracts/README.md` (por resolver); plano da equipa | `ticket-purchase`, `ticket-validation` | João | C |
| DV-20 | Autenticação do validador | contrato `auth-token.md` §7 | `ticket-validation`, `accounts-access` | João | C |

A OQ-5 de `ticket-purchase` (formato definitivo do login) fica resolvida pela spec de `accounts-access` e pelo contrato do token do Dia 0; não precisa de voto.

---

## Parte A — bloqueiam o início (responder primeiro)

`Requirements.md` §9.3 exige Q-02, Q-03, Q-05 e Q-06 fechadas antes da lógica de bilhética, ocupação, perturbações e validação.

### DV-01 — Tipos de bilhete e o seu ciclo de vida
**Origem:** Q-02 (`Requirements.md` §7.2) · D-Q02 (análise §4) · sugestão Codex (análise §4.1) · OQ-1 de `ticket-purchase`
**Pergunta:** que tipos de bilhete existem, quando é que um bilhete começa a valer, quando deixa de valer e quantas viagens dá?

| Opção | Descrição |
|---|---|
| **A** (proposta D-Q02) | 3 tipos: **viagem simples** (1 viagem), **passe diário** (24 h a partir da 1.ª validação, viagens ilimitadas), **passe mensal** (30 dias a partir da 1.ª validação). Estados `issued` → `active` → `exhausted`/`expired`. Sem transbordos, validação à saída, reembolsos nem transferências. O mesmo bilhete não é aceite duas vezes na mesma viagem (anti-passback). |
| **B** (sugestão Codex) | Todos os tipos valem **1h30** a partir da 1.ª validação; o simples dá 1 viagem, os outros viagens ilimitadas nessa janela. |

**Recomendação:** A. Coincide com os nomes e preços já escritos em `ticket-purchase` (FD-03) e com a demo; com B, os nomes "diário" e "mensal" deixam de fazer sentido.
**Bloqueia:** `ticket-purchase` (estados do bilhete), `ticket-validation` (regras de aceitação).
**Decisão (7/12):** **A**, com um acréscimo: quando um passe é ativado (1.ª validação) guarda-se `expires_at`, e o estado `expired` é calculado também quando se lê a carteira (FR-10), não só na validação. Assim a carteira nunca mostra como `active` um passe já caducado. FD-02 e FD-03 de `ticket-purchase` ficam como estão. Votos: Bruno, Miguel, David; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4817969633))

### DV-02 — Que hora conta numa validação
**Origem:** Q-06 · D-Q06 · sugestão Codex
**Pergunta:** quando o validador envia uma validação, que instante decide se o bilhete é válido?

| Opção | Descrição |
|---|---|
| **A** (proposta D-Q06) | Conta a **hora do servidor do Core**; a hora do validador fica só registada. Sem tolerância. |
| **B** (sugestão Codex) | Conta a **hora do validador**, se estiver a menos de **5 min** da hora de receção no Core; fora disso, recusa sem consumir o bilhete. |

Em ambas, o validador envia uma `Idempotency-Key` por tentativa, e repetir com a mesma chave devolve a decisão original (FR-14, NFR-2).
**Recomendação:** A, por ser mais simples e não precisar de mais um motivo de recusa. B só compensa se quiserem demonstrar validadores com relógio desfasado.
**Bloqueia:** `ticket-validation`.
**Decisão (7/12):** **A**: conta a hora do servidor do Core; a hora do validador fica só registada. Razão a mais: com B, um cliente podia antedatar o pedido até 5 min e usar um passe já expirado, e abria-se uma pequena janela de aceitação "offline", que o A-02 exclui. Votos: Bruno, Miguel, David; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818026925))

### DV-03 — Perturbações sobrepostas e desvios
**Origem:** Q-05 · D-Q05 · sugestão Codex
**Pergunta:** se uma viagem tem várias perturbações ao mesmo tempo, qual aparece ao passageiro? E o que guarda um desvio?

| Opção | Descrição |
|---|---|
| **A** (proposta D-Q05) | Precedência **cancelamento > desvio/encerramento > atraso**; atrasos sobrepostos → conta o maior. Sem cancelamentos parciais (a viagem inteira). O desvio guarda a lista de paragens substituídas. |
| **B** (A + sugestão Codex para desvios) | A mesma precedência, mas o desvio **mantém as mesmas paragens**, com uma descrição e uma diferença estimada em minutos; bilhetes já validados continuam válidos. |

**Recomendação:** B: é a mais simples para desvios e não muda nada nos bilhetes.
**Bloqueia:** `disruptions` (vista efetiva das viagens, FR-4/FR-8).
**Decisão (7/12):** **A, mais uma frase de B** (diferente da recomendação): precedência cancelamento > desvio/encerramento > atraso; atrasos sobrepostos → conta o maior; sem cancelamentos parciais. O desvio guarda a **lista das paragens não servidas**, sem percurso calculado. Bilhetes já validados continuam válidos. Razões: o §9.2 do `Requirements.md` diz que o desvio "identifica paragens substituídas", e a DV-09 notifica quem subscreveu uma paragem afetada, o que só faz sentido se o desvio afetar paragens. Votos: Bruno, Miguel, David; João e Gonçalo sem resposta. (3 votos contra os 2 sem resposta, que contavam como B) ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818039629))

### DV-04 — Ocupação
**Origem:** Q-03 · D-Q03 · sugestão Codex
**Pergunta:** como se calcula a ocupação de uma viagem e o que vê o passageiro?

| Opção | Descrição |
|---|---|
| **A** (proposta D-Q03) | Ocupação = n.º de validações aceites na viagem, contra uma capacidade fixa. O pessoal vê números; o passageiro vê um nível: **baixa** (< 50%), **média** (50–85%), **alta** (> 85%). |
| **B** (sugestão Codex) | Mesmo cálculo, mas **todos veem a contagem exata**. |

Em ambas: sem registo de saídas (só sobe), e o contador sobe na mesma transação que regista a validação, por isso um retry nunca conta duas vezes.
**Recomendação:** A, porque o FR-17 diz "ao pessoal e, **quando apropriado**, aos passageiros" e um nível responde a isso. B é mais simples, se preferirem.
**Bloqueia:** `occupancy-usage`; o contador em si é escrito por `ticket-validation`.
**Decisão (7/12):** **A**: o pessoal vê números; o passageiro vê o nível (baixa/média/alta). Razão a mais: sem registo de saídas, o contador só sobe; um número exato mostrado ao passageiro sugere uma precisão que não existe (A-03: a ocupação é uma estimativa). Votos: Bruno, Miguel, David; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818047057))

### DV-05 — NFR-2 contra o princípio 10 do steering
**Origem:** E-3 (análise §2)
**Pergunta:** o princípio 10 (`.ai/steering/principles.md`) manda usar *retries* com *backoff* e *circuit breaker* em chamadas síncronas. O NFR-2 (entregue na M1) diz que o validation-service **não repete** a chamada ao Core e que o **primeiro pedido depois de o Core recuperar** tem de ser aceite, o que um *circuit breaker* aberto impediria. Qual prevalece?

| Opção | Descrição |
|---|---|
| **A** | Prevalece o NFR-2: uma tentativa, prazo de 3 s, sem *circuit breaker*; quem repete é o cliente de validação, com a mesma chave. Regista-se um ADR curto e acrescenta-se ao princípio 10 "salvo onde um NFR defina outra política". |
| **B** | Mudar o NFR-2. Não recomendado: é o documento entregue. |

**Recomendação:** A (já é a regra em `AGENTS.md`).
**Bloqueia:** `ticket-validation`.
**Decisão (7/12):** **A**: prevalece o NFR-2. A ordem das fontes de verdade já põe o `Requirements.md` acima do *steering*; o ADR-0001 regista a exceção e acrescenta-se a referência ao princípio 10. Votos: Bruno, Miguel, David; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818052645))

### DV-06 — Divisão em funcionalidades e donos
**Origem:** `.ai/sdd/INDEX.md` (tabela "Funcionalidades") e `2026-12-05-plano-equipa.md` ("Funcionalidades e donos")
**Pergunta:** aceitam as 9 funcionalidades e os donos sugeridos?

| Pessoa | Funcionalidades sugeridas |
|---|---|
| Gonçalo | plataforma (CI, VMs, produção) + `observability` |
| David | `network-consultation` + `staff-management` |
| Bruno | `accounts-access` + `ticket-purchase` |
| João | `ticket-validation` + `occupancy-usage` |
| Miguel | `disruptions` + `notifications` |

**Recomendação:** aceitar; quem quiser trocar diz com quem.
**Decisão (7/12):** **Aceite**, com duas precisões: (1) cada dono faz **tudo** da sua funcionalidade: spec, backend, páginas web, testes e a secção do relatório; (2) o validador simulado (lacuna L-1, necessário para o vídeo) é do João, em `ticket-validation`. Votos: Bruno, Miguel, David; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818058301))

---

## Parte B — antes da spec da funcionalidade afetada

### DV-07 — Conta obrigatória e pagamento
**Origem:** Q-01 · D-Q01
**Pergunta:** comprar exige conta? O pagamento é real?
**Proposta (D-Q01):** a compra exige conta (pressuposto A-01); o pagamento é simulado e sempre aprovado, sem recolher dados financeiros (A-05). O próprio Q-01 sugere confirmar com o docente se houver expectativa diferente.
**Recomendação:** aceitar; já é o que a spec de `ticket-purchase` assume.
**Bloqueia:** `ticket-purchase`, `accounts-access`.
**Decisão (7/12):** **Aceite**: a compra exige conta (A-01) e o pagamento é simulado e sempre aprovado (A-05). Não se confirma com o docente: o pressuposto foi entregue na M1 sem objeções e já está justificado em A-01 e A-05. Bruno e Miguel (comentários), David 👍; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818066821))

### DV-08 — Canal e entrega das notificações
**Origem:** Q-04 · D-Q04
**Pergunta:** por onde chegam as notificações e o que conta como "entregue"?
**Proposta (D-Q04):** uma **caixa de notificações na web**, guardada no notification-service (`GET /notifications`). Preferências: ligar/desligar por subscrição; sem *quiet hours* nem urgência. Entregue = notificação gravada; reentregar o mesmo evento não cria outra. Email (ex.: Mailpit) só como extra.
**Recomendação:** aceitar: demonstra-se sem serviços externos.
**Bloqueia:** `notifications`.
**Decisão (7/12):** **Aceite, com outras preferências**: caixa de notificações na web; entregue = notificação gravada; reentregar o mesmo evento não cria outra; email só como extra. Em vez de ligar/desligar por subscrição, cada passageiro tem **4 preferências globais**, uma por tipo de perturbação: atraso, cancelamento, desvio e encerramento (ligadas por omissão). Razão: o enunciado separa subscrições (a que linha, viagem ou paragem) de preferências de notificação; como só as perturbações notificam (DV-09), estes 4 tipos cobrem todos os casos. Bruno (proposta), Miguel (desempate, dono de `notifications`), David 👍; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818070462))

### DV-09 — Quem é notificado e por que alterações
**Origem:** Q-11 · D-Q11
**Pergunta:** que alterações geram notificações e quem as recebe?
**Proposta (D-Q11):** só **perturbações** geram notificações (eventos `disruption.registered`, `disruption.updated`, `disruption.ended`). Recebe quem subscreveu a viagem, a linha ou uma paragem afetada. Várias subscrições do mesmo passageiro para a mesma perturbação dão **uma** notificação. Sem notificações de horários, ocupação ou bilhetes.
**Recomendação:** aceitar. Notificar também mudanças de horário fica como extra, se `staff-management` acabar cedo.
**Bloqueia:** `notifications`, e o conteúdo do evento em `disruptions`.
**Decisão (7/12):** **Aceite**: só perturbações geram notificações. Notificar a expiração de bilhetes ou mudanças de horário fica só como extra. Bruno (comentário), Miguel e David 👍; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818076080))

### DV-10 — Perfis de utilizador e auditoria
**Origem:** Q-09 · D-Q09
**Pergunta:** há subperfis de pessoal? O que fica registado na auditoria?
**Proposta (D-Q09):** só dois papéis, `passenger` e `staff` (o *steering* fala em `operator`/`admin`, mas não há requisito para os distinguir). Cada operação de pessoal grava `actor_id`, `action`, `entity`, `entity_id`, `at` (UTC) e o estado novo em JSON numa tabela `audit_log` no Core.
**Recomendação:** aceitar.
**Bloqueia:** `accounts-access`, `staff-management`.
**Decisão (7/12):** **Aceite**. Bruno (comentário), Miguel e David 👍; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818076896))

### DV-11 — Feriados e mudança de hora
**Origem:** Q-10 · D-Q10
**Pergunta:** os horários têm variantes para feriados? Como se tratam as mudanças de hora?
**Proposta (D-Q10):** 3 variantes: `weekday`, `saturday`, `sunday`; **sem feriados**. Horas guardadas como hora local de Lisboa; os instantes das viagens são calculados com o fuso `Europe/Lisbon` e guardados em UTC.
**Recomendação:** aceitar.
**Bloqueia:** `network-consultation`.
**Decisão (7/12):** **Aceite, com regra para a mudança de hora e horários reais**: 3 variantes (`weekday`, `saturday`, `sunday`), sem feriados. O horário guarda-se em **hora local de Lisboa** (um horário diz "08:15" todo o ano; guardado em UTC, mudaria uma hora no verão) e o instante de cada viagem concreta calcula-se com `Europe/Lisbon` e guarda-se em UTC. Mudança de hora: uma hora que não existe (março) passa para a hora seguinte; uma hora que se repete (outubro) usa a primeira ocorrência, que é o comportamento por omissão das bibliotecas de fusos. O *seed* usa os **horários reais do Metrobus**; que linhas e paragens entram fica no contrato do modelo de rede (`backend/contracts/network-model.md`, David). Bruno (proposta da regra), Miguel (decisão); David e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818082068))

### DV-12 — Retenção de dados
**Origem:** Q-07 · D-Q07 · OQ-3 de `ticket-purchase`
**Pergunta:** durante quanto tempo se guardam os dados? Apaga-se alguma coisa?
**Proposta (D-Q07):** durante o projeto **não se apaga nada**: aquisições, validações (aceites e recusadas), chaves de idempotência e perturbações ficam como histórico; as perturbações terminam, não são apagadas. Dados pessoais mínimos: email e *hash* da password.
**Recomendação:** aceitar (os dados são fictícios).
**Bloqueia:** nada em concreto; simplifica FR-15, FR-22 e FR-23.
**Decisão (7/12):** **Aceite**. Bruno (comentário), Miguel e David 👍; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818083172))

### DV-13 — Metas de desempenho
**Origem:** Q-08 · Q-12 · D-Q08
**Pergunta:** fixam-se metas de latência ou carga?
**Proposta (D-Q08):** **sem metas numéricas** além do prazo de 3 s do NFR-2. Como evidência extra, um teste de carga curto (k6: 20 utilizadores virtuais durante 1 min, na consulta de horários), reportado sem meta de aprovação.
**Recomendação:** aceitar; o teste de carga só se sobrar tempo.
**Bloqueia:** nada no MVP.
**Decisão (7/12):** **Aceite**. O teste de carga é extra: o k6 já está no `tech-stack.md` como *Planned* (um script curto, corre com a imagem Docker). Se não houver tempo, fica de fora sem afetar mais nada. Votos: Bruno, Miguel, David; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818083356))

### DV-14 — Decisões pendentes da spec de compra (TASK-TP-01)
**Origem:** `.ai/sdd/specs/ticket-purchase/review.md` §1. FD-04 e FD-05 já foram aceites; faltam as seguintes.

| ID | Decisão proposta (resumo) | Onde está o texto completo |
|---|---|---|
| FD-01 | Cada compra emite exatamente um bilhete. | `requirements.md` §5.2 |
| FD-02 | Um bilhete novo fica `issued`. (Ajustar ao ciclo de vida de DV-01.) | `requirements.md` §5.2 |
| FD-03 | Catálogo inicial por migração: simples 200 cênt., diário 550 cênt., mensal 3000 cênt., EUR. (Depende de DV-01.) | `requirements.md` §5.2 |
| FD-06 | Pagamento simulado sempre aprovado, sem dados de pagamento. | `requirements.md` §5.2 |
| FD-07 | Um retry devolve a mesma resposta (`201`) com `Idempotency-Replayed: true`. | `requirements.md` §5.2 |
| FD-08 | `Idempotency-Key` com 8–128 caracteres `[A-Za-z0-9_-]`; a web gera um UUID por compra. | `requirements.md` §5.2 |
| DD-01 | Versão na linha do tipo + cópia das condições no bilhete. | `design.md` §6 |
| DD-02 | `404` (e não `403`) para um bilhete de outra conta. | `design.md` §6 |
| DD-03 | Guardar a resposta original para o retry. | `design.md` §6 |
| DD-04 | Migrações no arranque do Core (a rever antes do blue-green). | `design.md` §6 |
| DD-05 | Sem evento `ticket.purchased` por agora. | `design.md` §6 |
| DD-06 | Testes de integração com PostgreSQL real (`TEST_DATABASE_URL`). | `design.md` §6 |
| DD-07 | Validação de pedidos com `zod`. | `design.md` §6 |

**Recomendação:** aceitar todas; FD-02 e FD-03 ficam de acordo com o que se decidir em DV-01. Basta responder *"DV-14: ok"* ou indicar o ID de que discordam.
**Decisão (7/12):** **Aceites todas**; FD-02 e FD-03 ficam como estão, porque a DV-01 escolheu A. Nota à DD-04: com *blue-green*, as duas versões usam a mesma base de dados, por isso o que se revê é que as migrações sejam compatíveis com a versão anterior (*expand/contract*; ADR-0010 em `Documentation/adr/`). Bruno (comentário), Miguel 👍; João, Gonçalo e David sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818085678))

### DV-15 — Preço se o catálogo mudar a meio da compra
**Origem:** OQ-2 de `ticket-purchase` (`requirements.md` §9)
**Pergunta:** se o preço mudar entre a consulta e a compra, que preço se cobra? O cliente deve enviar o preço que viu?
**Proposta:** cobrar o preço em vigor no momento da compra; o cliente não envia preço. Só importa quando existir gestão do catálogo (`staff-management`, Could).
**Recomendação:** aceitar.
**Decisão (7/12):** **Aceite**. Bruno (comentário), Miguel e David 👍; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818086391))

### DV-16 — Limite de bilhetes por passageiro
**Origem:** OQ-4 de `ticket-purchase` (`requirements.md` §9)
**Pergunta:** há limite de bilhetes por passageiro?
**Proposta:** não; o enunciado não o refere.
**Recomendação:** aceitar.
**Decisão (7/12):** **Aceite**. Bruno (comentário), Miguel e David 👍; João e Gonçalo sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/15#discussion_r4818086575))

---

## Parte C — decisões de 9/12 (propostas a 8/12)

As DV-17, DV-18 e DV-19 foram propostas pelo Bruno a 8/12, sem consulta prévia à equipa, para não atrasar os contratos do Dia 0 (`auth-token.md` e `tickets.md`); a DV-20 ficou para o João decidir. A equipa confirmou as quatro no PR #24 a 9/12.

**Como responder (histórico: o prazo já passou e as quatro estão decididas):** igual às Partes A e B. Comentário na linha **Decisão** de cada dúvida no PR destas decisões, ou 👍 num comentário com que concordem. Prazo: **quarta 9/12 às 12h**. Quem não comentou concorda com a decisão provisória. Sem maioria, desempata quem está na coluna "Desempata" do resumo.

### DV-17 — Token de serviço entre backends
**Origem:** `backend/contracts/README.md` ("Por resolver" do `auth-token.md`).
**Pergunta:** `conventions.md` dizia que os serviços internos aceitam chamadas **vindas do** `core-api` com um token de serviço, mas o plano da equipa tem o `validation-service` a chamar o Core (`POST /v1/internal/validations`). Em que sentido existe o token de serviço e como funciona?

| Opção | Descrição |
|---|---|
| **A** (escolhida) | Só no sentido `validation-service` → `core-api`, nas rotas `/v1/internal/*`. Segredo partilhado `SERVICE_TOKEN` no ambiente dos dois serviços, enviado como `Authorization: Bearer` e comparado em tempo constante. Corrige-se a frase das convenções. |
| B | Mesmo sentido, mas com um JWT de serviço assinado com um segredo próprio e a claim `role = "service"`; o mesmo *middleware* valida os dois tipos de token. |
| C | Nos dois sentidos, como diziam as convenções mais o do plano. |

**Razão da escolha:** é a única chamada HTTP entre backends (as notificações usam o RabbitMQ), e um segredo partilhado é o mais simples de implementar e testar. Um JWT de serviço só compensa com vários serviços chamadores ou com expiração, o que não existe.
**Bloqueia:** `accounts-access` (`requireServiceToken`), `ticket-validation` (chamada ao Core).
**Decisão (9/12):** **A**. Aplicada em `backend/contracts/auth-token.md` §5 e em `.ai/steering/conventions.md`. Acréscimo do Gonçalo, já previsto no contrato: a rota interna fica fora do proxy público e testa-se que um token de utilizador é recusado nela. Gonçalo e João (comentários), Miguel concorda; David sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/24#discussion_r4846678102))

### DV-18 — *Refresh tokens*
**Origem:** `backend/contracts/README.md` ("Por resolver" do `auth-token.md`).
**Pergunta:** as convenções falavam em *refresh tokens* rotativos; o plano da equipa e a FD-04 de `ticket-purchase` só têm o token de 15 minutos. Entram na entrega?

| Opção | Descrição |
|---|---|
| **A** (escolhida) | Não entram. Só o token de acesso de 15 minutos; quando expira, o utilizador volta a entrar. Sair da sessão é a web esquecer o token. Corrige-se a frase das convenções e regista-se a limitação no relatório. |
| B | Entram, rotativos: tabela `refresh_tokens`, `POST /v1/auth/refresh`, rotação a cada uso e deteção de reutilização. Mais uma a duas tarefas em `accounts-access`. |

**Razão da escolha:** nenhum requisito pede sessões longas, e faltam 3 dias. B acrescenta uma tabela, um *endpoint* e testes de segurança sem mudar nenhum fluxo da secção 9.1.
**Bloqueia:** `accounts-access`, páginas Entrar/Registar da web.
**Decisão (9/12):** **A**. Aplicada em `backend/contracts/auth-token.md` §2 e em `.ai/steering/conventions.md`. Acréscimo do Gonçalo: o prazo de 15 minutos e o novo login depois de expirar ficam explícitos na interface e no relatório. Gonçalo e João (comentários), Miguel concorda; David sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/24#discussion_r4846685894))

### DV-19 — Quem implementa `consumeForValidation`
**Origem:** `backend/contracts/README.md` ("Por resolver" do `tickets.md`); plano da equipa, secção `ticket-purchase` ("decidir na spec de `ticket-validation`").
**Pergunta:** a função `ticketsService.consumeForValidation(tx, ticketId, at)`, que muda o estado do bilhete numa validação, é implementada em `ticket-purchase` ou em `ticket-validation`?

| Opção | Descrição |
|---|---|
| **A** (escolhida) | Em `ticket-purchase` (Bruno), no módulo `tickets`, que é o dono da tabela: REQ-TP-13 e TASK-TP-16 novos. `ticket-validation` (João) chama-a dentro da sua transação e fica com o anti-passback e a idempotência por operação. |
| B | Em `ticket-validation` (João), como tarefa dessa spec. O João passa a escrever numa tabela que não é da sua funcionalidade. |

**Razão da escolha:** só o dono de uma tabela escreve nela (convenções: um módulo não importa o *repository* de outro), e as regras do ciclo de vida (DV-01) já estão na spec de `ticket-purchase`. O João fica com menos uma tarefa.
**Bloqueia:** `ticket-purchase`, `ticket-validation`.
**Decisão (9/12):** **A**. Aplicada em `backend/contracts/tickets.md` §3 e na spec de `ticket-purchase` (REQ-TP-13, FD-10, TASK-TP-16). O João confirmou: chama a função dentro da transação do Core, depois do anti-passback por viagem e da idempotência por `Idempotency-Key`, que ficam em `ticket-validation`. Gonçalo e João (comentários), Miguel concorda; David sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/24#discussion_r4846708485))

### DV-20 — Autenticação do validador
**Origem:** contrato `backend/contracts/auth-token.md` §7.
**Pergunta:** o `POST /api/v1/validations` do `validation-service` consome bilhetes. As convenções recusam rotas sem papel nem `publicRoute()`. Quem pode chamar esta rota?

| Opção | Descrição |
|---|---|
| **A** (escolhida) | Só com um token `staff`: o validador simulado (página "Validador") é usado com uma conta de pessoal. O `validation-service` passa a validar o token de utilizador (precisa de `AUTH_JWT_SECRET`). |
| B | Rota pública (`publicRoute()`), identificando o validador só pelo `validatorId` do corpo. Mais simples, mas qualquer pessoa pode consumir bilhetes de outros se souber o `ticketId`. |

**Recomendação:** A, pelo NFR-5 (autorizar no backend). Não precisa de um papel novo (DV-10).
**Bloqueia:** `ticket-validation`, `accounts-access` (variáveis do `validation-service`).
**Decisão (9/12):** **A**, decidida pelo João (dono de `ticket-validation`): `POST /api/v1/validations` exige `requireRole('staff')`; a página web do validador entra com uma conta de pessoal, e o `validation-service` tem `AUTH_JWT_SECRET` além de `SERVICE_TOKEN`. Os testes cobrem `401` (sem token ou inválido) e `403` (papel `passenger`). Aplicada em `backend/contracts/auth-token.md` §6 e §7. Gonçalo concorda, Miguel concorda; David sem resposta. ([discussão](https://github.com/BrunoX1201/MetroIsJustABus/pull/24#discussion_r4846732806))
