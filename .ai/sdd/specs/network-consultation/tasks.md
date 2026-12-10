# Tarefas — Consulta da rede (`network-consultation`)

**Requisitos do projeto cobertos:** FR-1, FR-2, FR-3 · NFR-1, NFR-5, NFR-6 e NFR-8 transversais · **Estado:** proposta para revisão (PL6, Parte 4) · 2026-12-09

Referências: [requirements.md](requirements.md) (REQ, AC, FD, OQ) e [design.md](design.md) (DD). O PR #20 e o ADR-0006 estão integrados. A implementação do plano base começa após aprovação humana da respetiva PL6 e do [OpenAPI](../../../../backend/contracts/openapi/core-api.yaml). David é dono das tarefas NET, com as responsabilidades externas indicadas abaixo. A aprovação das sete interfaces é condição das partes DIS de NET-10/11. A aprovação do contrato HTTP enriquecido é condição de NET-14/20. As tarefas independentes do plano base podem avançar após a sua aprovação humana.

Regras para quem executa (humano ou agente):

- Uma tarefa de cada vez em commit/PR pequeno, com Conventional Commits e trailer `Agent-Session` para commits de agente.
- Testes primeiro. Executar os casos antes da implementação e registar a falha por asserção em `validation.md`. Falhas de ambiente ou carregamento não demonstram uma falha de aceitação.
- Alterações a testes e critérios de aceitação exigem justificação registada e aprovação humana.
- Os comandos abaixo são condições futuras de conclusão. `npx tsx --test` usa o executor existente e os caminhos propostos para os novos testes. A execução de integração requer PostgreSQL descartável configurado por `TEST_DATABASE_URL`.

**Alvo mínimo NET:** TASK-NET-01 a 13 e TASK-NET-15 a 19 e TASK-NET-21 nas partes NET. Demonstrar os AC do plano base, incluindo consulta pública na web por linha/paragem e viagem com horas ordenadas, materialização e previsão, dados operacionais, histórico local, erros e isolamento. **Aceitação integrada da §9.1:** AC-10 e AC-21 no detalhe exigem TASK-NET-14 e 20 com Miguel. A evidência de AC-19 (métricas), AC-20 (publicação) e AC-22 (validador) depende ainda dos respetivos módulos.

## Cobertura

| Projeto | Requisito | AC | Design | Tarefas de implementação | Tarefas de validação |
|---|---|---|---|---|---|
| FR-1 | REQ-NET-01 | AC-01, 08, 09 | §§2–4 | NET-09, 13 | NET-08, 12, 15, 16 |
| A-01, NFR-5 | REQ-NET-02 | AC-01, 02, 04, 05, 08, 09, 22 | §§4, 7 | NET-09, 11, 13, 18 (resolução local de AC-22) | NET-08, 10, 12, 15–17, 22 |
| FR-2 | REQ-NET-03 | AC-02, 03, 08, 09, 10, 14, 16, 18 | §§3–5 | NET-05, 11, 13, 20 | NET-04, 10, 12, 14–16, 17 |
| FR-3 | REQ-NET-04 | AC-04, 08, 09–12, 16, 17 | §§3–5 | NET-05, 11, 13, 18, 20 | NET-04, 10, 12, 14–17 |
| FR-2/3 | REQ-NET-05 | AC-05, 08, 09, 14, 18 | §§3–4 | NET-11, 13 | NET-04, 10, 12, 15–17 |
| FR-2/3, convenções | REQ-NET-06 | AC-06, 13, 14, 17, 19 | §§4, 7 | NET-03, 09, 11, 18, 19 | NET-02, 08, 10, 16, 17, 21 |
| D-05, DV-12, FR-23 | REQ-NET-07 | AC-07, 10, 20 | §§3–4, 7 | NET-07, 18, 20 | NET-06, 14, 16, 22 |
| FR-2/3 | REQ-NET-08 | AC-16–18, 22 | §§3–5, 7 | NET-11, 18 | NET-10, 16, 17, 22 |
| FR-1/2/3, DV-11 | REQ-NET-09 | AC-15 | §3 | NET-07 | NET-06, 16 (catálogo no ambiente de entrega) |
| NFR-1/5/6/8 | REQ-NET-10 | AC-09, 19 | §§7–9 | NET-03, 11, 19 | NET-02, 15, 16, 21 |
| FR-4/6/7/8 (integração) | REQ-NET-11 | AC-10, 21 | §4 | NET-11, 20 | NET-10, 14, 16 |

## Ordem e dependências

```text
01 → 02 → 03 → 06 → 07
01 → 04 → 05
01 + 03 → 08; 07 + 08 + marcador público ACC → 09
05 + 07 → 17 → 18
05 + 07 + 08 → 10; 09 + 10 + 18 → 11 (partes base; as partes DIS de 10/11 requerem acordo das assinaturas)
01 + 08 → 12; 09 + 11 + 12 → 13
03 + 11 → 21 → 19 (integração de métricas com OBS)
11 + 13 → 15
11 (leituras DIS) → DIS-09 → DIS-11
11 + acordo NET/DIS e contrato HTTP integrado → 14 → 20 (20 requer DIS-11)
07 + 18 + staff-management / ticket-validation / occupancy-usage → 22
03 + 05 + 07 + 09 + 11 + 13 + 15 + 19 → 16
```

