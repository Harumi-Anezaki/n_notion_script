# AGENTS.md

## 1. Project Core（地図と絶対制約）

### プロジェクト概要
- **名称**: `保存･マクロ_notionAI`（`m_macro_notionAI`）
- **種別**: Tampermonkey ユーザースクリプト（`tampermonkey-single` / ビルドなし単一 `.user.js` 構成）
- **目的**: Notion AI（新 Agent UI / 旧 UI 両対応）のチャット履歴を DOM 解析から Markdown・Notion Block へ変換して Notion データベースへ完全保存（`Sync`）し、あわせて Web ブラウザ検索の ON/OFF 自動操作マクロ（`w` / `-`）と長大チャットの描画負荷軽減（`hid`）を提供する。

### ディレクトリ構成
```text
.
├── AGENTS.md           # AIエージェント共通規約・プロジェクト地図（本ファイル）
├── script.user.js      # Tampermonkey ユーザースクリプト本体（単一完結）
├── .gitignore          # Git除外設定
├── docs/
│   ├── SPEC.md         # 実装済み機能の事実ベース仕様書
│   ├── DECISIONS.md    # 設計判断ログ・技術的負債メモ・Non-Goals
│   └── VERIFY.md       # 変更後のスモークテスト・シークレット検査手順
├── README.md           # 英語版 README
├── README.ja.md        # 日本語版 README
└── README.zh-CN.md     # 簡体字中国語版 README
```

### 詳細ドキュメント参照先
- 機能・UI・設定仕様の正本: `docs/SPEC.md`
- 設計判断・意図的な非実装（Non-Goals）: `docs/DECISIONS.md`
- 動作確認・デグレード検証手順: `docs/VERIFY.md`

### 絶対禁止事項（Guardrails）
1. **シークレット直書き厳禁**: Notion API キー（`ntn_...` / `secret_...`）、データベース ID、個人ワークスペース識別子などをソースコード・ドキュメント・コミット履歴へハードコードしない。機密設定は必ず Tampermonkey ストレージ（`GM_setValue` / `GM_getValue`）経由で扱う。
2. **個人パス記載厳禁**: ローカルPC固有の絶対パス（ユーザー名を含むパス等）をコード・`AGENTS.md`・`docs/`・`README*` に一切記載しない。
3. **公開クリーン原則**: リポジトリ内に `.agents/` フォルダや環境依存フック設定を作成しない。
4. **Non-Goals の勝手な再実装禁止**: `docs/DECISIONS.md` に記載された「意図的に実装しない機能」を承認なく追加しない。
5. **ドキュメント同期義務**: 機能・UI・操作方法・設定項目・`@match` / `@grant` / `@connect` にユーザー可視の変更を加えた場合は、完了前に `docs/SPEC.md` および 3言語 `README`（`README.md`, `README.ja.md`, `README.zh-CN.md`）を必ず同期更新する。

---

## 2. Coding & UI Conventions（現行コード基準の実装規約）

### ファイル構成・分割基準
- **単一ファイル完結（`script.user.js`）**: Tampermonkey へ直接導入可能な単一ファイル構成を維持する。300行超であっても外部ファイル分割やバンドラ導入は行わず、ファイル内の明確な論理セクション見出しコメント（`// ==========================================`）で責務を分離する。
- **現行の2モジュール（IIFE）構造**:
  - 前半 IIFE: `hid` 用 DOM 監視＆動的スタイル制御、Notion API 通信、DOM→Markdown 逆変換、自動スクロール抽出、Markdown→Notion Block 変換、`Sync` ボタン UI。
  - 後半 IIFE: チャット入力欄上部のマクロバー UI（`w` / `-` / `hid`）および「＋」メニュー自動クリック制御。

### 命名規則
- **関数・変数**: `camelCase`（例: `enforceChatLimitDOM`, `domToMarkdown`, `convertMarkdownToNotionBlocks`, `setWebBrowserState`）
- **定数**: `UPPER_SNAKE_CASE`（例: `API_BASE`, `ENDPOINT_PAGES`, `PLUS_BTN_SELECTOR`）
- **IIFE 間共有フック**: `window.__macro*` プレフィックス（例: `window.__macroUpdateDOMVisibility`, `window.__macroPauseHidForSync`）※同一ユーザースクリプトのサンドボックス `window` 内でのみ共有し、Notion 本体側のグローバル空間を汚染しない。
- **DOM ID**: `kebab-case`（`notion-ai-*` を標準とする。例: `#notion-ai-sync-btn`, `#notion-ai-macro-bar`）
  - *現行外れ値メモ*: 非表示スタイル要素のみ `#notion-macro-hidden-styles` を使用中（既存セレクタ互換のためリファクタリング時以外は維持）。
- **関数宣言スタイルの外れ値メモ**: 前半 IIFE は `function name() {}` 宣言主体、後半 IIFE は `const name = () => {}` アロー関数主体となっている。追記時は対象セクションの周囲スタイルに合わせる。

### 状態管理の正本
- **機密・接続設定（APIキー / DB ID 等）**: Tampermonkey ストレージ（`GM_getValue` / `GM_setValue` / `GM_deleteValue`）を正本とする（項目名: `notion_api_key` / `notion_database_id`）。
- **UI 軽量トグル状態（非機密）**: `localStorage` の `notion_ai_macro_hid`（`'1'` = ON / `'0'` = OFF）を正本とする。
- **実行中排他フラグ**: クロージャ変数（`isSyncing`, `isMacroRunning`）、保存ごとの番号（`syncRunId`：会話の移動で止まった保存を見分ける）および一時解除フラグ（`window.__macroPauseHidForSync`）で二重実行と競合を防止する。

### UI トーン・ホスト CSS 干渉回避方針
- **ネイティブ調和デザイン**: Notion 本体の CSS カスタムプロパティ（`var(--c-texSec)`, `var(--ca-bacTerTra)`）を使用し、ダークモード／ライトモード双方に自動追従させる。
- **ボタン形状基準**: 高さ `28px`、`border-radius: 50px`、`font-size: 14px`、`font-weight: 500`、`user-select: none` のピル型インラインボタン。
- **アクセント・状態色**:
  - 完了・リンク強調・通常トースト: Notion ブルー（`#2383e2`）
  - エラートースト・`Sync` の一部失敗表示: レッド（`#d93025`）
  - `hid` 有効時のアクティブ表示: レッド（`#ff4444`）
- **フィードバック通知**:
  - 長時間処理（`Sync`）はボタン内テキスト進捗（`保存中 XX%` → `完了 (開く) ↗` または `一部失敗 (開く) ↗`）＋画面右上フロート通知（`showToast`）を併用する。
  - *現行外れ値メモ*: 後半 IIFE（`w` / `-` マクロ）は現状コンソールログ（`[Macro]`）出力のみでトースト通知を行わない。
- **`@run-at document-start` 安全原則**: スクリプト起動時点では `document.body` が未生成の場合があるため、DOM 監視や UI 挿入は必ず `document.body` 存在確認（`requestAnimationFrame` または `DOMContentLoaded`）を経てから実行する。
