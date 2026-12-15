# Nexify: AI Coding Tutor

Nexify is a web-based coding tutor. You write code in a browser editor, **run it on a real compiler**, and get **AI tutor feedback** that explains what the code does, why it fails and how to improve it.

It keeps two kinds of output strictly apart:

| Output | Source | Label in the UI |
|---|---|---|
| Program output (stdout, stderr, compile errors, exit code) | Real execution on the [Wandbox](https://wandbox.org) compiler service | **Real output** |
| Explanations, bug analysis, complexity analysis and so on | A large language model (xAI Grok by default) | **AI-generated · not executed** |

For the full technical write-up see [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md).

## Features

- **Code editor**: Monaco (the VS Code editor), with syntax highlighting for JavaScript, TypeScript, Python, Java, C, C++, Go, Rust, HTML and CSS.
- **Code execution**: compile and run JS, TS, Python, Java, C, C++, Go and Rust with stdin. Shows stdout, stderr, compiler errors and the exit code separately.
- **Nine AI tutor modes**: Explain, Debug, Improve, Complexity, Interview, Convert, Tests, Document, Refactor. Responses stream in token by token.
- **Debug with real errors**: after a failed run, "Explain this error with the AI tutor" sends the *actual* stderr and exit code to the Debug mode.
- **Follow-up questions** about any analysis.
- **History and dashboard** (signed-in users): analyses are saved to PostgreSQL. The dashboard shows usage by mode and language.
- **Share links**: a public, read-only page for an analysis. Anyone can open one; creating one needs an account.
- **Accounts**: email and password sign-up and sign-in. Guests can use the editor, code execution and every AI mode without an account.
- **Roles**: `USER` (every new account) and `ADMIN` (can list users and change roles at `/admin`).
- **Account settings** (`/account`): change your password, see the devices you are signed in on, and sign any of them out.
- Light and dark themes, responsive layout, installable PWA.

## Tech stack

Next.js 16 (App Router, Route Handlers, `proxy.ts`), React 19, TypeScript, Tailwind CSS 4 with the typography plugin, Monaco Editor, react-markdown with GFM, Auth.js (NextAuth v5), Prisma 7 with the Neon serverless adapter, PostgreSQL (Neon), the xAI Grok API (Groq Cloud optional), the Wandbox API, and Vitest.

## Getting started

```bash
npm install                 # also runs `prisma generate`
cp .env.example .env.local  # then fill in the values (see below)
npm run db:push             # create/update tables and indexes in your database
npm run dev                 # http://localhost:3000
```

Create an account at **http://localhost:3000/auth/signup**. To make it an admin:

```bash
npm run user:role -- you@example.com ADMIN
```

There is no other way to create the first admin: the sign-up API ignores any `role` it is sent.

Check your setup at **http://localhost:3000/api/health**. It reports whether the database is reachable and whether an AI key is configured (it never shows secrets).

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `XAI_API_KEY` | Yes, unless you use Groq | xAI API key (server-side only). Numbered `XAI_API_KEY_1`, `_2`, ... also work |
| `XAI_MODEL` | No | Default `grok-4.3`. Use `grok-4.7` for maximum quality |
| `XAI_REASONING_EFFORT` | No | `low`, `medium` or `high`, for models that support it |
| `AI_PROVIDER` | No | `xai` (default) or `groq`. Groq is auto-selected if only Groq keys are set |
| `GROQ_API_KEY` / `GROQ_MODEL` | No | Alternative OpenAI-compatible provider. Default model `openai/gpt-oss-120b`. Numbered `GROQ_API_KEY_1`, `_2`, ... also work; a later key is used only if an earlier one is rejected as invalid |
| `AI_TIMEOUT_MS` / `AI_MAX_OUTPUT_TOKENS` | No | Defaults `55000` / `8192` |
| `EXECUTION_TIMEOUT_MS` | No | Default `55000` |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `AUTH_SECRET` | Yes | Encrypts the session cookie. At least 32 random characters (`npx auth secret`). Changing it signs everyone out |
| `AUTH_TRUST_HOST` | When self-hosting | Set to `true` behind your own host or proxy (not needed on Vercel) |

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit and route tests (Vitest; no network, database or AI calls) |
| `npm run typecheck` | TypeScript, no emit |
| `npm run lint` | ESLint |
| `npm run db:push` | Sync the Prisma schema to the database |
| `npm run user:role -- <email> <USER\|ADMIN>` | Set an existing account's role (needs `DATABASE_URL`) |

## Authentication

- **Passwords** are hashed with Argon2id (19 MiB memory, 2 iterations, 1 lane: the OWASP baseline). Older hashes are upgraded on the next sign-in. Passwords must be 8–128 characters, not a common password, and not contain the site name, your email or your name.
- **Sessions** are an encrypted, `HttpOnly`, `SameSite=Lax` cookie (Auth.js JWT) that points at a row in the `sessions` table. Signing out, changing your password or signing a device out revokes the row, so a copied cookie stops working. A session ends after 7 days without use and 30 days after sign-in at the latest.
- **Brute force**: 5 wrong passwords within 15 minutes lock the account for 15 minutes. Sign-in attempts are also rate-limited per IP and per email. Wrong email and wrong password give the same message.
- **Protected pages** (`/history`, `/dashboard`, `/account`, `/admin`) redirect guests to sign-in and send them back afterwards. **Protected APIs** check the session row on every request and answer 401 or 403.
- **CSRF**: sign-in uses Auth.js's CSRF token. Other state-changing endpoints reject cross-site requests.
- Not implemented: email verification and password reset (both need an email provider).

## API

All AI endpoints accept `POST { code, language }` and stream **`text/plain` Markdown**. The response header `X-Nexify-Model` names the model used.

| Endpoint | Description |
|---|---|
| `POST /api/{explain,debug,improve,complexity,interview,convert,testgen,document,refactor}` | AI analysis. `debug` also accepts `execution: { stdout, stderr, compileOutput, exitCode, compiler }` |
| `POST /api/chat` | Follow-up question: `{ code, language, mode, messages: [{ role: "user" \| "assistant", content }] }` |
| `POST /api/execute` | Run code: `{ code, language, stdin }` returns `{ compiler, stdout, stderr, compileOutput, exitCode, signal, compileFailed, durationMs }` |
| `GET /api/history` / `DELETE /api/history` | The signed-in user's history (`DELETE` body `{ id }`) |
| `GET /api/dashboard` | The signed-in user's statistics |
| `POST /api/share` / `GET /api/share?id=` | Create (account required) or read a share link |
| `POST /api/account/register` | Sign up: `{ email, password, name? }`. Returns 201 `{ user }`. The browser then signs in through Auth.js |
| `POST /api/account/password` | Change password: `{ currentPassword, newPassword }`. Signs out your other devices |
| `GET /api/account/sessions` / `DELETE /api/account/sessions` | List your active sessions / sign out all other devices |
| `DELETE /api/account/sessions/{id}` | Sign out one of your sessions |
| `GET /api/admin/users` | Admins: list accounts |
| `PATCH /api/admin/users/{id}` | Admins: change another account's role, `{ role: "USER" \| "ADMIN" }` |
| `GET/POST /api/auth/*` | Auth.js: sign-in (credentials), sign-out, session, CSRF token |
| `GET /api/health` | Database and AI configuration status |

Errors are JSON `{ "error": "...", "code"?: "..." }` with these statuses: 400 invalid input, 401 not signed in or session expired (`code: "UNAUTHENTICATED"`), 403 not allowed (`FORBIDDEN`, or `CROSS_SITE` for cross-site requests), 404 not found, 409 email already registered (`EMAIL_TAKEN`), 429 rate-limited (with `Retry-After`), 502/504 upstream failure or timeout, 503 AI not configured.

## Deployment (Vercel)

1. Import the repository in Vercel.
2. Add the environment variables above (`AUTH_TRUST_HOST` is not needed on Vercel).
3. Run `npm run db:push` once against the production database.
4. Deploy. AI and execution routes set `maxDuration = 60`.
5. Sign up, then run `npm run user:role -- <your-email> ADMIN` against the production database.

For other hosts, run `npm run build && npm start` with `AUTH_TRUST_HOST=true`.

## License

MIT
