# Requisitos — Gestão pelo pessoal (`staff-management`)

**Cobertura:** FR-5 (parcial), FR-9 (gestão), FR-22 (consulta e autoria STF), FR-23 (retenção e consulta adicional) · **Fluxo §9.1:** suporte à Consulta da operação.
**Dono:** David Gregório · **Preparação inicial:** Gonçalo Silva · **Revisor formal indicado:** Miguel Pereira · **Sigla:** STF
**Estado:** PL6 preparada para revisão independente · 2026-12-10.
**Fonte autoritativa:** [enunciado v1.1](../../../../Automated_Software_Development_Project_Complete.v1.1.pdf). E = explícito, I = inferência, D = decisão de projeto, FD = decisão funcional local.

## 1. Descrição e âmbito

- Como pessoal de operação, quero criar um horário recorrente e publicar uma nova versão das suas horas para atualizar a consulta pública sem perder o plano anterior.
- Como pessoal de operação, quero localizar operações por entidade e identificador para saber quem atuou, quando e com que ação.
- Como pessoal de operação, quero gerir os tipos de bilhetes disponíveis preservando os direitos já adquiridos (*Could*).
- Como pessoal de operação, quero consultar a evolução do plano e as perturbações terminadas que lhe eram aplicáveis (*Could*).

**Should:** editor simples sobre linhas, paragens, sentidos e percursos existentes, publicação explícita, retenção e consulta de auditoria. FR-5 tem cobertura parcial: a administração de linhas, paragens e topologia fica fora deste alvo mínimo e continua abrangida pelo FR-5 amplo. **Could:** gestão de catálogo e vista histórica composta. A retenção aplica-se desde o núcleo.

| Fronteira | Responsabilidade |
|---|---|
| NET | Catálogo base, seed, calendário, materialização e consulta pública. STF orquestra a escrita autorizada reutilizando a propriedade de rede no Core. |
| ACC | Conta, papéis, middleware, migração de `audit_log` e `audit.record`. STF consome a escrita e disponibiliza a leitura de pessoal. |
| DIS / NOT | Sobreposição e eventos de perturbação e entrega de notificações. A publicação altera o plano original e conserva os eventos existentes. |
| TP / VAL | Compra, carteira e consumo de direitos. VAL usa `trips.id` e conserva referências concretas. STF pode gerir tipos no recorte Could. |
| OBS | Correlação e telemetria. O histórico de ações de pessoal pertence à auditoria de domínio. |

## 2. Fontes

| Ref. | Fonte | Uso |
|---|---|---|
| S-1 | Enunciado p. 7, manutenção da rede e horários pelo pessoal e consulta de planos publicados | FR-5 e identidade do plano |
| S-2 | Enunciado p. 7, informação de bilhética e tipos com condições distintas | FR-9 e proteção NFR-7 |
| S-3 | Enunciado pp. 7–8, ciclos de vida e contexto histórico da operação | FR-23 e retenção |
| S-4 | [Requisitos §§4, 5, 8, 9](../../../../Documentation/Requirements.md) e [plano da equipa](../../../../Documentation/plans/2026-12-05-plano-equipa.md) | FR-22, delimitação do alvo mínimo, NFR-5/6/7 |
| S-5 | [Decisões DV](../../../../Documentation/plans/duvidas.md), [modelo NET](../../../../backend/contracts/network-model.md), [ADR-0006](../../../../Documentation/adr/0006-versioned-schedules-and-operational-overlays.md) | D-05, DV-03/10/11/12, vigência, versões, identidades |
| S-6 | [Contrato ACC](../../../../backend/contracts/auth-token.md), [ADR-0012](../../../../Documentation/adr/0012-default-deny-routing-and-shared-problem-details.md), [ACC](../accounts-access/design.md) | Acesso, erros e transação de auditoria |
| S-7 | [Contrato TP](../../../../backend/contracts/tickets.md), [TP AC-11](../ticket-purchase/requirements.md), DV-01/15 | Condições adquiridas e preço em vigor na compra |

## 3. Atores, entradas, saídas e dependências

| Elemento | Descrição |
|---|---|
| Atores | Conta `staff` autenticada. Visitante e passageiro exercitam as recusas. |
| Entradas | Linha, percurso, sentido, variante e horas locais para criação. Horário lógico, revisão de referência e horas para edição. Data de serviço inicial para publicação. Filtros de auditoria. |
| Saídas | Identidade do horário publicado, revisão aplicável e passagens. Versões anteriores recuperáveis. Registos de autoria autorizados e erros Problem Details. |
| Dependências | NET-05/07/11/18/22 para calendário, dados, consulta, materialização e prova conjunta. ACC-04, ACC-06/08/10 e sessão web de ACC. TP e DIS para extensões/integração, OBS para correlação. O estado real está nas tarefas. |

