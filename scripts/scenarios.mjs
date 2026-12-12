// Пользовательские сценарии на эмулированном телефоне (Pixel 7, сенсорный ввод):
// путь пользователя пальцем, медленная сеть, офлайн, поворот экрана.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';
import { SITES, CHROME_PATH } from './config.mjs';

const PHONE = devices['Pixel 7'];
// Профиль «медленный 3G» из Chrome DevTools: ~400 кбит/с, задержка 400 мс.
const SLOW_3G = { offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 };
const shotsDir = new URL('../evidence/scenarios/', import.meta.url);
const shot = (page, name, fullPage = false) => page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, shotsDir)), fullPage });
const results = [];
const record = (id, title, ok, details) => {
  results.push({ id, title, ok, details });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${title}\n      ${details}`);
};

await mkdir(shotsDir, { recursive: true });
const browser = await chromium.launch({ executablePath: CHROME_PATH });

async function phone(options = {}) {
  const context = await browser.newContext({ ...PHONE, locale: 'ru-RU', ...options });
  const page = await context.newPage();
  return { context, page };
}

try {
  // --- CalCalc ---------------------------------------------------------------
  {
    const { context, page } = await phone();
    await page.goto(SITES.calcalc, { waitUntil: 'networkidle' });
    const formBox = await page.locator('.counter__form').boundingBox();
    const vw = page.viewportSize().width;
    record('M-01', 'CalCalc: форма видна на первом экране без прокрутки вбок',
      formBox.x >= 0 && formBox.x + formBox.width <= vw,
      `ширина экрана ${vw}px, форма занимает x=${Math.round(formBox.x)}…${Math.round(formBox.x + formBox.width)}px`);
    await shot(page, 'M-01-calcalc-first-screen');

    // Путь пользователя пальцем: tap по полям, ввод, «Рассчитать».
    // force: после первого касания Chrome сам уменьшает масштаб широкой страницы,
    // и проверка «элемент под пальцем» у Playwright промахивается из-за пересчёта координат.
    const touch = (sel) => page.locator(sel).tap({ force: true });
    await touch('#age'); await page.keyboard.type('30');
    await touch('#height'); await page.keyboard.type('180');
    await touch('#weight'); await page.keyboard.type('80');
    await touch('.form__submit-button');
    const norm = await page.textContent('#calories-norm');
    record('M-02', 'CalCalc: расчёт пальцем доходит до результата',
      norm.replace(/\s/g, '') === '2136',
      `результат «${norm}»`);
    await page.waitForTimeout(1000); // блок результата появляется с анимацией 0.6 с
    await page.locator('.counter__result').scrollIntoViewIfNeeded();
    await shot(page, 'M-02-calcalc-after-calc');

    const resetBox = await page.locator('.form__reset-button').boundingBox();
    record('M-03', 'CalCalc: кнопка «Очистить» не меньше 44px по высоте',
      resetBox.height >= 44, `размер ${Math.round(resetBox.width)}×${Math.round(resetBox.height)}px`);

    // Офлайн после загрузки: приложение работает без сети?
    await context.setOffline(true);
    await touch('.form__reset-button');
    await page.waitForTimeout(300);
    await touch('#age'); await page.keyboard.type('25');
    await touch('#height'); await page.keyboard.type('165');
    await touch('#weight'); await page.keyboard.type('60');
    await touch('label[for="gender-female"]');
    await touch('.form__submit-button');
    const offlineNorm = await page.textContent('#calories-norm');
    record('M-04', 'CalCalc: после загрузки считает без интернета',
      offlineNorm.replace(/\s/g, '') === '1614',
      `женщина 25/165/60, минимальная активность → «${offlineNorm}» (ожидалось 1 614)`);
    await context.close();
  }
  {
    const { context, page } = await phone();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', SLOW_3G);
    const t0 = Date.now();
    await page.goto(SITES.calcalc, { waitUntil: 'domcontentloaded', timeout: 120000 });
    const tDom = Date.now() - t0;
    await page.waitForLoadState('load', { timeout: 120000 });
    const tLoad = Date.now() - t0;
    record('M-05', 'CalCalc: на медленном 3G страница загружается за 10 с',
      tLoad <= 10000, `интерфейс (DOM) через ${(tDom / 1000).toFixed(1)} с, полная загрузка с фоном через ${(tLoad / 1000).toFixed(1)} с`);
    await context.close();
  }

  // --- Arcane Forge ------------------------------------------------------------
  {
    const { context, page } = await phone();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', SLOW_3G);
    const t0 = Date.now();
    await page.goto(SITES['arcane-forge'], { waitUntil: 'load', timeout: 120000 });
    await page.getByRole('heading', { name: 'Арканная кузня' }).waitFor({ timeout: 120000 });
    const tVisible = Date.now() - t0;
    record('M-06', 'Arcane Forge: на медленном 3G заголовок появляется за 10 с',
      tVisible <= 10000, `заголовок виден через ${(tVisible / 1000).toFixed(1)} с`);
    await context.close();
  }
  {
    const { context, page } = await phone();
    await page.goto(SITES['arcane-forge'], { waitUntil: 'networkidle' });
    await page.tap('#hero-name'); await page.keyboard.type('Торин');
    await page.selectOption('#race', 'mountain-dwarf');
    await page.selectOption('#class', 'wizard');
    const before = await page.evaluate(() => ({ name: document.querySelector('#hero-name').value, race: document.querySelector('#race').value, cls: document.querySelector('#class').value }));
    await page.setViewportSize({ width: PHONE.viewport.height, height: PHONE.viewport.width });
    await page.waitForTimeout(500);
    await shot(page, 'M-07-arcane-landscape');
    const after = await page.evaluate(() => ({ name: document.querySelector('#hero-name').value, race: document.querySelector('#race').value, cls: document.querySelector('#class').value }));
    record('M-07', 'Arcane Forge: поворот экрана не сбрасывает введённые данные',
      JSON.stringify(before) === JSON.stringify(after), `до: ${JSON.stringify(before)}; после: ${JSON.stringify(after)}`);

    await page.setViewportSize(PHONE.viewport);
    const hScroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    record('M-08', 'Arcane Forge: после поворота обратно нет горизонтальной прокрутки', !hScroll, hScroll ? 'появилась прокрутка' : 'вёрстка вернулась');

    const nameAttrs = await page.evaluate(() => { const i = document.querySelector('#hero-name'); return { autocapitalize: i.getAttribute('autocapitalize'), autocomplete: i.getAttribute('autocomplete'), enterkeyhint: i.getAttribute('enterkeyhint') }; });
    // Не дефект, а рекомендация: клавиатуры Android по умолчанию ставят заглавную только в начале поля.
    console.log(`INFO  M-09  Arcane Forge: атрибуты поля имени для мобильной клавиатуры — ${JSON.stringify(nameAttrs)}`);

    const abilitySelect = await page.getByRole('combobox', { name: 'Значение: Сила' }).boundingBox();
    record('M-10', 'Arcane Forge: селекты характеристик удобны для пальца (≥44px)',
      abilitySelect.height >= 44, `размер ${Math.round(abilitySelect.width)}×${Math.round(abilitySelect.height)}px`);
    await page.getByRole('combobox', { name: 'Значение: Сила' }).scrollIntoViewIfNeeded();
    await shot(page, 'M-10-arcane-abilities');

    await context.setOffline(true);
    await page.selectOption('#race', 'tiefling');
    const raceShown = await page.locator('#race option:checked').textContent();
    record('M-11', 'Arcane Forge: после загрузки работает без интернета', /Тифлинг/i.test(raceShown), `выбрана раса «${raceShown}»`);
    await context.close();
  }
} finally {
  await browser.close();
}

await writeFile(new URL('../evidence/scenarios.json', import.meta.url), JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.ok).length;
console.log(`\nИтого: ${results.length} проверок, не прошло: ${failed}`);
