# Requisitos — Contas e acesso (`accounts-access`)

**Requisitos do projeto cobertos:** FR-18; NFR-5; FR-22 (base: papéis `passenger`/`staff`, `requireRole`, tabela `audit_log`). Coincidem com `.ai/sdd/INDEX.md`; a consulta da auditoria (resto do FR-22) fica em `staff-management`.
**Fluxos da secção 9.1 cobertos:** nenhum diretamente. É pré-requisito da Compra (passageiro autenticado), do Registo de perturbação (pessoal autenticado e auditado), da Validação (DV-20) e da Notificação (subscrições do passageiro).
**Dono:** Bruno Sampaio · **Revisor:** João Santos · **Sigla dos IDs:** `ACC` (REQ-ACC-01, TASK-ACC-01)
**Estado:** revisto · 2026-12-10. FD-09 e FD-11 confirmadas pelo dono; AC-24 acrescentado ao escrever o `design.md` (o REQ-ACC-08 não tinha cenário para "não se altera nem se apaga"). Findings R-01 a R-17 da revisão (`review.md`) aceites pelo dono a 10/12 e aplicados: FD-02, FD-03, FD-06, FD-07, FD-10 e FD-12 (nova), REQ-ACC-04, 08, 09 e 12, dados comuns, AC-03, 09, 12, 14, 17, 18, 20, 21, 22 e 23. OQ-5 fechada pelo dono (`401` nas operações auditadas sem conta, FD-12). As FD e as DD continuam por confirmar pelo revisor.
**Fonte autoritativa:** enunciado v1.1 (`Automated_Software_Development_Project_Complete.v1.1.pdf`), secção *Technical Description – MetroIsJustABus* (pp. 7–8) e *Application and Architecture* (p. 8). Contexto: `Documentation/Requirements.md` (§4, §5, §7, §8, §9), `.ai/steering/*.md`, decisões da equipa em `Documentation/plans/duvidas.md` (DV-nn), plano da equipa (`Documentation/plans/2026-12-05-plano-equipa.md`, secção `accounts-access`) e o contrato aceite **`backend/contracts/auth-token.md`**, que é a base desta spec e não se repete aqui: os requisitos remetem para as suas secções.

Classificação usada em cada requisito (igual à de `Documentation/Requirements.md`): **E** explícito no enunciado · **I** inferência · **A** pressuposto já registado · **D** decisão já registada no projeto (inclui DV-nn e o contrato `auth-token.md`) · **FD** decisão nova desta funcionalidade (secção 5.2).

## 1. Descrição da funcionalidade

> Como **passageiro**, quero **criar uma conta e entrar**, para **comprar bilhetes, consultar só os meus e gerir as minhas subscrições**.
>
> Como **membro do pessoal**, quero **entrar com uma conta que ninguém consegue criar pelo registo público**, para **fazer as operações reservadas ao pessoal, que ficam registadas com o meu nome de conta, a ação e o instante**.
>
> Como **equipa**, queremos **um único mecanismo de autenticação e autorização, usado por todos os serviços**, para que **a autorização seja sempre feita no backend e da mesma forma** (NFR-5, princípio 15).

### 1.1. Dentro do âmbito

- Registo público de contas de passageiro (email e password) e login, que emite o token do contrato `auth-token.md` §2.
- Consulta, pela própria conta, dos seus dados (`GET /v1/me`).
- O *middleware* partilhado `@metro/shared/auth` (`requireRole`, `optionalAuth`, `publicRoute`, `requireServiceToken`, `signTestToken`), com as respostas de erro do contrato §4, e a recusa por omissão de rotas sem marcador.
- Criação das contas de pessoal por um script, sem credenciais no repositório.
- Base do FR-22: tabela `audit_log` no Core e a função `audit.record(tx, …)` que as funcionalidades de pessoal chamam na sua transação.
- NFR-5: segredos lidos do ambiente e validados no arranque; logs sem segredos nem dados pessoais; repositório e imagens sem segredos.
- Na aplicação web: páginas Entrar e Registar, sessão e saída.

### 1.2. Fora do âmbito

| Assunto | Onde fica | Porquê |
|---|---|---|
| Consulta do `audit_log` pelo pessoal (`GET /v1/audit`) | `staff-management` (FR-22, consulta) | Divisão do FR-22 no `INDEX.md`. Aqui só se escreve. |
| Operações de pessoal concretas (perturbações, catálogo, horários) e a respetiva autorização por rota | `disruptions`, `staff-management`, `ticket-validation` | Cada rota declara o papel que aceita (contrato §1); esta funcionalidade fornece o *middleware*. |
| *Refresh tokens* e sessões longas | Excluídos pela DV-18 | Quando o token expira, o utilizador volta a entrar. |
| Subperfis do pessoal (`operator`, `admin`) | Excluídos pela DV-10 | Só existem `passenger` e `staff`. |
| Eliminação ou desativação de contas | Excluída pela DV-12 | Durante o projeto não se apaga nada. |
| Recuperação e alteração da password, verificação do email, alteração do email | Fora do âmbito do produto | Nenhuma fonte o pede. Fica como limitação no relatório. |
| Limitação de tentativas de login (*rate limiting*) e bloqueio de conta | Fora do âmbito do produto | Nenhuma fonte o pede (FD-06). Fica como limitação no relatório. |
| Bloquear `/api/v1/internal/` no Nginx público | Plataforma (Gonçalo) | Pedido já feito no contrato §5. |
| Carteira de bilhetes (`/v1/me/tickets`) | `ticket-purchase` (REQ-TP-07) | Esta funcionalidade só a usa para provar o FR-18 (AC-11). |

