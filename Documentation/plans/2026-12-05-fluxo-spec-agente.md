# Fluxo de trabalho: funcionalidade → spec (5 ficheiros) → agente → PR

**Revisto a 2026-12-06.** A versão anterior propunha uma `spec.md` curta por tarefa. Isso não cumpre as práticas: o PL6 exige `requirements.md`, `design.md`, `tasks.md` e `review.md` por funcionalidade, e o PL7 acrescenta `validation.md`. Este guia segue agora o PL5–PL7 e o livro de Fontoura (secção 3.1).

Cada membro segue este guia **por funcionalidade** de `.ai/sdd/INDEX.md`. Não há uma pasta por requisito: cada funcionalidade agrupa vários FR/NFR, e cada ficheiro diz no cabeçalho quais cobre. O exemplo de referência é `.ai/sdd/specs/ticket-purchase/`, e os modelos estão em `.ai/sdd/templates/`.

## Resumo: o que cada ficheiro tem e de onde vem

| Ficheiro | Prática | Conteúdo obrigatório | Checkpoint do professor |
|---|---|---|---|
| `requirements.md` | PL6, Partes 1–2 | Descrição/user story; passagens do enunciado (com página); atores, entradas, saídas, dependências; ambiguidades; pressupostos e decisões **separados** do que o enunciado diz; requisitos `REQ-{SIGLA}-nn` com classe (E/I/A/D/FD) e prioridade; cenários de aceitação verificáveis; questões em aberto | "A equipa consegue explicar as fronteiras e apontar a fonte de cada requisito?" |
| `design.md` | PL6, Parte 3 | Componentes e responsabilidades; entidades e dados; interfaces com **tipo de interação e falhas**; diagrama simples; decisões `DD-nn` com alternativas; falhas, segurança e consistência | "Cada elemento de design serve um requisito ou uma decisão justificada?" |
| `tasks.md` | PL6, Parte 4 | `TASK-{SIGLA}-nn` com descrição concreta, rastreabilidade a REQ/AC, área do repositório, dependências e ordem, **condição de conclusão verificável**; tarefas de implementação **e** de validação; tarefas bloqueadas identificadas | "Um agente consegue começar só com isto, e a equipa sabe verificar cada tarefa?" |
| `review.md` | PL6, Parte 5 | Findings da revisão por IA, **verificados**, com decisão aceitar/rejeitar/adiar (mínimo 2 substantivos); matriz de rastreabilidade (fonte → REQ → design → TASK → AC); desafio de testabilidade (3 cenários para um REQ); registo curto de uso de IA | Traceabilidade completa; requisitos testáveis |
| `validation.md` | PL7, Partes 1–5 | Cenário(s) escolhido(s); tabela REQ/AC → tarefa → código → teste → resultado; comando e resultado **inicial** (falha por asserção) e **final**; uso de IA e decisão humana; limitações | "Cada afirmação de conclusão tem código revisto e evidência executada?" |

**Mínimo do PL7 por funcionalidade:** pelo menos um cenário de aceitação **completo** (pré-condições, entradas, resultado observável e efeitos laterais), com testes executáveis que usam o código real (não só *mocks*) e código revisto por outra pessoa. Para a entrega final, todos os AC das funcionalidades **Must** têm de passar.

## Tempo indicativo por funcionalidade

| Fase | Tempo | Quem |
|---|---|---|
| `requirements.md` (rascunho por IA + revisão) | 45–60 min | dono |
| `design.md` + `tasks.md` | 45–60 min | dono |
| `review.md` (revisão por IA + decidir findings + matriz + desafio) | 30–45 min | dono; o revisor confirma as FD/DD |
| Testes vermelhos + implementação + `validation.md` | 3–6 h, em PRs pequenos | dono + agente |

## Passos

**Antes de começar:** preenche a tabela "Variáveis a substituir" (secção Prompts, mais abaixo) com os valores da tua funcionalidade. Os passos e os prompts usam essas variáveis entre chavetas, como `{FUNCIONALIDADE}` e `{SIGLA}`.

### A. Especificar (PL6) — um PR só de documentação

