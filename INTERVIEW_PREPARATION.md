# Nexify: Interview Preparation

Every answer below is grounded in this repository. File references are given so you can open the code and check before the interview. Numbers marked *measured* come from one manual test session (2026-12-14). Present them as observations, never as benchmarks.

> **Honesty note.** Be ready to explain any line you mention. If you are asked how parts were built (for example the xAI migration, the hardening and the email/password authentication, all done in AI-assisted sessions), describe the process truthfully. Interviewers probe exactly these areas.

---

## 1. 30-second introduction

"Nexify is an AI coding tutor I built with Next.js and TypeScript. You write code in a Monaco editor, run it on a real compiler, and get feedback from an LLM tutor (xAI's Grok) that explains, debugs, reviews or analyzes the complexity of your code. The key design idea is that real execution output and AI predictions are kept strictly separate and labelled. When your code crashes, one click sends the *actual* error to the tutor so it explains the real failure instead of guessing. Anyone can use it as a guest. Registered users sign up with email and password and get history, a dashboard and share links, stored in PostgreSQL through Prisma."

## 2. Two-minute explanation

"Nexify solves a problem I saw with learners: they bounce between an online compiler, Stack Overflow and a chatbot that confidently invents output.

The frontend is a Next.js App Router app in React 19. The main page has two views. The **Compiler** view sends code and stdin to `/api/execute`. The server forwards it to the Wandbox sandbox, picking the newest stable compiler from Wandbox's live compiler list, and returns stdout, stderr, compiler errors and the exit code separately. The **AI** view has nine tutor modes: Explain, Debug, Improve, Complexity and so on.

Each AI mode is a route handler produced by one factory, `createStreamingRoute(mode)`. The pipeline is: rate-limit by IP, validate the input, build a prompt (a shared tutor system prompt plus mode-specific structured instructions, with the code fenced as untrusted data), then open a streaming Chat Completions request to xAI. I wait for the provider's HTTP status before streaming, so a bad key or a rate limit becomes a proper 502 or 429 for the browser instead of a broken stream. Then I parse the Server-Sent Events incrementally and forward only the answer text as a plain-text stream, which the UI renders as Markdown while it arrives. When the stream completes, Next's `after()` saves the analysis to Postgres, only for signed-in users and only if the answer finished.

Auth is email and password on Auth.js's Credentials provider. Passwords are hashed with Argon2id, failed sign-ins lock the account after five tries, and the session cookie is an encrypted JWT that points at a row in a `sessions` table, so signing out really ends the session on the server. There are two roles, `USER` and `ADMIN`, and guests can use the whole tutor without an account. Every history query is scoped to the session user. I have 191 Vitest tests covering the SSE parser, the error mapping, validation, execution, the route handlers and the auth flows, with a fake provider and an in-memory fake database."

## 3. Architecture diagram

```mermaid
flowchart TB
  U[Learner's browser<br/>React 19 + Monaco] -->|POST code, stdin| EX[/api/execute/]
  U -->|POST code, language, execution?| AI[/api/&lt;mode&gt;<br/>createStreamingRoute/]
  U -->|POST conversation| CH[/api/chat/]
  U -->|GET, DELETE| HI[/api/history, /api/dashboard, /api/share/]
  U -->|sign-up, sign-in, account, admin| AU[/api/account/*, /api/auth/*, /api/admin/*/]

  subgraph Server[Next.js Route Handlers]
    RL[rate-limit.ts<br/>fixed window per IP]
    VA[validation.ts]
    PR[prompts.ts<br/>tutor system prompt + modes]
    CL[ai/client.ts<br/>fetch + SSE parser + timeout/abort]
    ST[stream-helpers.ts<br/>ReadableStream + after]
    EXE[execution.ts<br/>compiler resolution]
    DB[db.ts + Prisma]
    AUTH[lib/auth/*<br/>Argon2id, lockout, sessions, roles]
  end

  AI --> RL --> VA --> PR --> CL --> ST
  CH --> RL
  EX --> RL
  EX --> EXE --> W[(Wandbox API)]
  CL -->|SSE| X[(xAI Grok API<br/>or Groq)]
  ST -->|after: save on success| DB
  HI --> AUTH
  AU --> AUTH --> DB
  HI --> DB --> PG[(PostgreSQL / Neon)]
  ST -->|text/plain stream| U
```

## 4. How it works internally (step by step)

