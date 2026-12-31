export interface Env {
  LINKS: KVNamespace;
  USERS: KVNamespace;
  ASSETS: Fetcher;
  CLICKS?: AnalyticsEngineDataset;
  FREE_LINK_LIMIT: string;
  PRO_LINK_LIMIT: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_ID?: string;
  STRIPE_ALLOW_TEST?: string;
  GOOGLE_CLIENT_ID?: string;
  ADMIN_TOKEN?: string;
}

interface LinkData {
  url: string;
  owner: string;
  created: string;
  ios_url?: string;
  android_url?: string;
}

interface UserData {
  email: string;
  plan: "free" | "pro";
  stripeCustomerId?: string;
  created: string;
}

const RESERVED = new Set(["api", "dash", "dashboard", "favicon.ico", "robots.txt", "sitemap.xml", "url-shortener-api.html", "vs-bitly.html", "vs-bitly", "link-tracker.html", "link-tracker", "unshorten", "unshorten.html", "utm-builder.html", "utm-builder", "saas-boilerplate", "saas-boilerplate.html", "starter", "starter.html", "snip-saas-starter.zip", "og.png", "fr"]);

const SEC_HEADERS = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'",
};

function safeEq(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ba = enc.encode(a), bb = enc.encode(b);
  if (ba.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

const withSec = (res: Response) => {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(SEC_HEADERS)) r.headers.set(k, v);
  return r;
};
const SLUG_RE = /^[a-zA-Z0-9_-]{3,32}$/;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });

async function funnel(env: Env, metric: string) {
  const day = new Date().toISOString().slice(0, 10);
  const totalKey = `funnel:${metric}`;
  const dayKey = `funnel:${metric}:${day}`;
  const [t, d] = await Promise.all([env.USERS.get(totalKey), env.USERS.get(dayKey)]);
  await Promise.all([
    env.USERS.put(totalKey, String(parseInt(t ?? "0", 10) + 1)),
    env.USERS.put(dayKey, String(parseInt(d ?? "0", 10) + 1), { expirationTtl: 7776000 }),
  ]);
}

const rand = (len: number) => {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
};

