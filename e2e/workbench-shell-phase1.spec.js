// @ts-check
const { test, expect } = require('@playwright/test');
const { ensureNormalMode } = require('./helpers');

test.describe('Workbench Shell Phase 1', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await ensureNormalMode(page);
    await page.waitForFunction(() => !!window.ZWWorkbenchShell, { timeout: 15000 });
  });

  test('renders 1-line slim header, updates breadcrumb, and triggers Left Nav, Reader, Palette, and Settings', async ({ page }) => {
    const header = page.locator('#zw-slim-header');
    await expect(header).toBeVisible();
    const box = await header.boundingBox();
    expect(box).not.toBeNull();
    expect(box.height).toBeCloseTo(38, 1);

    // Breadcrumb reflects current document
    await expect(page.locator('#zw-breadcrumb-doc')).not.toHaveText('');

    // Left Nav toggle via slim header (Phase 2 Left Workbench Navigator)
    await page.click('#zw-header-left-toggle');
    await expect(page.locator('html')).toHaveAttribute('data-left-pane-open', 'true');
    await expect(page.locator('#zw-left-pane')).toBeVisible();
    await page.click('#zw-header-left-toggle');
    await expect(page.locator('html')).not.toHaveAttribute('data-left-pane-open', 'true');
    await expect(page.locator('#zw-left-pane')).toBeHidden();

    // Reader toggle via slim header
    await page.click('#zw-header-reader-btn');
    await expect(page.locator('html')).toHaveAttribute('data-reader-overlay-open', 'true');
    await expect(header).toBeHidden();
    await page.click('#reader-back-fab');
    await expect(page.locator('html')).not.toHaveAttribute('data-reader-overlay-open', 'true');
    await expect(header).toBeVisible();

    // Command palette via F2 button
    await page.click('#zw-header-palette-btn');
    await expect(page.locator('#command-palette')).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('opens Right Reference Pane, switches tabs, resizes width, persists width, and overlays on narrow desktop', async ({ page }) => {
    // Open Story Wiki tab
    await page.click('#zw-header-wiki-btn');
    await expect(page.locator('html')).toHaveAttribute('data-right-pane-open', 'true');
    const rightPane = page.locator('#zw-right-pane');
    await expect(rightPane).toBeVisible();

    // Switch to Chapter Inspector tab
    await page.click('.zw-right-tab[data-zw-rtab="inspector"]');
    await expect(page.locator('html')).toHaveAttribute('data-right-pane-tab', 'inspector');
    await expect(page.locator('#zw-right-pane-body')).toContainText('NarrativeGen');

    // Switch to Outline tab
    await page.click('.zw-right-tab[data-zw-rtab="outline"]');
    await expect(page.locator('html')).toHaveAttribute('data-right-pane-tab', 'outline');
    await expect(page.locator('#zw-right-pane-body')).toContainText('見出し');

    // Resize width via handle
    const handle = page.locator('#zw-right-pane-resize');
    const handleBox = await handle.boundingBox();
    expect(handleBox).not.toBeNull();
    const startX = handleBox.x + handleBox.width / 2;
    const startY = handleBox.y + 100;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX - 80, startY);
    await page.mouse.up();

    const widthAfterResize = await rightPane.evaluate((el) => Math.round(el.getBoundingClientRect().width));
    expect(widthAfterResize).toBeGreaterThanOrEqual(420);

    // Width persists across reload
    await page.reload();
    await page.waitForFunction(() => !!window.ZWWorkbenchShell, { timeout: 15000 });
    await page.click('#zw-header-wiki-btn');
    const persistedWidth = await rightPane.evaluate((el) => Math.round(el.getBoundingClientRect().width));
    expect(persistedWidth).toBeGreaterThanOrEqual(420);

    // At 980px viewport, right pane overlays without shrinking main-content margin-right
    await page.setViewportSize({ width: 980, height: 760 });
    await expect(async () => {
      const marginRight = await page.locator('.main-content').evaluate((el) => getComputedStyle(el).marginRight);
      expect(marginRight).toBe('0px');
    }).toPass({ timeout: 3000 });

    await page.click('#zw-right-close');
    await expect(page.locator('html')).not.toHaveAttribute('data-right-pane-open', 'true');
  });

  test('enters and exits Immersion (Zen) mode cleanly', async ({ page }) => {
    await page.click('#zw-header-wiki-btn');
    await expect(page.locator('#zw-right-pane')).toBeVisible();

    await page.click('#zw-header-zen-btn');
    await expect(page.locator('html')).toHaveAttribute('data-zen-immersion', 'true');
    await expect(page.locator('#zw-slim-header')).toBeHidden();
    await expect(page.locator('#zw-right-pane')).toBeHidden();
    await expect(page.locator('#zw-zen-exit-btn')).toBeVisible();

    await page.click('#zw-zen-exit-btn');
    await expect(page.locator('html')).not.toHaveAttribute('data-zen-immersion', 'true');
    await expect(page.locator('#zw-slim-header')).toBeVisible();
    await expect(page.locator('#zw-right-pane')).toBeVisible();
  });

  test('maintains Quiet Literary Editorial tonal separation across dark, light, and sepia themes', async ({ page }) => {
    for (const theme of ['dark', 'light', 'sepia']) {
      await page.evaluate((t) => window.ZenWriterTheme.applyTheme(t), theme);
      const colors = await page.evaluate(() => {
        const s = getComputedStyle(document.documentElement);
        return {
          chrome: s.getPropertyValue('--zw-chrome-bg').trim(),
          pane: s.getPropertyValue('--zw-pane-bg').trim(),
          canvas: s.getPropertyValue('--zw-canvas-bg').trim()
        };
      });
      expect(colors.chrome).not.toBe('');
      expect(colors.pane).not.toBe('');
      expect(colors.canvas).not.toBe('');
      expect(colors.chrome).not.toBe(colors.canvas);
    }
  });
});
