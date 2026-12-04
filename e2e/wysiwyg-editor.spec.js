// @ts-nocheck
const { platform } = require('node:os');
const { test, expect } = require('@playwright/test');
const { showFullToolbar, switchToTextareaMode, openSidebarPanel } = require('./helpers');

/** macOS は Meta+Z、それ以外は Control+Z（カスタム Undo） */
async function pressWysiwygUndo(page) {
  const mod = platform() === 'darwin' ? 'Meta' : 'Control';
  await page.keyboard.press(`${mod}+z`);
}

/** カスタム Redo（エディタにフォーカスして送る）。Windows/Linux は Ctrl+Y、macOS は Meta+Shift+Z（アプリ実装に合わせる） */
async function pressWysiwygRedo(page, editor) {
  if (platform() === 'darwin') {
    await editor.press('Meta+Shift+KeyZ');
  } else {
    await editor.press('Control+y');
  }
}

// WYSIWYGエディタ機能テスト (WYSIWYGがデフォルトモード)
test.describe('WYSIWYG Editor', () => {
  // playwright.config の storageState (wysiwyg-mode=false) を上書きし、
  // localStorage未設定状態にすることでWYSIWYGデフォルト動作を得る
  test.use({
    storageState: {
      cookies: [],
      origins: [{
        origin: 'http://127.0.0.1:9080',
        localStorage: [],
      }],
    },
  });

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    // WYSIWYGがデフォルトで有効になるのを待つ
    await page.waitForSelector('#wysiwyg-editor', { state: 'visible', timeout: 10000 });
    await showFullToolbar(page);
    await page.waitForSelector('#toggle-wysiwyg', { state: 'visible' });
  });

  /** textareaモードに切り替えるヘルパー */
  async function switchToTextarea(page) {
    await switchToTextareaMode(page);
  }

  async function resetWysiwygEditor(page, html = '<p><br></p>') {
    await page.waitForFunction(() => !!(window.richTextEditor && typeof window.richTextEditor.resetUndoStack === 'function'));
    await page.evaluate((initialHtml) => {
      const re = window.richTextEditor;
      const editor = re.wysiwygEditor;
      editor.innerHTML = initialHtml;
      re.resetUndoStack();
      editor.focus();
      const target = editor.querySelector('p, div, h1, h2, h3') || editor;
      const range = document.createRange();
      range.selectNodeContents(target);
      range.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }, html);
  }

  async function normalizedEditorText(editor) {
    return editor.evaluate((el) => (el.innerText || el.textContent || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim());
  }

  test('FR-007: Space 境界のあと 1 回の Undo で直後の入力だけ巻き戻る', async ({ page }) => {
    const editor = page.locator('#wysiwyg-editor');
    await editor.click();
    await page.waitForFunction(() => !!(window.richTextEditor && typeof window.richTextEditor.resetUndoStack === 'function'));
    await page.evaluate(() => {
      var re = window.richTextEditor;
      re.wysiwygEditor.innerHTML = '<p><br></p>';
      re.resetUndoStack();
    });
    await editor.click();
    await page.keyboard.type('ab', { delay: 15 });
    await page.waitForTimeout(30);
    await page.keyboard.press('Space');
    await page.keyboard.type('z');
    await page.waitForTimeout(650);
    await pressWysiwygUndo(page);
    const text = await editor.evaluate((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
    expect(text).toMatch(/ab/i);
    expect(text).not.toContain('z');
  });

  test('FR-007: blur で保留バッチ確定後、Undo で直前セグメントまで戻る', async ({ page }) => {
    const editor = page.locator('#wysiwyg-editor');
    await editor.click();
    await page.waitForFunction(() => !!(window.richTextEditor && typeof window.richTextEditor.resetUndoStack === 'function'));
    await page.evaluate(() => {
      var re = window.richTextEditor;
      re.wysiwygEditor.innerHTML = '<p><br></p>';
      re.resetUndoStack();
    });
    await editor.click();
    await page.keyboard.type('first');
    await page.evaluate(() => {
      var el = document.getElementById('wysiwyg-editor');
      if (el) el.blur();
    });
    await page.waitForTimeout(150);
    await editor.click();
    await page.keyboard.type('second');
    await page.waitForTimeout(650);
    await pressWysiwygUndo(page);
    const text = await editor.evaluate((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
    expect(text).toContain('first');
    expect(text).not.toContain('second');
  });

  test('FR-007: Enter 境界のあと 1 回の Undo で次行の入力だけ巻き戻る', async ({ page }) => {
    const editor = page.locator('#wysiwyg-editor');
    await editor.click();
    await page.waitForFunction(() => !!(window.richTextEditor && typeof window.richTextEditor.resetUndoStack === 'function'));
    await page.evaluate(() => {
      var re = window.richTextEditor;
      re.wysiwygEditor.innerHTML = '<p><br></p>';
      re.resetUndoStack();
    });
    await editor.click();
    await page.keyboard.type('aa', { delay: 15 });
    await page.waitForTimeout(30);
    await page.keyboard.press('Enter');
    await page.keyboard.type('bb', { delay: 15 });
    await page.waitForTimeout(650);
    await pressWysiwygUndo(page);
    const text = await editor.evaluate((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
    expect(text).toMatch(/aa/i);
    expect(text).not.toContain('bb');
  });

  test('FR-007: Undo 後に Redo で直前の編集を復元する', async ({ page }) => {
    const editor = page.locator('#wysiwyg-editor');
    await editor.click();
    await page.waitForFunction(() => !!(window.richTextEditor && typeof window.richTextEditor.resetUndoStack === 'function'));
    await page.evaluate(() => {
      var re = window.richTextEditor;
      re.wysiwygEditor.innerHTML = '<p><br></p>';
      re.resetUndoStack();
    });
    await editor.click();
    await page.keyboard.type('ab', { delay: 15 });
    await page.waitForTimeout(30);
    await page.keyboard.press('Space');
    await page.keyboard.type('z');
    await page.waitForTimeout(650);
    await pressWysiwygUndo(page);
    var text = await editor.evaluate((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
    expect(text).not.toContain('z');
    await pressWysiwygRedo(page, editor);
    text = await editor.evaluate((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
    expect(text).toContain('z');
  });

  test('FR-007: 連続 Undo のあと連続 Redo でセグメントを順に復元する', async ({ page }) => {
    const editor = page.locator('#wysiwyg-editor');
    await editor.click();
    await page.waitForFunction(() => !!(window.richTextEditor && typeof window.richTextEditor.resetUndoStack === 'function'));
    await page.evaluate(() => {
      var re = window.richTextEditor;
      re.wysiwygEditor.innerHTML = '<p><br></p>';
      re.resetUndoStack();
    });
    await editor.click();
    await page.keyboard.type('aa', { delay: 15 });
    await page.waitForTimeout(30);
    await page.keyboard.press('Space');
    await page.keyboard.type('bb', { delay: 15 });
    await page.waitForTimeout(30);
    await page.keyboard.press('Space');
    await page.keyboard.type('cc', { delay: 15 });
    await page.waitForTimeout(650);
    await pressWysiwygUndo(page);
    var text = await editor.evaluate((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
    expect(text).not.toContain('cc');
    await pressWysiwygUndo(page);
    text = await editor.evaluate((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
    expect(text).not.toContain('bb');
    await pressWysiwygRedo(page, editor);
    text = await editor.evaluate((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
    expect(text).toContain('bb');
    await pressWysiwygRedo(page, editor);
    text = await editor.evaluate((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
    expect(text).toContain('cc');
  });

  test('FR-007: Space 境界後の長い連続入力は 1 回の Undo でまとめて巻き戻る', async ({ page }) => {
    const editor = page.locator('#wysiwyg-editor');
    await editor.click();
    await page.waitForFunction(() => !!(window.richTextEditor && typeof window.richTextEditor.resetUndoStack === 'function'));
    await page.evaluate(() => {
      var re = window.richTextEditor;
      re.wysiwygEditor.innerHTML = '<p><br></p>';
      re.resetUndoStack();
    });
    await editor.click();
    await page.keyboard.type('base', { delay: 10 });
    await page.waitForTimeout(30);
    await page.keyboard.press('Space');
    const longChunk = 'abcdefghijklmnopqr'; // 17 文字・スペースなし連続入力
    await page.keyboard.type(longChunk, { delay: 8 });
    await page.waitForTimeout(650);
    await pressWysiwygUndo(page);
    const text = await editor.evaluate((el) => (el.innerText || '').replace(/\s+/g, ' ').trim());
    expect(text).toContain('base');
    expect(text).not.toContain('abcdefghijklmnopqr');
  });

  test('FR-008: タイプライター ON かつスクロール可能な本文で input 後 scrollTop がクランプ範囲内', async ({ page }) => {
    await openSidebarPanel(page, 'assist', { expandGadgets: true });
    await page.locator('#assist-gadgets-panel #typewriter-enabled').check();
    await page.waitForTimeout(200);
    const editor = page.locator('#wysiwyg-editor');
    await editor.click();
    await page.waitForFunction(() => !!(window.richTextEditor && window.richTextEditor.wysiwygEditor));
    await page.evaluate(() => {
      var el = document.getElementById('wysiwyg-editor');
      var html = '';
      for (var i = 0; i < 80; i++) {
        html += '<p>line' + i + '</p>';
      }
      el.innerHTML = html;
      el.scrollTop = el.scrollHeight;
    });
    await editor.click();
    await page.evaluate(() => {
      var el = document.getElementById('wysiwyg-editor');
      var range = document.createRange();
      var last = el.querySelector('p:last-child');
      range.selectNodeContents(last);
      range.collapse(false);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });
    await page.keyboard.type('X', { delay: 20 });
    await page.waitForTimeout(100);
    const scrollState = await editor.evaluate((el) => {
      var maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      return { scrollTop: el.scrollTop, maxScroll: maxScroll };
    });
    expect(scrollState.scrollTop).toBeGreaterThanOrEqual(0);
    expect(scrollState.scrollTop).toBeLessThanOrEqual(scrollState.maxScroll + 1);
    await page.locator('#assist-gadgets-panel #typewriter-enabled').uncheck();
    await page.waitForTimeout(150);
  });

  test('タイプライター ON で WYSIWYG に上方向余白（短文アンカー用）が付く', async ({ page }) => {
    await openSidebarPanel(page, 'assist', { expandGadgets: true });
    await page.locator('#assist-gadgets-panel #typewriter-enabled').check();
    await page.waitForTimeout(150);
    var topPad = await page.locator('#wysiwyg-editor').evaluate(function (el) { return el.style.paddingTop; });
    expect(topPad).toMatch(/calc\(/);
    expect(topPad).toMatch(/vh\)/);
    await page.locator('#assist-gadgets-panel #typewriter-enabled').uncheck();
    await page.waitForTimeout(150);
    var cleared = await page.locator('#wysiwyg-editor').evaluate(function (el) { return el.style.paddingTop; });
    expect(cleared).toBe('');
  });

  test('should start in WYSIWYG mode by default', async ({ page }) => {
    const textarea = page.locator('#editor');
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    const wysiwygToolbar = page.locator('#wysiwyg-toolbar');

    // デフォルトでWYSIWYGモード
    await expect(wysiwygEditor).toBeVisible();
    // ツールバーはフローティング化により選択時のみ表示（DOMには存在）
    await expect(wysiwygToolbar).toBeAttached();
    await expect(textarea).not.toBeVisible();
  });

  test('should initialize richtextEnhanced setting and command adapter', async ({ page }) => {
    await page.waitForFunction(() => !!(window.richTextEditor && window.richTextEditor.commandAdapter));

    const state = await page.evaluate(() => {
      const settings = window.ZenWriterStorage && typeof window.ZenWriterStorage.loadSettings === 'function'
        ? window.ZenWriterStorage.loadSettings()
        : {};
      return {
        richtextEnhanced: !!(settings && settings.editor && settings.editor.richtextEnhanced),
        hasAdapter: !!(window.richTextEditor && window.richTextEditor.commandAdapter)
      };
    });

    expect(state.richtextEnhanced).toBe(true);
    expect(state.hasAdapter).toBe(true);
  });

  test('should switch between WYSIWYG and textarea modes', async ({ page }) => {
    const textarea = page.locator('#editor');
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    const wysiwygToolbar = page.locator('#wysiwyg-toolbar');
    const toggleBtn = page.locator('#toggle-wysiwyg');

    // 初期状態: WYSIWYGモード
    await expect(wysiwygEditor).toBeVisible();

    // toggle: WYSIWYG → textarea
    await toggleBtn.dispatchEvent('mousedown');
    await expect(textarea).toBeVisible();
    await expect(wysiwygEditor).not.toBeVisible();
    await expect(wysiwygToolbar).not.toBeVisible();

    // toggle: textarea → WYSIWYG
    await toggleBtn.dispatchEvent('mousedown');
    await expect(wysiwygEditor).toBeVisible();
    await expect(textarea).not.toBeVisible();
    // ツールバーはフローティング化により選択時のみ表示（DOMには存在）
    await expect(wysiwygToolbar).toBeAttached();
  });

  test('should convert Markdown to HTML when switching to WYSIWYG', async ({ page }) => {
    const textarea = page.locator('#editor');
    const toggleBtn = page.locator('#toggle-wysiwyg');

    // まずtextareaモードに切り替え
    await switchToTextarea(page);

    // Markdownテキストを入力
    await textarea.fill('**太字**と*斜体*のテキスト');
    await toggleBtn.dispatchEvent('mousedown');
    await expect(page.locator('#wysiwyg-editor')).toBeVisible();

    // WYSIWYGエディタにHTMLが変換されていることを確認
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    const content = await wysiwygEditor.innerHTML();

    expect(content).toContain('<strong>');
    expect(content).toContain('<em>');
  });

  test('should convert HTML to Markdown when switching to textarea', async ({ page }) => {
    const textarea = page.locator('#editor');

    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await wysiwygEditor.click();

    // WYSIWYGエディタに直接HTMLを入力
    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      editor.innerHTML = '<p><strong>太字</strong>と<em>斜体</em>のテキスト</p>';
    });

    // textareaモードに戻す
    await switchToTextarea(page);

    // Markdownに変換されていることを確認
    const markdown = await textarea.inputValue();
    expect(markdown).toContain('**');
    expect(markdown).toContain('*');
  });

  test('should apply bold formatting in WYSIWYG mode', async ({ page }) => {
    const boldBtn = page.locator('#wysiwyg-bold');
    const wysiwygEditor = page.locator('#wysiwyg-editor');

    await wysiwygEditor.click();
    await wysiwygEditor.fill('太字にするテキスト');

    // テキストを選択
    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const range = document.createRange();
      range.selectNodeContents(editor);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });

    await boldBtn.dispatchEvent('mousedown');

    const content = await wysiwygEditor.innerHTML();
    expect(content).toMatch(/<(strong|b)>/);
  });

  test('should route formatting command through command adapter', async ({ page }) => {
    await page.waitForFunction(() => !!(window.richTextEditor && window.richTextEditor.commandAdapter));

    const boldBtn = page.locator('#wysiwyg-bold');
    const wysiwygEditor = page.locator('#wysiwyg-editor');

    await page.evaluate(() => {
      window.__adapterExecCount = 0;
      const rich = window.richTextEditor;
      if (!rich || !rich.commandAdapter || typeof rich.commandAdapter.execute !== 'function') return;
      const original = rich.commandAdapter.execute.bind(rich.commandAdapter);
      rich.commandAdapter.execute = function () {
        window.__adapterExecCount += 1;
        return original.apply(rich.commandAdapter, arguments);
      };
    });

    await wysiwygEditor.click();
    await wysiwygEditor.fill('adapter経由で太字');

    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const range = document.createRange();
      range.selectNodeContents(editor);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });

    await boldBtn.dispatchEvent('mousedown');

    const calls = await page.evaluate(() => window.__adapterExecCount || 0);
    expect(calls).toBeGreaterThan(0);
  });

  test('should bypass adapter when richtextEnhanced rollback flag is false', async ({ page }) => {
    await page.waitForFunction(() => !!(window.richTextEditor && window.richTextEditor.commandAdapter));

    await page.evaluate(() => {
      const s = window.ZenWriterStorage.loadSettings();
      s.editor = { ...(s.editor || {}), richtextEnhanced: false };
      window.ZenWriterStorage.saveSettings(s);
      window.__adapterCalledWhenRollback = false;
      const rich = window.richTextEditor;
      const original = rich.commandAdapter.execute.bind(rich.commandAdapter);
      rich.commandAdapter.execute = function () {
        window.__adapterCalledWhenRollback = true;
        return original.apply(rich.commandAdapter, arguments);
      };
    });

    const boldBtn = page.locator('#wysiwyg-bold');
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await wysiwygEditor.click();
    await wysiwygEditor.fill('rollback');

    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const range = document.createRange();
      range.selectNodeContents(editor);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });

    await boldBtn.dispatchEvent('mousedown');

    const adapterCalled = await page.evaluate(() => !!window.__adapterCalledWhenRollback);
    const content = await wysiwygEditor.innerHTML();
    expect(adapterCalled).toBeFalsy();
    expect(content).toMatch(/<(strong|b)>/);
  });

  test('should apply italic formatting in WYSIWYG mode', async ({ page }) => {
    const italicBtn = page.locator('#wysiwyg-italic');
    const wysiwygEditor = page.locator('#wysiwyg-editor');

    await wysiwygEditor.click();
    await wysiwygEditor.fill('斜体にするテキスト');

    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const range = document.createRange();
      range.selectNodeContents(editor);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });

    await italicBtn.dispatchEvent('mousedown');

    const content = await wysiwygEditor.innerHTML();
    expect(content).toMatch(/<(em|i)>/);
  });

  test('should apply underline formatting in WYSIWYG mode', async ({ page }) => {
    const underlineBtn = page.locator('#wysiwyg-underline');
    const wysiwygEditor = page.locator('#wysiwyg-editor');

    await wysiwygEditor.click();
    await wysiwygEditor.fill('下線を引くテキスト');

    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const range = document.createRange();
      range.selectNodeContents(editor);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });

    await underlineBtn.dispatchEvent('mousedown');

    const content = await wysiwygEditor.innerHTML();
    expect(content).toContain('<u>');
  });

  test('should insert link in WYSIWYG mode', async ({ page }) => {
    const linkBtn = page.locator('#wysiwyg-link');
    const wysiwygEditor = page.locator('#wysiwyg-editor');

    await wysiwygEditor.click();
    await wysiwygEditor.fill('リンクテキスト');

    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const range = document.createRange();
      range.selectNodeContents(editor);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });

    page.once('dialog', async dialog => {
      expect(dialog.type()).toBe('prompt');
      await dialog.accept('https://example.com');
    });

    await linkBtn.dispatchEvent('mousedown');

    const content = await wysiwygEditor.innerHTML();
    expect(content).toContain('<a');
    expect(content).toContain('href');
  });

  test('should sync content between modes', async ({ page }) => {
    const textarea = page.locator('#editor');
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    const toggleBtn = page.locator('#toggle-wysiwyg');

    // WYSIWYGで編集
    await wysiwygEditor.click();
    await wysiwygEditor.fill('編集されたコンテンツ');

    // textareaモードに戻す
    await switchToTextarea(page);

    // 編集内容が同期されていることを確認
    const textareaContent = await textarea.inputValue();
    expect(textareaContent).toContain('編集されたコンテンツ');

    // textareaで入力
    await textarea.fill('テストコンテンツ');

    // WYSIWYGモードに切り替え
    await toggleBtn.dispatchEvent('mousedown');
    await expect(wysiwygEditor).toBeVisible();

    const wysiwygContent = await wysiwygEditor.textContent();
    expect(wysiwygContent).toContain('テストコンテンツ');
  });

  test('should preserve content when switching modes multiple times', async ({ page }) => {
    const textarea = page.locator('#editor');
    const toggleBtn = page.locator('#toggle-wysiwyg');

    // まずtextareaに切り替え
    await switchToTextarea(page);

    // Markdown入力
    await textarea.fill('**太字**と*斜体*');

    // textarea → WYSIWYG → textarea → WYSIWYG
    await toggleBtn.dispatchEvent('mousedown');
    await expect(page.locator('#wysiwyg-editor')).toBeVisible();

    await toggleBtn.dispatchEvent('mousedown');
    await expect(textarea).toBeVisible();

    await toggleBtn.dispatchEvent('mousedown');
    await expect(page.locator('#wysiwyg-editor')).toBeVisible();

    // 内容が保持されていることを確認
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    const content = await wysiwygEditor.innerHTML();
    expect(content).toContain('太字');
    expect(content).toContain('斜体');
  });

  test('should apply heading H2 block formatting in WYSIWYG mode', async ({ page }) => {
    // richtextEnhanced フラグを有効化
    await page.evaluate(() => {
      const settings = window.ZenWriterStorage.loadSettings();
      settings.editor = { ...(settings.editor || {}), richtextEnhanced: true };
      window.ZenWriterStorage.saveSettings(settings);
    });

    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await wysiwygEditor.click();
    await wysiwygEditor.fill('見出しにするテキスト');

    // テキストを選択
    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const range = document.createRange();
      range.selectNodeContents(editor);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });

    // 見出しドロップダウンを開く
    const headingDropdown = page.locator('.wysiwyg-dropdown[data-dropdown="block-heading"]');
    await headingDropdown.waitFor({ state: 'visible' });

    // H2ボタンをクリック
    const h2Button = headingDropdown.locator('[data-block="h2"]');
    await h2Button.dispatchEvent('mousedown');

    // H2要素が存在することを確認
    const h2Element = wysiwygEditor.locator('h2');
    await expect(h2Element).toBeAttached();
  });

  [
    { marker: '#', tag: 'h1', title: 'Heading One' },
    { marker: '##', tag: 'h2', title: 'Heading Two' },
    { marker: '###', tag: 'h3', title: 'Heading Three' },
  ].forEach(({ marker, tag, title }) => {
    test(`heading shortcut converts ${marker} at line start to ${tag.toUpperCase()}`, async ({ page }) => {
      const wysiwygEditor = page.locator('#wysiwyg-editor');
      await resetWysiwygEditor(page);

      await page.keyboard.type(`${marker} ${title}`);

      await expect(wysiwygEditor.locator(tag)).toHaveText(title);
      await switchToTextarea(page);
      const textareaContent = await page.locator('#editor').inputValue();
      expect(textareaContent).toContain(`${marker} ${title}`);
    });
  });

  // 実画面で見つけた不具合の回帰: 見出しは CSS で太字のため、Enter 時の書式解除が
  // トグルで逆に太字を入れ、見出し直後の段落と保存値（**）を壊していた。
  test('Enter after a heading does not leak bold into the following paragraphs', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await resetWysiwygEditor(page);

    await page.keyboard.type('# Chapter One');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(50);
    await page.keyboard.type('first paragraph');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(50);
    await page.keyboard.type('second paragraph');

    await expect(wysiwygEditor.locator('h1')).toHaveText('Chapter One');
    await expect(wysiwygEditor.locator('b, strong')).toHaveCount(0);
    await switchToTextarea(page);
    const textareaContent = await page.locator('#editor').inputValue();
    expect(textareaContent).toContain('first paragraph');
    expect(textareaContent).not.toContain('**');
  });

  test('Enter still ends an explicit bold run on the next line', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await resetWysiwygEditor(page);

    await page.keyboard.press('Control+b');
    await page.keyboard.type('bold line');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(50);
    await page.keyboard.type('plain line');

    await expect(wysiwygEditor.locator('b, strong')).toHaveText('bold line');
    await switchToTextarea(page);
    const textareaContent = await page.locator('#editor').inputValue();
    expect(textareaContent).toContain('**bold line**');
    expect(textareaContent).not.toContain('**plain line');
  });

  // 実画面で見つけた不具合の回帰: ショートカット振り分けが capture 段階で握りつぶし、
  // 太字・斜体・やり直しが執筆面へ届いていなかった（既存 E2E はボタン経由で検出できない）。
  test('Ctrl+B and Ctrl+I reach the rich editor from the keyboard', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await resetWysiwygEditor(page);

    await page.keyboard.type('alpha');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+b');
    await expect(wysiwygEditor.locator('b, strong')).toHaveText('alpha');
    await page.keyboard.press('Control+i');
    await expect(wysiwygEditor.locator('i, em')).toHaveText('alpha');
  });

  test('Ctrl+Shift+Z redoes instead of asking to restore a snapshot', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await resetWysiwygEditor(page);
    let dialogSeen = false;
    page.on('dialog', async (dialog) => {
      dialogSeen = true;
      await dialog.dismiss();
    });
    await page.evaluate(() => {
      window.ZenWriterStorage.addSnapshot('snapshot that must not be offered');
    });

    await page.keyboard.type('alpha');
    await page.keyboard.press('Space');
    await page.keyboard.type('beta');
    await page.keyboard.press('Control+z');
    await expect(wysiwygEditor).not.toContainText('beta');
    await page.keyboard.press('Control+Shift+z');

    await expect(wysiwygEditor).toContainText('beta');
    expect(dialogSeen).toBe(false);
  });

  test('heading shortcut converts # on the initial empty first line to H1', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await expect(wysiwygEditor).toBeVisible();
    expect(await wysiwygEditor.evaluate((editor) => editor.innerHTML)).toBe('');

    await wysiwygEditor.click();
    await page.keyboard.type('# ');

    await expect(wysiwygEditor.locator('h1')).toBeAttached();
    await expect(wysiwygEditor.locator('h1')).toBeEmpty();
    await expect(wysiwygEditor).not.toContainText('#');
  });

  test('heading shortcut does not convert hashtag text', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await resetWysiwygEditor(page);

    await page.keyboard.type('#hashtag');

    await expect(wysiwygEditor.locator('h1, h2, h3')).toHaveCount(0);
    await expect(wysiwygEditor).toContainText('#hashtag');
  });

  test('heading shortcut only converts at the start of a block', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await resetWysiwygEditor(page);

    await page.keyboard.type('Intro # Heading');

    await expect(wysiwygEditor.locator('h1, h2, h3')).toHaveCount(0);
    await expect(wysiwygEditor).toContainText('Intro # Heading');
  });

  test('heading shortcut ignores unsupported deep heading markers', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await resetWysiwygEditor(page);

    await page.keyboard.type('#### Heading Four');

    await expect(wysiwygEditor.locator('h1, h2, h3, h4')).toHaveCount(0);
    await expect(wysiwygEditor).toContainText('#### Heading Four');
  });

  test('heading shortcut does not run for pasted markdown-looking text', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await resetWysiwygEditor(page);

    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const dt = new DataTransfer();
      dt.setData('text/plain', '# Pasted Heading');
      const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      editor.dispatchEvent(evt);
    });

    await expect(wysiwygEditor.locator('h1, h2, h3')).toHaveCount(0);
    await expect(wysiwygEditor).toContainText('# Pasted Heading');
  });

  test('heading shortcut does not run during IME composition', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await resetWysiwygEditor(page);

    await page.evaluate(() => {
      document.getElementById('wysiwyg-editor').dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    });
    await page.keyboard.type('# Composing Heading');
    await page.evaluate(() => {
      document.getElementById('wysiwyg-editor').dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    });

    await expect(wysiwygEditor.locator('h1, h2, h3')).toHaveCount(0);
    await expect(wysiwygEditor).toContainText('# Composing Heading');
  });

  test('IME compositionend schedules a paint-only repaint without changing content', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await resetWysiwygEditor(page, '<p>日本語入力</p>');

    const state = await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const re = window.richTextEditor;
      const beforeHtml = editor.innerHTML;
      editor.focus();
      const textNode = editor.querySelector('p').firstChild;
      const range = document.createRange();
      range.setStart(textNode, textNode.length);
      range.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      editor.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: 'にほんご' }));
      editor.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本語' }));
      return {
        beforeHtml,
        afterHtml: editor.innerHTML,
        repaintState: editor.getAttribute('data-ime-repaint'),
        isComposing: re._isComposing,
        activeId: document.activeElement && document.activeElement.id,
        selectionInside: !!(sel.rangeCount && editor.contains(sel.getRangeAt(0).commonAncestorContainer))
      };
    });

    expect(state.afterHtml).toBe(state.beforeHtml);
    expect(state.repaintState).toBe('pending');
    expect(state.isComposing).toBe(false);
    expect(state.activeId).toBe('wysiwyg-editor');
    expect(state.selectionInside).toBe(true);

    await page.waitForFunction(() => {
      const editor = document.getElementById('wysiwyg-editor');
      return editor && !editor.hasAttribute('data-ime-repaint');
    });
    await expect(wysiwygEditor).toContainText('日本語入力');
  });

  test('Rich editing keeps native spellcheck off on the contenteditable surface', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    const state = await wysiwygEditor.evaluate((editor) => ({
      spellcheckAttribute: editor.getAttribute('spellcheck'),
      spellcheckProperty: editor.spellcheck
    }));

    expect(state.spellcheckAttribute).toBe('false');
    expect(state.spellcheckProperty).toBe(false);
  });

  test('heading shortcut undo restores the typed marker with one undo', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await resetWysiwygEditor(page);

    await page.keyboard.type('# ');
    await expect(wysiwygEditor.locator('h1')).toBeAttached();

    await pressWysiwygUndo(page);

    await expect(wysiwygEditor.locator('h1, h2, h3')).toHaveCount(0);
    expect(await normalizedEditorText(wysiwygEditor)).toBe('#');
  });

  test('heading shortcut keeps empty heading placeholder out of the active caret flow', async ({ page }) => {
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await resetWysiwygEditor(page);

    await page.keyboard.type('# ');
    const heading = wysiwygEditor.locator('h1');
    await expect(heading).toBeAttached();

    await page.evaluate(() => {
      const h1 = document.querySelector('#wysiwyg-editor h1');
      h1.setAttribute('data-zw-empty-heading', 'true');
      h1.setAttribute('data-placeholder', '章タイトルを入力');
    });

    const focusedState = await heading.evaluate((el) => {
      const style = window.getComputedStyle(el, '::before');
      return {
        activeId: document.activeElement && document.activeElement.id,
        content: style.content,
        position: style.position,
        pointerEvents: style.pointerEvents
      };
    });

    expect(focusedState.activeId).toBe('wysiwyg-editor');
    expect(focusedState.content).toBe('none');
    expect(focusedState.position).toBe('absolute');
    expect(focusedState.pointerEvents).toBe('none');

    await page.locator('#toggle-wysiwyg').focus();
    const blurredState = await heading.evaluate((el) => {
      const style = window.getComputedStyle(el, '::before');
      return {
        activeId: document.activeElement && document.activeElement.id,
        content: style.content,
        position: style.position,
        pointerEvents: style.pointerEvents
      };
    });

    expect(blurredState.activeId).toBe('toggle-wysiwyg');
    expect(blurredState.content).toContain('章タイトルを入力');
    expect(blurredState.position).toBe('absolute');
    expect(blurredState.pointerEvents).toBe('none');
  });

  test('heading shortcut leaves Markdown source round-trip on the existing renderer', async ({ page }) => {
    const textarea = page.locator('#editor');
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    const toggleBtn = page.locator('#toggle-wysiwyg');

    await switchToTextarea(page);
    await textarea.fill(`# Source Heading

## Source Scene

### Source Detail`);

    await toggleBtn.dispatchEvent('mousedown');
    await expect(wysiwygEditor.locator('h1')).toHaveText('Source Heading');
    await expect(wysiwygEditor.locator('h2')).toHaveText('Source Scene');
    await expect(wysiwygEditor.locator('h3')).toHaveText('Source Detail');

    await switchToTextarea(page);
    const textareaContent = await textarea.inputValue();
    expect(textareaContent).toContain('# Source Heading');
    expect(textareaContent).toContain('## Source Scene');
    expect(textareaContent).toContain('### Source Detail');
  });

  test('should apply unordered list UL block formatting in WYSIWYG mode', async ({ page }) => {
    // richtextEnhanced フラグを有効化
    await page.evaluate(() => {
      const settings = window.ZenWriterStorage.loadSettings();
      settings.editor = { ...(settings.editor || {}), richtextEnhanced: true };
      window.ZenWriterStorage.saveSettings(settings);
    });

    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await wysiwygEditor.click();
    await wysiwygEditor.fill('リストにするテキスト');

    // テキストを選択
    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const range = document.createRange();
      range.selectNodeContents(editor);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });

    // リストドロップダウンを開く
    const listDropdown = page.locator('.wysiwyg-dropdown[data-dropdown="block-list"]');
    await listDropdown.waitFor({ state: 'visible' });

    // ULボタンをクリック
    const ulButton = listDropdown.locator('[data-block="ul"]');
    await ulButton.dispatchEvent('mousedown');

    // UL要素が存在することを確認
    const ulElement = wysiwygEditor.locator('ul');
    await expect(ulElement).toBeAttached();
  });

  test('should sanitize dangerous elements in smart paste', async ({ page }) => {
    // richtextEnhanced フラグを有効化
    await page.evaluate(() => {
      const settings = window.ZenWriterStorage.loadSettings();
      settings.editor = { ...(settings.editor || {}), richtextEnhanced: true };
      window.ZenWriterStorage.saveSettings(settings);
    });

    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await wysiwygEditor.click();

    // エディタにフォーカスし、カーソルを配置（テキストを入力して削除でカーソルを確保）
    await wysiwygEditor.fill('init');
    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const range = document.createRange();
      range.selectNodeContents(editor);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });
    await page.keyboard.press('Delete');

    // ClipboardEvent をディスパッチ
    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const dt = new DataTransfer();
      dt.setData('text/html', '<p>Safe</p><script>alert("xss")</script><p onclick="evil()">Bad</p>');
      dt.setData('text/plain', 'Safe Bad');
      const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      editor.dispatchEvent(evt);
    });

    // エディタの innerHTML を確認
    const html = await wysiwygEditor.innerHTML();
    const text = await wysiwygEditor.textContent();

    // 危険な要素が除去されていることを確認
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('onclick');
    // Safeテキストが含まれることを確認
    expect(text).toContain('Safe');
  });

  test('should convert HTML to plain text in plain paste mode', async ({ page }) => {
    // richtextEnhanced フラグを有効化
    await page.evaluate(() => {
      const settings = window.ZenWriterStorage.loadSettings();
      settings.editor = { ...(settings.editor || {}), richtextEnhanced: true };
      window.ZenWriterStorage.saveSettings(settings);
    });

    // プレーンペーストモードを設定
    await page.evaluate(() => {
      localStorage.setItem('zenwriter-wysiwyg-paste-mode', 'plain');
    });

    const wysiwygEditor = page.locator('#wysiwyg-editor');
    await wysiwygEditor.click();

    // エディタにフォーカスし、カーソルを配置
    await wysiwygEditor.fill('init');
    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const range = document.createRange();
      range.selectNodeContents(editor);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });
    await page.keyboard.press('Delete');

    // HTMLを含むClipboardEventをディスパッチ
    await page.evaluate(() => {
      const editor = document.getElementById('wysiwyg-editor');
      const dt = new DataTransfer();
      dt.setData('text/html', '<p><strong>Bold</strong> and <em>Italic</em></p>');
      dt.setData('text/plain', 'Bold and Italic');
      const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      editor.dispatchEvent(evt);
    });

    // エディタの HTML を確認
    const html = await wysiwygEditor.innerHTML();

    // HTMLタグが含まれないことを確認（プレーンテキストのみ）
    expect(html).not.toContain('<strong>');
    expect(html).not.toContain('<em>');
    // プレーンテキストが含まれることを確認
    const text = await wysiwygEditor.textContent();
    expect(text).toContain('Bold and Italic');
  });

  test('should preserve block structure in Markdown round-trip', async ({ page }) => {
    // richtextEnhanced フラグを有効化
    await page.evaluate(() => {
      const settings = window.ZenWriterStorage.loadSettings();
      settings.editor = { ...(settings.editor || {}), richtextEnhanced: true };
      window.ZenWriterStorage.saveSettings(settings);
    });

    const textarea = page.locator('#editor');
    const wysiwygEditor = page.locator('#wysiwyg-editor');
    const toggleBtn = page.locator('#toggle-wysiwyg');

    // まずtextareaモードに切り替え
    await switchToTextarea(page);

    // ブロック要素を含むMarkdownを入力
    const markdownInput = `## 見出し2

- リスト項目1
- リスト項目2

> 引用テキスト`;

    await textarea.fill(markdownInput);

    // WYSIWYGモードに切り替え
    await toggleBtn.dispatchEvent('mousedown');
    await expect(wysiwygEditor).toBeVisible();

    // WYSIWYGエディタ内にブロック要素が含まれることを確認
    const wysiwygContent = await wysiwygEditor.innerHTML();
    expect(wysiwygContent).toContain('<h2>');
    expect(wysiwygContent).toContain('<ul>');
    expect(wysiwygContent).toContain('<li>');
    expect(wysiwygContent).toContain('<blockquote>');

    // テキストエリアモードに戻す
    await switchToTextarea(page);

    // textareaの内容を確認
    const textareaContent = await textarea.inputValue();
    expect(textareaContent).toContain('## 見出し2');
    expect(textareaContent).toMatch(/- +リスト項目/); // スペースの数は変わる可能性があるため正規表現を使用
    expect(textareaContent).toContain('> 引用テキスト');
  });
});
