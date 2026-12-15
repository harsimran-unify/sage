import { chromium } from '@playwright/test';
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.SAGE_BASE ?? 'http://localhost:4173/';
const OUT = path.join(process.cwd(), 'screenshots');

async function findChromium(): Promise<string | undefined> {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const root = path.join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  try {
    const dirs = (await readdir(root)).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
    for (const dir of dirs) {
      const exe = path.join(root, dir, 'chrome-win64', 'chrome.exe');
      try {
        await readdir(path.dirname(exe));
        return exe;
      } catch {
        /* next */
      }
    }
  } catch {
    /* default */
  }
  return undefined;
}

await mkdir(OUT, { recursive: true });
const executablePath = await findChromium();
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(`${e.message} @ ${page.url()}`));
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  const text = m.text();
  if (/viewBox/.test(text)) {
    void page
      .evaluate(() => ({
        url: location.href,
        svgs: [...document.querySelectorAll('svg')].map((s) => ({ cls: s.getAttribute('class'), vb: s.getAttribute('viewBox'), parent: s.parentElement?.className })),
        stages: [...document.querySelectorAll('.scene-svg')].length,
      }))
      .then((info) => {
        errors.push(`${text} @ ${page.url()} ${JSON.stringify(info)}`);
      })
      .catch(() => {
        errors.push(`${text} @ ${page.url()}`);
      });
    return;
  }
  errors.push(`${text} @ ${page.url()}`);
});

async function shot(name: string): Promise<void> {
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log('wrote', name);
}

async function go(hash: string, wait = 800): Promise<void> {
  await page.evaluate((h) => (location.hash = h), hash);
  await page.waitForTimeout(wait);
}

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await shot('atlas.png');

await page.keyboard.press('Control+k');
await page.waitForTimeout(300);
await page.locator('.search-input').fill('the');
await page.waitForTimeout(500);
await shot('search.png');
await page.keyboard.press('Escape');

await page.locator('.theme-btn').click();
await page.waitForTimeout(500);
await shot('atlas-dark.png');
await page.locator('.theme-btn').click();
await page.waitForTimeout(300);

const topicHrefs = await page.locator('.topic-card').evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''));
for (const href of topicHrefs.slice(0, 4)) {
  if (!href) continue;
  const slug = href.replace('#/t/', '');
  await go(href, 800);
  await shot(`topic-${slug}.png`);

  const startHref = await page.locator('.topic-actions a').first().getAttribute('href');
  if (!startHref) continue;
  await go(startHref, 1100);
  await page.locator('.scene-svg').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  await shot(`lesson-${slug}.png`);

  const next = page.locator('[data-nav="next"]');
  if ((await next.count()) && (await next.isEnabled())) {
    await next.click();
    await page.waitForTimeout(900);
    await shot(`lesson-${slug}-2.png`);
  }

  const practice = page.locator('.topic-actions a', { hasText: 'Practice' });
  await go(href, 500);
  if ((await practice.count()) > 0) {
    await go(`#/t/${slug}/practice`, 700);
    await shot(`practice-${slug}.png`);
    const exHref = await page.locator('.practice-card').first().getAttribute('href');
    if (exHref && slug === 'system-design') {
      await go(exHref, 900);
      await shot('exercise.png');
    }
  }
}

await page.setViewportSize({ width: 390, height: 844 });
await go('#/', 800);
await shot('atlas-mobile.png');

console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors');
await browser.close();
