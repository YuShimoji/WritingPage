/**
 * chapter-list.js — SP-071 チャプターリスト UI
 *
 * Focus モードの左パネルにチャプターリストを表示する。
 *
 * chapterMode 専用: ZWChapterStore から独立章データを使用
 *
 * 依存: chapter-store.js (ZWChapterStore)
 */
(function () {
  'use strict';

  var Store = null; // ZWChapterStore (lazy init)
  var panelEl = null;
  var listEl = null;
  var addBtn = null;
  var chapters = [];
  var activeChapterIdx = -1;
  var saveTimer = null;
  var contextMenu = null;
  var dragState = null;
  var previousMode = null; // モード切替検出用
  var chapterObserver = null; // IntersectionObserver for chapter visibility

  /** 結合本文表示中は章フラッシュ禁止（data-zw-chapter-editor-sync=assembled） */
  var CHAPTER_SYNC_ATTR = 'data-zw-chapter-editor-sync';
  var UNTITLED_CHAPTER_LABEL = '章タイトル未設定';
  var CHAPTER_TITLE_PLACEHOLDER = '章タイトルを入力';

  // ---- Helpers ----

  function setChapterEditorSync(state) {
    var root = document.documentElement;
    if (!state) {
      root.removeAttribute(CHAPTER_SYNC_ATTR);
      return;
    }
    root.setAttribute(CHAPTER_SYNC_ATTR, state);
  }

  function isChapterEditorAssembled() {
    return document.documentElement.getAttribute(CHAPTER_SYNC_ATTR) === 'assembled';
  }

  function isChapterSliceEditingActive() {
    return document.documentElement.getAttribute(CHAPTER_SYNC_ATTR) === 'slice';
  }

  /** 新規章の見出しレベル: 直前章に合わせる。直前が不正なときは既存章の最頻出（1–6、既定 2） */
  function dominantChapterLevelForNew() {
    var defaultLv = 2;
    if (!chapters.length) return defaultLv;
    var last = chapters[chapters.length - 1];
    if (last && last.level >= 1 && last.level <= 6) return last.level;
    var freq = {};
    for (var i = 0; i < chapters.length; i++) {
      var L = (chapters[i] && chapters[i].level >= 1 && chapters[i].level <= 6) ? chapters[i].level : defaultLv;
      freq[L] = (freq[L] || 0) + 1;
    }
    var bestL = defaultLv;
    var bestC = 0;
    for (var lv in freq) {
      if (freq[lv] > bestC) {
        bestC = freq[lv];
        bestL = parseInt(lv, 10);
      }
    }
    return bestL;
  }

  function updateEmptyChapterHint() {
    var el = document.getElementById('zw-empty-chapter-hint');
    if (!el) return;
    if (document.documentElement.getAttribute('data-ui-mode') !== 'focus') {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    if (activeChapterIdx < 0 || !chapters.length) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    var G = window.ZWContentGuard;
    var body = G ? G.getEditorContent() : getEditorText();
    var isEmpty = !String(body || '').trim();
    if (isEmpty) {
      el.hidden = false;
      el.textContent = '\u3053\u306e\u7ae0\u306e\u672c\u6587\u306f\u307e\u3060\u7a7a\u3067\u3059\u3002\u7ae0\u30bf\u30a4\u30c8\u30eb\u306f\u5de6\u306e\u300c\u30c1\u30e3\u30d7\u30bf\u30fc\u300d\u4e00\u89a7\u3067\u5909\u66f4\u3067\u304d\u307e\u3059\u3002';
    } else {
      el.hidden = true;
      el.textContent = '';
    }
  }

  function clearChapterVisibility() {
    if (!listEl) return;
    var items = listEl.querySelectorAll('[data-focus-chapter-visible]');
    items.forEach(function (el) { el.removeAttribute('data-focus-chapter-visible'); });
  }

  function observeChapterItems() {
    if (!chapterObserver || !listEl) return;
    chapterObserver.disconnect();
    var items = listEl.querySelectorAll('.cl-item[data-ch-idx]');
    items.forEach(function (item) { chapterObserver.observe(item); });
  }

  function getCurrentDocId() {
    if (window.ZenWriterStorage && typeof window.ZenWriterStorage.getCurrentDocId === 'function') {
      return window.ZenWriterStorage.getCurrentDocId() || null;
    }
    return null;
  }

  /**
   * CURRENT_DOC_ID が章レコード等のとき、章ストアの親キーとして使うドキュメント ID に正規化する。
   */
  function getDocumentIdForChapterOps() {
    var rawId = getCurrentDocId();
    if (!rawId) return null;
    var St = window.ZWChapterStore;
    if (St && typeof St.resolveParentDocumentId === 'function') {
      return St.resolveParentDocumentId(rawId);
    }
    return rawId;
  }

  function inChapterMode() {
    return true;
  }

  /**
   * Markdown ソースから DSL ブロック・見出し記号・装飾記法を除いてプレーンテキスト文字数を返す
   */
  function countPlainChars(markdown) {
    if (!markdown) return 0;
    return markdown
      .replace(/^:::zw-[^\n]*\n?/gm, '')    // DSL ヘッダー行
      .replace(/^:::\s*$/gm, '')              // DSL 閉じ行
      .replace(/^#{1,6}\s+/gm, '')            // 見出し記号
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // リンク (テキスト部分のみ残す)
      .replace(/\{([^|]+)\|[^}]+\}/g, '$1')    // ルビ記法 (本文のみ残す)
      .replace(/\{kenten\|([^}]+)\}/g, '$1')   // 傍点記法
      .trim()
      .length;
  }

  // ---- Init ----

  function init() {
    Store = window.ZWChapterStore;
    if (!Store) {
      console.warn('chapter-list: ZWChapterStore not found');
      return;
    }

    panelEl = document.getElementById('focus-chapter-panel');
    listEl = document.getElementById('focus-chapter-list');
    if (!panelEl || !listEl) return;

    // 「+ 新しい章」ボタン
    addBtn = document.getElementById('focus-add-chapter');
    if (addBtn) {
      addBtn.addEventListener('click', handleAddChapter);
    }

    // パネルリサイズハンドル
    setupPanelResize();

    // エディタ入力時にリフレッシュ / 自動保存
    var editorInputHandler = function () {
      if (document.documentElement.getAttribute('data-ui-mode') !== 'focus' && !isChapterSliceEditingActive()) return;
      scheduleSaveActiveChapter();
      updateEmptyChapterHint();
    };
    var editorEl = document.getElementById('editor');
    if (editorEl) {
      editorEl.addEventListener('input', editorInputHandler);
      // カーソル移動でアクティブ章更新
      editorEl.addEventListener('click', updateActive);
      editorEl.addEventListener('keyup', function (e) {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown' ||
            e.key === 'ArrowLeft' || e.key === 'ArrowRight' ||
            e.key === 'Home' || e.key === 'End' ||
            e.key === 'PageUp' || e.key === 'PageDown') {
          updateActive();
        }
      });
    }
    // WYSIWYG エディタにも同じリスナーを追加
    var wysiwygEl = document.getElementById('wysiwyg-editor');
    if (wysiwygEl) {
      wysiwygEl.addEventListener('input', editorInputHandler);
      wysiwygEl.addEventListener('click', updateActive);
    }

    // モード切替時のハンドリング
    previousMode = document.documentElement.getAttribute('data-ui-mode') || 'normal';
    var modeObserver = new MutationObserver(function (mutations) {
      mutations.forEach(function (m) {
        if (m.attributeName === 'data-ui-mode') {
          var newMode = document.documentElement.getAttribute('data-ui-mode') || 'normal';
          handleModeTransition(previousMode, newMode);
          previousMode = newMode;
        }
      });
    });
    modeObserver.observe(document.documentElement, { attributes: true });

    // IntersectionObserver: Focus モードで章アイテムの可視性を追跡
    if (typeof IntersectionObserver !== 'undefined' && listEl) {
      chapterObserver = new IntersectionObserver(function (entries) {
        if (document.documentElement.getAttribute('data-ui-mode') !== 'focus') return;
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.setAttribute('data-focus-chapter-visible', '');
          } else {
            entry.target.removeAttribute('data-focus-chapter-visible');
          }
        });
      }, { root: listEl, threshold: 0 });
    }

    // 初回: 保存 UI がフォーカスのとき、結合本文のまま置かれていても章スライスへ同期
    if (document.documentElement.getAttribute('data-ui-mode') === 'focus') {
      setTimeout(function () {
        refreshChapterMode();
        if (chapters.length > 0) {
          var idx = activeChapterIdx >= 0 ? activeChapterIdx : 0;
          if (idx >= chapters.length) idx = chapters.length - 1;
          navigateToChapter(idx);
        }
        updateEmptyChapterHint();
      }, 100);
    }

    // クリック外でコンテキストメニューを閉じる
    document.addEventListener('click', function (e) {
      if (contextMenu && !contextMenu.contains(e.target)) {
        closeContextMenu();
      }
    });

    // 公開API
    window.ZWChapterList = {
      refresh: refresh,
      getChapters: function () { return chapters; },
      getActiveIndex: function () { return activeChapterIdx; },
      navigateTo: navigateToChapter,
      isChapterMode: inChapterMode,
      flushActive: flushActiveChapter,
      addChapter: handleAddChapter,
      getActiveChapterId: getActiveChapterId,
      navigateToChapterId: navigateToChapterId,
      deleteChapterById: deleteChapterById,
      syncAssembledEditorToChaptersBeforeFocus: syncAssembledEditorToChaptersBeforeFocus
    };
  }

  /** 章ごとの本文を編集中のとき、その章の ID。結合本文表示中や未選択なら null */
  function getActiveChapterId() {
    if (isChapterEditorAssembled()) return null;
    var ch = chapters[activeChapterIdx];
    return ch && ch.id ? ch.id : null;
  }

  /** 章 ID で切り替える（左ワークベンチナビ用）。編集中の章を保存してから最新の章一覧で移動する */
  function navigateToChapterId(chapterId) {
    if (!Store || !chapterId) return false;
    guardBeforeChapterOp();
    refreshChapterMode();
    for (var i = 0; i < chapters.length; i++) {
      if (chapters[i].id === chapterId) {
        navigateToChapter(i);
        return true;
      }
    }
    return false;
  }

  /**
   * 章 ID で削除する（確認は呼び出し側）。編集面の本文も同期する:
   * - 結合本文表示中: 残った章から結合本文を組み直す
   * - 章ごとの編集中に編集中の章を消した: 隣の章へ移る（章が無くなれば空本文）
   * - 別の章を編集中: その章の編集を維持する
   */
  function deleteChapterById(chapterId) {
    if (!Store || !chapterId || typeof Store.deleteChapter !== 'function') return false;
    guardBeforeChapterOp();
    refreshChapterMode();

    var idx = -1;
    for (var i = 0; i < chapters.length; i++) {
      if (chapters[i].id === chapterId) { idx = i; break; }
    }
    if (idx < 0) return false;

    var assembled = isChapterEditorAssembled();
    var perChapterEditing = isChapterSliceEditingActive() ||
      document.documentElement.getAttribute('data-ui-mode') === 'focus';
    var activeCh = (activeChapterIdx >= 0 && activeChapterIdx < chapters.length) ? chapters[activeChapterIdx] : null;
    var activeId = activeCh ? activeCh.id : null;

    if (!Store.deleteChapter(chapterId)) return false;
    var docId = getDocumentIdForChapterOps();
    // 削除した章の本文を隣の章へ書き戻さないよう、選択を外してから一覧を更新する
    activeChapterIdx = -1;
    refreshChapterMode();

    if (assembled) {
      setEditorText(chapters.length > 0 && docId ? Store.assembleFullText(docId) : '');
      setChapterEditorSync(chapters.length > 0 ? 'assembled' : null);
    } else if (perChapterEditing) {
      var keepIdx = -1;
      if (activeId && activeId !== chapterId) {
        for (var k = 0; k < chapters.length; k++) {
          if (chapters[k].id === activeId) { keepIdx = k; break; }
        }
      }
      if (keepIdx >= 0) {
        activeChapterIdx = keepIdx;
        highlightActive();
      } else if (chapters.length > 0) {
        navigateToChapter(Math.min(idx, chapters.length - 1));
      } else {
        setEditorText('');
        setChapterEditorSync(null);
      }
    }
    updateEmptyChapterHint();
    try {
      window.dispatchEvent(new CustomEvent('ZWChapterStoreChanged'));
    } catch (_) { /* noop */ }
    return true;
  }

  /**
   * 通常→フォーカス遷移の「属性更新より前」に app.js から呼ぶ。
   * MutationObserver 経由だと data-ui-mode=focus 後に走り、エディタ取得が空になることがあるため。
   */
  function syncAssembledEditorToChaptersBeforeFocus() {
    if (!Store || typeof Store.splitIntoChapters !== 'function') return;
    if ((document.documentElement.getAttribute('data-ui-mode') || 'normal') !== 'normal') return;
    var docIdForSplit = getDocumentIdForChapterOps();
    var chapsBeforeNav = docIdForSplit ? (Store.getChaptersForDoc(docIdForSplit) || []) : [];
    if (!docIdForSplit || chapsBeforeNav.length === 0) return;

    var G = window.ZWContentGuard;
    var directEditorEl = document.getElementById('editor');
    var directEditorText = directEditorEl ? String(directEditorEl.value || '') : '';
    var fromEditor = G ? String(G.getEditorContent() || '') : directEditorText;
    if (directEditorText.indexOf('#') >= 0) {
      fromEditor = directEditorText;
    }
    var fromStore = '';
    try {
      if (window.ZenWriterStorage && typeof window.ZenWriterStorage.loadContent === 'function') {
        fromStore = String(window.ZenWriterStorage.loadContent() || '');
      }
    } catch (eSt) { void eSt; }
    var assembledForSplit = fromEditor;
    if (fromEditor.indexOf('#') < 0 && fromStore.indexOf('#') >= 0) {
      assembledForSplit = fromStore;
    }

    var storeAssembled = '';
    try {
      storeAssembled = String(Store.assembleFullText(docIdForSplit) || '');
    } catch (eAsm) { void eAsm; }
    var candNorm = String(assembledForSplit || '').replace(/\r\n/g, '\n').trim();
    var storeNorm = storeAssembled.replace(/\r\n/g, '\n').trim();

    // 1) フォーカス→ノーマル後の assembled は常に反映
    // 2) 複数章かつ未 assembled でも、エディタ全文が章からの結合と異なり # を含むなら結合編集とみなす（プレーンのみの誤 split を避ける）
    var shouldSplit = isChapterEditorAssembled();
    if (!shouldSplit && chapsBeforeNav.length > 1) {
      shouldSplit = candNorm.length > 0 && candNorm !== storeNorm && candNorm.indexOf('#') >= 0;
    }
    if (!shouldSplit) return;

    Store.splitIntoChapters(docIdForSplit, assembledForSplit);
  }

  // ---- Mode Transition (Slice 3) ----

  function handleModeTransition(fromMode, toMode) {
    var G = window.ZWContentGuard;

    if (toMode === 'focus') {
      // ノーマル→フォーカス: ここでは flush しない（結合本文が1章に書き戻る事故を防ぐ）。
      // 章ストアへの結合本文の反映は app.js setUIMode 内（data-ui-mode 更新前）で実施済み。
      refreshChapterMode();
      if (chapters.length > 0) {
        var idx = activeChapterIdx >= 0 ? activeChapterIdx : 0;
        if (idx >= chapters.length) idx = chapters.length - 1;
        navigateToChapter(idx);
      }
      updateEmptyChapterHint();
    } else if (fromMode === 'focus') {
      closeContextMenu();
      clearChapterVisibility();
      if (G) G.flushChapterIfNeeded();
      else flushActiveChapter();
      var docId = getDocumentIdForChapterOps();
      var chaps = docId && Store ? (Store.getChaptersForDoc(docId) || []) : [];
      if (docId && chaps.length > 0) {
        var fullText = Store.assembleFullText(docId);
        setEditorText(fullText);
        setChapterEditorSync('assembled');
      } else {
        setChapterEditorSync(null);
      }
      updateEmptyChapterHint();
    } else {
      if (toMode !== 'focus') {
        closeContextMenu();
      }
    }
  }

  // ---- Refresh ----

  function refresh() {
    if (!Store || !listEl) return;
    if (document.documentElement.getAttribute('data-ui-mode') !== 'focus') return;
    refreshChapterMode();
  }

  /**
   * Phase 2: chapterMode のリフレッシュ
   */
  function refreshChapterMode() {
    var docId = getDocumentIdForChapterOps();
    if (!docId || !Store) return;

    var storeChapters = Store.getChaptersForDoc(docId);
    // chapter-list 内部で使う chapters 配列を構築
    // Phase 1 の Chapter 形式に合わせる (title, level, id 等)
    chapters = [];
    for (var i = 0; i < storeChapters.length; i++) {
      var sc = storeChapters[i];
      chapters.push({
        id: sc.id,
        title: sc.name || '',
        level: sc.level || 2,
        order: sc.order || i,
        content: sc.content || '',
        visibility: sc.visibility || 'visible',
        _storeRecord: true // chapterMode 判定用フラグ
      });
    }
    render();
    // アクティブ章のハイライトを維持
    highlightActive();
  }

  function updateActive() {
    if (!listEl || chapters.length === 0) return;
    highlightActive();
  }

  function highlightActive() {
    var items = listEl.querySelectorAll('.cl-item[data-ch-idx]');
    items.forEach(function (item) {
      var idx = parseInt(item.getAttribute('data-ch-idx'), 10);
      var isActive = idx === activeChapterIdx;
      item.classList.toggle('cl-item--active', isActive);
      item.setAttribute('aria-current', isActive ? 'true' : 'false');
    });
  }

  // ---- Active chapter save (chapterMode) ----

  function scheduleSaveActiveChapter() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushActiveChapter, 500);
  }

  function flushActiveChapter() {
    if (!inChapterMode()) return;
    if (isChapterEditorAssembled()) return;
    if ((document.documentElement.getAttribute('data-ui-mode') || 'normal') !== 'focus' && !isChapterSliceEditingActive()) return;
    if (activeChapterIdx < 0 || activeChapterIdx >= chapters.length) return;

    var ch = chapters[activeChapterIdx];
    if (!ch || !ch._storeRecord) return;

    // ContentGuard 経由で安全にコンテンツを取得 (WYSIWYG/textarea 両対応)
    var G = window.ZWContentGuard;
    var text = G ? G.getEditorContent() : getEditorText();
    Store.updateChapterContent(ch.id, text);
    // 内部キャッシュも更新
    ch.content = text;

    // session 108: 保存通知を user 実機で視認可能に。連続入力での連打を避けるため節約
    notifyAutoSaved();
  }

  // 自動保存の HUD 通知 (連打節約 — 最新発火から 3 秒以内は再表示しない)
  // session 109: `autoSave.enabled` を HUD 通知の有無のみに利用。
  // 章内容の保存は autoSave 設定と無関係に常時実行される (執筆基盤)。
  var lastAutoSaveHudAt = 0;
  function notifyAutoSaved() {
    try {
      var s = window.ZenWriterStorage && typeof window.ZenWriterStorage.loadSettings === 'function'
        ? window.ZenWriterStorage.loadSettings() : null;
      if (!s || !s.autoSave || s.autoSave.enabled !== true) return;
    } catch (_) { return; }
    var now = Date.now();
    if (now - lastAutoSaveHudAt < 3000) return;
    lastAutoSaveHudAt = now;
    if (window.ZenWriterHUD && typeof window.ZenWriterHUD.show === 'function') {
      try {
        window.ZenWriterHUD.show('自動保存されました', 1500, { type: 'success' });
      } catch (_) { /* ignore */ }
    }
  }

  // ---- Render ----

  function render() {
    listEl.innerHTML = '';

    if (chapters.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'cl-empty';
      empty.textContent = '章がありません';
      listEl.appendChild(empty);
      return;
    }

    chapters.forEach(function (ch, idx) {
      var item = document.createElement('div');
      item.className = 'cl-item cl-item--level-' + ch.level;
      item.setAttribute('data-ch-idx', idx);
      item.setAttribute('data-ch-id', ch.id);
      item.setAttribute('draggable', 'true');
      item.setAttribute('role', 'treeitem');

      var titleSpan = document.createElement('span');
      titleSpan.className = 'cl-item__title';
      if (ch.title) {
        titleSpan.textContent = ch.title;
      } else {
        titleSpan.textContent = UNTITLED_CHAPTER_LABEL;
        titleSpan.classList.add('cl-item__title--placeholder');
      }
      item.appendChild(titleSpan);

      // 文字数 (プレーンテキストベース)
      var chBody = ch.content || '';
      var bodyLen = countPlainChars(chBody);
      if (bodyLen > 0) {
        var countSpan = document.createElement('span');
        countSpan.className = 'cl-item__count';
        countSpan.textContent = formatCount(bodyLen);
        item.appendChild(countSpan);
      }

      // visibility バッジ
      if (ch.visibility && ch.visibility !== 'visible') {
        var badge = document.createElement('span');
        badge.className = 'cl-item__badge cl-item__badge--' + ch.visibility;
        badge.textContent = ch.visibility === 'draft' ? '下書き' : '非公開';
        item.appendChild(badge);
        item.classList.add('cl-item--' + ch.visibility);
      }

      // イベント
      item.addEventListener('click', handleClick.bind(null, idx));
      item.addEventListener('dblclick', handleDblClick.bind(null, idx));
      item.addEventListener('contextmenu', handleContextMenu.bind(null, idx));

      // ドラッグ&ドロップ
      item.addEventListener('dragstart', handleDragStart.bind(null, idx));
      item.addEventListener('dragover', handleDragOver.bind(null, idx));
      item.addEventListener('dragleave', handleDragLeave);
      item.addEventListener('drop', handleDrop.bind(null, idx));
      item.addEventListener('dragend', handleDragEnd);

      listEl.appendChild(item);
    });

    // リスト末尾にドロップゾーン
    var dropZone = document.createElement('div');
    dropZone.className = 'cl-drop-zone';
    dropZone.addEventListener('dragover', function (e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      dropZone.classList.add('cl-drop-zone--active');
    });
    dropZone.addEventListener('dragleave', function () {
      dropZone.classList.remove('cl-drop-zone--active');
    });
    dropZone.addEventListener('drop', function (e) {
      e.preventDefault();
      dropZone.classList.remove('cl-drop-zone--active');
      if (dragState !== null) {
        performReorder(dragState, chapters.length);
        dragState = null;
      }
    });
    listEl.appendChild(dropZone);

    // session 91: フッター統計 (目次コピー/テンプレ/カウンター) を廃止

    // IntersectionObserver: 章アイテムの可視性を追跡
    observeChapterItems();
  }

  // session 91: renderFooterStats() / insertTocTemplate 依存は廃止。
  // ZWChapterNav.generateTocText はコマンドパレットなど他経路からも呼ばれる可能性を考慮して helper は保持。

  // ---- Click handlers ----

  function handleClick(idx, e) {
    if (e.detail > 1) return; // dblclick は別処理
    navigateToChapter(idx);
  }

  function navigateToChapter(idx) {
    if (idx < 0 || idx >= chapters.length) return;
    var ch = chapters[idx];

    // chapterMode: アクティブ章を保存してから切替（結合本文表示中はスキップ）
    flushActiveChapter();
    activeChapterIdx = idx;
    setEditorText(ch.content || '');
    setChapterEditorSync('slice');
    // undo スタック + dirty baseline をリセット（別章の履歴を持ち込まない）
    var E = window.ZenWriterEditor;
    if (E && E.richTextEditor && typeof E.richTextEditor.resetUndoStack === 'function') {
      E.richTextEditor.resetUndoStack();
    }
    if (E && typeof E.refreshDirtyBaseline === 'function') {
      E.refreshDirtyBaseline();
    }
    highlightActive();
    // WYSIWYG 対応: 適切なエディタにフォーカス
    focusEditor();
    updateEmptyChapterHint();
    try {
      window.dispatchEvent(new CustomEvent('ZWChapterStoreChanged'));
    } catch (_) { /* noop */ }
  }

  // ---- Double-click: inline rename ----

  function handleDblClick(idx, e) {
    e.preventDefault();
    e.stopPropagation();
    startInlineRename(idx);
  }

  function startInlineRename(idx) {
    var ch = chapters[idx];
    var item = listEl.querySelector('[data-ch-idx="' + idx + '"]');
    if (!item) return;

    var titleSpan = item.querySelector('.cl-item__title');
    if (!titleSpan) return;

    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'cl-item__rename-input';
    input.value = ch.title;
    input.placeholder = CHAPTER_TITLE_PLACEHOLDER;
    input.setAttribute('aria-label', '章タイトルを編集');

    titleSpan.replaceWith(input);
    input.focus();
    input.select();

    function commit() {
      var newTitle = input.value.trim();
      if (newTitle !== ch.title) {
        Store.renameChapter(ch.id, newTitle);
        refreshChapterMode();
      } else {
        refresh();
      }
    }

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        commit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        refresh();
      }
    });

    input.addEventListener('blur', commit);
  }

  // ---- Context menu ----

  function handleContextMenu(idx, e) {
    e.preventDefault();
    e.stopPropagation();
    showContextMenu(idx, e.clientX, e.clientY);
  }

  function showContextMenu(idx, x, y) {
    closeContextMenu();

    contextMenu = document.createElement('div');
    contextMenu.className = 'cl-context-menu';
    contextMenu.setAttribute('role', 'menu');

    var currentVis = chapters[idx] ? (chapters[idx].visibility || 'visible') : 'visible';
    var actions = [
      { label: 'リネーム', action: function () { startInlineRename(idx); } },
      { label: '複製', action: function () { performDuplicate(idx); } },
      { label: '上へ移動', action: function () { performMove(idx, 'up'); }, disabled: idx === 0 },
      { label: '下へ移動', action: function () { performMove(idx, 'down'); }, disabled: idx === chapters.length - 1 },
      { label: '---' },
      { label: '表示', action: function () { setVisibility(idx, 'visible'); }, disabled: currentVis === 'visible' },
      { label: '下書き', action: function () { setVisibility(idx, 'draft'); }, disabled: currentVis === 'draft' },
      { label: '非公開', action: function () { setVisibility(idx, 'hidden'); }, disabled: currentVis === 'hidden' },
      { label: '---' },
      { label: '削除', action: function () { performDelete(idx); }, dangerous: true }
    ];

    actions.forEach(function (a) {
      if (a.label === '---') {
        var sep = document.createElement('div');
        sep.className = 'cl-context-menu__sep';
        contextMenu.appendChild(sep);
        return;
      }
      var btn = document.createElement('button');
      btn.className = 'cl-context-menu__item';
      if (a.dangerous) btn.classList.add('cl-context-menu__item--danger');
      btn.textContent = a.label;
      btn.disabled = !!a.disabled;
      btn.setAttribute('role', 'menuitem');
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        closeContextMenu();
        if (a.action) a.action();
      });
      contextMenu.appendChild(btn);
    });

    // 位置調整
    document.body.appendChild(contextMenu);
    var rect = contextMenu.getBoundingClientRect();
    var viewW = window.innerWidth;
    var viewH = window.innerHeight;
    if (x + rect.width > viewW) x = viewW - rect.width - 4;
    if (y + rect.height > viewH) y = viewH - rect.height - 4;
    contextMenu.style.left = x + 'px';
    contextMenu.style.top = y + 'px';
  }

  function closeContextMenu() {
    if (contextMenu && contextMenu.parentNode) {
      contextMenu.parentNode.removeChild(contextMenu);
    }
    contextMenu = null;
  }

  // ---- Chapter operations ----

  function handleAddChapter() {
    var G = window.ZWContentGuard;
    if (G) {
      G.flushChapterIfNeeded();
      // ensureSaved は chapterMode でも doc.content をエディタ1画面分で上書きしうるため、
      // 章追加のたびに結合本文と不整合になりプレビュー経路で問題化しやすい。flush のみにする。
    } else {
      flushActiveChapter();
    }

    var docId = getDocumentIdForChapterOps();
    if (!docId) return;

    if (chapters.length === 0 && Store && typeof Store.splitIntoChapters === 'function') {
      var currentText = getEditorText();
      if (currentText && currentText.trim()) {
        Store.splitIntoChapters(docId, currentText);
        refreshChapterMode();
      }
    }

    var lastChapter = chapters.length > 0 ? chapters[chapters.length - 1] : null;
    var afterId = lastChapter ? lastChapter.id : null;
    var level = dominantChapterLevelForNew();

    Store.createChapter(docId, '', '', afterId, level);
    refreshChapterMode();
    try {
      window.dispatchEvent(new CustomEvent('ZWChapterStoreChanged'));
    } catch (_) { /* noop */ }

    setTimeout(function () {
      var newIdx = chapters.length - 1;
      if (newIdx >= 0) {
        navigateToChapter(newIdx);
        startInlineRename(newIdx);
      }
    }, 50);
  }

  /** 共通: 章操作の前にアクティブ章を保存 */
  function guardBeforeChapterOp() {
    var G = window.ZWContentGuard;
    if (G) {
      G.flushChapterIfNeeded();
    } else {
      flushActiveChapter();
    }
  }

  function performDuplicate(idx) {
    var ch = chapters[idx];
    guardBeforeChapterOp();
    var docId = getDocumentIdForChapterOps();
    if (!docId) return;
    Store.createChapter(docId, ch.title + ' (コピー)', ch.content || '', ch.id, ch.level);
    refreshChapterMode();
  }

  function performMove(idx, direction) {
    guardBeforeChapterOp();
    var docId = getDocumentIdForChapterOps();
    if (!docId) return;
    var swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= chapters.length) return;

    var ids = [];
    for (var i = 0; i < chapters.length; i++) ids.push(chapters[i].id);
    var tmp = ids[idx];
    ids[idx] = ids[swapIdx];
    ids[swapIdx] = tmp;
    Store.reorderChapters(docId, ids);
    refreshChapterMode();
    var newIdx = direction === 'up' ? idx - 1 : idx + 1;
    navigateToChapter(newIdx);
  }

  function setVisibility(idx, value) {
    var ch = chapters[idx];
    if (!ch || !ch._storeRecord || !Store) return;
    Store.updateChapterMeta(ch.id, { visibility: value });
    ch.visibility = value;
    refreshChapterMode();
  }

  function performDelete(idx) {
    var ch = chapters[idx];
    guardBeforeChapterOp();
    if (!confirm('「' + ch.title + '」を削除しますか？')) return;
    Store.deleteChapter(ch.id);
    activeChapterIdx = -1;
    refreshChapterMode();
    if (chapters.length > 0) {
      navigateToChapter(Math.min(idx, chapters.length - 1));
    } else {
      setEditorText('');
      setChapterEditorSync(null);
      updateEmptyChapterHint();
    }
  }

  function performReorder(sourceIdx, targetIdx) {
    if (sourceIdx === targetIdx || sourceIdx === targetIdx - 1) return;

    var docId = getDocumentIdForChapterOps();
    if (!docId) return;

    var ids = [];
    for (var i = 0; i < chapters.length; i++) ids.push(chapters[i].id);

    // sourceIdx を targetIdx の位置に移動
    var moved = ids.splice(sourceIdx, 1)[0];
    var insertAt = sourceIdx < targetIdx ? targetIdx - 1 : targetIdx;
    ids.splice(insertAt, 0, moved);

    Store.reorderChapters(docId, ids);
    refreshChapterMode();
  }

  // ---- Drag & Drop ----

  function handleDragStart(idx, e) {
    dragState = idx;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(idx));
    var item = e.currentTarget;
    setTimeout(function () {
      item.classList.add('cl-item--dragging');
    }, 0);
  }

  function handleDragOver(idx, e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragState === null || dragState === idx) return;

    var item = e.currentTarget;
    var rect = item.getBoundingClientRect();
    var midY = rect.top + rect.height / 2;
    var isAbove = e.clientY < midY;

    clearDropIndicators();

    if (isAbove) {
      item.classList.add('cl-item--drop-above');
    } else {
      item.classList.add('cl-item--drop-below');
    }
  }

  function handleDragLeave(e) {
    var item = e.currentTarget;
    item.classList.remove('cl-item--drop-above', 'cl-item--drop-below');
  }

  function handleDrop(idx, e) {
    e.preventDefault();
    clearDropIndicators();

    if (dragState === null || dragState === idx) {
      dragState = null;
      return;
    }

    var rect = e.currentTarget.getBoundingClientRect();
    var midY = rect.top + rect.height / 2;
    var targetIdx = e.clientY < midY ? idx : idx + 1;

    performReorder(dragState, targetIdx);
    dragState = null;
  }

  function handleDragEnd(e) {
    clearDropIndicators();
    var item = e.currentTarget;
    item.classList.remove('cl-item--dragging');
    dragState = null;
  }

  function clearDropIndicators() {
    if (!listEl) return;
    var items = listEl.querySelectorAll('.cl-item--drop-above, .cl-item--drop-below');
    items.forEach(function (item) {
      item.classList.remove('cl-item--drop-above', 'cl-item--drop-below');
    });
    var zones = listEl.querySelectorAll('.cl-drop-zone--active');
    zones.forEach(function (z) { z.classList.remove('cl-drop-zone--active'); });
  }

  // ---- Editor bridge ----

  function focusEditor() {
    var E = window.ZenWriterEditor;
    if (E && E.richTextEditor && E.richTextEditor.isWysiwygMode) {
      var wysiwygEl = document.getElementById('wysiwyg-editor');
      if (wysiwygEl) { wysiwygEl.focus(); return; }
    }
    var editor = document.getElementById('editor');
    if (editor) editor.focus();
  }

  // ---- Panel resize (SP-070) ----

  function setupPanelResize() {
    if (!panelEl) return;

    var handle = document.createElement('div');
    handle.className = 'focus-chapter-panel__resize-handle';
    panelEl.appendChild(handle);

    var isDragging = false;
    var startX = 0;
    var startWidth = 0;
    var MIN_WIDTH = 160;
    var MAX_WIDTH = 480;
    var DEFAULT_WIDTH = 240;

    // 保存された幅を復元
    try {
      var saved = localStorage.getItem('zenwriter-focus-panel-width');
      if (saved) {
        var w = parseInt(saved, 10);
        if (w >= MIN_WIDTH && w <= MAX_WIDTH) {
          document.documentElement.style.setProperty('--focus-panel-width', w + 'px');
        }
      }
    } catch (e) { void e; }

    handle.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      isDragging = true;
      startX = e.clientX;
      startWidth = panelEl.getBoundingClientRect().width;
      handle.classList.add('focus-chapter-panel__resize-handle--active');
      handle.setPointerCapture(e.pointerId);
    });

    handle.addEventListener('pointermove', function (e) {
      if (!isDragging) return;
      var delta = e.clientX - startX;
      var newWidth = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidth + delta));
      document.documentElement.style.setProperty('--focus-panel-width', newWidth + 'px');
    });

    handle.addEventListener('pointerup', function (e) {
      if (!isDragging) return;
      isDragging = false;
      handle.classList.remove('focus-chapter-panel__resize-handle--active');
      try { handle.releasePointerCapture(e.pointerId); } catch (err) { void err; }
      // 保存
      var finalWidth = panelEl.getBoundingClientRect().width;
      try { localStorage.setItem('zenwriter-focus-panel-width', String(Math.round(finalWidth))); } catch (err2) { void err2; }
    });

    // ダブルクリックでデフォルト幅に復帰
    handle.addEventListener('dblclick', function () {
      document.documentElement.style.setProperty('--focus-panel-width', DEFAULT_WIDTH + 'px');
      try { localStorage.removeItem('zenwriter-focus-panel-width'); } catch (e) { void e; }
    });
  }

  function getEditorText() {
    // ContentGuard 経由で統一取得 (WYSIWYG/textarea 両対応)
    var G = window.ZWContentGuard;
    if (G) return G.getEditorContent();

    // フォールバック: ContentGuard 未ロード時
    var E = window.ZenWriterEditor;
    if (E && typeof E.getEditorValue === 'function') {
      return E.getEditorValue() || '';
    }
    var editor = document.getElementById('editor');
    if (!editor) return '';
    return editor.value || '';
  }

  function setEditorText(text) {
    // ContentGuard 経由で統一書込 (バックアップなし: 章操作は意図的な上書き)
    var G = window.ZWContentGuard;
    if (G) {
      G.safeSetContent(text, { backup: false });
      return;
    }

    // フォールバック
    if (window.ZenWriterEditor && typeof window.ZenWriterEditor.setContent === 'function') {
      window.ZenWriterEditor.setContent(text);
      return;
    }
    var editor = document.getElementById('editor');
    if (editor) {
      editor.value = text || '';
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  // session 91: insertTocTemplate は renderFooterStats 廃止で未使用化、削除。
  // 復活が必要な場合は ZWChapterNav.generateTocText() + setEditorText() で再構築可能。

  function formatCount(n) {
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
    return String(n);
  }

  // ---- Bootstrap ----

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
