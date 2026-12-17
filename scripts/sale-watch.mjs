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

  // 新买家 → 自动发交付邮件（白标按买家邮箱语言选模板，默认英文）
  if ((stats.whitelabel_sale ?? 0) > (prev.whitelabel_sale ?? 0) || (stats.starter_sale ?? 0) > (prev.starter_sale ?? 0)) {
    try {
      const token = process.env.SNIP_ADMIN_TOKEN
        ?? (existsSync("COMPTES.md") ? readFileSync("COMPTES.md", "utf8").match(/ADMIN_TOKEN=(\S+)/)?.[1] : null);
      const exp = await (await fetch("https://snip.studioliveagency.workers.dev/api/admin/export", {
        headers: { authorization: `Bearer ${token}` },
      })).json();
      const buyers = [
        ...Object.keys(exp["whitelabel:buyer:"] || {}).map((k) => ({ email: k.replace("whitelabel:buyer:", ""), kind: "whitelabel" })),
        ...Object.keys(exp["starter:buyer:"] || {}).map((k) => ({ email: k.replace("starter:buyer:", ""), kind: "starter" })),
      ];
      const deliveredFile = "sell/.delivered.json";
      const delivered = existsSync(deliveredFile) ? JSON.parse(readFileSync(deliveredFile, "utf8")) : [];
      for (const b of buyers) {
        const key = b.kind + ":" + b.email;
        if (delivered.includes(key) || !b.email.includes("@")) continue;
        delivered.push(key);
        const tpl = readFileSync(b.email.match(/[\u4e00-\u9fff]/) ? "sell/outbox/delivery-whitelabel-fr.md" : "sell/outbox/delivery-whitelabel-en.md", "utf8");
        const [s, ...bl] = tpl.split("\n");
        writeFileSync("/tmp/snip-delivery.txt", bl.join("\n").trim().replaceAll("[nom]", b.email.split("@")[0]).replaceAll("[Prénom]", b.email.split("@")[0]).replaceAll("[First name]", b.email.split("@")[0]));
        execSync(`node scripts/gmail.mjs send ${b.email} "${s.replace(/^Subject:\s*/, "")}" /tmp/snip-delivery.txt`);
        console.log(new Date().toISOString(), "DELIVERY SENT ->", b.email);
      }
      writeFileSync(deliveredFile, JSON.stringify(delivered));
    } catch (e) { console.log("delivery err", e.message); }
  }
}

if (LOOP) {
  console.log("sale-watch loop started (10 min)");
  for (;;) { try { await check(); } catch (e) { console.log("err", e.message); } await new Promise((r) => setTimeout(r, INTERVAL)); }
} else {
  await check();
}
