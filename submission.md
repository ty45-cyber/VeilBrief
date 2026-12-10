# VeilBrief — Netlify Unwrapped Submission

**Client briefs in. Structured work out. Private data never leaves the tab.**

- **Live:** https://veilbrief-unwrapped.netlify.app
- **Stack:** React + Vite · Netlify Functions · Netlify Blobs / Netlify DB (dual-backend) · Groq (`openai/gpt-oss-120b`, OpenAI-compatible API) with a built-in local engine fallback
- **Category fit:** AI-powered developer/productivity tool, built and deployed entirely on Netlify

---

## 1. The problem

Freelancers and small agencies receive client briefs as messy emails and meeting notes — and those messages routinely contain personal data and secrets: direct email addresses, phone numbers, payment cards, and API tokens pasted by mistake.

The obvious AI workflow ("paste the email into a chatbot, get a task list") is a data-leak workflow. The original text — secrets included — goes to a third-party model, into logs, and often into a database. Meanwhile the manual alternative (reading the thread and hand-writing summary, tasks, and a reply) is slow and error-prone.

## 2. The solution

VeilBrief turns a raw client brief into a structured, human-reviewed work plan — summary, deliverables, proposed tasks, open questions, risks, and a reply draft — while guaranteeing that **raw personal data never leaves the browser**.

1. **Paste anything locally.** Detection runs in the tab the moment text changes: emails, phone numbers, checksum-valid cards, known token formats (`sk-…`, `ghp_…`, Bearer tokens), labeled credentials (`password: …`), and ID-like numbers.
2. **Review every finding.** Each detection is listed with its reason and can be toggled. The sanitized preview shows exactly what would leave the browser — inert tokens like `[EMAIL_1]` and `[ID_SECRET_1]`.
3. **Approve, then analyze.** Only the sanitized preview is sent to a Netlify Function, which returns the structured brief. Tasks arrive as `proposed`; dates and owners are **never invented** — a human assigns and accepts them. The reply draft keeps placeholders until the user locally reveals contacts (the token→value map exists only in browser memory).

## 3. Judge demo walkthrough (~60 seconds)

1. Click **Portal redesign request** — the privacy scan instantly flags an email, a phone number, and a staging token.
2. Toggle the phone finding to “Keep”, then back to “Redact” — the preview updates live. Note the raw secret value never appears in the preview.
3. Click **Approve & analyze** — the “AI engine” badge confirms the deployed function analyzed it via Groq (~5s).
4. In the proposed tasks, set an owner, change a status to **Accepted**, and try **Download brief (.md)**.
5. Click **Save brief**, refresh the page, and reopen it from **Saved briefs** — only the sanitized copy comes back; the original was never stored.
6. Load **Discovery call notes** to see vague scope ("maybe… something like…") surfaced as risks and open questions instead of invented commitments.

Synthetic samples use `example.test` addresses throughout — no real data was used or needed.

## 4. Privacy architecture (the point of the project)

| Threat | Mitigation |
| --- | --- |
| Model provider receives client data | Receives only `[EMAIL_1]`-style tokens; token map stays in browser memory |
| Logs / databases store secrets | Storage holds **sanitized text + analysis only** — server-side and in `localStorage` alike; DB rows auto-expire after 30 days |
| Cross-user data access | Every record is keyed by an anonymous `HttpOnly; SameSite=Strict; Secure` session cookie; verified live that a second session gets `404` |
| Prompt injection in pasted briefs | Input is framed as untrusted data in the system prompt; output is schema-normalized; tasks land as `proposed` |
| Hallucinated commitments | Owners/dates stay `null` unless explicit in the text; a human accepts tasks |
| Leakage via referrer | `Referrer-Policy: no-referrer`, `nosniff`, `X-Frame-Options: DENY` headers |

## 5. Netlify platform usage

