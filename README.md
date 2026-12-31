# snip.

**API-first link shortener with click analytics — running entirely on Cloudflare Workers.**

🔗 Live: **https://snip.studioliveagency.workers.dev/?utm_source=github**
💰 Want this as YOUR SaaS? [Get the starter kit — $49](https://snip.studioliveagency.workers.dev/starter?utm_source=github)
🤖 LLMs/agents: [llms.txt](https://snip.studioliveagency.workers.dev/llms.txt)

- ⚡ Edge redirects from ~300 locations (sub-50ms worldwide)
- 📊 Click tracking: referrer, user-agent, timestamp — **no cookies, no JS trackers**
- 🔑 One Bearer API key for everything — keys stored SHA-256 hashed
- ✏️ Custom slugs on every plan
- 💳 Stripe subscriptions built-in (free → pro upgrade via webhook)

## Quick start

```bash
# 1. Get a free API key (web dashboard or API)
curl -X POST https://snip.studioliveagency.workers.dev/api/signup \
  -H "Content-Type: application/json" \
  -d '{"email": "you@example.com"}'
# → {"api_key": "snip_..."}

# 2. Create a short link
curl -X POST https://snip.studioliveagency.workers.dev/api/links \
  -H "Authorization: Bearer snip_your_key" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com", "slug": "my-link"}'

# 3. Check stats
curl https://snip.studioliveagency.workers.dev/api/links/my-link \
  -H "Authorization: Bearer snip_your_key"
# → {"slug": "my-link", "url": "...", "clicks": 42}
```

## API

| Endpoint | Method | Auth | Description |
|---|---|---|---|
| `/api/signup` | POST | — | Create account, returns API key |
| `/api/me` | GET | 🔑 | Plan + usage |
| `/api/links` | POST | 🔑 | Create link (`{url, slug?, ios_url?, android_url?}`) |
| `/api/links` | GET | 🔑 | List your links |
| `/api/links/{slug}` | GET | 🔑 | Click stats (+ 30-day series) |
| `/api/links/{slug}` | DELETE | 🔑 | Delete link |
| `/api/checkout` | POST | 🔑 | Stripe checkout (`?plan=monthly\|annual\|lifetime`) |
| `/api/stripe-webhook` | POST | — | Stripe events → plan upgrade |
| `/api/demo` | POST | — | Free demo link (rate-limited, 30d) |
| `/api/expand?url=` | GET | — | Unshorten any URL — full redirect chain |
| `/api/funnel` | GET | 🔑 | visit/demo/signup/checkout counters |
| `/{slug}` | GET | — | 302 redirect + click tracked (UA-aware: iOS/Android) |

## Free tools (no signup)

- `/utm-builder` — tag campaign URLs, then shorten
- `/unshorten` — reveal where a short link really goes
- `/dash` — live dashboard demo

## Stack

- **Runtime**: Cloudflare Workers (TypeScript)
- **Storage**: Workers KV (links, users, click counts)
- **Analytics**: Workers Analytics Engine (`snip_clicks` dataset)
- **Billing**: Stripe Checkout + signed webhooks (monthly, annual, lifetime)
- **Frontend**: static landing + dashboard (Workers Static Assets)

## Monetization built-in

Free tier 25 links → Pro 10k links ($7/mo, $70/yr) or Lifetime $29 — Stripe
Managed-Payments ready (tax codes set), upgrade happens via signed webhook,
no manual provisioning.

## Quick Self-Host (~5 min)

Deploy Snip on your own Cloudflare account — the free tier covers it at $0/mo.

**Prerequisites:** a Cloudflare account (free tier is fine), Node.js, and the `wrangler` CLI.

```bash
# 1. Clone and install
git clone https://github.com/studioliveagency-dev/snip
cd snip && npm install

# 2. Create the two KV namespaces, then copy the printed IDs into
#    wrangler.jsonc (LINKS and USERS bindings). Analytics Engine is
#    enabled automatically on Workers accounts.
npx wrangler kv namespace create LINKS
npx wrangler kv namespace create USERS

# 3. Deploy
npx wrangler deploy
```

You're live at `https://<your-worker>.<subdomain>.workers.dev`.

**Stripe is optional.** For pure self-hosting you can skip billing entirely —
the app works without it. If you want paid plans, add the secrets via
`npx wrangler secret put STRIPE_SECRET_KEY` (and `STRIPE_WEBHOOK_SECRET`,
`STRIPE_PRICE_ID`) — never in code or `wrangler.jsonc`.

> ⚠️ Never commit secrets to the repo. A pre-commit guard
> (`scripts/guard.mjs`) already blocks Stripe keys, API keys, tokens and
> private keys from being committed.

## License

MIT
