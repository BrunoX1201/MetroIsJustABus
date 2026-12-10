# Sessão S-20261209-D09 — Decisões humanas e correções NET

| Campo | Valor |
|---|---|
| Data | 2026-12-09 |
| Membro responsável | David |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | review |
| Refs (FR/REQ/TASK/PL) | PL6 Parte 5, R-01–R-10, AC-06/15–17/20–22, NET-01/06–11/14/16–18/20/22 |
| Autonomia (A0–A3) | A2 |
| Commits / PR | HEAD de referência `bdda15b`, main integrada `fe60843`. Consulta de #22, #31 e #33 e dos ficheiros remotos em main. |
| Esforço humano (min) | |

## Objetivo e contexto fornecido

Registar a decisão do David para cada finding de D08, aplicar as correções autorizadas na NET e preparar as ações externas. A branch local inclui a consolidação de D07 e a revisão D08.

## Instruções representativas

1. «Cada contrato específico deve estar aprovado antes da primeira tarefa que dele dependa.»
2. «Não considerar que o simples fecho de um PR resolve automaticamente uma questão.»
3. «Preservar os 46 registos anteriores, respetivos valores de esforço e referências históricas.»

## Resultado

Foram atualizados os quatro documentos NET, a entrada NET no índice SDD e as descrições OpenAPI de identidade e falhas. O plano base tem uma aprovação própria. A prova de seed passou a prever instalação concorrente, repetição sem escrita, incompatibilidade atómica e o catálogo de cinco linhas em entrega. A publicação tem verificação da identidade de origem e da corrida com materialização. O ADR-0010 integrado no PR #31 fixa o procedimento em produção; a spec aplica essa decisão. As questões externas e as mensagens preparadas constam do [review.md](../../../.ai/sdd/specs/network-consultation/review.md), §5.

## Intervenção humana

| # | Momento | Tipo (decisão / correção / desbloqueio / rejeição) | Descrição |
|---|---|---|---|
| 1 | Início da sessão | Decisão | David aceitou R-01, R-04, R-05, R-07 e R-09, adiou R-02, R-03, R-06 e R-08, e aceitou a parte interna de R-10. Autorizou apenas as correções NET correspondentes. |

## Findings e defeitos

| # | Descrição | Detetado por (humano / ai-self-review / testes / ci) | Decisão | Retrabalho |
|---|---|---|---|---|
| R-01–R-10 | Findings de D08, com decisões e justificações em `review.md`. | ai-self-review em D08 | Decisões registadas por finding | Correções NET autorizadas aplicadas; ações externas e aprovação PL6 pendentes. |

## Validação executada

- Consulta GitHub de leitura confirmou a integração de #22, #31 e #33. A spec OBS de main mantém decisões de revisão pendentes. O ADR-0010 aceita execução dedicada e bloqueada por base antes da nova cor, com compatibilidade e rollback aplicacional. Os ADR-0003/0005/0008 confirmam a fronteira das notificações.
- `python -` verificou 11 REQ, 22 AC, 22 tarefas NET e 19 DIS, presença dos AC na matriz e ordem topológica conjunta para as dependências NET/DIS verificadas. Os hashes dos ficheiros fora do âmbito, incluindo contrato de rede, ADRs, eventos e JSON originais, coincidiram com os do início da sessão.
- `node -` verificou oito operações, referências, nove exemplos de parâmetros, 45 exemplos de resposta, mapeamento de 500/503 e obrigatoriedade de `Retry-After` no 503. Confirmou também os instantes do exemplo de março e a aceitação de IDs distintos pelo schema isolado. O documento completo passou com a referência `#meta` ligada explicitamente em memória. O Ajv continuou a devolver 149 mensagens na tentativa com o meta-schema original; o resultado com esse meta-schema ficou inconclusivo. Formatos anotados não foram validados pelo Ajv nesta execução.
- O parser CSV verificou a preservação byte a byte dos 46 registos anteriores e a estrutura final de 47 sessões, com 18 colunas e IDs únicos. `git diff --check` e a verificação de espaços finais dos ficheiros editados foram executados.
- Os testes e build do projeto, CI e cenários de execução não foram executados nesta sessão documental.

## Reflexão (2–3 frases)

As decisões do David permitiram corrigir o que a NET controla e registar a condição exata para cada integração. A consulta do conteúdo integrado revelou uma política de migrações já aprovada e confirmou que o merge da spec OBS manteve trabalho de revisão em aberto.