| Feature | Usage |
| --- | --- |
| **Functions (5)** | `POST /api/analyze` (Groq with local-engine fallback), `GET /api/session`, `GET/POST /api/work-items`, `GET/PATCH/DELETE /api/work-items/:id`, `PATCH/DELETE /api/tasks/:id` |
| **Netlify DB (Postgres)** | Schema + migrations in `netlify/database/migrations/`; auto-provisions and applies migrations on deploy for credit-based plans; session-scoped rows with 30-day `expires_at` |
| **Netlify Blobs (dual-backend fallback)** | When DB is unavailable, the same endpoints persist to a `veilbrief-work-items` store with session-prefixed keys and **strong consistency** (see §7) |
| **Environment variables** | `GROQ_API_KEY` / `GROQ_MODEL` imported to the site via `netlify env:import .env`; keys never enter the repo (`.env.example` is placeholders only) |
| **CLI workflow** | `netlify login` (OAuth) → `sites:create` → `env:import` → `netlify deploy` — the deployed URL is the CLI production deploy |
| **Build/headers config** | `netlify.toml`: esbuild-bundled functions, immutable hashed assets, privacy headers |

## 6. AI usage

- **Provider/model:** Groq `openai/gpt-oss-120b` via the OpenAI-compatible API (the model was chosen by querying the live `/models` endpoint after Groq decommissioned the previous default).
- **Prompting:** temperature 0.2, JSON-mode output, explicit schema, anti-injection framing, "never invent dates/owners" rules, token preservation.
- **Reliability:** if no key is configured or the model call fails, a deterministic built-in extraction engine returns the same contract — the demo can never dead-end (verified: full flow works in plain `vite dev` with zero backend).

## 7. Limitations — and the alternative we chose (and shipped)

**Limitation found in production:** Netlify Database requires a credit-based plan. On this free-plan account, provisioning returned `403 database feature not available for this account` and aborted builds — discovered during the first real deploy, not in theory.

| Alternative considered | Verdict |
| --- | --- |
| Upgrade to a credit-based plan | Works, but puts a paywall between the project and free-tier reproducibility |
| External Postgres (e.g. Neon free tier) | Viable, but adds a second vendor, a second signup, and manual connection-string wiring — against the “all-Netlify” spirit |
| Browser-only persistence (`localStorage`) | Zero backend friction, but history dies with the tab/device — judges testing save on another browser would see data loss |
| **Netlify Blobs fallback (chosen)** | **Shipped and live-verified.** Blobs is included on the site’s plan, needs no new account, and the same function code tries DB first, then Blobs, then browser storage. Creating, listing, reading, patching, deleting, and cross-session isolation all pass against production (`backend: "blobs"`). Strong consistency was enabled after live testing caught eventual-consistency resurrecting a just-deleted record — a good war story and a real fix. |

**Other honest limitations**

- Detection is pattern-based (emails, phones, checksum-valid cards, known tokens, labeled credentials). Prose PII such as names/addresses is **not** auto-caught — by design there is no “send raw text to a bigger model to check” pass, because that would break the core guarantee. The visible findings list + human toggle is the mitigation.
- No user accounts: persistence is scoped to an anonymous session cookie (a privacy feature — no tracking identity), so syncing across devices requires a future account/magic-link layer.
- On free-plan accounts, git-triggered builds abort at Netlify’s DB provisioning step. The documented free-plan deploy path is prebuilt CLI deploy (`netlify deploy --dir dist --no-build --prod`); on credit-based plans the normal build auto-provisions everything with no code changes.

## 8. Verification performed

- `npm run typecheck` — clean (app + functions).
- `npm test` — **13/13 unit tests** (detector, redactor token stability, local analyzer, output normalizer). Tests caught a real bug during development (owner-detection false positive on “assigned to own”) — fixed and re-verified.
- `npm audit` — **0 vulnerabilities**.
- **Live production checks (11/11):** homepage + headers, secure session cookie, Groq analysis shape (`engine: ai`, tasks `proposed`, owners not invented), auth guards.
- **Live Blobs CRUD checks (10/10):** create → 201 `backend: "blobs"`, list, detail, cross-session `404`, patch, delete → subsequent `404`.
- **Browser end-to-end on the live URL:** sample → redaction toggles → AI badge → edited tasks → zero console errors.

## 9. Roadmap

Signed-in workspaces with cross-device sync · shareable **sanitized** brief links · PDF/DOCX export · email/Slack intake that scans before storing · richer local detectors (address patterns, IBAN) · team review queues on top of the existing task lifecycle.

---

*VeilBrief — privacy by architecture, not by policy page. Built end-to-end on Netlify: Functions, Blobs/DB, CLI deploys, and environment management.*
