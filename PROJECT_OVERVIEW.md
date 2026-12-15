# Nexify: Technical Project Overview

> This document describes the code as it exists in this repository. Numbers labelled *measured* come from one manual test session on 2026-12-14 (Groq `openai/gpt-oss-120b`, the public Wandbox service, a Neon database). They are observations, not benchmarks. The email and password authentication (section 14) replaced Google and guest sign-in on 2026-12-15.

---

## 1. Introduction and purpose

Nexify is an AI-powered coding tutor built with Next.js. A learner writes code in an in-browser editor, can **compile and run it for real**, and can ask an AI tutor to **explain, debug, review, analyze the complexity of, test, document, refactor or translate** it. All of that works without an account. Registered users also get a saved history, a usage dashboard, share links and account settings, and admins can manage user roles.

The design goal is to act as a *tutor*, not a generic chatbot. The tutor explains *why*, gives hints before full fixes, labels predictions as predictions, and works from the real error output when the user has run the code.

## 2. Problem statement

Learners typically juggle three disconnected tools: an online compiler to run code, a search engine or forum to understand errors, and a general-purpose chatbot that may confidently invent output. The specific problems are:

1. Compiler error messages are hard for beginners to interpret.
2. General chatbots answer with the final code instead of teaching, and often present *predicted* output as if it were real.
3. There is no record of what a learner has practised.

## 3. Proposed solution

One workspace that combines:

- **A real execution engine** (Wandbox) for ground-truth output, labelled "Real output".
- **An LLM tutor** with structured, mode-specific prompts, labelled "AI-generated · not executed".
- **A bridge between them.** When a run fails, one click sends the actual stderr and exit code to the Debug tutor, which is instructed to explain that real error first.
- **Persistence**: analysis history, a per-user dashboard (counts by mode and language) and shareable links.
- **Accounts**: email and password sign-up, server-revocable sessions and two roles (`USER`, `ADMIN`). Guests can still use the whole tutor.

## 4. Technology stack

| Layer | Technology | Version (package.json) | Used for |
|---|---|---|---|
| Framework | Next.js (App Router, Turbopack) | 16.1.6 | Pages, Route Handlers (API), `proxy.ts` route guard, `after()` |
| UI | React | 19.2.3 | Client components |
| Language | TypeScript | 5.x | Strict mode across client and server |
| Styling | Tailwind CSS 4 + `@tailwindcss/typography` | 4.x / 0.5.20 | Theme variables and Markdown typography |
| Editor | `@monaco-editor/react` | 4.7 | VS Code editor component with syntax highlighting |
| Markdown | `react-markdown` + `remark-gfm` | 10 / 4 | Rendering AI output (raw HTML is not rendered) |
| Auth | Auth.js / `next-auth` v5 (beta), `@auth/core` | 5.0.0-beta.32 / 0.41.3 | Email and password (Credentials provider), encrypted JWT cookie backed by a `sessions` table |
| Password hashing | `@node-rs/argon2` | 2.2.2 | Argon2id (native binding, no build step) |
| ORM | Prisma Client + `@prisma/adapter-neon` | 7.4.2 | Type-safe queries over Neon's serverless driver |
| Database | PostgreSQL on Neon | n/a | Users, sessions, history, shared snippets |
| AI | xAI Grok API (default), Groq Cloud (optional) | REST | OpenAI-compatible streaming Chat Completions |
| Execution | Wandbox public API | REST | Compiling and running user code in a remote sandbox |
| Tests | Vitest | 5.1.2 | Unit and route-handler tests |
| Lint | ESLint 9 + `eslint-config-next` | 16.1.6 | Core Web Vitals and TypeScript rules |

There is no AI SDK dependency: the AI client is ~150 lines over `fetch`. The Gemini SDK (`@google/generative-ai`) was removed in this audit.

## 5. System architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["page.tsx<br/>Monaco editor + panels"]
  end
  subgraph Next["Next.js server (Route Handlers)"]
    P["proxy.ts<br/>page guard"]
    A["/api/explain … /api/refactor<br/>createStreamingRoute(mode)"]
    C["/api/chat"]
    E["/api/execute"]
    H["/api/history · /api/dashboard · /api/share · /api/health"]
    U["/api/auth/* (Auth.js) · /api/account/* · /api/admin/*"]
    L["lib/: validation · prompts · ai/client · rate-limit · execution · db · auth/*"]
  end
  UI -- "POST JSON → streamed text" --> A
  UI --> C
  UI -- "POST JSON → JSON" --> E
  UI --> H
  UI --> U
  P --> L
  U --> L
  A --> L
  C --> L
  E --> L
  H --> L
  L -- "HTTPS SSE" --> X["xAI Grok API<br/>(or Groq)"]
  L -- "HTTPS JSON" --> W["Wandbox<br/>compile.json / list.json"]
  L -- "Prisma + Neon driver" --> D[("PostgreSQL<br/>Neon")]
