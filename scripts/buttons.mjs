export async function run(page) {
  const info = await page.evaluate(() => {
    const results = [];
    const walk = (root) => {
      root.querySelectorAll('button, [role="button"]').forEach(e => {
        const r = e.getBoundingClientRect();
        if (r.width > 10) results.push(`${e.textContent.trim().slice(0, 40)} | disabled=${e.disabled} | aria=${e.getAttribute('aria-disabled')}`);
      });
      root.querySelectorAll('*').forEach(e => { if (e.shadowRoot) walk(e.shadowRoot); });
    };
    walk(document);
    return results.slice(-20);
  });
  console.log(info.join('\n'));
}
