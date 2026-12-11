# Contrato do token de autenticação

**Estado:** aceite, 2026-12-09 (PR #25, aprovado pelo Gonçalo e pelo João). Proposto a 2026-12-08.
**Dono:** Bruno (`accounts-access`). **Consumidores:** todas as funcionalidades com rotas autenticadas.
**Fontes:** FR-18, FR-22, NFR-5, A-01 e A-07 (`Documentation/Requirements.md`); DV-07, DV-10 e DV-12 (`Documentation/plans/duvidas.md`); plano da equipa, secção "Dependências entre funcionalidades"; `.ai/steering/conventions.md` (secções *Authentication and authorization* e *Errors*); FD-04 de `.ai/sdd/specs/ticket-purchase/requirements.md`.
**Decisões:** DV-17 (token de serviço), DV-18 (sem *refresh tokens*) e DV-20 (autenticação do validador), todas com a opção A, decididas pela equipa a 9/12 no PR #24 (`Documentation/plans/duvidas.md`, Parte C).

## 1. Papéis

| Papel | Como se obtém | O que pode fazer, em termos gerais |
|---|---|---|
| `passenger` | Registo público da conta (`accounts-access`) | Comprar bilhetes e consultar só os seus (FR-10, FR-18); gerir as suas subscrições e preferências (FR-19, FR-20, A-01). |
| `staff` | Conta criada pelo script `create-staff` do Core, com as credenciais do ambiente (FD-07 de `accounts-access`); não há registo público de pessoal | Operações de pessoal (FR-5 a FR-9 e FR-15 a FR-17); as que alteram dados são sempre auditadas (FR-22) |
| Sem token | Qualquer pessoa | Consultar a rede, os horários e as viagens (A-01). |

Só existem estes dois papéis, sem subperfis (DV-10). Cada rota declara o papel que aceita; as regras de negócio de cada operação ficam na spec da funcionalidade.

## 2. Token de utilizador

| Aspeto | Regra |
|---|---|
| Emissor | Só o `core-api`, no login (`POST /v1/auth/login`, definido na spec de `accounts-access`). |
| Formato | JWT compacto, assinado com HS256. |
| Segredo | `AUTH_JWT_SECRET`, com pelo menos 32 bytes aleatórios (por exemplo, `openssl rand -hex 32`). Não tem valor por omissão: um serviço que precise dele não arranca sem ele. Localmente vem de um `.env` não versionado; no CI é gerado em cada job; no deploy vem dos segredos do *environment* do GitHub. |
| Cabeçalho JOSE | `{"alg": "HS256", "typ": "JWT"}`. Um token com outro `alg`, incluindo `none`, é recusado. |
| *Claims* | `sub`: UUID v7 da conta. `role`: `passenger` ou `staff`. `iat` e `exp`: segundos desde a época Unix, com `exp = iat + 900` (15 minutos). |
| Dados pessoais | Nenhuns. O token não leva email nem nome (NFR-5). |
| Tolerância de relógio | Nenhuma. Os serviços correm na mesma VM. |
| Envio | Cabeçalho `Authorization: Bearer <token>`. Nunca em *query string* nem em *cookies*. |
| Renovação | Não há *refresh tokens* (DV-18). Um token expirado dá `401`; a web limpa a sessão e pede um novo login. Sair da sessão é a web esquecer o token, que continua válido até ao `exp` (no máximo 15 minutos). |

Exemplo do cabeçalho e do *payload*, já descodificados:

```json
{ "alg": "HS256", "typ": "JWT" }
{
  "sub": "01a25706-e780-76e9-be30-e36bb274bfe0",
  "role": "passenger",
  "iat": 1796756400,
  "exp": 1796757300
}
```

## 3. *Middleware* partilhado

Fica em `backend/shared/src/auth.ts` e importa-se de `@metro/shared/auth`; o caminho `./auth` é acrescentado ao `exports` de `backend/shared/package.json` na implementação. Nenhum serviço implementa a sua própria validação do token (convenções).

| Exportação | Comportamento |
|---|---|
| `requireRole(...roles)` | Valida o token. Sem token, ou com um token mal formado, com assinatura errada ou expirado → `401`. Papel fora da lista → `403`. Em caso de sucesso, coloca `req.auth = { accountId, role }` no pedido. |
| `optionalAuth()` | Sem cabeçalho `Authorization`, segue sem `req.auth`. Com um token inválido → `401`: um token mau nunca é ignorado. Serve para rotas públicas que mostram mais a quem está autenticado (por exemplo, a ocupação na DV-04). |
| `publicRoute()` | Marca a rota como pública, sem ler o token. As convenções chamam-lhe `public()`, mas `public` é uma palavra reservada do JavaScript em modo estrito. |
| `requireServiceToken()` | Ver §5. |
| `signTestToken({ sub, role, expiresInSeconds?, secret? })` | Só para testes. Produz um token com o mesmo algoritmo e as mesmas *claims*; `expiresInSeconds` vale 900 por omissão e pode ser negativo, para testar tokens expirados. |

Uma rota sem `requireRole`, `optionalAuth`, `publicRoute` nem `requireServiceToken` é recusada (convenções). Como isso se garante no Express fica no `design.md` de `accounts-access`.

O `accountId` vem sempre de `req.auth`, nunca do corpo do pedido (convenções). Única exceção explícita: `staffAccountId` encaminhado pelo `validation-service` no corpo da rota interna `POST /v1/internal/validations`, protegida por `SERVICE_TOKEN` (ver §5 e §6). O *middleware* lê os segredos do ambiente uma vez, no arranque, e nunca regista em log o token nem o cabeçalho `Authorization`.

## 4. Respostas de erro (RFC 9457)

`401`, com o cabeçalho `WWW-Authenticate: Bearer`. A resposta é a mesma para token em falta, mal formado, com assinatura errada ou expirado, para não revelar o motivo:

```json
{
  "type": "https://metroisjustabus.example/problems/unauthenticated",
  "title": "Authentication required",
  "status": 401,
  "detail": "A valid access token is required.",
  "instance": "/api/v1/me/tickets",
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736"
}
```

`403`, quando o token é válido mas o papel não serve para a rota:

```json
{
  "type": "https://metroisjustabus.example/problems/forbidden",
  "title": "Forbidden",
  "status": 403,
  "detail": "This account cannot perform this operation.",
  "instance": "/api/v1/disruptions",
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736"
}
```

O formato do `traceId` é definido em `observability`; aqui é só ilustrativo.

## 5. Token de serviço (DV-17)

| Aspeto | Regra |
|---|---|
| Sentido | Só `validation-service` → `core-api`, nas rotas `/v1/internal/*` (hoje só `POST /v1/internal/validations`, plano da equipa). É a única chamada HTTP entre backends: as notificações usam o RabbitMQ. |
| Segredo | `SERVICE_TOKEN`, com pelo menos 32 bytes aleatórios e o mesmo valor nos dois serviços. Segue as mesmas regras de `AUTH_JWT_SECRET` (§2) e tem de ser diferente dele. |
| Envio | `Authorization: Bearer <SERVICE_TOKEN>`. |
| Validação | `requireServiceToken()` em todas as rotas `/v1/internal/*` do Core. A comparação é feita em tempo constante (`crypto.timingSafeEqual`). |
| Identidade do operador (exceção) | Em `POST /v1/internal/validations`, o `validation-service` autentica primeiro o JWT `staff` na fronteira pública (`requireRole('staff')`) e encaminha `staffAccountId` (`req.auth.accountId`) no corpo JSON para o Core. O Core aceita esse campo **apenas** nesta rota interna protegida por `requireServiceToken()`; nenhuma rota pública lê `accountId`/`userId` do corpo (§3). |
| `X-Trace-Id` | O Core gera primeiro um ID novo; só depois de `requireServiceToken()` aceitar o token pode adotar um cabeçalho válido. Com token inválido ou ausente, o `401`, o cabeçalho de resposta e os logs usam o ID gerado, nunca o valor recebido (`observability.md`, ADR-0011). |
| Separação | Um token de utilizador numa rota interna → `401`. O token de serviço numa rota de utilizador → `401`, porque não é um JWT válido. |
| Exposição | As rotas internas não devem ser alcançáveis pela web pública. Pede-se ao dono da plataforma que o Nginx recuse `/api/v1/internal` (com ou sem `/`, por exemplo `return 404`). O `validation-service` chama o Core diretamente na rede Docker. |
| Rotação | Muda-se nos dois serviços no mesmo deploy. |

Exemplo: com `Authorization: Bearer <SERVICE_TOKEN>` válido e `X-Trace-Id: 4bf92f3577b34da6a3ce929d0e0e4736`, o Core devolve e regista esse ID. Com o mesmo cabeçalho e token de serviço errado, responde `401` com um ID novo diferente. O segredo do exemplo é um marcador, nunca um valor de teste ou de produção.

## 6. Quem valida o quê

| Serviço | Token de utilizador | Token de serviço | Variáveis |
|---|---|---|---|
| `core-api` | Emite e valida | Valida (`/v1/internal/*`) | `AUTH_JWT_SECRET`, `SERVICE_TOKEN` |
| `notification-service` | Valida nas rotas de subscrições, preferências e notificações (A-01) | — | `AUTH_JWT_SECRET` |
| `validation-service` | Valida em `POST /v1/validations` (web: `POST /api/validation/v1/validations`): só `staff` (DV-20, FD-07, §7) e encaminha `staffAccountId` no corpo para `POST /v1/internal/validations` (exceção §5) | Envia | `AUTH_JWT_SECRET`, `SERVICE_TOKEN` |

## 7. Autenticação do validador (DV-20)

O `POST /v1/validations` do `validation-service` (alcançável pela web via `POST /api/validation/v1/validations`, FD-07 de `ticket-validation`) consome bilhetes, por isso exige um token `staff`: a rota usa `requireRole('staff')`. A página web do validador simulado entra com uma conta de pessoal e envia esse token. O `validation-service` precisa de `AUTH_JWT_SECRET` para validar o token de utilizador e de `SERVICE_TOKEN` para chamar o Core (§5). Decidido pelo João, dono de `ticket-validation`, a 9/12.

## 8. Compatibilidade com a FD-04 de `ticket-purchase`

A FD-04 (JWT interino) usa o mesmo algoritmo, o mesmo segredo e as mesmas *claims* (`sub`, `role`, `exp`). Com este contrato, `role` passa também a aceitar `staff`, e os testes de `ticket-purchase` passam a gerar os seus tokens com `signTestToken`. O *middleware* interino `requirePassenger` (TASK-TP-06) é substituído por `requireRole('passenger')`.

## 9. Verificação prevista

A implementação (`accounts-access`) tem de ter testes para:

- token em falta, mal formado, com assinatura errada, expirado e com `alg: none` → `401`, sempre com o mesmo corpo;
- papel errado → `403`;
- `optionalAuth`: sem cabeçalho segue sem `req.auth`; com um token inválido → `401`;
- `publicRoute` sem token → a rota responde;
- token de serviço certo → passa; errado ou em falta → `401`; um token de utilizador numa rota interna → `401`;
- um token criado com `signTestToken` é aceite por `requireRole`.

Em `ticket-validation` (DV-20, FD-07): `POST /api/validation/v1/validations` (`POST /v1/validations` no `validation-service`) sem token, com um token inválido ou com `SERVICE_TOKEN` → `401`; com um token `passenger` → `403`.

Para o NFR-5: uma pesquisa no repositório e nas imagens confirma que não há segredos, e os logs não contêm o cabeçalho `Authorization`. O resultado fica no `validation.md` de `accounts-access`.
