// Relance J+3 les prospects 'envoye' sans réponse. Idempotent : statut passe à 'relance', jamais relancé 2x.
// Usage:
//   node scripts/follow-up.mjs            → dry-run
//   node scripts/follow-up.mjs --send     → envoi réel
//   node scripts/follow-up.mjs --days=5   → seuil relance (défaut 3 jours)
import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const CSV = "sell/prospects.csv";
const LOG = "sell/sent.log";
const SEND = process.argv.includes("--send");
const DAYS = Number(process.argv.find((a) => a.startsWith("--days="))?.split("=")[1] ?? 3);

const load = (f) => readFileSync(f, "utf8");
function parseCSV(text) {
  const [header, ...lines] = text.trim().split("\n");
  const keys = header.split(",");
  const core = ["nom", "email", "type", "produit", "url", "statut", "date_envoi", "date_reponse", "source_type", "source_url"];
  return lines.filter(Boolean).map((l) => {
    const parts = l.split(",");
    const row = {};
    // angle peut contenir des virgules : on extrait les colonnes fixes par position
    const idx = {};
    keys.forEach((k, i) => (idx[k] = i));
    core.forEach((k) => (row[k] = parts[idx[k]] ?? ""));
    row.angle = parts.slice(idx.url + 1, idx.statut).join(",");
    return row;
  });
}
const toCSV = (rows) => {
  const keys = ["nom", "email", "type", "produit", "url", "angle", "statut", "date_envoi", "date_reponse", "source_type", "source_url"];
  return keys.join(",") + "\n" + rows.map((r) => keys.map((k) => r[k] ?? "").join(",")).join("\n") + "\n";
};

const FOLLOWUP_BODY = (p) => `Hi ${p.nom.split(" ")[0]},

Bumping this once in case it slipped — $200 white-label deploy of a complete Workers SaaS on your client's domain, Stripe billing included.

If it's not a fit, one word back and I won't bother you again.

Christophe — Studio Live Agency, Québec
Reply "stop" to opt out.`;

function hasReply(email) {
  try {
    const out = execFileSync("node", ["scripts/gmail.mjs", "search", email], { encoding: "utf8" });
    return out.split("\n").some((l) => l.includes(email));
  } catch { return false; }
}

const rows = parseCSV(load(CSV));
const now = Date.now();
const due = rows.filter((r) => {
  if (r.statut !== "envoye" || !r.date_envoi || !r.email) return false;
  const age = (now - new Date(r.date_envoi).getTime()) / 86400000;
  return age >= DAYS;
});

console.log(`${SEND ? "SEND" : "DRY-RUN"} — ${due.length} relance(s) à faire (seuil ${DAYS}j)`);
for (const p of due) {
  if (SEND && hasReply(p.email)) {
    p.statut = "repondu"; p.date_reponse = new Date().toISOString();
    appendFileSync(LOG, `${new Date().toISOString()} REPLY detected ${p.email}\n`);
    console.log(`\n=== ${p.email} → RÉPONDU (skip relance) ===`);
    continue;
  }
  const subject = `Re: quick question`;
  const body = FOLLOWUP_BODY(p);
  console.log(`\n=== ${p.email} (envoyé ${p.date_envoi.slice(0, 10)}) ===\n${body}\n`);
  if (SEND) {
    writeFileSync("/tmp/snip-followup.txt", body);
    execFileSync("node", ["scripts/gmail.mjs", "send", p.email, subject, "/tmp/snip-followup.txt"], { stdio: "inherit" });
    p.statut = "relance"; p.date_reponse = "";
    appendFileSync(LOG, `${new Date().toISOString()} followup ${p.email}\n`);
  }
}
if (SEND) writeFileSync(CSV, toCSV(rows));
console.log(SEND ? "Relances envoyées." : "Rien envoyé — --send pour exécuter.");