async function hashKey(key: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function getUser(request: Request, env: Env): Promise<{ key: string; data: UserData } | null> {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const token = auth.slice(7);
  // Session token (Google sign-in) → maps to hashed API key
  if (token.startsWith("sess_")) {
    const key = await env.USERS.get(`sess:${token}`);
    if (!key) return null;
    const data = await env.USERS.get<UserData>(`user:${key}`, "json");
    return data ? { key, data } : null;
  }
  const key = await hashKey(token);
  const data = await env.USERS.get<UserData>(`user:${key}`, "json");
  return data ? { key, data } : null;
}

// Verify a Google ID token and issue a 30-day session for the matching account email.
async function googleLogin(request: Request, env: Env) {
  if (!env.GOOGLE_CLIENT_ID) return json({ error: "google_login_not_configured" }, 503);
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const rlKey = `rl:glogin:${ip}:${Math.floor(Date.now() / 86400000)}`;
  const attempts = parseInt((await env.USERS.get(rlKey)) ?? "0", 10);
  if (attempts >= 20) return json({ error: "rate_limited" }, 429);
  await env.USERS.put(rlKey, String(attempts + 1), { expirationTtl: 90000 });

  let body: { credential?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body.credential) return json({ error: "credential required" }, 400);

  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(body.credential)}`);
  if (!res.ok) return json({ error: "invalid_token" }, 401);
  const claims = (await res.json()) as { aud?: string; email?: string; email_verified?: string | boolean };
  if (claims.aud !== env.GOOGLE_CLIENT_ID) return json({ error: "wrong_audience" }, 401);
  if (!claims.email || claims.email_verified === "false") return json({ error: "email_unverified" }, 401);

  const hashed = await env.USERS.get(`email:${claims.email.toLowerCase()}`);
  if (!hashed) return json({ error: "no_account", hint: "sign up first with this email" }, 404);

  const session = `sess_${rand(48)}`;
  await env.USERS.put(`sess:${session}`, hashed, { expirationTtl: 2592000 });
  return json({ session });
}

const BLOCKED_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1", "169.254.169.254"]);
const PRIVATE_HOST_RE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|0\.|169\.254\.|::1|fe80:|fc|fd)/;

function isValidUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (BLOCKED_HOSTS.has(host) || PRIVATE_HOST_RE.test(host) || host.endsWith(".internal") || host.endsWith(".local")) return false;
    if (host.endsWith("workers.dev")) return false; // avoid self/other-worker redirect loops
    return true;
  } catch {
    return false;
  }
}

async function createLink(request: Request, env: Env, url: URL) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);

  let body: { url?: string; slug?: string; ios_url?: string; android_url?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body.url || !isValidUrl(body.url)) return json({ error: "invalid url" }, 400);
  if (body.ios_url || body.android_url) {
    if (user.data.plan !== "pro") return json({ error: "device_routing_is_pro", upgrade: "/dash#billing" }, 402);
    if ((body.ios_url && !isValidUrl(body.ios_url)) || (body.android_url && !isValidUrl(body.android_url))) {
      return json({ error: "invalid url" }, 400);
    }
  }

  const limit = parseInt(user.data.plan === "pro" ? env.PRO_LINK_LIMIT : env.FREE_LINK_LIMIT, 10);
  const count = parseInt((await env.USERS.get(`count:${user.key}`)) ?? "0", 10);
  if (count >= limit) {
    return json({ error: "link_limit_reached", limit, upgrade: "/dash#billing" }, 402);
  }

  let slug = body.slug?.trim();
  if (slug) {
    if (!SLUG_RE.test(slug) || RESERVED.has(slug.toLowerCase())) {
      return json({ error: "invalid_slug" }, 400);
    }
    if (await env.LINKS.get(`link:${slug}`)) return json({ error: "slug_taken" }, 409);
  } else {
    do {
      slug = rand(7);
    } while (await env.LINKS.get(`link:${slug}`));
  }

  const link: LinkData = { url: body.url, owner: user.key, created: new Date().toISOString() };
  if (body.ios_url) link.ios_url = body.ios_url;
  if (body.android_url) link.android_url = body.android_url;
  await env.LINKS.put(`link:${slug}`, JSON.stringify(link));
  await env.USERS.put(`count:${user.key}`, String(count + 1));
  const owned = (await env.USERS.get<string[]>(`links:${user.key}`, "json")) ?? [];
  owned.push(slug);
  await env.USERS.put(`links:${user.key}`, JSON.stringify(owned));

  return json({ slug, short: `${url.origin}/${slug}`, url: body.url }, 201);
}

async function listLinks(request: Request, env: Env) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  const slugs = (await env.USERS.get<string[]>(`links:${user.key}`, "json")) ?? [];
  const links = await Promise.all(
    slugs.map(async (slug) => {
      const link = await env.LINKS.get<LinkData>(`link:${slug}`, "json");
      return link ? { slug, url: link.url, created: link.created } : null;
    })
  );
  return json({ plan: user.data.plan, links: links.filter(Boolean) });
}

async function deleteLink(request: Request, env: Env, slug: string) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  const link = await env.LINKS.get<LinkData>(`link:${slug}`, "json");
  if (!link || link.owner !== user.key) return json({ error: "not_found" }, 404);
  await env.LINKS.delete(`link:${slug}`);
  const owned = ((await env.USERS.get<string[]>(`links:${user.key}`, "json")) ?? []).filter((s) => s !== slug);
  await env.USERS.put(`links:${user.key}`, JSON.stringify(owned));
  const count = parseInt((await env.USERS.get(`count:${user.key}`)) ?? "1", 10);
  await env.USERS.put(`count:${user.key}`, String(Math.max(0, count - 1)));
  return json({ ok: true });
}

async function demoLink(request: Request, env: Env, url: URL) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const day = Math.floor(Date.now() / 86400000);
  const rlKey = `rl:demo:${ip}:${day}`;
  const attempts = parseInt((await env.USERS.get(rlKey)) ?? "0", 10);
  if (attempts >= 5) return json({ error: "rate_limited" }, 429);
  await env.USERS.put(rlKey, String(attempts + 1), { expirationTtl: 90000 });

  let body: { url?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body.url || !isValidUrl(body.url)) return json({ error: "invalid url" }, 400);

  let slug: string;
  do {
    slug = rand(7);
  } while (await env.LINKS.get(`link:${slug}`));

  const link: LinkData = { url: body.url, owner: "demo", created: new Date().toISOString() };
  await env.LINKS.put(`link:${slug}`, JSON.stringify(link), { expirationTtl: 2592000 });
  await funnel(env, "demo");
  return json({ slug, short: `${url.origin}/${slug}` }, 201);
}

async function signup(request: Request, env: Env) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const day = Math.floor(Date.now() / 86400000);
  const rlKey = `rl:signup:${ip}:${day}`;
  const attempts = parseInt((await env.USERS.get(rlKey)) ?? "0", 10);
  if (attempts >= 10) return json({ error: "rate_limited" }, 429);
  await env.USERS.put(rlKey, String(attempts + 1), { expirationTtl: 90000 });

  let body: { email?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)) {
    return json({ error: "invalid email" }, 400);
  }
  const email = body.email.toLowerCase();
  const existing = await env.USERS.get(`email:${email}`);
  if (existing) return json({ error: "email_taken" }, 409);

  const apiKey = `snip_${rand(32)}`;
  const hashed = await hashKey(apiKey);
  const user: UserData = { email, plan: "free", created: new Date().toISOString() };
  await env.USERS.put(`user:${hashed}`, JSON.stringify(user));
  await env.USERS.put(`email:${email}`, hashed);
  await funnel(env, "signup");
  return json({ api_key: apiKey, plan: "free" }, 201);
}

async function subscribe(request: Request, env: Env) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const rlKey = `rl:sub:${ip}:${Math.floor(Date.now() / 86400000)}`;
  const attempts = parseInt((await env.USERS.get(rlKey)) ?? "0", 10);
  if (attempts >= 5) return json({ error: "rate_limited" }, 429);
  await env.USERS.put(rlKey, String(attempts + 1), { expirationTtl: 90000 });

  let body: { email?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)) {
    return json({ error: "invalid email" }, 400);
  }
  await env.USERS.put(`lead:${body.email.toLowerCase()}`, new Date().toISOString());
  await funnel(env, "lead");
  return json({ ok: true });
}

async function reportIssue(request: Request, env: Env) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const rlKey = `rl:issue:${ip}:${Math.floor(Date.now() / 86400000)}`;
  const attempts = parseInt((await env.USERS.get(rlKey)) ?? "0", 10);
  if (attempts >= 10) return json({ error: "rate_limited" }, 429);
  await env.USERS.put(rlKey, String(attempts + 1), { expirationTtl: 90000 });

  let body: { email?: string; message?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body.message || body.message.length < 5 || body.message.length > 2000) {
    return json({ error: "invalid message" }, 400);
  }
  const user = await getUser(request, env);
  const key = `issue:${Date.now()}:${rand(6)}`;
  await env.USERS.put(key, JSON.stringify({
    email: body.email?.slice(0, 200) ?? null,
    user: user?.key ?? null,
    message: body.message.slice(0, 2000),
    at: new Date().toISOString(),
  }));
  await funnel(env, "issue");
  return json({ ok: true });
}

// Public abuse report: anyone can flag a short link (Netcraft, visitors).
async function reportAbuse(request: Request, env: Env) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const rlKey = `rl:abuse:${ip}:${Math.floor(Date.now() / 86400000)}`;
  const attempts = parseInt((await env.USERS.get(rlKey)) ?? "0", 10);
  if (attempts >= 10) return json({ error: "rate_limited" }, 429);
  await env.USERS.put(rlKey, String(attempts + 1), { expirationTtl: 90000 });

  let body: { slug?: string; message?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const slug = (body.slug ?? "").trim();
  if (!SLUG_RE.test(slug)) return json({ error: "invalid slug" }, 400);
  const link = await env.LINKS.get<LinkData>(`link:${slug}`, "json");
  if (!link && !(await env.LINKS.get(`abuse:${slug}`))) return json({ error: "not_found" }, 404);
  await env.USERS.put(`abuse-report:${slug}:${Date.now()}`, JSON.stringify({
    url: link?.url ?? null,
    message: body.message?.slice(0, 1000) ?? null,
    at: new Date().toISOString(),
  }));
  return json({ ok: true });
}

// Admin takedown: tombstone the slug (410) and remove the live link.
async function adminTakedown(request: Request, env: Env) {
  let body: { slug?: string; reason?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const slug = (body.slug ?? "").trim();
  if (!SLUG_RE.test(slug) || RESERVED.has(slug.toLowerCase())) return json({ error: "invalid slug" }, 400);
  const link = await env.LINKS.get<LinkData>(`link:${slug}`, "json");
  await env.LINKS.put(`abuse:${slug}`, JSON.stringify({
    url: link?.url ?? null,
    reason: body.reason?.slice(0, 200) ?? "abuse",
    taken_down: new Date().toISOString(),
  }));
  if (link) {
    await env.LINKS.delete(`link:${slug}`);
    const owned = ((await env.USERS.get<string[]>(`links:${link.owner}`, "json")) ?? []).filter((s) => s !== slug);
    await env.USERS.put(`links:${link.owner}`, JSON.stringify(owned));
  }
  return json({ ok: true, slug, url: link?.url ?? null });
}

// Self-service recovery: customer paid but webhook didn't upgrade them.
async function recoverPlan(request: Request, env: Env) {
  if (!env.STRIPE_SECRET_KEY) return json({ error: "not_configured" }, 503);
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const rlKey = `rl:recover:${ip}:${Math.floor(Date.now() / 86400000)}`;
  const attempts = parseInt((await env.USERS.get(rlKey)) ?? "0", 10);
  if (attempts >= 10) return json({ error: "rate_limited" }, 429);
  await env.USERS.put(rlKey, String(attempts + 1), { expirationTtl: 90000 });

  let body: { email?: string; session_id?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body.email || !body.session_id?.startsWith("cs_")) {
    return json({ error: "email and session_id required" }, 400);
  }
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${body.session_id}`, {
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
  });
  if (!res.ok) return json({ error: "invalid_session" }, 404);
  const s = (await res.json()) as {
    payment_status?: string; status?: string; client_reference_id?: string; customer?: string;
    customer_details?: { email?: string };
  };
  if (s.payment_status !== "paid" && s.status !== "complete") {
    return json({ error: "not_paid" }, 402);
  }
  if (await env.USERS.get(`recovered:${body.session_id}`)) {
    return json({ error: "session_already_used" }, 409);
  }
  if (s.customer_details?.email?.toLowerCase() !== body.email.toLowerCase()) {
    return json({ error: "email_mismatch" }, 403);
  }
  const key = s.client_reference_id;
  if (!key) return json({ error: "not_a_subscription", hint: "starter/whitelabel purchases are delivered by download link" }, 400);
  const user = await env.USERS.get<UserData>(`user:${key}`, "json");
  if (!user) return json({ error: "user_not_found" }, 404);
  user.plan = "pro";
  user.stripeCustomerId = s.customer;
  await env.USERS.put(`user:${key}`, JSON.stringify(user));
  if (s.customer) await env.USERS.put(`customer:${s.customer}`, key);
  await env.USERS.put(`recovered:${body.session_id}`, "1");
  await funnel(env, "recover");
  return json({ ok: true, plan: "pro" });
}

