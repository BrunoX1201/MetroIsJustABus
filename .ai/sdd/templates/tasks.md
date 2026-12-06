# Tarefas — <Nome da funcionalidade> (`<funcionalidade>`)

**Requisitos do projeto cobertos:** FR-x, NFR-z · **Estado:** PL6, AAAA-MM-DD
Referências: `requirements.md` (REQ, AC, FD, OQ) e `design.md` (DD) desta pasta.

Regras para quem executa (humano ou agente):
- uma tarefa por commit/PR pequeno, Conventional Commits, *trailer* `Agent-Session` quando é um agente;
- testes primeiro: a falha inicial fica registada em `validation.md` antes de implementar;
- não alterar critérios de aceitação nem testes para "passar"; correções de teste justificadas em `validation.md`;
- a conclusão é verificada por um comando executado, não pela afirmação do agente.

**Alvo mínimo:** <AC que têm de passar para a funcionalidade contar como entregue; inclui o teste de aceitação da secção 9.1, se existir>.

## Cobertura
| Requisito | Tarefas de implementação | Tarefas de validação |
|---|---|---|
| REQ-<sigla>-01 | TASK-<sigla>-03 | TASK-<sigla>-02 |

## Ordem e dependências
```
TASK-<sigla>-01 ─► TASK-<sigla>-02 ─► TASK-<sigla>-03
```

## Lista
| ID | Tarefa | Requisitos / AC | Área | Depende de | Concluída quando… |
|---|---|---|---|---|---|
| TASK-<sigla>-01 | **Confirmar decisões (humano):** FD/DD revistas e registadas em `review.md`. | Todos | `.ai/sdd/specs/<funcionalidade>/` | — | Cada FD/DD tem decisão humana em `review.md`. |
| TASK-<sigla>-02 | **Contrato** (OpenAPI / JSON Schema). | ... | `backend/contracts/` | 01 | Contrato revisto por um humano contra `requirements.md`. |
| TASK-<sigla>-03 | **Testes de aceitação primeiro (vermelho).** Um `test()` por AC, nome `should … when …` com o ID do AC. | AC-01… | `backend/<serviço>/test/...` | 02 | Testes revistos e executados; falham por asserção, não por erro de ambiente; saída em `validation.md`. |
| TASK-<sigla>-04 | **Implementação** ... | ... | ... | 03 | AC-xx passam. |
| TASK-<sigla>-nn | **Evidência:** `validation.md` completo. | Todos | esta pasta | Contínua | Todos os "Pass" correspondem a comandos executados. |

## Tarefas bloqueadas ou condicionadas
- TASK-...: bloqueada por OQ-x / outra funcionalidade (`<funcionalidade>`), até ...
