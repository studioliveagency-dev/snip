import puppeteer from "puppeteer-core";
const b = await puppeteer.connect({ browserURL: "http://localhost:9222" });
const p = (await b.pages()).find((x) => x.url().includes("x.com") || x.url().includes("twitter.com")) ?? (await b.newPage());
await p.bringToFront();
if (!p.url().includes("x.com")) await p.goto("https://x.com/home", { waitUntil: "networkidle2", timeout: 45000 });
await new Promise((r) => setTimeout(r, 3000));
// open composer
await p.evaluate(() => {
  const a = [...document.querySelectorAll('a[href="/compose/post"],a[href="/compose/tweet"]')][0];
  if (a) a.click();
});
await new Promise((r) => setTimeout(r, 2500));
const TWEET = `Update on my $0/mo SaaS on Cloudflare Workers:

✅ Google sign-in
✅ Customer billing portal
✅ Free tools: UTM builder + URL unshortener
✅ Source code for sale ($49, MIT)

Still live: snip.studioliveagency.workers.dev

#buildinpublic #cloudflare`;
const box = await p.$('div[role="textbox"],div[data-testid="tweetTextarea_0"]');
if (!box) { console.log("NO BOX"); process.exit(1); }
await box.click();
await p.keyboard.type(TWEET, { delay: 10 });
await new Promise((r) => setTimeout(r, 1000));
await p.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find((e) => /post|tweet/i.test(e.textContent));
  if (btn) btn.click();
});
await new Promise((r) => setTimeout(r, 3000));
console.log("URL:", p.url());
await p.screenshot({ path: "xpost.png" });
await b.disconnect();
