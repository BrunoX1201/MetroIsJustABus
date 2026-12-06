# Próximos passos: do PR dos planos ao início do trabalho

Plano curto do que falta antes de cada pessoa começar a sua primeira funcionalidade, e dos primeiros passos depois disso. As decisões fazem-se **por chat**, sem reunião (ver `duvidas.md`). O calendário completo está em `2026-12-05-plano-equipa.md`.

## 1. Antes de começar (domingo 6/12)

| # | O quê | Quem | Pronto quando | Depende de |
|---|---|---|---|---|
| 1 | Push do branch `docs/plans-sdd-features` e PR para `main` com os planos, o `INDEX.md`, os modelos e o `AGENTS.md`. | Miguel | PR aberto, aprovado por outro membro e com merge. | — |
| 2 | Enviar `duvidas.md` para o grupo e pedir respostas: parte A até dom 23h, parte B até seg 12h. | Miguel | Mensagem enviada com o link para o ficheiro. | 1 (ou enviar já o link do branch) |
| 3 | Cada pessoa responde no chat com o ID e a opção (*"DV-01: A"*). Quem concordar com a recomendação basta escrever *"ok"*. | Todos | Uma resposta de cada um a DV-01..DV-06. | 2 |
| 4 | Registar as decisões finais em `duvidas.md` (campo **Decisão**) e fazer PR. | Miguel | Parte A decidida em `main`. | 3 |
| 5 | Plataforma: `backend/shared` (`@metro/shared`) e CI com PostgreSQL e RabbitMQ (tarefas P-F1 e P-F2 do plano da equipa). | Gonçalo | Um backend importa `@metro/shared`; um teste de integração `SELECT 1` passa no CI. | — |
| 6 | Verificar a VM de produção: existe? RAM livre? Docker? Se não existir, pedi-la ao DEI Helpdesk. Fase 0 do plano de deployment. | Gonçalo | RAM registada no plano de deployment; decisão entre blue-green e recriação com rollback. | — |
| 7 | Contratos do Dia 0 em `backend/contracts/`. | Bruno: token e tabela `tickets` · David: modelo de rede e *seed* · Miguel: evento de perturbação | Os 4 contratos em `main`, revistos por quem os consome (tabela "Dependências" do plano da equipa). | 4 (a tabela `tickets` depende de DV-01; o evento depende de DV-03 e DV-09) |
| 8 | ADR curto sobre o NFR-2 contra o princípio 10, mais uma linha de exceção em `.ai/steering/principles.md`. | João | ADR em `Documentation/adr/` com merge. | DV-05 decidida |
| 9 | Marcar o horário da defesa no Inforestudante. | Quem tiver acesso primeiro | Horário marcado e partilhado no grupo. | — |

Os passos 1–4 e 5–6 correm em paralelo. O 7 é o único que espera pelas decisões.

## 2. Primeiros passos depois (segunda 7/12)

Cada pessoa abre a sua **primeira funcionalidade** com o guia `2026-12-05-fluxo-spec-agente.md`: um branch `docs/<funcionalidade>-spec` e os **prompts 1, 2 e 3**, trocando `{FUNCIONALIDADE}` pelo nome da pasta.

| Pessoa | Primeira coisa | Primeira funcionalidade (prompts 1–3) | Meta para segunda |
|---|---|---|---|
| Gonçalo | Acabar P-F1/P-F2 de manhã (os outros dependem disto) | `observability` (pode esperar por terça) | Plataforma em `main`; VM de produção preparada (fases 1–2) |
| David | Contrato do modelo de rede e *seed* | `network-consultation` | Spec aprovada até às 13h; plataforma do Core e *seed* em `main` ao fim do dia |
| Bruno | Registar a DV-14 no `review.md` de `ticket-purchase` (TASK-TP-01) | `accounts-access` | Spec aprovada até às 13h; auth partilhada (`requireRole`, `signTestToken`) em `main` ao fim do dia |
| João | ADR do NFR-2 | `ticket-validation` | Spec aprovada até às 13h; testes vermelhos à tarde (prompt 4) |
| Miguel | Fechar `duvidas.md` e o contrato do evento | `disruptions` | Spec aprovada até às 13h; testes vermelhos à tarde (prompt 4) |

Na segunda à tarde, cada um passa ao **prompt 4** (testes primeiro) e ao **prompt 5** (uma tarefa de cada vez). As fundações (`accounts-access`, `network-consultation` e a plataforma) têm prioridade de revisão, porque os outros dependem delas.

## 3. O que pode correr mal nesta fase

| Risco | O que fazer |
|---|---|
| Ninguém responde às dúvidas a tempo | Fica a recomendação (regra do prazo em `duvidas.md`). Avisar no grupo às 21h. |
| A plataforma (passo 5) atrasa | `accounts-access` e `network-consultation` escrevem a spec na mesma (só documentação) e começam o código em cima de `main` assim que entrar. |
| A VM de produção não existe | Pedir hoje ao DEI Helpdesk; entretanto o pipeline vai até `deploy-development`. |
