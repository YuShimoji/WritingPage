// @ts-check
const { test, expect } = require('@playwright/test');
const { ensureNormalMode, pinWorkbenchHeader } = require('./helpers');

test.describe('Workbench Shell Phase 5', () => {
  test('Stage-1 retires #show-toolbar and marks Stage-2 legacy containers cleanly', async ({ page }) => {
    await page.goto('/index.html?reset=1');
    await page.waitForLoadState('networkidle');
    await ensureNormalMode(page);
    await page.waitForFunction(() => !!window.ZWWorkbenchShell, { timeout: 15000 });

    await expect(page.locator('#show-toolbar')).toHaveCount(0);
    await expect(page.locator('#dock-panel-left')).toHaveAttribute('data-legacy-compat', 'true');
    await expect(page.locator('#sidebar')).toHaveAttribute('data-legacy-compat', 'true');
    await expect(page.locator('#focus-chapter-panel')).toHaveAttribute('data-legacy-compat', 'true');

    await expect(page.locator('#sidebar')).not.toHaveClass(/open/);
    await expect(page.locator('#dock-panel-left')).toBeHidden();
    await expect(page.locator('#focus-chapter-panel')).toBeHidden();
  });

  test('Legacy left-edge hover is suppressed while Workbench Left Pane, Zen immersion, or Story Wiki Sheet is open', async ({ page }) => {
    await page.goto('/index.html?reset=1');
    await page.waitForLoadState('networkidle');
    await ensureNormalMode(page);
    await page.waitForFunction(() => !!(window.ZWWorkbenchShell && window.ZWWorkbenchWiki), { timeout: 15000 });
    await pinWorkbenchHeader(page);

    // 1. Left Pane open -> left-edge hover does not trigger data-edge-hover-left
    await page.click('#zw-header-left-toggle');
    await expect(page.locator('#zw-left-pane')).toBeVisible();
    await page.mouse.move(2, 240);
    await page.waitForTimeout(150);
    await expect(page.locator('html')).not.toHaveAttribute('data-edge-hover-left', 'true');
    await expect(page.locator('#sidebar')).not.toHaveClass(/open/);
    await page.click('#zw-header-left-toggle');
    await expect(page.locator('#zw-left-pane')).toBeHidden();

    // 2. Zen immersion active -> left-edge hover does not trigger data-edge-hover-left
    await page.keyboard.press('Alt+Shift+Z');
    await expect(page.locator('html')).toHaveAttribute('data-zen-immersion', 'true');
    await page.mouse.move(2, 240);
    await page.waitForTimeout(150);
    await expect(page.locator('html')).not.toHaveAttribute('data-edge-hover-left', 'true');
    await expect(page.locator('#sidebar')).not.toHaveClass(/open/);
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).not.toHaveAttribute('data-zen-immersion', 'true');

    // 3. 2-Column Story Wiki Sheet open -> left-edge hover does not trigger data-edge-hover-left
    await page.click('#zw-header-wiki-btn');
    await page.click('#zw-right-expand-wiki');
    await expect(page.locator('#zw-wiki-sheet')).toBeVisible();
    await page.mouse.move(2, 240);
    await page.waitForTimeout(150);
    await expect(page.locator('html')).not.toHaveAttribute('data-edge-hover-left', 'true');
    await expect(page.locator('#sidebar')).not.toHaveClass(/open/);
  });

  test('Stage-2 legacy gadget drawer fallback stays mutually exclusive and Local Mods stay reachable', async ({ page }) => {
    await page.goto('/index.html?reset=1');
    await page.waitForLoadState('networkidle');
    await ensureNormalMode(page);
    await page.waitForFunction(() => !!(window.ZWWorkbenchShell && window.ZWWorkbenchSettings), { timeout: 15000 });
    await pinWorkbenchHeader(page);

    // Open Left Pane then fallback to Legacy Gadgets (#sidebar)
    await page.click('#zw-header-left-toggle');
    await expect(page.locator('#zw-left-pane')).toBeVisible();
    await page.click('#zw-left-legacy-gadgets-btn');
    await expect(page.locator('html')).not.toHaveAttribute('data-left-pane-open', 'true');
    await expect(page.locator('#sidebar')).toHaveClass(/open/);

    // Close legacy sidebar cleanly and check Local Mod toggle inside Live Settings Modal
    await page.keyboard.press('Alt+1');
    await expect(page.locator('#sidebar')).not.toHaveClass(/open/);

    await page.click('#zw-header-settings-btn');
    await expect(page.locator('#settings-modal')).toBeVisible();
    await expect(page.locator('#settings-gadgets-panel [data-plugin-toggle]').first()).toBeVisible();
  });

  test('Electron menu bridge routes Workbench left pane, right tabs, and Zen immersion commands', async ({ page }) => {
    await page.addInitScript(() => {
      const noop = () => {};
      let menuHandler = null;
      window.__fireMockMenuCommand = function (channel, ...args) {
        if (typeof menuHandler === 'function') menuHandler(channel, ...args);
      };
      window.electronAPI = {
        isElectron: true,
        platform: 'win32',
        onMenuCommand: (cb) => { menuHandler = cb; },
        onFileOpened: noop,
        onRequestContentForSave: noop,
        sendSaveContent: noop,
        onFileSaved: noop,
        exportFile: async () => ({ canceled: true }),
        getSystemTheme: async () => 'light',
        onThemeChanged: noop,
        onMoved: noop,
        onUpdateAvailable: noop,
        onUpdateDownloaded: noop,
        installUpdate: noop,
        onUpdaterError: noop,
        minimize: noop,
        maximize: noop,
        close: noop,
        setTitle: noop,
        isMaximized: async () => false,
        onMaximizedChanged: noop,
        toggleFrameless: noop,
        onFramelessChanged: noop
      };
    });

    await page.goto('/index.html?reset=1');
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => !!window.ZWWorkbenchShell, { timeout: 15000 });

    await page.evaluate(() => window.__fireMockMenuCommand('menu:toggle-workbench-left'));
    await expect(page.locator('#zw-left-pane')).toBeVisible();

    await page.evaluate(() => window.__fireMockMenuCommand('menu:toggle-right-wiki'));
    await expect(page.locator('#zw-right-pane')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-right-pane-tab', 'wiki');

    await page.evaluate(() => window.__fireMockMenuCommand('menu:toggle-right-inspector'));
    await expect(page.locator('html')).toHaveAttribute('data-right-pane-tab', 'inspector');

    await page.evaluate(() => window.__fireMockMenuCommand('menu:toggle-zen-immersion'));
    await expect(page.locator('html')).toHaveAttribute('data-zen-immersion', 'true');
    await expect(page.locator('#zw-slim-header')).toBeHidden();
  });
});
