// @ts-check
const { test, expect } = require('@playwright/test');
const { ensureNormalMode, pinWorkbenchHeader } = require('./helpers');

test.describe('Workbench Shell Phase 2', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await ensureNormalMode(page);
    await page.waitForFunction(() => !!window.ZWWorkbenchShell && !!window.ZWWorkbenchSettings, { timeout: 15000 });
    await pinWorkbenchHeader(page);
  });

  test('Left Workbench Navigator switches documents, creates/renames chapters, exposes I/O, resizes width, and overlays on narrow width', async ({ page }) => {
    await page.click('#zw-header-left-toggle');
    const leftPane = page.locator('#zw-left-pane');
    await expect(leftPane).toBeVisible();

    const docSelect = page.locator('#zw-left-doc-select');
    const initialDocId = await docSelect.inputValue();
    expect(initialDocId).not.toBe('');

    // Create a new document (+ 文書)
    await page.click('#zw-left-new-doc');
    await expect(async () => {
      const nextDocId = await docSelect.inputValue();
      expect(nextDocId).not.toBe(initialDocId);
    }).toPass({ timeout: 3000 });

    // Switch back to the initial document
    await docSelect.selectOption(initialDocId);
    await expect(docSelect).toHaveValue(initialDocId);

    // Add chapter (+ 新しい章) and rename inline
    const beforeCount = await page.locator('#zw-left-chapter-list .zw-lp-chapter-item').count();
    await page.click('#zw-left-add-chapter');
    await expect(page.locator('#zw-left-chapter-list .zw-lp-chapter-item')).toHaveCount(beforeCount + 1);

    await page.locator('#zw-left-chapter-list .zw-lp-chapter-rename-btn').last().click();
    const renameInput = page.locator('#zw-left-chapter-list .zw-lp-rename-input');
    await expect(renameInput).toBeVisible();
    await renameInput.fill('改訂した章タイトル');
    await renameInput.press('Enter');
    await expect(page.locator('#zw-left-chapter-list')).toContainText('改訂した章タイトル');

    // Open I/O menu and verify TXT / JSON / NarrativeGen actions
    await page.click('#zw-left-io-btn');
    const ioPopover = page.locator('#zw-left-io-popover');
    await expect(ioPopover).toBeVisible();
    await expect(ioPopover).toContainText('TXT書き出し');
    await expect(ioPopover).toContainText('JSON書き出し');
    await expect(ioPopover).toContainText('NarrativeGen用に書き出す');
    await page.click('#zw-left-io-btn');
    await expect(ioPopover).toBeHidden();

    // Resize left pane width and verify persistence across reload
    const handle = page.locator('#zw-left-pane-resize');
    const handleBox = await handle.boundingBox();
    expect(handleBox).not.toBeNull();
    const startX = handleBox.x + handleBox.width / 2;
    const startY = handleBox.y + 100;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 60, startY);
    await page.mouse.up();

    const widthAfterResize = await leftPane.evaluate((el) => Math.round(el.getBoundingClientRect().width));
    expect(widthAfterResize).toBeGreaterThanOrEqual(300);

    await page.reload();
    await page.waitForFunction(() => !!window.ZWWorkbenchShell, { timeout: 15000 });
    await pinWorkbenchHeader(page);
    await page.click('#zw-header-left-toggle');
    const persistedWidth = await leftPane.evaluate((el) => Math.round(el.getBoundingClientRect().width));
    expect(persistedWidth).toBeGreaterThanOrEqual(300);

    // At 980px viewport, left pane overlays without pushing main-content margin-left
    await page.setViewportSize({ width: 980, height: 760 });
    await expect(async () => {
      const marginLeft = await page.locator('.main-content').evaluate((el) => getComputedStyle(el).marginLeft);
      expect(marginLeft).toBe('0px');
    }).toPass({ timeout: 3000 });
  });

  test('Live Settings Modal updates theme and typography live, filters sections, persists settings, and keeps Local Mods accessible', async ({ page }) => {
    await page.click('#zw-header-settings-btn');
    const modal = page.locator('#settings-modal');
    await expect(modal).toBeVisible();

    // Switch theme live via chip
    await page.click('.zw-settings-theme-chip[data-zw-theme="sepia"]');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');

    // Adjust font size and line height sliders
    await page.locator('#zw-set-font-size').fill('20');
    await page.locator('#zw-set-font-size').dispatchEvent('input');
    await page.locator('#zw-set-line-height').fill('2.05');
    await page.locator('#zw-set-line-height').dispatchEvent('input');

    const liveVars = await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      return {
        fontSize: s.getPropertyValue('--editor-font-size').trim(),
        lineHeight: s.getPropertyValue('--line-height').trim()
      };
    });
    expect(liveVars.fontSize).toBe('1.25rem');
    expect(liveVars.lineHeight).toBe('2.05');

    // Filter tabs isolate sections and restore all
    await page.click('.zw-settings-nav-btn[data-zw-stab="assist"]');
    await expect(page.locator('.zw-settings-section[data-zw-ssec="appearance"]')).toBeHidden();
    await expect(page.locator('.zw-settings-section[data-zw-ssec="assist"]')).toBeVisible();

    await page.click('.zw-settings-nav-btn[data-zw-stab="mods"]');
    await expect(page.locator('#settings-gadgets-panel')).toBeVisible();

    await page.click('.zw-settings-nav-btn[data-zw-stab="all"]');
    await expect(page.locator('.zw-settings-section[data-zw-ssec="appearance"]')).toBeVisible();

    await page.click('#close-settings-modal');
    await expect(modal).toBeHidden();

    // Verify persistence after reload
    await page.reload();
    await page.waitForFunction(() => !!window.ZWWorkbenchSettings, { timeout: 15000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');
    const persistedLineHeight = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--line-height').trim());
    expect(persistedLineHeight).toBe('2.05');
  });

  test('Left Workbench Navigator and legacy Alt+1 sidebar remain mutually exclusive', async ({ page }) => {
    await page.click('#zw-header-left-toggle');
    await expect(page.locator('html')).toHaveAttribute('data-left-pane-open', 'true');

    await page.keyboard.press('Alt+1');
    await expect(page.locator('html')).toHaveAttribute('data-left-nav-state', 'category');
    await expect(page.locator('html')).not.toHaveAttribute('data-left-pane-open', 'true');
  });
});
