# Snip — Contexte projet (pour agents)

## Produit
SaaS de raccourcissement de liens + analytics de clics, sur Cloudflare Workers.
- Live : https://snip.studioliveagency.workers.dev
- Repo : https://github.com/studioliveagency-dev/snip (public, MIT)

## Commandes
- `npm run dev` — wrangler dev local
- `npm run typecheck` — tsc
- `npm run deploy` — wrangler deploy (compte studioliveagency, subdomain workers.dev)
- `npm run watch -- <url>` — surveille commentaires d'un post Reddit

## Secrets (dans Cloudflare, jamais dans le repo)
- `STRIPE_SECRET_KEY` (restricted, checkout write)
- `stripe:whsec` (dans KV USERS — webhook signing)
- `stripe:price_annual` (dans KV USERS — prix annuel 70$/an)
- `STRIPE_PRICE_ID` (var — 7$/mois)

## Architecture
- `src/worker.ts` — tout l'API : signup(email→clé SHA-256), liens CRUD, redirect+clics, Stripe checkout/webhook, rate limit signup
- `public/` — landing (70/20/10 noir/blanc/vert #22c55e), `/dash` dashboard, pages SEO
- KV : LINKS (liens+compteurs), USERS (users hachés, emails, quotas, secrets internes)
- Analytics Engine `CLICKS` désactivé (à réactiver quand compte confirmé)

## Comptes business
- Cloudflare : compte studioliveagency, login wrangler OK
- Stripe : sole proprietorship Québec, Managed Payments, Radar Lite, webhook actif
- HN : snipapp / Snip-Launch-2026-xQ (dans COMPTES.md, gitignored)
- Reddit : compte via Google studioliveagency@gmail.com

## Règles
- Jamais de secrets dans le code/chat — wrangler secret put ou KV
- Design landing : palette 70% noir / 20% neutre / 10% vert cash (CTA seulement)
- API keys utilisateurs : stockées hashées SHA-256