async function unsubscribe(request: Request, env: Env) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const rlKey = `rl:unsub:${ip}:${Math.floor(Date.now() / 86400000)}`;
  const attempts = parseInt((await env.USERS.get(rlKey)) ?? "0", 10);
  if (attempts >= 10) return json({ error: "rate_limited" }, 429);
  await env.USERS.put(rlKey, String(attempts + 1), { expirationTtl: 90000 });

  let body: { email?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)) {
    return json({ error: "invalid email" }, 400);
  }
  const existing = await env.USERS.get(`lead:${body.email.toLowerCase()}`);
  if (!existing) return json({ error: "not_found" }, 404);
  await env.USERS.delete(`lead:${body.email.toLowerCase()}`);
  await funnel(env, "unsubscribed");
  return json({ ok: true });
}

async function me(request: Request, env: Env) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  const count = parseInt((await env.USERS.get(`count:${user.key}`)) ?? "0", 10);
  const limit = parseInt(user.data.plan === "pro" ? env.PRO_LINK_LIMIT : env.FREE_LINK_LIMIT, 10);
  return json({ email: user.data.email, plan: user.data.plan, links_used: count, links_limit: limit, has_billing: !!user.data.stripeCustomerId });
}

async function linkStats(request: Request, env: Env, slug: string) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  const link = await env.LINKS.get<LinkData>(`link:${slug}`, "json");
  if (!link || link.owner !== user.key) return json({ error: "not_found" }, 404);
  const clicks = parseInt((await env.LINKS.get(`count:${slug}`)) ?? "0", 10);
  const days: { date: string; clicks: number }[] = [];
  const now = new Date();
  const keys = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(now.getTime() - i * 86400000).toISOString().slice(0, 10);
    return `day:${slug}:${d}`;
  });
  const values = await Promise.all(keys.map((k) => env.LINKS.get(k)));
  values.forEach((v, i) => {
    days.unshift({ date: keys[i].slice(-10), clicks: parseInt(v ?? "0", 10) });
  });
  return json({ slug, url: link.url, clicks, daily: days });
}

