# Project Context

## このファイルの位置づけ

日々の事実関係（セッション・検証コマンド）は [`CONTINUATION.md`](../CONTINUATION.md) の Snapshot と**ドキュメント地図**を見る。本ファイルは長命メモ・IDEA ラベル・暗黙仕様の補助に限定する。

---

## PROJECT CONTEXT

- プロジェクト名: Zen Writer (WritingPage)
- 環境: Node.js v22 / Playwright E2E / Electron v35
- ブランチ戦略: trunk-based (main のみ)
- 現フェーズ: β (v0.3.32)
- 直近の状態: **`CONTINUATION.md` の Snapshot を参照**（ここではセッション番号を固定記載しない）

### 運用メモ

- session 110: SectionsNavigator の chapterMode virtual 統合は **章 id (`_chapterId`) 基準**。同名章は実見出しとの貪欲マッチ後にのみ virtual を追加する方針を `INVARIANTS` に固定済み。
- 実用の小説執筆ツール。ポートフォリオではなく実際に使うツール
- 過去のセッション列挙は [`archive/session-history.md`](archive/session-history.md) を履歴参照に限定し、現在判断は `CONTINUATION.md` を見る
- EPUB: スコープ外 (2026-03-23 除外決定)

---

## 開発軸・次スライス（概要）

- **主軸**: SP-081 は完了。現在は **無重力メモ / Floating memo lab** と **ガジェット再整理** を 2 レーンで並走する。詳細は `CONTINUATION.md` の Snapshot、`ROADMAP` の現行ロードマップ、`USER_REQUEST_LEDGER` の次スライス表を見る。
- **次スライス**: [`docs/ROADMAP.md`](ROADMAP.md) の「次スライス候補」と [`docs/USER_REQUEST_LEDGER.md`](USER_REQUEST_LEDGER.md) で選ぶ
- **今ここで避けるべき脱線**: 新規大型機能、コンテンツ生成系機能、OAuth/Electron配布

---

## FINAL DELIVERABLE IMAGE

- 最終成果物: ブラウザ/Electron で動く小説執筆エディタ。ガジェットによるモジュラー拡張。WYSIWYG + Markdown + Reader の多モード体験
- 最終的なユーザーワークフロー: `docs/WRITING_PIPELINE.md` で定義済み (7段階: 起動→執筆→構造化→装飾→プレビュー→出力→保存)。Q1-Q3解決済み。EPUB/DOCX除外済み
- 受け入れ時の使われ方: ユーザー自身が日常の執筆ツールとして使用
- 現時点で未確定な要素:
  - WP-001 の次スライスはユーザー要望トリガー。WP-004 は ROADMAP の候補から 1 トピック選定

---

## DECISION LOG

-> 旧 `CLAUDE.md` の Decision Log は廃止。現在判断に効く決定は `INVARIANTS.md` / `USER_REQUEST_LEDGER.md` / `CONTINUATION.md` に分担する。

---

## IDEA POOL

実装の優先順・具体トピックは **`ROADMAP.md` / `USER_REQUEST_LEDGER.md`** で追う。下表は長命のラベル・領域分類用。

| ID | アイデア | 状態 | 関連領域 | 再訪トリガー |
| ---- | -------- | ---- | -------- | ------------ |
| WP-001 | 執筆ワークフロー統合仕様 → **UI磨き上げ・摩擦軽減** | **着手中** | Experience Slice | ユーザー要望・`CONTINUATION.md` の WP-001 行 |
| WP-002 | ガジェット整理 (33→27完了、追加統合は今後検討) | **done** | UI | session 19で6ガジェット削除/無効化 |
| WP-002B | ガジェット再整理 audit | **planned** | UI | usefulness audit で `core / useful-default / advanced-hide / duplicate / delete-candidate` に分類 |
| WP-003 | デザイナーパイプライン仕様策定 | **done** | Authoring | WRITING_PIPELINE.md 完成。Q1-Q4 全解決 (2026-03-23) |
| WP-004 | Reader-First WYSIWYG (書く画面=読む画面) | **着手中** | Architecture | Phase 1–3 進捗は `CONTINUATION.md`・`INTERACTION_NOTES.md` |
| WP-005 | プレビュー・比較ツール再設計 (MD preview / Reader / comparison の責務分離) | **done** | Architecture | A/B/C closeout: `docs/verification/2026-06-25/wp005-comparison-isolation-slice-c.md`。将来比較は専用 surface / file-comparison brief が出た時だけ再開 |
| WP-006 | 無重力メモ / Floating memo lab | **experimental** | Experience Slice | dev-only overlay の visual iteration と productization gate。editor / chapter / autosave 本流には未接続 |

---

## 暗黙仕様・長命メモ（補助）

[`INVARIANTS.md`](INVARIANTS.md) と重複しうるが、オンボーディング用にここに残した運用メモ。

