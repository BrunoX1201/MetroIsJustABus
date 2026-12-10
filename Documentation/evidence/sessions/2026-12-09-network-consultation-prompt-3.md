# Sessão S-20261209-D08 — Revisão independente da consulta da rede

| Campo | Valor |
|---|---|
| Data | 2026-12-09 |
| Membro responsável | David |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | review |
| Refs (FR/REQ/TASK/PL) | PL6 Parte 5, FR-1–4, REQ-NET-01–11, AC-01–22, R-01–10 |
| Autonomia (A0–A3) | A2 |
| Commits / PR | HEAD de referência `bdda15b`, main integrada `fe60843`, PRs #20, #33, #35–#38 |
| Esforço humano (min) | |

## Objetivo e contexto fornecido

Revisão independente dos artefactos NET preparados em D06 e D07, cruzando o enunciado, decisões e contratos com DIS, VAL e observabilidade. Consulta remota de leitura para os ADR-0003/0005/0008 e histórico dos PRs.

## Instruções representativas

1. «Não assumes que as decisões dos agentes anteriores estão corretas apenas porque foram documentadas.»
2. «A validação dos exemplos com Ajv não equivale à validação integral do documento.»
3. «Aguarda que eu decida individualmente aceitar, rejeitar ou adiar cada finding, com a respetiva justificação.»

## Resultado

A revisão apresenta dez findings com evidência, consequência e recomendação, a matriz dos 11 requisitos e 22 critérios, três cenários de testabilidade e a leitura das oito operações HTTP. Cada finding está por decidir. A divergência de identidade no registo DIS, a expansão do desvio com percursos versionados e a duplicação da integração HTTP têm gravidade alta.

## Intervenção humana

| # | Momento | Tipo (decisão / correção / desbloqueio / rejeição) | Descrição |
|---|---|---|---|
| — | Revisão | — | Decisões de aceitação ainda pendentes; correções da spec ficam sujeitas a autorização. |

## Findings e defeitos

| # | Descrição | Detetado por (humano / ai-self-review / testes / ci) | Decisão | Retrabalho |
|---|---|---|---|---|
| R-01–R-10 | Findings documentados em [review.md](../../../.ai/sdd/specs/network-consultation/review.md), §1. | ai-self-review | Por decidir | Pendente de decisão humana |

## Validação executada

- `git status --short --branch`, `git log` e `git rev-parse origin/main` confirmaram a branch, a base e as alterações prévias. `git ls-remote origin refs/heads/main` falhou por ligação indisponível; a consulta do PR #33 integrado e dos ADRs foi completada pelo conector GitHub.
- `python -` com pypdf de uma wheel já em cache extraiu as dez páginas do enunciado. As duas tentativas iniciais de importação a partir de diretórios temporários falharam.
- `python -` conferiu as contagens e chaves dos JSON, a hora mais tardia, as duas partidas simultâneas e as 148 passagens concretas das fixtures D0/D1. A ordenação topológica dos 22 nós NET e 19 DIS passou nos grafos locais. A revisão cruzada identificou dependências externas em falta.
- `node -` com YAML e Ajv 2020 de uma sessão anterior confirmou referências, oito operações, nove exemplos de parâmetros, 45 exemplos de resposta e quatro exemplos positivos de eventos. A tentativa de validação integral com o meta-schema oficial OpenAPI 3.1 em Ajv devolveu erros na resolução de `$dynamicRef`. A versão com a referência `#meta` ligada explicitamente em memória passou. A validação pelo meta-schema original ficou inconclusiva.
- `python -` com o módulo `csv` verificou 45 registos anteriores, disponibilidade de D08, preservação byte a byte da versão anterior como prefixo, 46 registos finais, 18 colunas e IDs únicos. `git diff --check` e verificação de espaços finais dos dois ficheiros novos.
- Os testes e build do projeto, CI e cenários de execução não foram executados nesta revisão documental.

## Reflexão (2–3 frases)

Cruzar requisitos e assinaturas separou as decisões confirmadas no PR #20 das propostas que ainda dependem de NET e DIS. O ensaio do OpenAPI mostrou a importância de verificar invariantes entre campos e de confirmar o comportamento do validador antes de atribuir os seus erros ao contrato.
