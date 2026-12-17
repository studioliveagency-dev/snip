// Régénère sell/dashboard.html : emails envoyés, réponses, ventes, relances à venir.
// Usage: node scripts/dashboard.mjs   (appelé par cron toutes les 10 min + après envois)
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const CSV = "sell/prospects.csv", LOG = "sell/sent.log", OUT = "sell/dashboard.html";
const load = (f) => (existsSync(f) ? readFileSync(f, "utf8") : "");
const stats = await (await fetch("https://snip.studioliveagency.workers.dev/api/stats")).json().catch(() => ({}));

const rows = load(CSV).trim().split("\n").slice(1).filter(Boolean).map((l) => {
  const p = l.split(",");
  return { nom: p[0], email: p[1], type: p[2], statut: p[p.length - 3], date_envoi: p[p.length - 2], date_reponse: p[p.length - 1] };
});
const sent = rows.filter((r) => ["envoye", "relance", "repondu"].includes(r.statut));
const replied = rows.filter((r) => r.statut === "repondu");
const pending = rows.filter((r) => r.statut === "envoye" && (Date.now() - new Date(r.date_envoi)) / 86400000 >= 3);
const log = load(LOG).trim().split("\n").filter(Boolean).slice(-15).reverse();
const svc = existsSync("/tmp/x") ? "" : ""; // statut lu via env ci-dessous si dispo
const sales = (stats.starter_sale ?? 0) + (stats.whitelabel_sale ?? 0);
const badge = (s) => ({ envoye: "#3b82f6", relance: "#eab308", repondu: "#22c55e", prospect: "#555" }[s] || "#555");

const trs = rows.map((r) => `<tr>
<td>${r.nom}</td><td>${r.email}</td><td>${r.type}</td>
<td><span class="b" style="background:${badge(r.statut)}">${r.statut}</span></td>
<td>${(r.date_envoi || "").slice(0, 10)}</td><td>${(r.date_reponse || "").slice(0, 10)}</td></tr>`).join("\n");

writeFileSync(OUT, `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta http-equiv="refresh" content="120">
<title>Snip — Pipeline ventes</title><style>
body{font-family:Inter,system-ui,sans-serif;background:#0a0a0c;color:#f4f4f5;margin:0;padding:24px}
h1{font-size:20px}h2{font-size:14px;color:#8e8e96;margin:22px 0 8px;text-transform:uppercase;letter-spacing:1px}
.cards{display:flex;gap:12px;flex-wrap:wrap}.card{background:#111114;border:1px solid #232329;border-radius:10px;padding:14px 20px;min-width:120px}
.card b{font-size:26px;display:block}.card span{color:#8e8e96;font-size:12px}
table{width:100%;border-collapse:collapse;font-size:13px}th{text-align:left;color:#8e8e96;font-weight:500;padding:6px 8px;border-bottom:1px solid #232329}
td{padding:6px 8px;border-bottom:1px solid #1a1a1e}.b{color:#000;padding:2px 8px;border-radius:8px;font-size:11px;font-weight:700}
.log{font-family:monospace;font-size:11px;color:#8e8e96;white-space:pre-wrap}</style></head><body>
<h1>Snip — pipeline de vente</h1>
<div class="cards">
<div class="card"><b>${sent.length}</b><span>emails envoyés</span></div>
<div class="card"><b>${replied.length}</b><span>réponses (${sent.length ? Math.round(replied.length / sent.length * 100) : 0}%)</span></div>
<div class="card"><b>${pending.length}</b><span>relances dues (J+3)</span></div>
<div class="card"><b style="color:#22c55e">${sales}</b><span>ventes (starter ${stats.starter_sale ?? 0} / WL ${stats.whitelabel_sale ?? 0})</span></div>
<div class="card"><b>${stats.visit ?? "-"}</b><span>visites site</span></div>
<div class="card"><b>${stats.starter_visit ?? "-"}</b><span>visites /starter</span></div>
</div>
<h2>Prospects (${rows.length})</h2>
<table><tr><th>Nom</th><th>Email</th><th>Type</th><th>Statut</th><th>Envoyé</th><th>Réponse</th></tr>${trs}</table>
<h2>Journal d'envoi</h2><div class="log">${log.join("\n") || "—"}</div>
<p style="color:#555;font-size:11px;margin-top:20px">Régénéré ${new Date().toISOString()} — auto-refresh 2 min.</p>
</body></html>`);
console.log("dashboard.html régénéré —", sent.length, "envoyés,", replied.length, "réponses,", sales, "ventes");
