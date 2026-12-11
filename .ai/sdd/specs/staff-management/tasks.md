# Tarefas — Gestão pelo pessoal (`staff-management`)

**Dono:** David Gregório · **Planeamento inicial:** Gonçalo Silva em 2026-12-10 · **Revisor formal indicado:** Miguel Pereira.
**Estado:** proposta PL6 para revisão independente. Cada tarefa de código exige revisão humana das tarefas e contratos aplicáveis.

**Alvo Should:** AC-01 a AC-04, AC-07 a AC-11 e prova integrada AC-12. **Could:** AC-05/06. As decisões sem resultado fechado estão explícitas nos critérios e condicionam apenas os respetivos subcasos.

| ID | Tarefa e evidência de conclusão | Dependências |
|---|---|---|
| TASK-STF-01 | David e Miguel revêm requisitos, FD/DD, cobertura parcial de FR-5, tarefas e AC. Confirmar decisões de domínio e registar acordos externos no review. | Contratos e specs atuais das funcionalidades. |
| TASK-STF-02 | Escrever e rever OpenAPI de gestão, versões para o editor e auditoria. Exemplos, formatos de erro, política de repetição e compatibilidade partilhada aprovados antes do código. | STF-01. Aplicar DD-03/04 confirmadas e alinhar o contrato com NET e ACC. Revisão contratual e ADR aplicável para qualquer nova decisão transversal. |
| TASK-STF-03 | Preparar testes vermelhos de AC-01–04 e AC-07–11 no Core com Postgres real, relógio e fixtures. Cobrir autorização, origem importada, vigência, concorrência, auditoria e rollback. Registar falha por asserção. | STF-02. NET-05/07 para calendário, esquema e dados. ACC-04/06/10 e ACC-08 para testes com auditoria real. Usar `createTestAccount()` nos testes com escrita, conforme ACC DD-08 aceite por David. |
| TASK-STF-04 | Implementar criação/publicação e recuperação das versões para o editor. Coordenar com NET, mantendo uma transação e o registo ACC. AC-01/03/07–10 e escrita em AC-04 passam nas partes acordadas. | STF-03; NET-05/07/18 para coordenação e materialização; ACC-10. FD-04 para revisão elegível. DD-03 e ADR-0009 integrado para repetição. |
| TASK-STF-05 | Implementar consulta autorizada e paginada sobre `audit_log` de ACC e criar o índice DD-04 numa migração STF expand-only própria. AC-02/04/11 passam na parte de leitura. | STF-03; ACC-04/06; DD-04, ADR-0010, infraestrutura #70 e contrato aprovado. |
| TASK-STF-06 | Ligar página de pessoal, editor e consulta de auditoria usando sessão ACC, com estados de autorização, sucesso e erro. Reproduzir AC-01/02/04/07 na aplicação. | STF-04/05 e ACC-13 para a sessão web; NET-11 para observar o plano publicado. |
| TASK-STF-07 | **Could.** Se a extensão for selecionada, definir e rever o contrato de escrita, testar em vermelho e implementar gestão de catálogo. AC-05 e regressão TP AC-11 verificam compra, retirada de venda e direitos. | STF-01/02 e ACC; OQ-4/DD-05, TP e validação da preservação de direitos com VAL quando aplicável. |
| TASK-STF-08 | **Could.** Contratualizar, testar em vermelho e implementar histórico composto. AC-06 demonstra recuperação do estado passado. | STF-01/02/04, OQ-2/DD-06, DIS e histórico NET. |
| TASK-STF-09 | Coordenar evidência local e integrada, registando comandos e resultados em `validation.md`. Com NET-22 provar a publicação e ambas as ordens da corrida. Com NET AC-21 e DIS AC-37 verificar preservação de eventos e vista efetiva no AC-12. Verificar correlação após OBS. | STF-04/05/06 para conclusão do núcleo. NET-22, DIS e OBS para as partes integradas. STF-07/08 para evidência Could se selecionadas. |

Fluxo local: 01 → 02 → 03 → 04/05 → 06 → 09. Em separado: 01/02 → 07, e 01/02/04 → 08. NET-22 é coordenação de provas, sem dependência circular de entrega entre implementação STF e materialização NET.

**Estado externo na main `6b4350f`:** #46 integra a PL6 NET e o domínio NET continua por implementar. #59 entrega ACC-04; #60 entrega ACC-06/10 e `audit.record`; #62 integra ADR-0009, ADR-0013 e ADR-0007; #63 entrega registo, login e fixtures ACC-08; #66 entrega compra idempotente, carteira e consumo de bilhetes; #70 entrega migrações em contentores; #72 entrega autenticação e sessão web. Os contratos STF, a implementação NET de calendário/persistência/materialização e a eventual prova real DIS/OBS ainda condicionam as tarefas indicadas. A branch STF recebe as entregas na ordem #51 → #52. O caso de março condiciona apenas o cenário aplicável.
