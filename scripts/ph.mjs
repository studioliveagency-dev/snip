import puppeteer from "puppeteer-core";
const b = await puppeteer.connect({ browserURL: "http://localhost:9222" });
const p = (await b.pages()).find((x) => x.url().includes("producthunt"));
await p.bringToFront();
await p.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find((e) => /confirm scheduled date/i.test(e.textContent.trim()));
  btn?.click();
});
await new Promise((r) => setTimeout(r, 5000));
await p.screenshot({ path: "ph42.png" });
console.log("URL:", p.url());
await b.disconnect();
