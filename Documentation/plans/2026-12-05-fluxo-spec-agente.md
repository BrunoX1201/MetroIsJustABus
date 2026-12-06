# Fluxo de trabalho: funcionalidade → spec (5 ficheiros) → agente → PR

**Revisto a 2026-12-06.** A versão anterior propunha uma `spec.md` curta por tarefa. Isso não cumpre as práticas: o PL6 exige `requirements.md`, `design.md`, `tasks.md` e `review.md` por funcionalidade, e o PL7 acrescenta `validation.md`. Este guia segue agora o PL5–PL7 e o livro de Fontoura (secção 3.1).

Cada membro segue este guia **por funcionalidade** de `.ai/sdd/INDEX.md`. Não há uma pasta por requisito: cada funcionalidade agrupa vários FR/NFR, e cada ficheiro diz no cabeçalho quais cobre. O exemplo de referência é `.ai/sdd/specs/ticket-purchase/`, e os modelos estão em `.ai/sdd/templates/`.

## Resumo: o que cada ficheiro tem e de onde vem

| Ficheiro | Prática | Conteúdo obrigatório | Checkpoint do professor |
|---|---|---|---|
| `requirements.md` | PL6, Partes 1–2 | Descrição/user story; passagens do enunciado (com página); atores, entradas, saídas, dependências; ambiguidades; pressupostos e decisões **separados** do que o enunciado diz; requisitos `REQ-<SIG>-nn` com classe (E/I/A/D/FD) e prioridade; cenários de aceitação verificáveis; questões em aberto | "A equipa consegue explicar as fronteiras e apontar a fonte de cada requisito?" |
| `design.md` | PL6, Parte 3 | Componentes e responsabilidades; entidades e dados; interfaces com **tipo de interação e falhas**; diagrama simples; decisões `DD-nn` com alternativas; falhas, segurança e consistência | "Cada elemento de design serve um requisito ou uma decisão justificada?" |
| `tasks.md` | PL6, Parte 4 | `TASK-<SIG>-nn` com descrição concreta, rastreabilidade a REQ/AC, área do repositório, dependências e ordem, **condição de conclusão verificável**; tarefas de implementação **e** de validação; tarefas bloqueadas identificadas | "Um agente consegue começar só com isto, e a equipa sabe verificar cada tarefa?" |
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

### A. Especificar (PL6) — um PR só de documentação

1. **Branch:** `git switch main && git pull && git switch -c docs/<pasta>-spec` (ex.: `docs/ticket-validation-spec`).
2. **Parte 1, análise (15 min, humano):** lê, para a tua funcionalidade, as linhas de `Documentation/Requirements.md` (secção 4, 5 e o fluxo da 9.1), as decisões D-Qxx da análise e o contrato do Dia 0 que te toca (`2026-12-05-plano-equipa.md`). Escreve 3–5 linhas: a *user story*, o que fica de fora e que outras pastas te fornecem dados.
3. **Parte 2, `requirements.md`:** prompt A. Revê cada linha: tem fonte (S-x ou FR/D-Qxx)? É uma regra inventada? Cada AC tem resultado observável? Se uma decisão faltar, **não inventes**: põe em "Questões em aberto" e pergunta no grupo.
4. **Partes 3–4, `design.md` e `tasks.md`:** prompt B. Corta componentes que não sirvam um REQ. Confirma que há tarefas de validação (testes dos AC) e não só de implementação.
5. **Parte 5, `review.md`:** prompt C, numa **sessão nova** do agente (a revisão não deve vir do mesmo contexto que escreveu a spec). Decide cada finding tu próprio e escreve a justificação. Completa a matriz e o desafio de testabilidade.
6. **Commit e PR** (`docs(spec): <pasta> requirements, design, tasks and review`). O revisor confirma as decisões FD/DD em `review.md` e aprova. Atualiza o estado em `.ai/sdd/INDEX.md`.

Para poupar tempo, os passos 3–5 podem ser feitos de seguida, mas a revisão humana de cada ficheiro não se salta: é ela que o professor avalia.

### B. Implementar e validar (PL7) — PRs pequenos de código

7. **Branch:** `feature/<pasta>-<tarefa>` (ex.: `feature/ticket-validation-core-decision`).
8. **Parte 1:** escolhe o cenário do alvo mínimo em `tasks.md`; cria `validation.md` a partir do modelo, com o cenário e espaço para comandos.
9. **Parte 2, testes primeiro:** prompt D. Revê as asserções contra os AC. Corre-os e **regista o comando e a falha inicial** em `validation.md`. Distingue falha por asserção (serve de baseline) de erro de import/ambiente (não serve).
10. **Parte 3, implementar por incrementos:** prompt E, uma tarefa de cada vez. Inspeciona o diff, corre os testes depois de cada alteração.
11. **Parte 4, validar e diagnosticar:** `npm run lint && npm run typecheck && npm test && npm run build`. Para cada falha, classifica a causa antes de corrigir: código, teste, especificação ou ambiente. **Nunca** enfraquecer um AC nem apagar uma asserção válida para passar (princípio 20).
12. **Parte 5, evidência:** completa `validation.md` (comandos exatos, resultados reais, limitações). Uma linha em `Documentation/evidence/ai-sessions.csv` por sessão. Se o agente falhou a mesma tarefa duas vezes, cria também `Documentation/evidence/sessions/AAAA-MM-DD-<tema>.md` (princípio 23).
13. **PR** com o *template* (secções "O quê e porquê", "Verificação", "Uso de IA"); commits de agente com o *trailer* `Agent-Session: <id>`. O par revê contra a spec, não só o código. Quem não é o autor faz o merge quando o pipeline estiver verde.

