export async function run(page) {
  await page.goto('https://www.reddit.com/r/SideProject/submit?type=TEXT', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await new Promise(r => setTimeout(r, 4000));
  console.log('at:', page.url());
  const title = 'I built a free link shortener API with click tracking — feedback welcome';
  const body = `Hey everyone — I built Snip, a link shortener running entirely on Cloudflare Workers (edge, ~300 locations).

- One POST creates a short link
- Every click tracked: referrer, user-agent — no cookies, no JS trackers
- Custom slugs, Bearer-key API
- Free tier: 25 links, no credit card. Pro: 10k links, $7/mo
- Open source: https://github.com/studioliveagency-dev/snip

Try it: https://snip.studioliveagency.workers.dev

Would love feedback on the API design and what would make you pay for this.`;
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
