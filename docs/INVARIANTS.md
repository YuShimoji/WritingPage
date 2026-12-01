# Invariants

破ってはいけない条件・責務境界・UX不変量を保持する正本。

**用語**: UI モードと**再生オーバーレイ**の区別・編集面との関係の**説明**は [`INTERACTION_NOTES.md`](INTERACTION_NOTES.md) の「Zen Writer UI 状態モデル」を正とする。本ファイルは挙動上の不変条件のみを列挙する。

## UX / Algorithmic Invariants

## 2026-12-01 Override: 3-Region Workbench Shell（現行正本）

- Session 121 の「常設上部 chrome なし / left-edge hover のみ」制約は本節で更新され、Phase 1〜5 で統合した **3領域ワークベンチ**（`css/tokens.css`・`css/workbench-shell.css`・`js/workbench-shell.js`・`js/workbench-settings.js`・`js/workbench-wiki.js`・`js/workbench-editor.js`）が現行の第一級 UI 正本。
- **1行スリムヘッダー & 没入モード**: `#zw-slim-header`（バー高 `--zw-header-bar-height: 38px`）は起動時・通常執筆時とも非表示で、上端6pxのホバー帯・`Alt+Shift+H`（先頭ボタンへフォーカス、`Esc` で本文へ）・ピン留め（`data-zw-header-pinned`。保存しない）でだけ出す。本文の押し下げ `--zw-header-height` はピン留め中だけ 38px、それ以外は 0px（非ピン表示は重ねて出す）。Session 121 の「上端 hover reveal を作らない」は旧 top chrome についての条件で、この現行ヘッダーには適用しない。ヘッダーには文書/章パンくず・左ナビ開閉・Story Wiki・章情報・Reader・`F2`・没入モード（`Alt+Shift+Z` / `Esc`, `data-zen-immersion='true'`）・ライブ設定を収める。Electron では `body.is-electron .zw-slim-header` を `-webkit-app-region: no-drag`（右余白 `136px`）に保ち、ウィンドウ移動は引き続き `#electron-window-drag-handle`（右上 controls island 表示・操作時のみ `drag`）に限定する。
- **3領域着脱ワークベンチ**: 左ペイン `#zw-left-pane`（200〜360px、文書・章ナビ専用、旧 `#sidebar` と排他）、中央執筆面（本文だけ。章タイトル枠・章バッジを置かない。章名変更と章削除（確認あり・最後の章の削除後は本文が空）は左ナビ、章メタは右ペイン「章情報」。`#wysiwyg-editor` + IME安全行頭 `/` 挿入メニュー `#zw-slash-menu` + 選択フローティングバー `#wysiwyg-toolbar` と `#wysiwyg-wikilink`）、右参照ペイン `#zw-right-pane`（280〜560px、Story Wiki / 章情報 `wp-ng-0.3` / アウトライン）。1040px 以下は左右ペインを自動オーバーレイ表示する。
- **Story Wiki 導線**: 右参照ペインの Story Wiki 本文の固定ツールバー（`.zw-rp-wiki-toolbar` の `#zw-right-expand-wiki`。タブバーには置かず、タブバーはタブ切替で形を変えない）から 1クリックで中央2カラム `#zw-wiki-sheet` へ展開でき、本文中の `[[語句]]` は非破壊ポップオーバー `#zw-wiki-popover` で参照・作成できる。
- **ライブ設定モーダル**: `#settings-modal`（`js/workbench-settings.js`）に文字組み・紙面・執筆補助・ローカルMod設定を集約し、既定 `すべて` タブで `#settings-gadgets-panel`（`plugin-manager` トグル群）の可視性を保つ。
- **Reader 開閉の同位置化**: Reader 表示中、`#reader-back-fab` はヘッダー Reader ボタンと同じ右端・上端・高さ（`--zw-reader-anchor-*`）とフラットなトークンで表示し、同じ位置の再クリックで執筆面へ戻る。空状態案内 `#wysiwyg-editor[data-empty]::before` は枠を付けず、最初の文字と同じ左端・字下げ・行に置く。
- **Visual Tokens**: `dark`（Ink Dark）/ `light`（Paper Light）/ `sepia`（Sepia）の Quiet Literary Editorial 階調（標準 `17px` / `line-height: 1.85` / `wrap-ch: 42rem`）。
- **Editor / Turndown 不変条件追加**: `RichTextTurndownRules.js` は `[[...]]` を `\[\[...\]\]` へエスケープせず保持する（単一角括弧エスケープは維持）。`#wysiwyg-toolbar` は `#editor-classic-layer` の外かつ直前に置き、`#wysiwyg-editor` からの `Shift+Tab` 到達性を保つ。`#zw-slash-menu` は文中の `/` や IME 変換中（`compositionstart`〜`compositionend` / `e.isComposing`）に開かない。
- **旧 UI 段階整理**: Stage 1 で未使用 FAB `#show-toolbar` を削除し、`#zw-left-pane`・没入モード・`#zw-wiki-sheet` 表示中の `#sidebar-edge-rail` 左端ホバー展開を抑止。Stage 2 互換保持（`data-legacy-compat="true"`）として `#sidebar`（6カテゴリ互換・ローカルModホスト）、`#dock-panel-left`、`#focus-chapter-panel` を段階移行まで維持する。

