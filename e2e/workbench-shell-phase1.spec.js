// @ts-check
const { test, expect } = require('@playwright/test');
const { ensureNormalMode, pinWorkbenchHeader } = require('./helpers');

async function headerBox(page) {
  return page.locator('#zw-slim-header').boundingBox();
}

async function waitHeaderShown(page) {
  await page.waitForFunction(() => {
    const h = document.getElementById('zw-slim-header');
    return !!h && getComputedStyle(h).visibility === 'visible' && Math.abs(h.getBoundingClientRect().top) < 0.5;
  }, { timeout: 3000 });
}

test.describe('Workbench Shell Phase 1', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await ensureNormalMode(page);
    await page.waitForFunction(() => !!window.ZWWorkbenchShell, { timeout: 15000 });
  });

  test('Phase 4.5: slim header is hidden by default and appears only on demand (top-edge hover, Alt+Shift+H, pin)', async ({ page }) => {
    const header = page.locator('#zw-slim-header');
    const html = page.locator('html');

    // 起動時は本文だけ: ヘッダー・左右ペイン・章見出し枠はすべてしまってある
    await expect(header).toBeHidden();
    await expect(page.locator('#zw-left-pane')).toBeHidden();
    await expect(page.locator('#zw-right-pane')).toBeHidden();
    await expect(page.locator('#zw-chapter-header')).toHaveCount(0);
    const offset = await page.evaluate(() => ({
      headerVar: getComputedStyle(document.documentElement).getPropertyValue('--zw-header-height').trim(),
      appPadTop: getComputedStyle(document.querySelector('.app-container')).paddingTop
    }));
    expect(offset.headerVar).toBe('0px');
    expect(offset.appPadTop).toBe('0px');

    // 上端の狭いホバー帯で出現し、離れると隠れる
    await page.mouse.move(500, 300);
    await page.mouse.move(500, 2);
    await expect(html).toHaveAttribute('data-zw-header-revealed', 'true');
    await waitHeaderShown(page);
    const box = await headerBox(page);
    expect(box).not.toBeNull();
    expect(box.height).toBeCloseTo(38, 1);
    await expect(page.locator('#zw-breadcrumb-doc')).not.toHaveText('');

    await page.mouse.move(500, 400);
    await expect(html).not.toHaveAttribute('data-zw-header-revealed', 'true');
    await expect(header).toBeHidden();

    // キーボード: Alt+Shift+H で出現して先頭ボタンへフォーカス、Esc で隠れて本文へ戻る
    const editorSurface = page.locator('#wysiwyg-editor:visible, #editor:visible').first();
    await editorSurface.click();
    await page.keyboard.press('Alt+Shift+H');
    await waitHeaderShown(page);
    await expect(page.locator('#zw-header-left-toggle')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(header).toBeHidden();
    await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toMatch(/^(wysiwyg-editor|editor)$/);

    // ピン留め中は離れても隠れず、レイアウトをヘッダー分だけ押し下げる
    await page.mouse.move(500, 2);
    await waitHeaderShown(page);
    await page.click('#zw-header-pin-btn');
    await expect(html).toHaveAttribute('data-zw-header-pinned', 'true');
    await expect(page.locator('#zw-header-pin-btn')).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.move(500, 400);
    await page.waitForTimeout(450);
    await expect(header).toBeVisible();
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.app-container')).paddingTop)).toBe('38px');

    await page.mouse.move(500, 10);
    await page.click('#zw-header-pin-btn');
    await expect(html).not.toHaveAttribute('data-zw-header-pinned', 'true');
    await page.mouse.move(500, 400);
    await expect(header).toBeHidden();

    // ピン留めはセッション限り。再読み込み後の既定は非表示
    await page.mouse.move(500, 2);
    await waitHeaderShown(page);
    await page.click('#zw-header-pin-btn');
    await expect(html).toHaveAttribute('data-zw-header-pinned', 'true');
    await page.reload();
    await page.waitForFunction(() => !!window.ZWWorkbenchShell, { timeout: 15000 });
    await expect(html).not.toHaveAttribute('data-zw-header-pinned', 'true');
    await expect(header).toBeHidden();
  });

  test('Reader opens and closes from the same cursor position with matching button tokens', async ({ page }) => {
    await page.mouse.move(500, 2);
    await waitHeaderShown(page);

    const readerBtn = page.locator('#zw-header-reader-btn');
    const btnBox = await readerBtn.boundingBox();
    expect(btnBox).not.toBeNull();
    const cx = btnBox.x + btnBox.width / 2;
    const cy = btnBox.y + btnBox.height / 2;

    await page.mouse.move(cx, cy);
    await page.mouse.click(cx, cy);
    await expect(page.locator('html')).toHaveAttribute('data-reader-overlay-open', 'true');
    await expect(page.locator('#zw-slim-header')).toBeHidden();

    const back = page.locator('#reader-back-fab');
    await expect(back).toBeVisible();
    const backBox = await back.boundingBox();
    expect(backBox).not.toBeNull();
    // 同じ座標: 右端と上端が Reader ボタンと一致し、Reader ボタンの領域を覆う
    expect(Math.abs((backBox.x + backBox.width) - (btnBox.x + btnBox.width))).toBeLessThanOrEqual(1);
    expect(Math.abs(backBox.y - btnBox.y)).toBeLessThanOrEqual(1);
    expect(backBox.height).toBeCloseTo(btnBox.height, 0);
    expect(cx).toBeGreaterThanOrEqual(backBox.x);
    expect(cx).toBeLessThanOrEqual(backBox.x + backBox.width);

    // 同じボタントークン（高さ・文字・角丸・書体）
    const tokens = await page.evaluate(() => {
      const pick = (el) => {
        const cs = getComputedStyle(el);
        return { h: cs.height, fs: cs.fontSize, br: cs.borderTopLeftRadius, ff: cs.fontFamily, shadow: cs.boxShadow };
      };
      return {
        header: pick(document.getElementById('zw-header-reader-btn')),
        back: pick(document.getElementById('reader-back-fab'))
      };
    });
    expect(tokens.back.h).toBe(tokens.header.h);
    expect(tokens.back.fs).toBe(tokens.header.fs);
    expect(tokens.back.br).toBe(tokens.header.br);
    expect(tokens.back.ff).toBe(tokens.header.ff);
    expect(tokens.back.shadow).toBe('none');

    // 同じ位置の再クリックで編集へ戻り、Reader ボタンが同じ位置に戻る
    await page.mouse.click(cx, cy);
    await expect(page.locator('html')).not.toHaveAttribute('data-reader-overlay-open', 'true');
    await waitHeaderShown(page);
    const btnBoxAfter = await readerBtn.boundingBox();
    expect(Math.abs(btnBoxAfter.x - btnBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(btnBoxAfter.y - btnBox.y)).toBeLessThanOrEqual(1);
  });

  test('pinned header triggers Left Nav, Reader, and Palette', async ({ page }) => {
    await pinWorkbenchHeader(page);
    const header = page.locator('#zw-slim-header');

    await page.click('#zw-header-left-toggle');
    await expect(page.locator('html')).toHaveAttribute('data-left-pane-open', 'true');
    await expect(page.locator('#zw-left-pane')).toBeVisible();
    await page.click('#zw-header-left-toggle');
    await expect(page.locator('html')).not.toHaveAttribute('data-left-pane-open', 'true');
    await expect(page.locator('#zw-left-pane')).toBeHidden();

    await page.click('#zw-header-reader-btn');
    await expect(page.locator('html')).toHaveAttribute('data-reader-overlay-open', 'true');
    await expect(header).toBeHidden();
    await page.click('#reader-back-fab');
    await expect(page.locator('html')).not.toHaveAttribute('data-reader-overlay-open', 'true');
    await expect(header).toBeVisible();

    await page.click('#zw-header-palette-btn');
    await expect(page.locator('#command-palette')).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('opens Right Reference Pane, switches tabs, resizes width, persists width, and overlays on narrow desktop', async ({ page }) => {
    await pinWorkbenchHeader(page);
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
    await pinWorkbenchHeader(page);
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
    await pinWorkbenchHeader(page);
    await page.click('#zw-header-wiki-btn');
    await expect(page.locator('#zw-right-pane')).toBeVisible();

    await page.click('#zw-header-zen-btn');
    await expect(page.locator('html')).toHaveAttribute('data-zen-immersion', 'true');
    await expect(page.locator('#zw-slim-header')).toBeHidden();
    await expect(page.locator('#zw-right-pane')).toBeHidden();
    await expect(page.locator('#zw-zen-exit-btn')).toBeVisible();

    // 没入中は上端ホバーでもヘッダーを出さない
    await page.mouse.move(500, 2);
    await page.waitForTimeout(200);
    await expect(page.locator('#zw-slim-header')).toBeHidden();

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
