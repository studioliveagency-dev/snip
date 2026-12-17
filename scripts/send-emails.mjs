// Envoi cold-email personnalisé. DRY-RUN par défaut — aucun email réel sans --send.
// Usage:
//   node scripts/send-emails.mjs            → dry-run (montre ce qui partirait)
//   node scripts/send-emails.mjs --send     → envoi réel (max 10/jour, 50 total)
//   node scripts/send-emails.mjs --send --limit=3
import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const CSV = "sell/prospects.csv";
const LOG = "sell/sent.log";
const SEND = process.argv.includes("--send");
const LIMIT = Number(process.argv.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? 10);
const DAILY_MAX = 10, TOTAL_MAX = 50;

const VARIANT = { dev: "sell/outbox/variant-a.md", agence: "sell/outbox/variant-b.md", mixte: "sell/outbox/variant-c.md" };
const load = (f) => readFileSync(f, "utf8");

function parseCSV(text) {
  const [header, ...lines] = text.trim().split("\n");
  const keys = header.split(",");
  return lines.filter(Boolean).map((l) => {
    // CSV simple — les angles peuvent contenir des virgules, on split sur les 6 premières colonnes puis le reste
    const parts = l.split(",");
    const row = {};
    keys.forEach((k, i) => (row[k] = parts[i] ?? ""));
    row.angle = parts.slice(5, parts.length - 3).join(",");
    row.statut = parts[parts.length - 3];
    row.date_envoi = parts[parts.length - 2];
    row.date_reponse = parts[parts.length - 1];
    return row;
  });
}
function toCSV(rows) {
  const keys = ["nom", "email", "type", "produit", "url", "angle", "statut", "date_envoi", "date_reponse"];
  return keys.join(",") + "\n" + rows.map((r) => keys.map((k) => r[k] ?? "").join(",")).join("\n") + "\n";
}
const personalize = (tpl, p) =>
  tpl.replaceAll("[nom]", p.nom.split(" ")[0]).replaceAll("[produit]", p.produit).replaceAll("[angle]", p.angle);

const rows = parseCSV(load(CSV));
const today = new Date().toISOString().slice(0, 10);
const sentToday = existsSync(LOG) ? load(LOG).split("\n").filter((l) => l.startsWith(today)).length : 0;
const sentTotal = existsSync(LOG) ? load(LOG).split("\n").filter((l) => l.includes("sent")).length : 0;
const quota = Math.min(LIMIT, DAILY_MAX - sentToday, TOTAL_MAX - sentTotal);

if (quota <= 0) { console.log(`Quota atteint (jour:${sentToday}/${DAILY_MAX} total:${sentTotal}/${TOTAL_MAX})`); process.exit(0); }

const queue = rows.filter((r) => r.statut === "prospect" && r.email).slice(0, quota);
console.log(`${SEND ? "SEND" : "DRY-RUN"} — ${queue.length} email(s) (quota jour ${quota})`);

for (const p of queue) {
  const variant = VARIANT[p.type] ?? VARIANT.mixte;
  const tpl = load(variant);
  const [subjLine, ...bodyLines] = tpl.split("\n");
  const subject = personalize(subjLine.replace(/^Subject:\s*/, ""), p);
  const body = personalize(bodyLines.join("\n").trim(), p);
  console.log(`\n=== ${p.email} (${p.type}, ${variant.split("/").pop()}) ===\nSubject: ${subject}\n${body}\n`);
  if (SEND) {
    writeFileSync("/tmp/snip-email.txt", body);
    execFileSync("node", ["scripts/gmail.mjs", "send", p.email, subject, "/tmp/snip-email.txt"], { stdio: "inherit" });
    p.statut = "envoye"; p.date_envoi = new Date().toISOString();
    appendFileSync(LOG, `${new Date().toISOString()} sent ${p.email} ${variant.split("/").pop()}\n`);
  }
}
if (SEND) writeFileSync(CSV, toCSV(rows));
console.log(SEND ? `\n${queue.length} envoyés.` : "\nDry-run terminé — rien envoyé. --send pour exécuter.");