1. **Branch:** `git switch main && git pull && git switch -c docs/{FUNCIONALIDADE}-spec` (ex.: `docs/ticket-validation-spec`).
2. **Parte 1, análise (15 min, humano):** lê, para a tua funcionalidade, as linhas de `Documentation/Requirements.md` (secção 4, 5 e o fluxo da 9.1), as decisões D-Qxx da análise e o contrato do Dia 0 que te toca (`2026-12-05-plano-equipa.md`). Escreve 3–5 linhas: a *user story*, o que fica de fora e que outras pastas te fornecem dados.
3. **Parte 2, `requirements.md`:** prompt A. Revê cada linha: tem fonte (S-x ou FR/D-Qxx)? É uma regra inventada? Cada AC tem resultado observável? Se uma decisão faltar, **não inventes**: põe em "Questões em aberto" e pergunta no grupo.
4. **Partes 3–4, `design.md` e `tasks.md`:** prompt B. Corta componentes que não sirvam um REQ. Confirma que há tarefas de validação (testes dos AC) e não só de implementação.
5. **Parte 5, `review.md`:** prompt C, numa **sessão nova** do agente (a revisão não deve vir do mesmo contexto que escreveu a spec). Decide cada finding tu próprio e escreve a justificação. Completa a matriz e o desafio de testabilidade.
6. **Commit e PR** (`docs(spec): {FUNCIONALIDADE} requirements, design, tasks and review`). O revisor confirma as decisões FD/DD em `review.md` e aprova. Atualiza o estado em `.ai/sdd/INDEX.md`.

Para poupar tempo, os passos 3–5 podem ser feitos de seguida, mas a revisão humana de cada ficheiro não se salta: é ela que o professor avalia.

### B. Implementar e validar (PL7) — PRs pequenos de código

7. **Branch:** `feature/{FUNCIONALIDADE}-<descrição-curta-da-tarefa>` (ex.: `feature/ticket-validation-core-decision`).
8. **Parte 1:** escolhe o cenário do alvo mínimo em `tasks.md`; cria `validation.md` a partir do modelo, com o cenário e espaço para comandos.
9. **Parte 2, testes primeiro:** prompt D. Revê as asserções contra os AC. Corre-os e **regista o comando e a falha inicial** em `validation.md`. Distingue falha por asserção (serve de baseline) de erro de import/ambiente (não serve).
10. **Parte 3, implementar por incrementos:** prompt E, uma tarefa de cada vez. Inspeciona o diff, corre os testes depois de cada alteração.
11. **Parte 4, validar e diagnosticar:** `npm run lint && npm run typecheck && npm test && npm run build`. Para cada falha, classifica a causa antes de corrigir: código, teste, especificação ou ambiente. **Nunca** enfraquecer um AC nem apagar uma asserção válida para passar (princípio 20).
12. **Parte 5, evidência:** completa `validation.md` (comandos exatos, resultados reais, limitações). Uma linha em `Documentation/evidence/ai-sessions.csv` por sessão. Se o agente falhou a mesma tarefa duas vezes, cria também `Documentation/evidence/sessions/AAAA-MM-DD-<tema>.md` (princípio 23).
13. **PR** com o *template* (secções "O quê e porquê", "Verificação", "Uso de IA"); commits de agente com o *trailer* `Agent-Session: <id>`. O par revê contra a spec, não só o código. Quem não é o autor faz o merge quando o pipeline estiver verde.

## Prompts

Os prompts têm **variáveis entre chavetas** (ex.: `{FUNCIONALIDADE}`). Antes de colar um prompt no agente, substitui cada variável pelo valor da tua funcionalidade, incluindo as chavetas. Todos os prompts correm na raiz do repositório.

### Variáveis a substituir

Preenche esta tabela uma vez por funcionalidade e reutiliza os valores em todos os prompts. A coluna "Exemplo" usa a funcionalidade `ticket-validation` do João.

