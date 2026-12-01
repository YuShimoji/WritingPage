/**
 * workbench-editor.js
 * Phase 4 Writing Canvas & Rich Editor Refinement:
 * - Direct editable chapter/document title header above the writing canvas
 * - Selection floating toolbar [[Wiki]] quick wrapper (#wysiwyg-wikilink)
 * - IME-safe line-start '/' slash insert menu (#zw-slash-menu)
 */
(function () {
  'use strict';

  var SLASH_ITEMS = [
    { id: 'h2', label: '見出し 2', desc: '節や場面の小見出し', hint: '##' },
    { id: 'scene', label: '場面区切り', desc: '水平線でシーンを区切る', hint: '---' },
    { id: 'quote', label: '引用・書簡', desc: '手紙・回想・抜粋ブロック', hint: '>' },
    { id: 'branch', label: '分岐リンク', desc: 'NarrativeGen 用の選択肢', hint: 'chapter://', tone: 'amber' },
    { id: 'wikilink', label: 'Story Wiki リンク', desc: '用語を [[語句]] で紐付け', hint: '[[' }
  ];

  var isTitleComposing = false;
  var isEditorComposing = false;
  var activeSlashIndex = 0;
  var activeSlashTarget = null;
  var _syncRaf = 0;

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

  function cleanZeroWidth(str) {
    return String(str || '').replace(/[\u200B\uFEFF]/g, '').trim();
  }

  function getActiveContext() {
    if (window.ZWWorkbenchShell && typeof window.ZWWorkbenchShell.getActiveContext === 'function') {
      return window.ZWWorkbenchShell.getActiveContext();
    }
    var storage = window.ZenWriterStorage || null;
    var chStore = window.ZWChapterStore || null;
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
        var chId = window.ZWChapterList && typeof window.ZWChapterList.getActiveChapterId === 'function'
          ? window.ZWChapterList.getActiveChapterId()
          : null;
        activeChapter = chapters.find(function (c) { return c && c.id === chId; }) || chapters[0];
      }
    }

    return {
      parentDoc: parentDoc,
      activeChapter: activeChapter,
      docName: (parentDoc && parentDoc.name) ? parentDoc.name : '無題',
      chapterTitle: (activeChapter && activeChapter.name) ? activeChapter.name : '無題の章'
    };
  }

  function canShowChapterHeader(ctx) {
    var wysiwyg = document.getElementById('wysiwyg-editor');
    if (!wysiwyg) return false;
    var layer = document.getElementById('editor-classic-layer');
    if (layer && layer.classList.contains('editor-classic-layer--previewing')) return false;
    if (document.documentElement.getAttribute('data-embed') === 'true') return false;
    if (document.documentElement.getAttribute('data-reader-overlay-open') === 'true') return false;
    if (document.documentElement.getAttribute('data-memo-lab-open') === 'true') return false;
    if (document.body.classList.contains('vertical-mode')) return false;

    try {
      if (window.getComputedStyle(wysiwyg).display === 'none') return false;
    } catch (_) {
      if (wysiwyg.style.display === 'none') return false;
    }

    return Boolean(ctx && (ctx.activeChapter || ctx.parentDoc));
  }

  function syncChapterHeader() {
    var header = document.getElementById('zw-chapter-header');
    var titleInput = document.getElementById('zw-chapter-title-input');
    var kindBadge = document.getElementById('zw-chapter-kind-badge');
    var stageChip = document.getElementById('zw-chapter-stage-chip');
    var placeChip = document.getElementById('zw-chapter-place-chip');
    if (!header || !titleInput) return;

    var ctx = getActiveContext();
    if (!canShowChapterHeader(ctx)) {
      header.hidden = true;
      document.body.classList.remove('zw-has-chapter-header');
      return;
    }

    header.hidden = false;
    document.body.classList.add('zw-has-chapter-header');

    var targetKind = ctx.activeChapter ? 'chapter' : 'doc';
    var target = ctx.activeChapter || ctx.parentDoc;
    var targetId = target ? String(target.id) : '';
    var nextTitle = target && typeof target.name === 'string' ? target.name : '';

    if (kindBadge) {
      kindBadge.textContent = targetKind === 'chapter' ? '章' : '文書';
    }
    if (targetKind === 'chapter') {
      titleInput.setAttribute('aria-label', '章タイトル');
      titleInput.setAttribute('placeholder', '章タイトルを入力');
    } else {
      titleInput.setAttribute('aria-label', '文書タイトル');
      titleInput.setAttribute('placeholder', '文書タイトルを入力');
    }

    var ng = (targetKind === 'chapter' && target && target.metadata && target.metadata.narrativegen)
      ? target.metadata.narrativegen
      : {};
    if (stageChip) {
      if (ng.stageId) {
        stageChip.textContent = String(ng.stageId);
        stageChip.hidden = false;
      } else {
        stageChip.textContent = '';
        stageChip.hidden = true;
      }
    }
    if (placeChip) {
      if (ng.place) {
        placeChip.textContent = String(ng.place);
        placeChip.hidden = false;
      } else {
        placeChip.textContent = '';
        placeChip.hidden = true;
      }
    }

    var sameTarget = titleInput.dataset.targetId === targetId && titleInput.dataset.targetKind === targetKind;
    if (document.activeElement !== titleInput || !sameTarget) {
      titleInput.value = nextTitle;
    }
    titleInput.dataset.targetId = targetId;
    titleInput.dataset.targetKind = targetKind;
  }

  function scheduleHeaderSync() {
    cancelAnimationFrame(_syncRaf);
    _syncRaf = requestAnimationFrame(syncChapterHeader);
  }

  function commitTitleInputChange(titleInput) {
    if (!titleInput) return;
    var targetId = titleInput.dataset.targetId;
    var targetKind = titleInput.dataset.targetKind;
    if (!targetId) return;
    var val = titleInput.value;

    if (targetKind === 'chapter') {
      var chStore = window.ZWChapterStore;
      if (chStore && typeof chStore.renameChapter === 'function') {
        chStore.renameChapter(targetId, val);
      }
      if (window.ZWChapterList && typeof window.ZWChapterList.refresh === 'function') {
        try { window.ZWChapterList.refresh(); } catch (_) { /* ignore */ }
      }
      try {
        window.dispatchEvent(new CustomEvent('ZWChapterStoreChanged'));
      } catch (_) { /* ignore */ }
    } else if (targetKind === 'doc') {
      var storage = window.ZenWriterStorage;
      if (storage && typeof storage.renameDocument === 'function') {
        storage.renameDocument(targetId, val);
      }
      try {
        window.dispatchEvent(new CustomEvent('ZWDocumentsChanged'));
        window.dispatchEvent(new CustomEvent('ZenWriterDocumentChanged'));
      } catch (_) { /* ignore */ }
    }

    if (window.ZWWorkbenchShell) {
      if (typeof window.ZWWorkbenchShell.refreshBreadcrumb === 'function') {
        window.ZWWorkbenchShell.refreshBreadcrumb();
      }
      if (typeof window.ZWWorkbenchShell.refreshLeftPane === 'function') {
        window.ZWWorkbenchShell.refreshLeftPane();
      }
      if (typeof window.ZWWorkbenchShell.refreshRightPane === 'function') {
        var rp = document.getElementById('zw-right-pane');
        if (rp && !rp.hidden) window.ZWWorkbenchShell.refreshRightPane();
      }
    }
  }

  function syncEditorAfterDomEdit() {
    var editorApi = window.ZenWriterEditor;
    var rte = editorApi && editorApi.richTextEditor;
    if (rte && typeof rte.syncToMarkdown === 'function') {
      rte.syncToMarkdown();
    }
    if (rte && rte.editorManager) {
      if (typeof rte.editorManager.markDirty === 'function') rte.editorManager.markDirty();
      if (typeof rte.editorManager.saveContent === 'function') rte.editorManager.saveContent();
      if (typeof rte.editorManager.renderMarkdownPreview === 'function') rte.editorManager.renderMarkdownPreview();
    } else if (editorApi && typeof editorApi.saveContent === 'function') {
      editorApi.saveContent();
    }

    if (window.ZWWorkbenchShell) {
      if (typeof window.ZWWorkbenchShell.refreshBreadcrumb === 'function') {
        window.ZWWorkbenchShell.refreshBreadcrumb();
      }
      var rp = document.getElementById('zw-right-pane');
      if (rp && !rp.hidden && typeof window.ZWWorkbenchShell.refreshRightPane === 'function') {
        window.ZWWorkbenchShell.refreshRightPane();
      }
    }
  }

  function applyWikilinkToSelection() {
    var wysiwyg = document.getElementById('wysiwyg-editor');
    if (!wysiwyg) return false;
    var editorApi = window.ZenWriterEditor;
    var rte = editorApi && editorApi.richTextEditor;
    var sel = window.getSelection();
    var range = null;

    if (sel && sel.rangeCount > 0) {
      var candidate = sel.getRangeAt(0);
      if (wysiwyg.contains(candidate.commonAncestorContainer)) {
        range = candidate;
      }
    }
    if ((!range || range.collapsed) && rte && rte._floatingToolbarSelection) {
      if (wysiwyg.contains(rte._floatingToolbarSelection.commonAncestorContainer)) {
        range = rte._floatingToolbarSelection.cloneRange();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
    }

    if (!range || range.collapsed || !wysiwyg.contains(range.commonAncestorContainer)) {
      return false;
    }

    var rawText = range.toString();
    var trimmed = rawText.trim();
    if (!trimmed) return false;

    var wrapped = /^\[\[[\s\S]*\]\]$/.test(trimmed) ? trimmed : '[[' + trimmed + ']]';
    range.deleteContents();
    var textNode = document.createTextNode(wrapped);
    range.insertNode(textNode);

    if (sel) {
      var collapsed = document.createRange();
      collapsed.setStartAfter(textNode);
      collapsed.collapse(true);
      sel.removeAllRanges();
      sel.addRange(collapsed);
    }

    if (rte) {
      rte._floatingToolbarSelection = null;
      if (typeof rte._hideFloatingToolbar === 'function') {
        rte._hideFloatingToolbar();
      }
    }
    var toolbar = document.getElementById('wysiwyg-toolbar');
    if (toolbar) toolbar.setAttribute('data-visible', 'false');

    syncEditorAfterDomEdit();
    return true;
  }

  function getSlashTriggerTarget(wysiwyg) {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
    var range = sel.getRangeAt(0);
    if (!wysiwyg.contains(range.startContainer)) return null;

    var startNode = range.startContainer;
    if (startNode.nodeType === Node.TEXT_NODE && startNode.parentNode === wysiwyg) {
      return {
        kind: 'root-text',
        node: startNode,
        text: cleanZeroWidth(startNode.textContent),
        range: range
      };
    }

    var cur = startNode.nodeType === Node.TEXT_NODE ? startNode.parentElement : startNode;
    while (cur && cur !== wysiwyg && cur.parentElement !== wysiwyg) {
      cur = cur.parentElement;
    }
    if (!cur || cur === wysiwyg || cur.parentElement !== wysiwyg) {
      return null;
    }

    return {
      kind: 'block',
      node: cur,
      text: cleanZeroWidth(cur.textContent),
      range: range
    };
  }

  function renderSlashMenu() {
    var menu = document.getElementById('zw-slash-menu');
    if (!menu) return;
    var html = ['<div class="zw-slash-menu__label">ブロック・要素を挿入（↑↓ / Enter）</div>'];
    SLASH_ITEMS.forEach(function (item, idx) {
      var selected = idx === activeSlashIndex;
      var cls = 'zw-slash-item' + (item.tone === 'amber' ? ' zw-slash-item--amber' : '');
      html.push(
        '<button type="button" class="' + cls + '" role="menuitem" data-slash-id="' + escapeHtml(item.id) + '" aria-selected="' + (selected ? 'true' : 'false') + '">' +
        '<span class="zw-slash-item__main">' +
        '<span class="zw-slash-item__title">' + escapeHtml(item.label) + '</span>' +
        '<span class="zw-slash-item__desc">' + escapeHtml(item.desc) + '</span>' +
        '</span>' +
        '<span class="zw-slash-item__hint">' + escapeHtml(item.hint) + '</span>' +
        '</button>'
      );
    });
    menu.innerHTML = html.join('');
  }

  function positionSlashMenu(range, targetNode) {
    var menu = document.getElementById('zw-slash-menu');
    if (!menu) return;
    var rect = range && typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : null;
    if ((!rect || (rect.width === 0 && rect.height === 0)) && targetNode && targetNode.nodeType === Node.ELEMENT_NODE) {
      rect = targetNode.getBoundingClientRect();
    }
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      var wysiwyg = document.getElementById('wysiwyg-editor');
      rect = wysiwyg ? wysiwyg.getBoundingClientRect() : { left: 48, bottom: 160, top: 140 };
    }

    menu.hidden = false;
    var menuRect = menu.getBoundingClientRect();
    var width = menuRect.width || 268;
    var height = menuRect.height || 240;
    var left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    var top = (rect.bottom || rect.top || 140) + 6;
    if (top + height > window.innerHeight - 12 && (rect.top - height - 6) >= 12) {
      top = rect.top - height - 6;
    }
    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(Math.max(12, top)) + 'px';
  }

  function openSlashMenu(target, range) {
    var menu = document.getElementById('zw-slash-menu');
    if (!menu) return;
    activeSlashTarget = target;
    activeSlashIndex = 0;
    renderSlashMenu();
    positionSlashMenu(range, target && target.node);
  }

  function closeSlashMenu() {
    var menu = document.getElementById('zw-slash-menu');
    if (menu) menu.hidden = true;
    activeSlashTarget = null;
    activeSlashIndex = 0;
  }

  function moveSlashIndex(delta) {
    var menu = document.getElementById('zw-slash-menu');
    if (!menu || menu.hidden) return;
    var total = SLASH_ITEMS.length;
    activeSlashIndex = (activeSlashIndex + delta + total) % total;
    var buttons = menu.querySelectorAll('.zw-slash-item');
    buttons.forEach(function (btn, idx) {
      btn.setAttribute('aria-selected', idx === activeSlashIndex ? 'true' : 'false');
    });
  }

  function setCollapsedCaret(node, offset) {
    var sel = window.getSelection();
    if (!sel) return;
    var r = document.createRange();
    r.setStart(node, offset);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  function resolveBlockForReplacement(wysiwyg) {
    var current = getSlashTriggerTarget(wysiwyg);
    var target = (current && current.text === '/') ? current : activeSlashTarget;
    if (!target || !target.node || !wysiwyg.contains(target.node)) return null;

    if (target.kind === 'root-text') {
      var p = document.createElement('p');
      target.node.parentNode.replaceChild(p, target.node);
      return p;
    }
    return target.node;
  }

  function executeSlashCommand(commandId) {
    var wysiwyg = document.getElementById('wysiwyg-editor');
    if (!wysiwyg) return;

    var block = resolveBlockForReplacement(wysiwyg);
    closeSlashMenu();
    if (!block || !block.parentNode) return;

    var parent = block.parentNode;

    if (commandId === 'h2') {
      var h2 = document.createElement('h2');
      h2.appendChild(document.createElement('br'));
      parent.replaceChild(h2, block);
      wysiwyg.focus({ preventScroll: true });
      setCollapsedCaret(h2, 0);
    } else if (commandId === 'scene') {
      var hr = document.createElement('hr');
      var nextP = document.createElement('p');
      nextP.appendChild(document.createElement('br'));
      parent.replaceChild(hr, block);
      if (hr.nextSibling) {
        parent.insertBefore(nextP, hr.nextSibling);
      } else {
        parent.appendChild(nextP);
      }
      wysiwyg.focus({ preventScroll: true });
      setCollapsedCaret(nextP, 0);
    } else if (commandId === 'quote') {
      var bq = document.createElement('blockquote');
      var qp = document.createElement('p');
      qp.appendChild(document.createElement('br'));
      bq.appendChild(qp);
      parent.replaceChild(bq, block);
      wysiwyg.focus({ preventScroll: true });
      setCollapsedCaret(qp, 0);
    } else if (commandId === 'branch') {
      var bp = document.createElement('p');
      var link = document.createElement('a');
      link.className = 'chapter-link';
      link.setAttribute('href', 'chapter://');
      link.dataset.chapterTarget = '';
      var branchText = document.createTextNode('選択肢テキスト');
      link.appendChild(branchText);
      bp.appendChild(link);
      parent.replaceChild(bp, block);
      wysiwyg.focus({ preventScroll: true });
      var sel = window.getSelection();
      if (sel) {
        var r = document.createRange();
        r.setStart(branchText, 0);
        r.setEnd(branchText, branchText.length);
        sel.removeAllRanges();
        sel.addRange(r);
      }
    } else if (commandId === 'wikilink') {
      var wp = document.createElement('p');
      var wikiText = document.createTextNode('[[');
      wp.appendChild(wikiText);
      parent.replaceChild(wp, block);
      wysiwyg.focus({ preventScroll: true });
      setCollapsedCaret(wikiText, 2);
      var rte = window.ZenWriterEditor && window.ZenWriterEditor.richTextEditor;
      if (rte && typeof rte._checkWikiLinkTrigger === 'function') {
        try { rte._checkWikiLinkTrigger(); } catch (_) { /* ignore */ }
      }
    }

    syncEditorAfterDomEdit();
  }

  function bindChapterHeaderEvents() {
    var titleInput = document.getElementById('zw-chapter-title-input');
    var metaTrigger = document.getElementById('zw-chapter-meta-trigger');
    var wysiwyg = document.getElementById('wysiwyg-editor');

    if (titleInput) {
      titleInput.addEventListener('compositionstart', function () {
        isTitleComposing = true;
      });
      titleInput.addEventListener('compositionend', function () {
        isTitleComposing = false;
        commitTitleInputChange(titleInput);
      });
      titleInput.addEventListener('input', function (e) {
        if (isTitleComposing || (e && e.isComposing)) return;
        commitTitleInputChange(titleInput);
      });
      titleInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.isComposing && !isTitleComposing) {
          e.preventDefault();
          titleInput.blur();
          if (wysiwyg) wysiwyg.focus();
        }
      });
    }

    if (metaTrigger) {
      metaTrigger.addEventListener('click', function () {
        if (window.ZWWorkbenchShell && typeof window.ZWWorkbenchShell.openRightPane === 'function') {
          window.ZWWorkbenchShell.openRightPane('inspector');
        }
      });
    }
  }

  function bindToolbarAndSlashEvents() {
    var wikiBtn = document.getElementById('wysiwyg-wikilink');
    if (wikiBtn) {
      wikiBtn.addEventListener('mousedown', function (e) {
        e.preventDefault();
        applyWikilinkToSelection();
      });
    }

    var wysiwyg = document.getElementById('wysiwyg-editor');
    var menu = document.getElementById('zw-slash-menu');
    if (!wysiwyg || !menu) return;

    wysiwyg.addEventListener('compositionstart', function () {
      isEditorComposing = true;
      closeSlashMenu();
    });

    wysiwyg.addEventListener('compositionend', function () {
      isEditorComposing = false;
    });

    wysiwyg.addEventListener('input', function (e) {
      if (isEditorComposing || (e && e.isComposing)) {
        closeSlashMenu();
        return;
      }
      var target = getSlashTriggerTarget(wysiwyg);
      if (!target || target.text !== '/') {
        closeSlashMenu();
        return;
      }
      if (!menu.hidden) {
        activeSlashTarget = target;
        positionSlashMenu(target.range, target.node);
        return;
      }
      if (e && e.data === '/') {
        openSlashMenu(target, target.range);
      }
    });

    wysiwyg.addEventListener('keydown', function (e) {
      if (menu.hidden) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        moveSlashIndex(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        moveSlashIndex(-1);
      } else if (e.key === 'Enter' && !e.isComposing && !isEditorComposing) {
        e.preventDefault();
        e.stopPropagation();
        var item = SLASH_ITEMS[activeSlashIndex] || SLASH_ITEMS[0];
        if (item) executeSlashCommand(item.id);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeSlashMenu();
      }
    }, true);

    menu.addEventListener('mousedown', function (e) {
      e.preventDefault();
      var btn = e.target.closest('[data-slash-id]');
      if (!btn) return;
      executeSlashCommand(btn.getAttribute('data-slash-id'));
    });

    document.addEventListener('mousedown', function (e) {
      if (menu.hidden) return;
      if (!menu.contains(e.target)) {
        closeSlashMenu();
      }
    });
  }

  function bindSyncObservers() {
    var wysiwyg = document.getElementById('wysiwyg-editor');
    var layer = document.getElementById('editor-classic-layer');

    if (wysiwyg) {
      var styleObs = new MutationObserver(scheduleHeaderSync);
      styleObs.observe(wysiwyg, { attributes: true, attributeFilter: ['style'] });
    }
    if (layer) {
      var classObs = new MutationObserver(scheduleHeaderSync);
      classObs.observe(layer, { attributes: true, attributeFilter: ['class'] });
    }

    ['ZWChapterStoreChanged', 'ZWDocumentsChanged', 'ZenWriterDocumentChanged', 'ZenWriterChapterChanged', 'ZenWriterSettingsChanged'].forEach(function (evtName) {
      window.addEventListener(evtName, scheduleHeaderSync);
      document.addEventListener(evtName, scheduleHeaderSync);
    });
  }

  function init() {
    bindChapterHeaderEvents();
    bindToolbarAndSlashEvents();
    bindSyncObservers();
    syncChapterHeader();
    setTimeout(syncChapterHeader, 120);
  }

  window.ZWWorkbenchEditor = {
    syncChapterHeader: syncChapterHeader,
    openSlashMenu: openSlashMenu,
    closeSlashMenu: closeSlashMenu,
    applyWikilinkToSelection: applyWikilinkToSelection
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
