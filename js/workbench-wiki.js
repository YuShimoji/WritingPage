/**
 * workbench-wiki.js
 * Phase 3 Story Wiki Experience (Option 1):
 * - Spacious 2-Column Center Story Wiki Sheet (#zw-wiki-sheet)
 * - Non-destructive inline [[wikilink]] editorial popover (#zw-wiki-popover)
 * - Chapter backlink resolution and title uniqueness enforcement
 */
(function () {
  'use strict';

  var state = {
    sheetOpen: false,
    search: '',
    category: 'all',
    selectedId: null,
    statusText: '',
    statusTone: 'ok'
  };

  function getStorage() {
    return window.ZenWriterStorage || null;
  }

  function getChapterStore() {
    return window.ZWChapterStore || null;
  }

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

  function loadEntries() {
    var storage = getStorage();
    return (storage && typeof storage.loadStoryWiki === 'function')
      ? (storage.loadStoryWiki() || [])
      : [];
  }

  function loadCategories() {
    var storage = getStorage();
    var cats = (storage && typeof storage.loadStoryWikiCategories === 'function')
      ? (storage.loadStoryWikiCategories() || [])
      : [];
    if (cats.length > 0) return cats;
    return [
      { id: 'character', label: 'キャラクター' },
      { id: 'location', label: '場所' },
      { id: 'item', label: 'アイテム' },
      { id: 'term', label: '用語' }
    ];
  }

  function dispatchWikiUpdated() {
    try {
      window.dispatchEvent(new CustomEvent('ZenWriterStoryWikiUpdated'));
    } catch (_) { /* ignore */ }
  }

  function normalizeTitle(title) {
    return String(title || '').trim().toLowerCase();
  }

  function findTitleConflict(title, excludeId) {
    var norm = normalizeTitle(title);
    if (!norm) return null;
    var entries = loadEntries();
    return entries.find(function (e) {
      if (!e || e.id === excludeId) return false;
      return normalizeTitle(e.title) === norm;
    }) || null;
  }

  function generateUniqueTitle(baseTitle) {
    var base = String(baseTitle || '新しい設定').trim() || '新しい設定';
    if (!findTitleConflict(base, null)) return base;
    var n = 2;
    while (findTitleConflict(base + ' ' + n, null) && n < 200) {
      n += 1;
    }
    return base + ' ' + n;
  }

  function findEntryByIdOrTerm(idOrTerm) {
    var raw = String(idOrTerm || '').trim();
    if (!raw) return null;
    var entries = loadEntries();
    var byId = entries.find(function (e) { return e && e.id === raw; });
    if (byId) return byId;
    var norm = normalizeTitle(raw);
    return entries.find(function (e) {
      if (!e) return false;
      if (normalizeTitle(e.title) === norm) return true;
      return Array.isArray(e.aliases) && e.aliases.some(function (a) { return normalizeTitle(a) === norm; });
    }) || null;
  }

  function findChapterBacklinks(entry) {
    if (!entry || !entry.title) return [];
    var storage = getStorage();
    var chStore = getChapterStore();
    if (!storage || !chStore || typeof storage.getCurrentDocId !== 'function') return [];

    var docs = (typeof storage.loadDocuments === 'function') ? (storage.loadDocuments() || []) : [];
    var rawDocId = storage.getCurrentDocId();
    var parentDocId = typeof chStore.resolveParentDocumentId === 'function'
      ? chStore.resolveParentDocumentId(rawDocId, docs)
      : rawDocId;

    var chapters = (parentDocId && typeof chStore.getChaptersForDoc === 'function')
      ? (chStore.getChaptersForDoc(parentDocId) || [])
      : [];

    var terms = [entry.title].concat(Array.isArray(entry.aliases) ? entry.aliases : [])
      .map(function (t) { return String(t || '').trim(); })
      .filter(Boolean);

    var backlinks = [];
    chapters.forEach(function (ch, idx) {
      var body = String((ch && ch.content) || '');
      var hit = terms.some(function (term) {
        return body.indexOf('[[' + term + ']]') !== -1 ||
          body.indexOf('[[' + term + '|') !== -1 ||
          body.indexOf(term) !== -1;
      });
      if (hit) {
        var name = (ch.name && ch.name.trim()) || (ch.title && ch.title.trim()) || ('第' + (idx + 1) + '章');
        backlinks.push({
          chapterId: ch.id,
          chapterIndex: idx,
          title: name
        });
      }
    });
    return backlinks;
  }

  function setStatus(text, tone) {
    state.statusText = text || '';
    state.statusTone = tone || 'ok';
    var statusEl = document.getElementById('zw-ws-status');
    if (statusEl) {
      statusEl.textContent = state.statusText;
      statusEl.setAttribute('data-tone', state.statusTone);
    }
  }

  function refreshSheet() {
    var sheet = document.getElementById('zw-wiki-sheet');
    if (!sheet || sheet.hidden) return;

    var entries = loadEntries();
    var cats = loadCategories();
    var catLabelMap = {};
    cats.forEach(function (c) {
      if (c && c.id) catLabelMap[c.id] = c.label || c.id;
    });

    var catsEl = document.getElementById('zw-ws-cats');
    var listEl = document.getElementById('zw-ws-list');
    var detailEl = document.getElementById('zw-ws-detail');
    if (!catsEl || !listEl || !detailEl) return;

    var allCats = [{ id: 'all', label: 'すべて' }].concat(cats);
    catsEl.innerHTML = allCats.map(function (c) {
      var active = state.category === c.id;
      return '<button type="button" class="zw-rp-pill" data-zw-wscat="' + escapeHtml(c.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + escapeHtml(c.label || c.id) + '</button>';
    }).join('');

    var q = state.search.trim().toLowerCase();
    var filtered = entries.filter(function (entry) {
      if (!entry) return false;
      var catOk = state.category === 'all' || (entry.category || 'term') === state.category;
      if (!catOk) return false;
      if (!q) return true;
      var hay = ((entry.title || '') + ' ' + (entry.content || '') + ' ' + ((entry.aliases || []).join(' ')) + ' ' + ((entry.tags || []).join(' '))).toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    var active = filtered.find(function (e) { return e.id === state.selectedId; }) || filtered[0] || null;
    state.selectedId = active ? active.id : null;

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="zw-rp-empty">該当する記事はありません</div>';
      detailEl.innerHTML = '<div class="zw-rp-empty" style="max-width:420px;margin:2rem auto;">右上の「+ Wikiページ」から新しい設定項目を作成できます。</div>';
      return;
    }

    listEl.innerHTML = filtered.map(function (entry) {
      var on = active && entry.id === active.id;
      var catLabel = catLabelMap[entry.category || 'term'] || entry.category || '用語';
      return '<button type="button" class="zw-rp-item" data-zw-wsid="' + escapeHtml(entry.id) + '" aria-current="' + (on ? 'true' : 'false') + '">' +
        '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(entry.title || '無題') + '</span>' +
        '<span style="color:var(--zw-text-faint);flex-shrink:0;">' + escapeHtml(catLabel) + '</span>' +
        '</button>';
    }).join('');

    var backlinks = findChapterBacklinks(active);
    var catOptionsHtml = cats.map(function (c) {
      var sel = (active.category || 'term') === c.id ? ' selected' : '';
      return '<option value="' + escapeHtml(c.id) + '"' + sel + '>' + escapeHtml(c.label || c.id) + '</option>';
    }).join('');

    var backlinksHtml = backlinks.length > 0
      ? backlinks.map(function (b) {
        return '<button type="button" class="zw-rp-pill" data-zw-ws-backlink="' + escapeHtml(b.chapterId) + '" data-zw-ws-backidx="' + b.chapterIndex + '">' + escapeHtml(b.title) + '</button>';
      }).join('')
      : '<span style="color:var(--zw-text-faint);font-size:12px;">登場している章はまだ検出されていません</span>';

    detailEl.innerHTML =
      '<div class="zw-ws-form">' +
      '<input id="zw-ws-title" type="text" class="zw-ws-title-input" value="' + escapeHtml(active.title || '') + '" placeholder="用語・人物・場所のタイトル" aria-label="Wikiタイトル" />' +
      '<div class="zw-ws-meta-grid">' +
      '<label class="zw-rp-field"><span class="zw-rp-field__label">カテゴリ</span><select id="zw-ws-cat" class="zw-rp-input" aria-label="カテゴリ">' + catOptionsHtml + '</select></label>' +
      '<label class="zw-rp-field"><span class="zw-rp-field__label">別名 (カンマ区切り)</span><input id="zw-ws-aliases" type="text" class="zw-rp-input" value="' + escapeHtml((active.aliases || []).join(', ')) + '" placeholder="例: 工房, 藍染屋" /></label>' +
      '<label class="zw-rp-field"><span class="zw-rp-field__label">タグ (カンマ区切り)</span><input id="zw-ws-tags" type="text" class="zw-rp-input" value="' + escapeHtml((active.tags || []).join(', ')) + '" placeholder="例: 古町, 序盤" /></label>' +
      '</div>' +
      '<textarea id="zw-ws-content" class="zw-ws-content-area" placeholder="設定や背景、伏線メモを記入..." aria-label="Wiki本文">' + escapeHtml(active.content || '') + '</textarea>' +
      '<div class="zw-ws-actions-bar">' +
      '<div style="display:flex;align-items:center;gap:8px;">' +
      '<button type="button" id="zw-ws-save-btn" class="zw-ws-btn-primary">保存</button>' +
      '<button type="button" id="zw-ws-to-right-btn" class="zw-rp-btn">右ペインで参照</button>' +
      '</div>' +
      '<button type="button" id="zw-ws-delete-btn" class="zw-ws-btn-danger">削除</button>' +
      '</div>' +
      '<div id="zw-ws-status" class="zw-ws-status" data-tone="' + escapeHtml(state.statusTone) + '">' + escapeHtml(state.statusText) + '</div>' +
      '<div class="zw-ws-backlinks">' +
      '<div class="zw-rp-field__label">登場章（バックリンク）</div>' +
      '<div class="zw-rp-pills">' + backlinksHtml + '</div>' +
      '</div>' +
      '</div>';
  }

  function createNewEntry(preferredTitle) {
    var storage = getStorage();
    if (!storage || typeof storage.createStoryWikiEntry !== 'function') return null;
    var title = generateUniqueTitle(preferredTitle || '新しい設定');
    var cat = state.category === 'all' ? 'term' : state.category;
    var created = storage.createStoryWikiEntry({
      title: title,
      category: cat,
      content: '',
      source: 'manual'
    });
    if (created && created.id) {
      state.selectedId = created.id;
      state.category = 'all';
      state.search = '';
      var searchInput = document.getElementById('zw-ws-search');
      if (searchInput) searchInput.value = '';
      setStatus('新しい記事を作成しました', 'ok');
      dispatchWikiUpdated();
      refreshSheet();
      var titleEl = document.getElementById('zw-ws-title');
      if (titleEl) {
        titleEl.focus();
        titleEl.select();
      }
    }
    return created;
  }

  function saveCurrentEntry() {
    if (!state.selectedId) return false;
    var storage = getStorage();
    if (!storage || typeof storage.updateStoryWikiEntry !== 'function') return false;

    var titleEl = document.getElementById('zw-ws-title');
    var catEl = document.getElementById('zw-ws-cat');
    var aliasesEl = document.getElementById('zw-ws-aliases');
    var tagsEl = document.getElementById('zw-ws-tags');
    var contentEl = document.getElementById('zw-ws-content');

    var nextTitle = titleEl ? titleEl.value.trim() : '';
    if (!nextTitle) {
      setStatus('タイトルを入力してください', 'error');
      if (titleEl) titleEl.focus();
      return false;
    }

    var conflict = findTitleConflict(nextTitle, state.selectedId);
    if (conflict) {
      setStatus('「' + nextTitle + '」は既に存在します。別のタイトルにしてください。', 'error');
      if (titleEl) titleEl.focus();
      return false;
    }

    var aliases = aliasesEl ? aliasesEl.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : [];
    var tags = tagsEl ? tagsEl.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : [];

    storage.updateStoryWikiEntry(state.selectedId, {
      title: nextTitle,
      category: catEl ? catEl.value : 'term',
      aliases: aliases,
      tags: tags,
      content: contentEl ? contentEl.value : ''
    });

    setStatus('保存しました', 'ok');
    dispatchWikiUpdated();
    refreshSheet();
    return true;
  }

  function deleteCurrentEntry() {
    if (!state.selectedId) return false;
    var storage = getStorage();
    if (!storage || typeof storage.deleteStoryWikiEntry !== 'function') return false;
    var deleted = storage.deleteStoryWikiEntry(state.selectedId);
    if (deleted) {
      state.selectedId = null;
      setStatus('削除しました', 'ok');
      dispatchWikiUpdated();
      refreshSheet();
    }
    return deleted;
  }

  function openSheet(entryIdOrTitle, options) {
    var opts = (options && typeof options === 'object') ? options : {};
    var sheet = document.getElementById('zw-wiki-sheet');
    if (!sheet) return;
    hidePopover();

    state.sheetOpen = true;
    state.statusText = '';
    sheet.hidden = false;
    if (window.ZWEdgeHover && typeof window.ZWEdgeHover.dismiss === 'function') {
      window.ZWEdgeHover.dismiss('left');
    }

    if (opts.createTitle) {
      createNewEntry(opts.createTitle);
      return;
    }

    if (entryIdOrTitle) {
      var found = findEntryByIdOrTerm(entryIdOrTitle);
      if (found) {
        state.selectedId = found.id;
      }
    }
    refreshSheet();
    var searchEl = document.getElementById('zw-ws-search');
    if (searchEl) {
      setTimeout(function () { searchEl.focus(); }, 20);
    }
  }

  function closeSheet() {
    var sheet = document.getElementById('zw-wiki-sheet');
    if (!sheet || sheet.hidden) return;
    state.sheetOpen = false;
    sheet.hidden = true;
    var wysiwyg = document.getElementById('wysiwyg-editor');
    var editor = document.getElementById('editor');
    if (wysiwyg && wysiwyg.style.display !== 'none') {
      wysiwyg.focus();
    } else if (editor) {
      editor.focus();
    }
  }

  function hidePopover() {
    var pop = document.getElementById('zw-wiki-popover');
    if (pop) pop.hidden = true;
  }

  function showPopoverAtTerm(term, anchorRect) {
    var pop = document.getElementById('zw-wiki-popover');
    if (!pop || !term) return;

    var cleanTerm = String(term).split('|')[0].trim();
    if (!cleanTerm) return;

    var entry = findEntryByIdOrTerm(cleanTerm);
    var cats = loadCategories();
    var catLabelMap = {};
    cats.forEach(function (c) {
      if (c && c.id) catLabelMap[c.id] = c.label || c.id;
    });

    var html = [];
    if (entry) {
      var catLabel = catLabelMap[entry.category || 'term'] || entry.category || '用語';
      var excerpt = (entry.content || '').trim() || '本文はまだ登録されていません。';
      html.push('<div class="zw-wp-header">');
      html.push('<div><span class="zw-rp-meta-badge">' + escapeHtml(catLabel) + '</span><h4 class="zw-wp-title">' + escapeHtml(entry.title) + '</h4></div>');
      html.push('<button type="button" class="zw-right-close-btn" data-zw-wp-close aria-label="閉じる">&#x2715;</button>');
      html.push('</div>');
      html.push('<p class="zw-wp-excerpt">' + escapeHtml(excerpt) + '</p>');
      html.push('<div class="zw-wp-actions">');
      html.push('<button type="button" class="zw-rp-btn" data-zw-wp-right="' + escapeHtml(entry.id) + '">右ペインで開く</button>');
      html.push('<button type="button" class="zw-ws-btn-primary" data-zw-wp-sheet="' + escapeHtml(entry.id) + '">広く開く</button>');
      html.push('</div>');
    } else {
      html.push('<div class="zw-wp-header">');
      html.push('<div><span class="zw-rp-meta-badge">未登録</span><h4 class="zw-wp-title">' + escapeHtml(cleanTerm) + '</h4></div>');
      html.push('<button type="button" class="zw-right-close-btn" data-zw-wp-close aria-label="閉じる">&#x2715;</button>');
      html.push('</div>');
      html.push('<p class="zw-wp-excerpt">項目はまだありません。Story Wiki に登録すると執筆中にすぐ参照できます。</p>');
      html.push('<div class="zw-wp-actions">');
      html.push('<button type="button" class="zw-ws-btn-primary" data-zw-wp-create="' + escapeHtml(cleanTerm) + '">+ この用語を作成</button>');
      html.push('</div>');
    }

    pop.innerHTML = html.join('');
    pop.hidden = false;

    var left = anchorRect ? anchorRect.left : 24;
    var top = anchorRect ? anchorRect.bottom + 8 : 80;
    var clampedLeft = Math.max(12, Math.min(window.innerWidth - 336, Math.round(left)));
    var clampedTop = Math.max(46, Math.min(window.innerHeight - 210, Math.round(top)));
    pop.style.left = clampedLeft + 'px';
    pop.style.top = clampedTop + 'px';
  }

  function findWikilinkAtSelection(event) {
    var sel = window.getSelection();
    if (sel && !sel.isCollapsed) {
      return null;
    }

    var node = null;
    var offset = -1;

    if (event && typeof document.caretRangeFromPoint === 'function') {
      var r = document.caretRangeFromPoint(event.clientX, event.clientY);
      if (r) {
        node = r.startContainer;
        offset = r.startOffset;
      }
    }

    if ((!node || node.nodeType !== Node.TEXT_NODE) && sel && sel.rangeCount > 0 && sel.isCollapsed) {
      node = sel.anchorNode;
      offset = sel.anchorOffset;
    }

    if (!node || node.nodeType !== Node.TEXT_NODE || offset < 0) return null;
    var text = node.textContent || '';
    var re = /\[\[([^\[\]]+)\]\]/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      var start = m.index;
      var end = start + m[0].length;
      if (offset >= start && offset <= end) {
        var rect = null;
        try {
          var range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, end);
          rect = range.getBoundingClientRect();
        } catch (_) { /* ignore */ }
        return {
          term: m[1],
          rect: rect || { left: event ? event.clientX : 80, bottom: event ? event.clientY : 80 }
        };
      }
    }
    return null;
  }

  function bindEvents() {
    var sheet = document.getElementById('zw-wiki-sheet');
    if (sheet) {
      sheet.addEventListener('click', function (e) {
        if (e.target === sheet || e.target.id === 'zw-ws-close-btn') {
          closeSheet();
          return;
        }
        if (e.target.id === 'zw-ws-new-btn') {
          createNewEntry();
          return;
        }
        var catBtn = e.target.closest('[data-zw-wscat]');
        if (catBtn) {
          state.category = catBtn.getAttribute('data-zw-wscat') || 'all';
          refreshSheet();
          return;
        }
        var itemBtn = e.target.closest('[data-zw-wsid]');
        if (itemBtn) {
          state.selectedId = itemBtn.getAttribute('data-zw-wsid');
          setStatus('', 'ok');
          refreshSheet();
          return;
        }
        if (e.target.id === 'zw-ws-save-btn') {
          saveCurrentEntry();
          return;
        }
        if (e.target.id === 'zw-ws-delete-btn') {
          deleteCurrentEntry();
          return;
        }
        if (e.target.id === 'zw-ws-to-right-btn') {
          var id = state.selectedId;
          closeSheet();
          if (window.ZWWorkbenchShell) {
            if (typeof window.ZWWorkbenchShell.selectWikiEntry === 'function') {
              window.ZWWorkbenchShell.selectWikiEntry(id);
            }
            if (typeof window.ZWWorkbenchShell.openRightPane === 'function') {
              window.ZWWorkbenchShell.openRightPane('wiki');
            }
          }
          return;
        }
        var backBtn = e.target.closest('[data-zw-ws-backlink]');
        if (backBtn) {
          var chId = backBtn.getAttribute('data-zw-ws-backlink');
          var chIdx = parseInt(backBtn.getAttribute('data-zw-ws-backidx'), 10) || 0;
          closeSheet();
          if (window.ZWWorkbenchShell && typeof window.ZWWorkbenchShell.navigateToChapter === 'function') {
            window.ZWWorkbenchShell.navigateToChapter(chId, chIdx);
          }
        }
      });

      var searchEl = document.getElementById('zw-ws-search');
      if (searchEl) {
        searchEl.addEventListener('input', function () {
          state.search = searchEl.value || '';
          refreshSheet();
        });
      }
    }

    var pop = document.getElementById('zw-wiki-popover');
    if (pop) {
      pop.addEventListener('click', function (e) {
        if (e.target.closest('[data-zw-wp-close]')) {
          hidePopover();
          return;
        }
        var rightBtn = e.target.closest('[data-zw-wp-right]');
        if (rightBtn) {
          var entryId = rightBtn.getAttribute('data-zw-wp-right');
          hidePopover();
          if (window.ZWWorkbenchShell) {
            if (typeof window.ZWWorkbenchShell.selectWikiEntry === 'function') {
              window.ZWWorkbenchShell.selectWikiEntry(entryId);
            }
            if (typeof window.ZWWorkbenchShell.openRightPane === 'function') {
              window.ZWWorkbenchShell.openRightPane('wiki');
            }
          }
          return;
        }
        var sheetBtn = e.target.closest('[data-zw-wp-sheet]');
        if (sheetBtn) {
          openSheet(sheetBtn.getAttribute('data-zw-wp-sheet'));
          return;
        }
        var createBtn = e.target.closest('[data-zw-wp-create]');
        if (createBtn) {
          openSheet(null, { createTitle: createBtn.getAttribute('data-zw-wp-create') });
        }
      });
    }

    var wysiwyg = document.getElementById('wysiwyg-editor');
    if (wysiwyg) {
      wysiwyg.addEventListener('click', function (e) {
        if (e.target && e.target.closest && e.target.closest('.swiki-highlight')) {
          return;
        }
        var hit = findWikilinkAtSelection(e);
        if (hit && hit.term) {
          showPopoverAtTerm(hit.term, hit.rect);
        } else {
          hidePopover();
        }
      });
      wysiwyg.addEventListener('input', hidePopover);
    }

    document.addEventListener('click', function (e) {
      if (pop && !pop.hidden && !e.target.closest('#zw-wiki-popover, #wysiwyg-editor')) {
        hidePopover();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (pop && !pop.hidden) {
          e.preventDefault();
          hidePopover();
          return;
        }
        if (sheet && !sheet.hidden) {
          e.preventDefault();
          e.stopPropagation();
          closeSheet();
        }
      }
    });
  }

  function init() {
    bindEvents();
  }

  window.ZWWorkbenchWiki = {
    openSheet: openSheet,
    closeSheet: closeSheet,
    refreshSheet: refreshSheet,
    showPopoverAtTerm: showPopoverAtTerm,
    hidePopover: hidePopover,
    findChapterBacklinks: findChapterBacklinks
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
