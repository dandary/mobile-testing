// Первичное обследование мобильной вёрстки: для каждого сайта и устройства
// снимает скриншоты и собирает измеримые факты, которые потом проверяются вручную.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';
import { SITES, DEVICES, CHROME_PATH } from './config.mjs';

const TAP_MIN = 44; // минимальный размер зоны нажатия, CSS px (Apple HIG; Material — 48 dp)
const FONT_MIN = 12; // меньше 12 px текст на телефоне читается с трудом

async function collect(page) {
  return page.evaluate(({ TAP_MIN, FONT_MIN }) => {
    const vw = document.documentElement.clientWidth;
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
    };
    const describe = (el) => {
      const text = (el.innerText || el.value || el.getAttribute('aria-label') || el.placeholder || '').trim().replace(/\s+/g, ' ');
      return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} «${text.slice(0, 30)}»`;
    };

    const overflow = [...document.querySelectorAll('body *')]
      .filter((el) => visible(el) && el.getBoundingClientRect().right > vw + 1)
      .filter((el) => !el.closest('[class*="pointer-events-none"]'))
      .map((el) => `${describe(el)} right=${Math.round(el.getBoundingClientRect().right)}`)
      .slice(0, 5);

    // Зона нажатия: для скрытых input[type=radio] считается их видимая подпись.
    const targets = [...document.querySelectorAll('a[href], button, select, input, textarea, [role="button"], label[for]')]
      .filter((el) => !(el.tagName === 'INPUT' && ['radio', 'checkbox'].includes(el.type) && el.labels?.length))
      .filter(visible);
    const smallTargets = targets
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width < TAP_MIN || r.height < TAP_MIN)
      .map(({ el, r }) => `${describe(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);

    const smallText = [...document.querySelectorAll('body *')]
      .filter((el) => visible(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
      .filter((el) => parseFloat(getComputedStyle(el).fontSize) < FONT_MIN)
      .map((el) => `${describe(el)} ${getComputedStyle(el).fontSize}`);

    const inputs = [...document.querySelectorAll('input:not([type=radio]):not([type=checkbox]), textarea')]
      .map((el) => `${describe(el)} type=${el.type} inputmode=${el.inputMode || '—'} autocomplete=${el.autocomplete || '—'}`);

    const nav = performance.getEntriesByType('navigation')[0];
    return {
      viewport: { width: vw, height: window.innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      horizontalScroll: document.documentElement.scrollWidth > vw + 1,
      viewportMeta: document.querySelector('meta[name=viewport]')?.content || null,
      overflow,
      tapTargets: { total: targets.length, small: smallTargets.length, examples: smallTargets.slice(0, 8) },
      smallText: { count: smallText.length, examples: smallText.slice(0, 6) },
      inputs,
      timing: nav ? { domContentLoaded: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd) } : null,
    };
  }, { TAP_MIN, FONT_MIN });
}

const browser = await chromium.launch({ executablePath: CHROME_PATH });
const report = {};
try {
  for (const [siteKey, url] of Object.entries(SITES)) {
    for (const [deviceName, orientation] of DEVICES) {
      const base = devices[deviceName];
      const viewport = orientation === 'landscape'
        ? { width: base.viewport.height, height: base.viewport.width } : base.viewport;
      const context = await browser.newContext({ ...base, viewport, locale: 'ru-RU' });
      const page = await context.newPage();
      const consoleErrors = [];
      const failedRequests = [];
      page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 160)); });
      page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message.slice(0, 160)}`));
      page.on('requestfailed', (r) => failedRequests.push(`${r.url().slice(0, 100)} — ${r.failure()?.errorText}`));
      page.on('response', (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url().slice(0, 100)}`); });

      await page.goto(url, { waitUntil: 'networkidle' });
      const tag = `${deviceName.replace(/\W+/g, '-')}-${orientation}`;
      const dir = new URL(`../evidence/${siteKey}/`, import.meta.url);
      await mkdir(dir, { recursive: true });
      await page.screenshot({ path: fileURLToPath(new URL(`${tag}.png`, dir)) });
      await page.screenshot({ path: fileURLToPath(new URL(`${tag}-full.png`, dir)), fullPage: true });

      report[`${siteKey} | ${deviceName} | ${orientation}`] = { ...(await collect(page)), consoleErrors, failedRequests };
      await context.close();
    }
  }
} finally {
  await browser.close();
}

await writeFile(new URL('../evidence/survey.json', import.meta.url), JSON.stringify(report, null, 2));
for (const [key, r] of Object.entries(report)) {
  console.log(`\n## ${key}  (${r.viewport.width}×${r.viewport.height})`);
  console.log(`  горизонтальная прокрутка: ${r.horizontalScroll ? `ДА, ширина документа ${r.documentWidth}` : 'нет'}`);
  if (r.overflow.length) console.log(`  выходят за экран: ${r.overflow.join('; ')}`);
  console.log(`  зоны нажатия < 44px: ${r.tapTargets.small} из ${r.tapTargets.total}${r.tapTargets.examples.length ? ` — ${r.tapTargets.examples.join('; ')}` : ''}`);
  console.log(`  текст < 12px: ${r.smallText.count}${r.smallText.examples.length ? ` — ${r.smallText.examples.join('; ')}` : ''}`);
  if (r.inputs.length) console.log(`  поля: ${r.inputs.join('; ')}`);
  console.log(`  ошибки консоли: ${r.consoleErrors.length ? r.consoleErrors.join('; ') : 'нет'}; сеть: ${r.failedRequests.length ? r.failedRequests.join('; ') : 'ок'}`);
}