## Session 129: Left Nav Category Mapping

- Left nav の category anchor は、active category の `label` / `icon` / `panelId` / gadget loadout と常に同じ対象を指す。`sections` は `セクション` + `list-tree` + `sections-gadgets-panel` + `SectionsNavigator`、`structure` は `構造` + `file-text` + `structure-gadgets-panel` + Documents / Outline / StoryWiki / LinkGraph / SnapshotManager 系を持つ。
- Lucide は初回描画後に `<i data-lucide>` を `<svg>` へ置換するため、category 切替で icon を更新するときは `<i>` だけを探して属性変更しない。既存 `<svg>` を新しい `<i data-lucide>` に差し替え、Lucide 再描画に渡す。
- `#sidebar-nav-anchor` は `data-group` と `data-current-icon` を active category と同期する表示専用 anchor。root 戻りは `#sidebar-nav-back` と category-only の `#sidebar-nav-back-rail` が担う。E2E は label だけでなく icon と panel/gadget 対応も見る。

## Session 121 Override: Unified Shell UI

- 以下が **現行の UI 不変条件**。下位の `normal` / `focus` 記述は internal compatibility のために残っていても、新規実装と docs 更新ではこの節を優先する。
- 公開 UI は `display mode` を第一級概念にしない。ユーザー向け状態は **left nav hierarchy / command palette / Reader・Replay surface open state** で表す。
- `setUIMode('normal'|'focus')` は移行期の内部互換 API としてのみ扱う。新規 UI 仕様・visible command・manual test の起点にしない。
- visible top chrome surface は復活させない。`F2` / Electron menu / 旧 toolbar 互換経路は command palette を開き、上端 hover reveal・常時 visible handle・上部 drag lane を作らない。
- writing status chip は Reader 非表示 / Floating memo lab 非表示の通常執筆時だけ出る非操作型 status とする。文字数、編集中/保存済み/保存失敗、最後に保存済みへ遷移した時刻だけを表示し、`pointer-events: none` を維持する。Reader / Floating memo lab 表示中は隠す。
- Writing UX の主従は Editor canvas > 保存/文字数 status > Documents/Sections > on-demand Gadgets > experimental memo。Floating memo lab を保存・文書管理・Gadget 情報設計より上位の本流 surface として扱わない。
- Floating memo lab の背景 memo は visible title / state label / drag label / textarea 枠を持たない read-only fragment とする。foreground だけ borderless textarea を表示し、実験 overlay のまま editor / chapter / autosave 本流へ接続しない。
- frameless Electron window の通常移動は Electron-only の右上 window controls island 内 drag handle に限定する。左上には window drag region を置かず、island 非表示時の handle は `no-drag`、表示 active / focus 中だけ `drag` とする。最小化・最大化/復元・閉じる button は常に `no-drag` のまま右上局所 hover / focus 時だけ fade-in する。Editor本文、リッチ編集面、sidebar、left-edge rail、buttons、inputs、contenteditable を window drag region にしない。
- left nav は root/category 階層ナビ。root rail は通常時に完全非表示で、不可視の left edge rail に触れたときだけ fade-in する。root の検知幅は root rail の見た目幅と同期し、見た目幅を出たら即 dismiss する。root では全トップレベルカテゴリを表示し、**直前に開いていたカテゴリには再入の cue を残す**。category では active category を左上固定、非 active category を fade-out 後に hit-test 対象外へ移す。category 中の root 戻りは sidebar 左列の非操作領域クリックだけで発火し、button / input / link / tree item / gadget controls を奪わない。category 展開中は toolbar / header / accordion content を最終 category 幅で保持し、狭幅折り返しによる潰れ・縦長化を出さない。カテゴリ間の直接ジャンプは初期仕様に含めず、一度 root へ戻る。
- sidebar / gadget / documents の visible UI は unified shell の共通 token（`--shell-space-*`, `--shell-control-*`, `--shell-radius-*`, `--shell-scrollbar-*`, `--shell-field-bg`）を使う。normal unified shell では dock / chrome 系の上段 clutter を常設表示せず、gadget header は collapse affordance、専用 drag handle は並び替え affordance として分離する。`aria-expanded` と gadget body `aria-hidden` は必ず同期する。
- ガジェットは固定ラックではなく Local Gadget Mod として後から着脱できる境界を持つ。低頻度・実験的・個人用途の gadget は built-in へ直接追加せず、まず `js/plugins/<mod-id>/index.js` + `js/plugins/manifest.json` + 設定モーダル `ローカルMod` の enable 境界で扱う。Mod enable 状態は plugin manager、配置は loadout、gadget 内部設定は `ZWGadgets` prefs が担当する。
- gadget body は `.gadget` class を保持する。Story Wiki などの gadget 内 render が `root.className` を上書きする場合も `.gadget` を消してはならない。collapsed body は height だけでなく padding / margin / pointer area も残さない。
- Story Wiki full mode は containing gadget の collapsed / hidden 状態を解除し、full pane を sidebar の clipped category 幅ではなく viewport 幅で表示する。E2E は hidden duplicate ではなく `.swiki-full:visible` 内を scope して見る。
- category activation は shell を先に表示し、重い gadget render は次 frame / idle へ遅延する。表示前に hidden 幅で重い graph/canvas を同期描画しない。
- command palette と visible UI から `ui-mode-*` / `toggle-fullscreen` / top chrome 表示 command を外し、`F2` は command palette 表示に割り当てる。Electron menu の visible shell wording もこれに揃える。Normal left-edge hover は sidebar を force-open せず、root rail の一時 fade-in のみを行う。