| Variável | O que é | Onde encontrar o valor | Exemplo | Usada nos prompts |
|---|---|---|---|---|
| `{FUNCIONALIDADE}` | Nome da pasta da funcionalidade: identifica a spec em `.ai/sdd/specs/{FUNCIONALIDADE}/`. | `.ai/sdd/INDEX.md`, tabela "Funcionalidades", coluna **Pasta**. | `ticket-validation` | A, B, C, D, E |
| `{SIGLA}` | Prefixo de 2–3 letras dos IDs **dentro** da spec, para não haver dois `REQ-01` iguais em pastas diferentes. Os requisitos ficam `REQ-{SIGLA}-01` e as tarefas `TASK-{SIGLA}-01`. | `.ai/sdd/INDEX.md`, coluna **Sigla**. | `VAL` (logo `REQ-VAL-01`, `TASK-VAL-01`) | A, B |
| `{REQUISITOS}` | Os requisitos **do projeto** (do documento entregue na M1) que esta funcionalidade cobre. | `.ai/sdd/INDEX.md`, coluna **Requisitos do projeto cobertos**. O texto de cada um está em `Documentation/Requirements.md`, secções 4 e 5. | `FR-12, FR-13, FR-14, NFR-2, NFR-4` | A |
| `{DESCRICAO}` | 3–5 linhas escritas **por ti** na Parte 1 (passo 2): a *user story*, o que fica de fora e de que outras funcionalidades dependes. É o *input* humano do prompt; quanto melhor, melhor a spec. | Escreves tu. Ajudam: a linha da funcionalidade em `.ai/sdd/INDEX.md`, o "Ponto de partida" da funcionalidade em `2026-12-05-plano-equipa.md` e o fluxo correspondente em `Documentation/Requirements.md` §9.1. | "Como validador, quero submeter a utilização de um bilhete numa viagem e receber aceite/recusado com motivo; um retry com a mesma chave devolve a decisão original. Fora: ocupação (occupancy-usage). Depende de: tabela tickets (ticket-purchase) e viagens (network-consultation)." | A |
| `{REQ_DESAFIO}` | Um requisito da tua spec usado no desafio de testabilidade do PL6 (Parte 5, passo 4). | `requirements.md` da tua pasta, §6. Escolhe o que tiver mais regras ou casos-limite. | `REQ-VAL-04` | C |
| `{ACS}` | Os cenários de aceitação a transformar em testes nesta sessão. | `tasks.md` da tua pasta, linha "**Alvo mínimo**" (primeiro); depois os restantes AC de `requirements.md` §7. | `AC-01, AC-02, AC-06` | D |
| `{TAREFA}` | A tarefa a implementar nesta sessão (uma de cada vez). | `tasks.md` da tua pasta, tabela "Lista", coluna **ID**, pela ordem de "Ordem e dependências". | `TASK-VAL-05` | D, E |
| `{REQ_AC_DA_TAREFA}` | Os requisitos e AC que essa tarefa cobre. | `tasks.md`, mesma linha da tarefa, coluna **Requisitos / AC**. | `REQ-VAL-02, REQ-VAL-03; AC-02, AC-03` | E |
| `{SERVICO}` | O backend onde ficam os testes e o código da tarefa. | `design.md` da tua pasta, §2 (Componentes). É uma de: `core-api`, `validation-service`, `notification-service`. | `core-api` | D |

### Glossário dos IDs usados nas specs

| ID | Significado | Onde é definido |
|---|---|---|
| `FR-n`, `NFR-n` | Requisito funcional / não funcional **do projeto** | `Documentation/Requirements.md` |
| `D-Qnn` | Decisão proposta para uma questão em aberto do projeto | `Documentation/plans/2026-12-05-analise-requisitos.md` §4 |
| `S-n` | Passagem citada do enunciado | `requirements.md` §2 da pasta |
| `REQ-{SIGLA}-nn` | Requisito da funcionalidade (deriva de FR/NFR) | `requirements.md` §6 |
| `AC-nn` | Cenário de aceitação (Dado / Quando / Então) | `requirements.md` §7 |
| `FD-nn` | Decisão funcional desta funcionalidade | `requirements.md` §5.2 |
| `OQ-n` | Questão em aberto desta funcionalidade | `requirements.md` §9 |
| `DD-nn` | Decisão de desenho | `design.md` §6 |
| `TASK-{SIGLA}-nn` | Tarefa de implementação ou validação | `tasks.md` |
| `R-nn` | Finding da revisão | `review.md` §1 |

