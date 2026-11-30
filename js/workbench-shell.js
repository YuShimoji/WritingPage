/**
 * workbench-shell.js
 * Phase 1 Workbench Shell Controller:
 * - 1-line slim header + doc/chapter breadcrumb
 * - 3-region layout toggle & resizable right reference pane (Story Wiki / Chapter Inspector / Outline)
 * - Immersion (Zen) mode toggle
 */
(function () {
  'use strict';

  var RIGHT_PANE_WIDTH_KEY = 'zenwriter-right-pane-width';
  var MIN_RIGHT_WIDTH = 280;
  var MAX_RIGHT_WIDTH = 560;
  var DEFAULT_RIGHT_WIDTH = 360;

  var state = {
    rightOpen: false,
    rightTab: 'wiki',
    zen: false,
    wikiSearch: '',
    wikiFilter: 'all',
    activeWikiId: null,
    rightWidth: DEFAULT_RIGHT_WIDTH
  };

  var _refreshTimer = 0;

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (ch) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        '\'': '&#39;'
      }[ch];
    });
  }

  function getStorage() {
    return window.ZenWriterStorage || null;
  }

  function getChapterStore() {
    return window.ZWChapterStore || null;
  }

  function loadSavedRightWidth() {
    try {
      var raw = localStorage.getItem(RIGHT_PANE_WIDTH_KEY);
      var num = raw ? parseInt(raw, 10) : DEFAULT_RIGHT_WIDTH;
      if (!Number.isNaN(num)) {
        return Math.max(MIN_RIGHT_WIDTH, Math.min(MAX_RIGHT_WIDTH, num));
      }
    } catch (_) { /* ignore */ }
    return DEFAULT_RIGHT_WIDTH;
  }

  function applyRightWidth(widthPx) {
    var clamped = Math.max(MIN_RIGHT_WIDTH, Math.min(MAX_RIGHT_WIDTH, Math.round(widthPx)));
    state.rightWidth = clamped;
    document.documentElement.style.setProperty('--zw-right-pane-width', clamped + 'px');
    var resizeHandle = document.getElementById('zw-right-pane-resize');
    if (resizeHandle) {
      resizeHandle.style.right = clamped + 'px';
    }
    try {
      localStorage.setItem(RIGHT_PANE_WIDTH_KEY, String(clamped));
    } catch (_) { /* ignore */ }
  }

  function isLeftPaneOpen() {
    return document.documentElement.getAttribute('data-left-nav-state') === 'category';
  }

  function syncHeaderButtons() {
    var leftBtn = document.getElementById('zw-header-left-toggle');
    var wikiBtn = document.getElementById('zw-header-wiki-btn');
    var inspBtn = document.getElementById('zw-header-inspector-btn');
    var zenBtn = document.getElementById('zw-header-zen-btn');

    if (leftBtn) {
      leftBtn.setAttribute('aria-expanded', isLeftPaneOpen() ? 'true' : 'false');
      leftBtn.setAttribute('aria-pressed', isLeftPaneOpen() ? 'true' : 'false');
    }
    if (wikiBtn) {
      var wikiActive = state.rightOpen && state.rightTab === 'wiki' && !state.zen;
      wikiBtn.setAttribute('aria-pressed', wikiActive ? 'true' : 'false');
    }
    if (inspBtn) {
      var inspActive = state.rightOpen && state.rightTab === 'inspector' && !state.zen;
      inspBtn.setAttribute('aria-pressed', inspActive ? 'true' : 'false');
    }
    if (zenBtn) {
      zenBtn.setAttribute('aria-pressed', state.zen ? 'true' : 'false');
    }
  }

  function resolveCurrentContext() {
    var storage = getStorage();
    var chStore = getChapterStore();
    var docs = (storage && typeof storage.loadDocuments === 'function') ? (storage.loadDocuments() || []) : [];
    var currentId = (storage && typeof storage.getCurrentDocId === 'function') ? storage.getCurrentDocId() : null;
    var currentRecord = docs.find(function (d) { return d && d.id === currentId; }) || null;
    var parentDoc = currentRecord;
    var activeChapter = null;

    if (currentRecord && currentRecord.type === 'chapter') {
      activeChapter = currentRecord;
      parentDoc = docs.find(function (d) { return d && d.id === currentRecord.parentId; }) || null;
    } else if (parentDoc && chStore && typeof chStore.getChaptersForDoc === 'function') {
      var chapters = chStore.getChaptersForDoc(parentDoc.id) || [];
      if (chapters.length > 0) {
        var activeChapterId = null;
        if (window.ZWChapterList && typeof window.ZWChapterList.getActiveChapterId === 'function') {
          activeChapterId = window.ZWChapterList.getActiveChapterId();
        }
        activeChapter = chapters.find(function (c) { return c && c.id === activeChapterId; }) || chapters[0];
      }
    }

    var docName = (parentDoc && parentDoc.name) ? parentDoc.name : '無題';
    var chapterTitle = '';
    if (activeChapter) {
      chapterTitle = (typeof activeChapter.title === 'string' && activeChapter.title.trim())
        ? activeChapter.title.trim()
        : (activeChapter.name || '無題の章');
    } else {
      var firstHeading = document.querySelector('#wysiwyg-editor h1, #wysiwyg-editor h2');
      chapterTitle = (firstHeading && firstHeading.textContent.trim()) ? firstHeading.textContent.trim() : '本文';
    }

    return {
      parentDoc: parentDoc,
      activeChapter: activeChapter,
      docName: docName,
      chapterTitle: chapterTitle
    };
  }

  function refreshBreadcrumb() {
    var ctx = resolveCurrentContext();
    var docEl = document.getElementById('zw-breadcrumb-doc');
    var chEl = document.getElementById('zw-breadcrumb-chapter');
    if (docEl) docEl.textContent = ctx.docName;
    if (chEl) chEl.textContent = ctx.chapterTitle;
  }

  function getEditorText() {
    if (window.ZenWriterEditor && typeof window.ZenWriterEditor.getEditorValue === 'function') {
      return window.ZenWriterEditor.getEditorValue() || '';
    }
    var editor = document.getElementById('editor');
    return editor ? (editor.value || '') : '';
  }

  function renderWikiTab(body) {
    var storage = getStorage();
    var entries = (storage && typeof storage.loadStoryWiki === 'function') ? (storage.loadStoryWiki() || []) : [];
    var categories = [{ id: 'all', label: 'すべて' }];
    var seenCats = new Set();

    if (storage && typeof storage.loadStoryWikiCategories === 'function') {
      (storage.loadStoryWikiCategories() || []).forEach(function (cat) {
        if (cat && cat.id && !seenCats.has(cat.id)) {
          seenCats.add(cat.id);
          categories.push({ id: cat.id, label: cat.label || cat.id });
        }
      });
    }
    entries.forEach(function (entry) {
      var cid = entry && entry.category ? entry.category : 'term';
      if (!seenCats.has(cid)) {
        seenCats.add(cid);
        categories.push({ id: cid, label: cid });
      }
    });

    var q = state.wikiSearch.trim().toLowerCase();
    var filtered = entries.filter(function (entry) {
      if (!entry) return false;
      var catOk = state.wikiFilter === 'all' || (entry.category || 'term') === state.wikiFilter;
      if (!catOk) return false;
      if (!q) return true;
      var hay = ((entry.title || '') + ' ' + (entry.content || '') + ' ' + ((entry.aliases || []).join(' '))).toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    var active = filtered.find(function (e) { return e.id === state.activeWikiId; }) || filtered[0] || null;
    if (active) {
      state.activeWikiId = active.id;
    }

    var catLabelMap = {};
    categories.forEach(function (c) { catLabelMap[c.id] = c.label; });

    var html = [];
    html.push('<div class="zw-rp-row">');
    html.push('<input id="zw-rp-wiki-search" type="text" class="zw-rp-input" placeholder="Wiki 検索..." aria-label="Story Wiki を検索" value="' + escapeHtml(state.wikiSearch) + '" />');
    html.push('<button id="zw-rp-wiki-add" type="button" class="zw-rp-btn">+ Wikiページ</button>');
    html.push('</div>');

    html.push('<div class="zw-rp-pills" role="group" aria-label="カテゴリ絞り込み">');
    categories.forEach(function (cat) {
      var on = state.wikiFilter === cat.id;
      html.push('<button type="button" class="zw-rp-pill" data-zw-wcat="' + escapeHtml(cat.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + escapeHtml(cat.label) + '</button>');
    });
    html.push('</div>');

    if (filtered.length === 0) {
      html.push('<div class="zw-rp-empty">該当する Story Wiki 項目はありません。「+ Wikiページ」または「広く開く」から作成できます。</div>');
    } else {
      html.push('<div class="zw-rp-list" role="listbox" aria-label="Story Wiki 一覧">');
      filtered.forEach(function (entry) {
        var on = active && entry.id === active.id;
        var catText = catLabelMap[entry.category || 'term'] || (entry.category || '用語');
        html.push('<button type="button" class="zw-rp-item" data-zw-wid="' + escapeHtml(entry.id) + '" aria-current="' + (on ? 'true' : 'false') + '">');
        html.push('<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(entry.title || '無題') + '</span>');
        html.push('<span style="color:var(--zw-text-faint);flex-shrink:0;">' + escapeHtml(catText) + '</span>');
        html.push('</button>');
      });
      html.push('</div>');

      if (active) {
        var activeCat = catLabelMap[active.category || 'term'] || (active.category || '用語');
        html.push('<div class="zw-rp-card">');
        html.push('<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">');
        html.push('<h3 class="zw-rp-card__title">' + escapeHtml(active.title || '無題') + '</h3>');
        html.push('<span class="zw-rp-meta-badge">' + escapeHtml(activeCat) + '</span>');
        html.push('</div>');
        if (active.content && active.content.trim()) {
          html.push('<div class="zw-rp-card__body">' + escapeHtml(active.content) + '</div>');
        } else {
          html.push('<div style="color:var(--zw-text-faint);">本文はまだありません。「広く開く」から編集できます。</div>');
        }
        html.push('</div>');
      }
    }

    body.innerHTML = html.join('');
  }

  function extractWikilinks(text) {
    var matches = [];
    var seen = new Set();
    var re = /\[\[([^\]]+)\]\]/g;
    var m;
    while ((m = re.exec(text || '')) !== null) {
      var label = m[1].trim();
      if (label && !seen.has(label)) {
        seen.add(label);
        matches.push(label);
      }
    }
    return matches;
  }

  function renderInspectorTab(body) {
    var ctx = resolveCurrentContext();
    var ch = ctx.activeChapter;
    var ngMeta = (ch && ch.narrativegen && typeof ch.narrativegen === 'object') ? ch.narrativegen : {};
    var links = extractWikilinks(getEditorText());

    var html = [];
    html.push('<div class="zw-rp-card">');
    html.push('<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">');
    html.push('<span style="font-weight:600;">NarrativeGen 章メタ</span>');
    html.push('<span class="zw-rp-meta-badge">wp-ng-0.3</span>');
    html.push('</div>');

    if (!ch) {
      html.push('<div style="color:var(--zw-text-faint);line-height:1.6;">現在の原稿に選択中の章がありません。左ナビのセクション／チャプターから章を作成すると stageId・archetype・place を編集できます。</div>');
    } else {
      html.push('<div style="color:var(--zw-text-muted);font-size:12px;">対象章: <strong>' + escapeHtml(ctx.chapterTitle) + '</strong></div>');
      html.push('<label class="zw-rp-field"><span class="zw-rp-field__label">stageId</span><input id="zw-insp-stage" type="text" class="zw-rp-input" placeholder="例: reception" value="' + escapeHtml(ngMeta.stageId || '') + '" /></label>');
      html.push('<label class="zw-rp-field"><span class="zw-rp-field__label">archetype</span><input id="zw-insp-arch" type="text" class="zw-rp-input" placeholder="例: scene-intake" value="' + escapeHtml(ngMeta.archetype || '') + '" /></label>');
      html.push('<label class="zw-rp-field"><span class="zw-rp-field__label">place</span><input id="zw-insp-place" type="text" class="zw-rp-input" placeholder="例: 古町の染物受付" value="' + escapeHtml(ngMeta.place || '') + '" /></label>');
      html.push('<label style="display:flex;align-items:center;justify-content:space-between;padding-top:4px;cursor:pointer;"><span>書き出し・Reader に含める</span><input id="zw-insp-visible" type="checkbox" ' + (ch.visible === false ? '' : 'checked') + ' /></label>');
    }
    html.push('</div>');

    html.push('<div class="zw-rp-card">');
    html.push('<div style="font-weight:600;">本文内の [[Wikiリンク]]</div>');
    if (links.length === 0) {
      html.push('<div style="color:var(--zw-text-faint);">現在 [[語句]] 形式のリンクは検出されていません。</div>');
    } else {
      html.push('<div class="zw-rp-pills">');
      links.forEach(function (term) {
        html.push('<button type="button" class="zw-rp-pill" data-zw-jump-wiki="' + escapeHtml(term) + '">[[' + escapeHtml(term) + ']]</button>');
      });
      html.push('</div>');
    }
    html.push('</div>');

    body.innerHTML = html.join('');
  }

  function extractHeadings() {
    var wysiwyg = document.getElementById('wysiwyg-editor');
    if (wysiwyg && wysiwyg.style.display !== 'none') {
      var nodes = Array.from(wysiwyg.querySelectorAll('h1, h2, h3'));
      if (nodes.length > 0) {
        return nodes.map(function (el, index) {
          return {
            level: el.tagName,
            text: (el.textContent || '').trim() || '(無題の見出し)',
            index: index
          };
        });
      }
    }
    var lines = getEditorText().split(/\r?\n/);
    var out = [];
    lines.forEach(function (line, lineIndex) {
      var m = /^(#{1,3})\s+(.+)$/.exec(line);
      if (m) {
        out.push({
          level: 'H' + m[1].length,
          text: m[2].trim(),
          lineIndex: lineIndex
        });
      }
    });
    return out;
  }

  function renderOutlineTab(body) {
    var headings = extractHeadings();
    var html = [];
    html.push('<div class="zw-rp-card">');
    html.push('<div style="font-weight:600;">現在の原稿の見出し</div>');
    if (headings.length === 0) {
      html.push('<div style="color:var(--zw-text-faint);">見出し（H1〜H3）はまだありません。</div>');
    } else {
      html.push('<div class="zw-rp-list" style="max-height:none;">');
      headings.forEach(function (h) {
        html.push('<button type="button" class="zw-rp-item" data-zw-heading-idx="' + (h.index != null ? h.index : -1) + '">');
        html.push('<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(h.text) + '</span>');
        html.push('<span style="color:var(--zw-text-faint);flex-shrink:0;">' + escapeHtml(h.level) + '</span>');
        html.push('</button>');
      });
      html.push('</div>');
    }
    html.push('</div>');
    body.innerHTML = html.join('');
  }

  function refreshRightPane() {
    var pane = document.getElementById('zw-right-pane');
    var body = document.getElementById('zw-right-pane-body');
    var expandBtn = document.getElementById('zw-right-expand-wiki');
    if (!pane || !body) return;

    document.querySelectorAll('.zw-right-tab').forEach(function (tab) {
      var active = tab.getAttribute('data-zw-rtab') === state.rightTab;
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    if (expandBtn) {
      expandBtn.hidden = state.rightTab !== 'wiki';
    }

    if (!state.rightOpen) return;

    if (state.rightTab === 'wiki') {
      renderWikiTab(body);
    } else if (state.rightTab === 'inspector') {
      renderInspectorTab(body);
    } else {
      renderOutlineTab(body);
    }
  }

  function applyRightPaneState() {
    var html = document.documentElement;
    var pane = document.getElementById('zw-right-pane');
    if (state.rightOpen && !state.zen) {
      html.setAttribute('data-right-pane-open', 'true');
      html.setAttribute('data-right-pane-tab', state.rightTab);
      if (pane) pane.setAttribute('aria-hidden', 'false');
      refreshRightPane();
    } else {
      html.removeAttribute('data-right-pane-open');
      html.setAttribute('data-right-pane-tab', state.rightTab);
      if (pane) pane.setAttribute('aria-hidden', 'true');
    }
    syncHeaderButtons();
  }

  function openRightPane(tabId) {
    if (tabId) state.rightTab = tabId;
    state.rightOpen = true;
    applyRightPaneState();
  }

  function closeRightPane() {
    state.rightOpen = false;
    applyRightPaneState();
  }

  function toggleRightPane(tabId) {
    if (state.rightOpen && (!tabId || state.rightTab === tabId)) {
      closeRightPane();
    } else {
      openRightPane(tabId || state.rightTab);
    }
  }

  function setRightTab(tabId) {
    if (!tabId) return;
    state.rightTab = tabId;
    if (!state.rightOpen) state.rightOpen = true;
    applyRightPaneState();
  }

  function toggleLeftPane() {
    if (window.sidebarManager && typeof window.sidebarManager.toggleSidebar === 'function') {
      window.sidebarManager.toggleSidebar();
    } else {
      var btn = document.getElementById('toggle-sidebar');
      if (btn) btn.click();
    }
    syncHeaderButtons();
  }

  function expandStoryWiki() {
    if (window.sidebarManager && typeof window.sidebarManager._ensureAccordionGadgetInitialized === 'function') {
      window.sidebarManager._ensureAccordionGadgetInitialized('structure');
    }
    if (state.activeWikiId) {
      document.dispatchEvent(new CustomEvent('swiki-open-entry', { detail: { entryId: state.activeWikiId } }));
      return;
    }
    var expandBtn = document.querySelector('#structure-gadgets-panel .swiki-btn-expand');
    if (expandBtn) {
      expandBtn.click();
      return;
    }
    if (window.sidebarManager && typeof window.sidebarManager.activateSidebarGroup === 'function') {
      window.sidebarManager.activateSidebarGroup('structure');
    }
  }

  function focusEditorSurface() {
    var wysiwyg = document.getElementById('wysiwyg-editor');
    if (wysiwyg && wysiwyg.style.display !== 'none') {
      wysiwyg.focus();
      return;
    }
    var editor = document.getElementById('editor');
    if (editor) editor.focus();
  }

  function toggleZenMode(force) {
    var next = typeof force === 'boolean' ? force : !state.zen;
    state.zen = next;
    if (next) {
      document.documentElement.setAttribute('data-zen-immersion', 'true');
    } else {
      document.documentElement.removeAttribute('data-zen-immersion');
    }
    applyRightPaneState();
    syncHeaderButtons();
    if (!next) {
      focusEditorSurface();
    } else {
      focusEditorSurface();
    }
  }

  function bindRightPaneEvents() {
    var tabsContainer = document.querySelector('.zw-right-pane__tabs');
    if (tabsContainer) {
      tabsContainer.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-zw-rtab]');
        if (!btn) return;
        setRightTab(btn.getAttribute('data-zw-rtab'));
      });
    }

    var closeBtn = document.getElementById('zw-right-close');
    if (closeBtn) closeBtn.addEventListener('click', closeRightPane);

    var expandBtn = document.getElementById('zw-right-expand-wiki');
    if (expandBtn) expandBtn.addEventListener('click', expandStoryWiki);

    var body = document.getElementById('zw-right-pane-body');
    if (!body) return;

    body.addEventListener('click', function (e) {
      var catBtn = e.target.closest('[data-zw-wcat]');
      if (catBtn) {
        state.wikiFilter = catBtn.getAttribute('data-zw-wcat') || 'all';
        refreshRightPane();
        return;
      }
      var itemBtn = e.target.closest('[data-zw-wid]');
      if (itemBtn) {
        state.activeWikiId = itemBtn.getAttribute('data-zw-wid');
        refreshRightPane();
        return;
      }
      var addBtn = e.target.closest('#zw-rp-wiki-add');
      if (addBtn) {
        var storage = getStorage();
        if (storage && typeof storage.createStoryWikiEntry === 'function') {
          var created = storage.createStoryWikiEntry({
            title: '新しい設定 ' + new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }),
            category: state.wikiFilter === 'all' ? 'term' : state.wikiFilter,
            content: ''
          });
          if (created && created.id) {
            state.activeWikiId = created.id;
            refreshRightPane();
          }
        }
        return;
      }
      var jumpWikiBtn = e.target.closest('[data-zw-jump-wiki]');
      if (jumpWikiBtn) {
        state.wikiSearch = jumpWikiBtn.getAttribute('data-zw-jump-wiki') || '';
        setRightTab('wiki');
        return;
      }
      var headingBtn = e.target.closest('[data-zw-heading-idx]');
      if (headingBtn) {
        var idx = parseInt(headingBtn.getAttribute('data-zw-heading-idx'), 10);
        if (!Number.isNaN(idx) && idx >= 0) {
          var wysiwyg = document.getElementById('wysiwyg-editor');
          var target = wysiwyg ? wysiwyg.querySelectorAll('h1, h2, h3')[idx] : null;
          if (target && typeof target.scrollIntoView === 'function') {
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      }
    });

    body.addEventListener('input', function (e) {
      var target = e.target;
      if (!target) return;
      if (target.id === 'zw-rp-wiki-search') {
        state.wikiSearch = target.value || '';
        var selPos = target.selectionStart;
        refreshRightPane();
        var nextInput = document.getElementById('zw-rp-wiki-search');
        if (nextInput) {
          nextInput.focus();
          if (typeof selPos === 'number') {
            nextInput.setSelectionRange(selPos, selPos);
          }
        }
        return;
      }

      if (target.id === 'zw-insp-stage' || target.id === 'zw-insp-arch' || target.id === 'zw-insp-place' || target.id === 'zw-insp-visible') {
        var ctx = resolveCurrentContext();
        var chStore = getChapterStore();
        if (!ctx.activeChapter || !chStore || typeof chStore.updateChapterMeta !== 'function') return;
        var stageEl = document.getElementById('zw-insp-stage');
        var archEl = document.getElementById('zw-insp-arch');
        var placeEl = document.getElementById('zw-insp-place');
        var visEl = document.getElementById('zw-insp-visible');
        var patch = {
          visible: visEl ? !!visEl.checked : true,
          narrativegen: {
            stageId: stageEl ? stageEl.value.trim() : '',
            archetype: archEl ? archEl.value.trim() : '',
            place: placeEl ? placeEl.value.trim() : ''
          }
        };
        chStore.updateChapterMeta(ctx.activeChapter.id, patch);
      }
    });
  }

  function bindResizeHandle() {
    var handle = document.getElementById('zw-right-pane-resize');
    if (!handle) return;

    handle.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      handle.classList.add('is-resizing');
      var startX = e.clientX;
      var startWidth = state.rightWidth;

      function onMove(ev) {
        var delta = startX - ev.clientX;
        applyRightWidth(startWidth + delta);
      }

      function onUp() {
        handle.classList.remove('is-resizing');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      }

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }

  function bindHeaderAndShortcuts() {
    var leftToggle = document.getElementById('zw-header-left-toggle');
    if (leftToggle) leftToggle.addEventListener('click', toggleLeftPane);

    var wikiBtn = document.getElementById('zw-header-wiki-btn');
    if (wikiBtn) {
      wikiBtn.addEventListener('click', function () {
        toggleRightPane('wiki');
      });
    }

    var inspBtn = document.getElementById('zw-header-inspector-btn');
    if (inspBtn) {
      inspBtn.addEventListener('click', function () {
        toggleRightPane('inspector');
      });
    }

    var readerBtn = document.getElementById('zw-header-reader-btn');
    if (readerBtn) {
      readerBtn.addEventListener('click', function () {
        if (window.ZWReaderPreview && typeof window.ZWReaderPreview.toggle === 'function') {
          window.ZWReaderPreview.toggle();
        }
      });
    }

    var paletteBtn = document.getElementById('zw-header-palette-btn');
    if (paletteBtn) {
      paletteBtn.addEventListener('click', function () {
        if (window.commandPalette && typeof window.commandPalette.toggle === 'function') {
          window.commandPalette.toggle();
        } else if (window.commandPalette && typeof window.commandPalette.show === 'function') {
          window.commandPalette.show();
        }
      });
    }

    var zenBtn = document.getElementById('zw-header-zen-btn');
    if (zenBtn) {
      zenBtn.addEventListener('click', function () {
        toggleZenMode();
      });
    }

    var zenExitBtn = document.getElementById('zw-zen-exit-btn');
    if (zenExitBtn) {
      zenExitBtn.addEventListener('click', function () {
        toggleZenMode(false);
      });
    }

    var settingsBtn = document.getElementById('zw-header-settings-btn');
    if (settingsBtn) {
      settingsBtn.addEventListener('click', function () {
        if (window.ZenWriterApp && typeof window.ZenWriterApp.openSettingsModal === 'function') {
          window.ZenWriterApp.openSettingsModal();
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.altKey && e.shiftKey && (e.key === 'Z' || e.key === 'z')) {
        e.preventDefault();
        toggleZenMode();
        return;
      }
      if (e.key === 'Escape' && state.zen) {
        var paletteOpen = window.commandPalette && window.commandPalette.isVisible;
        var readerOpen = document.documentElement.getAttribute('data-reader-overlay-open') === 'true';
        var settingsModal = document.getElementById('settings-modal');
        var settingsOpen = settingsModal && settingsModal.style.display !== 'none';
        if (!paletteOpen && !readerOpen && !settingsOpen) {
          e.preventDefault();
          toggleZenMode(false);
        }
      }
    });
  }

  function scheduleSync() {
    clearTimeout(_refreshTimer);
    _refreshTimer = setTimeout(function () {
      refreshBreadcrumb();
      syncHeaderButtons();
      if (state.rightOpen) {
        refreshRightPane();
      }
    }, 80);
  }

  function bindObservers() {
    var htmlObserver = new MutationObserver(function () {
      syncHeaderButtons();
    });
    htmlObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-left-nav-state', 'data-reader-overlay-open', 'data-zen-immersion']
    });

    var titleEl = document.querySelector('title');
    if (titleEl) {
      var titleObserver = new MutationObserver(scheduleSync);
      titleObserver.observe(titleEl, { childList: true });
    }

    ['ZenWriterSettingsChanged', 'ZenWriterDocumentChanged', 'ZenWriterChapterChanged', 'ZenWriterStoryWikiUpdated'].forEach(function (evtName) {
      window.addEventListener(evtName, scheduleSync);
      document.addEventListener(evtName, scheduleSync);
    });

    var wysiwyg = document.getElementById('wysiwyg-editor');
    var plain = document.getElementById('editor');
    [wysiwyg, plain].forEach(function (el) {
      if (el) el.addEventListener('input', scheduleSync);
    });
  }

  function init() {
    applyRightWidth(loadSavedRightWidth());
    bindRightPaneEvents();
    bindResizeHandle();
    bindHeaderAndShortcuts();
    bindObservers();
    refreshBreadcrumb();
    syncHeaderButtons();

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try {
        window.lucide.createIcons({ icons: window.lucide.icons });
      } catch (_) { /* ignore */ }
    }
  }

  window.ZWWorkbenchShell = {
    toggleLeftPane: toggleLeftPane,
    openRightPane: openRightPane,
    closeRightPane: closeRightPane,
    toggleRightPane: toggleRightPane,
    setRightTab: setRightTab,
    expandStoryWiki: expandStoryWiki,
    toggleZenMode: toggleZenMode,
    refreshBreadcrumb: refreshBreadcrumb,
    refreshRightPane: refreshRightPane
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