## 4. Ambiguidades, pressupostos e decisões

**Herdado:** oito tabelas NET, UUID v7, vigência sem retroatividade, imutabilidade do conteúdo publicado, janela de materialização independente da vigência, DV-11 para Lisboa e UTC, papéis DV-10 e retenção DV-12. ADR-0012 delega autorização e Problem Details à infraestrutura comum. ADR-0006 distingue garantias aceites da política detalhada de elegibilidade ainda sujeita a acordo. O acordo DD-13 DIS integrado mantém a vista efetiva sobre o plano aplicável e conserva eventos gravados.

| ID | Questão / decisão | Fundamento e impacto | Estado |
|---|---|---|---|
| FD-01 | OQ-1/R-01. Criar uma série recorrente no Core com novo `scheduleId` e origem nula. Editar horas na série existente, preservando sentido, percurso e variante. Outra variante é outra série. | Modelo NET/DV-11, FR-5. A ocorrência concreta deriva do horário. REQ-01/02/07, STF-02/04. | Confirmado por David no Passo 1. Revisão independente pendente. |
| FD-02 | OQ-1/R-06. Usar catálogo existente; adiar gestão administrativa de linhas/paragens e histórico próprio de topologia. | Alvo mínimo do plano e prioridade Must de NET. FR-5 continua parcial. STF-04/06. | Confirmado por David no Passo 1. |
| FD-03 | OQ-2. Publicação explícita sem gestão de rascunhos persistentes. Reter revisões e passagens e preservar a distinção pelo `published_at`. | D-05, DV-12, ADR-0006. REQ-02/07, STF-02/04. | Confirmado por David no Passo 1; vigência e retenção herdadas. |
| FD-04 | OQ-2/R-01. Para uma ocorrência materializada, exigir versão aplicável e ambas as partidas, vigente e recalculada, estritamente posteriores à publicação. | ADR-0006 e NET AC-20/OQ-13. REQ-02/08, STF-03/04 e NET-22. | Aceite pelo responsável STF e confirmada por Miguel e João (2026-12-11, R-11). |
| FD-05 | OQ-2. Ambos os POST exigem `Idempotency-Key`. A mesma chave e hash devolvem a resposta original; hash diferente devolve `409 idempotency-key-reused`, sem efeitos. | D-08, ADR-0009 e DD-03. REQ-08, STF-02/03/04. | Confirmado por Bruno e David; revisão independente pendente. |
| FD-06 | OQ-3/R-02. Só `staff` consulta auditoria por `entity`/`entityId`. Autoria vem do token e a escrita participa na transação do domínio. | Plano STF/ACC, DV-10, NFR-5/6. REQ-01/03/04, STF-04/05. | Autoria e filtros-base confirmados por David; granularidade, projeção e paginação confirmadas por Bruno e David em DD-02/04. |
| FD-07 | OQ-4/R-03. Criação, novas versões de preço/condições e retirada de venda ficam Could, sobre o modelo TP. | FR-9, NFR-7, DV-15, TP DD-01/AC-11. REQ-05, STF-07. | Could confirmado por Bruno e David. Contrato de escrita adiado até decisão de executar STF-07. |
| FD-08 | OQ-2. Recuperar versões do plano. A vista composta de linha/viagem com perturbações terminadas é Could. | FR-23/DV-12 e plano. REQ-02/06, STF-04/08. | Confirmado por David e Miguel (R-11). Recorte temporal da extensão adiado até se decidir executar STF-08. |
| FD-09 | OQ-2. Preservar sobreposição DIS. A publicação pode alterar o plano aplicável à vista em leitura e conserva eventos anteriores, sem gerar eventos DIS/notificações automaticamente. | DV-03/09, ADR-0006, DD-13 DIS e NET AC-21 integrados. REQ-09, STF-09. | Regra integrada no #41/#46. Salvaguarda de intervalos longos continua em NET OQ-9. |

## 5. Requisitos

