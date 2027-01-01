"""README のデモ GIF を録画する時の操作手順（AI エージェントの録画スキルが読む）"""
import json

URL = "https://app.notion.com/demo"
PAGE = "docs/demo/page.html"
USERSCRIPT = "script.user.js"
VALUES = {"notion_api_key": "demo", "notion_database_id": "demo"}  # 見本の値
END_HOLD = 2
ALT = {
    "README.md": "Saving an AI chat to a Notion database with the Sync button",
    "README.ja.md": "Sync ボタンで AI の会話を Notion データベースに保存する様子",
    "README.zh-CN.md": "使用 Sync 按钮将 AI 对话保存到 Notion 数据库",
}


def before_load(demo):
    count = [0]

    def answer(route):
        headers = {"access-control-allow-origin": "*", "access-control-allow-headers": "*",
                   "access-control-allow-methods": "*"}
        if route.request.method == "OPTIONS":
            return route.fulfill(status=204, headers=headers)
        demo.page.wait_for_timeout(150)  # 進み具合が見えるように、少し遅らせて返す
        body = json.loads(route.request.post_data or "{}")
        count[0] += 1
        if "children" in body:
            result = {"results": [{"id": f"block-{count[0]}-{i}"} for i in range(len(body["children"]))]}
        else:
            result = {"id": "sample-page", "url": "https://app.notion.com/sample-page"}
        route.fulfill(json=result, headers=headers)

    demo.page.context.route("https://api.notion.com/**", answer)


def run(demo):
    demo.wait(1)
    demo.click("#notion-ai-sync-btn", after=0.5)
    demo.page.wait_for_selector("#notion-ai-sync-text >> text=完了", timeout=30000)
    demo.wait(1)