Os números abreviam `TASK-NET-nn`. As evidências de 20 e 22 juntam-se a 16 quando as integrações estiverem disponíveis.

## Lista

| ID | Tarefa | Requisitos / AC | Área | Depende de | Concluída quando… |
|---|---|---|---|---|---|
| TASK-NET-01 | **Revisão humana e contratos.** Rever FD/DD, caminhos, schemas, alvo mínimo e aprovar a PL6 e o contrato do plano base. Registar separadamente os acordos de integração, antes das partes que os consomem. | Todos | Spec NET e OpenAPI | Revisor PL6 | Decisões em `review.md`, contrato revisto e AC rastreáveis. |
| TASK-NET-02 | **Fundação Red.** Verificar configuração, rollback, migração em vazio e mapeamento de erro: 500 genérico em falha interna inesperada e 503 com Retry-After em indisponibilidade temporária de dependência. | REQ-NET-06/10 | Core partilhado | 01 | `npx tsx --test backend/core-api/test/integration/foundation.test.ts` falha por asserção em lacunas da fundação. |
| TASK-NET-03 | **Fundação Green.** Reutilizar configuração, pool, transações, migrações e tratamento de erros. Coordenar fronteiras com Gonçalo e Bruno. | REQ-NET-06/10 | Core partilhado | 02 | Comando de 02 passa em BD descartável e Core passa no typecheck. |
| TASK-NET-04 | **Calendário Red.** Variantes, feriado, DST, horas estendidas e segundos. | AC-02/03/11/12/18 | Calendário | 01 | `npx tsx --test backend/core-api/src/modules/network/network-calendar.test.ts` falha por asserção. |
| TASK-NET-05 | **Calendário Green.** Selecionar variante, converter e delimitar o dia civil. | AC-02/03/11/12/18 | Calendário | 04 | Comando de 04 passa com os instantes exatos. |
| TASK-NET-06 | **Persistência e seed Red.** Exercitar esquema, FK, histórico local, os quatro JSON, partidas simultâneas e seed concorrente, repetição compatível sem escritas e rejeição atómica de instalação incompatível. | AC-07/15/20 (local) | PostgreSQL real | 03, ADR-0006 aceite | `npx tsx --test backend/core-api/test/integration/network-storage.test.ts` falha por asserção. |
| TASK-NET-07 | **Migrações e seed Green.** Oito tabelas, importação e fixtures independentes. | AC-07/15/20 (local) | Core, seed | 06 | Comando de 06 passa. Confirmar contagens, UUIDs, ordem, vigência e retenção após instalação e repetição. Duas instalações concorrentes deixam um conjunto íntegro; instalação incompatível reverte integralmente. |
| TASK-NET-08 | **Catálogo Red.** Rotas públicas, sequências, UUIDs e erros do catálogo, incluindo 400 invalid-id e 404 com o código aplicável. | AC-01/13 | HTTP Core | 01, 03 | `npx tsx --test backend/core-api/test/integration/network-catalog.test.ts` falha por asserção. |
| TASK-NET-09 | **Catálogo Green.** Montar listagens e detalhes públicos de linhas e paragens. | AC-01/13 | HTTP Core | 07, 08, marcador público de Bruno | Comando de 08 passa sem credenciais. |
| TASK-NET-10 | **Consultas Red.** Validar contrato, variantes, detalhe concreto e por horário/data, vazio, previsão e resultados mistos por paragem. Verificar a igualdade `id = tripId = trips.id` em concretos e nulidade dos dois IDs em previsões, nos detalhes, lista por linha e passagens, e testar as entradas inválidas de AC-06. Após acordo das assinaturas, exercitar com fixtures as sete funções NET/DIS, incluindo ausência de escrita em `occurrences` e distinção dos UUIDs recorrente e concreto. | AC-02–06/13/14/16–18 | HTTP Core | 05, 07, 08 | `npx tsx --test backend/core-api/test/integration/network-plans.test.ts` falha por asserção. |
| TASK-NET-11 | **Consultas Green.** Ligar a resolução de planos às listas, detalhes e passagens por data civil e, após acordo das assinaturas, exportar as sete funções de leitura com fixtures e sem escrita. A entrega das sete funções precede DIS-09. | AC-02–06/13/14/16–18 | HTTP Core | 09, 10, 18 | A parte pública de 10 passa para o plano base, incluindo ausência de escrita em previsões. A parte DIS de 10 passa após o acordo de assinaturas e antes da entrega das leituras a DIS-09. |
| TASK-NET-12 | **Frontend Red.** Navegação e estados de carregamento, vazio, erro e detalhe por ambas as identidades. | AC-08 | Web | 01, 08 | `npx tsx --test frontend/test/network-navigation.test.ts` falha por asserção. |
| TASK-NET-13 | **Frontend Green.** Ligar a web ao catálogo, horários e detalhes públicos. | AC-08 | Web | 09, 11, 12 | Comando de 12 e build web passam. AC-08 é reproduzido no browser pelo proxy. |
| TASK-NET-14 | **Perturbações Red.** Exercitar o detalhe persistido e previsão, chave horário/data, partida, cessação, zero escritas e distinção entre o alvo lógico e a ocorrência concreta. | AC-10/21 | Core, DIS | 11, acordo NET/DIS e contrato HTTP integrado | `npx tsx --test backend/core-api/test/integration/network-disruptions.test.ts` falha por asserção antes da ligação. |
| TASK-NET-15 | **Isolamento.** Comparar respostas de referência com notificações em execução e paradas. | AC-09 | Sistema | 11, 13, stack | `npx tsx --test backend/core-api/test/integration/network-isolation.test.ts` confirma equivalência. Registar paragem e reposição. |
| TASK-NET-16 | **Validação final.** Correlacionar AC, comandos e resultados. Registar integrações pendentes separadamente. | Todos | Spec NET e CI | 03, 05, 07, 09, 11, 13, 15, 19; 20 para AC-10/21; 22 para AC-20/22 integrados; infraestrutura OBS para métricas de AC-19 | `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` executados e resultados em `validation.md`. Verificar em ambiente de entrega, após carregar o seed operacional, que `GET /api/v1/lines` devolve U1, U2, U3, S1 e S2. Registar ambiente e resultado; confirmar CI com PostgreSQL e smoke conforme disponibilidade. |
| TASK-NET-17 | **Materialização Red.** Relógio controlado, limites, duas sessões, rollback, existência histórica e contexto interno. | AC-16/17/18/22 (local) | Serviço/repositório | 05, 07 | `npx tsx --test backend/core-api/test/integration/network-materialization.test.ts` falha por asserção. |
| TASK-NET-18 | **Materialização Green.** Implementar resolução, persistência elegível e previsão em memória. | AC-16/17/18/22 (local) | Serviço/repositório | 17 | Comando de 17 passa. Uma identidade e uma revisão completa após corrida, zero linhas após rollback. |
| TASK-NET-19 | **Observabilidade Green.** Integrar logs e propagação do trace do Core. Ligar métricas quando a infraestrutura estiver disponível. | AC-19 | Core, observabilidade | 21, Gonçalo para métricas | Comando de 21 passa para logs e correlação. Parte das métricas verificada com o módulo integrado. |
| TASK-NET-20 | **Perturbações Green.** Ligar resultados da vista efetiva ao detalhe e conservar o plano original. | AC-10/21 | Core, DIS | 14, `effectiveFor` real (TASK-DIS-11), acordo de responsabilidade com Miguel em relação a TASK-DIS-12 | Comando de 14 passa na integração real. Listas dependem de OQ-9. |
| TASK-NET-21 | **Observabilidade Red.** Exercitar sucesso, erro, trace e filtragem. | AC-19 | Core | 03, 11 | `npx tsx --test backend/core-api/test/integration/network-observability.test.ts` falha por asserção nas lacunas. |
| TASK-NET-22 | **Consumidores integrados.** Verificar publicação elegível e ambos os ordenamentos da corrida com materialização, invariantes de linha, variante e origem, e disputa concorrente da mesma identidade original por horários distintos. No fluxo VAL, verificar UUID concreto, chamada única de 3 s, `503` com `Retry-After`, repetição idempotente pelo cliente e a fronteira ACID de decisão, consumo, registo e ocupação. Preparar os casos antes das ligações. | AC-20/22 (integrados) | Sistema, STF e VAL | 07, 18, ADR-0001/0004; David (STF), João (VAL/ocupação) e Bruno (autenticação/bilhete) | Os cenários ponta a ponta de AC-20/22 passam com serviços e transações reais e os comandos ficam em PL7. |

