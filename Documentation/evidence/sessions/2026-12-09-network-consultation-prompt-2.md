# Sessão S-20261209-D06 — Consulta da rede, Prompt 2

| Campo | Valor |
|---|---|
| Data | 2026-12-09 |
| Membro responsável | David |
| Ferramenta / modelo | Codex |
| Fase | design |
| Refs (FR/REQ/TASK/PL) | PL6, FR-1/2/3, REQ-NET-01–11, ADR-0006, PR #20 |
| Autonomia (A0–A3) | A2 |
| Commits / PR | Base `a621946`, merge de referência `2a1a82d` (PR #20) |
| Esforço humano (min) | |

## Objetivo e contexto fornecido

Atualizar os requisitos, o design e as tarefas NET após a aprovação do contrato de rede de Dia 0. Produzir o OpenAPI da consulta pública seguindo o steering, os modelos SDD e as decisões dos consumidores.

## Instruções representativas

- «A janela limita exclusivamente a criação de ocorrências concretas.»
- «Não eliminar os critérios de aceitação antigos que continuem válidos como testes de fixtures isoladas.»
- «Não implementar nenhuma tarefa nesta sessão.»

## Resultado

Spec NET preparada para Prompt 3, OpenAPI do plano base, matriz projeto → REQ/AC → design → tarefas e registo das integrações externas. A aprovação de Miguel, João e Gonçalo no PR #20 e a confirmação de Miguel das 18h36 foram consultadas no GitHub. #35 e #38 estavam abertos. O âmbito de efeitos nas listas e a representação HTTP integrada carecem de revisão.

## Intervenção humana

A sessão aplicou as decisões humanas já registadas no PR #20 e as restrições de âmbito dadas pelo David. A revisão independente da spec e do OpenAPI fica pendente.

## Findings e defeitos

| # | Descrição | Detetado por | Decisão | Retrabalho |
|---|---|---|---|---|
| 1 | Os estados do índice do ADR, do contrato e do plano continuam a indicar revisão das decisões aceites. | Comparação local com o GitHub | Propor atualização documental em seguimento. | Ver abaixo. |
| 2 | A primeira verificação dos JSON usou quantidades erradas de horários por variante no próprio script. | Asserção local | Corrigir para DU 459, Sab 302 e Dom 264 segundo as fontes e o contrato. | Reexecutada com sucesso. |
| 3 | O comando inicial de validação OpenAPI não encontrou o Ajv 2020 local. | Execução local | Recuperar YAML e Ajv 8.20.0 da cache npm para um diretório temporário. | Validou YAML, parâmetros, referências e exemplos. O validador integral de OpenAPI não estava disponível. |

## Validação executada

- `git rev-parse --short HEAD`, `git show -s --oneline 2a1a82d` e `git merge-base --is-ancestor 2a1a82d HEAD` confirmaram a base e a inclusão do merge.
- Scripts ad hoc via `python -` validaram contagens dos quatro JSON, unicidade de origem e exemplos. Foram comparados 6 percursos e os 18 horários da fixture com os JSON, as 148 passagens de D0/D1 e os instantes dos cenários de Portagem, madrugada e DV-11.
- Script ad hoc via `node -` leu o YAML e verificou 8 operações, parâmetros, referências e 45 exemplos de resposta com Ajv. Um plano que misturava previsão e UUID concreto foi recusado.
- `git diff --check` e a verificação de espaços finais dos ficheiros novos foram executados. O CSV foi lido por parser, preservando as linhas existentes e com ID novo único.
- Ficam para PL7 os testes de execução, PostgreSQL, browser, isolamento, métricas e integrações. Os testes e build do projeto não foram executados neste trabalho documental.

## Seguimento documental

- Em `Documentation/adr/README.md`, marcar ADR-0006 como **aceite** e ligar ao ADR. O cabeçalho do ADR já diz **Accepted**. A linha de decisores, a secção de propostas e a nota de IA refletem o momento da submissão. Registar o fecho no índice ou numa nota de seguimento compatível com a regra de não reescrever ADRs aceites.
- Em `backend/contracts/README.md`, marcar o contrato de rede como aceite no PR #20. Atualizar os parágrafos de modelo/seed que descrevem como pendentes a janela, previsões, vigência de instalação, revisão de ocorrências e aprovação do modelo.
- Em `backend/contracts/network-model.md`, atualizar o estado e a linguagem em «Estado das decisões», «Revisão de ocorrências materializadas», «Janela de criação e respostas HTTP», «Compatibilidade», «Seed operacional», «Representações JSON», «Etiquetas», «Integridade do alvo recorrente» e «Garantias e questões pendentes». Registar a FK ancorada na revisão 1, o invariante de publicação, a chave de `effectiveFor` e a etiqueta confirmada. Remeter o alinhamento de eventos para #35 e o desenho de DIS para #38. A vigência efetiva do seed na instalação tem regra aprovada. A proveniência temporal original do conjunto ainda pode ser confirmada.
- Em `Documentation/plans/2026-12-05-plano-equipa.md`, atualizar a aprovação do modelo e a redação da janela, referenciar as dependências DIS e completar as contagens do catálogo. Em `proximos-passos.md`, corrigir para Gonçalo a origem dos JSON. Atualizar o estado da spec no índice SDD após revisão PL6.
- Miguel decide e regista o seguimento de OQ-9 com David. O evento atual em `main` ainda tem a representação antiga. O alinhamento depende de #35 e #38 e da confirmação da regra de desvio no contrato de eventos.

## Reflexão

O contrato aprovado e o comentário de consumidor deram base para fechar os casos de identidade e calendário. A verificação direta dos JSON e dos exemplos reduziu o risco de confundir a fixture com o seed operacional. A validação de implementação fica para os testes Red/Green e para a integração real.