- chapterModeは全ドキュメントで自動適用 (ensureChapterMode)
- 章追加は Store.createChapter() 経路のみ。エディタ直接テキスト挿入は禁止
- setUIMode が全モード切替の単一入口。直接 setAttribute は禁止
- hidden ui-mode-select は完全削除済み。コマンドパレットは mode-switch-btn.click() 経由
- サイドバー開閉は明示操作のみ。起動時は保存済み s.sidebarOpen を復元せず root / 非表示で開始し、s.ui.leftNavCategory は last active cue にのみ使う
- エッジグローはFocusモードのみ。CSS クラス方式: --near (近接 0.5) / --flash (フラッシュ 0.4)。JS は style.opacity を直接操作しない
- swiki-open-entry イベントは entryId と title の両方を受付 (title→entryId 自動変換)
- 再生オーバーレイ表示中の wikilink クリックはポップオーバー表示 (サイドバーは開かない)
- `[[` 入力補完は Normal モードのみ (Focus ではテキスト排除原則に準拠し非表示)
- リッチ編集表示（`editor-wysiwyg.js`）でアニメーション/テクスチャが即時適用 (WP-004 Phase 1)
- フローティングツールバーは再生オーバーレイ表示中も非表示
- WYSIWYG TB の縦書き/テキストエディタ切替はオーバーフローメニュー経由

### 設計経緯メモ（エッジグロー）

- 当初: ベースライン opacity 0.15 + mousemove で連続的 opacity 計算
- 問題: (1) ダークテーマ上で視認困難 (2) CSS transition 0.3s と毎フレーム style 上書きが干渉し不安定 (3) 上部/左部の検知範囲が非対称 (120px/80px) で挙動が不統一 (4) dismissGlows→hideEdge後にグロー残留
- 最終形: CSS クラス切替 (--near/--flash) に一本化。JS は近接判定のみ。検知範囲 200px 統一

---

## DECISION LOG ADDENDUM (2026-04-02)

- WYSIWYG フローティングツールバーのボタン数削減方針: 使用頻度の低い縦書き/テキストエディタ切替をオーバーフローメニューに移動。B/I/U/S/Link/Ruby/Kenten/Heading/List/Quote は常時表示を維持
- 既存の wysiwyg-dropdown パターンを再利用し、Documents ガジェットの独自 overflow 実装ではなくツールバー内統一パターンを採用

## NarrativeGen連携の再開

1. `git fetch origin` → `git switch writingpage-narrativegen-connection` → `git pull --ff-only`。`git rev-list --left-right --count "HEAD...@{u}"` が `0 0` になることを確認する。
2. [README](../README.md) の Node 要件に従い（CI の指定は [`.nvmrc`](../.nvmrc)）、`npm ci` → `npm run dev`。ブラウザで `http://localhost:8080` を開く。
3. 基本確認は `npm run test:smoke`、`npm run test:unit`、`npm run lint:js:check`。入出力の回帰を実行するには `npx playwright install chromium` → `npx playwright test e2e/export-trust.spec.js`。Web 配布用の出力は `npm run build` で生成する。

`9cb4adf` を Windows の Node 22.19.0 で検証し、起動スモーク、単体63件、JavaScript lint、Web ビルドが成功。入出力・保存保護・設定・コマンドパレット・表示・Story Wiki のブラウザ回帰は113件成功、1件スキップ。全件 E2E とこの版の Windows パッケージ再検証は未実施。

「構造 → ドキュメント → 入出力」から「NarrativeGenの原稿を読み込む」「NarrativeGen用に書き出す」を使う。取り込みは新しい原稿を作成する。非表示の章や装飾などが渡らない場合は書き出し前に確認が出る。[変換器](../js/modules/narrative/NarrativeScreenBridge.js)

`F2` →「NarrativeGenの再生記録を開く」で、[「藍布の耳」の固定経路](../test/fixtures/narrativegen/screen-route-blue-selvedge.json)の JSON を選ぶ。Reader の「編集に戻る」で元の原稿へ戻る。

Windows版 0.3.32（Electron 35.7.5、x64）の通常表示で、表示中の章末を保存しても章レコードに入らず、書き出しも旧本文になる問題を修正。隔離プロファイルで「受付」の原稿を編集・保存・終了し、再起動後の章本文と書き出しJSONに変更が残ることを確認した。対象外の章レコード・話者・分岐・ルビを保持し、Studioの「書類を出す → 帰る」「帰る」の両経路が改訂後の結末に到達した。[回帰試験](../e2e/export-trust.spec.js)

固定経路のReader表示では、左右の吹き出し・場所・手帳3件・依頼完了・編集への復帰をブラウザで確認済み。2026-12-01 に `wp-ng-0.3`（Story Wiki エントリと章 `stageId`/`archetype`/`place` メタ情報、非破壊マージ `mergeContractIntoProject`、`upsertStoryWikiEntries`）を追加し、`wiki` / `chapterMeta` なしの原稿では引き続き `wp-ng-0.2` 互換出力を保つ。[3プロジェクトの申し送り](https://github.com/YuShimoji/NarrativeGen/blob/main/docs/OPERATOR_WORKFLOW.md#unitychatnovelgamewritingpageとの接続)