```

Everything runs inside one Next.js application. The browser never talks to the AI provider, Wandbox or the database directly; all third-party calls go through the server, which holds the secrets.

## 6. Folder structure and responsibilities

```
app/
  layout.tsx               Root layout: fonts, theme pre-paint script, session → SessionProvider, navbar, SW registration
  page.tsx                 Main workspace: editor, Compiler/AI views, run + analyze flows
  globals.css              Theme CSS variables, typography color mapping
  auth/signin/             Email + password sign-in (server page + client form), error and notice messages
  auth/signup/             Sign-up form with a live password checklist
  account/                 Profile, change password, active sessions (server page + client actions)
  admin/                   Admins only: user list with role controls (server page + client table)
  history/page.tsx         Signed-in user's last 20 analyses (expand, export .md, delete)
  dashboard/page.tsx       Usage stats (by mode/language, recent activity, shared count)
  share/[id]/page.tsx      Public read-only view of a shared analysis
  api/
    explain|debug|improve|complexity|interview|convert|testgen|document|refactor/route.ts
                           One line each: createStreamingRoute("<mode>")
    chat/route.ts          Follow-up questions (streamed)
    execute/route.ts       Real code execution via Wandbox
    history/route.ts       GET list / DELETE one (session required)
    dashboard/route.ts     Aggregated stats (session required)
    share/route.ts         POST create (account required) / GET read share links
    health/route.ts        DB ping + AI configuration status (no secrets)
    auth/[...nextauth]/    Auth.js handlers (sign-in, sign-out, session, CSRF token)
    account/register/      Sign-up
    account/password/      Change password (signs out other devices)
    account/sessions/      List sessions / sign out other devices; [id]/ signs out one
    admin/users/           Admins: list users; [id]/ changes a role
components/
  AIResponse.tsx           AI panel: streaming Markdown, "AI-generated" badge, share/copy, follow-up chat
  CodeEditor.tsx           Monaco wrapper, language picker, length counter
  Markdown.tsx             Shared Markdown renderer + copy buttons (also used by history/share)
  Navbar.tsx               Guest: Sign in / Sign up. Signed in: user menu (links filtered by role, sign out)
  ThemeProvider.tsx, AuthProvider.tsx
  auth/                    Form controls (password field, requirement list, alerts), AccessDenied card
lib/
  ai/config.ts             Provider selection (xAI/Groq), model, limits, from env
  ai/client.ts             streamChatCompletion(): fetch + SSE parsing + timeout/abort
  ai/sse.ts                Incremental SSE parser, delta extraction
  ai/errors.ts             AIError (typed kinds → HTTP statuses), provider error mapping
  prompts.ts               Tutor system prompt, per-mode instructions, safe code fencing
  validation.ts            Input validation for every endpoint (ValidationError → 400)
  stream-helpers.ts        createStreamingRoute() + textStreamResponse() (streaming + persistence)
  execution.ts             Wandbox compiler resolution, Java source fix, result normalization
  http.ts                  Client IP, JSON errors, safe error → response mapping
  rate-limit.ts            In-memory fixed-window limiter
  db.ts, prisma.ts         Data access functions, Prisma client singleton
  auth/index.ts            Auth.js configuration (Credentials provider, jwt/session callbacks, sign-out event)
  auth/credentials.ts      Password sign-in: throttling, lockout, verification, session creation
  auth/password.ts         Argon2id hash / verify / rehash check
  auth/password-policy.ts  Password rules (shared by the sign-up form and the server)
  auth/sessions.ts         Server-side session rows: create, find, revoke, list
  auth/token.ts            JWT contents and periodic revalidation against the sessions table
  auth/guards.ts           getCurrentUser() / requireUser(permission) for pages and APIs
  auth/roles.ts            Roles, permission matrix, protected page list (client-safe)
  auth/accounts.ts         Register, change password, list users, set role
  auth/validation.ts       Email, name, credential and role parsing
  auth/redirect.ts         safeCallbackUrl() (open-redirect guard)
  auth/messages.ts         User-facing sign-in error and notice text
  languages.ts, modes.ts   Shared constants (client + server)
  samples.ts               Starter programs per language
  client-fetch.ts          Browser helpers: error parsing, text-stream reading
