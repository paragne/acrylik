// Drives the built app in the system's Chromium: npm run build && npm run check:browser
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const OUT = process.argv[2] ?? 'test-results';
const RUNS = Number(process.env.RUNS ?? 5);
const PHOTOS = ['coffee', 'chelsea', 'astronaut'];
mkdirSync(OUT, { recursive: true });

const server = await preview({ preview: { port: 4179, strictPort: true } });
const origin = 'http://localhost:4179';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' });
const problems = [];

async function open(width, colorScheme) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme, hasTouch: width < 600 });
  const page = await context.newPage();
  page.on('console', m => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', e => problems.push(`page: ${e.message}`));
  page.on('request', r => {
    const url = r.url();
    if (!url.startsWith(origin) && !url.startsWith('blob:') && !url.startsWith('data:')) problems.push(`request: ${url}`);
  });
  await page.goto(origin);
  return { context, page };
}

/** Waits for the full result and returns "Preview x s, full y s". */
async function finished(page) {
  await page.waitForFunction(() => /Preview [\d.]+ s, full [\d.]+ s/.test(document.body.textContent) &&
    !document.querySelector('.status').textContent, undefined, { timeout: 120_000 });
  return page.evaluate(() => /Preview [\d.]+ s, full [\d.]+ s/.exec(document.body.textContent)[0]);
}

const times = {};
const edits = [];
const record = (name, text) => {
  const [preview, full] = text.match(/[\d.]+(?= s)/g).map(Number);
  (times[name] ??= []).push({ preview, full });
};

try {
  for (const [width, scheme] of [[390, 'light'], [390, 'dark'], [1440, 'light'], [1440, 'dark']]) {
    const { context, page } = await open(width, scheme);
    for (const photo of PHOTOS) {
      await page.setInputFiles('#photo', `test/fixtures/${photo}.png`);
      await page.waitForFunction(() => document.querySelector('.status').textContent !== '');
      record(`${photo} ${width}`, await finished(page));
      await page.screenshot({ path: `${OUT}/${photo}-${width}-${scheme}.png`, fullPage: true });
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 0) problems.push(`${width}px scrolls sideways by ${overflow}px`);

    // Select, change depth, simplify with the brush, undo, redo, change the preset.
    const svg = page.locator('svg.preview-svg');
    const named = name => page.getByRole('button', { name, exact: true });
    const count = () => page.locator('path[data-shape]').count();
    /** Waits until the app says it has finished the edit, and notes how long that took. */
    const settled = async start => {
      await page.waitForFunction(() => !document.querySelector('.status').textContent, undefined, { timeout: 60_000 });
      edits.push((Date.now() - start) / 1000);
    };
    const press = async (name, edit = true) => {
      const start = Date.now();
      await named(name).click();
      if (edit) await settled(start);
    };
    /** The box after scrolling to it: positions are relative to the window. */
    const onScreen = async () => {
      await svg.evaluate(e => e.scrollIntoView({ block: 'center' }));
      return svg.boundingBox();
    };
    let box = await onScreen();
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
    if (!(await page.locator('#object').inputValue())) problems.push('tapping the preview selected nothing');
    const depth = await page.locator('fieldset button[aria-pressed="false"]:has-text("Foreground")').count();
    await press(depth ? 'Foreground' : 'Background');
    await press('Less detail', false);
    box = await onScreen();
    const before = await count();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.5, { steps: 20 });
    const stroked = Date.now();
    await page.mouse.up();
    await settled(stroked);
    const after = await count();
    console.log(`${width} ${scheme} brush: ${before} -> ${after} shapes`);
    await press('Undo');
    await press('Redo');
    if ((await count()) !== after) problems.push(`redo did not restore the shapes: ${before} -> ${after} -> ${await count()}, status '${await page.locator('.status').textContent()}'`);
    const notes = await page.locator('[role="alert"]').textContent();
    if (notes) console.log(`${width} ${scheme}: ${notes}`);
    if (await page.getByRole('button', { name: 'Undo', exact: true }).isDisabled()) problems.push('nothing to undo after editing');
    await press('Simple', false);
    await finished(page);
    if (await page.getByRole('button', { name: 'Undo', exact: true }).isDisabled()) console.log(`${width} ${scheme}: no edit survived the preset change`);
    await page.waitForTimeout(500);
    await page.locator('summary').click();
    await page.screenshot({ path: `${OUT}/advanced-${width}-${scheme}.png`, fullPage: true });
    await context.close();
  }

  // Timings: a new page each time (cold), then the same photo again (warm).
  for (let run = 0; run < RUNS; run++) {
    const { context, page } = await open(390, 'light');
    for (const kind of ['cold', 'warm']) {
      // Choosing the same file again only counts after the field is cleared.
      await page.evaluate(() => (document.querySelector('#photo').value = ''));
      await page.setInputFiles('#photo', 'test/fixtures/coffee.png');
      await page.waitForFunction(() => document.querySelector('.status').textContent !== '');
      record(kind, await finished(page));
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}

const at = (values, p) => values.sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];
for (const [name, list] of Object.entries(times)) {
  const show = key => `${at(list.map(t => t[key]), 0.5)} / ${at(list.map(t => t[key]), 0.95)} s`;
  console.log(`${name.padEnd(16)} preview p50/p95 ${show('preview')}, full ${show('full')} (n=${list.length})`);
}
console.log(`edits            p50/p95 ${at(edits, 0.5).toFixed(1)} / ${at(edits, 0.95).toFixed(1)} s (n=${edits.length})`);
console.log(problems.length ? problems.join('\n') : 'No errors, no outside requests, no sideways scroll.');
process.exitCode = problems.length ? 1 : 0;
