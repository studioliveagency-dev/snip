export async function run(page) {
  await page.goto('https://www.reddit.com/r/SideProject/submit?type=TEXT', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await new Promise(r => setTimeout(r, 4000));
  console.log('at:', page.url());
  const title = 'I built a link shortener API with click analytics on Cloudflare\'s edge — feedback welcome';
  const body = `Hey everyone — weekend project that went a bit further than planned: **Snip**, a link shortener running entirely on Cloudflare Workers (~300 edge locations).

- One POST → short link
- Click tracking (referrer, UA) — no cookies, no JS trackers
- Custom slugs, Bearer-key API
- Free: 25 links, no credit card. Pro: 10k links, $7/mo (launch code **LAUNCH50** = -50% first month)
- Open source: https://github.com/studioliveagency-dev/snip

Try it: https://snip.studioliveagency.workers.dev

Honest question: what would make YOU pay for a shortener in 2026? Roast the API design too.`;
  // title field
  const titleInput = await page.$('textarea[placeholder*="itle" i], input[name="title"], #title, textarea');
  if (!titleInput) { console.log('no title field'); return; }
  await titleInput.click();
  await titleInput.type(title, { delay: 5 });
  console.log('title typed');
  // body: markdown editor (contenteditable) or textarea
  const bodyEl = await page.$('div[contenteditable="true"], shreddit-composer textarea, #markdown') 
    || (await page.$$('textarea'))[1];
  if (bodyEl) {
    await bodyEl.click();
    await bodyEl.type(body, { delay: 2 });
    console.log('body typed');
  } else console.log('no body field');
  await new Promise(r => setTimeout(r, 1500));
}
