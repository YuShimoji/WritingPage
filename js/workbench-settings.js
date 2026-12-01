/**
 * workbench-settings.js
 * Phase 2 Live Settings Modal Controller:
 * - Theme presets + live typography sliders (font size, line height, wrap width, vertical writing)
 * - Writing assist toggles (typewriter, focus mode, autoSave HUD, newline effects, word goal)
 * - Preserves #settings-gadgets-panel (Local Mods) and legacy advanced gadget escape hatch
 */
(function () {
  'use strict';

  var activeTab = 'all';

  function getStorage() {
    return window.ZenWriterStorage || null;
  }

  function loadSettings() {
    var storage = getStorage();
    if (storage && typeof storage.loadSettings === 'function') {
      return storage.loadSettings() || {};
    }
    return {};
  }

  function saveSettingsPatch(patch) {
    var storage = getStorage();
    if (!storage || typeof storage.loadSettings !== 'function' || typeof storage.saveSettings !== 'function') {
      return;
    }
    var current = storage.loadSettings() || {};
    var next = { ...current, ...patch };
    storage.saveSettings(next);
    try {
      window.dispatchEvent(new CustomEvent('ZenWriterSettingsChanged'));
    } catch (_) { /* ignore */ }
  }

  function applyWrapWidth(remVal) {
    var clamped = Math.max(32, Math.min(56, parseInt(remVal, 10) || 42));
    document.documentElement.style.setProperty('--wrap-ch', clamped + 'rem');
    return clamped;
  }

  function restoreSavedLayout() {
    var s = loadSettings();
    var wrapRem = s && s.editorLayout && typeof s.editorLayout.wrapRem === 'number'
      ? s.editorLayout.wrapRem
      : null;
    if (wrapRem) {
      applyWrapWidth(wrapRem);
    }
  }

  function getThemePresets() {
    if (window.ThemeRegistry && typeof window.ThemeRegistry.listPresets === 'function') {
      return window.ThemeRegistry.listPresets().map(function (p) {
        return {
          id: p.id,
          label: window.ThemeRegistry.getLabel(p.id),
          bgColor: (p.colors && p.colors.bgColor) || '#1f2220'
        };
      });
    }
    return [
      { id: 'dark', label: 'ダーク', bgColor: '#1f2220' },
      { id: 'light', label: 'ライト', bgColor: '#fbf9f4' },
      { id: 'sepia', label: 'セピア', bgColor: '#f6efe0' }
    ];
  }

  function isVerticalWritingEnabled() {
    var wysiwyg = document.getElementById('wysiwyg-editor');
    if (wysiwyg && wysiwyg.classList.contains('vertical-writing')) return true;
    try {
      return localStorage.getItem('zenwriter-vertical-writing') === 'true';
    } catch (_) {
      return false;
    }
  }

  function setVerticalWriting(enabled) {
    var rte = window.ZenWriterEditor && window.ZenWriterEditor.richTextEditor;
    if (rte && typeof rte._setVerticalWriting === 'function') {
      rte._setVerticalWriting(!!enabled);
      return;
    }
    var wysiwyg = document.getElementById('wysiwyg-editor');
    if (wysiwyg) {
      wysiwyg.classList.toggle('vertical-writing', !!enabled);
    }
    try {
      localStorage.setItem('zenwriter-vertical-writing', enabled ? 'true' : 'false');
    } catch (_) { /* ignore */ }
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

  function renderAppearanceSection() {
    var container = document.getElementById('zw-settings-appearance-body');
    if (!container) return;

    var s = loadSettings();
    var currentTheme = s.theme || document.documentElement.getAttribute('data-theme') || 'dark';
    var fontSize = Math.round(Number(s.editorFontSize || s.fontSize || 17));
    var lineHeight = Number(s.lineHeight || 1.85);
    var wrapRem = (s.editorLayout && typeof s.editorLayout.wrapRem === 'number') ? s.editorLayout.wrapRem : 42;
    var verticalOn = isVerticalWritingEnabled();
    var presets = getThemePresets();

    var html = [];
    html.push('<div class="zw-settings-theme-grid" role="group" aria-label="テーマ一覧">');
    presets.forEach(function (preset) {
      var active = preset.id === currentTheme;
      html.push('<button type="button" class="zw-settings-theme-chip" data-zw-theme="' + escapeHtml(preset.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">');
      html.push('<span class="zw-settings-swatch" style="background:' + escapeHtml(preset.bgColor) + ';"></span>');
      html.push('<span>' + escapeHtml(preset.label) + '</span>');
      html.push('</button>');
    });
    html.push('</div>');

    html.push('<label class="zw-settings-slider-row">');
    html.push('<span>本文文字サイズ (<strong id="zw-set-val-size">' + fontSize + 'px</strong>)</span>');
    html.push('<input id="zw-set-font-size" type="range" min="14" max="24" step="1" value="' + fontSize + '" />');
    html.push('</label>');

    html.push('<label class="zw-settings-slider-row">');
    html.push('<span>行間 (<strong id="zw-set-val-lh">' + lineHeight.toFixed(2) + '</strong>)</span>');
    html.push('<input id="zw-set-line-height" type="range" min="1.4" max="2.2" step="0.05" value="' + lineHeight + '" />');
    html.push('</label>');

    html.push('<label class="zw-settings-slider-row">');
    html.push('<span>1行の幅 (<strong id="zw-set-val-wrap">' + wrapRem + 'rem</strong>)</span>');
    html.push('<input id="zw-set-wrap-width" type="range" min="32" max="56" step="2" value="' + wrapRem + '" />');
    html.push('</label>');

    html.push('<label class="zw-settings-toggle-row">');
    html.push('<span>縦書き表示（リッチ編集）</span>');
    html.push('<input id="zw-set-vertical" type="checkbox" ' + (verticalOn ? 'checked' : '') + ' />');
    html.push('</label>');

    container.innerHTML = html.join('');
  }

  function renderAssistSection() {
    var container = document.getElementById('zw-settings-assist-body');
    if (!container) return;

    var s = loadSettings();
    var tw = !!(s.typewriter && s.typewriter.enabled);
    var fm = !!(s.focusMode && s.focusMode.enabled);
    var autoHud = !(s.autoSave && s.autoSave.enabled === false);
    var breakNl = !(s.editor && s.editor.effectBreakAtNewline === false);
    var persistNl = !!(s.editor && s.editor.effectPersistDecorAcrossNewline);
    var goalTarget = (s.goal && typeof s.goal.target === 'number') ? s.goal.target : 0;

    var html = [];
    html.push('<div class="zw-settings-toggle-grid">');
    html.push('<label class="zw-settings-toggle-row"><span>タイプライター中央維持</span><input id="zw-set-typewriter" type="checkbox" ' + (tw ? 'checked' : '') + ' /></label>');
    html.push('<label class="zw-settings-toggle-row"><span>現在行以外を減光</span><input id="zw-set-focus-mode" type="checkbox" ' + (fm ? 'checked' : '') + ' /></label>');
    html.push('<label class="zw-settings-toggle-row"><span>自動保存通知 HUD を表示</span><input id="zw-set-autosave-hud" type="checkbox" ' + (autoHud ? 'checked' : '') + ' /></label>');
    html.push('<label class="zw-settings-toggle-row"><span>改行後の装飾を切る</span><input id="zw-set-break-newline" type="checkbox" ' + (breakNl ? 'checked' : '') + ' /></label>');
    html.push('<label class="zw-settings-toggle-row"><span>改行後も装飾を続ける</span><input id="zw-set-persist-newline" type="checkbox" ' + (persistNl ? 'checked' : '') + ' /></label>');
    html.push('<label class="zw-settings-toggle-row"><span>目標文字数</span><input id="zw-set-goal-target" type="number" min="0" step="500" class="zw-rp-input" style="width:100px;" value="' + goalTarget + '" /></label>');
    html.push('</div>');
    html.push('<p class="zw-settings-note">本文と章構造の自動保存は常に有効です。通知 HUD 設定は通知表示の有無のみを切り替えます。</p>');

    container.innerHTML = html.join('');
  }

  function setSection(tabId) {
    activeTab = tabId || 'all';
    document.querySelectorAll('.zw-settings-nav-btn[data-zw-stab]').forEach(function (btn) {
      var selected = btn.getAttribute('data-zw-stab') === activeTab;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
    document.querySelectorAll('.zw-settings-section[data-zw-ssec]').forEach(function (sec) {
      var name = sec.getAttribute('data-zw-ssec');
      sec.hidden = activeTab !== 'all' && name !== activeTab;
    });
  }

  function sync() {
    renderAppearanceSection();
    renderAssistSection();
    setSection(activeTab);
  }

  function ensureSettingsGadgetsInitialized() {
    var panel = document.getElementById('settings-gadgets-panel');
    if (!panel || panel.children.length > 0) return;
    if (window.ZWGadgets && typeof window.ZWGadgets.init === 'function') {
      window.ZWGadgets.init('#settings-gadgets-panel', { group: 'settings' });
    }
  }

  function open() {
    var modal = document.getElementById('settings-modal');
    if (!modal) return;
    ensureSettingsGadgetsInitialized();
    sync();
    modal.style.display = 'flex';
    modal.setAttribute('aria-hidden', 'false');
    var closeBtn = document.getElementById('close-settings-modal');
    if (closeBtn) {
      setTimeout(function () { closeBtn.focus(); }, 30);
    }
  }

  function close() {
    var modal = document.getElementById('settings-modal');
    if (!modal) return;
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
    var wysiwyg = document.getElementById('wysiwyg-editor');
    var editor = document.getElementById('editor');
    if (wysiwyg && wysiwyg.style.display !== 'none') {
      wysiwyg.focus();
    } else if (editor) {
      editor.focus();
    }
  }

  function bindEvents() {
    var modal = document.getElementById('settings-modal');
    if (!modal) return;

    modal.addEventListener('click', function (e) {
      var navBtn = e.target.closest('[data-zw-stab]');
      if (navBtn) {
        setSection(navBtn.getAttribute('data-zw-stab'));
        return;
      }

      var themeBtn = e.target.closest('[data-zw-theme]');
      if (themeBtn) {
        var themeId = themeBtn.getAttribute('data-zw-theme');
        if (window.ZenWriterTheme && typeof window.ZenWriterTheme.applyTheme === 'function') {
          window.ZenWriterTheme.applyTheme(themeId);
        }
        renderAppearanceSection();
        return;
      }

      if (e.target && e.target.id === 'zw-settings-open-legacy-advanced') {
        close();
        if (window.ZenWriterApp && typeof window.ZenWriterApp.openSettingsModal === 'function') {
          window.ZenWriterApp.openSettingsModal();
        }
      }
    });

    modal.addEventListener('input', function (e) {
      var target = e.target;
      if (!target || !target.id) return;
      var s = loadSettings();

      if (target.id === 'zw-set-font-size') {
        var px = parseInt(target.value, 10) || 17;
        var valSize = document.getElementById('zw-set-val-size');
        if (valSize) valSize.textContent = px + 'px';
        if (window.ZenWriterTheme && typeof window.ZenWriterTheme.applyFontSettings === 'function') {
          window.ZenWriterTheme.applyFontSettings(
            s.fontFamily || s.fontFamilyContent,
            s.fontSize || 16,
            s.lineHeight || 1.85,
            s.uiFontSize || 16,
            px
          );
        } else {
          document.documentElement.style.setProperty('--editor-font-size', (px / 16) + 'rem');
          saveSettingsPatch({ editorFontSize: px });
        }
        return;
      }

      if (target.id === 'zw-set-line-height') {
        var lh = parseFloat(target.value) || 1.85;
        var valLh = document.getElementById('zw-set-val-lh');
        if (valLh) valLh.textContent = lh.toFixed(2);
        if (window.ZenWriterTheme && typeof window.ZenWriterTheme.applyFontSettings === 'function') {
          window.ZenWriterTheme.applyFontSettings(
            s.fontFamily || s.fontFamilyContent,
            s.fontSize || 16,
            lh,
            s.uiFontSize || 16,
            s.editorFontSize || s.fontSize || 17
          );
        } else {
          document.documentElement.style.setProperty('--line-height', String(lh));
          saveSettingsPatch({ lineHeight: lh });
        }
        return;
      }

      if (target.id === 'zw-set-wrap-width') {
        var rem = applyWrapWidth(target.value);
        var valWrap = document.getElementById('zw-set-val-wrap');
        if (valWrap) valWrap.textContent = rem + 'rem';
        var nextLayout = { ...(s.editorLayout || {}), wrapRem: rem };
        saveSettingsPatch({ editorLayout: nextLayout });
        return;
      }

      if (target.id === 'zw-set-goal-target') {
        var goalVal = Math.max(0, parseInt(target.value, 10) || 0);
        saveSettingsPatch({ goal: { ...(s.goal || {}), target: goalVal } });
        if (window.ZenWriterEditor && typeof window.ZenWriterEditor.updateWordCount === 'function') {
          window.ZenWriterEditor.updateWordCount();
        }
      }
    });

    modal.addEventListener('change', function (e) {
      var target = e.target;
      if (!target || !target.id) return;
      var s = loadSettings();

      if (target.id === 'zw-set-vertical') {
        setVerticalWriting(!!target.checked);
        return;
      }
      if (target.id === 'zw-set-typewriter') {
        saveSettingsPatch({ typewriter: { ...(s.typewriter || {}), enabled: !!target.checked } });
        return;
      }
      if (target.id === 'zw-set-focus-mode') {
        saveSettingsPatch({ focusMode: { ...(s.focusMode || {}), enabled: !!target.checked } });
        return;
      }
      if (target.id === 'zw-set-autosave-hud') {
        saveSettingsPatch({ autoSave: { ...(s.autoSave || {}), enabled: !!target.checked } });
        return;
      }
      if (target.id === 'zw-set-break-newline') {
        saveSettingsPatch({ editor: { ...(s.editor || {}), effectBreakAtNewline: !!target.checked } });
        return;
      }
      if (target.id === 'zw-set-persist-newline') {
        saveSettingsPatch({ editor: { ...(s.editor || {}), effectPersistDecorAcrossNewline: !!target.checked } });
      }
    });
  }

  function init() {
    restoreSavedLayout();
    bindEvents();
    sync();
  }

  window.ZWWorkbenchSettings = {
    open: open,
    close: close,
    sync: sync,
    setSection: setSection
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
