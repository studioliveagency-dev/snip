# snip.

**API-first link shortener with click analytics — running entirely on Cloudflare Workers.**

🔗 Live: **https://snip.studioliveagency.workers.dev**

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
| `/api/links` | POST | 🔑 | Create link (`{url, slug?}`) |
| `/api/links` | GET | 🔑 | List your links |
| `/api/links/{slug}` | GET | 🔑 | Click stats |
| `/api/links/{slug}` | DELETE | 🔑 | Delete link |
| `/api/checkout` | POST | 🔑 | Stripe checkout (pro upgrade) |
| `/api/stripe-webhook` | POST | — | Stripe events → plan upgrade |
| `/{slug}` | GET | — | 302 redirect + click tracked |

## Stack

- **Runtime**: Cloudflare Workers (TypeScript)
- **Storage**: Workers KV (links, users, click counts)
- **Billing**: Stripe Checkout + signed webhooks
- **Frontend**: static landing + dashboard (Workers Static Assets)

## Self-host

```bash
npm install
npx wrangler kv namespace create LINKS
npx wrangler kv namespace create USERS
# put IDs in wrangler.jsonc, then:
npm run deploy
```

Secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` via `npx wrangler secret put`.

## License

MIT
