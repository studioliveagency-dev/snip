// Branche CLOSING : scanne l'inbox, détecte les réponses des prospects,
// qualifie HOT/WARM/COLD, met à jour prospects.csv, alerte l'owner.
// Réponse auto uniquement pour WARM (qualification) — HOT → alerte immédiate à l'humain.
// Usage: node scripts/reply-handler.mjs [--reply]   (dry-run par défaut)
// Cron : */30 * * * *
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const CSV = "sell/prospects.csv", STATE = "sell/.reply-state.json";
const gmail = (...a) => execFileSync("node", ["scripts/gmail.mjs", ...a], { encoding: "utf8" });
const seen = new Set(JSON.parse(load(STATE) || "[]"));
const send = process.argv.includes("--reply");
const notifyOwner = (subj, body) => {
  writeFileSync("/tmp/rh.txt", body);
  gmail("send", "studioliveagency@gmail.com", subj, "/tmp/rh.txt");
};

const lines = readFileSync(CSV, "utf8").trim().split("\n");
const header = lines[0];
const rows = lines.slice(1).map((l) => l.split(","));
const stIdx = rows[0].length - 3;

const HOT = /\b(buy|price|interested|let'?s talk|call|demo|deal|combien|intéress|prix|acheter|devis|onboard)\b/i;
const COLD = /\b(not interested|unsubscribe|stop|remove|pas intéress|no thanks|non merci)\b/i;

let changed = false;
for (const r of rows) {
  const email = r[1], st = r[stIdx];
  if (st !== "envoye" && st !== "relance") continue;
  let res;
  try { res = gmail("search", `from:${email} newer_than:7d`); } catch { continue; }
  const uids = res.split("\n").map((l) => l.split("\t")[0]).filter((u) => /^\d+$/.test(u) && !seen.has(u));
  if (!uids.length) continue;
  const msg = gmail("read", uids[0]);
  seen.add(uids[0]);

  const score = COLD.test(msg) ? "COLD" : HOT.test(msg) ? "HOT" : "WARM";
  console.log(`→ ${email} : réponse ${score} (uid ${uids[0]})`);

  if (score === "COLD") { r[stIdx] = "desabonne"; changed = true; continue; }
  r[stIdx] = "repondu"; r[r.length - 1] = new Date().toISOString().slice(0, 10); changed = true;

  if (score === "HOT") {
    notifyOwner(`🔥 RÉPONSE HOT — ${email}`,
      `${r[0]} (${r[3]}) a répondu chaud ! À traiter en priorité.\n\n${msg.slice(0, 1500)}\n\n—\nLien offre : https://snip.studioliveagency.workers.dev/starter`);
    console.log("  🔥 alerte owner envoyée — réponse humaine recommandée");
  } else if (send) {
    const body = `Hi ${r[0] || "there"},\n\nThanks for getting back! Happy to answer any questions.\n\nQuick recap: the MIT starter ($49) is self-serve — code, Stripe billing, auth, analytics on Cloudflare Workers. The white-label ($200) means I deploy it on your domain with your branding and your Stripe, done in a day.\n\nStarter: https://snip.studioliveagency.workers.dev/starter\nCode: https://github.com/studioliveagency-dev/snip\n\nWhat would help you decide?\n\nChristophe`;
    writeFileSync("/tmp/rh-reply.txt", body);
    gmail("reply", uids[0], "/tmp/rh-reply.txt");
    console.log("  ↩ réponse WARM auto envoyée");
    notifyOwner(`💬 Réponse WARM — ${email} (répondu auto)`, msg.slice(0, 1200));
  } else console.log("  (dry-run : pas de réponse auto)");
}

if (changed) writeFileSync(CSV, [header, ...rows.map((r) => r.join(","))].join("\n") + "\n");
writeFileSync(STATE, JSON.stringify([...seen]));
console.log("done —", changed ? "CSV mis à jour" : "aucune réponse nouvelle");
function load(f) { return existsSync(f) ? readFileSync(f, "utf8") : ""; }
