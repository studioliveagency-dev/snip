# Snip — Kit de lancement v2 (variantes par sub, prêtes à copier)

URL : https://snip.studioliveagency.workers.dev
Code promo à mentionner : **LAUNCH50** (-50% premier mois, limité 20 utilisations)
⚠️ Espace les posts de 30-60 min minimum. Réponds à CHAQUE commentaire.

## 1. r/SideProject
**Titre :** `I built a link shortener API with click analytics on Cloudflare's edge — feedback welcome`

**Corps :**
> Hey everyone — weekend project that went a bit further than planned: **Snip**, a link shortener running entirely on Cloudflare Workers (~300 edge locations).
>
> - One POST → short link
> - Click tracking (referrer, UA) — no cookies, no JS trackers
> - Custom slugs, Bearer-key API
> - Free: 25 links, no credit card. Pro: 10k links, $7/mo (launch code **LAUNCH50** = -50% first month)
> - Open source: https://github.com/studioliveagency-dev/snip
>
> Try it: https://snip.studioliveagency.workers.dev
>
> Honest question: what would make YOU pay for a shortener in 2026? Roast the API design too.

## 2. r/EntrepreneurRideAlong
**Titre :** `Built a SaaS for $0 infrastructure — link shortener API on Cloudflare Workers`

**Corps :**
> Ride-along post: I wanted to prove you can launch a paid SaaS at $0/month infra. Here's what I shipped:
>
> - Link shortener + click analytics, 100% on Cloudflare Workers (free tier)
> - Stripe subscriptions: free 25 links → Pro 10k links at $7/mo (LAUNCH50 = -50%)
> - Total monthly cost: domain aside, literally $0
>
> Live: https://snip.studioliveagency.workers.dev — code: https://github.com/studioliveagency-dev/snip
>
> My real blocker isn't tech anymore, it's distribution. How did you get your first paying user?

## 3. r/SaaS
**Titre :** `Free tier → $7/mo: is my link shortener pricing dead on arrival?`

**Corps :**
> I shipped Snip — link shortener API with click analytics, no cookies, edge-hosted. Pricing: free 25 links / Pro 10k links at $7/mo ($70/yr), launch code LAUNCH50 for -50%.
>
> Bitly charges ~$8-10/mo for less. Dub is ~$25/mo. Am I underpricing into "not serious" territory, or is cheap the right wedge for an unknown product?
>
> https://snip.studioliveagency.workers.dev — tell me what you'd change.

## 4. r/webdev
**Titre :** `Built a link shortener API on Cloudflare Workers — architecture + open source`

**Corps :**
> Fun build: a complete link shortener in a single Worker.
>
> - KV for links + hashed API keys (SHA-256), Stripe webhook for upgrades
> - Click events counted at the edge — referrer + UA, zero cookies
> - Security: HMAC webhook verify w/ timestamp tolerance, signup rate limiting, escaped dashboard rendering
>
> MIT-licensed, single file: https://github.com/studioliveagency-dev/snip
> Demo: https://snip.studioliveagency.workers.dev
>
> Curious how you'd handle click analytics at scale — KV counters vs Analytics Engine?

## 5. r/indiehackers (ou indiehackers.com)
**Titre :** `Solo founder, $0 infra, first launch — link shortener API`

**Corps :**
> First solo launch. Snip: link shortener + analytics API on Cloudflare Workers. Free tier 25 links, Pro $7/mo (code LAUNCH50 = -50% first month, 20 uses max).
>
> The stack costs me $0/month. The marketing is costing me my sanity.
>
> https://snip.studioliveagency.workers.dev — first real users wanted, feedback gold.

## 6. Show HN (quand le compte snipapp sera débloqué)
**Titre :** `Show HN: Snip – link shortener API on Cloudflare edge with click analytics`
*(mardi-jeudi, 9h-12h ET)*

## 7. Product Hunt
- **Tagline:** `Short links. Real analytics.`
- **Description:** API-first link shortener on Cloudflare's edge. One call → short link. Every click tracked, no cookies. Free forever tier.
- **Topics:** Developer Tools, Marketing, Analytics + 2-3 screenshots
- **First comment (à poster toi-même):** "Maker here — launch deal: code LAUNCH50 for -50% first month (20 spots). Would love your feedback!"

## 8. Thread X
> Built a link shortener on @Cloudflare Workers, $0 infra ⚡
> - 1 POST → short link
> - Click analytics, no cookies
> - Free: 25 links. Pro $7/mo — LAUNCH50 = -50%
> https://snip.studioliveagency.workers.dev
> Open source: https://github.com/studioliveagency-dev/snip

## 9. Annuaires (~10 min chacun)
alternativeto.net · saashub.com · betapage.co · toolpilot.ai

## 10. Une fois
Google Search Console + Bing Webmaster → soumettre sitemap.xml
