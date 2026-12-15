import { expect, test } from '@playwright/test';

test.describe('Sage', () => {
  test('atlas lists ready topics and opens a course', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await expect(page.locator('.atlas-map')).toBeVisible();
    const cards = page.locator('.topic-card');
    expect(await cards.count()).toBeGreaterThan(0);
    await cards.first().click();
    await expect(page.locator('.topic-head h1')).toBeVisible();
    await expect(page.locator('.module-card').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('lesson player steps, persists and keeps its stage', async ({ page }) => {
    await page.goto('/');
    await page.locator('.topic-card').first().click();
    await page.locator('.topic-actions a').first().click();
    await expect(page.locator('.scene-svg')).toBeVisible();
    const first = await page.locator('.guide-title').innerText();
    await page.locator('[data-nav="next"]').click();
    await page.waitForTimeout(900);
    const second = await page.locator('.guide-title').innerText();
    expect(second).not.toBe(first);
    const url = page.url();
    await page.reload();
    await expect(page.locator('.guide-title')).toHaveText(second);
    expect(page.url()).toBe(url);
  });

  test('practice quiz gives feedback', async ({ page }) => {
    await page.goto('/');
    await page.locator('.topic-card').first().click();
    const practice = page.locator('.topic-actions a', { hasText: 'Practice' });
    await expect(practice).toBeVisible();
    await practice.click();
    await expect(page.locator('.practice-card').first()).toBeVisible();
    const quiz = page.locator('.practice-card', { hasText: 'Quick check' }).first();
    await expect(quiz).toBeVisible();
    await quiz.click();
    await expect(page.locator('.quiz-opt').first()).toBeVisible();
    await page.locator('.quiz-opt').first().click();
    await expect(page.locator('.quiz-feedback').first()).toBeVisible();
    await expect(page.locator('.quiz-feedback').first()).toContainText(/Right|Not quite/);
  });

  test('search overlay finds content', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Control+k');
    await expect(page.locator('.search-overlay')).toBeVisible();
    await page.locator('.search-input').fill('the');
    await expect(page.locator('.search-result').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.search-overlay')).toBeHidden();
  });

  test('mobile atlas does not overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('.atlas-tile').first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });
});
