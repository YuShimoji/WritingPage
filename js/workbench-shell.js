/**
 * workbench-shell.js
 * Phase 1 Workbench Shell Controller:
 * - 1-line slim header + doc/chapter breadcrumb
 *   (Phase 4.5: hidden by default; top-edge hover / Alt+Shift+H reveals it, pin keeps it for the session)
 * - 3-region layout toggle & resizable right reference pane (Story Wiki / Chapter Inspector / Outline)
 * - Immersion (Zen) mode toggle
 */
(function () {
  'use strict';

  var LEFT_PANE_WIDTH_KEY = 'zenwriter-left-pane-width';
  var MIN_LEFT_WIDTH = 200;
  var MAX_LEFT_WIDTH = 360;
  var DEFAULT_LEFT_WIDTH = 256;

  var RIGHT_PANE_WIDTH_KEY = 'zenwriter-right-pane-width';
  var MIN_RIGHT_WIDTH = 280;
  var MAX_RIGHT_WIDTH = 560;
  var DEFAULT_RIGHT_WIDTH = 360;

  var state = {
    leftOpen: false,
    leftWidth: DEFAULT_LEFT_WIDTH,
    rightOpen: false,
    rightTab: 'wiki',
    zen: false,
    wikiSearch: '',
    wikiFilter: 'all',
    activeWikiId: null,
    activeChapterId: null,
    rightWidth: DEFAULT_RIGHT_WIDTH,
    headerRevealed: false,
    headerPinned: false
  };

  var _refreshTimer = 0;

  // Phase 4.5: slim header is an on-demand surface.
  var HEADER_REVEAL_EDGE_PX = 6;
  var HEADER_HIDE_MARGIN_PX = 14;
  var HEADER_HIDE_DELAY_MS = 260;
  var _headerHideTimer = 0;
  var _lastPointerY = -1;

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

  function loadSavedLeftWidth() {
    try {
      var raw = localStorage.getItem(LEFT_PANE_WIDTH_KEY);
      var num = raw ? parseInt(raw, 10) : DEFAULT_LEFT_WIDTH;
      if (!Number.isNaN(num)) {
        return Math.max(MIN_LEFT_WIDTH, Math.min(MAX_LEFT_WIDTH, num));
      }
    } catch (_) { /* ignore */ }
    return DEFAULT_LEFT_WIDTH;
  }

  function applyLeftWidth(widthPx) {
    var clamped = Math.max(MIN_LEFT_WIDTH, Math.min(MAX_LEFT_WIDTH, Math.round(widthPx)));
    state.leftWidth = clamped;
    document.documentElement.style.setProperty('--zw-left-pane-width', clamped + 'px');
    var resizeHandle = document.getElementById('zw-left-pane-resize');
    if (resizeHandle) {
      resizeHandle.style.left = clamped + 'px';
    }
    try {
      localStorage.setItem(LEFT_PANE_WIDTH_KEY, String(clamped));
    } catch (_) { /* ignore */ }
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
    return state.leftOpen && !state.zen && document.documentElement.getAttribute('data-left-nav-state') !== 'category';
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

  function getChapterDisplayName(ch) {
    if (!ch) return '無題の章';
    if (typeof ch.name === 'string' && ch.name.trim()) return ch.name.trim();
    if (typeof ch.title === 'string' && ch.title.trim()) return ch.title.trim();
    return '無題の章';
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
        var activeChapterId = state.activeChapterId;
        var sliceEditing = document.documentElement.getAttribute('data-zw-chapter-editor-sync') === 'slice';
        if ((sliceEditing || !activeChapterId) && window.ZWChapterList && typeof window.ZWChapterList.getActiveChapterId === 'function') {
          var listActiveId = window.ZWChapterList.getActiveChapterId();
          if (listActiveId && chapters.some(function (c) { return c && c.id === listActiveId; })) {
            activeChapterId = listActiveId;
            state.activeChapterId = listActiveId;
          }
        }
        activeChapter = chapters.find(function (c) { return c && c.id === activeChapterId; }) || chapters[0];
      }
    }

    var docName = (parentDoc && parentDoc.name) ? parentDoc.name : '無題';
    var chapterTitle = '';
    if (activeChapter) {
      chapterTitle = getChapterDisplayName(activeChapter);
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
    html.push('<div class="zw-rp-row zw-rp-wiki-toolbar">');
    html.push('<input id="zw-rp-wiki-search" type="text" class="zw-rp-input" placeholder="Wiki 検索..." aria-label="Story Wiki を検索" value="' + escapeHtml(state.wikiSearch) + '" />');
    html.push('<button id="zw-rp-wiki-add" type="button" class="zw-rp-btn">+ Wikiページ</button>');
    html.push('<button id="zw-right-expand-wiki" type="button" class="zw-rp-btn zw-rp-btn--with-icon" title="Story Wiki を広い画面（2カラム）で開く" aria-label="Story Wiki を広い画面で開く"><i data-lucide="maximize-2" aria-hidden="true"></i><span>広く開く</span></button>');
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
        var backlinks = (window.ZWWorkbenchWiki && typeof window.ZWWorkbenchWiki.findChapterBacklinks === 'function')
          ? window.ZWWorkbenchWiki.findChapterBacklinks(active)
          : [];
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
        if (backlinks.length > 0) {
          html.push('<div style="padding-top:6px;border-top:1px solid var(--zw-border);display:flex;flex-direction:column;gap:4px;">');
          html.push('<span class="zw-rp-field__label">登場章</span>');
          html.push('<div class="zw-rp-pills">');
          backlinks.forEach(function (b) {
            html.push('<button type="button" class="zw-rp-pill" data-zw-rp-backlink="' + escapeHtml(b.chapterId) + '" data-zw-rp-backidx="' + b.chapterIndex + '">' + escapeHtml(b.title) + '</button>');
          });
          html.push('</div></div>');
        }
        html.push('<div style="display:flex;justify-content:flex-end;padding-top:4px;">');
        html.push('<button type="button" class="zw-lp-link-btn" data-zw-rp-edit-wiki="' + escapeHtml(active.id) + '">編集（広く開く）</button>');
        html.push('</div>');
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
    var ngMeta = (ch && ch.metadata && ch.metadata.narrativegen && typeof ch.metadata.narrativegen === 'object')
      ? ch.metadata.narrativegen
      : {};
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
      html.push('<label style="display:flex;align-items:center;justify-content:space-between;padding-top:4px;cursor:pointer;"><span>書き出し・Reader に含める</span><input id="zw-insp-visible" type="checkbox" ' + (ch.visibility === 'hidden' ? '' : 'checked') + ' /></label>');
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

  function renderPaneIcons(root) {
    if (!root || !window.lucide || typeof window.lucide.createIcons !== 'function') return;
    if (!root.querySelector('i[data-lucide]')) return;
    try {
      window.lucide.createIcons({ icons: window.lucide.icons, root: root });
    } catch (_) { /* ignore */ }
  }

  function refreshRightPane() {
    var pane = document.getElementById('zw-right-pane');
    var body = document.getElementById('zw-right-pane-body');
    if (!pane || !body) return;

    document.querySelectorAll('.zw-right-tab').forEach(function (tab) {
      var active = tab.getAttribute('data-zw-rtab') === state.rightTab;
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    if (!state.rightOpen) return;

    if (state.rightTab === 'wiki') {
      renderWikiTab(body);
      renderPaneIcons(body);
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

  function countPlainChars(text) {
    if (window.EditorUI && typeof window.EditorUI._countPlainChars === 'function') {
      return window.EditorUI._countPlainChars(text || '');
    }
    return String(text || '').replace(/\s+/g, '').length;
  }

  function refreshLeftPane() {
    var docSelect = document.getElementById('zw-left-doc-select');
    var docMeta = document.getElementById('zw-left-doc-meta');
    var chapterList = document.getElementById('zw-left-chapter-list');
    if (!docSelect || !chapterList) return;

    var storage = getStorage();
    var chStore = getChapterStore();
    var docs = (storage && typeof storage.loadDocuments === 'function') ? (storage.loadDocuments() || []) : [];
    var docRecords = docs.filter(function (d) { return d && d.type === 'document'; });
    var ctx = resolveCurrentContext();
    var activeDocId = ctx.parentDoc ? ctx.parentDoc.id : '';

    docSelect.innerHTML = docRecords.map(function (doc) {
      var selected = doc.id === activeDocId ? ' selected' : '';
      return '<option value="' + escapeHtml(doc.id) + '"' + selected + '>' + escapeHtml(doc.name || '無題') + '</option>';
    }).join('');

    var chapters = (activeDocId && chStore && typeof chStore.getChaptersForDoc === 'function')
      ? (chStore.getChaptersForDoc(activeDocId) || [])
      : [];

    if (chapters.length > 0 && (!state.activeChapterId || !chapters.some(function (c) { return c && c.id === state.activeChapterId; }))) {
      state.activeChapterId = (ctx.activeChapter && ctx.activeChapter.id) || chapters[0].id;
    }

    var totalChars = chapters.length > 0
      ? chapters.reduce(function (sum, ch) { return sum + countPlainChars(ch.content || ''); }, 0)
      : countPlainChars(getEditorText());
    if (docMeta) {
      docMeta.textContent = chapters.length + '章 · ' + totalChars + '字';
    }

    if (chapterList.querySelector('.zw-lp-rename-input')) {
      return;
    }

    if (chapters.length === 0) {
      chapterList.innerHTML = '<div class="zw-rp-empty">章がまだありません。「+ 新しい章」から追加できます。</div>';
      return;
    }

    chapterList.innerHTML = chapters.map(function (ch, index) {
      var isActive = ch.id === state.activeChapterId;
      var title = getChapterDisplayName(ch);
      var chars = countPlainChars(ch.content || '');
      var stageId = (ch.metadata && ch.metadata.narrativegen && ch.metadata.narrativegen.stageId)
        ? ch.metadata.narrativegen.stageId
        : '';
      return (
        '<div class="zw-lp-chapter-row" role="listitem">' +
        '<button type="button" class="zw-lp-chapter-item" data-zw-chid="' + escapeHtml(ch.id) + '" data-zw-chidx="' + index + '" aria-current="' + (isActive ? 'true' : 'false') + '">' +
        '<span class="zw-lp-chapter-top">' +
        '<span class="zw-lp-chapter-name">' + escapeHtml(title) + '</span>' +
        '<span class="zw-lp-chapter-count">' + chars + '字</span>' +
        '</span>' +
        (stageId ? '<span class="zw-lp-chapter-stage">stage: ' + escapeHtml(stageId) + '</span>' : '') +
        '</button>' +
        '<span class="zw-lp-chapter-actions">' +
        '<button type="button" class="zw-lp-chapter-rename-btn" data-zw-ch-rename="' + escapeHtml(ch.id) + '" title="章名を変更" aria-label="「' + escapeHtml(title) + '」の章名を変更">&#x270E;</button>' +
        '<button type="button" class="zw-lp-chapter-delete-btn" data-zw-ch-delete="' + escapeHtml(ch.id) + '" title="章を削除" aria-label="「' + escapeHtml(title) + '」を削除"><i data-lucide="trash-2" aria-hidden="true"></i></button>' +
        '</span>' +
        '</div>'
      );
    }).join('');
    renderPaneIcons(chapterList);
  }

  function applyLeftPaneState() {
    var html = document.documentElement;
    var pane = document.getElementById('zw-left-pane');
    if (isLeftPaneOpen()) {
      html.setAttribute('data-left-pane-open', 'true');
      if (pane) pane.setAttribute('aria-hidden', 'false');
      refreshLeftPane();
    } else {
      html.removeAttribute('data-left-pane-open');
      if (pane) pane.setAttribute('aria-hidden', 'true');
    }
    syncHeaderButtons();
  }

  function openLeftPane() {
    if (window.sidebarManager && typeof window.sidebarManager.returnToLeftNavRoot === 'function' &&
      document.documentElement.getAttribute('data-left-nav-state') === 'category') {
      window.sidebarManager.returnToLeftNavRoot({ skipPersist: true });
    }
    state.leftOpen = true;
    applyLeftPaneState();
  }

  function closeLeftPane() {
    state.leftOpen = false;
    var ioPopover = document.getElementById('zw-left-io-popover');
    if (ioPopover) ioPopover.hidden = true;
    var ioBtn = document.getElementById('zw-left-io-btn');
    if (ioBtn) ioBtn.setAttribute('aria-expanded', 'false');
    applyLeftPaneState();
  }

  function toggleLeftPane() {
    if (isLeftPaneOpen()) {
      closeLeftPane();
    } else {
      openLeftPane();
    }
  }

  function selectWikiEntry(entryId) {
    if (!entryId) return;
    state.activeWikiId = entryId;
    if (state.rightOpen && state.rightTab === 'wiki') {
      refreshRightPane();
    }
  }

  function expandStoryWiki() {
    if (window.ZWWorkbenchWiki && typeof window.ZWWorkbenchWiki.openSheet === 'function') {
      window.ZWWorkbenchWiki.openSheet(state.activeWikiId);
      return;
    }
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
      if (!state.headerPinned) setHeaderRevealed(false);
    } else {
      document.documentElement.removeAttribute('data-zen-immersion');
    }
    applyLeftPaneState();
    applyRightPaneState();
    syncHeaderButtons();
    focusEditorSurface();
  }

  function openLiveSettingsModal() {
    if (window.ZWWorkbenchSettings && typeof window.ZWWorkbenchSettings.open === 'function') {
      window.ZWWorkbenchSettings.open();
      return;
    }
    if (window.ZenWriterApp && typeof window.ZenWriterApp.openSettingsModal === 'function') {
      window.ZenWriterApp.openSettingsModal();
    }
  }

  function notifyEditor(message, duration) {
    if (window.ZenWriterEditor && typeof window.ZenWriterEditor.showNotification === 'function') {
      window.ZenWriterEditor.showNotification(message, duration || 1600);
    }
  }

  function switchDocumentById(docId) {
    var storage = getStorage();
    if (!storage || !docId) return;
    var docs = storage.loadDocuments() || [];
    var doc = docs.find(function (d) { return d && d.id === docId && d.type === 'document'; });
    if (!doc) return;

    if (window.ZWContentGuard && typeof window.ZWContentGuard.prepareDocumentSwitch === 'function') {
      if (!window.ZWContentGuard.prepareDocumentSwitch(docId, { confirmIfDirty: true })) return;
    } else if (typeof storage.saveContent === 'function') {
      storage.saveContent(getEditorText());
    }

    storage.setCurrentDocId(docId);
    state.activeChapterId = null;

    if (window.ZenWriterEditor && typeof window.ZenWriterEditor.setContent === 'function') {
      window.ZenWriterEditor.setContent(doc.content || '');
    } else {
      storage.saveContent(doc.content || '');
    }

    try {
      window.dispatchEvent(new CustomEvent('ZWDocumentsChanged', { detail: { docs: storage.loadDocuments() || [] } }));
      window.dispatchEvent(new CustomEvent('ZenWriterDocumentChanged'));
    } catch (_) { /* ignore */ }

    refreshBreadcrumb();
    refreshLeftPane();
    if (state.rightOpen) refreshRightPane();
    notifyEditor('「' + (doc.name || '無題') + '」を開きました');
    focusEditorSurface();
  }

  function createNewDocumentFromLeftPane() {
    var storage = getStorage();
    if (!storage || typeof storage.createDocument !== 'function') return;
    if (window.ZWContentGuard && typeof window.ZWContentGuard.prepareNewDocument === 'function') {
      if (!window.ZWContentGuard.prepareNewDocument()) return;
    }
    var doc = storage.createDocument('無題', '', null);
    if (!doc) return;
    storage.setCurrentDocId(doc.id);
    state.activeChapterId = null;

    if (window.ZenWriterEditor && typeof window.ZenWriterEditor.setContent === 'function') {
      window.ZenWriterEditor.setContent('');
    } else {
      storage.saveContent('');
    }

    try {
      window.dispatchEvent(new CustomEvent('ZWDocumentsChanged', { detail: { docs: storage.loadDocuments() || [] } }));
      window.dispatchEvent(new CustomEvent('ZenWriterDocumentChanged'));
    } catch (_) { /* ignore */ }

    refreshBreadcrumb();
    refreshLeftPane();
    if (state.rightOpen) refreshRightPane();
    notifyEditor('新しい文書を作成しました');
    focusEditorSurface();
  }

  function navigateToChapterFromLeftPane(chapterId, chapterIdx) {
    var chStore = getChapterStore();
    var ctx = resolveCurrentContext();
    if (!ctx.parentDoc || !chStore) return;
    var chapters = chStore.getChaptersForDoc(ctx.parentDoc.id) || [];
    var target = chapters.find(function (c) { return c && c.id === chapterId; }) || chapters[chapterIdx];
    if (!target) return;

    state.activeChapterId = target.id;

    // 章ごとの本文を編集している間（slice / focus）は、執筆面の本文も選んだ章へ切り替える
    var isFocus = document.documentElement.getAttribute('data-ui-mode') === 'focus';
    var isSlice = document.documentElement.getAttribute('data-zw-chapter-editor-sync') === 'slice';
    if ((isFocus || isSlice) && window.ZWChapterList && typeof window.ZWChapterList.navigateToChapterId === 'function') {
      window.ZWChapterList.navigateToChapterId(target.id);
      refreshLeftPane();
      refreshBreadcrumb();
      if (state.rightOpen) refreshRightPane();
      return;
    }

    refreshLeftPane();
    refreshBreadcrumb();
    if (state.rightOpen) refreshRightPane();

    if (isFocus && window.ZWChapterList && typeof window.ZWChapterList.navigateTo === 'function') {
      window.ZWChapterList.navigateTo(chapterIdx);
      return;
    }

    var title = getChapterDisplayName(target);
    var wysiwyg = document.getElementById('wysiwyg-editor');
    if (wysiwyg && wysiwyg.style.display !== 'none') {
      var headings = Array.from(wysiwyg.querySelectorAll('h1, h2, h3, h4, h5, h6'));
      var matchHeading = title !== '無題の章'
        ? headings.find(function (h) { return (h.textContent || '').trim() === title; })
        : headings[chapterIdx];
      if (matchHeading && typeof matchHeading.scrollIntoView === 'function') {
        matchHeading.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      wysiwyg.focus();
    }
  }

  function startInlineChapterRename(chapterId, triggerBtn) {
    var chStore = getChapterStore();
    if (!chStore || typeof chStore.getChapter !== 'function') return;
    var ch = chStore.getChapter(chapterId);
    if (!ch) return;
    var row = triggerBtn ? triggerBtn.closest('.zw-lp-chapter-row') : null;
    if (!row) return;

    var existingInput = row.querySelector('.zw-lp-rename-input');
    if (existingInput) return;

    var itemBtn = row.querySelector('.zw-lp-chapter-item');
    if (!itemBtn) return;

    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'zw-rp-input zw-lp-rename-input';
    input.value = ch.name || ch.title || '';
    input.placeholder = '章タイトルを入力';
    input.setAttribute('aria-label', '章名を変更');

    itemBtn.hidden = true;
    row.insertBefore(input, itemBtn);
    input.focus();
    input.select();

    var committed = false;
    function commit(save) {
      if (committed) return;
      committed = true;
      var nextTitle = input.value.trim();
      input.remove();
      itemBtn.hidden = false;
      if (save && typeof chStore.renameChapter === 'function') {
        chStore.renameChapter(chapterId, nextTitle);
        if (window.ZWChapterList && typeof window.ZWChapterList.refresh === 'function') {
          window.ZWChapterList.refresh();
        }
        try {
          window.dispatchEvent(new CustomEvent('ZWChapterStoreChanged'));
        } catch (_) { /* ignore */ }
      }
      refreshLeftPane();
      refreshBreadcrumb();
      if (state.rightOpen) refreshRightPane();
    }

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        commit(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        commit(false);
      }
    });
    input.addEventListener('blur', function () {
      commit(true);
    });
  }

  /**
   * 左ナビから章を削除する。確認のうえ ZWChapterList 経由で ChapterStore.deleteChapter を呼び、
   * 編集中の章を消した場合は隣の章（無ければ空本文）へ安全に戻す。
   */
  function deleteChapterFromLeftPane(chapterId) {
    var chStore = getChapterStore();
    var ctx = resolveCurrentContext();
    if (!chStore || !ctx.parentDoc || !chapterId) return;
    var chapters = chStore.getChaptersForDoc(ctx.parentDoc.id) || [];
    var target = chapters.find(function (c) { return c && c.id === chapterId; });
    if (!target) return;

    var title = getChapterDisplayName(target);
    var isLast = chapters.length === 1;
    var message = '「' + title + '」を削除しますか？\nこの章の本文も削除され、元に戻せません。' +
      (isLast ? '\n（最後の章のため、削除後の本文は空になります）' : '');
    if (!window.confirm(message)) return;

    var removed = false;
    if (window.ZWChapterList && typeof window.ZWChapterList.deleteChapterById === 'function') {
      removed = window.ZWChapterList.deleteChapterById(chapterId);
    } else if (typeof chStore.deleteChapter === 'function') {
      removed = chStore.deleteChapter(chapterId);
      try {
        window.dispatchEvent(new CustomEvent('ZWChapterStoreChanged'));
      } catch (_) { /* ignore */ }
    }
    if (!removed) {
      notifyEditor('章を削除できませんでした');
      return;
    }

    if (state.activeChapterId === chapterId) state.activeChapterId = null;
    refreshLeftPane();
    refreshBreadcrumb();
    if (state.rightOpen) refreshRightPane();
    notifyEditor('「' + title + '」を削除しました');
  }

  function handleLeftIoAction(action) {
    var storage = getStorage();
    if (!storage) return;
    var chStore = getChapterStore();
    var ctx = resolveCurrentContext();
    var docId = ctx.parentDoc ? ctx.parentDoc.id : (storage.getCurrentDocId ? storage.getCurrentDocId() : null);
    if (docId && chStore && typeof chStore.resolveParentDocumentId === 'function') {
      docId = chStore.resolveParentDocumentId(docId, storage.loadDocuments());
    }

    if (action === 'txt-export') {
      if (typeof storage.exportText === 'function') {
        storage.exportText(getEditorText());
        notifyEditor('TXTを書き出しました');
      }
      return;
    }

    if (action === 'json-export') {
      if (window.ZWContentGuard && typeof window.ZWContentGuard.ensureSaved === 'function') {
        window.ZWContentGuard.ensureSaved({ snapshot: false });
      }
      if (docId && typeof storage.exportProjectJSON === 'function' && storage.exportProjectJSON(docId)) {
        notifyEditor('JSONプロジェクトを書き出しました');
      }
      return;
    }

    if (action === 'json-import') {
      if (typeof storage.importProjectJSONFromFile === 'function') {
        storage.importProjectJSONFromFile().then(function (newDocId) {
          if (newDocId) {
            switchDocumentById(newDocId);
            notifyEditor('プロジェクトを読み込みました');
          } else if (newDocId === null) {
            notifyEditor((window.UILabels && window.UILabels.PROJECT_IMPORT_SAFE_FAILURE) || 'JSON読み込みに失敗しました。現在の文書は保持されています。', 3000);
          }
        });
      }
      return;
    }

    if (action === 'ng-export') {
      if (window.ZWContentGuard && typeof window.ZWContentGuard.ensureSaved === 'function') {
        if (!window.ZWContentGuard.ensureSaved({ snapshot: false })) {
          notifyEditor('現在の原稿を保存できなかったため、書き出しを中止しました', 4000);
          return;
        }
      }
      if (!docId) {
        notifyEditor('ドキュメントが選択されていません');
        return;
      }
      try {
        if (storage.exportProjectJSON(docId, { narrativeGen: true })) {
          notifyEditor('NarrativeGen用の原稿を書き出しました');
        }
      } catch (err) {
        notifyEditor('書き出せません: ' + err.message, 5000);
      }
      return;
    }

    if (action === 'ng-import') {
      if (typeof storage.importProjectJSONFromFile === 'function') {
        storage.importProjectJSONFromFile({ narrativeGen: true }).then(function (newDocId) {
          if (newDocId) switchDocumentById(newDocId);
        }).catch(function (err) {
          notifyEditor('NarrativeGenの原稿を読み込めません: ' + err.message, 5000);
        });
      }
    }
  }

  function bindLeftPaneEvents() {
    var docSelect = document.getElementById('zw-left-doc-select');
    if (docSelect) {
      docSelect.addEventListener('change', function () {
        switchDocumentById(docSelect.value);
      });
    }

    var newDocBtn = document.getElementById('zw-left-new-doc');
    if (newDocBtn) {
      newDocBtn.addEventListener('click', createNewDocumentFromLeftPane);
    }

    var ioBtn = document.getElementById('zw-left-io-btn');
    var ioPopover = document.getElementById('zw-left-io-popover');
    if (ioBtn && ioPopover) {
      ioBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var nextHidden = !ioPopover.hidden;
        ioPopover.hidden = nextHidden;
        ioBtn.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
      });
      ioPopover.addEventListener('click', function (e) {
        var item = e.target.closest('[data-zw-io]');
        if (!item) return;
        ioPopover.hidden = true;
        ioBtn.setAttribute('aria-expanded', 'false');
        handleLeftIoAction(item.getAttribute('data-zw-io'));
      });
      document.addEventListener('click', function (e) {
        if (!ioPopover.hidden && !e.target.closest('#zw-left-io-btn, #zw-left-io-popover')) {
          ioPopover.hidden = true;
          ioBtn.setAttribute('aria-expanded', 'false');
        }
      });
    }

    var chapterList = document.getElementById('zw-left-chapter-list');
    if (chapterList) {
      chapterList.addEventListener('click', function (e) {
        var deleteBtn = e.target.closest('[data-zw-ch-delete]');
        if (deleteBtn) {
          e.stopPropagation();
          deleteChapterFromLeftPane(deleteBtn.getAttribute('data-zw-ch-delete'));
          return;
        }
        var renameBtn = e.target.closest('[data-zw-ch-rename]');
        if (renameBtn) {
          e.stopPropagation();
          startInlineChapterRename(renameBtn.getAttribute('data-zw-ch-rename'), renameBtn);
          return;
        }
        var item = e.target.closest('[data-zw-chid]');
        if (item) {
          var id = item.getAttribute('data-zw-chid');
          var idx = parseInt(item.getAttribute('data-zw-chidx'), 10) || 0;
          navigateToChapterFromLeftPane(id, idx);
        }
      });
    }

    var addChapterBtn = document.getElementById('zw-left-add-chapter');
    if (addChapterBtn) {
      addChapterBtn.addEventListener('click', function () {
        if (window.ZWChapterList && typeof window.ZWChapterList.addChapter === 'function') {
          window.ZWChapterList.addChapter();
        } else {
          var chStore = getChapterStore();
          var ctx = resolveCurrentContext();
          if (chStore && ctx.parentDoc && typeof chStore.createChapter === 'function') {
            chStore.createChapter(ctx.parentDoc.id, '', '');
          }
        }
        refreshLeftPane();
        refreshBreadcrumb();
      });
    }

    var leftSettingsBtn = document.getElementById('zw-left-settings-btn');
    if (leftSettingsBtn) {
      leftSettingsBtn.addEventListener('click', openLiveSettingsModal);
    }

    var legacyBtn = document.getElementById('zw-left-legacy-gadgets-btn');
    if (legacyBtn) {
      legacyBtn.addEventListener('click', function () {
        closeLeftPane();
        if (window.sidebarManager && typeof window.sidebarManager.activateSidebarGroup === 'function') {
          window.sidebarManager.activateSidebarGroup('sections');
        }
      });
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

    var body = document.getElementById('zw-right-pane-body');
    if (!body) return;

    body.addEventListener('click', function (e) {
      if (e.target.closest('#zw-right-expand-wiki')) {
        expandStoryWiki();
        return;
      }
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
          var existing = (typeof storage.loadStoryWiki === 'function') ? (storage.loadStoryWiki() || []) : [];
          var base = '新しい設定';
          var candidate = base;
          var seq = 2;
          while (existing.some(function (it) { return it && String(it.title || '').trim().toLowerCase() === candidate.toLowerCase(); })) {
            candidate = base + ' ' + seq;
            seq += 1;
          }
          var created = storage.createStoryWikiEntry({
            title: candidate,
            category: state.wikiFilter === 'all' ? 'term' : state.wikiFilter,
            content: ''
          });
          if (created && created.id) {
            state.activeWikiId = created.id;
            try { window.dispatchEvent(new CustomEvent('ZenWriterStoryWikiUpdated')); } catch (_) { /* ignore */ }
            refreshRightPane();
          }
        }
        return;
      }
      var editWikiBtn = e.target.closest('[data-zw-rp-edit-wiki]');
      if (editWikiBtn) {
        if (window.ZWWorkbenchWiki && typeof window.ZWWorkbenchWiki.openSheet === 'function') {
          window.ZWWorkbenchWiki.openSheet(editWikiBtn.getAttribute('data-zw-rp-edit-wiki'));
        }
        return;
      }
      var backlinkBtn = e.target.closest('[data-zw-rp-backlink]');
      if (backlinkBtn) {
        navigateToChapterFromLeftPane(
          backlinkBtn.getAttribute('data-zw-rp-backlink'),
          parseInt(backlinkBtn.getAttribute('data-zw-rp-backidx'), 10) || 0
        );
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
        var prevMeta = (ctx.activeChapter.metadata && typeof ctx.activeChapter.metadata === 'object')
          ? ctx.activeChapter.metadata
          : {};
        var patch = {
          visibility: (visEl && !visEl.checked) ? 'hidden' : 'visible',
          metadata: {
            ...prevMeta,
            narrativegen: {
              ...(prevMeta.narrativegen || {}),
              stageId: stageEl ? stageEl.value.trim() : '',
              archetype: archEl ? archEl.value.trim() : '',
              place: placeEl ? placeEl.value.trim() : ''
            }
          }
        };
        chStore.updateChapterMeta(ctx.activeChapter.id, patch);
        if (isLeftPaneOpen()) refreshLeftPane();
      }
    });
  }

  function bindResizeHandle() {
    var leftHandle = document.getElementById('zw-left-pane-resize');
    if (leftHandle) {
      leftHandle.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        leftHandle.classList.add('is-resizing');
        var startX = e.clientX;
        var startWidth = state.leftWidth;

        function onMove(ev) {
          var delta = ev.clientX - startX;
          applyLeftWidth(startWidth + delta);
        }

        function onUp() {
          leftHandle.classList.remove('is-resizing');
          document.removeEventListener('mousemove', onMove);
          document.removeEventListener('mouseup', onUp);
        }

        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
      });
    }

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

  function getHeaderEl() {
    return document.getElementById('zw-slim-header');
  }

  function getHeaderBarHeight() {
    var header = getHeaderEl();
    var h = header ? header.getBoundingClientRect().height : 0;
    return h > 0 ? h : 38;
  }

  function isHeaderSuppressed() {
    var html = document.documentElement;
    return state.zen ||
      html.getAttribute('data-reader-overlay-open') === 'true' ||
      html.getAttribute('data-memo-lab-open') === 'true' ||
      html.getAttribute('data-embed') === 'true';
  }

  function headerHasKeyboardFocus() {
    var header = getHeaderEl();
    var active = document.activeElement;
    if (!header || !active || !header.contains(active)) return false;
    try {
      return active.matches(':focus-visible');
    } catch (_) {
      return true;
    }
  }

  /**
   * Reader の「編集に戻る」をヘッダーの Reader ボタンと同じ画面座標へ置くための基準値。
   * ヘッダーは非表示中も transform/visibility で隠すだけなので、横位置は常に測定できる。
   */
  function updateReaderAnchor() {
    var header = getHeaderEl();
    var btn = document.getElementById('zw-header-reader-btn');
    if (!header || !btn) return;
    var hr = header.getBoundingClientRect();
    var br = btn.getBoundingClientRect();
    if (!br.width || !hr.width) return;
    var rootStyle = document.documentElement.style;
    rootStyle.setProperty('--zw-reader-anchor-right', Math.max(0, Math.round(hr.right - br.right)) + 'px');
    rootStyle.setProperty('--zw-reader-anchor-top', Math.max(0, Math.round(br.top - hr.top)) + 'px');
    rootStyle.setProperty('--zw-reader-anchor-min-width', Math.round(br.width) + 'px');
    rootStyle.setProperty('--zw-reader-anchor-height', Math.round(br.height) + 'px');
  }

  function setHeaderRevealed(next) {
    var html = document.documentElement;
    clearTimeout(_headerHideTimer);
    _headerHideTimer = 0;
    if (state.headerRevealed === next) return;
    state.headerRevealed = next;
    if (next) {
      html.setAttribute('data-zw-header-revealed', 'true');
      updateReaderAnchor();
    } else {
      html.removeAttribute('data-zw-header-revealed');
    }
  }

  function revealHeader() {
    clearTimeout(_headerHideTimer);
    _headerHideTimer = 0;
    if (isHeaderSuppressed()) return;
    setHeaderRevealed(true);
  }

  function canHideHeader() {
    if (state.headerPinned) return false;
    if (headerHasKeyboardFocus()) return false;
    if (_lastPointerY >= 0 && _lastPointerY <= getHeaderBarHeight() + HEADER_HIDE_MARGIN_PX &&
      !isHeaderSuppressed()) {
      return false;
    }
    return true;
  }

  function scheduleHeaderHide(delay) {
    clearTimeout(_headerHideTimer);
    _headerHideTimer = setTimeout(function () {
      _headerHideTimer = 0;
      if (canHideHeader()) setHeaderRevealed(false);
    }, typeof delay === 'number' ? delay : HEADER_HIDE_DELAY_MS);
  }

  function hideHeaderNow() {
    if (state.headerPinned) return;
    setHeaderRevealed(false);
  }

  function setHeaderPinned(next) {
    state.headerPinned = !!next;
    var html = document.documentElement;
    if (state.headerPinned) {
      html.setAttribute('data-zw-header-pinned', 'true');
      setHeaderRevealed(true);
    } else {
      html.removeAttribute('data-zw-header-pinned');
      scheduleHeaderHide();
    }
    var pinBtn = document.getElementById('zw-header-pin-btn');
    if (pinBtn) {
      pinBtn.setAttribute('aria-pressed', state.headerPinned ? 'true' : 'false');
      pinBtn.setAttribute('aria-label', state.headerPinned ? 'ヘッダーの固定表示を解除' : 'ヘッダーを固定表示');
    }
    updateReaderAnchor();
  }

  function toggleHeaderFromKeyboard() {
    var header = getHeaderEl();
    if (state.headerRevealed && header && header.contains(document.activeElement)) {
      hideHeaderNow();
      focusEditorSurface();
      return;
    }
    if (isHeaderSuppressed()) return;
    revealHeader();
    var first = document.getElementById('zw-header-left-toggle');
    if (first) {
      // スタイルを同期確定させてから（visibility: visible になってから）フォーカスを移す
      void window.getComputedStyle(first).visibility;
      first.focus({ focusVisible: true });
    }
  }

  function bindHeaderReveal() {
    var header = getHeaderEl();
    document.addEventListener('mousemove', function (e) {
      _lastPointerY = e.clientY;
      if (e.clientY <= HEADER_REVEAL_EDGE_PX) {
        revealHeader();
        return;
      }
      if (!state.headerRevealed || state.headerPinned) return;
      if (e.clientY > getHeaderBarHeight() + HEADER_HIDE_MARGIN_PX) {
        if (!_headerHideTimer) scheduleHeaderHide();
      } else {
        clearTimeout(_headerHideTimer);
        _headerHideTimer = 0;
      }
    }, { passive: true });

    if (header) {
      header.addEventListener('focusout', function () {
        setTimeout(function () {
          if (state.headerRevealed && !header.contains(document.activeElement)) scheduleHeaderHide(120);
        }, 0);
      });
      header.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !state.headerPinned) {
          e.preventDefault();
          e.stopPropagation();
          hideHeaderNow();
          focusEditorSurface();
        }
      });
    }

    var pinBtn = document.getElementById('zw-header-pin-btn');
    if (pinBtn) {
      pinBtn.addEventListener('click', function () {
        setHeaderPinned(!state.headerPinned);
      });
    }

    window.addEventListener('resize', updateReaderAnchor, { passive: true });
  }

  function handleOverlayTransition() {
    var readerOpen = document.documentElement.getAttribute('data-reader-overlay-open') === 'true';
    if (readerOpen) {
      updateReaderAnchor();
      clearTimeout(_headerHideTimer);
      _headerHideTimer = 0;
      return;
    }
    if (isHeaderSuppressed()) {
      if (!state.headerPinned) setHeaderRevealed(false);
      return;
    }
    // Reader から戻った直後: カーソルがヘッダー帯にあれば Reader ボタンを同じ位置に戻す
    if (_lastPointerY >= 0 && _lastPointerY <= getHeaderBarHeight()) {
      revealHeader();
    } else if (state.headerRevealed) {
      scheduleHeaderHide();
    }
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
      settingsBtn.addEventListener('click', openLiveSettingsModal);
    }

    document.addEventListener('keydown', function (e) {
      if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === 'H' || e.key === 'h' || e.code === 'KeyH')) {
        e.preventDefault();
        toggleHeaderFromKeyboard();
        return;
      }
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
        var wikiSheet = document.getElementById('zw-wiki-sheet');
        var wikiSheetOpen = wikiSheet && !wikiSheet.hidden;
        if (!paletteOpen && !readerOpen && !settingsOpen && !wikiSheetOpen) {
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
      if (isLeftPaneOpen()) {
        refreshLeftPane();
      }
      if (state.rightOpen) {
        refreshRightPane();
      }
    }, 80);
  }

  function bindObservers() {
    var lastReaderOpen = document.documentElement.getAttribute('data-reader-overlay-open') === 'true';
    var htmlObserver = new MutationObserver(function () {
      var readerOpenNow = document.documentElement.getAttribute('data-reader-overlay-open') === 'true';
      if (readerOpenNow !== lastReaderOpen) {
        lastReaderOpen = readerOpenNow;
        handleOverlayTransition();
      }
      if (document.documentElement.getAttribute('data-left-nav-state') === 'category' && state.leftOpen) {
        state.leftOpen = false;
        applyLeftPaneState();
      }
      syncHeaderButtons();
    });
    htmlObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-left-nav-state', 'data-left-pane-open', 'data-reader-overlay-open', 'data-zen-immersion']
    });

    var titleEl = document.querySelector('title');
    if (titleEl) {
      var titleObserver = new MutationObserver(scheduleSync);
      titleObserver.observe(titleEl, { childList: true });
    }

    ['ZenWriterSettingsChanged', 'ZenWriterDocumentChanged', 'ZenWriterChapterChanged', 'ZenWriterStoryWikiUpdated', 'ZWDocumentsChanged', 'ZWChapterStoreChanged'].forEach(function (evtName) {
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
    applyLeftWidth(loadSavedLeftWidth());
    applyRightWidth(loadSavedRightWidth());
    bindLeftPaneEvents();
    bindRightPaneEvents();
    bindResizeHandle();
    bindHeaderAndShortcuts();
    bindHeaderReveal();
    bindObservers();
    refreshBreadcrumb();
    syncHeaderButtons();

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try {
        window.lucide.createIcons({ icons: window.lucide.icons });
      } catch (_) { /* ignore */ }
    }
    updateReaderAnchor();
    // web font / icon 置換後の幅変化に追従
    setTimeout(updateReaderAnchor, 300);
  }

  window.ZWWorkbenchShell = {
    openLeftPane: openLeftPane,
    closeLeftPane: closeLeftPane,
    toggleLeftPane: toggleLeftPane,
    refreshLeftPane: refreshLeftPane,
    navigateToChapter: navigateToChapterFromLeftPane,
    openRightPane: openRightPane,
    closeRightPane: closeRightPane,
    toggleRightPane: toggleRightPane,
    setRightTab: setRightTab,
    selectWikiEntry: selectWikiEntry,
    expandStoryWiki: expandStoryWiki,
    toggleZenMode: toggleZenMode,
    revealHeader: revealHeader,
    hideHeader: hideHeaderNow,
    setHeaderPinned: setHeaderPinned,
    isHeaderPinned: function () { return state.headerPinned; },
    refreshBreadcrumb: refreshBreadcrumb,
    refreshRightPane: refreshRightPane,
    getActiveContext: resolveCurrentContext
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
