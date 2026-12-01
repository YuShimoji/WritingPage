// @ts-check
const { test, expect } = require('@playwright/test');
const { ensureNormalMode, pinWorkbenchHeader } = require('./helpers');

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

  test('Phase 4.5: canvas shows body only; chapter rename/delete live in the left nav and meta in the right pane', async ({ page }) => {
    // 執筆面には本文以外を出さない（章バッジ・タイトル枠・区切り線なし）
    await expect(page.locator('#zw-chapter-header')).toHaveCount(0);
    await expect(page.locator('#zw-chapter-meta-trigger')).toHaveCount(0);

    await pinWorkbenchHeader(page);
    await page.click('#zw-header-left-toggle');
    await expect(page.locator('#zw-left-pane')).toBeVisible();

    // 本文 + 2章を作る（章ごとの本文編集）
    const rows = page.locator('#zw-left-chapter-list .zw-lp-chapter-row');
    // 章追加は少し遅れて新しい章へ移るため、移動を待ってから本文を書く
    const addChapterAndWait = async (count) => {
      await page.click('#zw-left-add-chapter');
      await expect(rows).toHaveCount(count);
      await expect(page.locator('#zw-left-chapter-list .zw-lp-chapter-item[aria-current="true"]'))
        .toHaveAttribute('data-zw-chidx', String(count - 1));
      await expect.poll(() => page.evaluate(() => window.ZenWriterEditor.getEditorValue())).toBe('');
    };
    await page.evaluate(() => window.ZenWriterEditor.setContent('序章の本文'));
    await addChapterAndWait(2);
    await page.evaluate(() => window.ZenWriterEditor.setContent('第二章の本文'));
    await addChapterAndWait(3);
    await page.evaluate(() => window.ZenWriterEditor.setContent('第三章の本文'));

    await expect(rows).toHaveCount(3);
    await expect(page.locator('#zw-left-chapter-list .zw-lp-chapter-item[aria-current="true"]')).toHaveAttribute('data-zw-chidx', '2');

    // 章名は左ナビで変更する
    await rows.nth(2).hover();
    await rows.nth(2).locator('[data-zw-ch-rename]').click();
    await page.fill('#zw-left-chapter-list .zw-lp-rename-input', '第三章・霧');
    await page.keyboard.press('Enter');
    await expect(rows.nth(2)).toContainText('第三章・霧');

    // 削除はキャンセルできる
    page.once('dialog', (d) => d.dismiss());
    await rows.nth(2).hover();
    await rows.nth(2).locator('[data-zw-ch-delete]').click();
    await expect(rows).toHaveCount(3);

    // 編集中の章を削除 → 隣の章へ移り、その章の本文を表示する
    let lastDialog = '';
    page.once('dialog', (d) => { lastDialog = d.message(); d.accept(); });
    await rows.nth(2).hover();
    await rows.nth(2).locator('[data-zw-ch-delete]').click();
    await expect(rows).toHaveCount(2);
    expect(lastDialog).toContain('第三章・霧');
    await expect.poll(() => page.evaluate(() => window.ZenWriterEditor.getEditorValue())).toBe('第二章の本文');
    await expect(page.locator('#zw-left-chapter-list .zw-lp-chapter-item[aria-current="true"]')).toContainText('無題の章');

    // 編集していない章を削除 → 編集中の章と本文はそのまま
    page.once('dialog', (d) => d.accept());
    await rows.nth(0).hover();
    await rows.nth(0).locator('[data-zw-ch-delete]').click();
    await expect(rows).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => window.ZenWriterEditor.getEditorValue())).toBe('第二章の本文');

    // 章メタは右ペイン「章情報」で編集し、再読み込み後も保たれる
    await page.click('#zw-header-inspector-btn');
    await expect(page.locator('.zw-right-tab[data-zw-rtab="inspector"]')).toHaveAttribute('aria-selected', 'true');
    await page.fill('#zw-insp-stage', 'stage-mist');
    await page.fill('#zw-insp-place', '霧の回廊');

    const stored = await page.evaluate(() => {
      const s = window.ZenWriterStorage;
      const cs = window.ZWChapterStore;
      const docId = cs.resolveParentDocumentId(s.getCurrentDocId(), s.loadDocuments());
      return cs.getChaptersForDoc(docId).map((c) => ({ content: c.content, ng: c.metadata && c.metadata.narrativegen }));
    });
    expect(stored).toHaveLength(1);
    expect(stored[0].content).toBe('第二章の本文');
    expect(stored[0].ng.stageId).toBe('stage-mist');

    // 最後の章を削除 → 本文は空になり、再読み込みでも章は戻らない
    let lastChapterDialog = '';
    page.once('dialog', (d) => { lastChapterDialog = d.message(); d.accept(); });
    await rows.nth(0).hover();
    await rows.nth(0).locator('[data-zw-ch-delete]').click();
    await expect(rows).toHaveCount(0);
    expect(lastChapterDialog).toContain('最後の章');
    await expect.poll(() => page.evaluate(() => window.ZenWriterEditor.getEditorValue())).toBe('');

    await page.reload();
    await page.waitForFunction(() => !!(window.ZWWorkbenchShell && window.ZWChapterStore && window.ZenWriterEditor), { timeout: 15000 });
    const afterReload = await page.evaluate(() => {
      const s = window.ZenWriterStorage;
      const cs = window.ZWChapterStore;
      const docId = cs.resolveParentDocumentId(s.getCurrentDocId(), s.loadDocuments());
      return { chapters: cs.getChaptersForDoc(docId).length, body: window.ZenWriterEditor.getEditorValue() };
    });
    expect(afterReload.chapters).toBe(0);
    expect(afterReload.body).toBe('');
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

  test('Phase 4.5: empty-state hint sits at the caret start without a box', async ({ page }) => {
    await page.evaluate(() => {
      const ed = document.getElementById('wysiwyg-editor');
      ed.innerHTML = '';
      ed.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const editor = page.locator('#wysiwyg-editor');
    await expect(editor).toHaveAttribute('data-empty', 'true');

    const hint = await page.evaluate(() => {
      const ed = document.getElementById('wysiwyg-editor');
      const cs = getComputedStyle(ed);
      const b = getComputedStyle(ed, '::before');
      return {
        content: b.content,
        left: b.left,
        top: b.top,
        right: b.right,
        border: b.borderTopWidth,
        bg: b.backgroundColor,
        fontSize: b.fontSize,
        edFontSize: cs.fontSize,
        padLeft: cs.paddingLeft,
        padTop: cs.paddingTop
      };
    });
    expect(hint.content).toContain('ここから書き始められます');
    expect(hint.left).toBe(hint.padLeft);
    expect(hint.top).toBe(hint.padTop);
    expect(hint.border).toBe('0px');
    expect(hint.bg).toBe('rgba(0, 0, 0, 0)');
    expect(hint.fontSize).toBe(hint.edFontSize);

    // 最初に入力した文字は案内文と同じ左端・同じ行に置かれる
    await editor.click();
    await page.keyboard.type('あ');
    const pos = await page.evaluate(() => {
      const ed = document.getElementById('wysiwyg-editor');
      const cs = getComputedStyle(ed);
      const er = ed.getBoundingClientRect();
      const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
      const text = walker.nextNode();
      const r = document.createRange();
      r.setStart(text, 0);
      r.setEnd(text, 1);
      const cr = r.getBoundingClientRect();
      const block = text.parentElement.closest('p, div') || ed;
      return {
        charLeft: cr.left,
        charTop: cr.top,
        expectedLeft: er.left + parseFloat(cs.paddingLeft) + parseFloat(getComputedStyle(block).textIndent || '0'),
        hintIndent: parseFloat(getComputedStyle(ed, '::before').textIndent || '0'),
        blockIndent: parseFloat(getComputedStyle(block).textIndent || '0'),
        padTopEdge: er.top + parseFloat(cs.paddingTop),
        lineHeight: parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.8
      };
    });
    expect(Math.abs(pos.charLeft - pos.expectedLeft)).toBeLessThanOrEqual(2);
    expect(pos.hintIndent).toBeCloseTo(pos.blockIndent, 0);
    expect(pos.charTop).toBeGreaterThanOrEqual(pos.padTopEdge - 1);
    expect(pos.charTop).toBeLessThanOrEqual(pos.padTopEdge + pos.lineHeight);
  });
});