## 2. Passagens do enunciado que suportam a funcionalidade

| Ref. | Passagem (enunciado v1.1, página) | Uso |
|---|---|---|
| S-1 | p. 7: "*Passengers may create accounts and subscribe to information relevant to them.*" | Registo de contas de passageiro (FR-18, parte E). |
| S-2 | p. 7: "*Passengers should be able to acquire tickets and consult the tickets associated with their account.*" | Os dados pertencem a uma conta; cada passageiro só vê os seus (FR-18, parte I). |
| S-3 | p. 7: "*Operational staff require mechanisms for maintaining network and schedule information, managing ticket-related information, and registering and managing disruptions.*" | Há um papel de pessoal, distinto do passageiro, com operações reservadas (FR-22). |
| S-4 | p. 7: "*Operational staff should be able to obtain information about ticket usage and validation activity.*" | Mais operações reservadas ao pessoal (FR-22). |
| S-5 | p. 8: "*Historical information may be relevant for understanding previous system activity and operation.*" | Registo de quem fez cada operação de pessoal (`audit_log`, FR-22). |
| S-6 | p. 8: "*A passenger-facing web application*" | Páginas Entrar e Registar na web (REQ-ACC-12). |

A autenticação (FR-18) e a autorização com auditoria (FR-22) são **inferências** (I/D em `Requirements.md`): o enunciado pede contas e dados por conta, mas não diz como se autentica nem o que se audita. O NFR-5 é uma proposta da equipa (I/D).

## 3. Atores, entradas, saídas e dependências