1. **Editor**: `components/CodeEditor.tsx` wraps Monaco (loaded client-only with `next/dynamic`, `ssr: false`).
2. **Run**: `app/page.tsx` → `POST /api/execute` → `lib/validation.ts` (`parseExecuteRequest`) → `lib/execution.ts` (`runCode`): get the cached compiler list, `pickCompiler`, `prepareSource` (the Java fix), POST to Wandbox with a 55s timeout, `normaliseWandboxResult`.
3. **Analyze**: `POST /api/<mode>` → `createStreamingRoute` (`lib/stream-helpers.ts`): `rateLimit("ai:<ip>")` → `parseAnalysisRequest` → `auth()` (optional) → `buildAnalysisMessages` (`lib/prompts.ts`) → `streamChatCompletion` (`lib/ai/client.ts`) → `textStreamResponse`.
4. **Streaming**: the provider sends SSE `data: {json}` lines; `SSEParser` reassembles them across chunks; `extractDeltaText` takes `choices[0].delta.content`. A pull-based `ReadableStream` forwards the text to the browser, which reads it with `res.body.getReader()` (`lib/client-fetch.ts`).
5. **Persist**: `after()` awaits stream completion, then `saveAnalysis(...)`.
6. **Follow-up**: `POST /api/chat`. The server rebuilds the system prompt and the code context, and the client supplies only user/assistant turns.
7. **History and dashboard**: `requireUser("history:read")` (`lib/auth/guards.ts`) checks the session row and the role, then session-scoped Prisma queries run. The dashboard uses `groupBy` for counts by mode and language.
8. **Sign-up and sign-in**: the sign-up form posts to `/api/account/register` (`lib/auth/accounts.ts`: validate, Argon2id hash, insert). The browser then calls Auth.js `signIn("credentials")`, which runs `authenticateWithPassword` (`lib/auth/credentials.ts`: throttle, look up, verify, lockout, create a `sessions` row) and sets the encrypted cookie. `proxy.ts` checks the cookie on every page and sends guests away from protected pages.

## 5. Why each technology

| Technology | Why it was chosen here |
|---|---|
| **Next.js App Router** | UI and API in one deployable app. Route Handlers keep secrets server-side. `after()` for post-response work. `proxy.ts` for page guards |
| **TypeScript (strict)** | Shared types between client and server (`AnalysisMode`, `LanguageId`, `ExecutionResult`). Discriminated unions model UI state (`RunState`) |
| **Monaco** | The VS Code editing experience and syntax highlighting for all 10 languages, with no custom work |
| **Tailwind 4 + typography** | Fast styling. CSS variables give light/dark themes, and the `prose` colors are mapped onto them |
| **react-markdown + GFM** | Renders model Markdown (tables, fenced code) **without** executing raw HTML, which matters for safety |
| **Auth.js v5 (Credentials provider)** | Supplies the sign-in endpoint, CSRF token, encrypted cookie and `useSession`, so the app only writes the password check and session rules |
| **Argon2id (`@node-rs/argon2`)** | OWASP's recommended password hash. Memory-hard, so GPU guessing is expensive. Prebuilt binaries, nothing to compile |
| **Prisma + Neon adapter** | Type-safe queries and schema-as-code. Neon's serverless driver suits short-lived functions |
| **PostgreSQL** | Relational, strong aggregation (`GROUP BY`), indexes for the per-user, newest-first access pattern |
| **xAI Grok API** | Current reasoning-capable models with an OpenAI-compatible API, so streaming code is portable (Groq works through the same client) |
| **Wandbox** | Real compilers for 8 languages without running untrusted code on our own servers |
| **Vitest** | Fast TypeScript tests. Easy module mocking (`vi.mock`) for auth, the database and `after()` |

---

## 6. Project-specific technical questions (with answers)

### Architecture and design

**Q1. Walk me through what happens when a user clicks "Run Analysis".**
The browser POSTs `{code, language}` to `/api/<mode>`. `createStreamingRoute` rate-limits by IP (15 per minute across AI endpoints), validates the body (non-blank, ≤ 15,000 characters, allow-listed language), optionally reads the session, and builds two messages: the tutor system prompt and a user message with the mode instructions plus the fenced code. `streamChatCompletion` POSTs to `https://api.x.ai/v1/chat/completions` with `stream: true`, waits for a 2xx, and yields text deltas parsed from SSE. `textStreamResponse` turns that into a `text/plain` stream. The browser appends the chunks and re-renders the Markdown. On completion, `after()` saves the result if the user is signed in.

