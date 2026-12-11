# Article dev.to — créer un compte sur dev.to puis coller (settings: canonical_url → ton site)

title: I built a paid SaaS on Cloudflare Workers for $0/month infra
tags: cloudflare, workers, typescript, saas

---

I wanted to prove you can run a real, paying SaaS at $0/month of
infrastructure. So I built **Snip** — a link shortener API with click
analytics — entirely on Cloudflare Workers.

## The whole backend is one file

~500 lines of TypeScript. No server, no DB to babysit:

- **Storage**: Workers KV (links, hashed API keys, quotas, funnel counters)
- **Auth**: Bearer API keys, SHA-256 hashed at rest
- **Billing**: Stripe Checkout — monthly, annual, and a lifetime deal —
  plus HMAC-verified webhooks with timestamp tolerance
- **Analytics**: Workers Analytics Engine + KV counters for per-day stats
- **Rate limiting**: per-IP daily counters in KV (free demo endpoint)

## What actually cost money

The Stripe integration details, not the infra:

- Managed Payments requires `tax_code` on every product — inline
  `price_data` solved it without pre-creating products
- Webhook secrets can't live in code — stored hashed values in KV instead
- KV is eventually consistent: counters are fine, auth reads are fine,
  just don't `list` and expect freshness

## The funnel is the point

Every public endpoint feeds a `visit → demo → signup → checkout` funnel
so I can see exactly where a launch post converts — for free, at the edge.

Live: https://snip.studioliveagency.workers.dev
Source (MIT): https://github.com/studioliveagency-dev/snip

Honest question: would you pay $7/mo for this, or is lifetime-only the
right model for dev tools?
