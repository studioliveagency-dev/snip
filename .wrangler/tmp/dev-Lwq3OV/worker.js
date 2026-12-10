var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/worker.ts
var RESERVED = /* @__PURE__ */ new Set(["api", "dash", "dashboard", "favicon.ico", "robots.txt"]);
var SLUG_RE = /^[a-zA-Z0-9_-]{3,32}$/;
var json = /* @__PURE__ */ __name((data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json" }
}), "json");
var rand = /* @__PURE__ */ __name((len) => {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}, "rand");
async function getUser(request, env) {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const key = auth.slice(7);
  const data = await env.USERS.get(`user:${key}`, "json");
  return data ? { key, data } : null;
}
__name(getUser, "getUser");
function isValidUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}
__name(isValidUrl, "isValidUrl");
async function createLink(request, env, url) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body.url || !isValidUrl(body.url)) return json({ error: "invalid url" }, 400);
  const limit = parseInt(user.data.plan === "pro" ? env.PRO_LINK_LIMIT : env.FREE_LINK_LIMIT, 10);
  const count = parseInt(await env.USERS.get(`count:${user.key}`) ?? "0", 10);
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
  const link = { url: body.url, owner: user.key, created: (/* @__PURE__ */ new Date()).toISOString() };
  await env.LINKS.put(`link:${slug}`, JSON.stringify(link));
  await env.USERS.put(`count:${user.key}`, String(count + 1));
  const owned = await env.USERS.get(`links:${user.key}`, "json") ?? [];
  owned.push(slug);
  await env.USERS.put(`links:${user.key}`, JSON.stringify(owned));
  return json({ slug, short: `${url.origin}/${slug}`, url: body.url }, 201);
}
__name(createLink, "createLink");
async function listLinks(request, env) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  const slugs = await env.USERS.get(`links:${user.key}`, "json") ?? [];
  const links = await Promise.all(
    slugs.map(async (slug) => {
      const link = await env.LINKS.get(`link:${slug}`, "json");
      return link ? { slug, url: link.url, created: link.created } : null;
    })
  );
  return json({ plan: user.data.plan, links: links.filter(Boolean) });
}
__name(listLinks, "listLinks");
async function deleteLink(request, env, slug) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  const link = await env.LINKS.get(`link:${slug}`, "json");
  if (!link || link.owner !== user.key) return json({ error: "not_found" }, 404);
  await env.LINKS.delete(`link:${slug}`);
  const owned = (await env.USERS.get(`links:${user.key}`, "json") ?? []).filter((s) => s !== slug);
  await env.USERS.put(`links:${user.key}`, JSON.stringify(owned));
  const count = parseInt(await env.USERS.get(`count:${user.key}`) ?? "1", 10);
  await env.USERS.put(`count:${user.key}`, String(Math.max(0, count - 1)));
  return json({ ok: true });
}
__name(deleteLink, "deleteLink");
async function signup(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)) {
    return json({ error: "invalid email" }, 400);
  }
  const existing = await env.USERS.get(`email:${body.email}`);
  if (existing) return json({ error: "email_taken" }, 409);
  const apiKey = `snip_${rand(32)}`;
  const user = { email: body.email, plan: "free", created: (/* @__PURE__ */ new Date()).toISOString() };
  await env.USERS.put(`user:${apiKey}`, JSON.stringify(user));
  await env.USERS.put(`email:${body.email}`, apiKey);
  return json({ api_key: apiKey, plan: "free" }, 201);
}
__name(signup, "signup");
async function me(request, env) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  const count = parseInt(await env.USERS.get(`count:${user.key}`) ?? "0", 10);
  const limit = parseInt(user.data.plan === "pro" ? env.PRO_LINK_LIMIT : env.FREE_LINK_LIMIT, 10);
  return json({ email: user.data.email, plan: user.data.plan, links_used: count, links_limit: limit });
}
__name(me, "me");
async function linkStats(request, env, slug) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  const link = await env.LINKS.get(`link:${slug}`, "json");
  if (!link || link.owner !== user.key) return json({ error: "not_found" }, 404);
  const clicks = parseInt(await env.LINKS.get(`count:${slug}`) ?? "0", 10);
  return json({ slug, url: link.url, clicks });
}
__name(linkStats, "linkStats");
function redirectToLink(request, env, ctx, slug, link) {
  ctx.waitUntil(
    (async () => {
      const raw = await env.LINKS.get(`count:${slug}`);
      const count = parseInt(raw ?? "0", 10) + 1;
      await env.LINKS.put(`count:${slug}`, String(count));
    })()
  );
  try {
    env.CLICKS.writeDataPoint({
      blobs: [slug, link.url, request.headers.get("referer") ?? "", request.headers.get("user-agent") ?? ""],
      doubles: [Date.now()],
      indexes: [slug]
    });
  } catch {
  }
  return Response.redirect(link.url, 302);
}
__name(redirectToLink, "redirectToLink");
async function createCheckout(request, env, origin) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "unauthorized" }, 401);
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_PRICE_ID) {
    return json({ error: "billing_not_configured" }, 503);
  }
  const body = new URLSearchParams({
    mode: "subscription",
    "line_items[0][price]": env.STRIPE_PRICE_ID,
    "line_items[0][quantity]": "1",
    customer_email: user.data.email,
    client_reference_id: user.key,
    success_url: `${origin}/dash?upgraded=1`,
    cancel_url: `${origin}/dash`
  });
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "content-type": "application/x-www-form-urlencoded"
    },
    body
  });
  const session = await res.json();
  if (!res.ok || !session.url) return json({ error: session.error?.message ?? "stripe_error" }, 502);
  return json({ checkout_url: session.url });
}
__name(createCheckout, "createCheckout");
async function verifyStripeSignature(payload, header, secret) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2)));
  const ts = parts.t;
  const sig = parts.v1;
  if (!ts || !sig) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${payload}`));
  const expected = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  return expected === sig;
}
__name(verifyStripeSignature, "verifyStripeSignature");
async function stripeWebhook(request, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) return json({ error: "not_configured" }, 503);
  const payload = await request.text();
  const sig = request.headers.get("stripe-signature") ?? "";
  if (!await verifyStripeSignature(payload, sig, env.STRIPE_WEBHOOK_SECRET)) {
    return json({ error: "bad_signature" }, 400);
  }
  const event = JSON.parse(payload);
  const obj = event.data.object;
  if (event.type === "checkout.session.completed" && obj.client_reference_id) {
    const key = obj.client_reference_id;
    const user = await env.USERS.get(`user:${key}`, "json");
    if (user) {
      user.plan = "pro";
      user.stripeCustomerId = obj.customer;
      await env.USERS.put(`user:${key}`, JSON.stringify(user));
      if (obj.customer) await env.USERS.put(`customer:${obj.customer}`, key);
    }
  }
  if (event.type === "customer.subscription.deleted" && obj.customer) {
    const key = await env.USERS.get(`customer:${obj.customer}`);
    if (key) {
      const user = await env.USERS.get(`user:${key}`, "json");
      if (user) {
        user.plan = "free";
        await env.USERS.put(`user:${key}`, JSON.stringify(user));
      }
    }
  }
  return json({ received: true });
}
__name(stripeWebhook, "stripeWebhook");
var worker_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (pathname === "/api/signup" && request.method === "POST") return signup(request, env);
    if (pathname === "/api/me") return me(request, env);
    if (pathname === "/api/links" && request.method === "POST") return createLink(request, env, url);
    if (pathname === "/api/links" && request.method === "GET") return listLinks(request, env);
    if (pathname === "/api/checkout" && request.method === "POST") return createCheckout(request, env, url.origin);
    if (pathname === "/api/stripe-webhook" && request.method === "POST") return stripeWebhook(request, env);
    const linkMatch = pathname.match(/^\/api\/links\/([a-zA-Z0-9_-]{3,32})$/);
    if (linkMatch) {
      if (request.method === "GET") return linkStats(request, env, linkMatch[1]);
      if (request.method === "DELETE") return deleteLink(request, env, linkMatch[1]);
    }
    const slug = pathname.slice(1);
    if (request.method === "GET" && slug && !RESERVED.has(slug.toLowerCase())) {
      const link = await env.LINKS.get(`link:${slug}`, "json");
      if (link) return redirectToLink(request, env, ctx, slug, link);
    }
    return new Response("Not found", { status: 404 });
  }
};

// node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-OaIa8e/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-OaIa8e/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=worker.js.map
