// Ouvre Chrome (visible) sur Reddit et se connecte via "Continue with Google"
// ou par email — la fenêtre reste ouverte pour les clics humains si besoin.
import puppeteer from 'puppeteer';

const url = process.argv[2] || 'https://www.reddit.com/login/';

const browser = await puppeteer.launch({
  headless: false,
  defaultViewport: { width: 1100, height: 800 },
  args: ['--disable-blink-features=AutomationControlled'],
  userDataDir: './.chrome-profile', // session persistante entre les runs
});

const page = await browser.newPage();
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
console.log('URL:', page.url());
console.log('TITLE:', await page.title());
// laisse le navigateur ouvert (ctrl+c pour quitter)
await new Promise(() => {});