async function expandUrl(request: Request, env: Env, url: URL) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const rlKey = `rl:expand:${ip}:${Math.floor(Date.now() / 86400000)}`;
  const attempts = parseInt((await env.USERS.get(rlKey)) ?? "0", 10);
  if (attempts >= 20) return json({ error: "rate_limited" }, 429);
  await env.USERS.put(rlKey, String(attempts + 1), { expirationTtl: 90000 });

  let current = url.searchParams.get("url") ?? "";
  if (!isValidUrl(current)) return json({ error: "invalid url" }, 400);
  const chain: string[] = [];
  for (let i = 0; i < 5; i++) {
    const res = await fetch(current, { method: "GET", redirect: "manual" });
    res.body?.cancel();
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) break;
      const next = new URL(loc, current).toString();
      chain.push(next);
      if (!isValidUrl(next)) return json({ error: "redirect to invalid host", chain }, 400);
      current = next;
    } else break;
  }
  return json({ final: current, chain });
}

async function publicStats(env: Env) {
  const keys = ["visit", "demo", "signup", "click", "lead", "issue", "recover", "starter_visit", "starter_sale", "whitelabel_sale", "checkouts_started", "paid_sale"];
  const legacy = await env.USERS.get("funnel:checkout");
  const values = await Promise.all(keys.map((k) => env.USERS.get(`funnel:${k}`)));
  const out: Record<string, number> = {};
  keys.forEach((k, i) => { out[k] = parseInt(values[i] ?? "0", 10); });
  out.checkouts_started += parseInt(legacy ?? "0", 10);
  return json(out);
}

async function funnelStats(request: Request, env: Env) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  const today = new Date().toISOString().slice(0, 10);
  const out: Record<string, { total: number; today: number }> = {};
  for (const m of ["visit", "demo", "signup", "checkouts_started", "paid_sale", "click", "starter_sale"]) {
    const [t, d] = await Promise.all([env.USERS.get(`funnel:${m}`), env.USERS.get(`funnel:${m}:${today}`)]);
    out[m] = { total: parseInt(t ?? "0", 10), today: parseInt(d ?? "0", 10) };
  }
  return json({ funnel: out });
}

function redirectToLink(request: Request, env: Env, ctx: ExecutionContext, slug: string, link: LinkData) {
  ctx.waitUntil(
    (async () => {
      const raw = await env.LINKS.get(`count:${slug}`);
      const count = parseInt(raw ?? "0", 10) + 1;
      const dayKey = `day:${slug}:${new Date().toISOString().slice(0, 10)}`;
      const dayCount = parseInt((await env.LINKS.get(dayKey)) ?? "0", 10) + 1;
      await Promise.all([
        env.LINKS.put(`count:${slug}`, String(count)),
        env.LINKS.put(dayKey, String(dayCount), { expirationTtl: 7776000 }),
        funnel(env, "click"),
      ]);
    })()
  );
  try {
    env.CLICKS?.writeDataPoint({
      blobs: [slug, link.url, request.headers.get("referer") ?? "", request.headers.get("user-agent") ?? ""],
      doubles: [Date.now()],
      indexes: [slug],
    });
  } catch {
    // analytics failure must not break the redirect
  }
  const ua = request.headers.get("user-agent") ?? "";
  const target = /iPhone|iPad|iPod/i.test(ua) && link.ios_url
    ? link.ios_url
    : /Android/i.test(ua) && link.android_url
      ? link.android_url
      : link.url;
  return Response.redirect(target, 302);
}

