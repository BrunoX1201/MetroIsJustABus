# Design — Gestão pelo pessoal (`staff-management`)

**Dono:** David Gregório · **Preparação inicial:** Gonçalo Silva · **Revisor formal indicado:** Miguel Pereira.
**Estado:** proposta PL6 para revisão independente. As interfaces HTTP desta página são propostas para STF-02.

## 1. Mapeamento requisito → design

| REQ-STF | Decisões | Design |
|---|---|---|
| 01/03 | FD-06, DD-01/02 | Autorização e transação de escrita |
| 02/07/08 | FD-01 a FD-05, FD-08, DD-01/03/06 | Publicação, recuperação, concorrência e histórico |
| 04 | FD-06, DD-02/04 | Consulta autorizada e projeção |
| 05 | FD-07, DD-05 | Catálogo Could |
| 06/09 | FD-08/09, DD-06 | Histórico composto e fronteira DIS |

## 2. Componentes e responsabilidades

O Core monta rotas de pessoal com `createRouter()` de `@metro/shared/auth` e `requireRole('staff')`. ADR-0012 e TASK-ACC-04 (#59) já entregaram os módulos partilhados na main. Uma rota sem marcador é recusada por omissão. O conteúdo de `req.auth.accountId` identifica o autor. Usar `configureProblem({ publicPathPrefix: '/api' })` no arranque comum e `sendProblem` de `@metro/shared/problem`, com `application/problem+json`, `instance` sem query e `traceId` quando OBS o define. Um token ausente/inválido recebe 401 e `WWW-Authenticate: Bearer`; um passageiro autenticado recebe 403.

STF orquestra publicações e proprietariza a consulta de auditoria. NET mantém a responsabilidade pelas tabelas, seleção, calendário e coordenação de escritas. ACC fornece `audit.record(tx, {actorId, action, entity, entityId, after}) → {id, at}`. A web apresenta editor e auditoria, usando sessão ACC e as APIs do Core.

## 3. Entidades e dados

| Identidade | Significado |
|---|---|
| `schedule_versions.schedule_id` | UUID v7 lógico da série, estável durante as revisões e independente de data. É o `scheduleId` das leituras NET e dos alvos DIS, mesmo quando o campo externo se chama `tripIds`. |
| `schedule_versions.id` | UUID v7 da revisão recorrente, pai das passagens em `schedule_stop_times`. |
| `trips.id` | UUID v7 concreto, estável por série e data. VAL referencia este ID. |
| `trip_versions.id` | UUID v7 de uma revisão concreta, pai de `trip_stop_times` e ligado à versão exata do horário. |

O modelo de oito tabelas e as FKs permanecem. Em versões publicadas conservam-se conteúdo e vigência. A troca atómica da revisão concreta corrente mantém todas as passagens e revisões antigas. A ordenação, calendário e materialização seguem o modelo NET. Nenhuma escrita de topologia entra no mínimo.

A leitura usa `audit_log` de ACC-06, com `actor_id` referido a `accounts(id)`, instante da BD e proteção append-only. ACC prevê o índice de consulta no trabalho STF. A DD-04 fixa o índice `(entity, entity_id, at DESC, id DESC)` numa nova migração STF expand-only, segundo ADR-0010. A migração ACC é preservada.

## 4. Interfaces propostas e interações

| Proposta para revisão em STF-02 | Entrada e saída | Erros e dependências |
|---|---|---|
| `POST /v1/staff/schedules` | Criação com publicação explícita. Linha, variante, percurso/sentido existentes, passagens e vigência. Devolve identificação de série e revisão. | 401/403; 400 para entrada ou chave inválida; 409 para chave reutilizada com outro hash, segundo DD-03. |
| `POST /v1/staff/schedules/{scheduleId}/versions` | Publica novas horas da série. Propor referência da versão editada e vigência; a semântica de versão de referência quando já há publicações futuras fica em STF-02. Devolve a revisão confirmada. | 401/403/400, 404 para série inexistente e 409 para conflito de publicação ou reutilização da chave com outro hash (DD-03). |
| Leitura de versões publicada para o editor | Propor leitura autorizada por série com identificação da versão, vigência e passagens, suficiente para recuperar a versão anterior. A vista histórica composta fica na extensão. | Alinhar com NET antes do OpenAPI. |
| `GET /v1/audit?entity=&entityId=` | DD-04 confirmada. Projeção paginada de metadados, sem `after`. O browser usa o prefixo público `/api`. | 401, 403, 400 para filtros/cursor/limites inválidos. Códigos e exemplos fecham em STF-02. |

Os dois POST exigem `Idempotency-Key` e expõem `Idempotency-Replayed: true` apenas na resposta repetida. O OpenAPI futuro usa textos em inglês e reutiliza `Problem`, `Uuid`, `InternalError`, `ServiceUnavailable` e headers aplicáveis no Core. 503 conserva `Retry-After` quando há indisponibilidade temporária. Os endpoints de gestão de catálogo e de vista composta ficam em tarefas Could.

## 5. Fluxo principal

1. Autorizar e validar a entrada. Para publicação, obter a data civil de Lisboa e o instante UTC do Core.
2. Numa transação do Core, reservar primeiro a chave DD-03 e tratar um replay ou conflito antes das regras de negócio. Para o pedido novo, usar a coordenação NET por horário e, para origem importada, pelo identificador original. Confirmar novamente as invariantes, a vigência e a publicação concorrente. Gravar versão e passagens recorrentes juntas.
3. Aplicar a política de revisão acordada. Pela proposta FD-04, rever ocorrências já materializadas apenas se a publicação for aplicável e ambas as partidas forem posteriores ao instante de publicação. Conservar as restantes. Cada atualização de revisão e passagens concretas é atómica. As ocorrências em falta continuam a ser criadas pelo fluxo NET.
4. Chamar `audit.record` com o mesmo cliente de transação antes de confirmar. Gravar uma entrada DD-02 por criação ou publicação. Guardar a resposta original na mesma transação em que se tornam efetivos a chave e os efeitos. Falhas revertem o plano e o registo. O erro ACC FD-12 mapeia para 401.
5. Devolver o resultado após commit. A consulta pública passa a ler o plano aplicável. DIS avalia esse plano segundo DD-13 e preserva os eventos anteriores.

## 6. Decisões de desenho

| ID | Questão e proposta | Fundamento e impacto | Estado |
|---|---|---|---|
| DD-01 | R-01/OQ-1/2. STF orquestra e chama operações de rede com cliente da transação do Core. Reusar calendário, publicação coordenada e materialização. | ADR-0006, NET-05/07/18. Evita dois caminhos de escrita sobre o mesmo plano. REQ-02/07/08, STF-04. | Confirmada por Miguel (R-11). Assinaturas com NET pendentes; usar a interface NET já em `main` (R-14). |
| DD-02 | R-02/OQ-3. Na transação do domínio, chamar uma vez `audit.record` com autor autenticado, `action: schedule.create` ou `schedule.publish`, `entity: schedule`, `entityId: scheduleId` e `after: { scheduleVersionId, effectiveFrom, revisedTripIds }`. As passagens completas ficam nas versões NET. Usar `createTestAccount()` nas fixtures de escrita para satisfazer a FK de ACC DD-08. | ADR-0012, ACC FD-10/12 e DD-07/08. REQ-01/03, STF-03/04/05. | Confirmado por Bruno e David. Revisão independente pendente. |
| DD-03 | OQ-2. Aplicar ADR-0009 aos dois POST. `Idempotency-Key`: 8–128 caracteres de `[A-Za-z0-9_-]`, ausente ou inválida dá 400. SHA-256 do JSON canónico com chaves ordenadas sobre corpo validado/normalizado, `actorId` do token, operação e parâmetros de caminho. Âmbito STF comum aos dois POST, com identidade no hash para distinguir também outro autor. Reservar por `UNIQUE (scope, key)` na BD, com `INSERT … ON CONFLICT DO NOTHING`, antes das regras de negócio. Mesmo hash devolve estatuto e corpo originais com `Idempotency-Replayed: true`; outro hash devolve `409 idempotency-key-reused` em Problem Details. A chave, a resposta original, a publicação e a auditoria confirmam juntas. Pedidos 4xx sem efeitos seguem o comportamento padrão do ADR e não vinculam a chave; rollback liberta a reserva e as chaves confirmadas seguem DV-12. | D-08, ADR-0009 integrado no #62. REQ-08, STF-02/03/04. | Regra confirmada por Bruno e David. O âmbito comum explicita a rejeição de reutilização por outro autor, seguindo o exemplo VAL; rever essa concretização e a persistência em STF-02. |
| DD-04 | OQ-3. Filtros em par, ambos omitidos para leitura paginada, `entity` por lista acordada e `entityId` UUID válido. Projetar `id, entity, entityId, actorId, action, at`, sem `after`, nomes ou emails. Cursor opaco vinculado aos filtros, `at DESC, id DESC`, limite 25 por omissão e 1–100 permitido. Índice `(entity, entity_id, at DESC, id DESC)` em nova migração STF expand-only. | Plano STF, convenções HTTP, NFR-5, ACC R-16 e ADR-0010. REQ-04, AC-11, STF-02/05. | Confirmado por Bruno e David. Lista de entidades, erros e exemplos ficam no OpenAPI STF-02. |
| DD-05 | R-03/OQ-4. Se a extensão avançar, reutilizar `ticket_types.version`, disponibilidade de venda e snapshot dos títulos. Coordenar escrita do tipo com a leitura bloqueada da compra. | TP DD-01/AC-11, DV-15 e NFR-7. REQ-05, STF-07. | Could. Contrato de escrita adiado até decisão de executar STF-07. |
| DD-06 | OQ-2. Retenção usa versões existentes. Uma vista Could compõe planos e perturbações com DIS. O caminho de publicação preserva eventos gravados. | ADR-0006, DV-03/12, DIS DD-13 e AC-37. REQ-02/06/09, STF-04/08/09. | Regra de sobreposição integrada. API e semântica do instante histórico adiadas até se decidir executar STF-08 (R-11). |

## 7. Falhas, segurança e consistência

Testar o rollback quando a auditoria falha e após a inserção de auditoria mas antes do commit. Cobrir ambas as ordens de publicação/materialização e a disputa pelo mesmo identificador de origem. A política do extremo DST de março depende de NET R-06; as restantes conversões mantêm DV-11. A guarda da janela de materialização não restringe a vigência de publicação.

## 8. Verificação e deployment

Reutilizar executor e Postgres descartável do Core, fixtures isoladas de NET e contas de ACC-08. Cada AC tem tarefa e registo previsto em `tasks.md` e `validation.md`. A integração de métricas e correlação usa OBS e ADR-0011. Migrações aplicáveis seguem ADR-0010. A publicação do plano fica fora do caminho de notificação.
