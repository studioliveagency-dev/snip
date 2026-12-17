// Surveille /api/stats et envoie un email via Gmail dès qu'une métrique de vente bouge.
// Usage: node scripts/sale-watch.mjs          → un check
//        node scripts/sale-watch.mjs --loop   → boucle toutes les 10 min
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";

const STATS = "https://snip.studioliveagency.workers.dev/api/stats";
const STATE = "sell/.sale-state.json";
const WATCHED = ["starter_sale", "whitelabel_sale", "lead", "issue", "checkout"];
const LOOP = process.argv.includes("--loop");
const INTERVAL = 10 * 60 * 1000;

async function check() {
  const stats = await (await fetch(STATS)).json();
  const prev = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
  writeFileSync(STATE, JSON.stringify(stats, null, 1));

  const changes = WATCHED.filter((k) => (stats[k] ?? 0) !== (prev[k] ?? 0));
  if (!changes.length) return console.log(new Date().toISOString(), "no sale change", JSON.stringify(stats));

  const lines = changes.map((k) => `  ${k}: ${prev[k] ?? 0} → ${stats[k]}`).join("\n");
  const subj = stats.starter_sale || stats.whitelabel_sale ? "💰 VENTE SNIP !" : "Snip — changement funnel";
  const body = `Métriques modifiées :\n${lines}\n\nStats complètes :\n${JSON.stringify(stats, null, 1)}\n`;
  execSync(`node scripts/gmail.mjs send studioliveagency@gmail.com "${subj}" "${body.replace(/"/g, '\\"').replace(/\n/g, " ")}"`);
  console.log(new Date().toISOString(), "EMAIL SENT:", subj, lines);
}

if (LOOP) {
  console.log("sale-watch loop started (10 min)");
  for (;;) { try { await check(); } catch (e) { console.log("err", e.message); } await new Promise((r) => setTimeout(r, INTERVAL)); }
} else {
  await check();
}