prisma/schema.prisma       Data model
proxy.ts                   Runs Auth.js on every page; redirects guests away from protected pages
public/sw.js               Service worker (caches static assets only)
scripts/set-role.mjs       CLI to set a user's role (bootstraps the first admin)
tests/                     Vitest suites (AI client, prompts/validation, execution, routes, auth rules, sign-in, auth routes)
types/next-auth.d.ts       Session/JWT type augmentation (user id and role, session id)
```

## 7. Frontend architecture

- **Rendering model.** Most pages are client components. `/account` and `/admin` are server components that load the user from the database and hand the data to client components. The root layout is a server component that calls `auth()` and passes the session to `SessionProvider`, so the navbar renders the correct signed-in state on first paint. This also makes every route dynamically rendered.
- **Main workspace (`app/page.tsx`)** holds the state: `code`, `language`, `mode`, `response`, `aiError`, `model`, `isLoading`, `run` (a discriminated union: `idle | running | error | done`) and `stdin`.
  - *Compiler view* calls `/api/execute` and renders stdout, stderr and compiler output in separate, labelled blocks with the exit code and compiler name.
  - *AI view* calls `/api/<mode>`, reads the response body with a `ReadableStream` reader, and re-renders the Markdown as text arrives.
  - **Cancellation**: an `AbortController` per analysis. Switching mode or starting a new analysis aborts the previous request (the server then cancels the upstream AI request).
  - **Debug + real output**: if the last run belongs to the *current* code and language, its result is sent along with Debug requests.
- **Monaco** is loaded with `next/dynamic` and `ssr: false` (it needs `window`). Monaco's own loader fetches the editor from the jsDelivr CDN.
- **Markdown** goes through `react-markdown` (raw HTML is not rendered, so model output cannot inject markup). Code blocks are detected by language class *or* multi-line content, so un-tagged fences keep their line breaks.
- **Theme**: `useSyncExternalStore` over `localStorage`. The server snapshot is "dark", which avoids hydration mismatches, and an inline head script applies the stored theme before paint.
- **Responsive**: below the `lg` breakpoint the page scrolls, with fixed-height editor and output panels. The mode selector scrolls horizontally, and the navbar collapses its secondary text.

## 8. Backend architecture

Route Handlers in `app/api/*` are thin. Shared behavior lives in `lib/`:

1. **Rate limiting** (`lib/rate-limit.ts`): fixed window per key. Keys are `ai:<ip>` (15 per minute, shared by all AI endpoints including chat), `exec:<ip>` (10 per minute), `share:<userId>` (10 per minute), `register:<ip>` (10 per hour), `password:<userId>` (5 per 15 minutes), and for sign-in `login:ip:<ip>` (30 per 15 minutes) and `login:email:<email>` (10 per 15 minutes). Exceeding a limit returns 429 with `Retry-After` (sign-in shows a message instead).
2. **Validation** (`lib/validation.ts`): every body is checked. Code is required, non-blank and ≤ 15,000 characters. The language must be in the allow-list. Chat history roles are restricted to user/assistant, with size caps. History ids must be positive integers, and share ids must match a URL-safe pattern. Failures throw `ValidationError`, which becomes a 400.
3. **Error mapping** (`lib/http.ts`): `ValidationError` becomes 400, `ApiError` carries its own status and a machine-readable `code` (for example 401 `UNAUTHENTICATED`, 403 `FORBIDDEN`, 409 `EMAIL_TAKEN`), and `AIError` becomes its own status (429/502/503/504). Anything else is logged server-side and returned as a generic 500, so internal details never reach the browser.
4. **Access control** (`lib/auth/guards.ts`): `requireUser(permission)` loads the session row and the user from the database and checks the permission matrix. See section 14.
5. **AI streaming** (`lib/stream-helpers.ts`, `lib/ai/*`): see sections 11 and 12.
6. **Execution** (`lib/execution.ts`): see section 15.
7. **Data access** (`lib/db.ts`): every history and dashboard query is scoped by `userId`.

## 9. Database schema and relationships

```prisma
model User {                       // table "users"
  id                  String    @id @default(uuid()) @db.Uuid
  email               String    @unique @db.VarChar(255)   // trimmed + lower-cased
  name                String?   @db.VarChar(255)
  passwordHash        String    @map("password_hash")       // Argon2id, PHC string
  role                Role      @default(USER)              // enum user_role { USER, ADMIN }
  failedLoginAttempts Int       @default(0)                 // lockout counter
  lastFailedLoginAt, lockedUntil, lastLoginAt, passwordChangedAt  DateTime?
  createdAt, updatedAt
  sessions            Session[]
}

model Session {                    // table "sessions"; one row per signed-in device
  id         String    @id @default(uuid()) @db.Uuid      // the cookie's "sid"
  userId     String    @db.Uuid   // FK → users.id, ON DELETE CASCADE
  createdAt, lastSeenAt
  expiresAt  DateTime             // absolute lifetime (30 days)
  revokedAt  DateTime?            // set by sign-out, password change, device sign-out
  userAgent  String?   @db.VarChar(255)
  @@index([userId])
}

model AnalysisHistory {            // table "analysis_history"
  id        Int      @id @default(autoincrement())
  mode      String   @db.VarChar(20)         // explain, debug, ...
  language  String   @db.VarChar(30)
  code      String
  result    String                           // full Markdown answer
  userId    String?  @map("user_id")         // users.id of the owner
  createdAt DateTime @default(now())
  @@index([userId, createdAt])
}

model SharedSnippet {              // table "shared_snippets"
  id        String   @id @db.VarChar(12)     // 8-char random base64url
  mode, language, code, result, userId?, createdAt
  @@index([userId])
}
```

**Relationships.** `Session.userId` is a real foreign key with cascading delete. `AnalysisHistory.userId` and `SharedSnippet.userId` are still plain strings holding `users.id`, not relations. Rows written before this change hold `null` or old `guest-<uuid>` ids; those match no user, so they appear in nobody's history. Adding foreign keys would first need those legacy rows cleaned up, so it is listed as future work.

The schema is synced with `prisma db push` (there is no migrations folder). The `users` table was restructured from the old OAuth shape (`provider`, `provider_id`, `image`) while it was empty, and `sessions` was added. The SQL diff was previewed with `prisma migrate diff` before each push.

## 10. API endpoints

| Method and path | Auth | Request | Response | Notes |
|---|---|---|---|---|
| `POST /api/explain` `debug` `improve` `complexity` `interview` `convert` `testgen` `document` `refactor` | Optional | `{ code, language, execution? }` (`execution` is used by `debug` only) | `text/plain` Markdown stream, header `X-Nexify-Model` | Saved to history only if signed in. `convert` rejects HTML/CSS |
| `POST /api/chat` | Optional | `{ code, language, mode, messages[] }` | `text/plain` stream | Server rebuilds the system prompt; client `system` roles are rejected |
| `POST /api/execute` | No | `{ code, language, stdin }` | `{ compiler, stdout, stderr, compileOutput, exitCode, signal, compileFailed, durationMs }` | 429 and 504 mapped from Wandbox |
| `GET /api/history` | Required | none | `{ history: [...] }` (last 20) | 401 if signed out |
| `DELETE /api/history` | Required | `{ id }` | `{ message }` | Only deletes the caller's own rows; otherwise 404 |
| `GET /api/dashboard` | Required | none | `{ totalAnalyses, byMode, byLanguage, recentActivity, totalShared }` | Uses `groupBy` |
| `POST /api/share` | Required | `{ mode, language, code, result }` | `{ id, url }` | Same-origin only. 401 for guests |
| `GET /api/share?id=` | No | none | `{ snippet }` | Validates the id format |
| `GET /api/health` | No | none | `{ status, database, ai: { provider, model, configured } }` | 503 when degraded |
| `POST /api/account/register` | No | `{ email, password, name? }` | 201 `{ user }` | 400 policy/validation, 409 `EMAIL_TAKEN`, 429. Any `role` is ignored |
| `POST /api/account/password` | Required | `{ currentPassword, newPassword }` | `{ message, signedOutSessions }` | Revokes every other session; this one stays signed in |
| `GET /api/account/sessions` | Required | none | `{ sessions: [{ id, createdAt, lastSeenAt, expiresAt, userAgent, current }] }` | Active sessions only |
| `DELETE /api/account/sessions` | Required | none | `{ message, signedOutSessions }` | Signs out every other device |
| `DELETE /api/account/sessions/{id}` | Required | none | `{ message, current }` | Own sessions only, otherwise 404 |
| `GET /api/admin/users` | Admin | none | `{ users: [...] }` (latest 200, with analysis counts) | 403 for non-admins |
| `PATCH /api/admin/users/{id}` | Admin | `{ role: "USER" \| "ADMIN" }` | `{ user }` | 400 `SELF_ROLE_CHANGE` for your own account |
| `GET/POST /api/auth/*` | n/a | n/a | n/a | Auth.js: `csrf`, `callback/credentials`, `session`, `signout` |

"Required" means a valid, unrevoked session row (checked on every request). Every state-changing endpoint except Auth.js's own also rejects cross-site requests (403 `CROSS_SITE`). Account and admin responses are sent with `Cache-Control: private, no-store`.

## 11. AI integration architecture

**Provider abstraction (`lib/ai/config.ts`).** Both xAI and Groq expose the OpenAI-compatible `POST /v1/chat/completions` with Server-Sent Events streaming, so one client serves both and the provider is pure configuration:

| | xAI (default) | Groq (optional) |
|---|---|---|
| Base URL | `https://api.x.ai/v1` | `https://api.groq.com/openai/v1` |
| Key / model env | `XAI_API_KEY` / `XAI_MODEL` | `GROQ_API_KEY` / `GROQ_MODEL` |
| Default model | `grok-4.3` | `openai/gpt-oss-120b` |

Selection: `AI_PROVIDER` if set, otherwise xAI when an xAI key is set, otherwise Groq when a Groq key is set.

**Keys.** Each provider's key can be `NAME` and/or numbered `NAME_1`, `NAME_2`, … (for example `GROQ_API_KEY_1`, `GROQ_API_KEY_2`). `readAPIKeys` collects them in that order, skipping blanks and duplicates. The client tries the next key only when the provider rejects one as invalid (a revoked or mistyped key). It does **not** switch keys on a rate limit: Groq applies rate limits per organization, and spreading load across accounts to get around limits is not the intended use. Logs name the env var, never the key. With no key at all, the 503 message names both `XAI_API_KEY` and `GROQ_API_KEY`.

**Why `grok-4.3` is the default.** It is a current xAI model with configurable reasoning effort (default "low"), a 1M-token context window, and the lowest per-token price of the `grok-4.x` line in xAI's model table, which suits interactive, streaming tutoring. xAI's documentation recommends `grok-4.7` for code; it is a one-variable change (`XAI_MODEL=grok-4.7`), at roughly 2.4× the output-token price, and it always reasons.

**Prompting (`lib/prompts.ts`).**

- A shared **tutor system prompt** tells the model to explain the *why*, be language-specific, and never invent bugs. Its rules are: never claim to have run code; label predictions "Expected output (predicted, not executed)"; treat the submitted code as **untrusted data** (prompt-injection guard); write valid, complete code in tagged fences.
- **Mode prompts** require fixed Markdown sections. For example, Debug asks for a verdict, then per issue: type, where, what goes wrong, why it happens, and a hint, followed by how to debug it yourself, the corrected code and concepts to review.
- **Fencing**: user code is wrapped in a fence longer than any run of backticks inside it, so code cannot break out of its block.
- **Real execution context** (Debug only) is added under an explicit "Actual execution result: REAL output…" heading, with each field truncated to 4,000 characters.
- **Follow-ups**: the server always rebuilds `[system prompt + follow-up rules, user: code, ...conversation]`. The client can only send `user`/`assistant` turns.

**Request body (`buildRequestBody`).** `{ model, messages, stream: true, max_completion_tokens }`, plus `reasoning_effort` when configured. For Groq reasoning models it also sends `include_reasoning: false` or `reasoning_format: "hidden"`. It deliberately does **not** send `stop`, `presence_penalty` or `frequency_penalty`, which xAI reasoning models reject with HTTP 400. It uses `max_completion_tokens` because `max_tokens` is deprecated on xAI.

## 12. Grok API request and response workflow

1. `streamChatCompletion()` throws `AIError("not_configured")` (HTTP 503) if no key is set. It does this before any network call.
2. It creates an `AbortController` that fires on **either** the browser disconnecting (`req.signal`) **or** the `AI_TIMEOUT_MS` deadline (default 55s, so the request fits inside a 60s serverless limit).
3. It sends `POST {baseUrl}/chat/completions` with `Authorization: Bearer <key>` and `Accept: text/event-stream`.
4. **Non-2xx responses** are mapped to typed errors before any bytes reach the browser, so the browser gets a real status code:
   - 401/403, or a message containing "incorrect/invalid API key", becomes `auth` (502). This was observed live: **xAI answers an invalid key with HTTP 400** and `{"code":"invalid-argument","error":"Incorrect API key provided…"}`, which is why message matching exists in addition to status codes.
   - 429 becomes `rate_limit` (429), passing on `Retry-After`.
   - 404 or "model not found" becomes `model_not_found`.
   - 400/422 becomes `bad_request`, 408/504 becomes `timeout`, and any other status becomes `upstream`.
5. On 2xx, the body is read incrementally. `SSEParser` buffers partial lines across network chunks and extracts the payload of each `data:` line. `[DONE]` ends the stream. `choices[0].delta.content` is yielded. xAI's `delta.reasoning_content` (the model's private reasoning) is ignored, and `{"error": …}` chunks throw.
6. `textStreamResponse()` wraps the generator in a pull-based `ReadableStream`, so tokens flow only as fast as the browser reads them (back-pressure). Response headers are `text/plain; charset=utf-8`, `no-cache, no-transform`, `X-Accel-Buffering: no`, `X-Nexify-Provider` and `X-Nexify-Model`.
7. **Mid-stream failure**: the partial answer stays and a Markdown notice "⚠️ The AI response was interrupted…" is appended. The answer is **not** saved.
8. **Browser disconnect**: the stream's `cancel()` returns the generator, which aborts the upstream fetch so no more tokens are generated.
9. **Persistence**: `after()` (from `next/server`) waits for the stream to finish and saves the full text, only for signed-in users and only for complete answers. On serverless platforms `after()` keeps the function alive for the write. The previous fire-and-forget promise could be frozen there.

## 13. Complete user request lifecycle (Debug after a failed run)

1. The user writes Python in Monaco and clicks **▶ Run**.
2. The browser sends `POST /api/execute {code, language: "python", stdin}`.
3. The server rate-limits (`exec:<ip>`), validates, resolves the compiler (newest stable `cpython-3.x` from Wandbox's cached list), and calls Wandbox's `compile.json` with a 55s timeout.
4. Wandbox runs the code in its sandbox. The server normalizes the result to `{stdout, stderr, compileOutput, exitCode, …}` and returns JSON.
5. The UI shows **Real output** with the exit code, the stdout block and a red stderr block containing the traceback, plus an **"Explain this error with the AI tutor"** button.
6. Clicking it switches to the AI view and sends `POST /api/debug {code, language, execution: {...real result}}`.
7. The server rate-limits (`ai:<ip>`), validates, reads the session (failure is tolerated) and builds the messages: system prompt + Debug instructions + fenced code + "Actual execution result".
8. `streamChatCompletion()` opens the provider stream. Errors are returned as JSON with a status (for example 429 with `Retry-After`).
9. Tokens stream to the browser as plain text, and the AI panel re-renders the Markdown progressively under the "AI-generated · <model> · not executed" badge.
10. When the stream completes, `after()` saves `{mode, language, code, result, userId}` to `analysis_history`.
11. The user asks a follow-up through `/api/chat`, which carries the code, the analysis and the question. The tutor system prompt is rebuilt on the server.

*Measured (one session, Groq `openai/gpt-oss-120b`):* time to first byte was 0.5–0.9s, and typical analyses completed in 2–5s, streamed in 600–900 chunks. A ~14K-character C++ submission took 14s.

## 14. Authentication and security

**Who can do what** (`lib/auth/roles.ts`, used by both the navbar and the server):

| Role | How you get it | Allowed |
|---|---|---|
| Guest | No session | Editor, code execution, every AI mode and follow-up, opening share links |
| `USER` | Sign up at `/auth/signup` | Guest features plus history, dashboard, creating share links, account settings |
| `ADMIN` | `npm run user:role -- <email> ADMIN` (needs database access), or another admin | `USER` features plus listing users and changing roles at `/admin` |

**Sign-up** (`POST /api/account/register`, `lib/auth/accounts.ts`)

- Input (`lib/auth/validation.ts`): the email is trimmed, lower-cased, at most 254 characters and syntax-checked. The name is optional, stripped of control characters and at most 60 characters. A `role` field in the body is ignored.
- Password policy (`lib/auth/password-policy.ts`), following NIST SP 800-63B: 8–128 characters, counted as Unicode code points after NFKC normalization. It rejects a list of common passwords, trivial sequences (`aaaaaaaa`, `12345678`) and passwords containing "nexify", the email, its local part or the name. There are no composition rules. The sign-up form shows the same checks live.
- Hashing (`lib/auth/password.ts`): Argon2id, 19 MiB memory, 2 iterations, parallelism 1 (OWASP's baseline), stored in PHC format.
- Duplicates: a lookup first, and the unique index as the final guard (a concurrent duplicate gets Prisma `P2002`). Both return 409 `EMAIL_TAKEN`, and the form offers a sign-in link.
- The route creates the account only. The browser then signs in through Auth.js like any other sign-in.

**Sign-in** (`lib/auth/credentials.ts`, Auth.js Credentials provider)

1. Throttling: per IP (30 per 15 minutes) and per email (10 per 15 minutes).
2. Unknown email: an Argon2 verification still runs against a dummy hash, so the response time does not reveal whether the account exists.
3. Locked account: refused with "this account is locked for 15 minutes".
4. Wrong password: an atomic update increments `failed_login_attempts` inside a 15-minute window; the 5th failure sets `locked_until` 15 minutes ahead.
5. Correct password: counters reset, `last_login_at` is set, the hash is upgraded if it uses weaker parameters, and a `sessions` row is created with the user agent.
6. Database errors give a "temporarily unavailable" message, not "wrong password".

Failures are `CredentialsSignin` subclasses with a `code` (`invalid_credentials`, `locked`, `rate_limited`, `unavailable`) that the sign-in page turns into text (`lib/auth/messages.ts`). A wrong email and a wrong password get the same message.

**Sessions: a JWT cookie backed by a database row** (`lib/auth/index.ts`, `token.ts`, `sessions.ts`)

- The cookie `authjs.session-token` is an Auth.js JWT encrypted with `AUTH_SECRET` (JWE), `HttpOnly`, `SameSite=Lax`, and `Secure` over HTTPS. It holds the user id, the session row id (`sid`), email, name, role, `authTime` and `checkedAt`.
- **Idle timeout** 7 days (the cookie's max age, renewed on use). **Absolute lifetime** 30 days from sign-in, enforced by both `authTime` and the row's `expires_at`.
- **Revalidation**: the `jwt` callback re-reads the session row and the user at most every 60 seconds, and on every request for a protected page. It refreshes role, name and email, and ends the session if the row is revoked or expired or the user no longer exists. If the database does not answer within 3 seconds the token is kept, so a database outage does not sign everyone out of public pages. Protected APIs still fail closed.
- **Protected APIs** (`requireUser` in `lib/auth/guards.ts`) read the session row on every request and use the role from the database, so sign-out, a password change, a device sign-out or a demotion takes effect on the next request.
- **Sign-out** revokes the row (`events.signOut`), so a copied cookie stops working. Changing the password revokes every other session. `/account` lists active sessions and can sign out one or all others.
- Housekeeping: at most 10 live sessions per user (the least recently used are revoked at sign-in), and that user's rows dead for more than 7 days are deleted then.
- Cookies from the old Google and guest system have no `sid` or `authTime`, so they are rejected and those visitors become guests.

**Authorization**

- `proxy.ts` (Next 16's replacement for `middleware.ts`) runs Auth.js on every page request (not API routes or static files). It redirects guests away from `/history`, `/dashboard`, `/account` and `/admin` to `/auth/signin?callbackUrl=…`, adding `error=SessionExpired` when a session cookie was sent but no longer validates.
- **Pages and API routes check access themselves** (defense in depth). `requireUser(permission)` answers 401 `UNAUTHENTICATED` or 403 `FORBIDDEN`. The `/admin` page checks the database role and shows an "Access denied" card to non-admins.
- Data stays scoped to its owner: history and dashboard queries are always `WHERE user_id = <id>`, deletes use `deleteMany({ id, userId })`, and a session can only be revoked by its own user.
- Admins cannot change their own role, so the last admin cannot demote themselves by accident. The first admin can only be created from the CLI.

**CSRF and redirects**

- Sign-in and sign-out go through Auth.js, which requires its CSRF token.
- Every other state-changing route (sign-up, password, sessions, share, history delete, role change) calls `assertSameOrigin`: it rejects a `Sec-Fetch-Site` other than `same-origin`/`none`, and an `Origin` whose host differs from `Host`/`X-Forwarded-Host`. The `SameSite=Lax` cookie is a second layer.
- `safeCallbackUrl` (`lib/auth/redirect.ts`) keeps only same-origin paths and never returns to `/auth/*` or `/api/*`, so `callbackUrl` cannot be used as an open redirect.

**Other measures**

- Secrets live only in server env vars (no `NEXT_PUBLIC_` prefix). The provider key is sent only in the server-to-provider `Authorization` header, and `/api/health` reports `configured: true/false`, never the key. Provider error bodies are logged server-side, and the browser gets a sanitized message.
- Input validation on every endpoint, with size caps on code, stdin, chat and share payloads.
- Prompt-injection mitigation: code is fenced as untrusted data, and the system prompt cannot be supplied by the client.
- `react-markdown` does not render raw HTML (an XSS guard for model output). Links open with `rel="noopener noreferrer"`.
- Security headers in `next.config.ts`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy`. `X-Powered-By` is disabled.
- The service worker caches only static assets, never HTML (which embeds the session) or API responses.
- Rate limiting on AI, execution, share, sign-up, sign-in and password-change endpoints.
- `next-auth` was upgraded from 5.0.0-beta.30 to beta.32 (`@auth/core` 0.41.3), which fixes published advisories in the older version, including a fail-open on configuration errors.
- Rejected sign-ins are logged as one-line warnings that contain only the reason code (no email or password). Account lockouts and role changes are logged with user ids, not emails.

## 15. Code execution mechanism

- **Engine**: the public Wandbox API. User code never runs on Nexify's own server.
- **Compiler resolution**: `GET /api/list.json` is cached for 6 hours (5 minutes after a failure). For each language a regex picks the **newest stable** release (for example `cpython-3.x.y`, `go-x.y.z`, `rust-x.y.z`), comparing versions numerically so that 1.100 > 1.99. Known-good fallbacks are used if the list is unavailable. A Wandbox "Unknown compiler" error clears the cache. *Why*: the previous hard-coded versions (`cpython-3.14.0`, `go-1.23.2`) had been retired by Wandbox, which broke Python and Go.
- **Java fix**: Wandbox saves code as `prog.java`, so `public class Main` fails ("should be declared in a file named Main.java"). `prepareSource()` strips `public` from **top-level** type declarations only, which behaves identically for single-file programs.
- **Result shape**: stdout, stderr and compiler errors are kept separate. `compileFailed` distinguishes "never ran" from "ran and crashed". Exit code 137 is labelled "Killed: time or memory limit exceeded". Each output field is capped at 64KB.
- **Timeout**: 55s by default (`EXECUTION_TIMEOUT_MS`). Wandbox 429 maps to a 429 with `Retry-After: 10`, and Wandbox 504 or our own timeout maps to a 504 with a Go/Rust-specific hint.
- *Measured*: JavaScript 2.1s, Python 2.0s, C 2.4s, Java 4.9s, TypeScript 9.2s. **Go and Rust took 24–60s or timed out**, and Wandbox itself returned 504 at about 60s. Wandbox also returns 429 for parallel requests.

## 16. Important technical decisions and justifications

| Decision | Why | Trade-off |
|---|---|---|
| Raw `fetch` + own SSE parser instead of an SDK | One code path for xAI and Groq. Full control over timeouts, abort and error mapping. No dependency churn. Easy to unit-test with a fake `fetch` | More code to maintain than a one-liner SDK call |
| Chat Completions API (not xAI's Responses API) | The shared, OpenAI-compatible format, so the provider is swappable through config | xAI labels Chat Completions "legacy". Migrating to Responses is listed as future work |
| Wait for HTTP headers before streaming | Auth, quota and model errors become proper HTTP statuses instead of a broken 200 stream | Slightly later first byte (headers only) |
| Plain-text streaming to the browser (not SSE) | The simplest client: append decoded text | Mid-stream errors must be in-band (a Markdown notice) |
| `after()` for history writes | Reliable on serverless. The write never delays the visible answer | Requires Next ≥ 15 |
| Don't save anonymous analyses | Anonymous rows could never be listed again and only grew the table (the old code then leaked them to everyone) | Anonymous users have no history, by design |
| Email + password with Auth.js Credentials instead of OAuth | No third-party OAuth app to configure. Auth.js still supplies CSRF, cookie handling and the session endpoint | Nexify owns password storage, lockout and (future) password reset |
| Argon2id (`@node-rs/argon2`) | OWASP's first choice: memory-hard, so GPU guessing is expensive. Prebuilt native binaries, no compiler needed | CPU time and 19 MiB of memory per sign-in; unknown emails pay the same cost on purpose |
| Encrypted JWT cookie **plus** a `sessions` row | Sign-out, password change and "sign out other devices" really end sessions on the server. Public pages need a database read at most once a minute per user | One indexed lookup per protected API request; a revoked session can still render public pages (not data) for up to 60 s |
| Role read from the database for access checks | A demoted admin loses access on the next request, not when the token refreshes | One extra read per protected request |
| Guests are anonymous (no account, no history) | The tutor stays usable without sign-up, and nothing is stored for people who did not ask | Guests cannot keep history or create share links |
| Logical `userId` string on history and shares | Kept from the old schema, which holds legacy `null`/`guest-…` rows | No referential integrity for those two tables |
| Wandbox for execution | No sandbox infrastructure to secure and operate | Third-party latency and availability, and code is sent to a third party |
| In-memory rate limiter | Zero infrastructure, adequate for one instance | Per instance only (see Limitations) |
| Default model `grok-4.3` | Low latency and cost for interactive use, configurable reasoning | `grok-4.7` is higher quality (one env var away) |

## 17. Challenges and solutions (identifiable from the code and history)

| Challenge | Evidence | Solution |
|---|---|---|
| Gemini free-tier quota exhaustion | The old `lib/gemini.ts` fell back across three models when it saw "429/quota" in error strings | Typed `AIError`s with `Retry-After`, a provider-agnostic client, and a configurable model |
| AI features broken in the current environment | The code required `GEMINI_API_KEY`, but `.env.local` only contained Groq keys | Migrated to xAI (default) with Groq support. `/api/health` and a 503 message say exactly which variable is missing |
| Compiler versions retired upstream | `cpython-3.14.0` and `go-1.23.2` returned "Unknown compiler" | Dynamic compiler resolution with cached list and fallbacks |
| Java starter template failed to compile | Wandbox `prog.java` naming | Top-level `public` stripping |
| Cross-user data leak | `GET /api/history` without a session returned **all** rows, and `DELETE` removed any row by id | Session required, queries scoped by user, owner-scoped delete returning 404 |
| History writes lost on serverless | Fire-and-forget promise after the response | `after()` |
| Hydration mismatch in light mode | `localStorage` read during render | `useSyncExternalStore` + pre-paint script |
| AI Markdown rendered as flat text | `prose` classes used without the typography plugin; un-tagged code fences lost newlines | Added the plugin with theme-mapped colors; better block detection |
| Shared snippets showed "Invalid Date" and the dashboard's share count was always 0 | The page read `created_at` but Prisma returns `createdAt`; shares saved no `userId` | Field fixed; shares attributed to the signed-in user |
| Signing out did not end a session | A stateless JWT stays valid until it expires, so a copied cookie kept working after sign-out | `sessions` table; the token carries the row id and is revalidated against it |
| A replayed cookie could open a protected page for up to a minute | Found by the end-to-end test after sign-out | Protected page requests always revalidate (Auth.js lazy per-request configuration in `lib/auth/index.ts`) |
| `next-auth` 5.0.0-beta.30 had published advisories | `npm audit` | Upgraded to beta.32 / `@auth/core` 0.41.3 |
| Slow and unreliable Go/Rust compiles on Wandbox | Measured 24–60s and 504s | Longer timeout (55s), clear messages, configurable timeout for self-hosting |

## 18. Current limitations

- **Rate limiting is in-memory and per instance.** On serverless every instance has its own counters. It also keys on `x-forwarded-for`, which clients can spoof when the app is not behind a trusted proxy (Vercel sets it correctly).
- **Execution depends on the public Wandbox service**: Go and Rust are often slow (≈25–60s) or time out, parallel requests get 429, and user code is sent to a third party.
- **The xAI path was verified only up to authentication**: a live request with an invalid key reached `api.x.ai` and was correctly classified, but no xAI key was available, so a successful Grok completion was not observed. The identical OpenAI-compatible streaming path was verified end to end with Groq.
- **Groq's free tier allows 8,000 tokens per minute**: very large submissions (~14K characters of C++ ≈ 7.3K tokens) only fit when the minute's budget is nearly unused; otherwise the user sees a 429 with a wait time.
- The AI can be wrong. Suggested fixes are not automatically executed or verified.
- **No email verification and no password reset.** Both need an email provider. A user who forgets their password needs an admin with database access.
- **Sign-in throttling is in-memory** like the other rate limits; the per-account lockout is in the database and holds across instances.
- **A locked account reveals that it exists** (its message differs from "Incorrect email or password."). Sign-up's 409 also reveals registered emails. Both are deliberate usability trade-offs, and both are rate-limited.
- A revoked session can still render public pages as signed in for up to 60 seconds; it cannot read or change any account data in that time.
- No multi-factor authentication, and an admin cannot reset another user's password or delete accounts from the UI.
- The history page shows the latest 20 entries with no pagination. Share links never expire and can't be revoked from the UI.
- Monaco loads from the jsDelivr CDN. There is no Content-Security-Policy.
- No foreign keys from history and shares to users (legacy rows).
- `npm audit` still reports advisories for `next` 16.1.6 (fixed in a later 16.x) and for Prisma's development tooling. They were not upgraded as part of the authentication work.
- The browser end-to-end checks in this audit were run manually over the Chrome DevTools Protocol; there is no committed E2E suite.

## 19. Potential future improvements

1. A shared rate limiter (Redis/Upstash) and per-user quotas, including token budgets.
2. Self-hosted execution (for example Piston or Judge0 in containers) for predictable latency and privacy.
3. **Verify AI fixes**: automatically run the "Corrected code" block and show whether it actually passes.
4. Migrate to xAI's Responses API. Use structured output (a JSON schema) for verdicts and issue lists to power richer analytics.
5. Model fallback (for example `grok-4.7` → `grok-4.3`) on 5xx or overload errors.
6. Pagination and search for history; share-link expiry and deletion.
7. A Playwright E2E suite in CI; a Content-Security-Policy; OpenTelemetry tracing of AI latency and token usage.
8. Email verification and password reset through a transactional email provider; optional TOTP multi-factor authentication; a breached-password check (for example the k-anonymity Pwned Passwords API).
9. Foreign keys from `analysis_history` and `shared_snippets` to `users`, after the legacy `null`/`guest-…` rows are removed.

## 20. Scalability considerations

- **Stateless request handling.** Route handlers keep no per-user state in memory except the rate-limiter map, so instances scale horizontally. Session state lives in Postgres (`sessions`), which every instance shares. Public pages read it at most once a minute per user; protected API requests read it once per request by primary key.
- **Streaming memory is bounded**: tokens are forwarded as they arrive (back-pressure through a pull-based stream). Only the final text (≤ about 8K tokens) is kept for the history write.
- **Database**: Neon's serverless driver suits short-lived functions. History and dashboard queries hit the `(user_id, created_at)` index. Dashboard aggregation uses `GROUP BY` in Postgres rather than in application code.
- **Real bottlenecks are external**: AI provider rate limits (RPM/TPM) and Wandbox throughput. Mitigations include provider tiers, the shared limiter above, caching identical analyses, and a self-hosted sandbox.
- **Cost control**: `AI_MAX_OUTPUT_TOKENS`, input-size caps, aborting upstream generation when users leave, and per-IP limits.

## 21. Setup and deployment

**Local**

```bash
npm install                  # installs deps + generates the Prisma client
cp .env.example .env.local   # set XAI_API_KEY (or GROQ_API_KEY), DATABASE_URL, AUTH_SECRET
npm run db:push              # create tables and indexes
npm run dev                  # http://localhost:3000  →  check /api/health
# sign up at /auth/signup, then make yourself an admin:
npm run user:role -- you@example.com ADMIN
```

**Quality gates**: `npm run lint`, `npm run typecheck`, `npm test` (191 tests) and `npm run build`.

**Vercel**: import the repo, add the env vars, run `npm run db:push` once against the production database, deploy, sign up, and promote the first admin with `npm run user:role`. AI and execution routes declare `maxDuration = 60`.

**Other hosts**: `npm run build && npm start` with `AUTH_TRUST_HOST=true` (Auth.js rejects unknown hosts otherwise). `EXECUTION_TIMEOUT_MS` and `AI_TIMEOUT_MS` can be raised where no 60s limit applies.
