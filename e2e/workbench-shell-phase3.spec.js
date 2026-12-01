// @ts-check
const { test, expect } = require('@playwright/test');
const { ensureNormalMode, pinWorkbenchHeader } = require('./helpers');

test.describe('Workbench Shell Phase 3', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/index.html?reset=1');
    await page.waitForLoadState('networkidle');
    await ensureNormalMode(page);
    await page.waitForFunction(() => !!(
      window.ZWWorkbenchShell &&
      window.ZWWorkbenchWiki &&
      window.ZenWriterEditor &&
      window.ZenWriterEditor.richTextEditor &&
      window.ZenWriterEditor.richTextEditor.isWysiwygMode === true
    ), { timeout: 15000 });
    await pinWorkbenchHeader(page);
  });

  test('2-Column Story Wiki Sheet creates, edits, enforces title uniqueness, shows backlinks, and deletes entries', async ({ page }) => {
    // Seed a chapter mentioning a wiki term so backlinks are detectable
    await page.evaluate(() => {
      const s = window.ZenWriterStorage;
      const cs = window.ZWChapterStore;
      if (!s) return;
      s.createStoryWikiEntry({
        title: '既存用語',
        category: 'term',
        content: '既に登録されている用語です。'
      });
      const docId = cs ? cs.resolveParentDocumentId(s.getCurrentDocId(), s.loadDocuments()) : s.getCurrentDocId();
      if (cs && docId) {
        const chapters = cs.getChaptersForDoc(docId) || [];
        if (chapters.length > 0) {
          cs.updateChapterContent(chapters[0].id, '工房の[[藍染工房]]と[[既存用語]]を確認する。');
        } else {
          cs.createChapter(docId, '第一章 導入', '工房の[[藍染工房]]と[[既存用語]]を確認する。');
        }
      }
    });

    // Open Right Pane -> 広く開く -> 2-Column Sheet
    await page.click('#zw-header-wiki-btn');
    await expect(page.locator('#zw-right-pane')).toBeVisible();

    // Phase 4.5: 「広く開く」は Story Wiki 本文の固定ツールバー内にあり、タブバーはタブ切替で変化しない
    await expect(page.locator('.zw-rp-wiki-toolbar #zw-right-expand-wiki')).toBeVisible();
    await expect(page.locator('.zw-right-pane__header #zw-right-expand-wiki')).toHaveCount(0);
    const tabBarShape = () => page.evaluate(() => {
      const header = document.querySelector('.zw-right-pane__header');
      const visibleChildren = Array.from(header.querySelectorAll('button')).filter((b) => b.offsetParent !== null);
      return { count: visibleChildren.length, width: Math.round(header.querySelector('.zw-right-pane__tabs').getBoundingClientRect().width) };
    });
    const wikiShape = await tabBarShape();
    await page.click('.zw-right-tab[data-zw-rtab="inspector"]');
    expect(await tabBarShape()).toEqual(wikiShape);
    await page.click('.zw-right-tab[data-zw-rtab="wiki"]');
    expect(await tabBarShape()).toEqual(wikiShape);

    await page.click('#zw-right-expand-wiki');

    const sheet = page.locator('#zw-wiki-sheet');
    await expect(sheet).toBeVisible();

    // Create new entry
    await page.click('#zw-ws-new-btn');
    await page.fill('#zw-ws-title', '藍染工房');
    await page.selectOption('#zw-ws-cat', 'location');
    await page.fill('#zw-ws-aliases', '工房, 古町の染屋');
    await page.fill('#zw-ws-tags', '序盤, 拠点');
    await page.fill('#zw-ws-content', '古町の裏通りにある老舗の染物工房。');
    await page.click('#zw-ws-save-btn');
    await expect(page.locator('#zw-ws-status')).toContainText('保存しました');

    // Chapter backlink appears inside the detail view
    await expect(page.locator('.zw-ws-backlinks')).toContainText('第一章 導入');

    // Enforce title uniqueness when trying to rename to an existing entry
    await page.fill('#zw-ws-title', '既存用語');
    await page.click('#zw-ws-save-btn');
    await expect(page.locator('#zw-ws-status')).toHaveAttribute('data-tone', 'error');
    await expect(page.locator('#zw-ws-status')).toContainText('既に存在します');

    // Restore valid title and save
    await page.fill('#zw-ws-title', '藍染工房');
    await page.click('#zw-ws-save-btn');
    await expect(page.locator('#zw-ws-status')).toContainText('保存しました');

    // Reload and verify persistence + Right Pane sync
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => !!window.ZWWorkbenchShell && !!window.ZWWorkbenchWiki, { timeout: 15000 });
    await pinWorkbenchHeader(page);
    await page.click('#zw-header-wiki-btn');
    await expect(page.locator('#zw-right-pane-body')).toContainText('藍染工房');
    await page.locator('#zw-right-pane-body [data-zw-wid]', { hasText: '藍染工房' }).click();
    await expect(page.locator('#zw-right-pane-body')).toContainText('古町の裏通りにある老舗の染物工房');

    // Open sheet from Right Pane and delete the entry
    await page.click('#zw-right-expand-wiki');
    await expect(sheet).toBeVisible();
    await page.locator('#zw-ws-list [data-zw-wsid]', { hasText: '藍染工房' }).click();
    await page.click('#zw-ws-delete-btn');
    await expect(page.locator('#zw-ws-list')).not.toContainText('藍染工房');

    await page.click('#zw-ws-close-btn');
    await expect(sheet).toBeHidden();
  });

  test('Inline [[wikilink]] popover opens non-destructively in rich editor for registered and unregistered terms', async ({ page }) => {
    await expect(page.locator('#wysiwyg-editor')).toBeVisible();
    await page.evaluate(() => {
      const s = window.ZenWriterStorage;
      if (s && typeof s.createStoryWikiEntry === 'function') {
        s.createStoryWikiEntry({
          title: '藍染工房',
          category: 'location',
          content: '朝一番に訪れる古町の染物工房。'
        });
      }
      const wysiwyg = document.getElementById('wysiwyg-editor');
      if (wysiwyg) {
        wysiwyg.innerHTML = '<p>旅人は[[藍染工房]]と[[未登録の道具]]を調べた。</p>';
        wysiwyg.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });

    // Click inside [[藍染工房]] text token
    const registeredCoords = await page.evaluate(() => {
      const wysiwyg = document.getElementById('wysiwyg-editor');
      const walker = document.createTreeWalker(wysiwyg, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const idx = (node.textContent || '').indexOf('[[藍染工房]]');
        if (idx !== -1) {
          const r = document.createRange();
          r.setStart(node, idx + 3);
          r.setEnd(node, idx + 5);
          const rect = r.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
      }
      return null;
    });
    expect(registeredCoords).not.toBeNull();
    await page.mouse.click(registeredCoords.x, registeredCoords.y);

    const popover = page.locator('#zw-wiki-popover');
    await expect(popover).toBeVisible();
    await expect(popover).toContainText('藍染工房');
    await expect(popover).toContainText('朝一番に訪れる古町の染物工房');

    // Non-destructive check: editor retains literal [[藍染工房]]
    await expect(page.locator('#wysiwyg-editor')).toContainText('[[藍染工房]]');

    // "右ペインで開く" routes to Right Reference Pane
    await popover.locator('[data-zw-wp-right]').click();
    await expect(popover).toBeHidden();
    await expect(page.locator('#zw-right-pane')).toBeVisible();
    await expect(page.locator('#zw-right-pane-body')).toContainText('藍染工房');

    // Click unregistered [[未登録の道具]] and create entry via popover
    const unregisteredCoords = await page.evaluate(() => {
      const wysiwyg = document.getElementById('wysiwyg-editor');
      const walker = document.createTreeWalker(wysiwyg, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const idx = (node.textContent || '').indexOf('[[未登録の道具]]');
        if (idx !== -1) {
          const r = document.createRange();
          r.setStart(node, idx + 3);
          r.setEnd(node, idx + 5);
          const rect = r.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
      }
      return null;
    });
    expect(unregisteredCoords).not.toBeNull();
    await page.mouse.click(unregisteredCoords.x, unregisteredCoords.y);

    await expect(popover).toBeVisible();
    await expect(popover).toContainText('未登録の道具');
    await expect(popover).toContainText('項目はまだありません');
    await popover.locator('[data-zw-wp-create]').click();

    await expect(page.locator('#zw-wiki-sheet')).toBeVisible();
    await expect(page.locator('#zw-ws-title')).toHaveValue('未登録の道具');
  });
});