| Elemento | Descrição |
|---|---|
| Atores | **Visitante**: regista-se e entra. **Passageiro autenticado** e **pessoal autenticado**: consultam os seus dados e usam as rotas das outras funcionalidades. **Operador da plataforma** (membro da equipa): cria as contas de pessoal com o script. **Outros serviços**: usam o *middleware* e, no `validation-service`, o token de serviço. |
| Entradas | Email e password (registo e login); cabeçalho `Authorization: Bearer <token>`; variáveis de ambiente `AUTH_JWT_SECRET`, `SERVICE_TOKEN`, `STAFF_EMAIL` e `STAFF_PASSWORD` (só o script). O `accountId` vem sempre do token, nunca do corpo do pedido (convenções). |
| Saídas | Conta criada (sem token); token do contrato §2 no login; dados da própria conta; `401`/`403` do contrato §4; linhas em `audit_log`; erros em Problem Details. |
| Componentes | `frontend` → Nginx → `core-api` (módulos `accounts` e `audit`) → PostgreSQL `metro_core`. `backend/shared` (`@metro/shared/auth`), usado pelos três backends. Não envolve o RabbitMQ. |
| Dependências | **Contrato `auth-token.md`** (aceite, PR #25). **Infraestrutura de BD e migrações do `core-api`**: TASK-TP-03 (#42) e TASK-TP-04 (#43), ainda em revisão a 10/12; `node-pg-migrate` e `zod` continuam *Planned* em `tech-stack.md` até essas tarefas entrarem. **Carteira de `ticket-purchase`** (TASK-TP-08 e TP-09), só para o AC-11. |
| Quem depende desta funcionalidade | `disruptions` (TASK-DIS-09, 10 e 14: `requireRole`, `audit.record`, login web), `notifications` (TASK-NOT-12: login web), `ticket-validation` (DV-20: `requireRole('staff')`, `requireServiceToken`), `ticket-purchase` (TASK-TP-14: login web; substituição do `requirePassenger` interino, contrato §8), `staff-management` (`audit_log`). |

## 4. Ambiguidades e lacunas

| ID | Lacuna/ambiguidade | Tratamento |
|---|---|---|
| AMB-1 | O enunciado diz que os passageiros criam contas, mas não diz que dados tem uma conta. | DV-12: só email e *hash* da password. FD-01 fixa a normalização do email. |
| AMB-2 | Não há política de password. | FD-02: 8 a 128 caracteres, sem regras de composição. |
| AMB-3 | O registo cria um recurso. As convenções pedem `Idempotency-Key` às operações idempotentes que criam recursos, com a compra e a validação como exemplos, e o princípio 7 pede-a a todas as operações que se podem repetir. | FD-03: o registo não usa `Idempotency-Key`; o email único faz de chave natural. É uma exceção ao princípio 7, registada no ADR-0013 (R-07). |
| AMB-4 | O registo devolve um token? | FD-04: não. Só o login emite tokens. |
| AMB-5 | Um email já registado: responde-se `409` (revela que a conta existe) ou com uma resposta genérica? | FD-05: `409`. |
| AMB-6 | O enunciado não diz como nascem as contas de pessoal; o contrato §1 diz "*seed* do Core", e o NFR-5 proíbe credenciais no repositório. | FD-07: script que lê as credenciais do ambiente; a migração não leva credenciais. OQ-1 (fechada): onde corre em cada ambiente. |
| AMB-7 | O FR-22 diz "registar autor/ação/instante", mas não diz que operações. | DV-10: cada operação de pessoal. FD-10: o registo e o login não são operações de pessoal e não entram no `audit_log`. |
| AMB-8 | As convenções dizem que uma rota sem marcador é "recusada", mas não dizem com que resposta. | FD-09. |
| AMB-9 | O contrato §2 diz que o login é definido nesta spec, mas não fixa o corpo da resposta. | FD-11. |
| AMB-10 | O teste do FR-18 em `Requirements.md` ("não consulta bilhetes privados de outra") depende da carteira, que é de `ticket-purchase`. | AC-11 com tokens reais do login, marcado como dependente de TASK-TP-08/09. A FD-08 (`GET /v1/me`) permite provar o isolamento sem essa dependência (AC-10). |
| AMB-11 | O *middleware* valida o token só com o segredo, sem a base de dados. Um token válido pode ter um `sub` sem conta (testes com `signTestToken`, base reposta com o mesmo segredo). | FD-12 (R-05, R-09 da revisão). |

## 5. Pressupostos e decisões

### 5.1. Herdados do projeto (não são requisitos do enunciado)

- **A-01**: consulta pública sem conta; autenticação para compra, carteira e subscrições/preferências.
- **A-07 / DV-10**: só dois papéis, `passenger` e `staff`; cada operação de pessoal grava `actor_id`, `action`, `entity`, `entity_id`, `at` (UTC) e o estado novo em JSON numa tabela `audit_log` no Core.
- **A-08**: dados fictícios; interface em português europeu.
- **DV-07**: a compra exige conta.
- **DV-12**: não se apaga nada; dados pessoais mínimos: email e *hash* da password.
- **DV-17, DV-18, DV-20** e o contrato `auth-token.md` inteiro: JWT HS256 de 15 minutos com `sub`, `role`, `iat` e `exp`; sem *refresh tokens*; token de serviço `SERVICE_TOKEN` só de `validation-service` para `core-api`; `POST /v1/validations` só para `staff`.
- **DV-02** (por analogia): os instantes autoritativos são os do Core.
- **Plano da equipa**: password com `scrypt` do Node (`node:crypto`, sem dependência nova).
- **Princípios 15, 16 e 17** e convenções (*Authentication and authorization*, *Errors*, *Logs*): autorização no backend; operações de pessoal com papel explícito; segredos nunca no repositório, nos logs nem nas imagens; tokens, passwords e contactos nunca nos logs.

### 5.2. Decisões desta funcionalidade

Todas as FD foram decididas pelo dono a 10/12: as FD-01 a FD-08 e a FD-10 são as recomendações da análise que ele aceitou, e as FD-09 e FD-11 foram propostas ao escrever os cenários e confirmadas por ele a seguir. A FD-12 e as alterações às FD-02, FD-03, FD-06, FD-07 e FD-10 vêm dos findings da revisão, aceites pelo dono a 10/12. O revisor confirma todas em `review.md`.

| ID | Decisão | Justificação |
|---|---|---|
| FD-01 | Uma conta tem só: `id` (UUID v7), `email`, *hash* da password, `role` e `created_at` (UTC). O email é normalizado antes de guardar e de comparar: espaços nas pontas retirados e letras em minúsculas. A unicidade é sobre o email normalizado. | DV-12 (dados mínimos). Sem normalização, `Ana@x.pt` e `ana@x.pt` dariam duas contas para a mesma pessoa. Decisão de Bruno Sampaio, 10/12. |
| FD-02 | Password com 8 a 128 caracteres, contados como *code points*, sem regras de composição. Email no formato aceite pelo validador de email do `zod` 4 e com no máximo 254 caracteres, contados depois da normalização da FD-01. | Comprimento mínimo sem regras de composição, como nas recomendações atuais (NIST SP 800-63B); o máximo limita o custo do `scrypt`. 254 é o comprimento máximo prático de um endereço. O formato é o da biblioteca de validação (R-17 da revisão): o `zod` 4.6.7 recusa, por exemplo, uma parte local com caracteres não ASCII. Decisão de Bruno Sampaio, 10/12. |
| FD-03 | O registo **não** usa `Idempotency-Key`. O email único é a chave natural: repetir um registo cuja resposta se perdeu dá `409` (FD-05) e o utilizador entra com o login; nunca se cria uma segunda conta. | Sem efeito duplicado, que é o que a idempotência protege (FR-11, D-08). Não depende do ADR-0009, ainda por escrever. As convenções dão a compra e a validação como exemplos, e o `AGENTS.md` não inclui o registo nas operações repetíveis. Como contraria a letra do princípio 7, a exceção fica no **ADR-0013**, que acrescenta a referência ao princípio 7 e às convenções (R-07 da revisão). Decisão de Bruno Sampaio, 10/12. |
| FD-04 | O registo responde `201` com `{accountId, email, role, createdAt}` e **sem token**. A web faz o login a seguir. | Um só caminho emite tokens (o login), por isso há um só sítio a testar e a auditar no código. Decisão de Bruno Sampaio, 10/12. |
| FD-05 | Registar um email já registado (depois da normalização) → `409` com `type` terminado em `email-already-registered`, sem efeitos. | Revela que a conta existe, mas, sem verificação do email, uma resposta genérica não protege nada e deixa o utilizador sem saber o que fazer. Os dados são fictícios (A-08). Decisão de Bruno Sampaio, 10/12. |
| FD-06 | Login com email inexistente ou password errada → o mesmo `401`, com `type` terminado em `invalid-credentials` e o mesmo corpo (exceto `instance` e `traceId`). Para um email inexistente, o Core calcula também um *hash* com um sal fictício, para o tempo de resposta não revelar se a conta existe; um teste unitário do serviço confirma que a verificação corre com o *hash* fictício quando a conta não existe. Não há *rate limiting* nem bloqueio de conta. | Não revelar que contas existem no login (NFR-5). O registo continua a revelar se um email existe, incluindo o de uma conta `staff` (FD-05): o login não acrescenta outra forma de o saber (R-13 da revisão). A falta de *rate limiting* fica como limitação. Decisão de Bruno Sampaio, 10/12. |
| FD-07 | As contas de pessoal só se criam com um script do `core-api` (`npm run create-staff --workspace backend/core-api`), que lê `STAFF_EMAIL` e `STAFF_PASSWORD` do ambiente, sem valores por omissão, e aplica a FD-01 e a FD-02. É idempotente: se o email já existir como `staff`, não muda nada e termina com sucesso; se existir como `passenger`, termina com erro e não muda nada (não se promovem contas). A migração não contém credenciais. Não há rotação de password. | Contrato §1 (sem registo público de pessoal; a frase "*seed* do Core" passou a "script `create-staff`" no mesmo PR, R-14 da revisão) e princípio 17 (nenhuma credencial no repositório). Um script corre em qualquer ambiente com as credenciais desse ambiente. Decisão de Bruno Sampaio, 10/12. |
| FD-08 | `GET /v1/me` devolve `{accountId, email, role}` da conta do token, para `passenger` e `staff`. | A web precisa de mostrar quem está autenticado, e permite provar o FR-18 sem depender da carteira de `ticket-purchase` (AC-10). Decisão de Bruno Sampaio, 10/12. |
| FD-09 | Uma rota sem `requireRole`, `optionalAuth`, `publicRoute` nem `requireServiceToken` comporta-se como `requireRole()` sem papéis: sem token ou com um token inválido → `401`; com qualquer token válido → `403`. O *handler* nunca corre. | Torna observável a regra "recusada por omissão" das convenções. Como se garante no Express fica no `design.md`. Proposta pelo agente; decisão de Bruno Sampaio, 10/12. |
| FD-10 | O registo e o login não entram no `audit_log`: não são operações de pessoal (DV-10). Esta funcionalidade entrega a tabela e `audit.record(tx, {actorId, action, entity, entityId, after}) → {id, at}`, exportada pelo módulo `audit` do `core-api`, que grava na transação de quem chama, com `id` UUID v7 e `at` = instante do Core em UTC. O `audit_log` só recebe inserções: não há função para alterar nem apagar linhas. | DV-10 e DV-12. A transação de quem chama garante que a operação e a sua auditoria ficam juntas ou não ficam (como pede o REQ-DIS-08). O nome `audit.record` é o do plano da equipa e da spec de `disruptions` (R-15 da revisão). Decisão de Bruno Sampaio, 10/12. |
| FD-11 | O login responde `200` com `{accessToken, tokenType: "Bearer", expiresIn: 900}`. | O contrato §2 deixa o corpo para esta spec. `expiresIn` deixa a web mostrar o prazo de 15 minutos (acréscimo do Gonçalo à DV-18) sem descodificar o token. Os nomes ficam também no OpenAPI do `core-api`. Proposta pelo agente; decisão de Bruno Sampaio, 10/12. |
| FD-12 | Um token válido cujo `sub` não corresponde a nenhuma conta trata-se como não autenticado. `GET /v1/me` responde `401` com o corpo do contrato §4. `audit.record` com um `actorId` sem conta falha, a transação de quem chama reverte sem efeitos e a operação responde `401` com o mesmo corpo. | O token deixou de corresponder a uma conta. Resposta para `GET /v1/me` sugerida na revisão (R-09) e aceite pelo dono a 10/12; a extensão às operações auditadas aplica a mesma regra ao caso do R-05; foi proposta pelo agente ao aplicar a revisão e confirmada pelo dono a 10/12 ("*Confirm the 401*", OQ-5). Decisão de Bruno Sampaio, 10/12. |

## 6. Requisitos da funcionalidade

| ID | Requisito | Classe e origem | Prioridade |
|---|---|---|---|
| REQ-ACC-01 | Qualquer pessoa deve poder criar uma conta de passageiro com email e password (`POST /v1/auth/register`). A conta criada tem sempre o papel `passenger`. Um email já registado dá `409` sem efeitos; um corpo inválido (FD-02, JSON mal formado, campos em falta ou campos não previstos, como `role`) dá `400` em Problem Details, sem efeitos. Dois registos simultâneos com o mesmo email criam exatamente uma conta. | E — S-1; FR-18; DV-12; FD-01 a FD-05 | Must |
| REQ-ACC-02 | A password só se guarda como *hash* `scrypt` com um sal aleatório por conta. A password e o *hash* nunca aparecem numa resposta nem num log. | D — NFR-5, DV-12; plano da equipa | Must |
| REQ-ACC-03 | Uma conta deve poder entrar com email e password (`POST /v1/auth/login`) e receber o token do contrato `auth-token.md` §2 (HS256; `sub` = `accountId`, `role`, `iat`, `exp = iat + 900`; sem email). Credenciais erradas dão sempre o mesmo `401`, sem token (FD-06). | I — FR-18; D — contrato §2, DV-18; FD-06, FD-11 | Must |
| REQ-ACC-04 | Uma conta autenticada só acede aos seus próprios dados pessoais: `GET /v1/me` devolve os dados da conta do token (FD-08), e o token de uma conta nunca dá acesso aos bilhetes de outra. Um token válido sem conta dá `401` (FD-12). | E/I — S-2; FR-18; NFR-5; FD-12 | Must |
| REQ-ACC-05 | `@metro/shared/auth` deve cumprir o contrato `auth-token.md` §3 a §5: `requireRole`, `optionalAuth`, `publicRoute`, `requireServiceToken` e `signTestToken`, com as respostas `401`/`403` do §4 (corpo igual para todas as causas de `401`, cabeçalho `WWW-Authenticate: Bearer`). | D — contrato; DV-17; FR-22; NFR-5 | Must |
| REQ-ACC-06 | Uma rota sem marcador de autenticação é recusada por omissão (FD-09). | D — convenções (*Authentication and authorization*); princípio 15 | Must |
| REQ-ACC-07 | As contas de pessoal só se criam com o script da FD-07. Nenhum pedido HTTP cria nem promove uma conta `staff`. | D — contrato §1, DV-10; princípios 16 e 17; FD-07 | Must |
| REQ-ACC-08 | O Core tem uma tabela `audit_log` e a função `audit.record` (FD-10). Uma linha gravada numa transação que é revertida não fica. O `audit_log` não se altera nem se apaga. Um `actorId` sem conta faz falhar a gravação e a transação de quem chama (FD-12). | I/D — S-3, S-5; FR-22 (base); DV-10, DV-12; FD-12 | Must |
| REQ-ACC-09 | `loadAuthConfig` de `@metro/shared/auth` lê `AUTH_JWT_SECRET` (e, se pedido, `SERVICE_TOKEN`) e recusa a configuração se faltar um, se tiver menos de 32 bytes ou se os dois forem iguais, com uma mensagem que diz qual é a variável, mas nunca o valor. O `core-api` usa-a uma vez, no arranque, e não arranca com uma configuração recusada. O `validation-service` e o `notification-service` fazem o mesmo nas suas próprias specs (`ticket-validation`, `notifications`), não nesta (R-11 da revisão). | D — contrato §2, §3 e §5; NFR-5; princípio 17 | Must |
| REQ-ACC-10 | Os logs nunca contêm o token, o cabeçalho `Authorization`, o `SERVICE_TOKEN`, passwords, *hashes* nem emails. O repositório e as imagens Docker não contêm segredos. | D — NFR-5; princípio 17; convenções (*Logs*) | Must |
| REQ-ACC-11 | Se a base de dados estiver indisponível, o registo, o login e `GET /v1/me` terminam com `503` e `Retry-After`, sem criar conta nem emitir token. | D — convenções (*Errors*); princípio 11 | Must |
| REQ-ACC-12 | A aplicação web deve ter as páginas Entrar e Registar, guardar a sessão (o token) e enviá-la nas chamadas autenticadas, mostrar que a sessão dura 15 minutos, voltar a Entrar quando o token expira (`401`) e permitir Sair, que esquece o token. | I — S-6 (aplicação web) e FR-18 (contas); DV-18 (e o acréscimo do Gonçalo) | Should — desbloqueia TASK-TP-14, TASK-DIS-14 e TASK-NOT-12 |

## 7. Cenários de aceitação

Dados comuns a todos os cenários:

- `core-api` com a base de dados de teste migrada (PostgreSQL real), `AUTH_JWT_SECRET = S` e `SERVICE_TOKEN = T`, dois valores de teste diferentes com 32 bytes ou mais, gerados pelo teste;
- `A` e `B` são passageiros criados no próprio teste com `POST /api/v1/auth/register`, com os emails `a@example.test` e `b@example.test` e a password `pw-valida-1`; `tA` e `tB` são os tokens que o login lhes devolve;
- `ST` é uma conta de pessoal criada com o script da FD-07 (`STAFF_EMAIL = st@example.test`) e `tST` o seu token de login;
- **exceção, nos AC-12 a AC-17** (testes do *middleware* em `@metro/shared`, sem base de dados): `tA` e `tST` são tokens de `signTestToken` com o segredo `S`, `sub` = dois UUID v7 fixos do teste (`<id de A>` e `<id de ST>`) e `role` `passenger` e `staff`. A prova com tokens reais do login fica no AC-09 e no AC-11; o AC-16 prova que os dois tipos de token são iguais (R-01 da revisão);
- uma aplicação Express de teste monta rotas com cada marcador do *middleware* (`requireRole('passenger')`, `requireRole('staff')`, `optionalAuth()`, `publicRoute()`, `requireServiceToken()`) e uma rota sem marcador; cada *handler* devolve `200` com `req.auth` (ou `null`) e conta quantas vezes correu;
- "contagens" são as linhas das tabelas `accounts` e `audit_log` (nomes finais no `design.md`).

| ID | Requisito | Dado / Quando / Então |
|---|---|---|
| AC-01 | REQ-ACC-01, 02 | **Quando** um cliente sem token faz `POST /api/v1/auth/register` com `{email: "  Ana@Example.TEST ", password: "pw-valida-1"}`, **então** recebe `201` com `accountId` (UUID v7), `email = "ana@example.test"`, `role = "passenger"` e `createdAt` em UTC, e o corpo não tem `password`, *hash* nem token. **E** existe exatamente 1 conta com esse email. |
| AC-02 | REQ-ACC-01 | **Dado** que AC-01 foi concluído, **quando** se regista de novo `ana@example.test`, ou `ANA@example.test`, com qualquer password, **então** recebe `409` (Problem Details, `type` termina em `email-already-registered`). **E** continua a existir 1 conta com esse email, com o *hash* original. |
| AC-03 | REQ-ACC-01, 07 | **Quando** o registo é feito com uma password de 7 caracteres, uma de 129, um email sem `@`, sem `email`, sem `password`, com o campo extra `role: "staff"`, ou com o corpo JSON mal formado `{"email":"c@example.test","password":pw-valida-1}` (`Content-Type: application/json`), **então** cada pedido recebe `400` em Problem Details (`Content-Type: application/problem+json`) e o número de contas não muda. |
| AC-04 | REQ-ACC-01 | **Quando** dois pedidos de registo com o mesmo email novo são enviados ao mesmo tempo, **então** um recebe `201` e o outro `409`. **E** existe exatamente 1 conta com esse email. |
| AC-05 | REQ-ACC-02 | **Dado** que `A` e `B` se registaram com a mesma password, **quando** se lêem as suas linhas na base de dados, **então** nenhuma coluna contém o texto `pw-valida-1`, e os dois *hashes* são diferentes. |
| AC-06 | REQ-ACC-03 | **Dado** `A` registado, **quando** faz `POST /api/v1/auth/login` com `{email: "A@EXAMPLE.TEST", password: "pw-valida-1"}`, **então** recebe `200` com `tokenType = "Bearer"`, `expiresIn = 900` e `accessToken`. **E** o token descodificado tem o cabeçalho `{alg: "HS256", typ: "JWT"}`, é aceite com o segredo `S`, e o *payload* tem exatamente `sub` (= `accountId` de `A`), `role = "passenger"`, `iat` e `exp = iat + 900`, sem email. |
| AC-07 | REQ-ACC-03 | **Quando** se faz login com o email de `A` e uma password errada, e com um email que não existe, **então** os dois pedidos recebem `401` com `type` terminado em `invalid-credentials`, corpos iguais exceto em `instance` e `traceId`, e nenhum token. |
| AC-08 | REQ-ACC-07 | **Dado** `ST` criado com o script, **quando** `ST` faz login, **então** o token tem `role = "staff"`. **E**, **quando** o script corre de novo com o mesmo `STAFF_EMAIL`, termina com sucesso e o número de contas não muda. **E**, **quando** corre sem `STAFF_PASSWORD`, ou com `STAFF_EMAIL` igual ao email de `A`, termina com código diferente de 0 e não muda nenhuma conta (`A` continua `passenger`). |
| AC-09 | REQ-ACC-04 | **Quando** `GET /api/v1/me` é pedido com `tA`, **então** recebe `200` com `{accountId, email, role}` de `A`; com `tB`, os de `B`; com `tST`, os de `ST` com `role = "staff"`. **E** sem token recebe `401`. **E** com um token de `signTestToken` (segredo `S`, `role = "passenger"`) cujo `sub` é um UUID v7 sem conta recebe `401` com o corpo do contrato §4 (FD-12). |
| AC-10 | REQ-ACC-04 | **Quando** `GET /api/v1/me?accountId=<id de B>` é pedido com `tA`, **então** recebe `200` com os dados de `A`, e nunca os de `B`. |
| AC-11 | REQ-ACC-04 | **Alvo do FR-18; depende de TASK-TP-08 e TP-09.** **Dado** que `A` comprou um bilhete com `tA` (`POST /api/v1/ticket-purchases`), **quando** `B` pede `GET /api/v1/me/tickets` e `GET /api/v1/me/tickets/{id do bilhete de A}` com `tB`, **então** recebe uma lista vazia e `404`. **E** `A`, com `tA`, vê o seu bilhete. |
| AC-12 | REQ-ACC-05 | **Quando** a rota `requireRole('passenger')` é chamada sem `Authorization`, com `Bearer abc`, com um token assinado com outro segredo, com um token expirado (`signTestToken` com `expiresInSeconds = -1`), com um token com `alg: "none"`, e com três tokens HS256 assinados com `S` mas com *claims* inválidas (`role: "admin"`; sem `exp`; `sub` que não é UUID), **então** as oito respostas são `401` com `WWW-Authenticate: Bearer` e o mesmo corpo do contrato §4 (exceto `instance` e `traceId`), e o *handler* não corre. |
| AC-13 | REQ-ACC-05; FR-22 | **Quando** a rota `requireRole('staff')` é chamada com `tA`, **então** recebe `403` (contrato §4) e o *handler* não corre. **E** com `tST` recebe `200` com `req.auth = {accountId: <id de ST>, role: "staff"}`. |
| AC-14 | REQ-ACC-05 | **Quando** a rota `optionalAuth()` é chamada sem `Authorization`, **então** recebe `200` com `req.auth = null`; com `tA`, `200` com o `req.auth` de `A`; com um token expirado, `401`. **E** a rota `publicRoute()` responde `200`, com `req.auth` ausente, tanto sem `Authorization` como com `Authorization: Bearer abc`. |
| AC-15 | REQ-ACC-05 | **Quando** a rota `requireServiceToken()` é chamada com `Bearer T`, **então** recebe `200`. **E** com outro valor, sem cabeçalho, ou com `tA`, recebe `401`. **E** a rota `requireRole('passenger')` chamada com `Bearer T` recebe `401`. |
| AC-16 | REQ-ACC-05 | **Quando** um token criado com `signTestToken({sub: <UUID>, role: "passenger", secret: S})` é usado na rota `requireRole('passenger')`, **então** recebe `200` com esse `sub` em `req.auth.accountId`. |
| AC-17 | REQ-ACC-06 | **Quando** cada uma das rotas sem marcador é chamada sem token, **então** recebe `401`; com `tA` ou `tST`, recebe `403`. As rotas sem marcador da app de teste são quatro, todas criadas com `createRouter()`: uma com `get`, uma com `route('/x').get(…)`, uma com `all` e uma com `options` (R-20). **E** o *handler* não corre em nenhum dos casos. |
| AC-18 | REQ-ACC-08 | **Dado** um `actor` inserido diretamente em `accounts` pelo teste, com `role = 'staff'`, **quando** o teste abre uma transação, chama `audit.record(tx, {actorId: <id do actor>, action: "test.action", entity: "test", entityId: <UUID>, after: {x: 1}})` e faz *commit*, **então** existe 1 linha nova no `audit_log` com esses valores, `id` UUID v7 e `at` em UTC entre o início e o fim do teste. **E**, **quando** faz o mesmo e reverte a transação, o número de linhas não muda. **E**, **quando** chama `audit.record` com um `actorId` que não existe em `accounts`, a chamada falha com o erro de domínio `unauthenticated` (FD-12) e o número de linhas não muda. |
| AC-24 | REQ-ACC-08 | **Dado** que AC-18 foi concluído, **quando** se tenta `UPDATE` ou `DELETE` dessa linha do `audit_log` na base de dados, **então** a instrução falha e a linha continua igual. |
| AC-19 | REQ-ACC-09 | **Quando** o `core-api` arranca sem `AUTH_JWT_SECRET`, com `AUTH_JWT_SECRET` de 31 bytes, sem `SERVICE_TOKEN`, ou com `SERVICE_TOKEN` igual a `AUTH_JWT_SECRET`, **então** o processo termina com código diferente de 0 sem ficar a escutar, e a mensagem de erro nomeia a variável e não contém o valor. |
| AC-20 | REQ-ACC-02, 10 | **Dado** que os logs do `core-api` são capturados durante AC-01, AC-06, AC-07, AC-12 e o pedido com JSON mal formado do AC-03, com `NODE_ENV` diferente de `test`, **então** a saída capturada não contém nenhum dos tokens usados, nem `S`, nem `T`, nem `pw-valida-1`, nem um *hash* de password, nem nenhum dos emails usados. |
| AC-21 | REQ-ACC-10 | **Quando** se corre a pesquisa de segredos com os padrões fixados em `design.md` §8 sobre o repositório e sobre as imagens `core-api`, `validation-service` e `notification-service` (camadas e variáveis de ambiente da imagem), **então** não encontra nenhum segredo, e as imagens não têm `AUTH_JWT_SECRET`, `SERVICE_TOKEN` nem `STAFF_PASSWORD` definidos. |
| AC-22 | REQ-ACC-11 | **Dado** que a base de dados está inacessível, **quando** se faz o registo de um email novo, o login de `A` e `GET /api/v1/me` com `tA`, **então** os três recebem `503` com `Retry-After`, nenhum devolve token, e, depois de a base recuperar, o email novo ainda não tem conta. |
| AC-23 | REQ-ACC-12 | **Dado** a web ligada ao `core-api`, **quando** um visitante se regista na página Registar e entra na página Entrar, **então** a web mostra o email da conta (de `/api/v1/me`) e o aviso de que a sessão dura 15 minutos. **E**, depois de Sair, ou quando uma chamada recebe `401`, a web esquece o token e mostra a página Entrar. Para o caso do `401` sem esperar 15 minutos, a demonstração guarda na sessão do browser um token de `signTestToken` com `expiresInSeconds = -1` e o segredo do ambiente local. Verificação: teste de componente ou demonstração registada em `validation.md` (o Playwright continua *Planned*). |

Cenários de falha cobertos: dependência indisponível (AC-22), concorrência (AC-04), retry de um registo cuja resposta se perdeu (AC-02, FD-03), acesso não autorizado entre contas (AC-10, AC-11) e entre papéis (AC-13, AC-15, AC-17), token válido sem conta (AC-09, AC-18), *claims* inválidas (AC-12), corpo mal formado sem fuga para os logs (AC-03, AC-20) e configuração em falta (AC-19).

## 8. Requisitos não funcionais aplicáveis

- **NFR-5:** autorização no backend (princípio 15); dados pessoais mínimos (só o email); segredos protegidos (REQ-ACC-09, REQ-ACC-10). O token não leva dados pessoais (contrato §2).
- Erros em Problem Details, sem *stack traces* nem nomes de tabelas (convenções).
- Instantes em UTC, ISO 8601 com `Z`; IDs UUID v7 (convenções).
- Sem metas de latência (DV-13). O custo do `scrypt` é um parâmetro do `design.md`, escolhido para os testes não ficarem lentos.
- O *middleware* não acede à base de dados: valida o token só com o segredo. Assim, `notification-service` e `validation-service` autenticam sem depender do Core (NFR-1).

## 9. Questões em aberto

| ID | Questão | Bloqueia? |
|---|---|---|
| OQ-1 | Onde e por quem corre o script do pessoal (FD-07) nos ambientes de desenvolvimento e produção, e onde ficam `STAFF_EMAIL` e `STAFF_PASSWORD` (por exemplo, segredos do *environment* do GitHub, como o `AUTH_JWT_SECRET`). Depende da plataforma (Gonçalo). | **Fechada (R-19):** proposta do Gonçalo no PR #49, aceite pelo dono a 10/12. `STAFF_EMAIL` e `STAFF_PASSWORD` são segredos do *environment* correspondente; o `create-staff` corre uma vez depois da migração da ACC na VM de desenvolvimento e, em produção, num passo operacional controlado; os valores não ficam no Compose dos serviços. Executar nas VMs e registar a evidência sem valores é coordenado entre ACC e a plataforma. |
| OQ-2 | O formato e a biblioteca dos logs são de `observability`. O AC-20 captura a saída do *logger* que existir quando a tarefa for feita. | Não. |
| OQ-3 | Confirmar as FD-09 (resposta de uma rota sem marcador) e FD-11 (corpo da resposta do login). | **Fechada:** confirmadas pelo dono a 10/12. |
| OQ-4 | O AC-11 (teste do FR-18 em `Requirements.md`) só corre depois da carteira de `ticket-purchase` (TASK-TP-08 e TP-09). | Bloqueia só o AC-11. |
| OQ-5 | Confirmar a segunda parte da FD-12: uma operação auditada com um `actorId` sem conta responde `401` (proposta do agente ao aplicar o R-05; a parte de `GET /v1/me` já está aceite). | **Fechada:** confirmada pelo dono a 10/12 ("*Confirm the 401*"). |