## Prompts

Substitui `<pasta>`, `<SIG>` e os IDs. Todos os prompts correm na raiz do repositório.

### Prompt A — `requirements.md`

```
Lê CLAUDE.md, .ai/steering/*.md, Documentation/Requirements.md (secções 4, 5, 7, 8 e 9),
Documentation/plans/2026-12-05-analise-requisitos.md (decisões D-Qxx), .ai/sdd/INDEX.md (linha <pasta>)
e .ai/sdd/specs/ticket-purchase/requirements.md como exemplo de estilo.
Funcionalidade: <pasta>, requisitos do projeto <FR-…, NFR-…>. Descrição da equipa: <as 3–5 linhas da Parte 1>.
Escreve .ai/sdd/specs/<pasta>/requirements.md seguindo .ai/sdd/templates/requirements.md.
Regras: cita o enunciado v1.1 com página para cada passagem usada; classifica cada requisito (E/I/A/D/FD);
não inventes regras de negócio — o que o enunciado, os requisitos e as D-Qxx não decidem vai para
"Questões em aberto" ou para uma FD marcada como proposta; cada AC tem de ser verificável por um teste
automático com resultado observável (código HTTP, corpo, contagem na BD, evento publicado); inclui os
testes de aceitação previstos na secção 9.1 para este fluxo e pelo menos um cenário de falha.
Não escrevas código.
```

### Prompt B — `design.md` e `tasks.md`

```
Lê .ai/sdd/specs/<pasta>/requirements.md (revisto), .ai/steering/*.md, os contratos existentes em
backend/contracts/ e o código atual dos serviços envolvidos. Usa .ai/sdd/specs/ticket-purchase/design.md e
tasks.md como exemplo.
Escreve .ai/sdd/specs/<pasta>/design.md (modelo .ai/sdd/templates/design.md): componentes, dados, interfaces
com o tipo de interação e os casos de falha, um diagrama de sequência Mermaid se ajudar, decisões DD com
alternativas, falhas/segurança/consistência e estratégia de verificação. Respeita a arquitetura existente
(Express, node:test, uma BD por serviço) e não acrescentes componentes que nenhum REQ peça.
Depois escreve tasks.md (modelo .ai/sdd/templates/tasks.md): IDs TASK-<SIG>-nn, rastreabilidade a REQ/AC,
área do repositório, dependências, condição de conclusão verificável por comando; tarefas de teste antes das
de implementação; tarefas bloqueadas por questões em aberto identificadas como tal.
Não escrevas código.
```

### Prompt C — `review.md` (sessão nova)

```
És revisor da especificação em .ai/sdd/specs/<pasta>/ (requirements.md, design.md, tasks.md).
Compara com o enunciado v1.1 (Automated_Software_Development_Project_Complete.v1.1.pdf), Documentation/Requirements.md
e .ai/steering/*.md. Identifica: requisitos sem fonte no enunciado nem decisão justificada; requisitos ambíguos,
incompletos ou não testáveis; cenários de aceitação e falhas em falta; inconsistências entre requisitos, design
e tarefas; decisões de desenho que violam restrições do projeto ou acrescentam complexidade injustificada.
Para cada finding dá a evidência (ficheiro e linha). Depois deriva três cenários de teste de aceitação para
<REQ-<SIG>-xx> sem introduzir regras de negócio novas e assinala se algum resultado não é determinável.
Não alteres os ficheiros: escreve só a lista de findings e os três cenários.
```

A equipa copia para `review.md` os findings que verificou, com a decisão e a justificação dela, e acrescenta findings humanos se os tiver.

### Prompt D — testes primeiro (PL7, Parte 2)

```
Deriva testes executáveis para <AC-xx, AC-yy> de .ai/sdd/specs/<pasta>/requirements.md, usando o design.md e
tasks.md (TASK-<SIG>-nn) da mesma pasta, .ai/steering/conventions.md e os testes existentes em
backend/<serviço>/src/*.test.ts como exemplo (node:test via tsx).
Um teste por AC, nome "should … when … (AC-xx)". Usa a BD PostgreSQL real de teste; duplos só na fronteira de
dependências externas. Não inventes regras; assinala resultados esperados pouco claros.
Propõe os testes para revisão humana antes de qualquer implementação. Depois de aprovados, corre-os e mostra
o comando exato e o resultado: têm de falhar por asserção, não por erro de import ou de ambiente.
```

### Prompt E — implementação incremental (PL7, Parte 3)

```
Implementa TASK-<SIG>-nn para <REQ/AC> neste repositório, usando .ai/sdd/specs/<pasta>/ (requirements, design,
tasks), .ai/steering/ e os testes revistos. Estrutura routes → service → repository.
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
