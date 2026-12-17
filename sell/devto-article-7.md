---
title: "The $0/month SaaS: how to sell a Cloudflare Workers starter (and actually deliver it safely)"
published: true
tags: cloudflare, saas, stripe, webdev
---

Everyone sells "SaaS starters" — but most ship a zip on Gumroad with zero protection against the classic problem: **anyone who gets the download link can re-share it forever.**

When I shipped mine, I wanted delivery tied to the actual payment. Here's the trick that takes ~40 lines of code.

## Payment-bound delivery

Stripe Checkout gives you a `session_id` on the success redirect. That session ID is verifiable — it's a cryptographic receipt:

```ts
// after Stripe redirects to /download?session={CHECKOUT_SESSION_ID}
const session = await stripe.checkout.sessions.retrieve(id);
if (session.payment_status !== "paid") return new Response("nope", { status: 402 });
// serve the zip — only to the actual buyer
```

Now the download URL is useless unless it comes from a real, paid checkout. The buyer can re-download; a leaker gets a 402. No accounts, no license keys, no DRM — just Stripe as the source of truth.

## What goes into a starter people actually pay for

I built [Snip](https://snip.studioliveagency.workers.dev/starter?utm_source=devto) — a link-shortener SaaS on Cloudflare Workers — and packaged the whole thing as a starter for $49. What buyers get in the zip:

- **Auth done** — Google Sign-In verification server-side + Bearer API keys (SHA-256 hashed at rest)
- **Billing done** — Stripe Checkout, webhook HMAC verification, upgrade/free→pro flow
- **Abuse protection done** — per-IP rate limits, SSRF guards on user-supplied URLs
- **Analytics done** — KV counters + Workers Analytics Engine
- **MIT licensed** — fork it, rebrand it, sell it

The unsexy truth: infra on Workers is free at small scale. The value of a starter isn't the code — it's the *400 decisions already made correctly* (webhook tolerance windows, hashed keys, rate-limit edge cases). Buyers pay to skip the debugging.

## The pattern, generalized

If you're selling a digital product of any kind:

1. Stripe Payment Link → success redirect with `session_id`
2. Worker retrieves the session, verifies `payment_status === "paid"`
3. Serve the asset — a static file via ASSETS binding or a generated download
4. Log `starter:buyer:<email>` to KV for your own records

That's the entire "protect my downloads" problem. Done for $0/month in infrastructure.

---

*The full source is MIT-licensed if you want to see it end-to-end: [github.com/studioliveagency-dev/snip](https://github.com/studioliveagency-dev/snip). Or skip the build entirely — [the starter is $49](https://snip.studioliveagency.workers.dev/starter?utm_source=devto).*

*Related reads: [Stripe webhooks on Workers without Node's crypto](https://dev.to/christophe_daf2f32d81937f) · [Google Sign-In on Workers without a library](https://dev.to/christophe_daf2f32d81937f)*
