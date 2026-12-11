---
title: Google Sign-In on Cloudflare Workers without a library (and the rest of my SaaS auth)
published: true
tags: cloudflare, workers, webdev, oauth
---

You don't need a backend framework or a heavy auth library to add "Sign in with Google" to a Cloudflare Worker. Google verifies ID tokens through a public endpoint, and Workers has crypto and KV built in. Here's the whole flow in ~40 lines.

## The flow

1. Frontend renders the official Google button (GIS script) and gets a `credential` JWT
2. Worker POSTs it to `oauth2.googleapis.com/tokeninfo` — Google validates signature + expiry
3. Check `aud` matches your OAuth client ID and `email_verified` is true
4. Issue your own session token, store it in KV, done

```ts
const res = await fetch(
  `https://oauth2.googleapis.com/tokeninfo?id_token=${credential}`
);
const claims = await res.json();
if (claims.aud !== env.GOOGLE_CLIENT_ID) return err(401);
if (claims.email_verified === "false") return err(401);

const session = `sess_${random(48)}`;
await env.USERS.put(`sess:${session}`, userKey, { expirationTtl: 2592000 }); // 30d
return json({ session });
```

No SDK, no JSON Web Keys juggling, no session cookies. The session token is just a Bearer token your API already understands — plug it into the same middleware:

```ts
if (token.startsWith("sess_")) {
  const key = await env.USERS.get(`sess:${token}`);
  // look up the user by that key
}
```

## Why not {popular-auth-lib}?

On Workers, every dependency is bundle size and cold-start time. Verifying the token via Google's own endpoint trades a tiny bit of latency (~50ms, once per login) for zero dependencies and zero code that can break in a year.

Trade-offs, honestly: you're not checking token expiry locally, and tokeninfo calls rate-limit at scale. For a small SaaS it's the right call.

## What this is running on

This ships in [Snip](https://snip.studioliveagency.workers.dev/?utm_source=devto), a link shortener + analytics SaaS that runs at $0/month on Cloudflare's free tier. Full stack: Workers + KV + Analytics Engine + Stripe.

I also sell the whole thing as a boilerplate if you want to skip the plumbing: **[SaaS Starter — $49, MIT](https://snip.studioliveagency.workers.dev/starter?utm_source=devto)** — API-key auth, Stripe subscriptions AND one-time sales, verified webhooks, rate limits, Google sign-in, deploy guide. One file.

Source is public: https://github.com/studioliveagency-dev/snip — stars welcome.

What auth are you running on Workers? Curious what people pick.
