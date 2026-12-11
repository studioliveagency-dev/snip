# Listing Gumroad — à copier/coller

## Titre
Cloudflare Workers SaaS Starter — auth, Stripe billing, analytics, one file

## Prix suggéré
$49 (lancement à $29 avec code DEVIN50, 20 utilisations)

## Description courte
Ship a paid SaaS on Cloudflare Workers in a day: API-key auth, Stripe
subscriptions (monthly/annual/lifetime), signed webhooks, rate limiting,
usage quotas, analytics — all in one TypeScript file. $0/mo infra.

## Description longue
Skip the 3 weeks of boilerplate. This is the exact Worker running a real
paid SaaS in production (live payments via Stripe Managed Payments).

You get:
- API-key signup + SHA-256 hashed key storage
- Stripe Checkout wired for subscription AND one-time lifetime deals
- Webhook signature verification (HMAC-SHA256 + 5-min timestamp tolerance)
- Per-IP rate limiting and per-plan usage quotas via KV
- Event analytics via Workers Analytics Engine + built-in funnel metrics
- SSRF-safe external URL fetching, security headers, device-aware routing
- wrangler config + TypeScript setup + self-host guide — deploy in ~10 min

Built for: link shorteners, waitlists, click trackers, tiny paid APIs —
any SaaS where $0/month edge infra beats a $20/mo VPS.

Requirements: free Cloudflare account + Stripe account.
MIT license — commercial use included.

## Tags
cloudflare-workers, saas-boilerplate, stripe, typescript, edge, api, indie-hacker, workers-kv
