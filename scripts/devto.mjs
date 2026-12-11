import puppeteer from "puppeteer-core";
const b = await puppeteer.connect({ browserURL: "http://localhost:9222" });
const p = (await b.pages()).find((x) => x.url().includes("dev.to"));
await p.bringToFront();
const res = await p.evaluate(async () => {
  const get = await fetch("/api/articles/christophe_daf2f32d81937f/i-built-a-paid-saas-on-cloudflare-workers-for-0month-infra-2aol").then((r) => r.json());
  let m = get.body_markdown;
  const orig = m;
  m = m.replace(/https:\/\/snip\.studioliveagency\.workers\.dev\/starter(?!\?)/g, "https://snip.studioliveagency.workers.dev/starter?utm_source=devto");
  m = m.replace(/https:\/\/snip\.studioliveagency\.workers\.dev(?![/\w?-])/g, "https://snip.studioliveagency.workers.dev/?utm_source=devto");
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content ?? "";
  const put = await fetch(`/api/articles/${get.id}`, {
    method: "PUT",
    headers: { "content-type": "application/json", "x-csrf-token": csrf },
    credentials: "include",
    body: JSON.stringify({ article: { title: get.title, body_markdown: m, published: true, tag_list: get.tag_list ?? get.tags } }),
  });
  const txt = await put.text();
  return { id: get.id, status: put.status, changed: m !== orig, resp: txt.slice(0, 300) };
});
console.log(JSON.stringify(res, null, 1));
await b.disconnect();