Os `AC`, `FD`, `DD`, `OQ` e `R` recomeçam em cada pasta; só os `REQ` e `TASK` levam a sigla.

### Prompt A — `requirements.md`

Variáveis: `{FUNCIONALIDADE}`, `{SIGLA}`, `{REQUISITOS}`, `{DESCRICAO}`.

```
Lê AGENTS.md, .ai/steering/*.md, Documentation/Requirements.md (secções 4, 5, 7, 8 e 9),
Documentation/plans/2026-12-05-analise-requisitos.md (decisões D-Qxx e sugestões da secção 4.1),
.ai/sdd/INDEX.md (linha {FUNCIONALIDADE}) e .ai/sdd/specs/ticket-purchase/requirements.md como exemplo de estilo.
Funcionalidade: {FUNCIONALIDADE}, sigla {SIGLA}, requisitos do projeto {REQUISITOS}.
Descrição da equipa: {DESCRICAO}
Escreve .ai/sdd/specs/{FUNCIONALIDADE}/requirements.md seguindo .ai/sdd/templates/requirements.md, com os
requisitos numerados REQ-{SIGLA}-01, REQ-{SIGLA}-02, …
Regras: cita o enunciado v1.1 com página para cada passagem usada; classifica cada requisito (E/I/A/D/FD);
não inventes regras de negócio — o que o enunciado, os requisitos e as D-Qxx não decidem vai para
"Questões em aberto" ou para uma FD marcada como proposta; cada AC tem de ser verificável por um teste
automático com resultado observável (código HTTP, corpo, contagem na BD, evento publicado); inclui os
testes de aceitação previstos na secção 9.1 para este fluxo e pelo menos um cenário de falha.
Não escrevas código.
```

<details>
<summary>Exemplo preenchido (ticket-validation)</summary>

```
Lê AGENTS.md, .ai/steering/*.md, Documentation/Requirements.md (secções 4, 5, 7, 8 e 9),
Documentation/plans/2026-12-05-analise-requisitos.md (decisões D-Qxx e sugestões da secção 4.1),
.ai/sdd/INDEX.md (linha ticket-validation) e .ai/sdd/specs/ticket-purchase/requirements.md como exemplo de estilo.
Funcionalidade: ticket-validation, sigla VAL, requisitos do projeto FR-12, FR-13, FR-14, NFR-2, NFR-4.
Descrição da equipa: Como validador, quero submeter a utilização de um bilhete numa viagem e receber
aceite/recusado com motivo; um retry com a mesma chave devolve a decisão original. Fora: ocupação
(occupancy-usage). Depende de: tabela tickets (ticket-purchase) e viagens (network-consultation).
Escreve .ai/sdd/specs/ticket-validation/requirements.md seguindo .ai/sdd/templates/requirements.md, com os
requisitos numerados REQ-VAL-01, REQ-VAL-02, …
(… resto igual …)
```

</details>

### Prompt B — `design.md` e `tasks.md`

Variáveis: `{FUNCIONALIDADE}`, `{SIGLA}`.

```
Lê .ai/sdd/specs/{FUNCIONALIDADE}/requirements.md (revisto), .ai/steering/*.md, os contratos existentes em
backend/contracts/ e o código atual dos serviços envolvidos. Usa .ai/sdd/specs/ticket-purchase/design.md e
tasks.md como exemplo.
Escreve .ai/sdd/specs/{FUNCIONALIDADE}/design.md (modelo .ai/sdd/templates/design.md): componentes, dados,
interfaces com o tipo de interação e os casos de falha, um diagrama de sequência Mermaid se ajudar, decisões DD
com alternativas, falhas/segurança/consistência e estratégia de verificação. Respeita a arquitetura existente
(Express, node:test, uma BD por serviço) e não acrescentes componentes que nenhum REQ peça.
Depois escreve .ai/sdd/specs/{FUNCIONALIDADE}/tasks.md (modelo .ai/sdd/templates/tasks.md): IDs TASK-{SIGLA}-01,
TASK-{SIGLA}-02, …, rastreabilidade a REQ/AC, área do repositório, dependências, condição de conclusão
verificável por comando; tarefas de teste antes das de implementação; tarefas bloqueadas por questões em
aberto identificadas como tal.
Não escrevas código.
```

