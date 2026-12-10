# Sessão S-20261210-D01 — Conciliação da PL6 de consulta da rede

| Campo | Valor |
|---|---|
| Data | 2026-12-10 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | docs; review |
| Refs | PL6; FR-1 a FR-4; R-01 a R-10; PR #20; PR #22; PR #29 a #31; PR #33; PR #34; PR #39 a #45 |
| Autonomia | A2 |
| Commits / PR | Base local `c695a1f`, main integrada `846e59b`. Alterações locais para revisão. |
| Esforço humano (min) | |

## Objetivo e contexto

Conciliar as alterações partilhadas da PL6 com a main integrada e reavaliar as dependências externas da D09.

## Instruções representativas

1. «Utilizar o OpenAPI aprovado de ticket-purchase como base do ficheiro partilhado.»
2. «Não fechar automaticamente findings adiados apenas porque um PR foi integrado.»
3. «Aguarda aprovação humana antes de qualquer commit, push ou abertura do PR.»

## Resultado

Os 12 ficheiros recuperados correspondem ao stash D09. Foram integradas oito operações NET no OpenAPI do Core, com `security: []` e `NetInternalError`. O índice SDD regista a revisão independente e a aprovação humana pendente. O índice de ADRs ganhou a referência ao PR #20 na entrada já aceite. O CSV passou de 57 a 62 registos, incluindo os quatro recuperados e esta sessão.

## Evidência e decisões por confirmar

| Origem | Estado D09 e evidência de 10/12 | Estado, ação e responsáveis |
|---|---|---|
| R-01 | Aceite e aplicado em NET. A FD-02 integrada e a do PR #41 (`f299162`) ainda dizem «Para uma viagem concreta, o pessoal indica o tripId». | Miguel deve explicitar na FD-02 e na interface de pessoal que o alvo é o UUID recorrente. O registo DIS e os testes NET-14/20 dependem dessa distinção. |
| R-02 e DIS R-05/OQ-6 | Adiado para percursos versionados. O PR #41 propõe restringir a expansão do evento a percursos com paragens não servidas. O contrato integrado ainda aplica a expansão ampla. | Miguel e David devem acordar a versão aplicável em intervalos finitos e abertos e o efeito de publicações posteriores. O contrato de eventos precede DIS-09/10/13, AC-34 e NET AC-21. |
| R-03 | Adiado. O design DIS integrado, DD-05 e §4.3, atribui a rota da viagem a David e coloca a função em DIS. O PR #41 propõe confirmar DD-05. NET-20 e DIS-12 continuam a sobrepor-se. | David e Miguel devem confirmar a ligação HTTP, a divisão com o frontend e a evidência conjunta de AC-26. NET-14/20 e DIS-11/12/15/16 dependem do acordo. |
| R-04 e sete interfaces | Aceite a separação da fundação. Os designs coincidem nas leituras propostas. A proposta do PR #41 deixa DIS OQ-3 pendente. | David e Miguel devem confirmar `findLines`, `findStops`, `findTrips`, `lineStopIds`, `tripsOfLine`, `tripsServingStop` e `occurrences`, incluindo ordenação e etiquetas com publicação futura. Condiciona as partes DIS de NET-10/11 e DIS-09/11. |
| R-05 NET | Aceite. A incorporação preserva Problem Details, 400/404/500/503, `Retry-After` e as invariantes de identidade descritas no contrato. | David e revisor PL6 verificam o contrato base. NET-02/08/10 mantêm as verificações de implementação. |
| R-06 | Adiado. DV-11 continua a definir o avanço na lacuna de março. As fontes consultadas não decidiram a aceitação de um plano quando duas passagens ficam invertidas em UTC. | David e equipa devem decidir o tratamento antes de fixar a aceitação do caso-limite e a validação de publicação STF. |
| R-07 | Aceite. AC-15 e NET-06/07/16 preservam importação atómica, concorrência, vigência e UUIDs. ADR-0010, PR #31, fixa o procedimento de migração. | David e Gonçalo devem verificar em entrega as cinco linhas após o carregamento operacional. |
| R-08 | Adiado. OBS AC-01/02 exige ID novo para pedidos públicos e confiança só em chamada interna autenticada. AC-05/07 cobre métricas e latência. AC-08 diagnostica Core parado via VAL e AC-09 distingue a falha de notificações. AC-11 segue a correlação Core, relay e consumidor. ADR-0003/0005/0008 fixam a independência do broker e do consumidor. | David e Gonçalo devem confirmar NET-21/19 para logs JSON, filtragem e correlação, NET-15 para isolamento e NET-16 com OBS-06/08 para métricas, latência e diagnóstico em stack. O ensaio específico de RabbitMQ e a divisão local/integrada aguardam acordo, contratos OBS, ADR-0011 e stack. |
| R-09 | Aceite. NET-22 conserva verificações de corrida com publicação/materialização e identidade de origem, com as oito tabelas do PR #20. | David, na fronteira NET/STF, deve obter evidência integrada da publicação. |
| R-10 | Correção interna aplicada. O contrato do PR #25 define `publicRoute()`. Os PRs #42–#44 propõem configuração, pool/transações, migração e testes. O auxiliar de token do #44 só assina tokens para testes. | David, Bruno e Gonçalo devem acordar a fundação partilhada e Bruno deve coordenar a entrega do marcador com ACC. Dependem desse acordo NET-03/09, a reutilização por TP e a disponibilização de auth partilhada. |
| Vista efetiva HTTP | Plano base no OpenAPI. NET design §4 mantém a proposta para os dois detalhes, incluindo `plannedAt`, estado e `expectedAt` para atraso. | David e Miguel devem aprovar a representação, atualizar primeiro o OpenAPI e alinhar AC-10/21 com DIS AC-13/19/26. |
| REQ-DIS-16 | Listas com efeitos continuam propostas em DIS OQ-5, também no PR #41. | David e Miguel decidem o âmbito das duas listas e o calendário de passagens atrasadas que cruzam a meia-noite. Condiciona DIS-19/AC-35. |
| Contexto VAL | O PR #20 estabelece a identidade concreta. O PR #45 (`4ee55d9`) propõe seleção por linha/data, filtro `materialized = true` e `404` para UUID concreto inexistente. | João e David devem confirmar o fluxo e o uso de resolução interna quando aplicável. O revisor de VAL deve confirmar FD-02/OQ-1. NET-22 depende da integração VAL/ocupação. |
| Revisor NET | OQ-8 pendente. A designação de Bruno no PR #45 diz respeito à revisão VAL. | David e equipa designam o revisor NET, que confirma FD/DD, OpenAPI e tarefas em NET-01 antes da implementação. |

