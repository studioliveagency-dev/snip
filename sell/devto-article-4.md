---
title: Stripe webhooks on Cloudflare Workers — signature verification without Node's crypto
published: true
tags: stripe, cloudflare, workers, typescript
---

Stripe's webhook docs assume Node: `stripe.webhooks.constructEvent()` needs the `crypto` module. On Workers you don't have it — but `crypto.subtle` is enough, and honestly it's cleaner. Here's a dependency-free verifier.

```ts
async function verifyStripeSignature(payload: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2)));
  const ts = parts.t;
  const sig = parts.v1;
  if (!ts || !sig) return false;
  // 5-minute replay window
  if (Math.abs(Date.now() / 1000 - parseInt(ts, 10)) > 300) return false;

  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${payload}`));
  const expected = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  return expected === sig;
}
```

Three details that bite people:

1. **Verify the timestamp.** The `t` in the header prevents replay attacks — check it before the signature, not after.
2. **Use `request.text()`, not `request.json()`.** The signature covers the raw body; JSON round-tripping changes it.
3. **Managed Payments needs a tax code.** If your account has Stripe Managed Payments, every product/price needs `tax_code` or checkout fails with a cryptic error. `txcd_10103000` for SaaS.

```ts
// your webhook route
const sig = request.headers.get("stripe-signature") ?? "";
const payload = await request.text();
if (!(await verifyStripeSignature(payload, sig, env.STRIPE_WEBHOOK_SECRET))) {
  return json({ error: "bad_signature" }, 400);
}
// parse + handle events here
```

This runs live in [Snip](https://snip.studioliveagency.workers.dev/?utm_source=devto) — subscriptions, lifetime deals, digital downloads, whitelabel orders all flow through it. Full source on [GitHub](https://github.com/studioliveagency-dev/snip) (MIT), or grab the whole SaaS as a [starter for $49](https://snip.studioliveagency.workers.dev/starter?utm_source=devto).
