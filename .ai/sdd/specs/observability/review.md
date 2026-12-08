# Revisão da especificação — Observabilidade (`observability`)

**Requisitos do projeto cobertos:** NFR-6, NFR-8 · **Data:** 2026-12-08 (PL6)
**Estado:** auto-revisão da IA; revisão humana pendente. Nenhuma FD/DD está confirmada pela equipa.

## 1. Findings

| # | Finding da auto-revisão | Decisão proposta | Consequência na spec |
|---|---|---|---|
| R-01 | Uma série `up=0` da cor blue-green parada parece uma falha, embora seja o estado esperado. | Aceitar, sujeito ao revisor. | FD-03/DD-03 distinguem cor ativa; AC-07/08 verificam só a cor ativa. |
| R-02 | Usar o URL bruto como rótulo de métrica cria uma série por UUID e pode expor dados. | Aceitar, sujeito ao revisor. | `design.md` usa padrão de rota ou `unmatched`; AC-05 inspeciona os rótulos. |
| R-03 | `NFR-6` não fica demonstrado apenas porque cada serviço escreve `traceId`; é necessário seguir uma operação real entre serviços. | Aceitar, sujeito ao revisor. | AC-03/04 e OBS-05/08 exigem integração real e ficam condicionados aos PRs de domínio. |

### Decisões humanas FD/DD

| ID | Estado | Quem confirmou, quando |
|---|---|---|
| FD-01 a FD-03; DD-01 a DD-04 | Por rever | — |

## 2. Matriz de rastreabilidade

| Fonte | Requisito | Design | Tarefa | AC |
|---|---|---|---|---|
| NFR-6; plano da equipa | REQ-OBS-01 | Logger/middleware §2–4 | OBS-03/04/08 | AC-01/02 |
| NFR-6; contratos HTTP/eventos | REQ-OBS-02 | Propagação §2–4 | OBS-02/03/05/08 | AC-03/04 |
| NFR-8; plano de deployment | REQ-OBS-03 | Métricas §3/6 | OBS-03/06/08 | AC-05 |
| NFR-8; plano de deployment | REQ-OBS-04 | Readiness §3/6 | OBS-03/06/08 | AC-06 |
| NFR-8; plano da equipa | REQ-OBS-05 | Provisionamento §2/6 | OBS-07/08 | AC-07 |
| NFR-6/8; alvo mínimo da equipa | REQ-OBS-06 | Falha §4/6 | OBS-04 a 08 | AC-08 |

## 3. Desafio de testabilidade — REQ-OBS-02

| Cenário | Resultado determinável? |
|---|---|
| Chamada validação → Core com cabeçalho válido | Sim: o mesmo ID nos dois serviços. |
| Reentrega do mesmo evento | Sim: o `correlationId` conserva-se; a deduplicação continua governada por `eventId`. |
| Chamada que nunca chega ao Core | Não há log no Core; o serviço de origem deve registar a falha com o ID. AC-03 só se aplica quando ambos receberam a operação. |

## 4. Uso de IA

| Campo | Registo |
|---|---|
| Ferramenta | Codex |
| Instrução representativa | Preparar a tarefa de observabilidade atribuída ao Gonçalo, com spec SDD e PR, sem iniciar código antes da revisão humana de `tasks.md`. |
| Produção | Requisitos, design, tarefas e revisão preliminar; três findings acima. |
| Intervenção humana | Pendente. O revisor deve registar decisões e corrigir qualquer inferência inadequada antes da implementação. |
