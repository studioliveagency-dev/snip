import puppeteer from "puppeteer-core";
const b = await puppeteer.connect({ browserURL: "http://localhost:9222" });
const p = (await b.pages()).find((x) => x.url().includes("console.cloud.google.com"));
await p.bringToFront();
await p.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find((e) => e.textContent.trim() === "Enregistrer");
  if (btn) { btn.scrollIntoView(); btn.click(); }
});
await new Promise((r) => setTimeout(r, 5000));
await p.screenshot({ path: "gcloud10.png" });
await b.disconnect();
