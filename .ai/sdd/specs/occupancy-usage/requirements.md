# Requisitos — Ocupação e utilização (`occupancy-usage`)

**Requisitos do projeto cobertos:** FR-15, FR-16, FR-17 (transversalmente NFR-4, NFR-5 e FR-23)  
**Fluxos da secção 9.1 cobertos:** extensão da validação; sem cenário autónomo obrigatório  
**Dono:** João Santos · **Revisor:** Bruno Sampaio · **Sigla:** `OCC`  
**Estado:** rascunho de preparação (PL6), 2026-12-10; decisões do dono pendentes  
**Fonte autoritativa:** enunciado v1.1, p. 7; `Documentation/Requirements.md` §§4.2, 7.2; DV-04 em `Documentation/plans/duvidas.md`.

## 1. Descrição e âmbito

Como membro do pessoal, quero consultar validações e a ocupação estimada de uma viagem para acompanhar a utilização; como passageiro, quero ver apenas um nível de ocupação que não sugira precisão excessiva.

### 1.1. Dentro do âmbito

- FR-15: consulta autorizada das validações pelo pessoal, com filtros por bilhete e viagem.
- FR-16/17: leitura do contador e da capacidade por viagem concreta, com números para `staff` e nível para `passenger` (DV-04).
- Demonstração de que o retry de uma validação não incrementa novamente o contador.

### 1.2. Fora do âmbito