## Intervenções humanas e defeitos

Não houve decisões humanas adicionais durante a execução. O primeiro script de junção encontrou uma secção aninhada ao procurar o cabeçalho global e parou antes de escrever. A pesquisa foi corrigida para exigir o início de linha. O primeiro padrão para a linha SDD também parou antes de escrever e foi corrigido para corresponder ao último separador da linha.

## Validação executada

- `git branch --show-current`, `git status --short`, `git stash list`, `git --no-pager log -5 --oneline` e `git diff --stat fe60843..846e59b` confirmaram a origem da conciliação. Comparação Python com os blobs do stash confirmou 5 ficheiros na árvore principal e 7 na terceira árvore, normalizando CRLF.
- `node -` com YAML em modo de chaves únicas e Ajv 2020 das ferramentas temporárias existentes confirmou OpenAPI 3.1.0, 151 referências internas resolvidas, 12 operation IDs únicos e equivalência estrutural de paths e componentes de origem. Validou 45 exemplos de resposta, 9 de parâmetros e 8 de cabeçalhos NET, e 23 de resposta, 1 de pedido, 1 de parâmetro e 4 de cabeçalhos TP, contando ocorrências reutilizadas por operação. As sete referências a exemplos de componentes foram exercitadas. A verificação semântica incluiu os IDs materiais e nulos em exemplos inline. A igualdade com o valor persistido fica para os testes de implementação.
- O meta-schema oficial integral não foi validado nesta sessão. O URL oficial ficou inacessível pela ferramenta web e a consulta de caminhos alternativos pelo GitHub devolveu 404. Os schemas de componentes passaram isoladamente em Draft 2020-12. Ajv ignorou os formatos `uri` e `uri-reference`; os formatos `uuid`, `date` e `date-time` tiveram verificações locais.
- `python -` com `csv.reader` confirmou 57 → 61 → 62 registos, IDs únicos, 18 colunas e igualdade dos registos integrados. `graphlib.TopologicalSorter` confirmou ausência de ciclos locais. Comparação da matriz confirmou as 22 associações de AC aos 11 REQ. Foram contadas 22 tarefas, 10 findings decididos e oito tabelas citadas no contrato e design.
- A consolidação do PR #20 foi conferida no guia de contratos, modelo de rede, plano da equipa, próximos passos e índice de ADRs. A leitura dos quatro JSON confirmou 39 paragens e 1 025 horários, distribuídos por DU (459), Sab (302) e Dom (264). Os UUIDs de referência e as regras de seed, janela e histórico foram conferidos documentalmente.
- Histórico local e consulta GitHub em leitura confirmaram os oito merges até `846e59b` e o estado aberto dos PRs #41 a #45. A consulta direta com `git ls-remote` falhou por falta de ligação a GitHub.
- `git diff --check` terminou com código 0. Não foram executados lint, typecheck, testes de aplicação, build ou smoke nesta sessão documental.

## Reflexão

A comparação estrutural permitiu conciliar dois contratos que evoluíram em paralelo. A evidência dos PRs abertos ajudou a delimitar as perguntas de revisão sem alterar as decisões D09.