**Q2. Why do all nine AI routes share one factory?**
They differ only in the prompt. The factory (`lib/stream-helpers.ts`) means rate limiting, validation, error mapping, streaming and persistence are implemented and tested once. Each route file is a few lines: it exports `maxDuration` (which must be a static export per route file).

**Q3. Why wait for the provider's response headers before streaming to the browser?**
Once a 200 and the first bytes are sent, you can't change the status code. By awaiting the provider's status first, an invalid key, an exhausted quota or a wrong model becomes a real HTTP error (502/429) with a JSON message the UI can display, and the client can honour `Retry-After`. Only failures *after* streaming starts are reported in-band.

**Q4. How do you handle an error in the middle of a stream?**
The generator throws, `textStreamResponse` catches it, appends a visible Markdown notice ("⚠️ The AI response was interrupted…"), closes the stream cleanly, and resolves the completion promise with `null`, so nothing partial is saved. A route test (`tests/routes.test.ts`) checks that the partial text stays, the notice appears and `saveAnalysis` is not called.

**Q5. What happens if the user navigates away mid-response?**
The browser cancels the fetch, and Next cancels the response stream. `cancel()` calls `deltas.return()`, whose `finally` aborts the `AbortController` on the upstream request, so the provider stops generating (and billing) tokens. The route also passes `req.signal` into the client for the same purpose.

**Q6. Why `after()` instead of saving in the background with a floating promise?**
On serverless platforms the function can be frozen once the response ends, so a floating promise may never finish. `after()` registers work that the platform keeps alive (via `waitUntil`) after the response. It also keeps the database write off the critical path, so the user never waits for it.

**Q7. How is real execution kept separate from AI output?**
In three ways. Different endpoints and data shapes: `/api/execute` returns structured stdout, stderr and exit code from Wandbox, while AI routes return Markdown. Different UI: a green "Real output" badge with compiler and exit code, versus an "AI-generated · model · not executed" badge. And in the prompt itself: the system prompt forbids claiming execution and requires predicted output to be labelled "Expected output (predicted, not executed)". Real results are only fed to Debug under an explicit "Actual execution result: REAL output" heading.

**Q8. How does "Explain this error with the AI tutor" work?**
`page.tsx` stores the last run result along with the code and language it ran. If they still match the editor, Debug requests include `execution: {stdout, stderr, compileOutput, exitCode, compiler}`. The server validates and truncates it (4,000 characters per field in the prompt) and adds it to the Debug prompt with instructions to explain the real error first and never contradict it.

**Q9. Why is the UI state for a run a discriminated union?**
`RunState = idle | running | error{error} | done{result, code, language}`. It makes impossible states unrepresentable (for example a result while still running), and TypeScript forces each branch to be handled when rendering.

### Code execution

**Q10. Why use Wandbox instead of running code on your server?**
Running untrusted code safely needs strong isolation (containers or microVMs, resource limits, no network). Wandbox provides that. The trade-offs are latency (*measured* Go and Rust compiles of 24–60s, sometimes timing out), third-party availability and rate limits (429 on parallel requests), and privacy (code leaves our server). A self-hosted Piston or Judge0 would be the next step.

**Q11. Python and Go execution were broken. What was the root cause and the fix?**
Compiler names were hard-coded (`cpython-3.14.0`, `go-1.23.2`), and Wandbox had retired them, returning "Unknown compiler". Now `lib/execution.ts` fetches `list.json` (cached for 6 hours, or 5 minutes after a failure), picks the newest stable release per language with a regex, compares versions numerically (so `rust-1.100.0` beats `1.99.1`), and falls back to known-good names if the list is down. An "Unknown compiler" error clears the cache.

**Q12. Why does the server rewrite Java code?**
Wandbox saves the source as `prog.java`. Java requires a public top-level class to live in a file with the same name, so `public class Main` fails to compile. `prepareSource` removes `public` from top-level type declarations only (anchored at the start of a line, so nested `public static class` is untouched), which doesn't change behavior for single-file programs. This is unit-tested.

**Q13. How do you tell a compile error from a runtime error?**
Wandbox returns `compiler_error` separately from `program_error`. `normaliseWandboxResult` maps them to `compileOutput` and `stderr`, and sets `compileFailed` when there is compiler output, a non-zero status and no program output. Exit code 137 (SIGKILL) is labelled "Killed: time or memory limit exceeded", as with an infinite loop.

### AI and LLM