async function createCheckout(request: Request, env: Env, url: URL) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  if (!env.STRIPE_SECRET_KEY) return json({ error: "billing_not_configured" }, 503);
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const rlKey = `rl:checkout:${ip}:${Math.floor(Date.now() / 86400000)}`;
  const attempts = parseInt((await env.USERS.get(rlKey)) ?? "0", 10);
  if (attempts >= 10) return json({ error: "rate_limited" }, 429);
  await env.USERS.put(rlKey, String(attempts + 1), { expirationTtl: 90000 });
  const plan = url.searchParams.get("plan");
  let body: URLSearchParams;
  if (plan === "lifetime") {
    body = new URLSearchParams({
      mode: "payment",
      "line_items[0][price_data][currency]": "cad",
      "line_items[0][price_data][unit_amount]": "2900",
      "line_items[0][price_data][product_data][name]": "Snip Lifetime",
      "line_items[0][price_data][product_data][tax_code]": "txcd_10103000",
      "line_items[0][quantity]": "1",
      customer_email: user.data.email,
      client_reference_id: user.key,
      allow_promotion_codes: "true",
      success_url: `${url.origin}/dash?upgraded=1`,
      cancel_url: `${url.origin}/dash`,
    });
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body,
    });
    const session = (await res.json()) as { url?: string; error?: { message?: string } };
    if (!res.ok || !session.url) return json({ error: "stripe_error" }, 502);
    await funnel(env, "checkouts_started");
    return json({ checkout_url: session.url });
  }
  if (plan === "annual") {
    body = new URLSearchParams({
      mode: "subscription",
      "line_items[0][price_data][currency]": "cad",
      "line_items[0][price_data][unit_amount]": "7000",
      "line_items[0][price_data][product_data][name]": "Snip Pro — Annual",
      "line_items[0][price_data][product_data][tax_code]": "txcd_10103000",
      "line_items[0][price_data][recurring][interval]": "year",
      "line_items[0][quantity]": "1",
      customer_email: user.data.email,
      client_reference_id: user.key,
      allow_promotion_codes: "true",
      success_url: `${url.origin}/dash?upgraded=1`,
      cancel_url: `${url.origin}/dash`,
    });
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body,
    });
    const session = (await res.json()) as { url?: string; error?: { message?: string } };
    if (!res.ok || !session.url) return json({ error: "stripe_error" }, 502);
    await funnel(env, "checkouts_started");
    return json({ checkout_url: session.url });
  }
  const priceId = env.STRIPE_PRICE_ID;
  if (!priceId) return json({ error: "billing_not_configured" }, 503);
  body = new URLSearchParams({
    mode: "subscription",
    "line_items[0][price]": priceId,
    "line_items[0][quantity]": "1",
    customer_email: user.data.email,
    client_reference_id: user.key,
    allow_promotion_codes: "true",
    success_url: `${url.origin}/dash?upgraded=1`,
    cancel_url: `${url.origin}/dash`,
  });
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
  });
  const session = (await res.json()) as { url?: string; error?: { message?: string } };
  if (!res.ok || !session.url) return json({ error: "stripe_error" }, 502);
  await funnel(env, "checkouts_started");
  return json({ checkout_url: session.url });
}

async function billingPortal(request: Request, env: Env, url: URL) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  if (!user.data.stripeCustomerId || !env.STRIPE_SECRET_KEY) return json({ error: "no_subscription" }, 404);
  const res = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      customer: user.data.stripeCustomerId,
      return_url: `${url.origin}/dash`,
    }),
  });
  const s = (await res.json()) as { url?: string; error?: { message?: string } };
  if (!res.ok || !s.url) return json({ error: "stripe_error" }, 502);
  return json({ portal_url: s.url });
}

async function setupCoupon(env: Env) {
  if (!env.STRIPE_SECRET_KEY) return json({ error: "no_stripe_key" }, 503);
  const headers = {
    authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
    "content-type": "application/x-www-form-urlencoded",
  };
  const coupon = await fetch("https://api.stripe.com/v1/coupons", {
    method: "POST",
    headers,
    body: new URLSearchParams({ id: "launch50", percent_off: "50", duration: "once", name: "Launch -50%" }),
  });
  const promo = await fetch("https://api.stripe.com/v1/promotion_codes", {
    method: "POST",
    headers,
    body: new URLSearchParams({ "promotion[type]": "coupon", "promotion[coupon]": "launch50", code: "LAUNCH50", max_redemptions: "20" }),
  });
  const p = (await promo.json()) as { code?: string; error?: { message?: string } };
  return json({ coupon_status: coupon.status, promo: p.code ?? p.error?.message });
}

