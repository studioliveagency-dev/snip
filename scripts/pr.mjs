import puppeteer from "puppeteer-core";
const b = await puppeteer.connect({ browserURL: "http://localhost:9222" });
const p = await b.newPage();
await p.goto("https://github.com/awesome-selfhosted/awesome-selfhosted/compare/master...studioliveagency-dev:awesome-selfhosted:master", { waitUntil: "networkidle2", timeout: 45000 });
await new Promise((r) => setTimeout(r, 2500));
console.log("TITLE:", await p.title());
await p.screenshot({ path: "gh1.png" });
await b.disconnect();
