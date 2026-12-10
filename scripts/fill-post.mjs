const title = 'I built a free link shortener API with click tracking — feedback welcome';
const body = `Hey everyone — I built Snip, a link shortener running entirely on Cloudflare Workers (edge, ~300 locations).

- One POST creates a short link
- Every click tracked: referrer, user-agent — no cookies, no JS trackers
- Custom slugs, Bearer-key API
- Free tier: 25 links, no credit card. Pro: 10k links, $7/mo
- Open source: https://github.com/studioliveagency-dev/snip

Try it: https://snip.studioliveagency.workers.dev

Would love feedback on the API design and what would make you pay for this.`;

// Cherche dans light DOM + shadow DOM
async function deepQuery(page, selector) {
  return await page.evaluateHandle((sel) => {
    const results = [];
    const walk = (root) => {
      root.querySelectorAll(sel).forEach(e => results.push(e));
      root.querySelectorAll('*').forEach(e => { if (e.shadowRoot) walk(e.shadowRoot); });
    };
    walk(document);
    return results.filter(e => { const r = e.getBoundingClientRect(); return r.width > 50 && r.height > 5; })[0] || null;
  }, selector);
}

export async function run(page) {
  const tEl = (await deepQuery(page, 'input, textarea')).asElement();
  if (!tEl) { console.log('no title'); return; }
  await tEl.click();
  await page.keyboard.type(title, { delay: 3 });
  console.log('title ok');

  const bEl = (await deepQuery(page, 'div[contenteditable="true"], div[role="textbox"]')).asElement();
  if (bEl) {
    await bEl.click();
    await page.keyboard.type(body, { delay: 1 });
    console.log('body ok');
  } else console.log('no editor');
  await new Promise(r => setTimeout(r, 800));
  await page.screenshot({ path: 'scripts/filled.png' });
}