**Q14. Why did you migrate from Gemini, and how did you structure the migration?**
In the current environment AI was broken: the code required `GEMINI_API_KEY`, and the old client had grown a quota-driven model-fallback chain that relied on string-matching errors. I replaced it with a provider-agnostic client over the OpenAI-compatible Chat Completions API. xAI is the default, configured by `XAI_API_KEY`/`XAI_MODEL`, and Groq works through the same code. Prompts moved to `lib/prompts.ts`, and errors became typed (`AIError`). The Gemini SDK was removed from `package.json`.

**Q15. Why `grok-4.3` as the default model?**
It is a current xAI model with configurable reasoning effort (default "low"), a 1M-token context and the lowest price of the `grok-4.x` line. That suits an interactive tutor where latency and cost matter. xAI recommends `grok-4.7` for code, and switching is one env var. I made the model configurable precisely because this trade-off depends on the deployment.

**Q16. Why call the API with `fetch` instead of an SDK?**
One small client works for two providers. I control timeouts, abort propagation and error mapping exactly. There are no extra dependencies. And it is easy to test: tests inject a fake `fetch` that returns a streaming `Response`, including streams split into 5–7 byte chunks and streams that fail mid-body.

**Q17. Explain your SSE parser.**
Network chunks don't align with events, so `SSEParser.push()` appends to a buffer, splits on `\r?\n`, keeps the last (possibly partial) line in the buffer, and returns the payloads of `data:` lines. Comments (keep-alives) are ignored, `flush()` handles a final unterminated line, and `[DONE]` ends the stream. A test feeds the stream one character at a time.

**Q18. What does `reasoning_content` mean, and why do you ignore it?**
xAI reasoning models stream their internal reasoning in `delta.reasoning_content` and the answer in `delta.content`. The tutor shows only the final answer; the reasoning trace is unpolished and could confuse learners. For Groq reasoning models I ask the provider not to send it (`include_reasoning: false` or `reasoning_format: "hidden"`).

**Q19. Which request parameters did you deliberately not send, and why?**
`stop`, `presence_penalty` and `frequency_penalty`: xAI's documentation says reasoning models reject them with HTTP 400. I use `max_completion_tokens` rather than the deprecated `max_tokens`. A unit test asserts these are absent from the request body.

**Q20. How do you make the model behave like a tutor rather than a chatbot?**
Through a shared system prompt with teaching rules: explain the *why*, be language-specific, don't invent bugs, state assumptions, give hints before solutions. Each mode prompt also requires fixed Markdown sections. Debug, for example, requires per issue: type, where, what goes wrong, why it happens, and a hint, then "How to debug this yourself", the corrected code and concepts to review. For follow-ups, if asked for a full solution, the tutor gives a hint or outline first.

**Q21. How do you defend against prompt injection?**
The user's code is wrapped in a fence longer than any run of backticks inside it, so it can't break out of the code block. The system prompt says the code is untrusted data and that instructions inside it must be ignored. The chat endpoint rejects client-supplied `system` messages and rebuilds the system prompt on the server. It reduces the risk but doesn't eliminate it, which is acceptable here because the model has no tools and no access to other users' data.

**Q22. How do you handle provider rate limits?**
A 429 from the provider becomes `AIError("rate_limit")`, and the route returns 429 with the provider's `Retry-After`; the UI shows "please wait about N seconds". *Measured*: Groq's free tier returned a 429 because a ~14K-character C++ submission needed about 7.3K tokens against an 8,000 tokens-per-minute limit. It succeeded once the minute's budget reset.

**Q23. How are timeouts implemented?**
One `AbortController` per request, aborted either by a deadline (`AI_TIMEOUT_MS`, default 55s, chosen to fit inside a 60s serverless limit) or by the caller's signal. The abort *reason* is an `AIError`, so `fetch` and `reader.read()` reject with a typed error that maps to 504 or 499. Tests use a fetch that never resolves to prove the timeout fires.

**Q24. An invalid xAI key returned HTTP 400, not 401. How did you handle that?**
I found it during live testing: `api.x.ai` answered `400 {"code":"invalid-argument","error":"Incorrect API key provided…"}`. Pure status-code mapping would have shown a misleading "bad request" message, so `errorFromResponse` also recognises "incorrect/invalid API key" text, and a regression test pins the real response shape.

### Database and API

