# UI Surface and Controls

**用語の正本**: UI 状態モデルは `docs/INTERACTION_NOTES.md`、挙動上の不変条件は `docs/INVARIANTS.md` を正とする。本ファイルは DOM 表面と操作入口の台帳に限定する。

## 現行モデル

| 軸 | 現行の扱い |
|----|------------|
| スリムヘッダー / 没入 | `#zw-slim-header`（38px）と 1アクション没入モード（`Alt+Shift+Z` / `Esc`, `data-zen-immersion`）が公開シェル基準 |
| ワークベンチ 3領域 | 左ナビ `#zw-left-pane`（文書・章専用）、中央執筆面、`#zw-right-pane`（Story Wiki / 章情報 / アウトライン）を着脱可能に構成 |
| Story Wiki 導線 | 右ペイン + 中央2カラムシート `#zw-wiki-sheet` + 本文 `[[語句]]` ポップオーバー `#zw-wiki-popover` |
| command palette | `F2` / Electron menu / shortcut で開く横断操作入口 |
| 互換シェル（Stage 2） | `#sidebar`（`#sidebar-left-nav` 含む）・`#dock-panel-left`・`#focus-chapter-panel` は `data-legacy-compat="true"` の内部互換 / ローカルModホストとして保持（`#show-toolbar` FAB は Stage 1 撤去済み） |
| 再生オーバーレイ | `data-reader-overlay-open` で開閉する読者視点確認 surface。UI mode ではない |
| 編集面 | Rich editing（本文のみ。`#zw-slash-menu`・`#wysiwyg-toolbar`） / MD preview / developer-mode Markdown source |

## Writing UX 階層

本筋の執筆体験では、常に **Editor canvas > 保存/文字数 status > Documents/Sections > on-demand Reference / Story Wiki > Live Settings / Local Mods > experimental memo** の順で主従を判断する。Floating memo lab は dev-only の実験 surface であり、保存安心感・文書管理より上位に置かない。

## Surface 台帳

| Surface | 主な DOM / controller | 役割 |
|---------|----------------------|------|
| slim header & shell | `#zw-slim-header`, `js/workbench-shell.js` | 既定は非表示（上端ホバー / `Alt+Shift+H` / ピン留めで表示）。パンくず・左右ペイン・Reader・`F2`・没入・設定・ピンの1行ヘッダーと3領域レイアウト制御 |
| left navigator | `#zw-left-pane`, `js/workbench-shell.js` | 文書切替・`+ 文書`・I/Oメニュー・章一覧/インライン改名/章削除（確認あり）・`+ 新しい章`（`#sidebar` と排他） |
| writing canvas controls | `#zw-slash-menu`, `#wysiwyg-toolbar`, `js/workbench-editor.js` | `[[Wiki]]` 囲み（`#wysiwyg-wikilink`）、IME非干渉 `/` ブロック・分岐挿入 |
| right reference pane | `#zw-right-pane`, `js/workbench-shell.js` | Story Wiki 参照、章メタ（`wp-ng-0.3` `stageId`/`archetype`/`place`）、アウトライン |
| Story Wiki sheet/popover | `#zw-wiki-sheet`, `#zw-wiki-popover`, `js/workbench-wiki.js` | 2カラム作成・編集・削除・章バックリンク・非破壊本文ポップオーバー |
| live settings modal | `#settings-modal`, `js/workbench-settings.js` | テーマ・文字組み・執筆補助の即時反映と `#settings-gadgets-panel`（ローカルMod） |
| writing status chip | `#writing-status-chip`, `js/writing-status-chip.js` | Reader / Floating memo lab 非表示時の非操作型 status。文字数と `編集中` / `保存済み` / `保存失敗` を表示 |
| Floating memo lab | `#memo-field-lab`, `js/floating-memo-field.js` | dev-only experimental surface |
| window controls island | `#electron-window-controls`, `#electron-window-drag-handle`, `js/electron-bridge.js` | Electron frameless window の移動 handle（active/focus 時のみ drag）と最小化・最大化・閉じる |
| legacy compat containers | `#sidebar`, `#dock-panel-left`, `#focus-chapter-panel` (`data-legacy-compat="true"`) | Stage-2 段階整理まで保持する互換パネル・アコーディオンガジェット群（`#zw-left-pane` 等表示時は左端ホバーを抑止） |
| command palette | `js/command-palette.js` | visible command の集約先 |
| replay surface | `js/reader-preview.js` | 読者視点確認と HTML export |

## Action Label Lanes

| Lane | 表記 | 対象 |
|------|------|------|
| 文書作成 | `+ 文書` / `+ フォルダ` | 左ナビ / Documents tree |
| 章作成 | `+ 新しい章` | 左ナビ章構成 |
| 本文保存 | `保存` / `保存（手動・即時）` | 現在の Editor 本文 |
| 入出力 | `TXT書き出し` / `JSON書き出し` / `JSON読み込み` / `NarrativeGenの原稿を読み込む` / `NarrativeGen用に書き出す` | 左ナビ I/O・ファイル入出庫 |
| Wiki作成 | `+ Wikiページ` / `広く開く`（右ペイン Story Wiki 本文の固定ツールバー） | Story Wiki entry / 2カラムシート |
| 構成作成 | `+ 構成プリセット` | Outline level preset |
| 視覚設定 | `プロファイル適用` / `プロファイル保存` / `プロファイル削除` | Visual Profile |
| ガジェット構成 | `ロードアウト保存` / `ロードアウト複製` / `ロードアウト適用` / `ロードアウト削除` | LoadoutManager |

## 操作入口

| 操作 | 正の入口 | 補助入口 |
|------|----------|----------|
| 左ナビ・文書/章移動 | `#zw-header-left-toggle` | `command-palette` (`workbench-left-nav`) / Electron `シェル(&V) > 左ナビ（文書・章）(&N)` |
| Story Wiki / 章情報 | `#zw-header-wiki-btn` / `#zw-header-inspector-btn` | `command-palette` (`workbench-wiki-sheet` 等) / Electron `シェル(&V)` |
| 没入モード | `#zw-header-zen-btn` / `Alt+Shift+Z` | `Esc` 解除 / `command-palette` (`workbench-toggle-zen`) |
| 設定（ライブ） | `#zw-header-settings-btn` / `Ctrl+,` | `#zw-left-settings-btn` / `command-palette` (`workbench-live-settings`) |
| window 移動 | 右上 `#electron-window-controls` 内 `#electron-window-drag-handle` | island 表示 active / focus 中だけ drag。左上・本文・スリムヘッダーは no-drag |
| command palette 表示 | `F2` / `#zw-header-palette-btn` | `Ctrl+P` / Electron menu |
| 再生オーバーレイ | `#zw-header-reader-btn` / `Alt+Shift+R` | `command-palette` (`reader-overlay-toggle`) / Electron `Reader を開く / 閉じる(&D)` |
| 旧ガジェット群（互換） | `#zw-left-legacy-gadgets-btn` | `Alt+1` / `#sidebar-edge-rail`（新ワークベンチ閉時） / `#sidebar-nav-back` |
| ヘルプ | command palette `open-help` / `F1` | help modal controller |

## 更新原則

1. 公開 UI 判断で `display mode` を主語にしない。
2. 再生オーバーレイを第 3 の UI mode に戻さない。
3. left nav category の label / icon / panel / gadget loadout は必ず同じ対象を指す。
4. one-off style を増やさず、sidebar / gadget / documents controls は shell token に寄せる。
5. 入口を増やす前に command palette または既存 shell surface へ集約できないか確認する。
