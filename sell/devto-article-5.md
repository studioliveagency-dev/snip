---
title: Free product analytics for your SaaS — SQL on Cloudflare Analytics Engine
published: true
tags: cloudflare, analytics, workers, saas
---

Product analytics (Mixpanel, PostHog, Amplitude) start free then get expensive. If your app already runs on Cloudflare Workers, you have a columnar OLAP database sitting there at $0: **Analytics Engine**. Here's how I track funnels and clicks with it.

## Write events from your Worker

```ts
// in wrangler.jsonc:
// "analytics_engine_datasets": [{ "binding": "CLICKS", "dataset": "snip_clicks" }]

env.CLICKS.writeDataPoint({
  blobs: [slug, referrer, userAgent],
  doubles: [1],
  indexes: [slug], // sampling key
});
```

## Query with plain SQL

From the Cloudflare dashboard (Workers → Analytics Engine → SQL) or the API:

```sql
SELECT blob1 AS slug, SUM(double1) AS clicks
FROM snip_clicks
GROUP BY slug ORDER BY clicks DESC LIMIT 20;
```

That's a full analytics backend — no SDK, no dashboard vendor lock-in, no cookies (GDPR-friendly since it's server-side).

## The funnel trick

I store funnel events in KV for speed (`funnel:visit`, `funnel:signup`, `funnel:checkout`) and push the same event to Analytics Engine for querying by day/source/UA. One-line waitUntil call, zero latency for the user:

```ts
ctx.waitUntil(env.CLICKS.writeDataPoint({ blobs: [metric, source], doubles: [1] }));
```

## Limits to know

- ~90 days retention on free tier, SQL API rate limits
- No joins across datasets — denormalize into blobs
- Ingestion lag ~1 min (don't use it for auth checks)

This is the stack behind [Snip](https://snip.studioliveagency.workers.dev/?utm_source=devto) — link shortener + analytics at $0/month infra. Source on [GitHub](https://github.com/studioliveagency-dev/snip) (MIT) or as a [$49 starter](https://snip.studioliveagency.workers.dev/starter?utm_source=devto) with billing wired in.