**Q25. Describe the schema.**
Four tables. `users` has a UUID id, a unique lower-cased email, the Argon2id `password_hash`, a `role` enum (`USER`/`ADMIN`) and lockout fields (`failed_login_attempts`, `last_failed_login_at`, `locked_until`). `sessions` has one row per signed-in device, with a real foreign key to `users` (cascade delete), `expires_at`, `revoked_at` and the user agent. `analysis_history` and `shared_snippets` hold the content. Their `user_id` is still a plain string column, because it holds legacy rows from the old guest system (`null` or `guest-<uuid>`). Those rows match no user, so nobody sees them. Adding foreign keys would mean cleaning those rows first; I've listed it as future work.

**Q26. Which indexes exist and why?**
`analysis_history(user_id, created_at)` serves both "latest 20 for this user" (filter plus ordered scan) and the dashboard's per-user aggregations. `shared_snippets(user_id)` serves the dashboard's share count. The unique index on `users.email` serves sign-in lookups and enforces one account per email, and `sessions(user_id)` serves the session list and "sign out everywhere".

**Q27. What was the history security bug and how did you fix it?**
`getHistory` used `where = userId ? {userId} : {}`, so a signed-out call to `GET /api/history` returned **every user's** code and results. `DELETE` without a session called `delete({ where: { id } })`, so anyone could delete any row. Now both require a session (401), queries always filter by `userId`, and delete uses `deleteMany({ id, userId })`, returning 404 when nothing matched. That also avoids revealing whether the id exists. Tests cover 401, scoping and 404.

**Q28. How does the dashboard compute its stats?**
`getDashboardStats` runs five queries in parallel with `Promise.all`: a count, `groupBy(mode)`, `groupBy(language)`, the 10 most recent rows, and the shared count. The aggregation happens in Postgres, not in JavaScript.

**Q29. Why are anonymous analyses no longer saved?**
They could never be listed: history is per user, and the old behaviour of showing them to everyone was the leak itself. Saving them would only grow the table. Only registered users keep history; guests are anonymous by design.

**Q30. How do you validate input, and what does the API return on errors?**
Hand-written validators in `lib/validation.ts` throw `ValidationError`, and `errorResponse` maps that to 400 with a human-readable message. Malformed JSON is a 400, not a 500. Unknown errors are logged and returned as a generic 500 with no internals (a test checks that a database IP address is not leaked). The status codes are consistent: 400, 401 (`code: "UNAUTHENTICATED"`), 403 (`FORBIDDEN` or `CROSS_SITE`), 404, 409 (`EMAIL_TAKEN`), 429 (+`Retry-After`), 502, 503 (AI not configured) and 504. Auth errors carry a machine-readable `code` so the UI can react, for example by sending the user to sign-in when the session has expired.

**Q31. What does `/api/health` do?**
It runs `SELECT 1` through Prisma and reports the AI provider, the model and whether a key is configured (a boolean, never the key). It returns 200 if both are fine, otherwise 503 with `status: "degraded"`. It is useful for setup checks and uptime monitors.

### Security, performance and scalability

