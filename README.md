# m_macro_notionAI (Notion AI chats to a Notion database)

[English](README.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

A Tampermonkey userscript that saves Notion AI chats to a Notion database with one click. It also adds buttons that switch the web browser feature on and off and make long chats lighter to display.

## Features

- **Save the whole chat (`Sync`)**: Scrolls back through the history automatically and saves the open chat to a new Notion page.
- **Keeps formatting**: Converts headings, lists, tables, code blocks, equations, quotes, bold text, links and more to Notion's format.
- **Organized by message**: Saves your messages and the AI's replies in separate toggles with different colors.
- **Progress and link to the page**: Shows the progress as a percentage. When it finishes, the same button opens the saved page.
- **Web browser switch (`w` / `-`)**: `w` turns on "Web browser" in the "+" menu, and `-` turns it off.
- **Lighter display (`hid`)**: Keeps only the latest two exchanges visible and collapses everything before them.

## Supported sites

- `https://app.notion.com/*`
- `https://aif.notion.so/*`
- `https://www.notion.so/*`

The script works with both the new and the older Notion AI interface and detects which one is in use.

## Requirements

- A browser with [Tampermonkey](https://www.tampermonkey.net/) installed
- A Notion account with access to Notion AI, and a database to save to
- A token for a [Notion integration](https://www.notion.so/my-integrations) (it needs permission to insert content)

## Installation

1. Create an integration in Notion and connect it to the database you want to save to.
2. Create a new script from the Tampermonkey menu.
3. Delete the default content and paste in the content of `script.user.js`.
4. Save the script. You do not need to edit the code.
5. Reload the Notion page. Setup is complete when the buttons appear around the Notion AI input box.

If the buttons do not appear, check your browser's extension settings to make sure Tampermonkey is allowed to run userscripts.

## Usage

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

## Configuration

The first time you click `Sync`, you are asked for two values.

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
| `GM_setValue` / `GM_getValue` / `GM_deleteValue` | Saves, reads and deletes your settings |
| `GM_registerMenuCommand` | Adds the settings to the Tampermonkey menu |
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
- The script may stop working if Notion changes its interface.
