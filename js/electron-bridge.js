// electron-bridge.js — Connects Electron IPC to existing app functionality.
// Only activates when running inside Electron (window.electronAPI exists).
(function () {
    'use strict';

    if (!window.electronAPI || !window.electronAPI.isElectron) return;

    document.documentElement.classList.add('is-electron');
    document.body.classList.add('is-electron');

    const api = window.electronAPI;

    function showCommandPalette() {
        if (window.commandPalette && typeof window.commandPalette.show === 'function') {
            window.commandPalette.show();
            return true;
        }
        return false;
    }

    function toggleCommandPalette() {
        if (window.commandPalette && typeof window.commandPalette.toggle === 'function') {
            window.commandPalette.toggle();
            return true;
        }
        return false;
    }

    /* ---------- Menu command routing ---------- */
    api.onMenuCommand((channel, ...args) => {
        switch (channel) {
            case 'menu:new-document':
                if (window.ZenWriterStorage && typeof window.ZenWriterStorage.createDocument === 'function') {
                    window.ZenWriterStorage.createDocument();
                    const editor = document.getElementById('editor');
                    if (editor) editor.value = '';
                }
                break;

            case 'menu:find':
                if (window.ZenWriterEditor && typeof window.ZenWriterEditor.toggleSearchPanel === 'function') {
                    window.ZenWriterEditor.toggleSearchPanel();
                }
                break;

            case 'menu:find-replace':
                if (window.ZenWriterEditor && typeof window.ZenWriterEditor.toggleSearchPanel === 'function') {
                    window.ZenWriterEditor.toggleSearchPanel();
                }
                break;

            case 'menu:print':
                window.print();
                break;

            case 'menu:toggle-workbench-left':
                if (window.ZWWorkbenchShell && typeof window.ZWWorkbenchShell.toggleLeftPane === 'function') {
                    window.ZWWorkbenchShell.toggleLeftPane();
                }
                break;

            case 'menu:toggle-right-wiki':
                if (window.ZWWorkbenchShell && typeof window.ZWWorkbenchShell.toggleRightPane === 'function') {
                    window.ZWWorkbenchShell.toggleRightPane('wiki');
                }
                break;

            case 'menu:toggle-right-inspector':
                if (window.ZWWorkbenchShell && typeof window.ZWWorkbenchShell.toggleRightPane === 'function') {
                    window.ZWWorkbenchShell.toggleRightPane('inspector');
                }
                break;

            case 'menu:toggle-zen-immersion':
                if (window.ZWWorkbenchShell && typeof window.ZWWorkbenchShell.toggleZenMode === 'function') {
                    window.ZWWorkbenchShell.toggleZenMode();
                }
                break;

            case 'menu:toggle-sidebar': {
                if (window.sidebarManager && typeof window.sidebarManager.toggleSidebar === 'function') {
                    window.sidebarManager.toggleSidebar();
                } else {
                    const btn = document.getElementById('toggle-sidebar');
                    if (btn) btn.click();
                }
                break;
            }

            case 'menu:return-left-nav-root':
                if (window.sidebarManager && typeof window.sidebarManager.returnToLeftNavRoot === 'function') {
                    window.sidebarManager.returnToLeftNavRoot();
                }
                break;

            case 'menu:open-command-palette':
                showCommandPalette();
                break;

            case 'menu:toggle-toolbar': {
                toggleCommandPalette();
                break;
            }

            case 'menu:toggle-focus':
                showCommandPalette();
                break;

            case 'menu:toggle-reader-overlay':
                if (window.ZWReaderPreview && typeof window.ZWReaderPreview.toggle === 'function') {
                    window.ZWReaderPreview.toggle();
                }
                break;

            case 'menu:toggle-typewriter':
                if (window.ZenWriterEditor && typeof window.ZenWriterEditor.toggleTypewriterMode === 'function') {
                    window.ZenWriterEditor.toggleTypewriterMode();
                }
                break;

            case 'menu:toggle-minimal':
                toggleMinimalMode();
                break;

            case 'menu:zoom-in':
                adjustZoom(1);
                break;
            case 'menu:zoom-out':
                adjustZoom(-1);
                break;
            case 'menu:zoom-reset':
                resetZoom();
                break;

            case 'menu:export': {
                const format = args[0];
                handleExport(format);
                break;
            }

            case 'menu:export-project-json': {
                const storage = window.ZenWriterStorage;
                if (storage && storage.exportProjectJSON) {
                    const docId = storage.getCurrentDocId ? storage.getCurrentDocId() : null;
                    if (docId) storage.exportProjectJSON(docId);
                }
                break;
            }

            case 'menu:import-project-json': {
                const storage2 = window.ZenWriterStorage;
                if (storage2 && storage2.importProjectJSONFromFile) {
                    storage2.importProjectJSONFromFile().then(function (docId) {
                        if (docId) {
                            if (storage2.setCurrentDocId) storage2.setCurrentDocId(docId);
                            if (window.ZenWriterEditor && typeof window.ZenWriterEditor.loadContent === 'function') {
                                window.ZenWriterEditor.loadContent();
                            }
                        } else if (docId === null && window.ZenWriterEditor && typeof window.ZenWriterEditor.showNotification === 'function') {
                            const message = (window.UILabels && window.UILabels.PROJECT_IMPORT_SAFE_FAILURE) || 'JSON読み込みに失敗しました。現在の文書は保持されています。';
                            window.ZenWriterEditor.showNotification(message, 3000);
                        }
                    });
                }
                break;
            }
        }
    });

    /* ---------- File open (main -> renderer) ---------- */
    api.onFileOpened((data) => {
        const editor = document.getElementById('editor');
        if (editor) {
            editor.value = data.content;
            editor.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (window.ZenWriterStorage && typeof window.ZenWriterStorage.saveContent === 'function') {
            window.ZenWriterStorage.saveContent(data.content);
        }
    });

    /* ---------- File save (main requests content) ---------- */
    api.onRequestContentForSave((filePath) => {
        const editor = document.getElementById('editor');
        const content = editor ? editor.value : '';
        api.sendSaveContent(filePath, content);
    });

    api.onFileSaved((data) => {
        if (data.success) {
            showNotification('保存しました: ' + data.path.split(/[\\/]/).pop());
        }
    });

    /* ---------- Export ---------- */
    async function handleExport(format) {
        const editor = document.getElementById('editor');
        const content = editor ? editor.value : '';
        const docs = window.ZenWriterStorage ? window.ZenWriterStorage.loadDocuments() : [];
        const currentDoc = docs.find(d => d.id === (window.ZenWriterStorage ? window.ZenWriterStorage.getCurrentDocId() : ''));
        const baseName = (currentDoc ? currentDoc.name : '無題').replace(/\.[^.]+$/, '');

        let exportContent = content;
        let defaultName = baseName;
        let filters = [];

        switch (format) {
            case 'txt':
                defaultName += '.txt';
                filters = [{ name: 'テキストファイル', extensions: ['txt'] }];
                break;
            case 'html': {
                const rendered = renderMarkdown(content);
                exportContent = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><title>${baseName}</title><style>body{font-family:sans-serif;max-width:800px;margin:2em auto;line-height:1.8;}</style></head><body>${rendered}</body></html>`;
                defaultName += '.html';
                filters = [{ name: 'HTMLファイル', extensions: ['html'] }];
                break;
            }
            case 'md':
                defaultName += '.md';
                filters = [{ name: 'Markdownファイル', extensions: ['md'] }];
                break;
        }

        const result = await api.exportFile(exportContent, defaultName, filters);
        if (result.success) {
            showNotification('エクスポート完了: ' + result.path.split(/[\\/]/).pop());
        }
    }

    /* ---------- Legacy mode menu compatibility ---------- */
    function toggleMinimalMode() {
        showCommandPalette();
    }

    /* ---------- System theme sync ---------- */
    api.getSystemTheme().then((theme) => {
        document.dispatchEvent(new CustomEvent('electron:theme', { detail: theme }));
    });
    api.onThemeChanged((theme) => {
        document.dispatchEvent(new CustomEvent('electron:theme', { detail: theme }));
    });

    api.onMoved(() => {
        if (window.ZWEdgeHover && typeof window.ZWEdgeHover.notifyWindowMoved === 'function') {
            window.ZWEdgeHover.notifyWindowMoved();
        }
    });

    /* ---------- Auto-updater UI ---------- */
    api.onUpdateAvailable((info) => {
        showNotification(`新しいバージョン ${info.version} が利用可能です`, 'update');
    });
    api.onUpdateDownloaded(() => {
        if (confirm('アップデートがダウンロードされました。今すぐ再起動してインストールしますか？')) {
            api.installUpdate();
        }
    });
    api.onUpdaterError((msg) => {
        console.warn('Auto-updater error:', msg);
    });

    /* ---------- Helpers ---------- */
    function adjustZoom(direction) {
        const editor = document.getElementById('editor');
        if (!editor) return;
        const current = parseFloat(window.getComputedStyle(editor).fontSize) || 16;
        const newSize = Math.max(10, Math.min(48, current + direction * 2));
        editor.style.fontSize = (newSize / 16) + 'rem';
    }

    function resetZoom() {
        const editor = document.getElementById('editor');
        if (editor) editor.style.fontSize = '';
    }

    function renderMarkdown(text) {
        if (window.markdownit) {
            const md = window.markdownit();
            return md.render(text);
        }
        // Simple fallback
        return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>');
    }

    function showNotification(message, type) {
        if (window.ZenWriterHUD && typeof window.ZenWriterHUD.show === 'function') {
            window.ZenWriterHUD.show(message);
        } else {
            console.info('[Zen Writer]', message, type || '');
        }
    }

    /* ---------- Frameless window controls ---------- */
    function setupWindowControlsReveal() {
        const island = document.getElementById('electron-window-controls');
        if (!island) return;

        const activeAttribute = 'data-window-controls-active';
        const revealExitBufferPx = 8;
        let pointerMoveFrame = 0;

        function isReaderOverlayOpen() {
            return document.documentElement.getAttribute('data-reader-overlay-open') === 'true';
        }

        function hasIslandFocus() {
            return island.matches(':focus-within');
        }

        function setControlsActive(active) {
            if (active && !isReaderOverlayOpen()) {
                document.body.setAttribute(activeAttribute, 'true');
                return;
            }
            document.body.removeAttribute(activeAttribute);
        }

        function pointHitsIsland(x, y) {
            const rect = island.getBoundingClientRect();
            return x >= rect.left - revealExitBufferPx
                && x <= rect.right + revealExitBufferPx
                && y >= rect.top - revealExitBufferPx
                && y <= rect.bottom + revealExitBufferPx;
        }

        function updateFromPointer(event) {
            const x = event.clientX;
            const y = event.clientY;
            if (pointerMoveFrame) window.cancelAnimationFrame(pointerMoveFrame);
            pointerMoveFrame = window.requestAnimationFrame(() => {
                pointerMoveFrame = 0;
                if (isReaderOverlayOpen()) {
                    setControlsActive(false);
                    return;
                }
                setControlsActive(pointHitsIsland(x, y) || hasIslandFocus());
            });
        }

        island.addEventListener('pointerenter', () => setControlsActive(true));
        island.addEventListener('pointerleave', (event) => {
            if (!hasIslandFocus() && !pointHitsIsland(event.clientX, event.clientY)) {
                setControlsActive(false);
            }
        });
        island.addEventListener('focusin', () => setControlsActive(true));
        island.addEventListener('focusout', () => {
            window.setTimeout(() => {
                if (!hasIslandFocus()) setControlsActive(false);
            }, 0);
        });
        document.addEventListener('pointermove', updateFromPointer, { passive: true });
        document.addEventListener('pointerdown', updateFromPointer, { passive: true });

        const readerOverlayObserver = new MutationObserver(() => {
            if (isReaderOverlayOpen()) setControlsActive(false);
        });
        readerOverlayObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-reader-overlay-open']
        });
    }

    function setupWindowControls() {
        const btnMin = document.getElementById('win-minimize');
        const btnMax = document.getElementById('win-maximize');
        const btnClose = document.getElementById('win-close');

        if (btnMin) btnMin.addEventListener('click', () => api.minimize());
        if (btnMax) btnMax.addEventListener('click', () => api.maximize());
        if (btnClose) btnClose.addEventListener('click', () => api.close());

        // Update maximize/restore icon
        async function updateMaxIcon() {
            if (!btnMax) return;
            const maximized = await api.isMaximized();
            const icon = btnMax.querySelector('[data-lucide], svg');
            if (icon) {
                const nextIcon = document.createElement('i');
                nextIcon.setAttribute('data-lucide', maximized ? 'copy' : 'square');
                nextIcon.setAttribute('aria-hidden', 'true');
                icon.replaceWith(nextIcon);
                if (window.lucide) window.lucide.createIcons({ nodes: [nextIcon] });
            }
            btnMax.title = maximized ? '元に戻す' : '最大化';
            btnMax.setAttribute('aria-label', maximized ? '元に戻す' : '最大化');
        }

        updateMaxIcon();
        api.onMaximizedChanged(() => updateMaxIcon());
    }

    setupWindowControlsReveal();
    setupWindowControls();

    /* ---------- Double-click toolbar / slim header to maximize/restore ---------- */
    const toolbar = document.querySelector('.toolbar');
    if (toolbar) {
        toolbar.addEventListener('dblclick', (e) => {
            if (e.target.closest('button, input, select, a, [contenteditable]')) return;
            api.maximize();
        });
    }
    const slimHeader = document.getElementById('zw-slim-header');
    if (slimHeader) {
        slimHeader.addEventListener('dblclick', (e) => {
            if (e.target.closest('button, input, select, a, [contenteditable]')) return;
            api.maximize();
        });
    }

    console.info('[Electron Bridge] initialized');
})();