- UI モードは `normal` / `focus` の 2 種。切替の単一入口は `setUIMode`。直接 `setAttribute('data-ui-mode', ...)` は禁止
- legacy stored UI values and saved `focus` mode指定は、公開 UI 縮退後の統合シェルでは `normal` に吸収する
- 執筆集中サイドバー（writing focus 系 UI）は `focus` モード時のみ有効。`normal` では従来のサイドバーアコーディオンを維持する
- hidden `ui-mode-select` は HTML から削除済み。コマンドパレットのモード切替は `ZenWriterApp.setUIMode()` と可視の mode-switch ボタン経由に統一する
- chapterMode は全ドキュメントで自動適用 (`ensureChapterMode`)。章追加は `Store.createChapter()` 経路のみ
- **chapterMode の章内容保存は常時実行 (必須)**。`settings.autoSave.enabled` はあくまで「自動保存 **通知 HUD** の表示有無」のみを制御する。保存そのものを止める設定ではない (session 109 で SSOT 化)
- **chapterMode の無名章はデータとして保持する**。`title === ''` の章は UI 表示でだけプレースホルダーを使い、`assembleFullText()` / `splitIntoChapters()` / Normal↔Focus 往復で見出し境界・空タイトル・空本文を消したり、前後の章本文へ混入させたりしない。
- **`ZenWriterUIModeChanged` イベントは `setUIMode` から必ず発火する**。view-menu / visual-profile 等の全購読者の同期はこのイベント 1 本に寄せる。DOM attribute の直接設定や独自経路で UI を更新してはならない (session 108-109 契約化)
- **UI 文言「通常表示」が正本**。docs / 実装 / コメント / テストではこの表記に統一する
- **読者プレビュー／HTML 組み立てなどの「読み取り」経路**では `splitIntoChapters` や `saveDocuments` による章モデルの暗黙更新を行わない（分解・移行は `ensureChapterMode` や明示的な処理に限定。目安は [`REFACTORING_SAFETY_CHAPTER_STORAGE.md`](REFACTORING_SAFETY_CHAPTER_STORAGE.md)）
- `ZWChapterStore.getChaptersForDoc` / `createChapter` / `assembleFullText` には **親ドキュメント ID** を渡す。`getCurrentDocId()` が章レコードを指す可能性があるため、章 UI では正規化ヘルパ（例: `getDocumentIdForChapterOps`）を通す
- **SectionsNavigator（chapterMode）**: Store の章を virtual heading として足すとき、**タイトルだけの重複判定は禁止**（同名章が欠落する）。エディタ上の実見出しと章リストを **先頭から同タイトルで 1 対 1** で突き合わせ、余った章のみ `_chapterId` 付き virtual を追加する。クリック遷移は `_chapterId` が正本
- サイドバー開閉は明示操作（`activateSidebarGroup()` / `returnToLeftNavRoot()` / `toggleSidebar()`）でのみ変える。起動時は保存済み `s.sidebarOpen` を復元せず root / 非表示で開始し、`s.ui.leftNavCategory` は last active cue にのみ使う
- エッジグローは Focus モードのみ
- 再生オーバーレイ表示中（`data-reader-overlay-open='true'`）はフローティングツールバーを非表示
- WYSIWYG TB の縦書き/テキストエディタ切替はオーバーフローメニュー `[...]` 経由。直接ボタンは存在しない
- 装飾グループ (toolbar-group--decorate) と Canvas Mode ボタンは HTML から完全削除済み。復活させない
- 再生オーバーレイ exit で大きな return overlay をエディタ操作領域の上に残さない。編集面へフォーカスを戻す
- Focus モードでツールバーの top gap やサイドパネルの writing surface 重なりを生じさせない
- `ZWChapterNav.convertForExport` は `class` に修飾子（例: `chapter-link--broken`）が付いても章リンクを `#` アンカーへ変換する
- リッチ編集表示（`editor-wysiwyg.js`）でアニメーション/テクスチャエフェクトは即時適用する（WP-004 Phase 1）

