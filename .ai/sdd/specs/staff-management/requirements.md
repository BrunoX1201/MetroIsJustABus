# Requisitos — Gestão pelo pessoal (`staff-management`)

**Requisitos do projeto cobertos:** FR-5, FR-9 (gestão do catálogo), FR-22 (consulta da auditoria), FR-23 (histórico)  
**Fluxos da secção 9.1 cobertos:** extensão da consulta da operação; não assume um cenário autónomo de compra/validação  
**Dono:** David Gregório · **Revisor:** Gonçalo Silva · **Sigla:** `STF`  
**Estado:** rascunho de preparação (PL6), 2026-12-10; decisões do dono pendentes  
**Fonte autoritativa:** enunciado v1.1, pp. 7–8; `Documentation/Requirements.md` §§4.1–4.3; ADR-0006; DV-10/DV-12.

## 1. Descrição e âmbito

Como membro do pessoal, quero alterar o plano operacional e consultar a autoria e o histórico sem apagar o plano anterior; como passageiro, não posso executar ações reservadas.

### 1.1. Dentro do âmbito

- FR-5, alvo mínimo: criar/alterar horários e viagens, preservando revisões e passagens anteriores; interface de pessoal simples.
- FR-22: consultar o `audit_log` por entidade/ID, apenas como `staff`. A escrita do registo pertence ao módulo `audit` de ACC e às transações de cada domínio.
- FR-9, gestão do catálogo de bilhetes, e FR-23, vista de histórico composto, têm prioridade inferior no plano da equipa.

### 1.2. Fora do âmbito

