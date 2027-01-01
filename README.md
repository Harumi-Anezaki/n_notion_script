# n_notion_script

[English](README.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

A Tampermonkey userscript that combines eight features to make Notion easier to use. It adds saving of Notion AI chats, PDF printing, a table of contents, tree lines for lists and more.

<!-- readme-demo:demo:start -->

![Saving an AI chat to a Notion database with the Sync button](docs/images/demo.gif)

*Recorded on a sample page.*

<!-- readme-demo:demo:end -->

## Features

### Notion AI chat

- **Save the whole chat (`Sync`)**: Scrolls back through the history automatically and saves the open chat to a new Notion page.
- **Keeps formatting**: Converts headings, lists, tables, code blocks, equations, quotes, bold text, links and more to Notion's format.
- **Organized by message**: Saves your messages and the AI's replies in separate toggles with different colors.
- **Progress and link to the page**: Shows the progress as a percentage. When it finishes, the same button opens the saved page.
- **Web browser switch (`w` / `-`)**: `w` turns on "Web browser" in the "+" menu, and `-` turns it off.
- **Lighter display (`hid`)**: Keeps only the latest two exchanges visible and collapses everything before them.

### Page display and controls

- **PDF printing**: Loads the whole page, then prints it without the sidebar and similar parts. Large images and diagrams continue across page breaks.
- **Table of contents**: `Ctrl + ]` shows a list of headings, and clicking one jumps to it. Notion's own table of contents that appears on hover is no longer shown.
- **Tree lines**: Connects parent and child items in lists and toggles with lines.
- **Open or close all toggles**: `Alt + A` opens them all, and `Alt + S` closes them all.
- **No sidebar preview**: Keeps a closed sidebar from appearing when you hover over it.
- **Hides unused items**: Hides Home and Marketplace in the sidebar, Duplicate and Translate in the "..." menu, and more.

### Agents

- **Scheduled runs**: Sends "実行して" ("Run it") to an agent automatically every 30 to 40 seconds.

You can turn each feature on or off.

## Supported sites

- `https://app.notion.com/*` (all features)
- `https://aif.notion.so/*` (embedded Notion AI frame)
- `https://www.notion.so/*` (chat, open or close all toggles, scheduled runs)

Scheduled runs work only on agent pages, whose path starts with `/agent/`. The script works with both the new and the older Notion AI interface and detects which one is in use.

## Requirements

- A browser with [Tampermonkey](https://www.tampermonkey.net/) installed
- A Notion account
- To save chats: Notion AI, a database to save to, and a token for a [Notion integration](https://www.notion.so/my-integrations) (it needs permission to insert content)

## Installation

1. If you want to save chats, create an integration in Notion and connect it to the database you want to save to.
2. Create a new script from the Tampermonkey menu.
3. Delete the default content and paste in the content of `script.user.js`.
4. Save the script. You do not need to edit the code.
5. Reload the Notion page. Setup is complete when the buttons appear around the Notion AI input box.

If you already installed separate scripts for the same features, turn them off in Tampermonkey so that they do not run twice.

If the buttons do not appear, check your browser's extension settings to make sure Tampermonkey is allowed to run userscripts.

## Usage

### Choose the features to use

1. With Notion open, click the Tampermonkey icon and choose `⚙️ 機能のオン・オフ` ("Turn features on or off").
2. Turn off the switches of the features you do not use. All features are on at first.
3. Click `再読み込み` ("Reload") to apply the changes.

### Save a chat

1. Open the chat you want to save and click `Sync`. The first time, enter your values as described in "Configuration" below.
2. The page scrolls by itself. Until the completion message appears, do not close the tab or move to another chat.
3. When the button changes to `完了 (開く) ↗` ("Done (open)"), click it again to open the saved Notion page.

### Other buttons

| Button | Action |
|---|---|
| `w` | Turns the web browser on. If a confirmation dialog appears, the script accepts it automatically |
| `-` | Turns the web browser off |
| `hid` | Switches the collapsing of older exchanges on or off. The label is red while it is on, and the setting is kept after a reload |

### Print to PDF

Open a Notion page, click the Tampermonkey icon and choose `📄 PDF印刷 (カスタム)` ("Print to PDF (custom)"). The page scrolls by itself, and then the print dialog opens.

### Run an agent on a schedule

1. Open the agent's page and reload it.
2. Click the Tampermonkey icon and choose `▶️ 自動ループを開始` ("Start the loop").
3. To stop, choose `⏹️ 自動ループを停止` ("Stop the loop").

After every 5 to 10 messages, the page reloads by itself and the loop continues.

## Configuration

Only saving chats needs configuration. The first time you click `Sync`, you are asked for two values.

| Item | What to enter |
|---|---|
| Notion API key | The token of your Notion integration |
| Database ID | The ID or URL of the database to save to |

To change them later, or if the input dialog does not appear, open Notion, click the Tampermonkey icon and choose one of these menu items.

- `Notion APIキーを設定／変更` (set or change the API key)
- `Notion データベースIDを設定／変更` (set or change the database ID)
- `Notion APIキーを削除` (delete the API key)

Your values are stored only in the browser's Tampermonkey storage and are never written into the script. The API key is sent only to the Notion API (`api.notion.com`). The on/off state of `hid` is kept in the browser's `localStorage`.

## Permissions

| Permission | Purpose |
|---|---|
| `GM_xmlhttpRequest` | Communicates with the Notion API |
| `GM_setValue` / `GM_getValue` / `GM_deleteValue` | Saves, reads and deletes your settings, which features are on, and the state of scheduled runs |
| `GM_registerMenuCommand` | Adds items to the Tampermonkey menu |
| `GM_addStyle` | Changes the look of the table of contents, tree lines and sidebar |
| `@connect api.notion.com` | Limits communication to the Notion API |

## Notes and limitations

- Every save creates a new page. The script does not add to or update pages it saved earlier.
- To save the same chat again, reload the Notion page and then click `Sync`.
- If a save stops with an error, click `Sync` again to save everything to a new page from the beginning. The unfinished page stays in Notion.
- Moving to another chat during a save stops the save. The unfinished page stays in Notion.
- If part of the content could not be sent, the button changes to a red `一部失敗 (開く) ↗` ("Partly failed (open)"). Click it to open the saved page and check the content.
- Images and the intermediate steps of the AI's tool use are not saved.
- List items, table cells, headings and quotes longer than 2,000 characters may be cut short.
- List items, table cells, headings and quotes with a very large amount of formatting may lose bold text, links and other formatting in their later part, leaving only the text.
- If you see an API key error, set the key again and check that the integration is connected to the database you want to save to.
- `w` and `-` are designed for Notion displayed in Japanese or English. They may not work while the AI is replying.
- Scheduled runs really send messages. Before starting again after a stop, wait about 40 seconds or reload the page. If you start again right away, messages may be sent twice.
- Turning off scheduled runs also stops a loop that is running.
- Hiding unused items is designed for Notion displayed in Japanese.
- Each time the tree lines are updated, the browser console is cleared and a table for troubleshooting is printed.
- The script may stop working if Notion changes its interface.

## Development

The code is split by feature in `src/`. After changing it, run this command with [Node.js](https://nodejs.org/) to rebuild `script.user.js`.

```bash
node build.js
```

`script.user.js` is generated, so do not edit it directly. You can also install the files in `src/` in Tampermonkey one by one.