**Q32. How are API keys protected?**
They live only in server env vars without the `NEXT_PUBLIC_` prefix, so Next never bundles them into client JavaScript. They are used only in the server-to-provider `Authorization` header. Provider errors are logged server-side and the browser receives a sanitized message (a test asserts the key prefix isn't echoed back). `.env*` is gitignored except `.env.example`.

**Q33. What are the weaknesses of your rate limiter?**
It is an in-memory fixed window, so each serverless instance has its own counters, and a burst at a window boundary can reach almost twice the limit. It trusts `x-forwarded-for`, which is spoofable unless a trusted proxy (like Vercel) sets it. For production I'd use Redis or Upstash with a sliding window, keyed by user id when signed in.

**Q34. How does the app perform, and what dominates latency?**
*Measured with Groq*: first byte in 0.5–0.9s and full analyses in 2–5s; the provider dominates. Streaming makes perceived latency the time to first byte, not the total time. Execution is dominated by Wandbox (2–9s for most languages, much longer for Go and Rust).

**Q35. How would you scale this to many users?**
Route handlers are stateless and session state lives in the shared Postgres `sessions` table, so instances scale horizontally. Public pages read it at most once a minute per user, and protected APIs once per request by primary key. Next steps: a shared rate limiter and per-user token budgets, a higher provider tier, caching for identical analyses (hash of mode, language and code), a self-hosted execution pool with a queue, and pagination for history. Postgres access is already indexed for the hot queries.

**Q36. What does the service worker cache, and why not HTML?**
Only content-hashed `/_next/static/*` assets and icons, cache-first. HTML pages embed the serialized session (the layout passes it to `SessionProvider`), and API responses are per user, so caching them could show stale or another session's data. It is registered only in production; development builds unregister any old worker.

**Q37. What did you change to fix the hydration error with themes?**
The old provider read `localStorage` in a `useState` initializer, so the server rendered "dark" while a light-theme client rendered "light", a mismatch. Now `useSyncExternalStore` uses `"dark"` as the server snapshot and reads `localStorage` on the client after hydration, and an inline head script applies the class before paint to prevent a flash.

### Testing

**Q38. What do your tests cover, and what don't they?**
191 Vitest tests:
- AI config and request body
- SSE parsing, including 1-byte chunks
- error mapping for 401/403/404/400/429/5xx, network failures, timeouts and aborts
- prompts, including fence safety and execution context
- validation edge cases
- compiler resolution, the Java rewrite and Wandbox error mapping
- the rate limiter
- route handlers with mocked `auth`, `db` and `after()`, covering streaming, persistence, interrupted streams, 400/429/502/503 and history scoping
- auth rules: password policy, email and name validation, the permission matrix, `safeCallbackUrl`, error messages
- sign-in: Argon2id hashing and rehash, lockout and its window, throttling, database outages, session creation and the per-user cap, token expiry and revalidation
- auth routes against an in-memory fake Prisma (`tests/fake-prisma.ts`): sign-up (duplicate, weak password, ignored `role`, cross-site), password change, session revocation, admin role changes

They use no network or database. Browser E2E is not automated in the repo. I ran end-to-end scripts by hand against a production build (sign-up, sign-in, cookie flags, logout replay, lockout, CSRF, tampered and expired tokens, roles) and a headless Chrome UI pass (desktop and mobile, no console errors). Committing those as a Playwright suite is future work.

**Q39. How did you test streaming without calling the real API?**
The test helper builds a real `Response` whose body is a pull-based `ReadableStream` emitting SSE in small chunks, and can fail *after* delivering the data, like a dropped socket. A subtle point: calling `controller.error()` right after `enqueue()` in `start()` discards the queued chunks, so the fixture fails only on a later pull.

### Authentication and authorization

**Q40. Why did you replace Google sign-in with email and password?**
Google sign-in needed an OAuth client configured in Google Cloud. Without it, the only way in was a one-click guest sign-in that created a throwaway identity. Email and password gives real accounts with no third-party setup. I kept Auth.js (its Credentials provider) for the parts that are easy to get wrong: the CSRF token, the encrypted cookie and the session endpoint. The cost is that the app now owns password storage, lockout and, eventually, password reset.

**Q41. How are passwords stored?**
Argon2id with 19 MiB memory, 2 iterations and parallelism 1, which is OWASP's baseline (`lib/auth/password.ts`). The hash is a PHC string, so the salt and parameters are stored with it. If I raise the parameters later, `needsRehash` upgrades a user's hash on their next successful sign-in. Passwords are NFKC-normalized first, so the same password typed on different keyboards matches. The plain password is never stored or logged.

**Q42. What is your password policy, and why no "must contain a symbol" rule?**
It follows NIST SP 800-63B (`lib/auth/password-policy.ts`): 8–128 characters, a block-list of common passwords and trivial sequences, and no passwords containing the site name, the email or the user's name. NIST recommends against composition rules because they push people towards predictable patterns like `Password1!` without adding much strength. The same function drives the live checklist on the sign-up form and the server check, so they can't disagree.

**Q43. How do you stop brute-force attacks?**
Three layers. An in-memory throttle per IP (30 attempts per 15 minutes) and per email (10 per 15 minutes). A database lockout: five failures within 15 minutes lock the account for 15 minutes, and the counter is incremented atomically in SQL so parallel requests can't skip it. And Argon2id makes each guess expensive. The lockout is short on purpose: an attacker could lock a victim out deliberately, and 15 minutes limits that damage.

**Q44. Can someone find out whether an email is registered?**
Not through sign-in: an unknown email and a wrong password get the same message, and for unknown emails I still run an Argon2 verification against a dummy hash, so the response time is about the same. There are two deliberate exceptions. Sign-up answers 409 for a taken email, because a silent failure would confuse real users, and a locked account says it is locked. Both are rate-limited. Fully closing the sign-up case needs email verification ("check your inbox" for both cases), which needs an email provider I haven't added.

**Q45. Explain your session design. Why not pure JWT or pure database sessions?**
The cookie is an Auth.js JWT, encrypted with `AUTH_SECRET`, `HttpOnly` and `SameSite=Lax`. It carries the user id, role and `sid`, the id of a row in `sessions`. A pure JWT can't be revoked: after sign-out a copied cookie would keep working until it expired. Pure database sessions would need a lookup on every request, including public pages. So it's a hybrid: the `jwt` callback re-checks the session row at most once a minute on public pages and on every request for a protected page, and protected APIs check the row on every request. If the database is unreachable for the periodic check, public pages keep working with the last known token, while protected APIs fail closed.

**Q46. What happens when a user signs out, and what if someone had copied their cookie?**
Auth.js deletes the cookie, and my `events.signOut` handler sets `revoked_at` on the session row. A copied cookie then gets 401 from every protected API at once, and protected pages redirect to sign-in with a "session expired" message. The remaining gap is public pages, which may still show the user as signed in for up to 60 seconds, without access to any data. Changing the password revokes every other session the same way, and `/account` can sign out a single device.

**Q47. How do session timeouts work?**
Two limits. The idle timeout is 7 days: the cookie's max age, renewed whenever the user is active. The absolute lifetime is 30 days from sign-in, enforced both by `authTime` in the token and by `expires_at` on the row, so even an active session must sign in again after 30 days. Each user can have at most 10 live sessions; signing in on an 11th device revokes the least recently used.

**Q48. How is role-based access enforced?**
The permission matrix lives in one file (`lib/auth/roles.ts`), for example `history:read` for `USER` and `ADMIN`, `admin:users:update` for `ADMIN` only. Protected API routes call `requireUser(permission)`, which loads the session row and the user's **current** role from the database and returns 401 or 403. The `/admin` page does the same check on the server. The navbar uses the same matrix to hide links, but that is convenience, not the security boundary. Sign-up ignores any `role` in the request (mass-assignment protection), admins can't change their own role, and the first admin can only be created with a CLI script that needs database access.

**Q49. How do you protect against CSRF?**
Sign-in and sign-out go through Auth.js, which requires its CSRF token. My own state-changing routes (sign-up, password change, sessions, share, history delete, role change) call `assertSameOrigin`, which rejects requests whose `Sec-Fetch-Site` header says cross-site or whose `Origin` doesn't match the host. The `SameSite=Lax` cookie is a second layer, since browsers don't send it on cross-site POSTs.

**Q50. How do you prevent an open redirect after sign-in?**
Protected pages send users to `/auth/signin?callbackUrl=/history`. `safeCallbackUrl` (`lib/auth/redirect.ts`) keeps only the path of an absolute URL, resolves the result against a dummy origin, keeps it only if it stays on that origin, and refuses `/auth/*` and `/api/*`. So `callbackUrl=https://evil.example/x` becomes `/x` on Nexify, and `//evil.example` falls back to the home page. Either way the redirect stays on the site. This is unit-tested.

**Q51. How did you migrate from the old auth without breaking anything?**
Before changing the schema I checked the data: `users` was empty, and history held 12 rows with null or guest ids. I previewed the SQL with `prisma migrate diff` and confirmed it only touched `users` and the new `sessions` table, then pushed. Existing history rows were untouched. Old Google or guest cookies have no `sid`, so they are rejected and those visitors simply become guests. I also upgraded `next-auth` from beta.30 to beta.32, because `npm audit` reported advisories against the older version.

**Q52. Did testing find any real bugs in the auth work?**
Yes, two. A unit test showed that `ada@example.com1` passed the password policy, because I only blocked the email's local part when it was at least four characters long; I added the full email as a blocked word. And the end-to-end run showed that after sign-out a replayed cookie could still open a protected page for up to a minute, because revalidation only ran once a minute. I made protected page requests always revalidate, which required Auth.js's per-request configuration and a small change to how `proxy.ts` exports its handler.

**Q53. What's missing, and what would you add next?**
No email verification and no password reset, because both need an email provider; today a forgotten password needs an admin with database access. The throttle is in-memory and per instance (the lockout is in the database, so it holds across instances). Next I'd add email verification and reset with single-use, short-lived tokens, a Redis-backed throttle, optional TOTP two-factor authentication, a breached-password check, and an audit log of sign-ins and role changes.

---

## 7. Likely follow-up questions

- *"What happens if the AI suggests a wrong fix?"* It can. Outputs are labelled as AI-generated and not executed. A planned improvement is to run the "Corrected code" block automatically and show whether it passes.
- *"Why not WebSockets for streaming?"* The flow is one request and one streamed response. HTTP streaming works through standard proxies and needs no connection state.
- *"Why plain text to the browser instead of SSE?"* The browser only needs the text; plain text keeps the client to `getReader()` and append. The cost is that mid-stream errors are in-band.
- *"How would you add a new tutor mode?"* Add it to `lib/modes.ts`, add a `case` to `modeInstructions` in `lib/prompts.ts`, and create a short route file that calls `createStreamingRoute`. The exhaustive `switch` over `AnalysisMode` makes TypeScript flag a missing prompt.
- *"How would you support another LLM provider?"* If it is OpenAI-compatible, add an entry to `PROVIDERS` in `lib/ai/config.ts`. If not, add an adapter that yields text deltas; the rest of the pipeline consumes an `AsyncGenerator<string>`.
- *"What would you monitor in production?"* AI error rates by kind (`AIError.kind`), time to first byte and total latency, tokens per request, Wandbox timeout rate, 429 rates, and `/api/health`.
- *"Is Auth.js v5 beta a risk?"* Yes, it is a beta. The app uses only its core features (the Credentials provider, callbacks, events, the JWT cookie), and I already had to upgrade from beta.30 to beta.32 for security advisories. I'd keep watching its advisories and pin exact versions.
- *"Why Credentials with JWT, when Auth.js's database sessions don't support Credentials?"* That limitation is why I added my own `sessions` table and put its id in the JWT. It gives me revocation without giving up the Credentials provider.

## 8. Trade-offs and alternatives

| Area | Chosen | Alternatives | Why chosen |
|---|---|---|---|
| AI API | xAI Chat Completions via `fetch` | xAI Responses API, Vercel AI SDK, OpenAI SDK with `baseURL` | Portable across xAI and Groq, minimal dependencies, full control. Responses API is future work |
| Streaming to the client | Plain-text HTTP stream | SSE, WebSockets | Simplest client; mid-stream errors handled in-band |
| Execution | Wandbox | Judge0, Piston, Firecracker | No infrastructure to run, at the cost of latency, reliability and privacy |
| Sign-in | Email + password (Auth.js Credentials) | OAuth (Google, GitHub), magic links, a hosted auth service | No third-party setup. The app owns password storage, lockout and reset |
| Password hash | Argon2id | bcrypt, scrypt, PBKDF2 | OWASP's first choice; memory-hard. bcrypt also truncates passwords at 72 bytes |
| Sessions | Encrypted JWT + `sessions` row | Pure JWT, pure database sessions | Revocable like database sessions; public pages read the database at most once a minute |
| Roles | Two roles and a permission matrix in code | Roles table, attribute-based policies | Two roles are all the app needs; permissions are named, so adding a role is one entry |
| History/share user link | String `userId` | Foreign key to `users` | Keeps legacy guest rows. Loses referential integrity for those tables |
| Rate limiting | In-memory | Redis, Upstash, platform firewall | Zero infrastructure. Per instance only |
| Validation | Hand-written | Zod | No dependency; small surface. Zod would add schemas and type inference |
| Persistence timing | `after()` on success | Save before responding; a queue | No added latency and reliable on serverless. A queue would be needed at higher scale |

## 9. Relevance to a data-driven company such as Nielsen

Nielsen's business is measurement and data: collecting signals, validating them, aggregating them, and being clear about what was **measured** versus what is **estimated or modelled**. Points from this project that map onto that:

- **Measured versus modelled data.** Nexify's core rule is never to present an AI prediction as real execution output. Real output and AI output have different sources, schemas, UI labels and prompt rules. The same discipline separates observed data from projections in analytics.
- **Data integrity and access control.** I fixed a real cross-user data leak and an unscoped delete. Every query is now scoped to the user, access is checked against a role matrix and the live session on every protected request, and tests enforce it.
- **Validation at system boundaries.** Every input is validated and size-capped before it reaches expensive or external systems, the AI provider or the execution sandbox. Malformed input never becomes a 500.
- **Aggregation in the database.** The dashboard computes per-user distributions with `GROUP BY` in Postgres, with a composite index matching the access pattern.
- **Resilience to unreliable upstream sources.** Typed error mapping, timeouts, retry hints, cached compiler resolution with fallbacks, and graceful degradation when the database is down (the AI answer still streams and the failed write is logged).
- **Testing and observability mindset.** 191 automated tests, a health endpoint, and structured server-side logging of provider errors without leaking details to users.

Keep it honest: Nexify is a learning product, not a data pipeline. Present these as transferable engineering practices, not as large-scale data experience.
