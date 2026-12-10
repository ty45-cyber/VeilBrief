# VeilBrief — for the Netlify Unwrapped competition

**Client briefs in. Structured work out. Private data never leaves the tab.**

Paste a messy client email, meeting note, or project brief. VeilBrief scans it
*locally in your browser*, replaces emails, phone numbers, cards and leaked
secrets with inert tokens (`[EMAIL_1]`, `[ID_SECRET_1]`, …), and only then sends
the sanitized text to a Netlify Function for AI analysis. You get back a
summary, deliverables, proposed tasks (human-reviewed before anything is
accepted), open questions, risks, and a reply draft — with dates and owners
never invented.

## Live deployment status

- **Production:** https://veilbrief-unwrapped.netlify.app — deployed via Netlify CLI.
- **AI:** `GROQ_API_KEY` imported to the site (`netlify env:import .env`); function calls Groq `openai/gpt-oss-120b` over the OpenAI-compatible API. Verified live: `/api/analyze` returns `engine: "ai"` in ~5s.
- **Netlify DB requires a credit-based plan.** On a free-plan account, provisioning returns `403 database feature not available for this account` and aborts git-triggered builds at the DB setup step (Netlify platform behavior — triggered by the `@netlify/database` package being present). On free plans, deploy the prebuilt output instead:

  ```bash
  npm run build
  netlify deploy --dir dist --no-build --prod
  ```

  Persistence is dual-backend: endpoints try Netlify DB first, then automatically fall back to **Netlify Blobs** (included on free sites; records are session-scoped keys in a `veilbrief-work-items` store, read with strong consistency), and finally to browser storage. Verified live on the free-plan deployment: `POST /api/work-items` returns `201 {backend: "blobs"}`. On a credit-based plan, a normal `netlify deploy --build --prod` (or git deploy) auto-provisions the database and applies `202612100001_init_veilbrief` — no code changes needed.

## Try it in 60 seconds

1. `npm install && npm run dev` — or deploy to Netlify and open the site.
2. Click **Portal redesign request** to load the synthetic sample.
3. Watch the **Privacy scan** panel flag the email, phone number, and staging
   token. Toggle one off and back on — the preview updates instantly.
4. Click **Approve & analyze**. Review the proposed tasks, assign an owner,
   accept one, then **Save brief**.
5. Refresh the page and reopen it from **Saved briefs** — only the *sanitized*
   copy comes back. The raw original was never stored anywhere.

## How it works

```
┌────────────────────────────── Browser (your tab only) ──────────────────────────────┐
│  Paste brief ──▶ detectSensitiveSpans() ──▶ findings list (toggle each)             │
│                     │                    └─▶ applyRedactions() ──▶ "[EMAIL_1] said…" │
│                     │                    token → value map: memory only, never sent │
└─────────────────────┼───────────────────────────────────────────────────────────────┘
                      │  sanitized text ONLY
                      ▼
        Netlify Function  POST /api/analyze
        ├─ GROQ_API_KEY set? ─▶ Groq gpt-oss-120b via OpenAI-compatible API (temp 0.2, JSON prompt, output normalized)
        └─ no key / model fails ─▶ built-in local extraction engine (same contract)
                      │
                      ▼
        Structured brief: summary · deliverables · tasks (proposed)
                        · open questions · risks · reply draft
                      │
                      ▼  optional, sanitized only
        Netlify Function  POST /api/work-items ──▶ Netlify DB when provisioned
                                                   (30-day auto-expiry), else Netlify
                                                   Blobs — session-scoped either way
        Browser fallback: localStorage (same sanitized payload)
```

### Privacy model (the point of the project)

- **Redaction happens before the network.** The scan runs on every keystroke;
  there is no mode in which raw text is uploaded unredacted by default.
- **The token map never leaves the tab.** It exists only to let *you* locally
  reveal contacts in the reply draft before sending it yourself.
- **Storage holds sanitized text only** — server DB rows and `localStorage`
  alike. Deleting a brief deletes both copies.
- **Prompt-injection resistant by design:** pasted text is framed as untrusted
  data, model output is schema-normalized, and tasks land as `proposed`.
- **No invented metadata:** due dates and owners stay `null` unless explicitly
  stated; a human assigns them during review.
- **Headers:** `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY` (see `netlify.toml`).

Honest limitation: detection is pattern-based (emails, phones, checksum-valid
cards, known token formats, labeled credentials, SSN-like IDs). It is a strong
safety net, not a guarantee against prose PII like names — which is why every
finding is visible and reviewable before anything is sent.

## Netlify platform usage

| Feature | Where |
| --- | --- |
| Netlify Functions (4, path-routed) | `netlify/functions/` — `/api/analyze`, `/api/session`, `/api/work-items`, `/api/work-items/:id`, `/api/tasks/:id` |
| Netlify DB (Postgres) | `netlify/database/migrations/202612100001_init_veilbrief.sql` — `work_items` + `tasks`, session-scoped, cascade deletes, 30-day `expires_at` |
| Anonymous sessions | HttpOnly `vb_session` cookie (`SameSite=Strict`, `Secure` on HTTPS) — no accounts, no tracking |
| Static hosting + headers | `netlify.toml` — immutable hashed assets, privacy headers |
| Graceful degradation | No DB / no AI key → local engine + browser storage; the demo never dead-ends |

## Develop

```bash
npm install
npm run dev        # UI + local engine (functions not required)
npm run test       # detector / redactor / analyzer unit tests (vitest)
npm run typecheck
npm run build      # tsc + vite build → dist/

# Full stack locally (functions + DB):
netlify dev        # runs Vite behind the functions runtime
```

### Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | No | Enables AI analysis via Groq (OpenAI-compatible API); without any key the local engine answers |
| `GROQ_MODEL` | No | Overrides the default `openai/gpt-oss-120b` |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | No | Fallback provider, used only when no Groq key is set |
| Netlify DB URL | No | Provisioned automatically when you enable Netlify DB on the site |

## Deploy to Netlify

1. Push this repo and import it in Netlify (build command + publish dir come
   from `netlify.toml`).
2. Enable **Netlify DB** for the site so migrations run and
   `NETLIFY_DATABASE_URL` is provisioned.
3. Add `GROQ_API_KEY` (and optionally `GROQ_MODEL`) under Site settings → Environment variables — or, from a linked checkout, run `netlify env:import .env`.
4. Deploy. `netlify dev` / the live site both exercise the full flow.

## Project structure

```
src/
  App.tsx                      workspace orchestration (scan → preview → analyze → save)
  index.css                    design system (solid ink/paper/teal, no gradients)
  features/privacy/
    detector.ts                prioritized, de-overlapped PII/secret detection (+ Luhn)
    redactor.ts                stable tokenization, local rehydration
  lib/
    schemas.ts                 BriefAnalysis / TaskItem / SavedBrief contracts
    localAnalysis.ts           deterministic fallback engine + output normalizer
    sample.ts                  three synthetic demo briefs
    storage.ts                 browser persistence (sanitized only)
  components/
    FindingsPanel.tsx          scan results with per-finding toggles
    TaskviewList.tsx           editable task review (status/priority/owner/due)
    AnalysisResults.tsx        summary, deliverables, risks, questions, reply draft
    HistoryPanel.tsx           saved briefs (load/delete)
netlify/functions/             analyze · session · work-items · work-item-detail · tasks
netlify/database/migrations/   VeilBrief schema
```

All sample data is synthetic (`example.test` addresses, `sk-demo-…` tokens)
and created for demonstration only.
