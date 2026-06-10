# ooda-ai-chat

A ChatGPT-style chat UI — **Vite + React 19 + TypeScript + Tailwind v4** — that
streams replies from OpenAI. It's a pure **static** site with **no server of its
own**, yet it calls an authenticated API **without ever exposing the key to the
browser**.

The trick is ooda's **secret-injecting proxy**. The app calls a same-origin path:

```js
fetch("/__ooda/proxy/openai/v1/chat/completions", {
  method: "POST",
  body: JSON.stringify({ model, messages, stream: true }),
})
```

In production, ooda's backend handles that path: it injects your stored
`PROXY_OPENAI_KEY` server-side and forwards to OpenAI. The key never reaches the
browser. Locally, a **dev-only middleware** in [`vite.config.ts`](vite.config.ts)
mounts the *same* path and injects `OPENAI_API_KEY` from your `.env`, so the app
code is identical in dev and in production. That middleware is never part of the
static build.

## Local dev

```bash
cp .env.example .env   # add your OPENAI_API_KEY (dev only)
npm install
OPENAI_API_KEY=sk-... npm run dev   # or rely on .env
```

Chat streams via the dev middleware. The key stays in Node — never in the bundle.

## Publish to ooda

```bash
npm run build && ooda publish
# public config:
ooda secrets set PROXY_OPENAI_URL=https://api.openai.com --env --sites <slug>
# the true secret (injected server-side, never sent to the browser):
ooda secrets set PROXY_OPENAI_KEY=sk-...                       --sites <slug>
```

`ooda.json` declares both in its `secrets` manifest (with a `default` for the
URL), so `ooda secrets check --apply-defaults` sets the URL and prompts you for
the key.

### Recommended for a public demo

The proxy inherits the site's access mode, so anyone who can open the site can
use the proxy (spending against your OpenAI quota). For a public demo:

```bash
ooda sites access <slug> --mode password   # or: --mode login
```

and use a **spend-capped** OpenAI key. The key itself is never exposed either
way — gating just controls who can *use* the proxy.

## How the convention works

The proxy is driven entirely by two site-scoped secrets, where `<name>`
(`openai` in the URL path) uppercases to `<NAME>`:

- `PROXY_<NAME>_URL` — set with `--env` (public): the upstream base URL.
- `PROXY_<NAME>_KEY` — set without `--env` (true secret): injected as
  `Authorization: Bearer …`.

It's generic — any Bearer-auth API works, not just OpenAI.