async function setupStarterLink(env: Env, origin: string) {
  if (!env.STRIPE_SECRET_KEY) return json({ error: "no_stripe_key" }, 503);
  const headers = {
    authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
    "content-type": "application/x-www-form-urlencoded",
  };
  const post = async (path: string, body: URLSearchParams) => {
    const res = await fetch(`https://api.stripe.com/v1${path}`, { method: "POST", headers, body });
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  const prod = await post("/products", new URLSearchParams({
    name: "Cloudflare Workers SaaS Starter",
    tax_code: "txcd_10103000",
    description: "Single-file SaaS boilerplate: API-key auth, Stripe billing, rate limits, analytics. MIT.",
  }));
  if (!prod.data.id) return json({ error: "product_failed", detail: prod.data }, 502);
  const price = await post("/prices", new URLSearchParams({
    product: String(prod.data.id),
    currency: "cad",
    unit_amount: "4900",
  }));
  if (!price.data.id) return json({ error: "price_failed", detail: price.data }, 502);
  const link = await post("/payment_links", new URLSearchParams({
    "line_items[0][price]": String(price.data.id),
    "line_items[0][quantity]": "1",
    "after_completion[type]": "redirect",
    "after_completion[redirect][url]": `${origin}/snip-saas-starter.zip?session={CHECKOUT_SESSION_ID}`,
  }));
  if (!link.data.url) return json({ error: "link_failed", detail: link.data }, 502);
  await env.USERS.put("stripe:starter_link", String(link.data.url));
  return json({ payment_link: link.data.url });
}

async function setupWhitelabelLink(env: Env, origin: string) {
  const post = async (path: string, body: URLSearchParams) => {
    const res = await fetch(`https://api.stripe.com/v1${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  const prod = await post("/products", new URLSearchParams({
    name: "Snip White-label Setup",
    tax_code: "txcd_10103000",
    description: "Branded link shortener + click analytics deployed on your domain. Includes setup and handover.",
  }));
  if (!prod.data.id) return json({ error: "product_failed", detail: prod.data }, 502);
  const price = await post("/prices", new URLSearchParams({
    product: String(prod.data.id),
    currency: "cad",
    unit_amount: "20000",
  }));
  if (!price.data.id) return json({ error: "price_failed", detail: price.data }, 502);
  const link = await post("/payment_links", new URLSearchParams({
    "line_items[0][price]": String(price.data.id),
    "line_items[0][quantity]": "1",
    "after_completion[type]": "redirect",
    "after_completion[redirect][url]": `${origin}/?whitelabel=ordered`,
  }));
  if (!link.data.url) return json({ error: "link_failed", detail: link.data }, 502);
  await env.USERS.put("stripe:whitelabel_link", String(link.data.url));
  return json({ payment_link: link.data.url });
}

// Buyer self-service: verify a past purchase by email → return a signed download token (1h).
async function redownloadStarter(request: Request, env: Env) {
  if (!env.STRIPE_SECRET_KEY) return json({ error: "not_configured" }, 503);
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const rlKey = `rl:redl:${ip}:${Math.floor(Date.now() / 86400000)}`;
  const attempts = parseInt((await env.USERS.get(rlKey)) ?? "0", 10);
  if (attempts >= 10) return json({ error: "rate_limited" }, 429);
  await env.USERS.put(rlKey, String(attempts + 1), { expirationTtl: 90000 });

  let body: { email?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const email = body.email?.toLowerCase();
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return json({ error: "invalid email" }, 400);
  }
  const stripe = async (path: string) => {
    const r = await fetch(`https://api.stripe.com/v1${path}`, {
      headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
    });
    return r.json() as Promise<Record<string, unknown>>;
  };
  const customers = await stripe(`/customers?email=${encodeURIComponent(email)}&limit=5`);
  const list = (customers.data as { id: string }[] | undefined) ?? [];
  let paid = false;
  for (const c of list) {
    const sessions = await stripe(`/checkout/sessions?customer=${c.id}&limit=20`);
    const ss = (sessions.data as { id?: string; payment_status?: string; status?: string }[] | undefined) ?? [];
    for (const s of ss) {
      if (s.payment_status === "paid" && s.id && (await sessionIsStarterPurchase(env, s.id))) { paid = true; break; }
    }
  }
  if (!paid) return json({ error: "no_purchase_found" }, 404);

  const exp = Math.floor(Date.now() / 1000) + 3600;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(env.STRIPE_SECRET_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`redl:${email}:${exp}`));
  const token = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  return json({ download: `${new URL(request.url).origin}/snip-saas-starter.zip?email=${encodeURIComponent(email)}&exp=${exp}&token=${token}` });
}

const STARTER_PRODUCT_NAME = "Cloudflare Workers SaaS Starter";

