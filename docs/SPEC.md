# SPEC.md — 実装仕様書（事実ベース）

対象バージョン: `script.user.js` v6.6

## 1. 動作対象・権限メタデータ

| メタデータ | 設定値 | 用途 |
| :--- | :--- | :--- |
| `@name` | `保存･マクロ_notionAI` | スクリプト表示名 |
| `@match` | `https://app.notion.com/*`<br>`https://aif.notion.so/*`<br>`https://www.notion.so/*` | Notion Web アプリおよび Notion AI フレーム |
| `@run-at` | `document-start` | 初期描画前からの DOM 監視準備 |
| `@grant` | `GM_xmlhttpRequest` | CORS 制約を回避した Notion 公式 API 呼び出し |
| `@grant` | `GM_setValue` / `GM_getValue` / `GM_deleteValue` | APIキーとデータベース ID の保存・読み出し・削除 |
| `@grant` | `GM_registerMenuCommand` | Tampermonkey メニューへの設定項目の登録 |
| `@connect` | `api.notion.com` | Notion REST API エンドポイント通信許可 |

---

## 2. 機能一覧

### 2.1 チャット履歴の Notion データベース保存（`Sync` 機能）
1. **UI 配置**:
   - Notion AI チャット入力欄のツールバー内、推論エフォートボタン（`[data-testid="agent-service-reasoning-effort-button"]`, `[data-testid="unified-chat-reasoning-effort-button"]`）またはモデル選択ボタン（`[data-testid="agent-chat-model-button"]`, `[data-testid="unified-chat-model-button"]`）の左隣に `Sync` ボタン（`#notion-ai-sync-btn`）を横並び挿入する。
   - URL 遷移（別チャット・別ページへの移動）を検知すると、ボタン表示と保持ページ ID を初期状態（`Sync`）へリセットする。
   - 保存中に URL が変わった場合は、その保存を中止してトーストで知らせる。移動先の会話では、すぐに新しい保存を始められる。
2. **全履歴の自動スクロール抽出**:
   - `Sync` 押下時、接続設定が未設定なら先に入力を求める（2.4 参照）。
   - 設定済みなら、`hid` 機能による非表示を一時停止（`window.__macroPauseHidForSync = true`）して全 DOM を展開可能にする。
   - チャットのスクロールコンテナ（`.notion-scroller.vertical` 等）を最上部（`scrollTop = 0`）まで繰り返しスクロールして過去ログを読み込ませた後、下方向へ段階スクロールしながら重複排除（`Set`）付きで全ターンを収集する。
   - **新 Agent UI 対応**: `[data-agent-service-scroll-anchor]` 属性を解析し、`local:*` をユーザー発話、`event_*` を AI 応答として抽出（`tool-group:*` およびコピー／評価ボタンのみのフッター行は除外）。ユーザー発話末尾の時刻表記（`12:34 PM` 等）やアクションボタンは除去する。
   - **旧 UI フォールバック対応**: `[data-agent-chat-user-step-id]`（ユーザー発話）および `[data-block-id]`（AI 応答ブロック）の抽出に対応。
3. **DOM → Markdown → Notion Block 変換**:
   - **対応要素**:
     - 見出し（`H1`〜`H6` → Markdown `#`〜`####` → Notion `heading_1`〜`heading_3`）
     - テキスト装飾（太字 `**`、斜体 `*`、取消線 `~~`、インラインコード `` ` ``、インライン数式 `$...$`、リンク `[label](url)` ※相対パスは `https://app.notion.com/...` に補完、Notion ページメンション対応、Notion 絵文字 `alt` 抽出）
     - コードブロック（`PRE` / `.notion-code-block` → 言語クラス抽出・Notion API 対応言語名への正規化・2,000文字単位の `rich_text` 分割。コード内の空行と字下げはそのまま残し、末尾の空白と空行だけを除く）
     - 数式ブロック（KaTeX `annotation[encoding="application/x-tex"]` → `$$...$$` → Notion `equation` ブロック）
     - `$` の扱い（AI 応答では、画面上で数式として表示されているものだけを数式にし、本文中の `$` は文字のまま残す。ユーザー発話では `$x^2$` の形を数式にする。ただし、`$` の内側が空白の場合と、閉じる `$` の直後が数字の場合は、金額とみなして文字のまま残す）
     - テーブル（`TABLE` → パイプエスケープ・セル内改行 `<br>` 保持 → Notion `table` / `table_row` ブロック、95行超の分割追記対応）
     - リスト（`UL` / `OL` / `LI` および旧リストブロック → インデント階層付き `bulleted_list_item` / `numbered_list_item` のネスト構造再構築）
     - リスト項目内のコードブロック（改行と字下げを保ち、リスト項目の子の `code` ブロックにする。コードの後に続く文章は、同じ項目の子の段落として順番どおりに置く）
     - 引用（`BLOCKQUOTE` → `quote`）、区切り線（`HR` → `divider`）、段落（2,000文字単位でサロゲートペア境界を壊さず分割し、装飾などで100要素を超える場合は100要素ごとに段落を分ける）
