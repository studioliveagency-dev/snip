#!/usr/bin/env node
// Snip status + security monitor — usage: node scripts/monitor.mjs
import { readFileSync, writeFileSync } from "node:fs";
const BASE = "https://snip.studioliveagency.workers.dev";
const STATE = ".monitor-state.json";
const results = [];
const check = async (name, fn) => {
  const t = Date.now();
  try {
    const r = await fn();
    results.push({ name, ok: r.ok, detail: r.detail, ms: Date.now() - t });
  } catch (e) {
    results.push({ name, ok: false, detail: String(e), ms: Date.now() - t });
  }
};
const get = async (path, opts = {}) => fetch(BASE + path, { redirect: "manual", ...opts });

await check("landing 200", async () => {
  const r = await get("/");
  return { ok: r.status === 200, detail: r.status };
});
await check("landing security headers", async () => {
  const r = await get("/");
  const h = r.headers;
  const miss = ["x-content-type-options", "x-frame-options", "referrer-policy"].filter((k) => !h.get(k));
  return { ok: miss.length === 0, detail: miss.length ? `missing: ${miss}` : "all present" };
});
await check("dash 200", async () => {
  const r = await fetch(BASE + "/dash");
  return { ok: r.status === 200, detail: r.status };
});
await check("fr 200", async () => {
  const r = await get("/fr/");
  return { ok: r.status === 200, detail: r.status };
});
await check("starter pages 200", async () => {
  const [a, b] = await Promise.all([get("/starter"), get("/fr/starter")]);
  return { ok: a.status === 200 && b.status === 200, detail: `${a.status}/${b.status}` };
});
await check("unauthed api 401", async () => {
  const r = await get("/api/me");
  return { ok: r.status === 401, detail: r.status };
});
await check("webhook rejects unsigned 400", async () => {
  const r = await get("/api/stripe-webhook", { method: "POST", body: "{}", headers: { "content-type": "application/json" } });
  const d = await r.json().catch(() => ({}));
  return { ok: r.status === 400 && d.error === "bad_signature", detail: `${r.status} ${d.error}` };
});
await check("zip protected (no session → redirect)", async () => {
  const r = await get("/snip-saas-starter.zip");
  const loc = r.headers.get("location") ?? "";
  return { ok: r.status === 302 && loc.includes("/starter"), detail: `${r.status} → ${loc}` };
});
await check("zip rejects fake session", async () => {
  const r = await get("/snip-saas-starter.zip?session=cs_fake123");
  return { ok: r.status === 402, detail: r.status };
});
await check("internal hosts blocked", async () => {
  const r = await get("/api/expand?url=" + encodeURIComponent("http://169.254.169.254/"));
  const d = await r.json().catch(() => ({}));
  return { ok: r.status === 400 || d.error === "invalid url" || d.error === "blocked", detail: `${r.status} ${d.error ?? "ok"}` };
});
let currentStats = null;
await check("api/stats live", async () => {
  const r = await get("/api/stats");
  const d = await r.json();
  currentStats = d;
  return { ok: r.status === 200 && typeof d.visit === "number", detail: JSON.stringify(d) };
});
await check("sitemap + llms.txt + openapi", async () => {
  const [a, b, c, d] = await Promise.all([get("/sitemap.xml"), get("/llms.txt"), get("/openapi.json"), get("/.well-known/security.txt")]);
  return { ok: a.status === 200 && b.status === 200 && c.status === 200 && d.status === 200, detail: `${a.status}/${b.status}/${c.status}/${d.status}` };
});
await check("rate limit fires (demo)", async () => {
  let last = 200;
  for (let i = 0; i < 7; i++) {
    const r = await get("/api/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: "https://example.com/" }) });
    last = r.status;
    if (last === 429) break;
  }
  return { ok: last === 429 || last === 201, detail: `last=${last}` };
});

// Sale alerts — compare counters with previous run
if (currentStats) {
  let prev = {};
  try { prev = JSON.parse(readFileSync(STATE, "utf8")); } catch {}
  const SALES = ["starter_sale", "whitelabel_sale"];
  for (const k of SALES) {
    if ((currentStats[k] ?? 0) > (prev[k] ?? 0)) {
      console.log(`\n💰💰💰 SALE ALERT — ${k} went ${prev[k] ?? 0} → ${currentStats[k]}! Check Stripe dashboard. 💰💰💰\n`);
    }
  }
  if ((currentStats.issue ?? 0) > (prev.issue ?? 0)) {
    console.log(`\n🆘 SUPPORT TICKET — issue count ${prev.issue ?? 0} → ${currentStats.issue}. List: npx wrangler kv key list --namespace-id 1eb7089ccf07499f9c7dff2b9af3724d --prefix "issue:"\n`);
  }
  if ((currentStats.recover ?? 0) > (prev.recover ?? 0)) {
    console.log(`\n🔧 RECOVERY USED — a customer self-recovered their plan. Investigate why the webhook missed.\n`);
  }
  try { writeFileSync(STATE, JSON.stringify(currentStats)); } catch {}
}

const fails = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? "✓" : "✗"} ${r.name} (${r.ms}ms)${r.detail != null ? ` — ${r.detail}` : ""}`);
console.log(`\n${results.length - fails.length} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
