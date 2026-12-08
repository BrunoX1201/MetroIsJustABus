# Fluxo de trabalho: funcionalidade → spec (5 ficheiros) → agente → PR

**Revisto a 2026-12-06.** A versão anterior propunha uma `spec.md` curta por tarefa. Isso não cumpre as práticas: o PL6 exige `requirements.md`, `design.md`, `tasks.md` e `review.md` por funcionalidade, e o PL7 acrescenta `validation.md`. Este guia segue agora o PL5–PL7 e o livro de Fontoura (secção 3.1).

Cada membro segue este guia **por funcionalidade** de `.ai/sdd/INDEX.md`. Não há uma pasta por requisito: cada funcionalidade agrupa vários FR/NFR, e cada ficheiro diz no cabeçalho quais cobre. O exemplo de referência é `.ai/sdd/specs/ticket-purchase/`, e os modelos estão em `.ai/sdd/templates/`.

## Resumo: o que cada ficheiro tem e de onde vem

| Ficheiro | Prática | Conteúdo obrigatório | Checkpoint do professor |
|---|---|---|---|
| `requirements.md` | PL6, Partes 1–2 | Descrição/user story; passagens do enunciado (com página); atores, entradas, saídas, dependências; ambiguidades; pressupostos e decisões **separados** do que o enunciado diz; requisitos `REQ-<sigla>-nn` com classe (E/I/A/D/FD) e prioridade; cenários de aceitação verificáveis; questões em aberto | "A equipa consegue explicar as fronteiras e apontar a fonte de cada requisito?" |
| `design.md` | PL6, Parte 3 | Componentes e responsabilidades; entidades e dados; interfaces com **tipo de interação e falhas**; diagrama simples; decisões `DD-nn` com alternativas; falhas, segurança e consistência | "Cada elemento de design serve um requisito ou uma decisão justificada?" |
| `tasks.md` | PL6, Parte 4 | `TASK-<sigla>-nn` com descrição concreta, rastreabilidade a REQ/AC, área do repositório, dependências e ordem, **condição de conclusão verificável**; tarefas de implementação **e** de validação; tarefas bloqueadas identificadas | "Um agente consegue começar só com isto, e a equipa sabe verificar cada tarefa?" |
| `review.md` | PL6, Parte 5 | Findings da revisão por IA, **verificados**, com decisão aceitar/rejeitar/adiar (mínimo 2 substantivos); matriz de rastreabilidade (fonte → REQ → design → TASK → AC); desafio de testabilidade (3 cenários para um REQ); registo curto de uso de IA | Traceabilidade completa; requisitos testáveis |
| `validation.md` | PL7, Partes 1–5 | Cenário(s) escolhido(s); tabela REQ/AC → tarefa → código → teste → resultado; comando e resultado **inicial** (falha por asserção) e **final**; uso de IA e decisão humana; limitações | "Cada afirmação de conclusão tem código revisto e evidência executada?" |

**Mínimo do PL7 por funcionalidade:** pelo menos um cenário de aceitação **completo** (pré-condições, entradas, resultado observável e efeitos laterais), com testes executáveis que usam o código real (não só *mocks*) e código revisto por outra pessoa. Para a entrega final, todos os AC das funcionalidades **Must** têm de passar.

## Tempo indicativo por funcionalidade

| Fase | Tempo | Quem |
|---|---|---|
| Prompt 1: `requirements.md` (análise e rascunho por IA, revisão humana) | 45–60 min | dono |
| Prompt 2: `design.md` + `tasks.md` | 30–45 min | dono |
| Prompt 3: `review.md` (revisão por IA; decidir findings) | 30 min | dono; o revisor confirma as FD/DD |
| Prompts 4–6: testes vermelhos, implementação, `validation.md` | 3–6 h, em PRs pequenos | dono + agente |

## Como usar os prompts

São **6 prompts, um por etapa**, em `Documentation/plans/2026-12-05-fluxo-spec-agente.md` (secção "Prompts", abaixo). Funcionam em Claude Code e em Codex, na raiz do repositório.