async function sessionIsStarterPurchase(env: Env, sid: string): Promise<boolean> {
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${sid}?expand[]=line_items.data.price.product`, {
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
  });
  if (!res.ok) return false;
  const s = (await res.json()) as {
    payment_status?: string;
    line_items?: { data?: { price?: { product?: { name?: string } | string } }[] };
  };
  if (s.payment_status !== "paid") return false;
  const items = s.line_items?.data ?? [];
  return items.some((it) => {
    const p = it.price?.product;
    return typeof p === "object" && p !== null && p.name === STARTER_PRODUCT_NAME;
  });
}

async function downloadStarter(request: Request, env: Env, url: URL) {
  const sid = url.searchParams.get("session") ?? "";
  const email = url.searchParams.get("email")?.toLowerCase() ?? "";
  const exp = parseInt(url.searchParams.get("exp") ?? "0", 10);
  const token = url.searchParams.get("token") ?? "";
  if (!env.STRIPE_SECRET_KEY) return Response.redirect(`${url.origin}/starter`, 302);

  // Signed-token path (re-download, valid 1h)
  if (email && exp > Date.now() / 1000 && token) {
    const key = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(env.STRIPE_SECRET_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`redl:${email}:${exp}`));
    const expected = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
    if (safeEq(token, expected)) {
      return env.ASSETS.fetch(new Request(`${url.origin}/snip-saas-starter.zip`, request));
    }
  }
  if (!sid.startsWith("cs_")) {
    return Response.redirect(`${url.origin}/starter`, 302);
  }
  if (!(await sessionIsStarterPurchase(env, sid))) {
    return json({ error: "payment_required", buy: "/starter" }, 402);
  }
  const asset = new Request(`${url.origin}/snip-saas-starter.zip`, request);
  return env.ASSETS.fetch(asset);
}

async function verifyStripeSignature(payload: string, header: string, secret: string): Promise<boolean> {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const ts = parts.t;
  const sig = parts.v1;
  if (!ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - parseInt(ts, 10)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${payload}`));
  const expected = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  return safeEq(expected, sig);
}

async function getWebhookSecret(env: Env): Promise<string | undefined> {
  return env.STRIPE_WEBHOOK_SECRET ?? (await env.USERS.get("stripe:whsec")) ?? undefined;
}