| Assunto | Onde fica | Motivo |
|---|---|---|
| Escrita atómica de `ticket_validations` e `trip_occupancy` | `ticket-validation` (#45) | O Core decide a validação e atualiza o contador na mesma transação. |
| Criação e versão das viagens | `network-consultation` (#46), `staff-management` | Esta funcionalidade lê `trips.id`; não altera o plano. |
| Contagem física de saídas, sensores e frota | Fora do âmbito aprovado | DV-04 considera a ocupação uma estimativa crescente. |

## 2. Fontes

| Fonte | Consequência nesta spec |
|---|---|
| Enunciado v1.1, p. 7; `Documentation/Requirements.md` FR-15 | Pessoal consulta utilização de bilhetes e atividade de validação. |
| Enunciado v1.1, p. 7; FR-16/17 | Acompanhamento de ocupação/capacidade e apresentação adequada ao perfil. |
| `duvidas.md` DV-04, decisão A de 7/12 | Cada aceitação acrescenta uma entrada; não há saídas. Pessoal vê números, passageiro vê baixa (<50%), média (50–85%) ou alta (>85%). |
| `backend/contracts/network-model.md`, “Garantias” | Capacidade fora das tabelas NET; só uma viagem concreta (`trips.id`) tem ocupação. |
| Spec VAL do #45, sujeita a revisão | VAL propõe as tabelas `ticket_validations` e `trip_occupancy`, esta última atualizada na transação da validação. |

## 3. Atores, entradas, saídas e dependências

| Elemento | Descrição |
|---|---|
| Atores | `staff` e `passenger`, identificados pela autenticação partilhada. |
| Entradas | `tripId` concreto para ocupação; filtros `ticketId`/`tripId` para validações. |
| Saídas | Números e capacidade ao pessoal; nível baixa/média/alta ao passageiro; registos de validação apenas ao pessoal. |
| Componentes | `core-api` (`occupancy`, leitura de `validations`), frontend das viagens e do pessoal. |
| Dependências | NET (`trips.id`), VAL (`ticket_validations`, `trip_occupancy`), ACC (`requireRole`), decisão da capacidade standard do João. |

## 4. Ambiguidades e decisões

| ID | Questão | Estado |
|---|---|---|
| AMB-01 | Valor numérico e origem da capacidade standard única. | OQ-1: João confirma antes de contrato e código. |
| AMB-02 | Viagem concreta sem linha em `trip_occupancy`: apresentar zero ou ausência de medição? | OQ-2: João confirma. |
| AMB-03 | Campos, ordenação e paginação da lista de validações. | OQ-3: João e revisor confirmam, respeitando NFR-5. |
| AMB-04 | Apresentação ao visitante sem token e cálculo acima de 100%. | OQ-4: João confirma; não inferir a partir de DV-04. |

### 4.1. Decisões herdadas

- DV-04 A: contagem por validações aceites, sem saídas, na mesma transação da validação; números só ao pessoal; três níveis para passageiros, com limites já decididos.
- A-03: a ocupação é estimativa. NET conserva o plano da viagem; capacidade/ocupação não são colunas de rede.

### 4.2. Decisões desta funcionalidade

Nenhuma decisão funcional nova foi tomada pelo Gonçalo. O dono João deve fechar OQ-1 a OQ-4 antes de o design e os AC dependentes serem considerados aprovados.

## 5. Requisitos

| ID | Requisito | Origem | Prioridade |
|---|---|---|---|
| REQ-OCC-01 | A API deve permitir apenas a `staff` consultar registos de validação por bilhete e/ou viagem, com contexto suficiente para FR-15. | E — FR-15; D — DV-10 | Should |
| REQ-OCC-02 | A ocupação de uma viagem concreta deve corresponder ao número de validações aceites dessa viagem; uma recusa ou repetição idempotente não aumenta o valor. | E — FR-16; D — DV-04, NFR-4 | Should |
| REQ-OCC-03 | O pessoal deve ver contagem e capacidade; o passageiro deve ver apenas baixa (<50%), média (50–85%) ou alta (>85%) da capacidade. | E — FR-17; D — DV-04 | Should |
| REQ-OCC-04 | A consulta deve usar `trips.id` concreto e não atribuir ocupação a previsões sem viagem materializada. | D — contrato NET; FR-16 | Should |
| REQ-OCC-05 | A web deve apresentar a ocupação de acordo com o perfil e permitir ao pessoal consultar a utilização sem expor registos privados ao passageiro. | E — FR-15/17; D — NFR-5 | Should |

## 6. Cenários de aceitação propostos

| ID | Requisito | Dado / Quando / Então |
|---|---|---|
| AC-01 | OCC-02/03 | Dada uma viagem concreta com capacidade confirmada em OQ-1 e zero validações, quando duas validações distintas são aceites e uma é repetida com a mesma chave, então o contador é 2, não 3; `staff` vê 2 e a capacidade. |
| AC-02 | OCC-02 | Dada uma validação recusada, quando se consulta a mesma viagem, então o contador não muda. |
| AC-03 | OCC-03 | Dados rácios de 49%, 50%, 85% e 86%, quando `passenger` consulta, então recebe, respetivamente, baixa, média, média e alta, sem contagem exata. |
| AC-04 | OCC-01/05 | Dado `staff`, quando filtra validações por `ticketId` e `tripId`, então vê apenas os registos correspondentes; o mesmo pedido por `passenger` recebe `403`. Campos e paginação dependem de OQ-3. |
| AC-05 | OCC-04 | Dada uma previsão `materialized = false`, quando é pedido o seu nível de ocupação, então não se inventa um contador. O código HTTP e o corpo dependem de OQ-2/OQ-4. |

## 7. Requisitos não funcionais aplicáveis

NFR-4 exige leitura coerente com a transação de VAL; NFR-5 restringe os registos ao pessoal; NFR-6 pede `traceId` quando OBS estiver implementada. Não se cria uma segunda fonte de verdade para o contador.

## 8. Questões em aberto

| ID | Decisão pedida a João | Bloqueia |
|---|---|---|
| OQ-1 | Valor e configuração da capacidade standard; como se muda sem alterar o histórico? | AC-01/03, contrato e implementação. |
| OQ-2 | Sem linha em `trip_occupancy`, zero ou estado desconhecido? | Resposta da consulta, AC-05. |
| OQ-3 | Campos e paginação de `GET /v1/validations` para `staff`. | Contrato e AC-04. |
| OQ-4 | Visitante sem token e estimativa acima de 100%. | Autorização e representação pública. |
