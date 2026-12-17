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
- `npm run monitor` — check sécurité/santé du site (13 checks) ; boucle auto toutes les 35 min → `monitor.log`

## Secrets (dans Cloudflare, jamais dans le repo)
- `STRIPE_SECRET_KEY` (restricted, checkout write)
- `stripe webhook secret` (dans KV USERS — webhook signing)
- `stripe:price_annual` (dans KV USERS — prix annuel 70$/an)
- `STRIPE_PRICE_ID` (var — 7$/mois)

## Architecture
- `src/worker.ts` — tout l'API : signup(email→clé SHA-256), liens CRUD, redirect+clics, Stripe checkout/webhook, `/api/portal` (billing portal), `/api/stats` (public), `/api/expand` (unshorten), `/api/demo`, rate limits, UTM tracking (?utm_source= → `funnel:visit:src:*`, `funnel:starter_visit:src:*`)
- `public/` — landing (70/20/10 noir/blanc/vert #22c55e), `/fr`, `/dash`, `/utm-builder`, `/unshorten`, `/starter` + `/fr/starter` (vente boilerplate 49$), `snip-saas-starter.zip` (livraison protégée par session Stripe)
- KV : LINKS (liens+compteurs), USERS (users hachés, emails, quotas, flags admin one-shot, `starter:buyer:*` emails acheteurs)
- Analytics Engine `CLICKS` actif (dataset `snip_clicks`)
- Funnel KV : visit/demo/signup/checkout/starter_visit/starter_sale (+ variantes :src:*)

## Vente boilerplate
- Page : /starter → Payment Link buy.stripe.com/9B67sE9SV8F6cFZ3l9gIo01 (49$ CAD)
- White-label : carte prix → buy.stripe.com/fZuaEQ1mp08A6hBaNBgIo02 (200$ CAD, setup sur domaine client)
- Livraison : redirect Stripe `?session={CHECKOUT_SESSION_ID}` → worker vérifie `payment_status=paid` → sert le zip via ASSETS
- Listing marketing : `sell/` (local, non destiné à la vente publique)

## Comptes business
- Cloudflare : compte studioliveagency, login wrangler OK
- Stripe : sole proprietorship Québec, Managed Payments, Radar Lite, webhook actif
- HN : compte géré hors dépôt (identifiants dans le fichier d'environnement)
- Reddit : compte via Google studioliveagency@gmail.com

## Règles
- PROTECTION DES DONNÉES : aucune donnée privée ne sort de la machine sans accord explicite (secrets, emails, credentials, fichiers gitignored). Le hook `.git/hooks/pre-commit` (`scripts/guard.mjs`) bloque tout commit contenant une clé Stripe, token admin, clé API, credential ou clé privée.
- TOUT nouveau forfait/produit/paiement passe par Stripe (Payment Link ou Checkout) — jamais un autre processeur (pas de Gumroad, Fiverr, Polar, etc.)
- Boucle : monitor sécurité toutes les 35 min (`monitor.log`), améliorations continues entre les checks
- Jamais de secrets dans le code/chat — wrangler secret put ou KV
- Design landing : palette 70% noir / 20% neutre / 10% vert cash (CTA seulement)
- API keys utilisateurs : stockées hashées SHA-256