## Tarefas bloqueadas ou condicionadas

- **Todas as tarefas de implementação:** revisão humana de `tasks.md` no Prompt 3. Gonçalo e Bruno coordenam a infraestrutura de arranque, CI e middleware público para evitar implementação duplicada.
- **NET-14/20:** os PRs #35/#38 estão integrados. As partes NET/DIS de NET-10/11 aguardam aprovação das assinaturas; DIS-09 consome as leituras entregues por NET-11. NET-20 consome DIS-11 e a atribuição da ligação em relação a DIS-12 continua por confirmar. O HTTP dos efeitos e REQ-DIS-16 exigem acordo conjunto. A asserção de expansão do evento de desvio requer a atualização do contrato por Miguel.
- **NET-19:** a correlação local pertence ao Core. Gonçalo coordena a verificação de métricas com o módulo de observabilidade.
- **NET-22:** publicação e auditoria são de David em `staff-management`. O fluxo do validador e a capacidade são de João em `ticket-validation` e `occupancy-usage`. Nenhuma destas implementações impede a entrega do plano base.
- **NET-16:** a prova de catálogo no ambiente de entrega requer seed operacional carregado. Em produção aplica-se o passo dedicado por base do ADR-0010 integrado, coordenado com a plataforma. A validação local pode decorrer independentemente.
