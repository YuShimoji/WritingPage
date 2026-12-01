// @ts-check
const { test, expect } = require('@playwright/test');
const { ensureNormalMode } = require('./helpers');

test.describe('Workbench Shell Phase 4', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/index.html?reset=1');
    await page.waitForLoadState('networkidle');
    await ensureNormalMode(page);
    await page.waitForFunction(() => !!(
      window.ZWWorkbenchShell &&
      window.ZWWorkbenchEditor &&
      window.ZenWriterEditor &&
      window.ZenWriterEditor.richTextEditor
    ), { timeout: 15000 });
    await expect(page.locator('#wysiwyg-editor')).toBeVisible();
  });

  test('Direct editable chapter title syncs bi-directionally, connects meta chips, and persists', async ({ page }) => {
    // Open Left Pane and create a chapter
    await page.click('#zw-header-left-toggle');
    await expect(page.locator('#zw-left-pane')).toBeVisible();
    await page.click('#zw-left-add-chapter');

    const header = page.locator('#zw-chapter-header');
    const titleInput = page.locator('#zw-chapter-title-input');
    await expect(header).toBeVisible();
    await expect(titleInput).toBeVisible();

    // Edit chapter title directly above the writing canvas
    await titleInput.fill('第四章・霧の回廊');
    await expect(page.locator('#zw-breadcrumb-chapter')).toHaveText('第四章・霧の回廊');
    await expect(page.locator('#zw-left-chapter-list .zw-lp-chapter-item[aria-current="true"]')).toContainText('第四章・霧の回廊');

    // Press Enter -> moves focus cleanly to WYSIWYG editor
    await titleInput.press('Enter');
    await expect(page.locator('#wysiwyg-editor')).toBeFocused();

    // Click chapter meta trigger -> opens Right Pane on 章情報 tab
    await page.click('#zw-chapter-meta-trigger');
    await expect(page.locator('#zw-right-pane')).toBeVisible();
    await expect(page.locator('.zw-right-tab[data-zw-rtab="inspector"]')).toHaveAttribute('aria-selected', 'true');

    await page.fill('#zw-insp-stage', 'stage-mist');
    await page.fill('#zw-insp-place', '霧の回廊');

    await expect(page.locator('#zw-chapter-stage-chip')).toBeVisible();
    await expect(page.locator('#zw-chapter-stage-chip')).toHaveText('stage-mist');
    await expect(page.locator('#zw-chapter-place-chip')).toBeVisible();
    await expect(page.locator('#zw-chapter-place-chip')).toHaveText('霧の回廊');

    // Reload and verify title & NarrativeGen chips persist
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => !!(
      window.ZWWorkbenchShell &&
      window.ZWWorkbenchEditor &&
      window.ZenWriterEditor &&
      window.ZenWriterEditor.richTextEditor
    ), { timeout: 15000 });
    await expect(page.locator('#zw-chapter-title-input')).toHaveValue('第四章・霧の回廊');
    await expect(page.locator('#zw-chapter-stage-chip')).toHaveText('stage-mist');
    await expect(page.locator('#zw-chapter-place-chip')).toHaveText('霧の回廊');
  });

  test('IME-safe line-start / slash menu guards mid-sentence and IME input, then inserts blocks', async ({ page }) => {
    const editor = page.locator('#wysiwyg-editor');
    const slashMenu = page.locator('#zw-slash-menu');

    // 1. Mid-sentence '/' must NOT open slash menu
    await page.evaluate(() => {
      const ed = document.getElementById('wysiwyg-editor');
      if (!ed) return;
      ed.innerHTML = '<p>本文の途中</p>';
      const p = ed.querySelector('p');
      const txt = p && p.firstChild;
      const sel = window.getSelection();
      if (sel && txt) {
        const r = document.createRange();
        r.setStart(txt, txt.textContent.length);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      ed.focus();
    });
    await page.keyboard.type('/');
    await expect(slashMenu).toBeHidden();

    // 2. IME composition '/' must NOT open slash menu
    await page.evaluate(() => {
      const ed = document.getElementById('wysiwyg-editor');
      if (!ed) return;
      ed.innerHTML = '<p><br></p>';
      const p = ed.querySelector('p');
      const sel = window.getSelection();
      if (sel && p) {
        const r = document.createRange();
        r.setStart(p, 0);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      ed.focus();
      ed.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
      p.textContent = '/';
      if (sel && p.firstChild) {
        const r2 = document.createRange();
        r2.setStart(p.firstChild, 1);
        r2.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r2);
      }
      ed.dispatchEvent(new InputEvent('input', { bubbles: true, data: '/', isComposing: true }));
    });
    await expect(slashMenu).toBeHidden();
    await page.evaluate(() => {
      const ed = document.getElementById('wysiwyg-editor');
      if (ed) ed.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '/' }));
    });
    await expect(slashMenu).toBeHidden();

    // 3. Real empty line-start '/' opens menu with 5 items; ArrowDown + Enter inserts <hr>
    await page.evaluate(() => {
      const ed = document.getElementById('wysiwyg-editor');
      if (!ed) return;
      ed.innerHTML = '<p><br></p>';
      const p = ed.querySelector('p');
      const sel = window.getSelection();
      if (sel && p) {
        const r = document.createRange();
        r.setStart(p, 0);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      ed.focus();
    });
    await page.keyboard.type('/');
    await expect(slashMenu).toBeVisible();
    await expect(slashMenu.locator('.zw-slash-item')).toHaveCount(5);

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(slashMenu).toBeHidden();
    await expect(editor.locator('hr')).toHaveCount(1);

    const mdAfterHr = await page.evaluate(() => window.ZenWriterEditor.getEditorValue());
    expect(mdAfterHr).toMatch(/(---|\*\s*\*\s*\*|___)/);

    // 4. Typing '/' on the newly created paragraph and clicking 'branch' inserts NarrativeGen link
    await page.keyboard.type('/');
    await expect(slashMenu).toBeVisible();
    await slashMenu.locator('[data-slash-id="branch"]').click();
    await expect(slashMenu).toBeHidden();
    await expect(editor.locator('a.chapter-link')).toHaveText('選択肢テキスト');

    const mdAfterBranch = await page.evaluate(() => window.ZenWriterEditor.getEditorValue());
    expect(mdAfterBranch).toContain('[選択肢テキスト](chapter://)');
  });

  test('Floating toolbar [[Wiki]] button wraps selected text cleanly', async ({ page }) => {
    await page.evaluate(() => {
      const rte = window.ZenWriterEditor && window.ZenWriterEditor.richTextEditor;
      const ed = document.getElementById('wysiwyg-editor');
      if (!ed) return;
      ed.innerHTML = '<p>古い時計塔の鐘が鳴った。</p>';
      const txt = ed.querySelector('p') && ed.querySelector('p').firstChild;
      const sel = window.getSelection();
      if (sel && txt) {
        const r = document.createRange();
        r.setStart(txt, 2);
        r.setEnd(txt, 5); // '時計塔'
        sel.removeAllRanges();
        sel.addRange(r);
      }
      ed.focus();
      if (rte && typeof rte._scheduleFloatingToolbar === 'function') {
        rte._scheduleFloatingToolbar();
      }
      document.dispatchEvent(new Event('selectionchange'));
    });

    const toolbar = page.locator('#wysiwyg-toolbar');
    await expect(toolbar).toHaveAttribute('data-visible', 'true', { timeout: 3000 });
    await page.click('#wysiwyg-wikilink');

    await expect(page.locator('#wysiwyg-editor')).toContainText('古い[[時計塔]]の鐘が鳴った。');
    const md = await page.evaluate(() => window.ZenWriterEditor.getEditorValue());
    expect(md).toContain('[[時計塔]]');
  });

  test('Direct chapter header hides in source textarea mode and returns in WYSIWYG mode', async ({ page }) => {
    await expect(page.locator('#zw-chapter-header')).toBeVisible();

    await page.evaluate(() => {
      window.ZenWriterEditor.richTextEditor.switchToTextarea();
    });
    await expect(page.locator('#zw-chapter-header')).toBeHidden();

    await page.evaluate(() => {
      window.ZenWriterEditor.richTextEditor.switchToWysiwyg();
    });
    await expect(page.locator('#zw-chapter-header')).toBeVisible();
  });
});
