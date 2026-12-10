# Design preliminar — Contas e acesso (`accounts-access`)

**Requisitos do projeto cobertos:** FR-18; NFR-5; FR-22 (base) · **Estado:** preliminar (PL6), revisto · 2026-12-10 (findings R-01 a R-17 de `review.md` aceites pelo dono e aplicados; DD por confirmar pelo revisor)
Deriva de `requirements.md` desta pasta, do contrato aceite `backend/contracts/auth-token.md` e de `.ai/steering/`. Fixa só o necessário para orientar as tarefas do PL7. As escolhas novas estão identificadas como **DD-xx**; as decisões funcionais **FD-xx** estão em `requirements.md` §5.2.

Parte do código existente de que este desenho depende ainda está em revisão a 10/12: `config.ts`, `infra/db.ts` (`createPool`, `withTransaction`, `isConnectionError`), o script `migrate` e o suporte de testes `test/support/database.ts` vêm da TASK-TP-03 (#42); a pasta `migrations/` com `001_ticketing.sql` vem da TASK-TP-04 (#43). Os nomes usados aqui são os desses PRs.

## 1. Mapeamento requisito → design

| Requisito | Elemento de design (secção) |
|---|---|
| REQ-ACC-01 | §4 `POST /v1/auth/register`; §3 tabela `accounts` (`UNIQUE (email)`, `CHECK` da normalização); DD-02; §5.1 |
| REQ-ACC-02 | §2 `modules/accounts/password.ts`; DD-01 |
| REQ-ACC-03 | §4 `POST /v1/auth/login`; §5.2; DD-01 (*hash* fictício), DD-05 (emissão com `jose`) |
| REQ-ACC-04 | §4 `GET /v1/me` com `requireRole('passenger', 'staff')`; o `accountId` vem só de `req.auth`; conta inexistente → `401` (FD-12) |
| REQ-ACC-05 | §2 `@metro/shared/auth`; DD-04, DD-05, DD-06 |
| REQ-ACC-06 | DD-03 (`createRouter()` com recusa por omissão e regra do ESLint; ADR-0012) |
| REQ-ACC-07 | §2 script `create-staff`; DD-09 |
| REQ-ACC-08 | §3 tabela `audit_log` com FK e *trigger* de só-inserção; §2 `audit.record`; DD-07, DD-08 |
| REQ-ACC-09 | §2 `loadAuthConfig`; §8 variáveis; DD-04 |
| REQ-ACC-10 | §6 (logs, imagens); §7 (AC-20, AC-21) |
| REQ-ACC-11 | §6 (`isConnectionError` → `503` + `Retry-After: 5`) |
| REQ-ACC-12 | §2 `frontend` (`AuthProvider`, `apiFetch`, páginas); DD-10 |

Cada elemento serve um requisito ou uma decisão registada. Não se acrescenta nenhum serviço, fila nem tabela além das duas que os requisitos pedem.

## 2. Componentes e responsabilidades

| Componente | Responsabilidade nesta funcionalidade | Alteração |
|---|---|---|
| `backend/shared`, `@metro/shared/auth` | `loadAuthConfig`, `configureAuth`, `requireRole`, `optionalAuth`, `publicRoute`, `requireServiceToken`, `signTestToken`, `createRouter` (recusa por omissão), tipo de `req.auth`. Valida tokens só com o segredo, sem base de dados. | Novo |
| `backend/shared`, `@metro/shared/problem` | `configureProblem({publicPathPrefix})` e `sendProblem(req, res, problem)`: corpo Problem Details único para os três backends (DD-06, ADR-0012). | Novo |
| `core-api`, módulo `accounts` | Registo, login e `GET /v1/me` (routes → service → repository); *hash* das passwords; gestor de erros do corpo JSON (§7). | Novo |
| `core-api`, módulo `audit` | `audit.record(tx, entry)`, chamado pelas funcionalidades de pessoal na sua transação. Sem rotas: a consulta é de `staff-management`. | Novo |
| `core-api`, script `create-staff` | Cria a conta de pessoal a partir de `STAFF_EMAIL` e `STAFF_PASSWORD` (FD-07). | Novo |
| `core-api`, `config.ts` e `index.ts` | Passam a exigir `AUTH_JWT_SECRET` e `SERVICE_TOKEN` (via `loadAuthConfig`) e chamam `configureAuth` antes de escutar. | Alterado |
| `core-api`, `validation-service`, `notification-service`: `app.ts` | Só a rota `/health` passa a ser criada com `createRouter()` + `publicRoute()`, para a regra do ESLint (DD-03) passar nos três. As rotas de domínio de cada serviço são dos respetivos donos. | Alterado (mínimo) |
| PostgreSQL `metro_core` | Tabelas `accounts` e `audit_log` (migração `<timestamp>_accounts_and_audit.sql`). | Novo esquema |
| `frontend` | `AuthProvider` (sessão), `apiFetch` (acrescenta `Authorization`, trata `401`), páginas Entrar e Registar, botão Sair, aviso dos 15 minutos. | Novo |
| Nginx, RabbitMQ, `metro_validation`, `metro_notifications` | Não participam. | Nenhuma |

Estrutura prevista:

```
backend/shared/src/
  auth.ts                         # @metro/shared/auth (contrato auth-token.md §3)
  auth.test.ts                    # AC-12..AC-17 e parte do AC-19 (loadAuthConfig), com Express em porta 0 e tokens de signTestToken
  problem.ts                      # @metro/shared/problem (DD-06)
  problem.test.ts                 # instance = prefixo + caminho, sem query string e sem prefixo em /v1/internal/*; Content-Type (ADR-0012)
backend/core-api/src/
  config.ts                       # + auth: loadAuthConfig(env, { serviceToken: 'required' })
  index.ts                        # configureAuth(config.auth) e configureProblem({ publicPathPrefix: '/api' }) antes de listen
  app.ts                          # monta /v1/auth e /v1/me; /health com publicRoute; gestor de erros do corpo JSON (§7)
  modules/accounts/
    accounts.routes.ts            # createRouter(): register/login com publicRoute, me com requireRole
    accounts.service.ts
    accounts.service.test.ts      # unitário: login sem conta verifica com o DUMMY_HASH (FD-06)
    accounts.repository.ts
    accounts.schemas.ts           # zod strict (FD-01, FD-02)
    password.ts                   # scrypt: hashPassword, verifyPassword, dummy (DD-01)
    password.test.ts              # unitário, sem BD
  modules/audit/
    audit.service.ts              # export const audit = { record(tx, entry) → { id, at } }
    audit.repository.ts
  scripts/create-staff.ts         # FD-07, DD-09
backend/core-api/migrations/
  <timestamp>_accounts_and_audit.sql   # nome gerado por node-pg-migrate create (plano da equipa)
backend/core-api/test/support/
  accounts.ts                     # createTestAccount(pool, { role }) → { accountId, token } (DD-08; TASK-ACC-08)
backend/core-api/test/integration/
  accounts.acceptance.test.ts     # AC-01..AC-10, AC-20, AC-22
  audit.integration.test.ts       # AC-18, AC-24 (só precisa da migração; TASK-ACC-10)
  create-staff.integration.test.ts# AC-08
  accounts.wallet.acceptance.test.ts # AC-11 (depende de TASK-TP-08/09)
backend/contracts/openapi/
  core-api.yaml                   # + /v1/auth/register, /v1/auth/login, /v1/me (tag accounts)
frontend/src/
  auth/AuthProvider.tsx, auth/apiFetch.ts, auth/LoginPage.tsx, auth/RegisterPage.tsx
```

## 3. Entidades e dados (`metro_core`, migração `<timestamp>_accounts_and_audit.sql`)

```sql
-- accounts: só os dados mínimos (DV-12, FD-01)
id uuid PRIMARY KEY,                                   -- UUID v7 gerado pela aplicação (pacote uuid)
email text NOT NULL,
password_hash text NOT NULL,                           -- formato de DD-01; nunca a password
role text NOT NULL CHECK (role IN ('passenger', 'staff')),
created_at timestamptz NOT NULL DEFAULT now(),
updated_at timestamptz NOT NULL DEFAULT now(),
CONSTRAINT accounts_email_key UNIQUE (email),          -- REQ-ACC-01, AC-02, AC-04
CONSTRAINT accounts_email_normalized CHECK (email = lower(btrim(email)) AND char_length(email) <= 254)

-- audit_log: só inserções (DV-10, DV-12, FD-10)
id uuid PRIMARY KEY,                                   -- UUID v7
actor_id uuid NOT NULL REFERENCES accounts (id),       -- DD-08
action text NOT NULL,                                  -- ex.: 'disruption.register'
entity text NOT NULL,                                  -- ex.: 'disruption'
entity_id uuid NOT NULL,
after jsonb NOT NULL,                                  -- estado novo (DV-10)
at timestamptz NOT NULL DEFAULT now(),                 -- DD-07
created_at timestamptz NOT NULL DEFAULT now(),
-- sem updated_at: tabela só de inserção (mesma interpretação de disruptions, R-09 dessa spec)
-- trigger audit_log_append_only: BEFORE UPDATE OR DELETE → RAISE EXCEPTION (AC-24)
```

- **Convenções:** nomes no plural (`accounts`) exceto `audit_log`, que é o nome fixado pela DV-10 e já usado pelas specs de `disruptions` e `staff-management`. `accounts` tem `id`, `created_at` e `updated_at`. O `audit_log` tem `id` e `created_at`, mas não `updated_at`, porque nunca é atualizado: é a interpretação da convenção que `disruptions` já usa para as tabelas só de inserção (R-16 da revisão). No `audit_log`, `at` e `created_at` têm o mesmo valor; `at` é o nome da DV-10 e o que se expõe.
- **Sem índice para a consulta da auditoria:** o índice por `(entity, entity_id, at)` serve o `GET /v1/audit` de `staff-management` e fica na migração dessa funcionalidade (R-16 da revisão).
- **Migração compatível com a anterior** (ADR-0010): só cria tabelas; não toca em `001_ticketing.sql`.
- **Sem FK de `tickets.passenger_id` para `accounts`:** essa coluna é de `ticket-purchase`, cujo `design.md` §2 prevê a FK "quando existir a tabela de contas". Acrescentá-la agora partia os testes da TASK-TP-05 (#44), que usam `sub` aleatórios. Fica como seguimento de `ticket-purchase` (ver `tasks.md`, "Seguimentos").
- **Nome da migração:** com *timestamp*, gerado por `node-pg-migrate create`, como pede o plano da equipa ("nome com *timestamp*, para evitar colisões entre branches paralelos") e como fazem `disruptions` e `notifications` (R-12 da revisão). A `001_ticketing.sql` fica como está: um prefixo `001_` ordena-se antes de qualquer *timestamp*.

## 4. Interfaces e interações

Caminhos tal como o `core-api` os monta; o browser usa-os com o prefixo `/api` (convenções, *HTTP routes*). O contrato completo fica no OpenAPI (TASK-ACC-02).

| Interação | Tipo | Autenticação | Sucesso | Erros (Problem Details) |
|---|---|---|---|---|
| `POST /v1/auth/register` `{email, password}` | HTTP síncrono | `publicRoute()` | `201 {accountId, email, role: "passenger", createdAt}` (FD-04) | `400` (corpo inválido, JSON mal formado, campos extra), `409 email-already-registered` (FD-05), `503` + `Retry-After: 5` |
| `POST /v1/auth/login` `{email, password}` | HTTP síncrono | `publicRoute()` | `200 {accessToken, tokenType: "Bearer", expiresIn: 900}` (FD-11) | `400`, `401 invalid-credentials` (FD-06; sem `WWW-Authenticate`, porque não é um pedido com token), `503` + `Retry-After: 5` |
| `GET /v1/me` | HTTP síncrono | `requireRole('passenger', 'staff')` | `200 {accountId, email, role}` (FD-08) | `401`, `403` (contrato §4); `401` com o corpo do contrato §4 se o `sub` não tiver conta (FD-12); `503` |
| `audit.record(tx, {actorId, action, entity, entityId, after})` | Interno ao `core-api` (módulo exportado, convenções) | — (quem chama já autorizou) | `{id, at}` | `foreign_key_violation` em `actor_id` → erro de domínio `unauthenticated` (FD-12; a camada HTTP de quem chama mapeia-o para `401`); outro erro SQL propaga-se. Em ambos, a transação de quem chama reverte |
| `requireRole`, `optionalAuth`, `publicRoute`, `requireServiceToken`, `createRouter` | Interno a cada serviço (biblioteca partilhada) | — | Passa ao *handler* com `req.auth` | `401`/`403` do contrato §4; FD-09 |
| `npm run create-staff --workspace backend/core-api` | Linha de comandos | Acesso à BD do ambiente | Código 0 (criada, ou já existia como `staff`) | Código ≠ 0: variável em falta, password inválida (FD-02), email de um passageiro |

Respostas de exemplo:

```jsonc
// 201 POST /v1/auth/register
{ "accountId": "01a25706-e780-76e9-be30-e36bb274bfe0", "email": "ana@example.test",
  "role": "passenger", "createdAt": "2026-12-10T15:00:00.000Z" }
// 200 POST /v1/auth/login
{ "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.…", "tokenType": "Bearer", "expiresIn": 900 }
// 401 POST /v1/auth/login
{ "type": "https://metroisjustabus.example/problems/invalid-credentials", "title": "Invalid credentials",
  "status": 401, "detail": "The email or the password is wrong.", "instance": "/api/v1/auth/login" }
```

- **Validação (`zod`, modo `strict`):** `email` é `trim` → `toLowerCase` → formato de email (o validador `email()` do `zod` 4, FD-02) → no máximo 254 caracteres; `password` tem 8 a 128 caracteres (contados como *code points*), sem `trim`. No login aplica-se a mesma normalização ao email, mas a password só tem de ter entre 1 e 128 caracteres: um login com uma password curta dá `401`, e não `400`, para a resposta não depender da política.
- **`expiresIn`** é sempre 900 (contrato §2); não é configurável.

## 5. Fluxos principais

### 5.1. Registo

```mermaid
sequenceDiagram
  participant W as Web
  participant C as core-api /v1/auth/register
  participant DB as PostgreSQL metro_core
  W->>C: POST {email, password}
  C->>C: zod strict; normaliza email (FD-01); valida FD-02
  C->>C: hash = scrypt(password, sal aleatório) (DD-01)
  C->>DB: INSERT INTO accounts … ON CONFLICT (email) DO NOTHING RETURNING id, created_at
  alt inseriu
    C-->>W: 201 {accountId, email, role, createdAt}
  else já existia (incluindo um registo concorrente que confirmou primeiro)
    C-->>W: 409 email-already-registered
  end
```

O *hash* calcula-se **antes** do `INSERT`, fora de qualquer transação, para a ligação à base não ficar presa durante o `scrypt`. Dois registos simultâneos com o mesmo email: o segundo `INSERT … ON CONFLICT DO NOTHING` espera pelo *commit* do primeiro e não insere nada (AC-04). É uma só instrução, por isso não precisa de `withTransaction`.

### 5.2. Login

```mermaid
sequenceDiagram
  participant W as Web
  participant C as core-api /v1/auth/login
  participant DB as PostgreSQL metro_core
  W->>C: POST {email, password}
  C->>DB: SELECT id, role, password_hash FROM accounts WHERE email = $1
  alt conta existe
    C->>C: verifyPassword(password, password_hash) (tempo constante)
  else não existe
    C->>C: verifyPassword(password, DUMMY_HASH) → false (DD-01)
  end
  alt password certa
    C->>C: SignJWT {sub: id, role} HS256, iat = agora, exp = iat + 900 (DD-05)
    C-->>W: 200 {accessToken, tokenType, expiresIn}
  else
    C-->>W: 401 invalid-credentials (mesmo corpo nos dois casos, FD-06)
  end
```

### 5.3. Pedido autenticado noutra funcionalidade

`createRouter()` → marcador da rota (`requireRole('staff')`, por exemplo) → `jwtVerify` com `algorithms: ['HS256']`, sem tolerância de relógio, exigindo `sub` (UUID), `role` (`passenger` ou `staff`), `iat` e `exp`, e qualquer falha destas dá o `401` do contrato §4 (AC-12) → `req.auth = {accountId: sub, role}` → *handler*. Numa operação de pessoal, o *handler* chama o serviço da funcionalidade, que abre a transação e chama `audit.record(tx, …)` com `actorId = req.auth.accountId` (REQ-DIS-08 é o primeiro consumidor).

## 6. Decisões, alternativas e questões

| ID | Decisão | Alternativas consideradas | Porquê |
|---|---|---|---|
| DD-01 | *Hash* com `crypto.scrypt` do Node: sal aleatório de 16 bytes, chave de 64 bytes, parâmetros `N = 16384`, `r = 8`, `p = 1`, guardados com o *hash* no formato `scrypt$16384$8$1$<sal base64url>$<hash base64url>`. A verificação lê os parâmetros do próprio valor e compara com `crypto.timingSafeEqual`. No arranque calcula-se um `DUMMY_HASH` de uma password aleatória, usado quando o email não existe (FD-06). | `bcrypt` ou `argon2` (dependências novas, não autorizadas); PBKDF2 (também no Node, mas mais fraco contra *hardware* dedicado por igual custo). | Plano da equipa (`scrypt` do Node), sem dependências. Guardar os parâmetros permite mudá-los mais tarde sem invalidar contas. Os valores são os de omissão do Node (cerca de 16 MiB de memória por *hash*), o que mantém os testes rápidos. |
| DD-02 | O email é normalizado na aplicação (`zod`) e a base garante-o com `CHECK (email = lower(btrim(email)))` e `UNIQUE (email)`. O conflito trata-se com `INSERT … ON CONFLICT (email) DO NOTHING`. | Extensão `citext` (mais uma extensão na base, e o `CHECK` continuava a ser preciso para os espaços); índice único sobre `lower(email)` guardando o email original (guarda uma variante que nunca se mostra). | Convenções: unicidade declarada na base. O `CHECK` impede que um caminho que se esqueça da normalização (o script, por exemplo) crie duplicados. |
| DD-03 | **Recusa por omissão (FD-09), a registar no ADR-0012:** `createRouter()` de `@metro/shared/auth` devolve um `express.Router` cujos métodos de rota (todos os de `http.METHODS`, em minúsculas, como o Express os expõe, incluindo `head` e `options`, mais `all`, e os mesmos métodos do objeto devolvido por `route(path)`) verificam se o primeiro *middleware* é um marcador (marcado com um `Symbol` interno), depois de achatar *arrays* de *middleware*. Se não for, acrescentam à frente `denyAll`, que se comporta como `requireRole()` sem papéis. `router.use(…)` só aceita outros *routers* criados com `createRouter()` e lança um erro no arranque se receber uma função. Uma regra `no-restricted-syntax` no `eslint.config.mjs` proíbe `express.Router()`, `Router()`, `app.get/post/put/patch/delete/all/head/options(…)`, `app.route(…)` e `app.use(…)` com uma função escrita no próprio argumento (`ArrowFunctionExpression` ou `FunctionExpression`) com menos de quatro parâmetros, em `backend/*/src`, exceto em `backend/shared/src/auth.ts` (R-08 da revisão). Ficam permitidos, porque não são rotas (R-18): os *middlewares* obtidos por uma chamada, como `app.use(express.json())`, e os gestores de erros de quatro parâmetros, como o do §7. Seletor verificado com o ESLint do repositório a 10/12: `CallExpression[callee.object.name='app'][callee.property.name='use'] > :matches(ArrowFunctionExpression, FunctionExpression)[params.length<4]`. Limites: pela sintaxe, uma função passada por nome (`app.use(handler)`) não se distingue de um *router*, e a aplicação Express só é reconhecida pelo nome `app`; os dois casos ficam para a revisão de código (R-20). | Verificar no arranque e recusar arrancar (não dá a resposta da FD-09 e falha tarde, no deploy); um *middleware* global antes das rotas (não sabe que marcador a rota tem, porque corre antes de o Express escolher a rota); só revisão de código (não é verificável). | O contrato §3 deixa o mecanismo para este design. Fica garantido em dois níveis: o ESLint impede criar rotas fora de `createRouter()`, e `createRouter()` recusa as que não têm marcador (AC-17). |
| DD-04 | **Configuração:** `loadAuthConfig(env, {serviceToken: 'required' \| 'none'})` lê `AUTH_JWT_SECRET` e, se pedido, `SERVICE_TOKEN`; lança `AuthConfigError` se faltar algum, se tiver menos de 32 bytes em UTF-8 ou se forem iguais, com a mensagem a nomear a variável e nunca o valor. Cada serviço chama-o no seu `config.ts` e passa o resultado a `configureAuth(config)` no `index.ts`, antes de escutar. Um marcador usado sem `configureAuth` responde `500` (falha fechada), e não deixa passar o pedido. | Cada marcador ler `process.env` a cada pedido (o contrato pede leitura única no arranque); passar a configuração a cada marcador (`requireRole(config, 'staff')`, que muda a assinatura fixada pelo contrato). | Cumpre o contrato §3 (assinatura `requireRole(...roles)` e leitura no arranque) e o REQ-ACC-09 de forma uniforme nos três serviços. O `core-api` usa `serviceToken: 'required'` (contrato §6); o `notification-service` usará `'none'`; o `validation-service`, `'required'`. |
| DD-05 | Tokens com `jose` (`SignJWT`, `jwtVerify`), dependência de `@metro/shared`. O login emite com a mesma função interna que `signTestToken`, para os dois produzirem tokens iguais (AC-16). | Implementar HS256 à mão com `node:crypto` (mais código de segurança próprio, sem ganho). | `jose` está nas dependências autorizadas e já é usada pelo `core-api` (TASK-TP-03). `jwtVerify` com `algorithms: ['HS256']` recusa `alg: none` e outros algoritmos (AC-12). |
| DD-06 | **Problem Details partilhado, a registar no ADR-0012:** `@metro/shared/problem` exporta `configureProblem({publicPathPrefix})`, chamado por cada serviço no arranque (`'/api'` no `core-api`, `'/api/notifications'` no `notification-service`, o prefixo que o Nginx retira), e `sendProblem(req, res, {type, title, status, detail})`. O `instance` é o prefixo público + o caminho do pedido, **sem a *query string***; nas rotas `/v1/internal/*`, que não devem passar pelo Nginx (bloqueio da plataforma, contrato §5), não se acrescenta prefixo. Acrescenta `traceId`, se `observability` já o tiver posto no pedido; usa `Content-Type: application/problem+json`. O `401` do *middleware* acrescenta `WWW-Authenticate: Bearer` (R-04 da revisão). | Cada serviço com o seu `problem.ts` (`ticket-purchase` e `notifications` previam um cada): os corpos do *middleware* e dos serviços podiam divergir. | Um só formato para os três backends. `ticket-purchase` e `notifications` passam a usar este *helper* em vez de criar o seu (seguimentos indicados em `tasks.md`). |
| DD-07 | `audit_log.at` é preenchido pela base (`DEFAULT now()`, o instante de início da transação), e não passado pela aplicação. | A aplicação passar `at` com o relógio do Core injetado. | A base corre na mesma VM que o Core (DV-02 fala da hora do servidor do Core). Todas as linhas de uma operação ficam com o mesmo instante que os outros `DEFAULT now()` da mesma transação, e quem chama não pode antedatar uma entrada. **Consequência aceite (R-15 da revisão):** o `at` não segue o relógio injetado que `disruptions` usa (`Clock`, DD-04 dessa spec). Numa mesma operação, o `at` da auditoria e os instantes que o serviço calcula podem diferir, e um teste com "agora" fixado não pode comparar o `at` com esse "agora". |
| DD-08 | `audit_log.actor_id` tem FK para `accounts(id)`. Para os testes de outras funcionalidades, `core-api/test/support/accounts.ts` exporta `createTestAccount(pool, {role})`, que insere uma conta (com *hash* calculado uma vez por processo) e devolve `{accountId, token}`. | Sem FK, como `tickets.passenger_id` (desvio às convenções, que pedem FKs declaradas na base); FK com `NOT VALID` (a base não verificaria as linhas novas de forma diferente, só adiaria o problema). | Convenções (FKs na base). O custo para as outras specs é usar `createTestAccount` em vez de `signTestToken` quando a operação grava auditoria. **Condição (R-05 da revisão):** a FK só entra na migração depois de o Miguel aceitar a mudança na spec de `disruptions` (dados comuns e TASK-DIS-06 com `createTestAccount`), registada no `review.md` dessa spec. Um `actorId` sem conta dá o erro `unauthenticated` (FD-12). Fica no `design.md` como DD se os donos de `disruptions` e `staff-management` a aceitarem por escrito; senão passa a ADR (R-03). |
| DD-09 | O script `create-staff` é um ficheiro TypeScript compilado com o resto (`dist/scripts/create-staff.js`), executado com `node` (`npm run create-staff --workspace backend/core-api`, ou `docker compose exec core-api node dist/scripts/create-staff.js`). Usa `config.ts` para a `DATABASE_URL`, `password.ts` para o *hash*, e um só `INSERT … ON CONFLICT (email) DO NOTHING` seguido da leitura do papel existente. Códigos de saída: 0 (criada ou já `staff`), 1 (configuração ou password inválida), 2 (email de um passageiro). Não escreve o email nem a password na saída. | Inserir o pessoal numa migração (a password, ou o seu *hash*, ficaria no repositório); um *endpoint* administrativo (precisaria de uma credencial inicial, o que é o mesmo problema). | FD-07 e princípio 17. Corre em qualquer ambiente com as credenciais desse ambiente; onde e por quem é a OQ-1. |
| DD-10 | **Sessão na web:** o token fica em `sessionStorage` (sobrevive a recarregar a página, desaparece ao fechar o separador), com o instante de expiração calculado de `expiresIn`. `apiFetch` acrescenta `Authorization: Bearer`; um `401` em qualquer chamada autenticada limpa a sessão e mostra Entrar com a mensagem "A sessão terminou. Entra de novo.". Sair limpa a sessão. As vistas do pessoal aparecem conforme o `role` de `/api/v1/me`, mas a autorização é sempre a do backend (princípio 15). | Só em memória (perde-se ao recarregar a página, o que é pior para a demo); `localStorage` (fica depois de fechar o navegador, contra o "sair é esquecer o token" da DV-18); *cookies* (proibidos pelo contrato §2). | DV-18, contrato §2 e REQ-ACC-12. O risco de XSS é o mesmo de qualquer armazenamento acessível por JavaScript; a SPA não insere HTML vindo da API. |

## 7. Falhas, segurança e consistência

| Situação | Comportamento | Requisito |
|---|---|---|
| BD inacessível no registo, no login ou em `/v1/me` | `isConnectionError` (TASK-TP-03) → `503` + `Retry-After: 5`. O registo é uma só instrução: ou insere, ou não insere. O login não emite token sem ler a conta. | REQ-ACC-11, AC-22 |
| Resposta do registo perdida | O cliente repete e recebe `409`; a web mostra "Esta conta já existe. Entra com o teu email." e leva a Entrar. Nunca há segunda conta. | FD-03, FD-05, AC-02 |
| Registos simultâneos com o mesmo email | `ON CONFLICT DO NOTHING`: um `201`, o outro `409`. | AC-04 |
| Auditoria revertida | `audit.record` usa o `tx` de quem chama; se a operação falha, a linha desaparece com ela. | REQ-ACC-08, AC-18 |
| Tentativa de alterar ou apagar a auditoria | O *trigger* recusa `UPDATE` e `DELETE`. (`TRUNCATE` não dispara *triggers* de linha; só os testes o usam, no `reset` da base de teste.) | AC-24 |
| Autorização | Só o *middleware* autentica. `accountId` vem de `req.auth`; os esquemas `strict` recusam `role`, `accountId` e outros campos extra no corpo. `GET /v1/me` ignora parâmetros de consulta. | Princípio 15; AC-03, AC-10 |
| Enumeração de contas | O login responde igual e gasta o mesmo trabalho (`scrypt`) com ou sem conta. O registo revela que o email existe (FD-05, aceite). | FD-05, FD-06 |
| Segredos | `AUTH_JWT_SECRET`, `SERVICE_TOKEN`, `STAFF_PASSWORD` e `DATABASE_URL` só vêm do ambiente; nenhum tem valor por omissão no código nem no `compose.yaml` (que usa `${VAR:?…}`). O `.env.example` documenta-os sem valores. Os Dockerfiles não declaram `ENV` nem `ARG` com eles. | Princípio 17; AC-19, AC-21 |
| Logs | O *middleware* e o módulo `accounts` não escrevem em log o corpo dos pedidos, o cabeçalho `Authorization`, emails, passwords nem *hashes*. Um erro inesperado regista o código do domínio e o `accountId` quando existe. | Convenções (*Logs*); AC-20 |
| Corpo JSON mal formado | O `core-api` monta, depois das rotas, um gestor de erros próprio que substitui o do Express. Os erros do `express.json()` com `type = 'entity.parse.failed'` (e os outros erros de leitura do corpo) dão `400` em Problem Details com `sendProblem`, e o log regista só o tipo do erro, nunca a mensagem nem o `stack`. **Motivo, verificado na revisão:** a mensagem do `body-parser` contém um excerto do corpo (por exemplo, `..."password":segredo-12"...`), e o gestor por omissão do Express escreve o `stack` no `stderr` fora de `NODE_ENV=test` (R-02). | REQ-ACC-01, REQ-ACC-10; AC-03, AC-20 |
| Token válido sem conta | `GET /v1/me` não encontra a conta → `401` com o corpo do contrato §4. `audit.record` recebe `foreign_key_violation` em `actor_id` → erro `unauthenticated` → a transação reverte e quem chama responde `401`. | FD-12; AC-09, AC-18 |
| Token de serviço | Comparação com `crypto.timingSafeEqual` sobre *buffers* do mesmo comprimento (comprimentos diferentes → recusa sem comparar). | Contrato §5; AC-15 |
| Custo do `scrypt` | Cerca de 16 MiB e algumas dezenas de milissegundos por *hash*; sem *rate limiting* (FD-06), um ataque de força bruta ao login gasta CPU do Core. Fica como limitação no relatório. | FD-06; DV-13 |

## 8. Estratégia de verificação

| AC | Tipo de teste | Onde |
|---|---|---|
| AC-12 a AC-17; AC-19 (parte `loadAuthConfig`) | Unitário/integração do *middleware* com uma app Express de teste na porta 0, sem base de dados; `tA` e `tST` vêm de `signTestToken` (exceção dos dados comuns, R-01) | `backend/shared/src/auth.test.ts` |
| AC-01 a AC-07, AC-09, AC-10, AC-20, AC-22 | Aceitação HTTP com PostgreSQL real (`TEST_DATABASE_URL`, esquema por ficheiro, como na TASK-TP-05). AC-20 captura `process.stdout.write`/`process.stderr.write` durante os pedidos, com `NODE_ENV` diferente de `test`. AC-22 aponta o *pool* para uma porta fechada, como a TASK-TP-11. | `backend/core-api/test/integration/accounts.acceptance.test.ts` |
| AC-05 (formato), DD-01 | Unitário do `password.ts` | `backend/core-api/src/modules/accounts/password.test.ts` |
| FD-06 (*hash* fictício) | Unitário do serviço com um repositório falso que não encontra a conta e um `verifyPassword` espiado: a verificação corre uma vez, com o `DUMMY_HASH` (R-13) | `backend/core-api/src/modules/accounts/accounts.service.test.ts` |
| AC-18, AC-24 | Integração com PostgreSQL real; o teste insere o `actor` diretamente em `accounts`, para depender só da migração (R-06) | `backend/core-api/test/integration/audit.integration.test.ts` |
| AC-08 | Integração: o teste corre o script compilado como processo filho com o ambiente de teste | `backend/core-api/test/integration/create-staff.integration.test.ts` |
| AC-19 (parte do processo) | Processo filho `node dist/index.js` com cada configuração inválida; espera o código de saída com prazo explícito | `backend/core-api/src/index.test.ts` (já existe desde a TASK-TP-03) |
| AC-11 | Aceitação HTTP, com tokens do login real, contra a carteira | `backend/core-api/test/integration/accounts.wallet.acceptance.test.ts` (depende de TASK-TP-08/09) |
| AC-21 | Comandos registados em `validation.md` com estes padrões (R-17): (1) `git grep -nE '(AUTH_JWT_SECRET\|SERVICE_TOKEN\|STAFF_PASSWORD)[[:space:]]*[:=][[:space:]]*[^[:space:]$]'` (um valor atribuído que não é uma referência `${…}`); (2) `git grep -nE '[0-9a-f]{64}'` (valores como os de `openssl rand -hex 32`), revendo cada resultado; (3) `git grep -nE 'BEGIN [A-Z ]*PRIVATE KEY\|gh[pousr]_[A-Za-z0-9]{20,}'`. Nas três imagens: `docker image inspect --format '{{json .Config.Env}}'` não contém `AUTH_JWT_SECRET`, `SERVICE_TOKEN` nem `STAFF_PASSWORD`, e `docker history --no-trunc` não mostra esses nomes com valores | `validation.md` |
| AC-23 | Demonstração manual registada em `validation.md` (passos e capturas), porque não há *runner* de testes de componentes no `frontend` e o Playwright continua *Planned*. O caso do `401` usa um token de `signTestToken` com `expiresInSeconds = -1`, gerado com o segredo do `.env` local e guardado na sessão pelas ferramentas do browser | `validation.md` |

O `@metro/shared` passa a ter o script `test` (`tsx --test "src/**/*.test.ts"`), para entrar no `npm test` da raiz.

## 9. Impacto em configuração, CI e deployment

- **Dependências:** `@metro/shared` passa a depender de `jose` (autorizada) e a ter `express` e `@types/express` como dependências de desenvolvimento, com `express` também em `peerDependencies` (os três backends já o têm). Nenhuma dependência nova no `core-api` (`jose`, `uuid`, `zod`, `pg` e `node-pg-migrate` chegam com a TASK-TP-03).
- **`backend/shared/package.json`:** `exports` ganha `./auth` e `./problem`, com as mesmas condições (`types`, `development`, `default`) de `.`.
- **Variáveis do `core-api`:** `AUTH_JWT_SECRET` e `SERVICE_TOKEN` passam a ser obrigatórias. `STAFF_EMAIL` e `STAFF_PASSWORD` só são lidas pelo script.
- **`compose.yaml`:** `AUTH_JWT_SECRET: ${AUTH_JWT_SECRET:?AUTH_JWT_SECRET is required}` e o mesmo para `SERVICE_TOKEN` no `core-api` (os outros serviços acrescentam as suas nas suas funcionalidades).
- **`scripts/dev.mjs` e `.env.example`:** passar as duas variáveis ao `core-api`; o `.env.example` explica como gerar cada valor (`openssl rand -hex 32`) e o script de pessoal.
- **`.github/workflows/pipeline.yml`:** `source-checks` gera os dois segredos de teste por job; `container-smoke` e `verify-published-images` geram valores efémeros, mascarados, exportados para `$GITHUB_ENV` antes do primeiro comando Compose. O deploy já lê `secrets.AUTH_JWT_SECRET` e `secrets.SERVICE_TOKEN` (linhas 255–256 do *pipeline*).
- **Sobreposição com `ticket-purchase`:** a TASK-TP-13 previa acrescentar `AUTH_JWT_SECRET` ao compose e ao CI. Com este design, essa parte passa para a TASK-ACC-05 e a TP-13 fica só com a `DATABASE_URL` e as migrações. O mesmo dono (Bruno) coordena as duas.
- **`backend/Dockerfile`:** nada a mudar além do que a TASK-TP-13 já prevê (copiar `migrations/`); o script de pessoal vai em `dist/`.
- **Nginx:** sem alterações aqui; o bloqueio de `/api/v1/internal/` é da plataforma (contrato §5).
- **ADR:** a DD-03 e a DD-06 aplicam-se aos três backends e ficam registadas no **ADR-0012** antes da TASK-ACC-04; a exceção da FD-03 ao princípio 7 fica no **ADR-0013** antes da TASK-ACC-09 (R-03 e R-07 da revisão; linhas acrescentadas à tabela de `Documentation/adr/README.md`).
