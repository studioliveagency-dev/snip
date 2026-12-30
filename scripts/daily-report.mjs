// Rapport quotidien 9h : résumé envois/réponses/ventes + état sale-watch → email au compte.
// Usage: node scripts/daily-report.mjs   (cron : 0 9 * * *)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync, execSync } from "node:child_process";

const load = (f) => (existsSync(f) ? readFileSync(f, "utf8") : "");
const stats = await (await fetch("https://snip.studioliveagency.workers.dev/api/stats")).json().catch(() => ({}));
// Comptes de test/bot connus à exclure des métriques de conversion (configurable)
const TEST_PATTERNS = [/^smoke-.*@test\.dev$/i, /^funnel-.*@test\.dev$/i, /^lt-.*@test\.dev$/i, /^prod@check\.com$/i, /@agentmail\.to$/i];
const isTestAccount = (email) => TEST_PATTERNS.some((p) => p.test(email));
const csv = load("sell/prospects.csv").trim().split("\n");
const header = csv[0]?.split(",") ?? [];
const statutIdx = header.indexOf("statut") >= 0 ? header.indexOf("statut") : -3;
const rows = csv.slice(1).filter(Boolean).map((l) => l.split(","));
const sent = rows.filter((r) => ["envoye", "relance", "repondu"].includes(r[statutIdx])).length;
const replied = rows.filter((r) => r[statutIdx] === "repondu").length;
const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const sentYesterday = load("sell/sent.log").split("\n").filter((l) => l.startsWith(yesterday)).length;
let realSignups = "?";
try {
  const exp = await (await fetch("https://snip.studioliveagency.workers.dev/api/admin/export", {
    headers: { authorization: `Bearer ${process.env.SNIP_ADMIN_TOKEN}` },
  })).json();
  const emailMap = exp["email:"] ?? {};
  const all = Object.keys(emailMap).filter((k) => k.startsWith("email:"));
  realSignups = all.filter((k) => !isTestAccount(k.slice(6))).length;
} catch { /* token absent ou export indispo — on garde "?" */ }
let svc = "unknown";
try { svc = execSync("systemctl --user is-active sale-watch.service", { encoding: "utf8" }).trim(); } catch { svc = "down"; }

const body = [
  `Rapport Snip — ${new Date().toISOString().slice(0, 16)}`,
  ``,
  `Ventes réelles (paid_sale) : ${stats.paid_sale ?? 0} — starter ${stats.starter_sale ?? 0} / white-label ${stats.whitelabel_sale ?? 0}`,
  `Trafic : ${stats.visit ?? "-"} visites, ${stats.starter_visit ?? "-"} vues /starter, ${stats.checkouts_started ?? "-"} checkouts démarrés (intentions, pas des ventes)`,
  `Signups réels (hors tests/bots) : ${realSignups} / ${stats.signup ?? "-"} bruts`,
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
