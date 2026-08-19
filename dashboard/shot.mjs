import { chromium } from 'playwright';
const pages = ['overview','pricing','forecast','causal','experiments','dispatch','literature','methods'];
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR: '+e.message));
for (const p of pages) {
  await page.goto(`http://localhost:4173/#${p}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `/tmp/shots/${p}.png`, fullPage: true });
}
console.log('ERRORS:', errors.length ? errors.slice(0,10).join('\n') : 'none');
await browser.close();