### Prompt C — `review.md` (sessão nova)

Variáveis: `{FUNCIONALIDADE}`, `{REQ_DESAFIO}`.

```
És revisor da especificação em .ai/sdd/specs/{FUNCIONALIDADE}/ (requirements.md, design.md, tasks.md).
Compara com o enunciado v1.1 (Automated_Software_Development_Project_Complete.v1.1.pdf), Documentation/Requirements.md
e .ai/steering/*.md. Identifica: requisitos sem fonte no enunciado nem decisão justificada; requisitos ambíguos,
incompletos ou não testáveis; cenários de aceitação e falhas em falta; inconsistências entre requisitos, design
e tarefas; decisões de desenho que violam restrições do projeto ou acrescentam complexidade injustificada.
Para cada finding dá a evidência (ficheiro e linha). Depois deriva três cenários de teste de aceitação para
{REQ_DESAFIO} sem introduzir regras de negócio novas e assinala se algum resultado não é determinável.
Não alteres os ficheiros: escreve só a lista de findings e os três cenários.
```

A equipa copia para `review.md` os findings que verificou, com a decisão e a justificação dela, e acrescenta findings humanos se os tiver.

### Prompt D — testes primeiro (PL7, Parte 2)

Variáveis: `{FUNCIONALIDADE}`, `{ACS}`, `{TAREFA}`, `{SERVICO}`.

```
Deriva testes executáveis para {ACS} de .ai/sdd/specs/{FUNCIONALIDADE}/requirements.md, usando o design.md e
tasks.md ({TAREFA}) da mesma pasta, .ai/steering/conventions.md e os testes existentes em
backend/{SERVICO}/src/*.test.ts como exemplo (node:test via tsx).
Um teste por AC, nome "should … when … (AC-xx)", com o ID do AC no fim. Usa a BD PostgreSQL real de teste;
duplos só na fronteira de dependências externas. Não inventes regras; assinala resultados esperados pouco claros.
Propõe os testes para revisão humana antes de qualquer implementação. Depois de aprovados, corre-os e mostra
o comando exato e o resultado: têm de falhar por asserção, não por erro de import ou de ambiente.
```

### Prompt E — implementação incremental (PL7, Parte 3)

Variáveis: `{FUNCIONALIDADE}`, `{TAREFA}`, `{REQ_AC_DA_TAREFA}`.

```
Implementa {TAREFA} ({REQ_AC_DA_TAREFA}) neste repositório, usando .ai/sdd/specs/{FUNCIONALIDADE}/
(requirements, design, tasks), .ai/steering/ e os testes revistos. Estrutura routes → service → repository.
Mantém a alteração pequena e dentro da tarefa. Assinala decisões em falta em vez de inventar regras.
Não alteres critérios de aceitação nem testes para o código passar.
Dependências permitidas: pg, node-pg-migrate, zod, jose, uuid, amqplib, prom-client; outras só com autorização.
Corre npm run lint, npm run typecheck, npm test e npm run build. Reporta resultados só se os executaste;
caso contrário diz que não foram executados. No fim: ficheiros alterados, comandos e resultado, o que não
ficou verificado.
```

## Dicas para o prazo

- Uma tarefa = um PR pequeno. A spec é um PR só de documentação; a implementação vem em 2–4 PRs.
- Se o pipeline falhar por algo de outra pessoa, avisa no grupo em vez de "corrigir" o código dela.
- Puxa `main` todas as manhãs (`git pull --rebase` no teu branch). O ruleset exige branch atualizado para fazer merge, e cada atualização pede nova aprovação, por isso convém fazer merge cedo.
- O que não estiver pronto às 23h de quarta fica fora. Regista-o em `validation.md` e no relatório como limitação; é melhor do que uma funcionalidade a meio na demo.
