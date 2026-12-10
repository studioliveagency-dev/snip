// Usage: node scripts/drive.mjs <action-file.mjs>
// Se connecte au Chrome ouvert (port 9222) et exécute la fonction exportée.
import puppeteer from 'puppeteer';
import { pathToFileURL } from 'url';

const actionFile = process.argv[2];
if (!actionFile) { console.error('usage: drive.mjs <action>'); process.exit(1); }
const { run } = await import(pathToFileURL(actionFile).href);

const browser = await puppeteer.connect({ browserURL: 'http://localhost:9222' });
const pages = await browser.pages();
const page = pages.find(p => !p.url().startsWith('devtools')) || pages[0];
await page.bringToFront();
try {
  await run(page);
  console.log('OK →', page.url());
} catch (e) {
  console.log('FAIL:', e.message);
  console.log('URL:', page.url());
}
await browser.disconnect();
