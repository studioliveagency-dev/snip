import puppeteer from "puppeteer-core";
import { readFileSync } from "node:fs";
const file = process.argv[2] || "sell/devto-article-2.md";
const raw = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const parts = raw.split("---\n");
const meta = Object.fromEntries(parts[1].trim().split("\n").map((l) => { const i = l.indexOf(":"); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const body = parts.slice(2).join("---\n");
const b = await puppeteer.connect({ browserURL: "http://localhost:9222" });
const p = (await b.pages()).find((x) => x.url().includes("dev.to")) ?? (await b.newPage());
await p.bringToFront();
await p.goto("https://dev.to/dashboard", { waitUntil: "domcontentloaded" });
const res = await p.evaluate(async (meta2, body2) => {
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content ?? "";
  const r = await fetch("/api/articles", {
    method: "POST",
    headers: { "content-type": "application/json", "x-csrf-token": csrf },
    credentials: "include",
    body: JSON.stringify({ article: { title: meta2.title, body_markdown: body2.trim(), published: meta2.published === "true", tags: meta2.tags.split(",").map((t) => t.trim()) } }),
  });
  const d = await r.json();
  return { status: r.status, url: d.url, err: d.error };
}, meta, body);
console.log(JSON.stringify(res));
await b.disconnect();
