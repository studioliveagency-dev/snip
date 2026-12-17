import puppeteer from "puppeteer-core";
const b = await puppeteer.connect({ browserURL: "http://localhost:9222" });
const p = await b.newPage();
await p.goto("https://www.producthunt.com/products/snip", { waitUntil: "networkidle2", timeout: 45000 });
await new Promise((r) => setTimeout(r, 2000));
console.log("URL:", p.url());
const t = await p.evaluate(() => document.body.innerText.slice(0, 1500));
console.log(t);
await b.disconnect();