| ID | Requisito | Origem | Prioridade |
|---|---|---|---|
| REQ-STF-01 | Proteger as operações de gestão e leitura de pessoal no Core, com autorização explícita de `staff`. | I/D — FR-5/22, DV-10, NFR-5, FD-06 | Should |
| REQ-STF-02 | Publicar uma nova versão e conservar versões, passagens e referências anteriores. Nas revisões concretas elegíveis, manter `trips.id` e ligar a nova revisão à versão exata do horário. | E/D — FR-5/23, D-05, DV-12, FD-03/04/08 | Should |
| REQ-STF-03 | Gravar exatamente um registo de auditoria por criação ou publicação, com autor do token, ação `schedule.create` ou `schedule.publish`, entidade `schedule`, `entityId = scheduleId`, instante UTC da BD e `after` definido em DD-02. Participa na mesma transação. | D — FR-22, NFR-6, DV-10, FD-06 | Should |
| REQ-STF-04 | Permitir apenas a `staff` consultar auditoria por entidade/ID com autor, ação e instante e uma projeção sem dados sensíveis desnecessários. | I/D — FR-22, NFR-5, FD-06 | Should |
| REQ-STF-05 | Gerir tipos através de versões e retirar tipos de venda preservando os direitos, versão e preço pago dos títulos emitidos. | E/D — FR-9, NFR-7, DV-15, FD-07 | Could |
| REQ-STF-06 | Disponibilizar uma vista histórica de planos de linha/viagem e perturbações terminadas relevantes. | I/D — FR-23, DV-12, FD-08 | Could |
| REQ-STF-07 | Permitir criar uma série e editar as horas de uma série sobre o percurso existente numa página de pessoal, com publicação e vigência explícitas. | E/FD — FR-5 parcial, FD-01/02/03 | Should |
| REQ-STF-08 | Rejeitar retroatividade e conflitos, preservar os invariantes de origem e coordenar publicação e materialização atomicamente. Ambos os POST aplicam ADR-0009 para impedir efeitos duplicados e devolver a resposta original em repetição válida. | D/FD — ADR-0006/0009, contrato NET, FD-04/05 | Should |
| REQ-STF-09 | Preservar os registos DIS e deixar a vista efetiva usar o plano que a NET apresenta. | D — DV-03/09, DD-13 DIS, FD-09 | Should (prova integrada) |

## 6. Cenários de aceitação

Fixtures: catálogo e séries NET isolados, relógio controlado em Lisboa, PostgreSQL real e contas `staff` e `passenger` de ACC. Resultados de HTTP propostos aguardam STF-02. As pré-condições de aprovação estão assinaladas.

