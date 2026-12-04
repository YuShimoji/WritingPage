# WritingPage 再開先

いまいる場所の詳細・NarrativeGen 連携の再開手順・推奨作業の一覧は [docs/CURRENT_STATE.md](docs/CURRENT_STATE.md)、長命メモは [docs/project-context.md](docs/project-context.md)。
この文書は現在地・判断待ち・再開点だけを持つ。

## 目標と完成条件

本文だけに集中できる執筆面（Zen Writer）に Story Wiki と NarrativeGen の原稿入出力・Reader を備え、本人が通常起動先として日常で書けるようにする。
詳細は [docs/project-context.md](docs/project-context.md) と [docs/INVARIANTS.md](docs/INVARIANTS.md)。

## 現在地

- 対象: `writingpage-narrativegen-connection` @ `e9fb250`（Phase 4.5、実画面レビュー6点の修正）。
- 通常入口: `npm ci` → `npm run dev` → `http://localhost:8080`。Windows 候補は `output/electron-candidates/c61d9c0.../`（この端末だけ）。
- 到達点: 再改修 Phase 1〜5 と 4.5。lint・unit 66・smoke・build、Phase 1〜5 の E2E 19件 pass。
- NarrativeGen 連携: `wp-ng-0.3`（Story Wiki と章メタ、非破壊マージ）。`wiki`・`chapterMeta` なしでは `wp-ng-0.2` 互換。
- Electron 実機と実日本語 IME での `Alt+Shift+H`・上端ホバーの手触りは未確認。

## 判断待ち

| ID | 問い | 選択肢 | 選ぶと変わること | 止まっている作業 | Recordinator Q |
|---|---|---|---|---|---|
| W1 | Phase 4.5 ワークベンチの操作感を受け入れるか | 受け入れる／直す点を書く／未確認 | 受入済みとして次の切り出しへ進む | Phase 4.5 の受入記録 | `01M8ZG2ZRKRTWB3K1R4NG2TT0P` |
| W2 | 通常起動先を新候補へ切り替えるか | 切り替える／今のまま／保留 | 担当が原稿・profile を退避して起動先を替える | 通常起動先の切替 | `01M8ZG114GZPSQS8A72MANM20B` |

## 次の一手

- Claude または Codex: `reader-wysiwyg-distinction.spec.js` の段落 typography 差（MD プレビュー 0.32px／Reader 0.85px の letter-spacing）の原因を特定する。終了条件はプレビューと Reader の値の一致と同 spec の pass。
- Claude または Codex: Stage-2 旧ガジェット UI の段階退役の方針案を作る（`#sidebar`・`#dock-panel-left`・`#focus-chapter-panel` 依存 E2E と `scripts/dev-check.js` 契約）。
- 本人: W1・W2 に回答する。

## ブロッカー

- 旧ブランチ25本の bundle と候補 exe はこの端末の `D:\AI-Runs\WritingPage\removed\20261115\` と `output/` にだけある。他端末で要る時はこの端末で `git fetch <bundle> <ref>`。
- 状態文書の統一が途中: [docs/CURRENT_STATE.md](docs/CURRENT_STATE.md) は `scripts/dev-check.js`・`mkdocs.yml`・`docs/spec-index.json`・`.github/ISSUE_TEMPLATE/config.yml` が参照する。一本化には参照の付け替えが要り、持ち主の判断を待つ。

## 引き継ぎ

- 実装commit: `e9fb250`。HEAD はこの文書を追加したcommit。
- テスト: lint・unit 66・smoke・build、Phase 1〜5 の E2E 19件 pass、関連 E2E 14本は124件中123件 pass（残る1件は変更前から失敗）。この文書の追加ではテストを再実行していない。
- 上流: `writingpage-narrativegen-connection` を origin へpush後、`git rev-list --left-right --count HEAD...@{u}` が `0 0`。
