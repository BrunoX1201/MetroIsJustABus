# Requisitos — <Nome da funcionalidade> (`{FUNCIONALIDADE}`)

**Requisitos do projeto cobertos:** FR-x, FR-y, NFR-z (IDs de `Documentation/Requirements.md`; têm de coincidir com `.ai/sdd/INDEX.md`)
**Fluxos da secção 9.1 cobertos:** <Consulta da operação | Registo de perturbação | Compra | Validação | Notificação | nenhum>
**Dono:** <nome> · **Revisor:** <nome> · **Sigla dos IDs:** `{SIGLA}` (ex.: REQ-{SIGLA}-01, TASK-{SIGLA}-01)
**Estado:** rascunho | revisto (PL6) · AAAA-MM-DD
**Fonte autoritativa:** enunciado v1.1 (`Automated_Software_Development_Project_Complete.v1.1.pdf`). Contexto: `Documentation/Requirements.md`, `.ai/steering/*.md`, decisões D-Qxx em `Documentation/plans/2026-12-05-analise-requisitos.md`.

Classificação usada em cada requisito (igual à de `Documentation/Requirements.md`): **E** explícito no enunciado · **I** inferência · **A** pressuposto já registado · **D** decisão já registada no projeto · **FD** decisão nova desta funcionalidade (secção 5.2).

## 1. Descrição da funcionalidade

> Como **<ator>**, quero **<capacidade>**, para **<benefício>**.

### 1.1. Dentro do âmbito
- ...

### 1.2. Fora do âmbito
| Assunto | Onde fica | Porquê |
|---|---|---|
| ... | outra funcionalidade (`{FUNCIONALIDADE}`) / Could / fora do âmbito do produto | ... |

## 2. Passagens do enunciado que suportam a funcionalidade
| Ref. | Passagem (enunciado v1.1, página) | Uso |
|---|---|---|
| S-1 | p. X: "*...*" | ... |

## 3. Atores, entradas, saídas e dependências
| Elemento | Descrição |
|---|---|
| Atores | ... |
| Entradas | ... |
| Saídas | ... |
| Componentes | ... |
| Dependências (outras funcionalidades, contratos) | ... |

## 4. Ambiguidades e lacunas
| ID | Lacuna/ambiguidade | Tratamento (FD-xx, D-Qxx ou OQ-x) |
|---|---|---|
| AMB-1 | ... | ... |

## 5. Pressupostos e decisões
### 5.1. Herdados do projeto (não são requisitos do enunciado)
- A-xx / D-xx / D-Qxx: ...

### 5.2. Decisões desta funcionalidade
| ID | Decisão | Justificação |
|---|---|---|
| FD-01 | ... | ... |

## 6. Requisitos da funcionalidade
| ID | Requisito | Classe e origem | Prioridade |
|---|---|---|---|
| REQ-{SIGLA}-01 | O sistema deve ... | E — S-1; FR-x | Must |

## 7. Cenários de aceitação
Dados comuns: <seed, utilizadores de teste, chaves>.

| ID | Requisito | Dado / Quando / Então (resultado observável: código HTTP, corpo, contagem na BD, evento) |
|---|---|---|
| AC-01 | REQ-{SIGLA}-01 | **Dado** ..., **quando** ..., **então** ... |

Incluir pelo menos um cenário de falha relevante (dependência indisponível, retry, concorrência, acesso não autorizado), quando o requisito o pedir.

## 8. Requisitos não funcionais aplicáveis
- ...

## 9. Questões em aberto
| ID | Questão | Bloqueia? |
|---|---|---|
| OQ-1 | ... | Sim (REQ-...) / Não |
