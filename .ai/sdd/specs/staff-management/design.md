# Design — Gestão pelo pessoal (`staff-management`)

**Dono:** David Gregório · **Preparação inicial:** Gonçalo Silva · **Revisor proposto:** Miguel Pereira.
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

A leitura usa `audit_log` de ACC-06, com `actor_id` referido a `accounts(id)`, instante da BD e proteção append-only. ACC prevê o índice de consulta no trabalho STF. A DD-04 propõe verificar com Bruno se os índices da paginação e dos filtros aceites necessitam de uma migração separada e compatível com ADR-0010.

## 4. Interfaces propostas e interações

| Proposta para revisão em STF-02 | Entrada e saída | Erros e dependências |
|---|---|---|
| `POST /v1/staff/schedules` | Criação com publicação explícita. Linha, variante, percurso/sentido existentes, passagens e vigência. Devolve identificação de série e revisão. | 401/403; 400 para entrada inválida; proposta de conflito 409. DD-03 fecha repetição antes do OpenAPI. |
| `POST /v1/staff/schedules/{scheduleId}/versions` | Publica novas horas da série. Propor referência da versão editada e vigência; a semântica de versão de referência quando já há publicações futuras fica em STF-02. Devolve a revisão confirmada. | 401/403/400, 404 para série inexistente e 409 para conflito, sujeitos à aprovação do contrato. |
| Leitura de versões publicada para o editor | Propor leitura autorizada por série com identificação da versão, vigência e passagens, suficiente para recuperar a versão anterior. A vista histórica composta fica na extensão. | Alinhar com NET antes do OpenAPI. |
| `GET /v1/audit?entity=&entityId=` | Proposta DD-04. Projeção paginada de metadados. O browser usa o prefixo público `/api`. | 401, 403, 400 para filtros/cursor/limites inválidos. Códigos e exemplos fecham em STF-02. |

O OpenAPI futuro usa textos em inglês e reutiliza `Problem`, `Uuid`, `InternalError`, `ServiceUnavailable` e headers aplicáveis no Core. 503 conserva `Retry-After` quando há indisponibilidade temporária. Os endpoints de gestão de catálogo e de vista composta ficam em tarefas Could.

## 5. Fluxo principal

1. Autorizar e validar a entrada. Para publicação, obter a data civil de Lisboa e o instante UTC do Core.
2. Numa transação do Core, usar a coordenação NET por horário e, para origem importada, pelo identificador original. Confirmar novamente as invariantes, a vigência e a publicação concorrente. Gravar versão e passagens recorrentes juntas.
3. Aplicar a política de revisão acordada. Pela proposta FD-04, rever ocorrências já materializadas apenas se a publicação for aplicável e ambas as partidas forem posteriores ao instante de publicação. Conservar as restantes. Cada atualização de revisão e passagens concretas é atómica. As ocorrências em falta continuam a ser criadas pelo fluxo NET.
4. Chamar `audit.record` com o mesmo cliente de transação antes de confirmar. Propor a ação de publicação na entidade lógica horário e registar a versão publicada e o resultado necessário, com granularidade e projeção de `after` a acordar. Falhas revertem o plano e o registo. O erro ACC FD-12 mapeia para 401.
5. Devolver o resultado após commit. A consulta pública passa a ler o plano aplicável. DIS avalia esse plano segundo DD-13 e preserva os eventos anteriores.

## 6. Decisões de desenho

| ID | Questão e proposta | Fundamento e impacto | Estado |
|---|---|---|---|
| DD-01 | R-01/OQ-1/2. STF orquestra e chama operações de rede com cliente da transação do Core. Reusar calendário, publicação coordenada e materialização. | ADR-0006, NET-05/07/18. Evita dois caminhos de escrita sobre o mesmo plano. REQ-02/07/08, STF-04. | Proposta. Assinaturas com NET e revisão de Miguel. |
| DD-02 | R-02/OQ-3. Rotas com ACC-04 e `audit.record` com a transação e autor autenticado. Usar `createTestAccount(pool, {role: "staff"})` nas fixtures que escrevem auditoria, com uma conta persistida para a FK `audit_log.actor_id → accounts(id)`. Propor registar por publicação na entidade lógica, com versão e alterações relevantes no `after`. | ADR-0012, ACC FD-10/12 e DD-07/08. REQ-01/03, STF-03/04/05. | Formato, autoria e atomicidade herdados. David aceitou expressamente ACC DD-08 para STF. Bruno e David ainda acordam granularidade e projeção. |
| DD-03 | OQ-2. Revalidar concorrência sob coordenação NET. Propor repetir uma publicação correlacionável devolvendo a revisão existente, sem nova auditoria, e tratar conteúdo incompatível como conflito. A criação exige uma identidade estável da intenção para distinguir retry de uma segunda série legítima. | Modelo NET admite repetição sem nova revisão. D-08/ADR-0009 para política comum. REQ-08, STF-02/03/04. | Por confirmar âmbito, chave, vínculo ao autor/payload, persistência e resposta. A unicidade de horário/vigência isolada não cobre criação. ADR-0009 continua por escrever e condiciona código que dependa dessa política. |
| DD-04 | OQ-3. Propor filtros em par, ambos omitidos para leitura paginada, `entity` por lista acordada e `entityId` UUID válido. Projetar `id, entity, entityId, actorId, action, at`, sem `after` bruto, nomes ou emails. Ordem `at DESC, id DESC`; cursor opaco vinculado aos filtros, limite 25 por omissão e 1–100 permitido. | Plano STF e NFR-5, ACC R-16. Alternativa offset perde estabilidade perante novas inserções. REQ-04, AC-11, STF-02/05. | Proposta David/Bruno. Acordar recursos expostos, cursor, índices e erros. |
| DD-05 | R-03/OQ-4. Se a extensão avançar, reutilizar `ticket_types.version`, disponibilidade de venda e snapshot dos títulos. Coordenar escrita do tipo com a leitura bloqueada da compra. | TP DD-01/AC-11, DV-15 e NFR-7. REQ-05, STF-07. | Proposta para Bruno. Histórico integral do catálogo, quando requerido, exige decisão própria. |
| DD-06 | OQ-2. Retenção usa versões existentes. Uma vista Could compõe planos e perturbações com DIS. O caminho de publicação preserva eventos gravados. | ADR-0006, DV-03/12, DIS DD-13 e AC-37. REQ-02/06/09, STF-04/08/09. | Regra de sobreposição integrada. API e semântica do instante histórico pendentes com Miguel. |

## 7. Falhas, segurança e consistência

Testar o rollback quando a auditoria falha e após a inserção de auditoria mas antes do commit. Cobrir ambas as ordens de publicação/materialização e a disputa pelo mesmo identificador de origem. A política do extremo DST de março depende de NET R-06; as restantes conversões mantêm DV-11. A guarda da janela de materialização não restringe a vigência de publicação.

## 8. Verificação e deployment

Reutilizar executor e Postgres descartável do Core, fixtures isoladas de NET e contas de ACC-08. Cada AC tem tarefa e registo previsto em `tasks.md` e `validation.md`. A integração de métricas e correlação usa OBS e ADR-0011. Migrações aplicáveis seguem ADR-0010. A publicação do plano fica fora do caminho de notificação.
