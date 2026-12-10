// Smoke test end-to-end contre la prod (ou une URL passée en arg)
// Usage: node scripts/smoke.mjs [baseUrl]
const base = process.argv[2] ?? "https://snip.studioliveagency.workers.dev";
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : fail++; console.log(`${cond ? "✓" : "✗ FAIL"} ${name}`); };

const email = `smoke-${Date.now()}@test.dev`;
const r1 = await fetch(`${base}/api/signup`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ email }),
});
const s1 = await r1.json();
ok("signup returns api key", r1.ok && !!s1.api_key);
const auth = { authorization: `Bearer ${s1.api_key}`, "content-type": "application/json" };

const r2 = await fetch(`${base}/api/links`, {
  method: "POST", headers: auth,
  body: JSON.stringify({ url: "https://example.com/smoke" }),
});
const s2 = await r2.json();
ok("create link", r2.ok && !!s2.slug);

const r3 = await fetch(`${base}/${s2.slug}`, { redirect: "manual" });
ok("redirect 302 → example.com", r3.status === 302 && r3.headers.get("location") === "https://example.com/smoke");

await new Promise((r) => setTimeout(r, 500));
const r4 = await fetch(`${base}/api/links/${s2.slug}`, { headers: auth });
const s4 = await r4.json();
ok("click counted", r4.ok && s4.clicks >= 1);

const r5 = await fetch(`${base}/api/links`, {
  method: "POST", headers: auth,
  body: JSON.stringify({ url: "javascript:alert(1)" }),
});
ok("rejects non-http url", r5.status === 400);

const r6 = await fetch(`${base}/api/links`, {
  method: "POST", headers: auth,
  body: JSON.stringify({ url: "http://localhost/evil" }),
});
ok("rejects localhost", r6.status === 400);

const r7 = await fetch(`${base}/api/links`, { headers: auth });
ok("list links", r7.ok && Array.isArray((await r7.json()).links));

const r8 = await fetch(`${base}/api/links/${s2.slug}`, { method: "DELETE", headers: auth });
ok("delete link", r8.ok);

const r9 = await fetch(`${base}/api/me`, { headers: auth });
ok("me endpoint", r9.ok);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