4. **Notion API 保存処理**:
   - チャットタイトルを自動判定（チャット履歴ボタン隣接タイトル → 旧 `history` ボタン → `document.title` → 最初のユーザー発話先頭30文字 → `"Notion AI Chat"`）。
   - `POST https://api.notion.com/v1/pages`（`Notion-Version: 2022-06-28`）で保存先データベース配下に新規ページを作成。
   - 各ターンをトグルブロック（ユーザー: `👤 あなた` / `blue_background`、AI: `🤖 AI` / `gray_background`）として作成し、その子ブロックとして本文を最大95ブロックずつのチャンクで再帰的に `PATCH /v1/blocks/{id}/children` 送信する。
   - レート制限・一時エラー（HTTP `429`, `502`, `504` および通信エラー）発生時は最大10回まで待機リトライを行う。
   - HTTP `401` / `403` では APIキーの再設定方法を、ページ作成時の `404` ではデータベース ID と接続の確認を、10秒間のエラートーストで案内する。
   - 本文ブロックの送信に失敗した場合は、残りの送信を続けたうえで「一部失敗」として扱う。ページやトグルの作成に失敗した場合は、保存を中断する。
5. **進捗表示と保存後オープン**:
   - 保存中はボタンが `保存中 XX%` となり、完了時にトースト `✅ 保存が完了しました！` とともに `完了 (開く) ↗` へ変化する。
   - 本文の一部を送信できなかった場合は、完了の代わりに、失敗した発言の件数を10秒間のエラートーストで表示し、ボタンは赤色（`#d93025`）の `一部失敗 (開く) ↗` になる。クリックすると、完了時と同じく保存先のページが開く。
   - 保存を中断した場合は `Sync` に戻り、再クリックで新規ページへ最初から保存し直す（作りかけのページは残る）。
   - `完了 (開く) ↗` を再クリックすると、作成した Notion ページを新規タブで開く。URL は API 応答の `url` を使い、`url` が返らない場合はページ ID から組み立てる。
   - 保存は毎回新規ページを作成する（既存ページへの追記・更新は行わない）。同じ会話を再保存するには、ページの再読み込みが必要。

### 2.2 Web ブラウザ ON/OFF 自動切替マクロ（`w` / `-` ボタン）
- チャット入力コントロール行の直上にマクロバー（`#notion-ai-macro-bar`）をマウントする。
- **`w` ボタン（Web ブラウザ ON）**:
  1. 左下の「＋」ボタン（`ファイルとオプションを追加` / `Add files and options` / `[data-testid="unified-chat-plus-menu-button"]`）を自動クリックしてメニューを展開。
  2. メニュー内の「Webブラウザ / Web Browser」項目（`#agent-chat-plus-menu-web-browser` または `menuitem` / `menuitemcheckbox`）の状態を確認し、OFF の場合はクリックして切り替える。
  3. 確認ダイアログ（「Webブラウザをオンにする / Turn on web browser」）が出現した場合は自動でクリックして承認する。
  4. `Escape` キー送信（閉じない場合は再クリック）で「＋」メニューを閉じる。
- **`-` ボタン（Web ブラウザ OFF）**:
  - 同様の手順で「Webブラウザ」トグルが ON の場合に OFF へ切り替え、「＋」メニューを閉じる。
- トグルが `disabled` / `aria-disabled="true"`（AI 応答生成中やモデル制限時）の場合は変更せずメニューを閉じて警告ログを出す。

### 2.3 描画負荷軽減モード（`hid` ボタン）
- マクロバー内の `hid` ボタンクリックで ON / OFF を切り替え、`localStorage`（`notion_ai_macro_hid` = `'1'` / `'0'`）に保存する。
- ON 時は `hid` ボタン文字が赤色（`#ff4444`）になり、チャット内の**最新2ターン以外**の古いターン要素に対して動的 CSS（`#notion-macro-hidden-styles`）を適用する。
  - 各非表示ターンの先頭要素（`j === 0 || j === 1`）には `hidden` バッジ（疑似要素 `::before`）のみを表示して子要素を `display: none !important` にし、残りの要素は高さ・余白ゼロに圧縮する。
- 新 Agent UI（`[data-agent-service-scroll-anchor]`）と旧 UI（`[data-agent-chat-user-step-id]`）の双方に対応。

### 2.4 接続設定（APIキー・データベース ID）
- **未設定時**: `Sync` を押すと、未設定の項目だけをブラウザ標準の `prompt` で順に尋ねる。キャンセル・空入力・不正な値の場合は、API へ送信せずに中断する。
- **入力値の検査**:
  - APIキー: 前後の空白を除き、印字可能な ASCII 文字だけを受け付ける。保存済みのキーは入力画面に表示しない。
  - データベース ID: 32桁の ID（ハイフンの有無は問わない）またはデータベースの URL を受け付け、ハイフンなしの小文字に揃えて保存する。
- **Tampermonkey メニュー**: `Notion APIキーを設定／変更`、`Notion データベースIDを設定／変更`、`Notion APIキーを削除`（確認あり）の3項目。埋め込みフレームでの重複を避けるため、最上位のページでだけ登録する。

---

## 3. 設定・ストレージ項目（現状 v6.6）

| 項目 | 現在の保存場所 | 備考 |
| :--- | :--- | :--- |
| Notion API キー | Tampermonkey ストレージ（`notion_api_key`） | 初期値なし。コードには書かない |
| 保存先 Database ID | Tampermonkey ストレージ（`notion_database_id`） | 初期値なし。コードには書かない |
| 過去ターン非表示状態 | `localStorage` (`notion_ai_macro_hid`) | `'1'`（有効）または `'0'`（無効・デフォルト） |

---

## 4. 既知の制限（現状 v6.6）

- リスト項目・表のセル・見出し・引用が100要素を超えると、100要素目以降は装飾とリンクが外れ、文字だけが残る。
- 2,000文字を超えるリスト項目・表のセル・見出し・引用は、先頭の2,000文字だけが保存される。
- 画像（絵文字を除く）と、AI のツール実行の途中経過（`tool-group:*`）は保存されない。
