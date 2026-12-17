---
title: Rate limiting a public API on Cloudflare Workers — per-IP, per-key, no library
published: true
tags: cloudflare, workers, typescript, api
---

If you ship a public API on Workers, rate limiting is not optional — one abusive client can burn through your KV operations budget in an afternoon. I built a small fixed-window limiter with no dependencies. The pattern is simple: a KV counter keyed by `route + identity + window`.

```ts
const WINDOW = 60; // seconds

async function rateLimit(kv: KVNamespace, key: string, limit: number) {
  const window = Math.floor(Date.now() / 1000 / WINDOW);
  const k = `rl:${key}:${window}`;
  const n = (await kv.get(k)) || "0";
  const count = parseInt(n) + 1;
  // fire-and-forget write — under abuse, slightly over-limit is acceptable
  kv.put(k, String(count), { expirationTtl: WINDOW * 2 });
  return count <= limit;
}
```

Three knobs make it production-ready:

**1. Identity choice.** For anonymous endpoints (signup, demos) I use the IP: `request.headers.get("cf-connecting-ip")`. For authenticated calls I rate-limit on the API key hash instead — much harder to rotate than IPs.

**2. Per-route limits, not global.** A read endpoint can take 100/min; a signup endpoint gets 10/day. Same limiter, different key prefix:

```ts
if (!(await rateLimit(kv, `signup:${ip}`, 10))) {
  return new Response("rate_limited", { status: 429 });
}
```

**3. Fail open on KV errors?** No. If KV hiccups, I count the request anyway and let the next one retry — a 429 costs less than an open door. Actually, on `kv.get` throwing, I return `429` — safer default for a free-tier service.

The obvious limitation: fixed windows allow burst-at-boundary (2× limit in the worst second). For a link-shortener API that's fine — I'm blocking abuse, not billing per-request. If you need token buckets, `ratelimit` in `workerd`'s built-in rate limiting binding (`env.RATE_LIMITER.limit({ key })`) shipped a while ago and does it natively — worth checking before rolling your own.

I run this limiter on every public route of my link shortener ([Snip](https://snip.studioliveagency.workers.dev?utm_source=devto) — MIT, self-hostable, also sells as a [starter](https://snip.studioliveagency.workers.dev/starter?utm_source=devto)). Total cost: one KV read + one write per request.

Gist with the full snippet: https://gist.github.com/studioliveagency-dev/cb2fb10ae6c683d8a75b81b8208bf4b8
