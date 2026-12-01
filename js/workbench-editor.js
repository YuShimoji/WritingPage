/**
 * workbench-editor.js
 * Phase 4 Writing Canvas & Rich Editor Refinement:
 * - Phase 4.5: the writing canvas shows body text only (no chapter title header).
 *   Chapter rename lives in the left nav, chapter meta in the right pane 「章情報」.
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

  var isEditorComposing = false;
  var activeSlashIndex = 0;
  var activeSlashTarget = null;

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

  function init() {
    bindToolbarAndSlashEvents();
  }

  window.ZWWorkbenchEditor = {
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
