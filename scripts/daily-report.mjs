// Rapport quotidien 9h : résumé envois/réponses/ventes + état sale-watch → email au compte.
// Usage: node scripts/daily-report.mjs   (cron : 0 9 * * *)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync, execSync } from "node:child_process";

const load = (f) => (existsSync(f) ? readFileSync(f, "utf8") : "");
const stats = await (await fetch("https://snip.studioliveagency.workers.dev/api/stats")).json().catch(() => ({}));
const rows = load("sell/prospects.csv").trim().split("\n").slice(1).filter(Boolean).map((l) => l.split(","));
const sent = rows.filter((r) => ["envoye", "relance", "repondu"].includes(r[r.length - 3])).length;
const replied = rows.filter((r) => r[r.length - 3] === "repondu").length;
const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const sentYesterday = load("sell/sent.log").split("\n").filter((l) => l.startsWith(yesterday)).length;
let svc = "unknown";
try { svc = execSync("systemctl --user is-active sale-watch.service", { encoding: "utf8" }).trim(); } catch { svc = "down"; }

const body = [
  `Rapport Snip — ${new Date().toISOString().slice(0, 16)}`,
  ``,
  `Ventes : starter ${stats.starter_sale ?? 0} / white-label ${stats.whitelabel_sale ?? 0}`,
  `Trafic : ${stats.visit ?? "-"} visites, ${stats.starter_visit ?? "-"} vues /starter, ${stats.checkout ?? "-"} checkouts`,
  ``,
  `Emails envoyés hier : ${sentYesterday} (cumul ${sent})`,
  `Réponses : ${replied} (${sent ? Math.round(replied / sent * 100) : 0}%)`,
  `sale-watch : ${svc}`,
  svc === "active" ? "" : "⚠️ LE WATCHER EST DOWN — vérifier systemctl --user status sale-watch",
].join("\n");

writeFileSync("/tmp/snip-daily.txt", body);
execFileSync("node", ["scripts/gmail.mjs", "send", "studioliveagency@gmail.com",
  `Snip — rapport quotidien ${new Date().toISOString().slice(0, 10)}`, "/tmp/snip-daily.txt"]);
console.log("daily report sent");
