export async function run(page) {
  const btn = await page.evaluateHandle(() => {
    const results = [];
    const walk = (root) => {
      root.querySelectorAll('button, [role="button"]').forEach(e => results.push(e));
      root.querySelectorAll('*').forEach(e => { if (e.shadowRoot) walk(e.shadowRoot); });
    };
    walk(document);
    return results.find(e => /publier|post/i.test(e.textContent.trim()) && !e.disabled) || null;
  });
  const el = btn.asElement();
  if (!el) { console.log('no publish btn'); return; }
  await el.click();
  await new Promise(r => setTimeout(r, 4000));
  console.log('clicked, now at:', page.url());
  await page.screenshot({ path: 'scripts/after-post.png' });
}