- **Só tens de mudar uma coisa:** `{FUNCIONALIDADE}`, o nome da pasta da tua funcionalidade, na coluna **Pasta** de `.ai/sdd/INDEX.md` (ex.: `ticket-validation`). Tudo o resto (sigla, requisitos, descrição, tarefa seguinte, serviço) o agente descobre sozinho a partir do `INDEX.md` e dos ficheiros da spec.
- **O agente faz o trabalho; tu decides.** Cada prompt pára num ponto em que precisa de ti: confirmar a descrição, rever um ficheiro, decidir os findings, aprovar os testes, rever o diff. Esses pontos são o que o professor avalia ("a equipa continua responsável pelos requisitos, decisões e testes").
- Cada prompt termina com o que **tu** tens de confirmar antes de passar ao seguinte.

| # | Prompt | Prática | Produz | Sessão do agente |
|---|---|---|---|---|
| 1 | Análise e requisitos | PL6, Partes 1–2 | `requirements.md` | nova |
| 2 | Design e tarefas | PL6, Partes 3–4 | `design.md`, `tasks.md` | pode continuar a do 1 |
| 3 | Revisão | PL6, Parte 5 | `review.md` | **nova** (a revisão não deve vir do contexto que escreveu a spec) |
| 4 | Testes primeiro | PL7, Partes 1–2 | testes vermelhos, início de `validation.md` | nova |
| 5 | Implementar a próxima tarefa | PL7, Partes 3–4 | código + testes verdes | repetir uma vez por tarefa |
| 6 | Evidência e PR | PL7, Parte 5 | `validation.md` final, linha em `ai-sessions.csv`, texto do PR | a mesma do 5 |

Há ainda dois prompts fora das 6 etapas:

- **Prompt C (contrato do Dia 0):** só para as 4 funcionalidades que produzem um contrato de que outras dependem (`backend/contracts/README.md`). Corre-se entre o 1 e o 2, e troca-se `{FUNCIONALIDADE}` como nos outros.
- **Prompt ADR:** para registar decisões de arquitetura em `Documentation/adr/`. Nesse troca-se `{ADR}` pelo número do ADR, não `{FUNCIONALIDADE}`.

## Passos

### A. Especificar (PL6): um PR só de documentação