async function stripeWebhook(request: Request, env: Env) {
  const secret = await getWebhookSecret(env);
  if (!secret) return json({ error: "not_configured" }, 503);
  const payload = await request.text();
  const sig = request.headers.get("stripe-signature") ?? "";
  if (!(await verifyStripeSignature(payload, sig, secret))) {
    return json({ error: "bad_signature" }, 400);
  }
  const event = JSON.parse(payload) as {
    id?: string;
    type: string;
    livemode?: boolean;
    data: { object: { id?: string; client_reference_id?: string; customer?: string; subscription?: string; status?: string; payment_status?: string } };
  };
  // Prod: only live, paid events count. Test events ignored unless STRIPE_ALLOW_TEST="1" (local dev).
  if (event.livemode !== true && env.STRIPE_ALLOW_TEST !== "1") {
    return json({ received: true, ignored: "test_event" });
  }
  // Idempotency: each Stripe event processed at most once.
  const eventKey = `stripe:event:${event.id ?? ""}`;
  if (event.id && (await env.USERS.get(eventKey))) {
    return json({ received: true, deduped: true });
  }
  if (event.id) await env.USERS.put(eventKey, "1", { expirationTtl: 2592000 });
  const obj = event.data.object;
  if (event.type === "checkout.session.completed") {
    if (obj.payment_status !== "paid") {
      return json({ received: true, ignored: "not_paid" });
    }
    if (!obj.client_reference_id) {
      const amount = (event.data.object as { amount_total?: number }).amount_total ?? 0;
      const kind = amount >= 20000 ? "whitelabel" : "starter";
      await funnel(env, kind === "whitelabel" ? "whitelabel_sale" : "starter_sale");
      const email = (event.data.object as { customer_details?: { email?: string } }).customer_details?.email;
      if (email) await env.USERS.put(`${kind}:buyer:${email}`, new Date().toISOString());
    } else {
      const key = obj.client_reference_id;
      const user = await env.USERS.get<UserData>(`user:${key}`, "json");
      if (user) {
        user.plan = "pro";
        user.stripeCustomerId = obj.customer;
        await env.USERS.put(`user:${key}`, JSON.stringify(user));
        if (obj.customer) await env.USERS.put(`customer:${obj.customer}`, key);
        await funnel(env, "paid_sale");
      }
    }
  }
  if (event.type === "customer.subscription.deleted" && obj.customer) {
    const key = await env.USERS.get(`customer:${obj.customer}`);
    // fall back to scanning not possible in KV; store reverse index at checkout time via client_reference_id
    if (key) {
      const user = await env.USERS.get<UserData>(`user:${key}`, "json");
      if (user) {
        user.plan = "free";
        await env.USERS.put(`user:${key}`, JSON.stringify(user));
      }
    }
  }
  return json({ received: true });
}

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === "/api/signup" && request.method === "POST") return signup(request, env);
    if (pathname === "/api/demo" && request.method === "POST") return demoLink(request, env, url);
    if (pathname === "/api/expand" && request.method === "GET") return expandUrl(request, env, url);
    if (pathname === "/api/me") return me(request, env);
    if (pathname === "/api/subscribe" && request.method === "POST") return subscribe(request, env);
    if (pathname === "/api/unsubscribe" && request.method === "POST") return unsubscribe(request, env);
    if (pathname === "/api/issue" && request.method === "POST") return reportIssue(request, env);
    if (pathname === "/api/report" && request.method === "POST") return reportAbuse(request, env);
    if (pathname === "/api/recover" && request.method === "POST") return recoverPlan(request, env);
    if (pathname === "/api/redownload" && request.method === "POST") return redownloadStarter(request, env);
    if (pathname === "/api/google-login" && request.method === "POST") return googleLogin(request, env);
    if (pathname === "/api/funnel") return funnelStats(request, env);
    if (pathname === "/api/stats" && request.method === "GET") return publicStats(env);
    if (pathname === "/api/links" && request.method === "POST") return createLink(request, env, url);
    if (pathname === "/api/links" && request.method === "GET") return listLinks(request, env);
    if (pathname === "/api/checkout" && request.method === "POST") return createCheckout(request, env, url);
    if (pathname === "/api/portal" && request.method === "POST") return billingPortal(request, env, url);
    if (pathname === "/api/stripe-webhook" && request.method === "POST") return stripeWebhook(request, env);
    if (pathname === "/api/admin/export" && request.method === "GET") {
      const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
      const rlKey = `rl:admin:${ip}:${Math.floor(Date.now() / 86400000)}`;
      const attempts = parseInt((await env.USERS.get(rlKey)) ?? "0", 10);
      if (attempts >= 20) return json({ error: "rate_limited" }, 429);
      await env.USERS.put(rlKey, String(attempts + 1), { expirationTtl: 90000 });
      const authHdr = request.headers.get("authorization") ?? "";
      const tok = authHdr.startsWith("Bearer ") ? authHdr.slice(7) : "";
      if (!env.ADMIN_TOKEN || !safeEq(tok, env.ADMIN_TOKEN)) return json({ error: "unauthorized" }, 401);
      const out: Record<string, Record<string, unknown>> = {};
      for (const prefix of ["lead:", "email:", "starter:buyer:", "whitelabel:buyer:", "issue:", "abuse-report:"]) {
        const list = await env.USERS.list({ prefix });
        out[prefix] = {};
        for (const k of list.keys) out[prefix][k.name] = await env.USERS.get(k.name);
      }
      return json(out);
    }
    if (pathname.startsWith("/api/admin/setup-") && request.method === "POST") {
      const authHdr = request.headers.get("authorization") ?? "";
      const setupTok = authHdr.startsWith("Bearer ") ? authHdr.slice(7) : "";
      if (!env.ADMIN_TOKEN || !safeEq(setupTok, env.ADMIN_TOKEN)) return json({ error: "unauthorized" }, 401);
      if (pathname === "/api/admin/setup-coupon") {
        if (await env.USERS.get("admin:coupon_done")) return json({ error: "gone" }, 410);
        await env.USERS.put("admin:coupon_done", "1");
        return setupCoupon(env);
      }
      if (pathname === "/api/admin/setup-starter-link") {
        if (await env.USERS.get("admin:starter_done2")) return json({ error: "gone" }, 410);
        await env.USERS.put("admin:starter_done2", "1");
        return setupStarterLink(env, url.origin);
      }
      if (pathname === "/api/admin/setup-whitelabel-link") {
        if (await env.USERS.get("admin:whitelabel_done")) return json({ error: "gone" }, 410);
        await env.USERS.put("admin:whitelabel_done", "1");
        return setupWhitelabelLink(env, url.origin);
      }
      return json({ error: "not found" }, 404);
    }
    if (pathname === "/api/admin/takedown" && request.method === "POST") {
      const authHdr = request.headers.get("authorization") ?? "";
      const tok = authHdr.startsWith("Bearer ") ? authHdr.slice(7) : "";
      if (!env.ADMIN_TOKEN || !safeEq(tok, env.ADMIN_TOKEN)) return json({ error: "unauthorized" }, 401);
      return adminTakedown(request, env);
    }

    if (pathname === "/snip-saas-starter.zip" && request.method === "GET") return downloadStarter(request, env, url);

    const linkMatch = pathname.match(/^\/api\/links\/([a-zA-Z0-9_-]{3,32})$/);
    if (linkMatch) {
      if (request.method === "GET") return linkStats(request, env, linkMatch[1]);
      if (request.method === "DELETE") return deleteLink(request, env, linkMatch[1]);
    }

    const slug = pathname.slice(1);
    if (request.method === "GET" && slug && !RESERVED.has(slug.toLowerCase())) {
      const link = await env.LINKS.get<LinkData>(`link:${slug}`, "json");
      if (link) return redirectToLink(request, env, ctx, slug, link);
      if (await env.LINKS.get(`abuse:${slug}`)) {
        return new Response("This link was disabled for abuse.", { status: 410 });
      }
    }

    return new Response("Not found", { status: 404 });
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    // count only real browser traffic — skip curl/monitors/bots
    const ua = request.headers.get("user-agent") ?? "";
    const isHuman = /mozilla/i.test(ua);
    if (isHuman && request.method === "GET" && (pathname === "/starter" || pathname === "/fr/starter")) {
      ctx.waitUntil(funnel(env, "starter_visit"));
      const src = url.searchParams.get("utm_source")?.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24);
      if (src) ctx.waitUntil(funnel(env, `starter_visit:src:${src}`));
    }
    if (isHuman && request.method === "GET" && (pathname === "/" || pathname === "/fr" || pathname === "/fr/")) {
      ctx.waitUntil(funnel(env, "visit"));
      const src = url.searchParams.get("utm_source")?.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24);
      if (src) ctx.waitUntil(funnel(env, `visit:src:${src}`));
    }
    const res = await route(request, env, ctx);
    if (res.status === 404) return withSec(await env.ASSETS.fetch(request));
    return withSec(res);
  },
} satisfies ExportedHandler<Env>;