## リッチ編集の履歴

- Undo は履歴が空かを調べる前に未確定入力を記録する。Redo も未確定入力を先に記録し、Undo 後の新しい入力を古い Redo 分岐で上書きしない。Space / Enter / blur / compositionend の既存バッチ境界と、本文・保存・プレビューへの同期は維持する。

## Wiki と Reader プレビュー（コンテンツ経路）

- Story Wiki の明示削除は IDB 保存前の reload や保存失敗でも削除 ID を保持し、次の成功時に反映する。削除と現在 cache の upsert は同じ transaction で commit し、未読の IDB 記事を一括削除しない。保存中の次の編集は直列に反映し、遅れて届いた初期読込みで当該 session の Wiki 編集を上書きしない。
- 空見出しは Rich → Markdown の本文・fragment 変換でも保持する。JSON import は明示された空の章名を保持し、title が欠落／非文字列のときだけ補完する。
- 揃え付き段落の一時 token は原稿中の literal／entity と衝突させず、段落数が二桁以上でも各本文を保持する。置換文字列に含まれる `$&` 等を本文以外へ展開しない。
- **MD プレビューは並べず、執筆面と入れ替える切り替え式が標準**。開いている間（`.editor-classic-layer--previewing`）は `#editor` / `#wysiwyg-editor` を `visibility:hidden` にし（`display:none` にしない: スクロール位置を保つ）、`#editor-preview` が同じ位置・幅・余白・文字組み・見出し組みで入れ替わる。開く瞬間は同期描画、開いている間の更新は `requestAnimationFrame`、閉じている間だけ debounce。戻る手段（`#editor-preview-back`）を常に持ち、閉じたら執筆面へフォーカスを戻す。プレビュー中は読み取り専用（2026-11-15 に本人が「開いたまま書けるようにする必要はいまのところない」と指示し、現状維持で確定）。分割・隣接配置を標準へ戻さない。
- MD プレビューは開閉状態どおりに表示する。幅 768px 以下でも `display:none !important` で隠さない。下線（`<u>`）は `[underline]…[/underline]` として Markdown へ往復させ、`decor-glow` / `decor-shadow` の色は `--decor-glow-color` / `--decor-shadow-color`（テーマ別）で背景に埋もれさせない
- editor-preview からの wikilink クリック → Wiki ガジェット表示が動作する
- Reader での wikilink クリック → ポップオーバー（タイトル + 本文抜粋）を表示する
- `[[` 入力時の Wiki エントリ補完は Normal モードのみ。Focus では非表示にする
- wikilink / 傍点 / ルビのインライン後処理は `js/zw-inline-html-postmarkdown.js`。MD プレビューと読者本文の装飾〜章リンク順序は `js/zw-postmarkdown-html-pipeline.js`（Reader は `convertChapterLinks` → `convertForExport`、Phase 3 範囲）

## a11y（再生オーバーレイ UI）

- `#reader-preview` に `aria-describedby="reader-mode-hint"`。戻る・保存・縦横切替などに用途別 `aria-label`
- フルツールバーの `#toggle-reader-preview`（目アイコン）は、再生オーバーレイ導線として用語・色・アイコン寸法を一貫化する（`css/style.css` の `.toolbar-group--editor #toggle-reader-preview`）

