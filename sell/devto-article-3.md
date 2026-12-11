---
title: Selling digital downloads from a Cloudflare Worker — protected delivery with Stripe sessions
published: true
tags: cloudflare, workers, stripe, monetization
---

I sell a $49 source-code zip straight from a Cloudflare Worker — no Gumroad, no marketplace cut. The tricky part: keeping the download link from being shared around. Here's the pattern I use, and it generalizes to any digital product.

## The problem

If your zip lives at a public URL, one buyer can share it with the world. If you gate it behind an email+password system, you've just built user accounts you didn't need. There's a middle path.

## The pattern

**Stripe Payment Link → redirect URL contains `{CHECKOUT_SESSION_ID}` → your Worker verifies the session with Stripe before serving the file.**

```ts
async function download(request, env, url) {
  const sid = url.searchParams.get("session") ?? "";
  if (!sid.startsWith("cs_")) return Response.redirect("/buy", 302);

  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${sid}`, {
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
  });
  const s = await res.json();
  if (s.payment_status !== "paid") return json({ error: "payment_required" }, 402);

  return env.ASSETS.fetch(new Request(`${url.origin}/product.zip`, request));
}
```

## Lost-your-link recovery, without accounts

Buyers lose links. Instead of building auth, I verify a past purchase **by email**: look up the Stripe customer by email, check they have a paid session, then hand out a short-lived signed token (HMAC over `email:expiry`, 1h validity). No passwords, no database, still safe.

```ts
const customers = await stripe(`/customers?email=${email}`);
// check any paid checkout session for that customer →
// issue token = HMAC_SHA256(secret, `redl:${email}:${exp}`)
```

## Why not Gumroad?

Gumroad is fine — but it's ~10% + payout setup + another dashboard. With Payment Links the money hits your Stripe directly, delivery is instant, and the whole thing is ~80 lines in a file I already deploy.

This runs live on [Snip's starter page](https://snip.studioliveagency.workers.dev/starter?utm_source=devto) — the zip you buy there is the same Worker code doing this very trick. Meta, I know.

Anyone else selling digital goods off Workers? Curious about your delivery patterns.
