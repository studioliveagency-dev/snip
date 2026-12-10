export async function run(page) {
  console.log('URL:', page.url());
  console.log('TITLE:', await page.title());
  const text = await page.evaluate(() => document.body.innerText.slice(0, 800));
  console.log('TEXT:', text);
  await page.screenshot({ path: 'scripts/shot.png' });
  console.log('shot saved');
}