| ID | Requisito | Dado / Quando / Então |
|---|---|---|
| AC-01 | REQ-STF-01/02/07 | **Dada** uma série publicada, **quando** `staff` muda as horas e publica com vigência válida, **então** existe uma versão publicada com novo ID de revisão e o mesmo `scheduleId`. A versão anterior e todas as passagens permanecem recuperáveis. A edição conserva sentido, percurso e variante. |
| AC-02 | REQ-STF-01/04 | **Dados** um visitante e um passageiro, **quando** tentam escrever ou consultar auditoria, **então** recebem `401` e `403` respetivamente, em Problem Details. O visitante recebe `WWW-Authenticate: Bearer`. Nenhum registo é devolvido e nenhuma linha do plano ou da auditoria é criada. |
| AC-03 | REQ-STF-02/08 | **Condicionado a FD-04. Dadas** ocorrências materializadas com partida vigente já ocorrida, nova partida igual ou anterior à publicação, ou nova versão inaplicável, **quando** se publica, **então** conservam revisão corrente, passagens e `tripId`. Uma ocorrência elegível recebe uma única revisão corrente e passagens completas, com o mesmo `tripId` e FK para a versão exata. |
| AC-04 | REQ-STF-03/04 | **Dados** uma criação, uma publicação e registos de outras entidades/IDs, **quando** `staff` consulta o par conhecido, **então** lê apenas os registos correspondentes com autor, ação e instante UTC, sem `after` nem dados pessoais desnecessários. Na BD, cada operação confirmada tem um registo com o autor do token, ação `schedule.create` ou `schedule.publish`, `entity: schedule`, `entityId: scheduleId` e apenas `scheduleVersionId`, `effectiveFrom` e `revisedTripIds` no `after`. |
| AC-05 | REQ-STF-05 | **Could/OQ-4. Dado** um título adquirido, **quando** se altera preço e condições do tipo, **então** uma compra posterior usa a nova versão e o título anterior mantém preço, versão e condições. **Quando** se retira o tipo de venda, **então** uma nova compra é recusada e o título anterior conserva os seus direitos. |
| AC-06 | REQ-STF-06 | **Could/OQ-2. Dada** uma viagem com revisão posterior e uma perturbação terminada, **quando** se consulta o instante histórico acordado, **então** a vista identifica a revisão, passagens e perturbação aplicável ao recorte, preservando o plano atual. |
| AC-07 | REQ-STF-02/07 | **Dado** um percurso existente, **quando** `staff` cria e publica uma série pela página, **então** obtém novo UUID v7 de horário, origem nula e versão publicada. Antes da confirmação a edição local não altera consultas NET. Com vigência fora da janela de materialização, NET pode devolver a previsão sem criar ocorrência. |
| AC-08 | REQ-STF-03/08 | **Dada** uma publicação válida, **quando** falha a escrita de auditoria ou se força uma falha depois do registo e antes do commit, **então** versão, passagens, revisões correntes, auditoria e reserva da chave regressam ao estado inicial. Conta do token inexistente segue ACC FD-12, `401` e rollback. Os restantes testes de escrita usam `createTestAccount()` para satisfazer a FK de ACC DD-08, aceite por David para STF. |
| AC-09 | REQ-STF-02/03/08 | **Dada** uma série, **quando** duas publicações com chaves distintas disputam a mesma vigência, **então** confirma-se apenas uma; uma publicação retroativa é recusada. **Dados** pedidos aos dois POST, **quando** se repete a mesma chave e hash, mesmo em concorrência ou após perda de resposta, **então** devolve estatuto e corpo originais com `Idempotency-Replayed: true`, sem duplicar séries, revisões ou registos de auditoria. Com a mesma chave e hash diferente, devolve `409 idempotency-key-reused` em Problem Details e nenhum efeito. Chave ausente ou inválida dá `400`. Uma falha revertida permite reavaliar o pedido com a mesma chave. |
| AC-10 | REQ-STF-02/08 | **Dados** publicação e materialização concorrentes, **quando** se força cada ordem de confirmação, **então** existe uma única identidade por horário/data e cada revisão confirmada está completa e referencia a versão exata. O resultado corrente elegível nas duas ordens depende de FD-04. Uma disputa pela mesma origem importada não associa o ID a duas séries. |
| AC-11 | REQ-STF-04 | **Dados** registos com o mesmo instante e mais de uma página, **quando** se percorre a consulta com filtros fixos, **então** a ordem `at DESC, id DESC` é determinística e não há duplicados. O limite predefinido é 25, aceitando 1 a 100. Filtro inválido, cursor inválido ou limite fora do intervalo são recusados segundo o OpenAPI aprovado. Conferir na migração STF o índice DD-04. |
| AC-12 | REQ-STF-09 | **Dado** um efeito DIS sobre uma partida e um evento já gravado, **quando** uma publicação altera o plano aplicável, **então** o efeito é avaliado sobre o plano mostrado por NET, o evento anterior mantém-se e a publicação não emite novo evento DIS. Prova integrada com DIS AC-37 e NET AC-21, dependente da política elegível aplicável. |

## 7. Requisitos não funcionais

**NFR-5/6:** autorização no Core, projeção mínima e correlação OBS após integração (ADR-0011). **NFR-7:** condições dos bilhetes emitidos verificadas em AC-05. **NFR-3/D-08:** aplicar a política aprovada aos pedidos repetíveis. **NFR-1:** a publicação e leitura do plano mantêm notificações fora do percurso síncrono.

## 8. Questões em aberto

| ID | Resposta ou bloqueio | Confirmação |
|---|---|---|
| OQ-1 | Editor recorrente, sem edição avulsa no mínimo. A publicação pode rever uma ocorrência através de nova revisão concreta, mantendo a identidade. | FD-01/02 confirmadas por David. Miguel revê a PL6. |
| OQ-2 | Publicação, vigência, histórico e atomicidade seguem NET. Repetição e granularidade confirmadas em DD-03/02. A confirmar duplo corte e recorte da consulta histórica. A inversão de março segue NET R-06/OQ-11, com DV-11 vigente. | Elegibilidade (`FD-04`) confirmada por Miguel e João (2026-12-11). Miguel para histórico e integração DIS. Condiciona os subcasos respetivos. |
| OQ-3 | Acesso, filtros-base, granularidade e projeção/paginação de auditoria confirmados. O índice entra em migração STF própria. | Bruno e David confirmaram DD-02/04. STF-02 formaliza filtros, erros e exemplos do contrato; Miguel revê. |
| OQ-4 | Gestão do catálogo Could sobre TP, com preservação de direitos desde o início. | Contrato de escrita adiado até à decisão de executar STF-07. O núcleo STF é independente. |