1. **Branch:** `git switch main && git pull && git switch -c docs/{FUNCIONALIDADE}-spec` (ex.: `docs/ticket-validation-spec`).
2. **Prompt 1.** O agente faz a análise da Parte 1 (descrição/*user story*, fontes, fronteiras, dependências, ambiguidades) e **mostra-ta antes de escrever**. Corrige o que estiver mal ou responde "ok". Depois, ele escreve `requirements.md`.
   - **Se a tua funcionalidade produz um contrato do Dia 0** (`accounts-access`, `network-consultation`, `ticket-purchase`, `disruptions`): antes do prompt 2, corre o **prompt C** num branch `docs/contract-<nome>` e abre logo esse PR pequeno, para os outros não esperarem pela tua spec inteira.
3. **Prompt 2.** O agente escreve `design.md` e `tasks.md`.
4. **Prompt 3, em sessão nova.** O agente revê a spec e escreve `review.md` com a coluna "Decisão" por preencher. **Tu** decides cada finding (aceitar/rejeitar/adiar) e escreves a justificação numa frase; o agente aplica as correções que aceitaste.
5. **Commit e PR** (`docs(spec): {FUNCIONALIDADE} requirements, design, tasks and review`). O revisor confirma as decisões FD/DD em `review.md` e aprova. Atualiza o estado em `.ai/sdd/INDEX.md`.

### B. Implementar e validar (PL7): PRs pequenos de código

6. **Branch:** `feature/{FUNCIONALIDADE}-<descrição-curta>` (ex.: `feature/ticket-validation-core-decision`).
7. **Prompt 4.** O agente escolhe o cenário do alvo mínimo, propõe os testes e **espera pela tua aprovação**; depois corre-os, confirma que falham pela razão certa e cria `validation.md`.
8. **Prompt 5, uma vez por tarefa.** O agente implementa só a próxima tarefa de `tasks.md`, corre os comandos e pára. Revês o diff e fazes commit. Para cada falha, o agente classifica a causa (código, teste, especificação, ambiente) antes de corrigir. **Nunca** se enfraquece um AC nem se apaga uma asserção válida para passar (princípio 20).
9. **Prompt 6.** O agente fecha `validation.md`, acrescenta a linha em `Documentation/evidence/ai-sessions.csv` e prepara o texto do PR. O campo `effort_min` (minutos de esforço humano) preenches tu.
10. **PR** com o *template* (secções "O quê e porquê", "Verificação", "Uso de IA"). O par revê contra a spec, não só o código. Quem não é o autor faz o merge quando o pipeline estiver verde.

## Prompts

Copia o bloco, troca `{FUNCIONALIDADE}` pelo nome da pasta e cola no agente.

### Prompt 1 — Análise e `requirements.md` (PL6, Partes 1–2)

```
Funcionalidade: {FUNCIONALIDADE}

Lê AGENTS.md, .ai/steering/*.md, .ai/sdd/INDEX.md (linha desta funcionalidade: sigla, requisitos do projeto,
dependências), Documentation/Requirements.md (secções 4, 5, 7, 8 e 9), Documentation/plans/duvidas.md
(decisões da equipa; uma dúvida ainda "por decidir" trata-se como questão em aberto, não se inventa resposta), a secção desta funcionalidade em
Documentation/plans/2026-12-05-plano-equipa.md e o enunciado Automated_Software_Development_Project_Complete.v1.1.pdf.

PASSO 1 — Análise (PL6, Parte 1). Ainda não escrevas ficheiros. Mostra-me, em poucas linhas cada:
 a) descrição da funcionalidade / user story;
 b) passagens do enunciado que a suportam (página e citação curta);
 c) atores, entradas, saídas e dependências de outras funcionalidades;
 d) o que fica fora do âmbito e em que funcionalidade fica;
 e) regras em falta, ambiguidades e interpretações em conflito;
 f) pressupostos e decisões propostos, separados do que o enunciado diz explicitamente.
Depois PÁRA e espera que eu confirme ou corrija.

PASSO 2 — Só depois da minha confirmação, escreve .ai/sdd/specs/{FUNCIONALIDADE}/requirements.md com o modelo
.ai/sdd/templates/requirements.md e o estilo de .ai/sdd/specs/ticket-purchase/requirements.md. Usa a sigla do
INDEX nos IDs (REQ-<sigla>-01, …).
Regras: classifica cada requisito (E/I/A/D/FD); não inventes regras de negócio — o que o enunciado, os requisitos
e as decisões de duvidas.md não decidem vai para "Questões em aberto" ou para uma FD marcada como proposta; cada AC tem de ser
verificável por um teste automático com resultado observável (código HTTP, corpo, contagem na BD, evento);
inclui os testes de aceitação da secção 9.1 para este fluxo e pelo menos um cenário de falha. Não escrevas código.
No fim, lista as questões em aberto e as FD que a equipa tem de confirmar.
```

**Tu confirmas:** a descrição do passo 1 é a funcionalidade que queres? Cada requisito tem fonte (S-x, FR ou DV-nn)? Algum parece inventado? Cada AC tem um resultado que um teste consegue verificar?

### Prompt C — Contrato do Dia 0 (só para quem produz um; entre o 1 e o 2)

Só para as 4 funcionalidades que produzem um contrato do Dia 0 (tabela em `backend/contracts/README.md`): `accounts-access`, `network-consultation`, `ticket-purchase` e `disruptions`. Troca-se `{FUNCIONALIDADE}`, como nos outros. Branch: `docs/contract-<nome>`. Pode continuar a sessão do prompt 1.

```
Funcionalidade: {FUNCIONALIDADE}

Vais escrever o contrato do Dia 0 que esta funcionalidade produz, segundo backend/contracts/README.md.

1. Lê a linha desta funcionalidade na tabela "Os 4 contratos do Dia 0" e a secção "Conteúdo mínimo" desse
   contrato. Se esta funcionalidade não produzir nenhum, diz-mo e PÁRA.
2. Se a coluna "Depende de" tiver um DV-nn ainda "por decidir" em Documentation/plans/duvidas.md, ou um ADR
   "por escrever" em Documentation/adr/README.md, PÁRA e diz qual.
3. Lê as fontes: Documentation/Requirements.md (os FR/NFR desta funcionalidade e a §9.1),
   .ai/steering/conventions.md, Documentation/plans/2026-12-05-plano-equipa.md ("Dependências entre
   funcionalidades"), duvidas.md, .ai/sdd/specs/{FUNCIONALIDADE}/requirements.md se já existir, e as specs
   dos consumidores, se existirem.
4. Antes de escrever, mostra-me: o esboço do contrato (estruturas, nomes, IDs fixos ou exemplos), a tua
   proposta para cada ponto "por resolver" do README, e as contradições entre fontes, com ficheiro e linha.
   Não inventes regras de negócio: o que as fontes não decidirem fica marcado "POR DECIDIR".
   ESPERA pela minha confirmação.
5. Depois de eu confirmar, escreve o(s) ficheiro(s) indicados na tabela, com pelo menos um exemplo completo e
   válido. Não escrevas código, migrações nem testes.
6. Atualiza o "Estado" na tabela do README, acrescenta uma linha a Documentation/evidence/ai-sessions.csv com
   effort_min vazio, e diz-me quem tem de rever o PR (coluna "Consome"). Não faças commit.
```

**Tu confirmas:** os nomes, tipos e IDs são os que vais mesmo usar na migração ou no código; cada ponto "por resolver" ficou decidido no contrato ou levado ao grupo; os consumidores têm o que precisam (pergunta-lhes antes de abrir o PR). Depois: commit `docs(contracts): <nome>`, PR revisto por quem consome, e só então o prompt 2.

### Prompt 2 — `design.md` e `tasks.md` (PL6, Partes 3–4)

```
Funcionalidade: {FUNCIONALIDADE}

Lê .ai/sdd/specs/{FUNCIONALIDADE}/requirements.md, AGENTS.md, .ai/steering/*.md, .ai/sdd/INDEX.md, os contratos
em backend/contracts/ (se existirem), os contratos do Dia 0 em Documentation/plans/2026-12-05-plano-equipa.md e o
código atual dos serviços envolvidos. Usa .ai/sdd/specs/ticket-purchase/design.md e tasks.md como exemplo.

1. Escreve .ai/sdd/specs/{FUNCIONALIDADE}/design.md (modelo .ai/sdd/templates/design.md): mapeamento requisito →
   design, componentes, dados, interfaces com o tipo de interação e os casos de falha, diagrama de sequência
   Mermaid se ajudar, decisões DD com alternativas, falhas/segurança/consistência, estratégia de verificação.
   Respeita a arquitetura existente (Express, node:test, uma BD por serviço) e não acrescentes componentes que
   nenhum REQ peça.
2. Escreve .ai/sdd/specs/{FUNCIONALIDADE}/tasks.md (modelo .ai/sdd/templates/tasks.md): IDs TASK-<sigla>-01, …,
   rastreabilidade a REQ/AC, área do repositório, dependências, condição de conclusão verificável por comando;
   tarefas de teste antes das de implementação; um "Alvo mínimo" com os AC que provam um cenário completo;
   tarefas bloqueadas por questões em aberto identificadas como tal.
Não escrevas código. No fim, diz-me que decisões DD tomaste e que tarefas ficaram bloqueadas.
```

**Tu confirmas:** cada componente serve um requisito? Há tarefas de teste, e não só de implementação? Percebes como verificar cada tarefa?

### Prompt 3 — `review.md` (PL6, Parte 5, sessão nova)

```
Funcionalidade: {FUNCIONALIDADE}

És revisor independente da especificação em .ai/sdd/specs/{FUNCIONALIDADE}/ (requirements.md, design.md,
tasks.md). Compara-a com o enunciado Automated_Software_Development_Project_Complete.v1.1.pdf,
Documentation/Requirements.md, Documentation/plans/duvidas.md (decisões da equipa) e .ai/steering/*.md.

1. Procura: requisitos sem fonte no enunciado nem decisão justificada; requisitos ambíguos, incompletos ou não
   testáveis; cenários de aceitação e falhas em falta; inconsistências entre requisitos, design e tarefas;
   decisões de desenho que violam restrições do projeto ou acrescentam complexidade injustificada.
   Para cada finding dá a evidência (ficheiro e secção).
2. Escreve .ai/sdd/specs/{FUNCIONALIDADE}/review.md com o modelo .ai/sdd/templates/review.md:
   - §1: os findings, "Identificado por" = IA, e na coluna "Decisão" escreve "POR DECIDIR (recomendação: …)".
     Não decidas por mim.
   - §2: a matriz de rastreabilidade completa (fonte → REQ → design → TASK → AC), assinalando lacunas.
   - §3: desafio de testabilidade — escolhe o requisito com mais regras ou casos-limite, diz qual e porquê, e
     deriva 3 cenários de teste sem introduzir regras novas; assinala se algum resultado não é determinável.
   - §4: registo de uso de IA (ferramenta/modelo, esta instrução resumida).
3. Não alteres requirements.md, design.md nem tasks.md. Lista os findings por ordem de importância e PÁRA.

Quando eu te disser a decisão de cada finding, preenche as colunas "Decisão" e "Justificação" com as minhas
palavras e aplica aos outros ficheiros só as correções que eu aceitar.
```

**Tu decides:** cada finding (aceitar/rejeitar/adiar) e porquê, numa frase. Pelo menos 2 findings substantivos. Se encontrares um problema que a IA não viu, acrescenta-o com "Humano".

### Prompt 4 — Testes primeiro (PL7, Partes 1–2)

```
Funcionalidade: {FUNCIONALIDADE}

Lê .ai/sdd/specs/{FUNCIONALIDADE}/ (requirements, design, tasks, review), AGENTS.md, .ai/steering/conventions.md e
os testes existentes do serviço indicado no design.md (backend/<serviço>/src/*.test.ts).

1. Pega no "Alvo mínimo" de tasks.md: diz-me que cenário(s) e AC vais cobrir, em que serviço, e se falta alguma
   decisão para escrever os testes (se faltar, pára e pergunta).
2. Propõe os testes: um teste por AC, nome "should … when … (AC-xx)", na framework existente (node:test via tsx),
   com a BD PostgreSQL real de teste e duplos só na fronteira de dependências externas. Não inventes regras;
   assinala resultados esperados pouco claros. Mostra-mos e PÁRA para eu aprovar.
3. Depois da minha aprovação: escreve os testes, corre-os e mostra o comando exato e o resultado. Têm de falhar
   por asserção (comportamento em falta), não por erro de import ou de ambiente; se for erro de ambiente,
   resolve-o ou explica-o.
4. Cria .ai/sdd/specs/{FUNCIONALIDADE}/validation.md com o modelo .ai/sdd/templates/validation.md: âmbito,
   tabela de rastreabilidade e o comando e resultado iniciais.
Não implementes a funcionalidade nesta sessão.
```

**Tu confirmas:** cada asserção corresponde ao que o AC diz? Os testes usam o código real e não só *mocks*? A falha inicial é por asserção?

### Prompt 5 — Implementar a próxima tarefa (PL7, Partes 3–4; repetir por tarefa)

```
Funcionalidade: {FUNCIONALIDADE}

Lê .ai/sdd/specs/{FUNCIONALIDADE}/ (requirements, design, tasks, validation), AGENTS.md e .ai/steering/.
Implementa SÓ a próxima tarefa por fazer de tasks.md, pela ordem de "Ordem e dependências" (diz-me qual é e que
REQ/AC cobre antes de começar). Estrutura routes → service → repository.
Regras: alteração pequena e dentro da tarefa; assinala decisões em falta em vez de inventar regras; não alteres
critérios de aceitação nem testes para o código passar; dependências permitidas: pg, node-pg-migrate, zod, jose,
uuid, amqplib, prom-client, e ajv só como devDependency (outras só com autorização).
Corre npm run lint, npm run typecheck, npm test e npm run build. Se algo falhar, classifica a causa (código, teste,
especificação ou ambiente) antes de corrigir; se a causa for o teste ou a especificação, pára e pergunta-me.
Atualiza a tabela de validation.md com o resultado dos testes desta tarefa.
No fim: ficheiros alterados, comandos executados e resultado real, o que não ficou verificado. Reporta resultados
só se os executaste. Não faças commit.
```

Para escolher outra tarefa em vez da seguinte, troca "a próxima tarefa por fazer" por `TASK-<sigla>-nn`.

**Tu confirmas:** o diff só toca no que a tarefa pede? Não há regras novas nem dependências novas? Os testes passam porque o código está certo, e não porque foram mudados?

### Prompt 6 — Evidência e PR (PL7, Parte 5)

```
Funcionalidade: {FUNCIONALIDADE}

1. Completa .ai/sdd/specs/{FUNCIONALIDADE}/validation.md segundo o modelo: cenários concluídos e por fazer,
   rastreabilidade REQ/AC → tarefa → código → teste → resultado, comandos exatos e resultados reais (inicial e
   final), uso de IA (ferramenta/modelo e uma instrução representativa), decisões humanas desta funcionalidade
   (pergunta-me se não as souberes), limitações e uma reflexão de 2–3 frases. Não marques como "Pass" nada que
   não tenhas executado.
2. Acrescenta uma linha a Documentation/evidence/ai-sessions.csv (formato em Documentation/evidence/README.md),
   com effort_min vazio para eu preencher.
3. Atualiza o estado desta funcionalidade em .ai/sdd/INDEX.md.
4. Escreve o texto do PR com as secções de .github/pull_request_template.md.
```

**Tu fazes:** preenches `effort_min`, confirmas as decisões humanas descritas e abres o PR.

### Prompt ADR — registar uma decisão de arquitetura (à parte das 6 etapas)

Usa-se quando uma decisão afeta vários serviços ou funcionalidades, ou contraria o *steering* (ver "ADR ou DD?" em `Documentation/adr/README.md`). **Aqui troca-se `{ADR}`** (não `{FUNCIONALIDADE}`) pelo número do ADR na tabela "ADRs em falta" desse README (ex.: `0001`). Branch: `docs/adr-{ADR}-<tema>`. Sessão nova.

```
ADR: {ADR}

Vais escrever o ADR {ADR} da tabela "ADRs em falta" de Documentation/adr/README.md.

1. Lê a linha desse ADR (decisão, origem, dono, "Depende de") e as fontes que ela cita: o enunciado
   Automated_Software_Development_Project_Complete.v1.1.pdf, Documentation/Requirements.md (§8.2, §8.3 e os
   FR/NFR indicados), Documentation/plans/duvidas.md, .ai/steering/*.md e as specs em .ai/sdd/specs/ que tocam
   no tema.
2. Se a coluna "Depende de" tiver um DV-nn ainda "por decidir" em duvidas.md, PÁRA e diz-me qual.
3. Antes de escrever, mostra-me: o contexto em 3–5 frases, a decisão numa frase, pelo menos 2 alternativas
   reais com vantagens e desvantagens (parte da §8.2 do Requirements.md quando existir), e todas as
   contradições que encontrares entre as fontes, com ficheiro e linha. Não inventes requisitos nem números
   que não estejam nas fontes. ESPERA pela minha confirmação.
4. Depois de eu confirmar, cria Documentation/adr/{ADR}-<titulo-em-kebab-case>.md a partir de
   Documentation/adr/0000-template.md, em inglês, com Status: Accepted e a data de hoje. Em "Verification"
   indica o teste, AC ou verificação do CI que mostra que a decisão é cumprida, e se já existe ou em que
   tarefa vai ser escrito. Em "AI use" regista esta sessão.
5. Se o ADR criar uma exceção a um princípio ou convenção de .ai/steering/, propõe a alteração mínima a esse
   ficheiro (uma frase com a referência ao ADR) e mostra-ma; só a aplicas se eu disser.
6. Atualiza a coluna "Estado" desse ADR na tabela do README e acrescenta uma linha a
   Documentation/evidence/ai-sessions.csv com effort_min vazio. Não faças commit.
```

**Tu confirmas:** a decisão é a que a equipa tomou (e não a que a IA acha melhor); as alternativas existem mesmo e as razões para as rejeitar estão certas; as fontes citadas dizem o que o ADR diz que dizem; cada contradição encontrada fica resolvida no ADR ou levada ao grupo. Depois: commit `docs(adr): add ADR-{ADR} <título>`, PR, e a aprovação do PR é a aceitação do ADR.

### Glossário dos IDs usados nas specs

| ID | Significado | Onde é definido |
|---|---|---|
| `FR-n`, `NFR-n` | Requisito funcional / não funcional **do projeto** | `Documentation/Requirements.md` |
| `D-Qnn` | Decisão proposta para uma questão em aberto do projeto | `Documentation/plans/2026-12-05-analise-requisitos.md` §4 |
| `DV-nn` | Dúvida em aberto e a decisão da equipa (junta Q-nn, D-Qnn e as pendentes das specs) | `Documentation/plans/duvidas.md` |
| sigla | 2–3 letras da funcionalidade que prefixam os seus IDs, para não haver dois `REQ-01` iguais em pastas diferentes (ex.: `VAL`) | `.ai/sdd/INDEX.md`, coluna "Sigla" |
| `S-n` | Passagem citada do enunciado | `requirements.md` §2 da pasta |
| `REQ-<sigla>-nn` | Requisito da funcionalidade (deriva de FR/NFR) | `requirements.md` §6 |
| `AC-nn` | Cenário de aceitação (Dado / Quando / Então) | `requirements.md` §7 |
| `FD-nn` | Decisão funcional desta funcionalidade | `requirements.md` §5.2 |
| `OQ-n` | Questão em aberto desta funcionalidade | `requirements.md` §9 |
| `DD-nn` | Decisão de desenho | `design.md` §6 |
| `TASK-<sigla>-nn` | Tarefa de implementação ou validação | `tasks.md` |
| `R-nn` | Finding da revisão | `review.md` §1 |
| `ADR-nnnn` | Decisão de arquitetura que afeta vários serviços ou funcionalidades, ou contraria o *steering* | `Documentation/adr/` (lista dos que faltam no `README.md`) |

Os `AC`, `FD`, `DD`, `OQ` e `R` recomeçam em cada pasta; só os `REQ` e `TASK` levam a sigla.

## Dicas para o prazo

- Uma tarefa = um PR pequeno. A spec é um PR só de documentação; a implementação vem em 2–4 PRs.
- Se o pipeline falhar por algo de outra pessoa, avisa no grupo em vez de "corrigir" o código dela.
- Puxa `main` todas as manhãs (`git pull --rebase` no teu branch). O ruleset exige branch atualizado para fazer merge, e cada atualização pede nova aprovação, por isso convém fazer merge cedo.
- O que não estiver pronto às 23h de quarta fica fora. Regista-o em `validation.md` e no relatório como limitação; é melhor do que uma funcionalidade a meio na demo.
