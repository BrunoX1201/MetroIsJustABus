# Sessão S-20261211-D09 — Instalação operacional da rede

| Campo | Valor |
|---|---|
| Data | 2026-12-11 |
| Membro responsável | David Gregório |
| Ferramenta / modelo | Codex / GPT-6 |
| Fase | implementation |
| Refs (FR/REQ/TASK/PL) | PL7, TASK-NET-07, REQ-NET-09, AC-15, ADR-0010/0014 |
| Autonomia (A0–A3) | A2 |
| Commits / PR | `111fbcc` (base Green) |
| Esforço humano (min) | |

## Objetivo e contexto fornecido

Completar o comando one-shot do seed e o empacotamento dos originais identificados na auditoria da NET-07. Documentar a chamada de deployment para coordenação no PR #65 e remover o aviso causado por consultas simultâneas na ligação observadora dos testes.

## Instruções representativas

- «Não misturar o seed com a migração do esquema.»
- «Não modificar unilateralmente esse script enquanto não existir coordenação com Gonçalo.»

## Resultado

Foi acrescentado o ponto de entrada compilável `seed-network.ts` e determinado o empacotamento dos originais apenas no runtime do Core. A execução real verificou que o comando funciona fora do diretório do projeto, termina após fechar o pool e repete sem escritas. O script de produção ficou por alterar. Os dois testes do comando e os 11 testes de armazenamento passaram.

## Intervenção humana

| # | Momento | Tipo | Descrição |
|---|---|---|---|
| 1 | Antes da implementação | Decisão | David aprovou a correção operacional e a serialização das leituras no teste. Reservou a alteração de deployment para coordenação com Gonçalo e a partilha da fixture para coordenação com João. |

## Findings e defeitos

| # | Descrição | Detetado por | Decisão | Retrabalho |
|---|---|---|---|---|
| 1 | A primeira compilação isolada nos testes Green falhou com TypeScript 6 (`TS5112`). | tests | Compilar com um projeto temporário que estende o `tsconfig.json` do Core. | Corrigido e revalidado. |

## Validação executada

Ver [evidência do comando](../../../.ai/sdd/specs/network-consultation/validation.md#task-net-07--comando-de-instalação-operacional). Os dois testes Red falharam na asserção de existência do ponto de entrada. O Green teve 13 sucessos. Na regressão, 234 passaram, zero falharam, 35 ficaram ignorados por ausência de RabbitMQ e 13 eram `todo` de OBS. O Docker Desktop estava indisponível e nenhum deployment foi executado.

## Reflexão

Testar o módulo compilado num subprocesso verificou a resolução das origens e a libertação de recursos no caminho operacional. A construção da imagem e o ensaio de deployment continuam necessários para fechar a verificação de entrega.