| Assunto | Onde fica | Motivo |
|---|---|---|
| Consulta pública do plano | `network-consultation` (#46) | NET é dono dos endpoints de leitura. |
| Autenticação, papéis e escrita da auditoria | `accounts-access` (#49) | STF consome `requireRole('staff')` e `audit.record(tx, …)`. |
| Efeitos das perturbações | `disruptions` (#41 e spec integrada) | Sobreposição sem apagar o plano, segundo ADR-0006. |
| Venda, emissão e direitos adquiridos | `ticket-purchase` | A gestão de preços não altera bilhetes existentes. |

## 2. Fontes

| Fonte | Consequência nesta spec |
|---|---|
| Enunciado v1.1, p. 7; FR-5 | Pessoal mantém rede, horários e viagens, com autorização e histórico. |
| FR-9, FR-22 e FR-23 em `Documentation/Requirements.md` | Gestão do catálogo, consulta de auditoria e preservação do contexto histórico. |
| `backend/contracts/network-model.md` e ADR-0006 aceite | Revisões publicadas de horários e de ocorrências concretas; plano anterior retido, UUID estável. |
| `Documentation/plans/duvidas.md` DV-10/DV-12 | Perfis `passenger`/`staff` e retenção durante o projeto. |
| `backend/contracts/tickets.md` | Bilhete conserva tipo/versão e cópia das condições de compra. |

## 3. Atores, entradas, saídas e dependências

| Elemento | Descrição |
|---|---|
| Atores | `staff` para escrita e consulta de auditoria; `passenger` apenas para verificar a recusa da escrita. |
| Entradas | Identidade do horário/viagem, revisão esperada e novo plano; filtros de auditoria `entity`/`entityId`. Campos finais aguardam OQ-1. |
| Saídas | Revisão publicada e plano anterior consultável; auditoria com autor e instante; erros de autorização e conflito. |
| Componentes | `core-api` (`staff-management`, NET, ACC audit), frontend de pessoal. |
| Dependências | NET implementada e contrato de publicação fechado; ACC com autenticação/auditoria; para gestão de catálogo, TP; para histórico composto, DIS. |

## 4. Ambiguidades e decisões

| ID | Questão | Estado |
|---|---|---|
| AMB-01 | “Editar uma viagem” significa alterar o horário recorrente, uma ocorrência concreta, ou ambos? | OQ-1: David confirma com NET e o revisor. |
| AMB-02 | Semântica de criação, publicação e vigência de revisões para topologia, horários e viagens. | OQ-2: manter ADR-0006; contratos HTTP novos pendentes. |
| AMB-03 | Campos, limites e paginação de `GET /v1/audit`. | OQ-3: David/Bruno confirmam, respeitando NFR-5. |
| AMB-04 | Gestão de tipos de bilhete e preço durante compras concorrentes. | OQ-4: depende do contrato TP, prioridade Could. |

### 4.1. Decisões herdadas

- ADR-0006: publicar uma nova revisão sem destruir a anterior, rejeitar publicação retroativa e conflitos de vigência; uma ocorrência elegível conserva UUID e ganha revisão auditada. Os detalhes de operação pertencem a STF.
- DV-10: dois papéis base; cada escrita de pessoal é autorizada no backend. DV-12: o histórico do projeto é retido.
- Bilhetes emitidos guardam tipo/versão e condições pagas; mudança de catálogo não altera direitos adquiridos (NFR-7).

### 4.2. Decisões desta funcionalidade

O Gonçalo não fechou regras de negócio em nome do David. OQ-1 a OQ-4 exigem decisão do dono e contratos revistos antes de qualquer código.

## 5. Requisitos

| ID | Requisito | Origem | Prioridade |
|---|---|---|---|
| REQ-STF-01 | Só `staff` deve poder criar ou alterar o plano de horários/viagens; `passenger` deve receber `403` sem efeitos. | E — FR-5; D — DV-10, NFR-5 | Should |
| REQ-STF-02 | Uma alteração autorizada deve criar uma nova revisão do plano aplicável, preservando a anterior e a identidade da viagem quando ADR-0006 assim determina. | E — FR-5; D — ADR-0006, FR-23 | Should |
| REQ-STF-03 | A escrita deve registar autor, ação, entidade, ID e estado novo pela interface `audit.record` na transação aplicável. | I/D — FR-22; contrato ACC #49 | Should |
| REQ-STF-04 | A consulta de auditoria deve ser acessível só a `staff` e permitir localizar atividade por entidade/ID sem revelar segredos. | I — FR-22; D — NFR-5 | Should |
| REQ-STF-05 | A gestão futura do catálogo deve versionar preços/condições, sem alterar bilhetes adquiridos. | E — FR-9; D — NFR-7, contrato TP | Could |
| REQ-STF-06 | Uma vista de histórico deve reconstruir revisões de uma viagem/linha e perturbações terminadas, conforme a retenção aprovada. | I — FR-23; D — DV-12 | Could |

## 6. Cenários de aceitação propostos

| ID | Requisito | Dado / Quando / Então |
|---|---|---|
| AC-01 | STF-01/02 | Dado um horário publicado com viagem concreta futura, quando `staff` publica uma alteração válida, então a consulta da data aplicável mostra a nova revisão e a revisão anterior continua consultável; o UUID da ocorrência elegível mantém-se. O endpoint e a forma da resposta dependem de OQ-1/OQ-2. |
| AC-02 | STF-01 | Dado `passenger`, quando tenta a mesma alteração, então recebe `403` e não há revisão nem linha de auditoria nova. |
| AC-03 | STF-02 | Dada uma partida já ocorrida ou que a nova revisão colocaria no passado, quando se publica um horário novo, então o plano concreto dessa ocorrência é preservado, conforme ADR-0006. |
| AC-04 | STF-03/04 | Dada uma alteração concluída, quando `staff` consulta a auditoria filtrada pela entidade/ID, então encontra o autor e o instante; `passenger` recebe `403`. Campos e paginação dependem de OQ-3. |
| AC-05 | STF-05 | Dado um bilhete emitido antes da mudança de preço, quando `staff` publica nova versão do catálogo, então o bilhete conserva o preço/condições adquiridos. Depende de OQ-4. |
| AC-06 | STF-06 | Dada uma viagem revista e uma perturbação terminada, quando `staff` consulta o histórico, então vê ambos os estados anteriores sem apagar o atual. Contrato e recorte dependem de OQ-2. |

## 7. Requisitos não funcionais aplicáveis

NFR-5: autorização no Core e minimização de dados na auditoria. NFR-7: não alterar direitos adquiridos. NFR-6: correlação quando OBS for implementada. Operações repetíveis que o contrato definir seguem NFR-3 e a política de idempotência aprovada, sem inventar nesta fase uma chave/semântica.

## 8. Questões em aberto

| ID | Decisão pedida a David | Bloqueia |
|---|---|---|
| OQ-1 | Alvo da edição: série recorrente, ocorrência concreta ou ambos; comportamento de cada um. | Contrato e AC-01. |
| OQ-2 | Rotas e payloads de criação/publicação/consulta histórica, concorrência e vigência, alinhados com NET e ADR-0006. | Contrato e implementação de FR-5/23. |
| OQ-3 | Campos e paginação da auditoria, acordados com Bruno. | FR-22. |
| OQ-4 | Âmbito de FR-9 nesta entrega e interface de gestão do catálogo com TP. | Tarefa Could de FR-9. |