## レイアウト（ツールバー・Focus サイドバー）

- Normal サイドバーは「セクション」「構造」カテゴリを既定で折りたたみ。初回 category open の体感を優先し、`app-gadgets-init.js` で structure / sections を eager mount せず、表示時に遅延初期化する
- Focus で閉じた `#sidebar` の右端がビューポート左縁と一致する場合、`box-shadow` / `border-right` が画面内に漏れないよう非オーバーレイ時は抑制する
- Focus かつ `data-edge-hover-top='true'` の間、`--toolbar-height`（`syncToolbarHeightWithCSSVar` 実測）分だけ `.editor-container` に `padding-top` を付け、上端スライドインしたツールバーと本文を重ねない
- ツールバー実高とレイアウトは `e2e/toolbar-editor-geometry.spec.js` で検証する。`--toolbar-height` は実測高と 2px 以内で一致すること
- 768px 以下の `.toolbar` は折り返し行を上揃え（`align-items` / `align-content: flex-start`）。`min-height: var(--toolbar-height)` は使わない。狭幅の `.toolbar` / `.editor-container` は `height` を transition 対象外にし、高さ変化時の伸縮アニメーションを抑制する

## コマンドパレット（フォーカス移動）

- Normal/Focus 切替後は rAF 二重で執筆面へフォーカス復帰する
- 再生オーバーレイ切替後は `#reader-back-fab` へフォーカスする（隠し textarea へ奪わない）

## Slim Mode Invariants

- `data-sidebar-slim="true"` はアプリ起動時に `bootstrapAccordion()` で常時設定される
- normal unified shell の slim mode では gadget collapse affordance を消さない。detach / help / bulk toggle は隠してよいが、`gadget-chevron` と `gadget-header` の toggle は visible / clickable を維持する
- テスト時は必要に応じて `enableAllGadgets` / `disableWritingFocus` で slim を解除するが、session 127 以後は slim 中の collapse affordance も回帰対象にする
- `UISettings` は日常執筆向けの表示・文字サイズ・placeholder・自動保存だけを担う。リッチ編集改行、Textbox、浮遊パネル、ガジェット表示設定は `EditorAdvancedSettings` に分離し、ガジェットが第二の編集面や Reader 代替 UI にならないようにする

## E2E Test Invariants

- テストの beforeEach では `ensureNormalMode(page)` を呼び、保存設定が Focus の場合の暴走を防ぐ
- `page.click('#toggle-sidebar')` は viewport 外エラーの原因になるため、`openSidebar(page)` (evaluate 経由) を使用する
- Visual Audit は screenshot refresh だけでは有効ではない。実 UI フローを通じた状態証明 + 重複画像検出が必要

## Test Discipline (テスト過剰禁止 — session 94/108 方針 + session 109 例外)

- テスト追加は「検証目的が明確」かつ「回帰リスクが顕在化している」ときだけ行う
- 成功済みパスの定期再実行・確認目的の手動チェックリスト拡張は行わない
- 存在確認 (`toBeAttached` / `toBeVisible` のみで挙動未検証) テストは書かない
- **user 実機で発覚した不具合に対しては、同種の回帰を防ぐ最小テストの追加を許容する** (session 109 例外: session 108 の 4 件は既存 E2E で検出不能だったため追加が正当化された)
- E2E・手動チェックリストの件数は凍結ではなく慎重に管理。追加時は LEDGER に理由を記録
- **Web 自動検証と package/Electron 手動検証は混同しない**。package 未確認項目を「自動証拠化完了」とは書かない

## Responsibility Boundaries

- AI は執筆しない。制作システム整備が役割
- EPUB/DOCX 出力はスコープ外 (2026-03-23 除外決定)
- OAuth / Electron 配布は現フェーズの対象外

## Prohibited Interpretations / Shortcuts

- rejected を「工程不要」と解釈しない
- ユーザー未指定の固有名詞・方式を勝手に採用しない
- 振り子判断 (「前回 UI が多かったから次はコンテンツ」) で作業を選ばない

## 運用ルール

- ユーザーが一度説明した非交渉条件は、同一ブロック内でここへ固定する
- `project-context.md` の DECISION LOG には理由を短く残し、ここには条件そのものを残す
- Windows の package 実機確認は、`cmd /c start` ではなく **PowerShell `Start-Process` の安全起動導線**を正とする。起動環境汚染 (`NODE_OPTIONS` / Playwright preload) を抱えたまま packaged exe を評価しない
