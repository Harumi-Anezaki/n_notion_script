// ==UserScript==
// @name         保存･マクロ_notionAI
// @namespace    http://tampermonkey.net/
// @version      6.6
// @description  Notion AI (新Agent UI対応) のチャット履歴をDOM解析し、表・数式・コード・階層を完全なマークダウンとしてNotionに保存＋WebブラウザON/OFFマクロ
// @match        https://app.notion.com/*
// @match        https://aif.notion.so/*
// @match        https://www.notion.so/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_registerMenuCommand
// @connect      api.notion.com
// @run-at       document-start
// ==/UserScript==

(function() {
    'use strict';

    // ==========================================
    // 👁️ DOM監視ロジック (描画負荷軽減: hid機能)
    // ==========================================
    window.__macroLastCssText = '';
    window.__macroPauseHidForSync = false;

    function enforceChatLimitDOM() {
        if (!window.__macroHiddenStylesEl) {
            window.__macroHiddenStylesEl = document.createElement('style');
            window.__macroHiddenStylesEl.id = 'notion-macro-hidden-styles';
            (document.head || document.documentElement).appendChild(window.__macroHiddenStylesEl);
        }

        const isHidOn = localStorage.getItem('notion_ai_macro_hid') === '1';
        if (!isHidOn || window.__macroPauseHidForSync) {
            if (window.__macroLastCssText !== '') {
                window.__macroHiddenStylesEl.textContent = '';
                window.__macroLastCssText = '';
            }
            return;
        }

        // 新UI: [data-agent-service-scroll-anchor] ベースのターン検出
        const anchorRows = Array.from(document.querySelectorAll('[data-agent-service-scroll-anchor]'));
        if (anchorRows.length > 0) {
            let turns = [];
            let currentTurn = [];

            for (let i = 0; i < anchorRows.length; i++) {
                const el = anchorRows[i];
                const anchor = el.getAttribute('data-agent-service-scroll-anchor') || '';
                if (anchor.startsWith('local:')) {
                    if (currentTurn.length > 0) turns.push(currentTurn);
                    currentTurn = [el];
                } else if (currentTurn.length > 0) {
                    currentTurn.push(el);
                }
            }
            if (currentTurn.length > 0) turns.push(currentTurn);

            if (turns.length <= 2) {
                if (window.__macroLastCssText !== '') {
                    window.__macroHiddenStylesEl.textContent = '';
                    window.__macroLastCssText = '';
                }
                return;
            }

            const turnsToHide = turns.slice(0, turns.length - 2);
            let newCssText = '';

            for (let i = 0; i < turnsToHide.length; i++) {
                const turn = turnsToHide[i];
                for (let j = 0; j < turn.length; j++) {
                    const el = turn[j];
                    const anchor = el.getAttribute('data-agent-service-scroll-anchor') || '';
                    if (!anchor) continue;
                    const safeAnchor = anchor.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
                    const selector = `[data-agent-service-scroll-anchor="${safeAnchor}"]`;

                    newCssText += `${selector} > * { display: none !important; } `;
                    if (j === 0 || j === 1) {
                        newCssText += `${selector}::before { content: "hidden"; display: inline-block; text-align: center; color: #888; font-size: 13px; padding: 6px 16px; margin: 6px 0; background: rgba(128,128,128,0.06); border-radius: 6px; font-style: italic; } `;
                    } else {
                        newCssText += `${selector} { margin: 0 !important; padding: 0 !important; height: 0 !important; min-height: 0 !important; border: none !important; overflow: hidden !important; } `;
                    }
                }
            }

            if (newCssText !== window.__macroLastCssText) {
                window.__macroHiddenStylesEl.textContent = newCssText;
                window.__macroLastCssText = newCssText;
            }
            return;
        }

        // 旧UIフォールバック: [data-agent-chat-user-step-id] ベース
        const userSteps = document.querySelectorAll('[data-agent-chat-user-step-id]');
        if (userSteps.length <= 2) {
            if (window.__macroLastCssText !== '') {
                window.__macroHiddenStylesEl.textContent = '';
                window.__macroLastCssText = '';
            }
            return;
        }

        let chatContainer = userSteps[0];
        for (let i = 1; i < userSteps.length; i++) {
            let parent = chatContainer.parentNode;
            while (parent) {
                if (parent.contains(userSteps[i])) {
                    chatContainer = parent;
                    break;
                }
                parent = parent.parentNode;
            }
        }

        if (!chatContainer || chatContainer === document.body || chatContainer === document.documentElement) {
            return;
        }

        const rawElements = chatContainer.querySelectorAll('[data-agent-chat-user-step-id], [data-block-id]');
        if (rawElements.length === 0) return;

        let topLevelElements = [];
        for (let i = 0; i < rawElements.length; i++) {
            const el = rawElements[i];
            let isNested = false;
            let parent = el.parentElement;
            while (parent && parent !== chatContainer) {
                if (parent.hasAttribute('data-block-id') || parent.hasAttribute('data-agent-chat-user-step-id')) {
                    isNested = true;
                    break;
                }
                parent = parent.parentElement;
            }
            if (!isNested) topLevelElements.push(el);
        }

        let turns = [];
        let currentTurn = [];
        for (let i = 0; i < topLevelElements.length; i++) {
            const el = topLevelElements[i];
            if (el.hasAttribute('data-agent-chat-user-step-id') || el.querySelector('[data-agent-chat-user-step-id]')) {
                if (currentTurn.length > 0) turns.push(currentTurn);
                currentTurn = [el];
            } else if (currentTurn.length > 0) {
                currentTurn.push(el);
            }
        }
        if (currentTurn.length > 0) turns.push(currentTurn);

        if (turns.length <= 2) return;
        const turnsToHide = turns.slice(0, turns.length - 2);
        let newCssText = '';

        for (let i = 0; i < turnsToHide.length; i++) {
            const turn = turnsToHide[i];
            for (let j = 0; j < turn.length; j++) {
                const el = turn[j];
                let selector = '';
                if (el.hasAttribute('data-agent-chat-user-step-id')) {
                    selector = '[data-agent-chat-user-step-id="' + el.getAttribute('data-agent-chat-user-step-id') + '"]';
                } else if (el.hasAttribute('data-block-id')) {
                    selector = '[data-block-id="' + el.getAttribute('data-block-id') + '"]';
                } else {
                    if (!el.id) el.id = 'macro-hidden-element-' + Math.random().toString(36).substr(2, 9);
                    selector = '#' + el.id;
                }

                newCssText += selector + ' > * { display: none !important; } ';
                if (j === 0 || j === 1) {
                    newCssText += selector + '::before { content: "hidden"; display: inline-block; text-align: center; color: #888; font-size: 13px; padding: 6px 16px; margin: 8px 0; background: rgba(128,128,128,0.05); border-radius: 6px; font-style: italic; } ';
                } else {
                    newCssText += selector + ' { margin: 0 !important; padding: 0 !important; height: 0 !important; border: none !important; overflow: hidden !important; } ';
                }
            }
        }

        if (newCssText !== window.__macroLastCssText) {
            window.__macroHiddenStylesEl.textContent = newCssText;
            window.__macroLastCssText = newCssText;
        }
    }

    const domObserver = new MutationObserver((mutations) => {
        let shouldCheck = false;
        for (const m of mutations) {
            if (m.addedNodes.length > 0) {
                shouldCheck = true;
                break;
            }
        }
        if (shouldCheck) enforceChatLimitDOM();
    });

    const startObserver = () => {
        if (document.body) {
            domObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
            enforceChatLimitDOM();
        } else {
            requestAnimationFrame(startObserver);
        }
    };
    startObserver();

    window.__macroUpdateDOMVisibility = enforceChatLimitDOM;

    // ==========================================
    // ⚙️ Notion API 設定
    // ==========================================
    // Tampermonkey ストレージに保存する時の項目名（値そのものはコードに書かない）
    const STORAGE_NOTION_TOKEN = 'notion_api_key';
    const STORAGE_NOTION_DATABASE = 'notion_database_id';

    const API_BASE = "https://api.notion.com/v1";
    const ENDPOINT_PAGES = API_BASE + "/pages";
    const ENDPOINT_BLOCKS = API_BASE + "/blocks/";

    let isSyncing = false;
    let syncRunId = 0;
    let totalSyncTurns = 0;
    let currentSyncTurns = 0;
    let currentNotionPageId = '';
    let currentNotionPageUrl = '';

    // ==========================================
    // 🔑 設定の保存・入力 (Tampermonkey ストレージ)
    // ==========================================
    // URL・ハイフン付き・ハイフンなしのどれで入力されても、32桁のIDに揃える
    function normalizeDatabaseId(input) {
        const path = input.trim().split(/[?#]/)[0];
        const match = path.match(/(?<![0-9a-f])([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})\/?$/i);
        return match ? match.slice(1).join('').toLowerCase() : '';
    }

    // ページ内に入力欄を作ると Notion 側から読めてしまうため、ブラウザ標準の prompt を使う
    function promptNotionApiKey() {
        const input = window.prompt('Notion APIキー（インテグレーションのトークン）を入力してください。\nこのブラウザの Tampermonkey 内にだけ保存されます。');
        const value = (input || '').trim();
        if (!value) {
            showToast('APIキーの入力を中止しました。Tampermonkey メニューからも設定できます。');
            return false;
        }
        if (!/^[\x21-\x7E]+$/.test(value)) {
            showToast('APIキーに使えない文字が含まれています。コピーし直してください。', true);
            return false;
        }
        GM_setValue(STORAGE_NOTION_TOKEN, value);
        showToast('APIキーを保存しました');
        return true;
    }

    function promptNotionDatabaseId() {
        const input = window.prompt('保存先の Notion データベースのIDまたはURLを入力してください。', GM_getValue(STORAGE_NOTION_DATABASE, ''));
        if (!input || !input.trim()) {
            showToast('データベースIDの入力を中止しました。Tampermonkey メニューからも設定できます。');
            return false;
        }
        const databaseId = normalizeDatabaseId(input);
        if (!databaseId) {
            showToast('データベースIDを読み取れませんでした。32桁のIDまたはURLを入力してください。', true);
            return false;
        }
        GM_setValue(STORAGE_NOTION_DATABASE, databaseId);
        showToast('データベースIDを保存しました');
        return true;
    }

    function deleteNotionApiKey() {
        if (!window.confirm('保存済みの Notion APIキーを削除しますか？')) return;
        GM_deleteValue(STORAGE_NOTION_TOKEN);
        showToast('APIキーを削除しました');
    }

    // 未設定の項目だけ入力を求める。中止された場合は false を返す
    function ensureNotionSettings() {
        if (!GM_getValue(STORAGE_NOTION_TOKEN, '') && !promptNotionApiKey()) return false;
        if (!GM_getValue(STORAGE_NOTION_DATABASE, '') && !promptNotionDatabaseId()) return false;
        return true;
    }

    function registerSettingsMenu() {
        GM_registerMenuCommand('Notion APIキーを設定／変更', promptNotionApiKey);
        GM_registerMenuCommand('Notion データベースIDを設定／変更', promptNotionDatabaseId);
        GM_registerMenuCommand('Notion APIキーを削除', deleteNotionApiKey);
    }

    // ==========================================
    // 🎨 UI 統合ロジック (AIモデル・推論ボタンの左に横並び配置)
    // ==========================================
    function getToolbarItemWrapper(targetBtn) {
        if (!targetBtn) return null;
        // 新UIの横並びFlexコンテナ (.x78zum5) の直下の子要素まで遡る
        const flexRow = targetBtn.parentElement ? targetBtn.parentElement.closest('.x78zum5') : null;
        if (flexRow) {
            let curr = targetBtn;
            while (curr.parentElement && curr.parentElement !== flexRow) {
                curr = curr.parentElement;
            }
            if (curr.parentElement === flexRow) return curr;
        }

        let curr = targetBtn;
        while (curr && curr.parentElement && curr.parentElement !== document.body) {
            const parent = curr.parentElement;
            const pStyle = window.getComputedStyle(parent);
            if (
                parent.classList.contains('xjp7ctv') ||
                parent.hasAttribute('data-popup-origin') ||
                (pStyle.display !== 'flex' && pStyle.display !== 'inline-flex')
            ) {
                curr = parent;
            } else {
                break;
            }
        }
        return curr || targetBtn;
    }

    function ensureHorizontalFlexContainer(container) {
        if (!container) return;
        const cStyle = window.getComputedStyle(container);
        if (cStyle.display !== 'flex' && cStyle.display !== 'inline-flex') {
            container.style.display = 'inline-flex';
        }
        container.style.flexDirection = 'row';
        container.style.alignItems = 'center';
    }

    function insertButton(targetBtn) {
        const wrapper = getToolbarItemWrapper(targetBtn);
        const container = wrapper ? wrapper.parentElement : null;
        if (!container) return;

        ensureHorizontalFlexContainer(container);

        const syncBtn = document.createElement('div');
        syncBtn.id = 'notion-ai-sync-btn';
        syncBtn.title = 'AIチャットをNotionに保存';

        syncBtn.style.cssText = `
            color: var(--c-texSec);
            font-size: 14px;
            line-height: 20px;
            font-weight: 500;
            background: transparent;
            border-radius: 50px;
            height: 28px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            pointer-events: auto;
            cursor: pointer;
            padding-inline: 8px 12px;
            transition: background 0.1s, transform 0.1s;
            user-select: none;
            flex-shrink: 0;
            white-space: nowrap;
        `;

        syncBtn.innerHTML = `<span id="notion-ai-sync-text">Sync</span>`;

        syncBtn.addEventListener('mouseenter', () => syncBtn.style.background = 'var(--ca-bacTerTra)');
        syncBtn.addEventListener('mouseleave', () => syncBtn.style.background = 'transparent');
        syncBtn.addEventListener('mousedown', () => syncBtn.style.transform = 'scale(0.95)');
        syncBtn.addEventListener('mouseup', () => syncBtn.style.transform = 'scale(1)');

        syncBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (isSyncing) return;
            if (currentNotionPageId) {
                window.open(currentNotionPageUrl, '_blank');
            } else {
                syncEntireChat();
            }
        });

        container.insertBefore(syncBtn, wrapper);
    }

    function updateProgressUI(status, percent = 0) {
        const textEl = document.getElementById('notion-ai-sync-text');
        const btnEl = document.getElementById('notion-ai-sync-btn');
        if (!textEl || !btnEl) return;

        if (status === 'syncing') {
            textEl.innerText = `保存中 ${percent}%`;
            btnEl.style.color = 'var(--c-texSec)';
            btnEl.style.cursor = 'wait';
        } else if (status === 'done') {
            textEl.innerText = `完了 (開く) ↗`;
            btnEl.style.color = '#2383e2';
            btnEl.style.cursor = 'pointer';
        } else if (status === 'partial') {
            textEl.innerText = `一部失敗 (開く) ↗`;
            btnEl.style.color = '#d93025';
            btnEl.style.cursor = 'pointer';
        } else {
            textEl.innerText = `Sync`;
            btnEl.style.color = 'var(--c-texSec)';
            btnEl.style.cursor = 'pointer';
        }
    }

    function showToast(message, isError = false, duration = 3000) {
        const toast = document.createElement('div');
        toast.innerText = message;
        toast.style.cssText = `
            position: fixed; top: 60px; right: 20px; z-index: 10000;
            background: ${isError ? '#d93025' : '#2383e2'}; color: white;
            padding: 10px 20px; border-radius: 8px; font-family: sans-serif; font-size: 14px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.2); opacity: 0; transition: opacity 0.3s; pointer-events: none;
        `;
        document.body.appendChild(toast);
        setTimeout(() => toast.style.opacity = '1', 10);
        setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 300); }, duration);
    }

    function getChatScrollContainer() {
        const scrollers = Array.from(document.querySelectorAll('.notion-scroller.vertical'));
        for (const scroller of scrollers) {
            if (scroller.closest('nav')) continue;
            if (
                scroller.querySelector('[data-agent-service-scroll-anchor]') ||
                scroller.querySelector('[data-agent-chat-user-step-id]') ||
                scroller.innerHTML.includes('agent-service-transcript')
            ) {
                return scroller;
            }
        }
        const chatItem = document.querySelector('[data-agent-service-scroll-anchor], [data-agent-chat-user-step-id]');
        if (chatItem) {
            let curr = chatItem.parentElement;
            while (curr && curr !== document.body) {
                const style = window.getComputedStyle(curr);
                if (style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'overlay') {
                    return curr;
                }
                curr = curr.parentElement;
            }
        }
        return null;
    }

    // ==========================================
    // 📓 DOM解析 -> Markdown逆変換エンジン (新旧UI両対応)
    // ==========================================
    // 画面の数式から取り出した式の区切りと、本文中の「$」を区別するための内部用の文字 (Unicode の私用領域)
    const INLINE_EQUATION_MARK = '\uE000';
    const LITERAL_DOLLAR_MARK = '\uE001';

    function restoreDollarMarks(text) {
        return text.replace(/[\uE000\uE001]/g, () => '$');
    }

    function domToMarkdown(node) {
        if (!node) return "";
        if (node.nodeType === Node.TEXT_NODE) return node.textContent.replace(/\$/g, LITERAL_DOLLAR_MARK);
        if (node.nodeType !== Node.ELEMENT_NODE) return "";

        const tag = node.tagName.toUpperCase();

        if (
            tag === 'BUTTON' || tag === 'SVG' || tag === 'STYLE' || tag === 'SCRIPT' ||
            node.getAttribute('role') === 'button' ||
            node.hasAttribute('data-citation-token-block-id') ||
            (node.getAttribute('aria-label') || '').startsWith('Citation:') ||
            (node.classList && (node.classList.contains('pseudoBefore') || node.classList.contains('notion-list-item-box-left')))
        ) {
            return "";
        }

        if (tag === 'IMG') {
            if (node.classList && node.classList.contains('notion-emoji')) {
                return node.getAttribute('alt') || "";
            }
            return "";
        }

        if (node.classList && (node.classList.contains('katex-display') || node.classList.contains('notion-equation-block'))) {
            const annotation = node.querySelector('annotation[encoding="application/x-tex"]');
            if (annotation && annotation.textContent.trim()) {
                return `\n$$\n${annotation.textContent.trim()}\n$$\n`;
            }
        }

        if (node.classList && (node.classList.contains('notion-text-equation-token') || node.classList.contains('katex'))) {
            const annotation = node.querySelector('annotation[encoding="application/x-tex"]');
            const tex = annotation ? annotation.textContent.trim() : "";
            return tex ? INLINE_EQUATION_MARK + tex + INLINE_EQUATION_MARK : "";
        }

        if (tag === 'PRE') {
            const codeEl = node.querySelector('code') || node;
            const codeText = (codeEl.textContent || "").replace(/\n$/, "");
            let lang = 'plain text';
            const classAttr = codeEl.className || '';
            const langMatch = classAttr.match(/language-([a-zA-Z0-9_+-]+)/);
            if (langMatch) lang = langMatch[1].toLowerCase();
            return `\n\`\`\`${lang}\n${codeText}\n\`\`\`\n\n`;
        }

        if (tag === 'TABLE') {
            let mdTable = "\n";
            const rows = node.querySelectorAll('tr');
            rows.forEach((row, i) => {
                let mdRow = "|";
                const cells = row.querySelectorAll('th, td');
                cells.forEach(cell => {
                    const cellMd = Array.from(cell.childNodes).map(domToMarkdown).join('')
                        .replace(/\|/g, '\\|')
                        .replace(/\n+/g, '<br>')
                        .trim();
                    mdRow += ` ${cellMd || ' '} |`;
                });
                mdTable += mdRow + "\n";
                if (i === 0 && cells.length > 0) {
                    mdTable += "|" + Array.from(cells).map(() => " --- ").join("|") + "|\n";
                }
            });
            return mdTable + "\n";
        }

        if (tag === 'LI') {
            let depth = -1;
            let curr = node.parentElement;
            let isOrdered = false;
            while (curr && curr !== document.body && !curr.hasAttribute('data-agent-service-scroll-anchor')) {
                const pTag = curr.tagName ? curr.tagName.toUpperCase() : '';
                if (pTag === 'UL' || pTag === 'OL') {
                    depth++;
                    if (depth === 0) isOrdered = (pTag === 'OL');
                }
                curr = curr.parentElement;
            }
            depth = Math.max(0, depth);
            const indent = "  ".repeat(depth);
            const bullet = isOrdered ? "1. " : "- ";

            if (Array.from(node.querySelectorAll('pre')).some(pre => pre.closest('li') === node)) {
                return listItemWithCodeToMarkdown(node, indent, bullet);
            }

            let inlineParts = [];
            let nestedLists = [];
            Array.from(node.childNodes).forEach(child => {
                const cTag = child.tagName ? child.tagName.toUpperCase() : '';
                if (cTag === 'UL' || cTag === 'OL') {
                    nestedLists.push(domToMarkdown(child));
                } else {
                    inlineParts.push(domToMarkdown(child));
                }
            });

            const lineText = inlineParts.join('').replace(/\n+/g, ' ').trim();
            const nestedText = nestedLists.join('').replace(/^\n+/, '');
            return `${indent}${bullet}${lineText}\n${nestedText}`;
        }

        if (tag === 'UL' || tag === 'OL') {
            const inner = Array.from(node.childNodes).map(domToMarkdown).join('');
            return `\n${inner}\n`;
        }

        if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4' || tag === 'H5' || tag === 'H6') {
            const level = Math.min(4, parseInt(tag.substring(1), 10));
            const inner = Array.from(node.childNodes).map(domToMarkdown).join('').replace(/\n+/g, ' ').trim();
            return inner ? `\n${'#'.repeat(level)} ${inner}\n\n` : "";
        }

        if (tag === 'BLOCKQUOTE') {
            const inner = Array.from(node.childNodes).map(domToMarkdown).join('').trim();
            if (!inner) return "";
            return `\n> ${inner.replace(/\n/g, '\n> ')}\n\n`;
        }

        if (tag === 'HR') return "\n---\n\n";
        if (tag === 'BR') return "\n";
        if (tag === 'P') {
            const inner = Array.from(node.childNodes).map(domToMarkdown).join('').trim();
            if (!inner) return "";
            return node.closest('li') ? inner : `${inner}\n\n`;
        }

        if (tag === 'CODE' || (node.classList && node.classList.contains('notion-inline-code-container'))) {
            let inner = Array.from(node.childNodes).map(domToMarkdown).join('');
            return "`" + inner + "`";
        }

        if (tag === 'A') {
            const mentionTitle = node.querySelector('.notion-page-mention-token__title');
            const label = mentionTitle ? mentionTitle.textContent.trim() : Array.from(node.childNodes).map(domToMarkdown).join('').trim();
            const href = node.getAttribute('href');
            if (href) {
                return `[${label || 'link'}](${href})`;
            }
            return label;
        }

        let prefix = "";
        let suffix = "";

        if (tag === 'B' || tag === 'STRONG' || (node.style && (node.style.fontWeight === "600" || node.style.fontWeight === "bold"))) {
            prefix = "**"; suffix = "**";
        } else if (tag === 'I' || tag === 'EM' || (node.style && node.style.fontStyle === "italic")) {
            prefix = "*"; suffix = "*";
        } else if (tag === 'S' || tag === 'DEL' || (node.style && node.style.textDecoration === "line-through")) {
            prefix = "~~"; suffix = "~~";
        }

        let inner = Array.from(node.childNodes).map(domToMarkdown).join('');
        if (prefix && !inner.trim()) return inner;
        return prefix + inner + suffix;
    }

    // コードブロックを含むリスト項目。コードと、その後に続く文章を、字下げして項目の子として出力する
    function listItemWithCodeToMarkdown(node, indent, bullet) {
        const childIndent = indent + "  ";
        let lineText = "";
        let body = "";
        let pendingText = "";
        let hasCode = false;

        const flushPendingText = () => {
            const text = pendingText.replace(/\n+/g, ' ').trim();
            if (text) body += `${childIndent}${text}\n\n`;
            pendingText = "";
        };

        const visit = (child) => {
            const cTag = child.tagName ? child.tagName.toUpperCase() : '';
            if (cTag === 'PRE') {
                flushPendingText();
                hasCode = true;
                body += domToMarkdown(child).trim().split('\n').map(l => childIndent + l).join('\n') + "\n";
            } else if (cTag === 'UL' || cTag === 'OL') {
                flushPendingText();
                body += domToMarkdown(child).replace(/^\n+/, '');
            } else if (child.querySelector && child.querySelector('pre')) {
                Array.from(child.childNodes).forEach(visit);
            } else if (!hasCode) {
                lineText += domToMarkdown(child);
            } else {
                if (cTag === 'P') flushPendingText();
                pendingText += domToMarkdown(child);
                if (cTag === 'P') flushPendingText();
            }
        };
        Array.from(node.childNodes).forEach(visit);
        flushPendingText();
        return `${indent}${bullet}${lineText.replace(/\n+/g, ' ').trim()}\n${body}`;
    }

    function extractUserRowText(el) {
        const bubble = el.querySelector('div[style*="border-radius: 20px"]');
        const target = bubble || el;
        const clone = target.cloneNode(true);

        clone.querySelectorAll('[role="button"], button, svg').forEach(btn => {
            const actionRow = btn.closest('div[style*="height: 28px"]');
            if (actionRow && actionRow !== clone) {
                actionRow.remove();
            } else {
                btn.remove();
            }
        });

        let text = (clone.innerText || clone.textContent || "").trim();
        text = text.replace(/\n+\d{1,2}:\d{2}(\s*(AM|PM))?$/i, '').trim();
        return text;
    }

    function isAiFooterRow(el) {
        const hasFooterBtn = el.querySelector(
            '[aria-label="回答をコピー"], [aria-label="Copy response"], ' +
            '[aria-label="プライベートページに保存します"], [aria-label="Save to private pages"], ' +
            '[aria-label="Helpful"], [aria-label="Not helpful"], ' +
            '[aria-label="役に立った"], [aria-label="役に立たなかった"]'
        );
        if (!hasFooterBtn) return false;
        const hasContentTags = el.querySelector('p, h1, h2, h3, h4, ul, ol, pre, table, blockquote');
        return !hasContentTags;
    }

    // ==========================================
    // 🔄 全体同期（自動スクロール＆抽出）ロジック
    // ==========================================
    function parseVisibleBlocks(container, seenMap, chatLogArray) {
        const anchorElements = container.querySelectorAll('[data-agent-service-scroll-anchor]');
        if (anchorElements.length > 0) {
            anchorElements.forEach(el => {
                const anchor = el.getAttribute('data-agent-service-scroll-anchor') || '';
                if (!anchor || seenMap.has(anchor)) return;
                seenMap.add(anchor);

                if (anchor.startsWith('local:')) {
                    const text = extractUserRowText(el);
                    if (text) {
                        chatLogArray.push({ type: 'user', id: anchor, text: text });
                    }
                    return;
                }

                if (anchor.startsWith('tool-group:')) {
                    return;
                }

                if (anchor.startsWith('event_')) {
                    if (isAiFooterRow(el)) return;

                    const clone = el.cloneNode(true);
                    clone.querySelectorAll('[role="button"], button').forEach(btn => btn.remove());

                    const mdText = domToMarkdown(clone).trim();

                    if (mdText) {
                        chatLogArray.push({ type: 'model', id: anchor, text: mdText });
                    }
                }
            });
            return;
        }

        const elements = container.querySelectorAll('[data-agent-chat-user-step-id], [data-block-id]');
        elements.forEach(el => {
            const isUser = el.hasAttribute('data-agent-chat-user-step-id');
            const id = isUser ? el.getAttribute('data-agent-chat-user-step-id') : el.getAttribute('data-block-id');

            if (seenMap.has(id)) return;
            seenMap.add(id);

            if (isUser) {
                const leaf = el.querySelector('.content-editable-leaf-rtl, [data-content-editable-leaf="true"]');
                const text = leaf ? leaf.innerText.trim() : el.innerText.trim();
                chatLogArray.push({ type: 'user', id: id, text: text });
                return;
            }

            let depth = 0;
            let curr = el.parentElement;
            while (curr && curr !== container) {
                if (curr.hasAttribute('data-block-id')) depth++;
                curr = curr.parentElement;
            }

            let mdText = "";

            if (el.classList.contains('notion-table-block')) {
                el.querySelectorAll('[data-block-id]').forEach(child => seenMap.add(child.getAttribute('data-block-id')));
                const table = el.querySelector('table');
                if (table) mdText = domToMarkdown(table);
            } else if (el.classList.contains('notion-code-block')) {
                const codeEl = el.querySelector('.content-editable-leaf-rtl') || el.querySelector('code') || el;
                const codeText = codeEl.textContent || "";
                let lang = 'plain text';
                const langEl = el.querySelector('.notion-code-language');
                if (langEl) lang = langEl.textContent.trim().toLowerCase();
                mdText = `\n\`\`\`${lang}\n${codeText}\n\`\`\`\n`;
            } else if (el.classList.contains('notion-equation-block')) {
                const annotation = el.querySelector('annotation[encoding="application/x-tex"]');
                if (annotation && annotation.textContent.trim()) {
                    mdText = `\n$$\n${annotation.textContent.trim()}\n$$\n`;
                }
            } else if (el.classList.contains('notion-divider-block')) {
                mdText = "\n---\n";
            } else {
                const contentLeaf = el.querySelector('.content-editable-leaf-rtl') || el;
                let text = domToMarkdown(contentLeaf).trim();

                if (el.classList.contains('notion-bulleted_list-block')) {
                    mdText = "  ".repeat(depth) + "- " + text;
                } else if (el.classList.contains('notion-numbered_list-block')) {
                    mdText = "  ".repeat(depth) + "1. " + text;
                } else if (el.classList.contains('notion-sub_sub_header-block')) {
                    mdText = "### " + text;
                } else if (el.classList.contains('notion-sub_header-block')) {
                    mdText = "## " + text;
                } else if (el.classList.contains('notion-header-block')) {
                    mdText = "# " + text;
                } else if (el.tagName === 'H1' || el.classList.contains('notion-page-block')) {
                    mdText = "# " + text;
                } else if (el.classList.contains('notion-quote-block')) {
                    mdText = "> " + text.replace(/\n/g, '\n> ');
                } else if (el.classList.contains('notion-toggle-block')) {
                    mdText = "  ".repeat(depth) + "▸ " + text;
                } else {
                    mdText = text;
                }
            }

            if (mdText) {
                chatLogArray.push({ type: 'model', id: id, text: mdText });
            }
        });
    }

    function extractChatTitle(extractedTurns) {
        const historyMenuBtn = document.querySelector('[aria-label="チャット履歴"], [aria-label="Chat history"]');
        if (historyMenuBtn) {
            const originWrapper = historyMenuBtn.closest('[data-popup-origin]')?.parentElement;
            const prevSibling = originWrapper?.previousElementSibling;
            if (prevSibling && prevSibling.textContent) {
                const titleCandidate = prevSibling.textContent.trim();
                if (titleCandidate && titleCandidate !== 'Notion AI' && titleCandidate !== 'Notion') {
                    return titleCandidate;
                }
            }
        }

        const legacyHistoryBtn = document.querySelector('[aria-label="history"]');
        if (legacyHistoryBtn && legacyHistoryBtn.textContent) {
            const t = legacyHistoryBtn.textContent.trim();
            if (t && t !== 'Notion') return t;
        }

        if (document.title) {
            const docTitle = document.title.replace(/\s*\|\s*Notion$/i, '').trim();
            if (docTitle && docTitle !== 'Notion' && docTitle !== 'Notion AI') {
                return docTitle;
            }
        }

        if (extractedTurns && extractedTurns.length > 0) {
            const firstUser = extractedTurns.find(t => t.role === 'user') || extractedTurns[0];
            if (firstUser && firstUser.text) {
                return restoreDollarMarks(firstUser.text).replace(/\s+/g, ' ').slice(0, 30) + "...";
            }
        }
        return "Notion AI Chat";
    }

    // 会話を移動した時に呼ぶ。進行中の保存があれば止め、ボタンを最初の状態に戻す
    function resetSyncState() {
        syncRunId++;
        currentNotionPageId = '';
        currentNotionPageUrl = '';
        updateProgressUI('default');
        if (!isSyncing) return;
        isSyncing = false;
        window.__macroPauseHidForSync = false;
        enforceChatLimitDOM();
    }

    async function syncEntireChat() {
        if (isSyncing) return;
        if (!ensureNotionSettings()) return;

        const scrollContainer = getChatScrollContainer();
        if (!scrollContainer) {
            showToast("チャット履歴が見つかりません。", true);
            return;
        }

        isSyncing = true;
        // 会話を移動すると syncRunId が変わる。止まった保存が、次の保存の状態や表示を書き換えないようにする
        const runId = ++syncRunId;
        const isCurrentRun = () => runId === syncRunId;
        const stopIfNavigated = () => {
            if (!isCurrentRun()) throw new Error("Sync aborted due to page navigation");
        };
        window.__macroPauseHidForSync = true;
        enforceChatLimitDOM();

        updateProgressUI('syncing', 0);
        showToast("履歴を展開しています...");

        let pageIdForSync = '';
        try {
            let lastHeight = scrollContainer.scrollHeight;
            let stuckCount = 0;

            while (true) {
                scrollContainer.scrollTop = 0;
                await new Promise(r => setTimeout(r, 800));
                stopIfNavigated();

                if (scrollContainer.scrollHeight === lastHeight) {
                    stuckCount++;
                    if (stuckCount >= 2) break;
                } else {
                    stuckCount = 0;
                    lastHeight = scrollContainer.scrollHeight;
                }
            }

            scrollContainer.scrollTop = 0;
            let currentScroll = 0;
            stuckCount = 0;
            let seenElements = new Set();
            let rawChatLogArray = [];

            while (true) {
                parseVisibleBlocks(scrollContainer, seenElements, rawChatLogArray);

                scrollContainer.scrollTop += Math.max(scrollContainer.clientHeight, 400);
                await new Promise(r => setTimeout(r, 400));
                stopIfNavigated();

                if (Math.abs(scrollContainer.scrollTop - currentScroll) < 5) {
                    stuckCount++;
                    if (stuckCount >= 2) break;
                } else {
                    stuckCount = 0;
                }
                currentScroll = scrollContainer.scrollTop;
            }
            parseVisibleBlocks(scrollContainer, seenElements, rawChatLogArray);

            if (rawChatLogArray.length === 0) {
                showToast("同期する履歴が見つかりませんでした", true);
                updateProgressUI('default');
                return;
            }

            let extractedTurns = [];
            let currentRole = null;
            let currentTurnText = "";

            rawChatLogArray.forEach(item => {
                if (item.type === 'user') {
                    if (currentRole === 'model' && currentTurnText) {
                        extractedTurns.push({ role: 'model', text: currentTurnText.trim() });
                        currentTurnText = "";
                    }
                    extractedTurns.push({ role: 'user', text: item.text });
                    currentRole = 'user';
                } else if (item.type === 'model') {
                    currentRole = 'model';
                    currentTurnText += item.text + "\n\n";
                }
            });
            if (currentRole === 'model' && currentTurnText) {
                extractedTurns.push({ role: 'model', text: currentTurnText.trim() });
            }

            totalSyncTurns = extractedTurns.length;
            currentSyncTurns = 0;
            updateProgressUI('syncing', 0);
            showToast(`${totalSyncTurns} 件のやり取りをNotionに保存します...`);

            const chatTitle = extractChatTitle(extractedTurns);

            const pagePayload = {
                parent: { database_id: GM_getValue(STORAGE_NOTION_DATABASE, '') },
                properties: { "title": { title: [{ text: { content: chatTitle } }] } }
            };
            const pageRes = await fetchNotionAPI(ENDPOINT_PAGES, "POST", pagePayload);
            stopIfNavigated();
            currentNotionPageId = String(pageRes.id).trim();
            // 読み取り権限のないインテグレーションでは url が返らないため、IDから組み立てる
            currentNotionPageUrl = pageRes.url || `https://www.notion.so/${currentNotionPageId.replace(/-/g, '')}`;
            pageIdForSync = currentNotionPageId;
            let failedTurns = 0;

            for (const turn of extractedTurns) {
                const toggleBlock = {
                    object: "block",
                    type: "toggle",
                    toggle: {
                        rich_text: [{ type: "text", text: { content: turn.role === 'user' ? '👤 あなた' : '🤖 AI' } }],
                        color: turn.role === 'user' ? 'blue_background' : 'gray_background',
                    }
                };

                const toggleRes = await fetchNotionAPI(ENDPOINT_BLOCKS + pageIdForSync + "/children", "PATCH", { children: [toggleBlock] });
                stopIfNavigated();
                const toggleId = toggleRes.results[0].id;

                const childrenBlocks = convertMarkdownToNotionBlocks(turn.text);
                const failedCount = await appendBlocksRecursively(toggleId, childrenBlocks);
                stopIfNavigated();
                if (failedCount > 0) failedTurns++;

                currentSyncTurns++;
                const percent = Math.floor((currentSyncTurns / totalSyncTurns) * 100);
                updateProgressUI('syncing', percent);
            }
            if (failedTurns > 0) {
                showToast(`⚠️ ${totalSyncTurns} 件中 ${failedTurns} 件で、本文の一部を保存できませんでした。保存先のページを確認してください。`, true, 10000);
                updateProgressUI('partial');
            } else {
                showToast("✅ 保存が完了しました！");
                updateProgressUI('done');
            }
        } catch (e) {
            if (!isCurrentRun()) {
                showToast("会話を移動したため、前の会話の保存を中止しました。", true);
                return;
            }
            console.error(e);
            if (e.status === 401 || e.status === 403) {
                showToast("🚨 Notion APIキーが無効か、権限が足りません。Tampermonkey メニューの「Notion APIキーを設定／変更」から設定し直してください。", true, 10000);
            } else if (e.status === 404 && !pageIdForSync) {
                showToast("🚨 保存先のデータベースが見つかりません。データベースIDと、インテグレーションがデータベースに接続されているかを確認してください。", true, 10000);
            } else {
                showToast("🚨 エラーが発生しました。コンソールを確認してください。", true);
            }
            // 作りかけのページのIDを残すと、次のクリックが再保存ではなくページを開く動作になるため消す
            currentNotionPageId = '';
            currentNotionPageUrl = '';
            updateProgressUI('default');
        } finally {
            if (isCurrentRun()) {
                isSyncing = false;
                window.__macroPauseHidForSync = false;
                enforceChatLimitDOM();
            }
        }
    }

    // ==========================================
    // 📓 Markdown -> Notion Block 変換エンジン
    // ==========================================
    function safeSlice(str, maxLength) {
        if (!str) return "";
        let sliced = str.slice(0, maxLength);
        if (sliced.length === maxLength && /[\uD800-\uDBFF]$/.test(sliced)) sliced = sliced.slice(0, -1);
        return sliced;
    }

    function splitCodeContent(content) {
        const maxLength = 2000;
        const richTextArray = [];
        let str = content.trimEnd();
        if (!str) str = " ";

        while (str.length > 0) {
            let chunk = safeSlice(str, maxLength);
            richTextArray.push({ type: 'text', text: { content: chunk } });
            str = str.slice(chunk.length);
        }
        return richTextArray;
    }

    const RICH_TEXT_LIMIT = 100;

    // 装飾ごとに分けた rich_text の要素を、件数を制限せずに返す
    function parseInlineElements(text) {
        const safeTxt = safeSlice(text || " ", 2000);
        // 「$5 と $10」のような金額を数式とみなさないよう、$ の内側が空白の場合と、閉じる $ の直後が数字の場合は除く
        const parts = safeTxt.split(/(\$\$.*?\$\$|\uE000[^\uE000]*\uE000|\$(?![\s$])[^$\n]*?(?<!\s)\$(?!\d)|\*\*.*?\*\*|\*.*?\*|`.*?`|~~.*?~~|\[.*?\]\(.*?\))/g);
        const richTextArray = [];

        parts.forEach((part, index) => {
            if (!part) return;
            const isToken = index % 2 === 1;
            if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
                const exp = part.slice(2, -2).trim();
                if (exp) richTextArray.push({ type: "equation", equation: { expression: exp } });
            } else if (isToken && (part.startsWith(INLINE_EQUATION_MARK) || part.startsWith('$')) && part.length > 2) {
                const exp = part.slice(1, -1).trim();
                if (exp) richTextArray.push({ type: "equation", equation: { expression: exp } });
            } else if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
                richTextArray.push({ type: "text", text: { content: restoreDollarMarks(part.slice(2, -2)) || " " }, annotations: { bold: true } });
            } else if (part.startsWith('*') && part.endsWith('*') && part.length > 2 && !part.startsWith('**')) {
                richTextArray.push({ type: "text", text: { content: restoreDollarMarks(part.slice(1, -1)) || " " }, annotations: { italic: true } });
            } else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
                richTextArray.push({ type: "text", text: { content: restoreDollarMarks(part.slice(1, -1)) || " " }, annotations: { code: true } });
            } else if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
                richTextArray.push({ type: "text", text: { content: restoreDollarMarks(part.slice(2, -2)) || " " }, annotations: { strikethrough: true } });
            } else if (part.match(/^\[(.*?)\]\((.*?)\)$/)) {
                const match = part.match(/^\[(.*?)\]\((.*?)\)$/);
                let content = restoreDollarMarks(match[1]) || "link";
                let url = match[2];
                if (!url.startsWith('http')) url = 'https://app.notion.com' + (url.startsWith('/') ? '' : '/') + url;
                richTextArray.push({ type: "text", text: { content: content, link: { url: url.slice(0, 1000) } } });
            } else {
                richTextArray.push({ type: "text", text: { content: restoreDollarMarks(part) } });
            }
        });

        if (richTextArray.length === 0) return [{ type: "text", text: { content: " " } }];
        return richTextArray;
    }

    // 1つのブロックに入る要素数に収める。超えた分は装飾だけを外し、文字は最後の要素にまとめて残す
    function parseRichText(text) {
        const elements = parseInlineElements(text);
        if (elements.length <= RICH_TEXT_LIMIT) return elements;
        const restText = elements.slice(RICH_TEXT_LIMIT - 1)
            .map(el => el.type === 'equation' ? '$' + el.equation.expression + '$' : el.text.content)
            .join('');
        return [...elements.slice(0, RICH_TEXT_LIMIT - 1), { type: "text", text: { content: restText } }];
    }

    function sanitizeLanguage(lang) {
        const supported = ["abap","agda","arduino","assembly","bash","basic","c","c#","c++","clojure","coffeescript","coq","css","dart","dhall","diff","docker","ebnf","elixir","elm","erlang","f#","flow","fortran","fsharp","glsl","go","graphql","groovy","haskell","html","idris","java","javascript","json","julia","kotlin","latex","less","lisp","live_script","llvm","lua","makefile","markdown","markup","matlab","mermaid","mathematica","nix","objective-c","ocaml","pascal","perl","php","plain text","powershell","prolog","protobuf","purescript","python","r","racket","reason","ruby","rust","sass","scala","scheme","scss","shell","solidity","sql","swift","toml","typescript","vb.net","verilog","vhdl","visual basic","webassembly","xml","yaml","java/c/c++/c#"];
        if (supported.includes(lang)) return lang;
        if (lang === "js") return "javascript";
        if (lang === "ts") return "typescript";
        if (lang === "py") return "python";
        if (lang === "sh") return "bash";
        if (lang === "cpp") return "c++";
        return "plain text";
    }

    function convertMarkdownToNotionBlocks(text) {
        const blocks = [];
        const lines = text.split('\n');

        let inCodeBlock = false; let codeContent = ''; let codeLang = 'plain text';
        let codeParent = null; let codeIndent = 0;
        let inEquationBlock = false; let equationContent = '';
        let currentParagraph = ''; let paragraphParent = null;
        let inTable = false; let tableContent = '';
        let listStack = [];

        // 字下げの深さから、親になるリスト項目を探す。なければ null
        const findListParent = (indentSpaces) => {
            const level = Math.floor(indentSpaces / 2);
            for (let i = listStack.length - 1; i >= 0; i--) {
                if (listStack[i].level < level) return listStack[i].block;
            }
            return null;
        };

        const pushBlock = (block, parent) => {
            if (!parent) {
                blocks.push(block);
                return;
            }
            const parentBody = parent[parent.type];
            if (!parentBody.children) parentBody.children = [];
            parentBody.children.push(block);
        };

        const flushParagraph = () => {
            if (currentParagraph.trim()) {
                let remaining = currentParagraph;
                while (remaining.length > 0) {
                    const chunk = safeSlice(remaining, 2000);
                    const elements = parseInlineElements(chunk);
                    for (let i = 0; i < elements.length; i += RICH_TEXT_LIMIT) {
                        pushBlock({ object: 'block', type: 'paragraph', paragraph: { rich_text: elements.slice(i, i + RICH_TEXT_LIMIT) } }, paragraphParent);
                    }
                    remaining = remaining.slice(chunk.length);
                }
            }
            currentParagraph = '';
            paragraphParent = null;
        };

        const flushCode = () => {
            pushBlock({ object: 'block', type: 'code', code: { rich_text: splitCodeContent(codeContent), language: sanitizeLanguage(codeLang) } }, codeParent);
            inCodeBlock = false; codeContent = ''; codeLang = 'plain text'; codeParent = null;
        };

        const flushTable = () => {
            if (tableContent.trim()) {
                const tableRows = [];
                let tableWidth = 0;
                const tblLines = tableContent.trim().split('\n');

                tblLines.forEach((line, index) => {
                    // 区切り行 (| --- | --- |) は必ず2行目。空のセルや「-」だけのセルを持つデータ行と混同しない
                    if (index === 1 && /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line)) return;
                    const rawCells = line.split(/(?<!\\)\|/).map(c => c.trim());
                    if (rawCells.length > 0 && rawCells[0] === '') rawCells.shift();
                    if (rawCells.length > 0 && rawCells[rawCells.length - 1] === '') rawCells.pop();

                    if (rawCells.length > tableWidth) tableWidth = rawCells.length;

                    if (rawCells.length > 0) {
                        const notionCells = rawCells.map(cell => {
                            let cleanText = cell.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n');
                            if (!cleanText) cleanText = " ";
                            return parseRichText(cleanText);
                        });
                        tableRows.push({ type: 'table_row', table_row: { cells: notionCells } });
                    }
                });

                if (tableRows.length > 0 && tableWidth > 0) {
                    tableRows.forEach(row => {
                        while (row.table_row.cells.length < tableWidth) {
                            row.table_row.cells.push([{ type: 'text', text: { content: " " } }]);
                        }
                    });
                    blocks.push({
                        object: 'block', type: 'table',
                        table: { table_width: tableWidth, has_column_header: true, has_row_header: false, children: tableRows }
                    });
                }
            }
            tableContent = '';
            inTable = false;
        };

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const trimmed = line.trim();

            if (trimmed.startsWith('```')) {
                if (inTable) flushTable();
                flushParagraph();
                if (inCodeBlock) {
                    flushCode();
                } else {
                    inCodeBlock = true;
                    codeIndent = line.length - line.trimStart().length;
                    codeParent = findListParent(codeIndent);
                    if (!codeParent) listStack = [];
                    const langMatch = trimmed.match(/^```([a-zA-Z0-9_+-]+)/);
                    codeLang = langMatch ? langMatch[1] : 'plain text';
                }
                continue;
            }
            if (inCodeBlock) {
                // リスト項目の中のコードは、字下げした分だけ行頭の空白を取り除く
                const extraIndent = codeParent ? Math.min(codeIndent, line.length - line.trimStart().length) : 0;
                codeContent += line.slice(extraIndent) + '\n';
                continue;
            }

            if (trimmed === '$$') {
                if (inTable) flushTable();
                flushParagraph();
                listStack = [];
                if (inEquationBlock) {
                    if (equationContent.trim()) {
                        blocks.push({ object: 'block', type: 'equation', equation: { expression: equationContent.trim() } });
                    }
                    inEquationBlock = false; equationContent = '';
                } else {
                    inEquationBlock = true;
                }
                continue;
            }
            if (inEquationBlock) { equationContent += line + '\n'; continue; }

            if (trimmed.startsWith('|') && trimmed.includes('|')) {
                flushParagraph();
                listStack = [];
                inTable = true;
                tableContent += line + '\n';
                continue;
            } else if (inTable) { flushTable(); }

            if (trimmed.startsWith('# ') || trimmed.startsWith('## ') || trimmed.startsWith('### ') || trimmed.startsWith('#### ')) {
                flushParagraph();
                listStack = [];
                let headingText = trimmed.replace(/^#+\s/, '');
                if (!headingText) headingText = " ";

                if (trimmed.startsWith('#### ')) blocks.push({ object: 'block', type: 'heading_3', heading_3: { rich_text: parseRichText(headingText) } });
                else if (trimmed.startsWith('### ')) blocks.push({ object: 'block', type: 'heading_3', heading_3: { rich_text: parseRichText(headingText) } });
                else if (trimmed.startsWith('## ')) blocks.push({ object: 'block', type: 'heading_2', heading_2: { rich_text: parseRichText(headingText) } });
                else if (trimmed.startsWith('# ')) blocks.push({ object: 'block', type: 'heading_1', heading_1: { rich_text: parseRichText(headingText) } });
                continue;
            }

            if (trimmed === '---') {
                flushParagraph();
                listStack = [];
                blocks.push({ object: 'block', type: 'divider', divider: {} });
                continue;
            }

            const listMatch = line.match(/^(\s*)([-*+]|\d+\.|▸)\s+(.*)/);
            if (listMatch) {
                flushParagraph();
                const indentSpaces = listMatch[1].length;
                const bulletStr = listMatch[2];
                let contentStr = listMatch[3];
                if (!contentStr) contentStr = " ";

                const isNumbered = /\d+\./.test(bulletStr);
                const type = isNumbered ? 'numbered_list_item' : 'bulleted_list_item';
                const level = Math.floor(indentSpaces / 2);

                const block = {
                    object: 'block', type: type,
                    [type]: { rich_text: parseRichText(contentStr) }
                };

                if (level === 0 || listStack.length === 0) {
                    blocks.push(block);
                    listStack = [{ level: level, block: block }];
                } else {
                    while (listStack.length > 0 && listStack[listStack.length - 1].level >= level) {
                        listStack.pop();
                    }
                    if (listStack.length > 0) {
                        const parent = listStack[listStack.length - 1].block;
                        const parentType = parent.type;
                        if (!parent[parentType].children) parent[parentType].children = [];
                        parent[parentType].children.push(block);
                        listStack.push({ level: level, block: block });
                    } else {
                        blocks.push(block);
                        listStack = [{ level: level, block: block }];
                    }
                }
                continue;
            }

            if (trimmed.startsWith('> ')) {
                flushParagraph();
                listStack = [];
                let quoteText = trimmed.replace(/^>\s/, '');
                if (!quoteText) quoteText = " ";
                blocks.push({ object: 'block', type: 'quote', quote: { rich_text: parseRichText(quoteText) } });
                continue;
            }

            if (trimmed === '') { flushParagraph(); }
            else {
                // コードブロックを持つリスト項目の続きの文章だけは、同じ項目の子にする
                const listParent = findListParent(line.length - line.trimStart().length);
                const parent = listParent && (listParent[listParent.type].children || []).some(child => child.type === 'code') ? listParent : null;
                if (!parent) listStack = [];
                if (currentParagraph && paragraphParent !== parent) flushParagraph();
                paragraphParent = parent;
                currentParagraph += (currentParagraph ? '\n' : '') + (parent ? trimmed : line);
            }
        }

        flushParagraph();
        flushTable();
        if (inCodeBlock && codeContent) flushCode();
        if (inEquationBlock && equationContent) blocks.push({ object: 'block', type: 'equation', equation: { expression: equationContent.trim() } });

        return blocks;
    }

    async function fetchNotionAPI(url, method, data, retries = 10) {
        const notionToken = GM_getValue(STORAGE_NOTION_TOKEN, '');
        return new Promise((resolve, reject) => {
            const attempt = (currentRetry) => {
                GM_xmlhttpRequest({
                    method: method, url: String(url), fetch: true, anonymous: true,
                    headers: { "Authorization": `Bearer ${notionToken}`, "Content-Type": "application/json", "Notion-Version": "2022-06-28" },
                    data: JSON.stringify(data),
                    onload: res => {
                        if ((res.status === 429 || res.status === 504 || res.status === 502) && currentRetry > 0) {
                            const delay = res.status >= 500 ? 10000 : 2000;
                            setTimeout(() => attempt(currentRetry - 1), delay);
                        } else if (res.status >= 200 && res.status < 300) {
                            resolve(JSON.parse(res.responseText));
                        } else {
                            console.error(`🚨 API Error ${res.status} [${method} ${url}]\n`, res.responseText, data);
                            const error = new Error(`API Error: ${res.status}`);
                            error.status = res.status;
                            reject(error);
                        }
                    },
                    onerror: () => {
                        if (currentRetry > 0) setTimeout(() => attempt(currentRetry - 1), 2000);
                        else reject(new Error("Network Error"));
                    }
                });
            };
            attempt(retries);
        });
    }

    // 一部の送信に失敗しても残りは続け、失敗した送信の数を返す
    async function appendBlocksRecursively(parentId, blocks) {
        if (!blocks || blocks.length === 0) return 0;
        const chunkSize = 95;
        let failedCount = 0;

        for (let i = 0; i < blocks.length; i += chunkSize) {
            const chunk = blocks.slice(i, i + chunkSize);
            const childrenMap = new Map();

            const flatChunk = chunk.map((block, index) => {
                const blockType = block.type;
                const clonedBlock = JSON.parse(JSON.stringify(block));

                if (clonedBlock[blockType] && clonedBlock[blockType].children && clonedBlock[blockType].children.length > 0) {
                    if (blockType === 'table') {
                        if (clonedBlock.table.children.length > 95) {
                            childrenMap.set(index, clonedBlock.table.children.slice(95));
                            clonedBlock.table.children = clonedBlock.table.children.slice(0, 95);
                        }
                    } else {
                        childrenMap.set(index, clonedBlock[blockType].children);
                        delete clonedBlock[blockType].children;
                    }
                }
                return clonedBlock;
            });

            try {
                const res = await fetchNotionAPI(ENDPOINT_BLOCKS + parentId + "/children", "PATCH", { children: flatChunk });
                const results = (res && res.results) || [];
                for (const [index, childrenBlocks] of childrenMap.entries()) {
                    if (results[index]) {
                        failedCount += await appendBlocksRecursively(results[index].id, childrenBlocks);
                    } else {
                        console.warn("Parent block missing in API response. Child blocks were not saved.");
                        failedCount++;
                    }
                }
            } catch (e) {
                console.error("Chunk failed to sync:", e);
                failedCount++;
            }
        }
        return failedCount;
    }

    // ==========================================
    // 👁️ URL遷移監視 & Syncボタンの初期化 (モデルボタンの左に横並び配置)
    // ==========================================
    let lastUrl = location.href;
    const initSyncUI = () => {
        const observer = new MutationObserver(() => {
            const url = location.href;
            if (url !== lastUrl) {
                lastUrl = url;
                resetSyncState();
            }

            const effortBtns = Array.from(document.querySelectorAll(
                '[data-testid="agent-service-reasoning-effort-button"], [data-testid="unified-chat-reasoning-effort-button"]'
            ));
            const effortBtn = effortBtns.find(btn => btn.getClientRects().length > 0);

            const modelBtns = Array.from(document.querySelectorAll(
                '[data-testid="agent-chat-model-button"], [data-testid="unified-chat-model-button"]'
            ));
            const modelBtn = modelBtns.find(btn => btn.getClientRects().length > 0);

            const targetBtn = effortBtn || modelBtn;
            const syncBtn = document.getElementById('notion-ai-sync-btn');

            if (targetBtn) {
                if (!syncBtn) {
                    insertButton(targetBtn);
                } else {
                    const wrapper = getToolbarItemWrapper(targetBtn);
                    if (wrapper && wrapper.parentElement) {
                        ensureHorizontalFlexContainer(wrapper.parentElement);
                        if (syncBtn.nextSibling !== wrapper) {
                            wrapper.parentElement.insertBefore(syncBtn, wrapper);
                        }
                    }
                }
            }
        });
        observer.observe(document.body, { childList: true, subtree: true });
    };

    // 埋め込みフレームでも動くため、メニューが重複しないよう最上位のページでだけ登録する
    if (window.top === window.self) registerSettingsMenu();

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSyncUI);
    } else {
        initSyncUI();
    }
})();

// ==========================================
// 🤖 Notion AI マクロボタン群拡張モジュール (w / - / hid)
// ==========================================
(function () {
    'use strict';

    const logger = {
        log: (msg) => console.log(`%c[Macro] %c${msg}`, 'color: #2383e2; font-weight: bold;', 'color: inherit;'),
        warn: (msg) => console.warn(`%c[Macro] %c⚠️ ${msg}`, 'color: #d93025; font-weight: bold;', 'color: inherit;')
    };

    const sleep = (ms) => new Promise(r => setTimeout(r, ms));

    const realClick = (el) => {
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const opts = {
            bubbles: true,
            cancelable: true,
            clientX: rect.left + rect.width / 2,
            clientY: rect.top + rect.height / 2,
            button: 0,
            buttons: 1
        };
        el.dispatchEvent(new PointerEvent('pointerdown', opts));
        el.dispatchEvent(new MouseEvent('mousedown', opts));
        el.dispatchEvent(new PointerEvent('pointerup', opts));
        el.dispatchEvent(new MouseEvent('mouseup', opts));
        el.dispatchEvent(new MouseEvent('click', opts));
    };

    const isElementVisibleAndInteractive = (el) => {
        if (!el || !el.isConnected) return false;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return false;
        const elStyle = window.getComputedStyle(el);
        if (elStyle.pointerEvents === 'none') return false;

        let curr = el;
        while (curr && curr !== document.body && curr !== document.documentElement) {
            if (curr.getAttribute('aria-hidden') === 'true') return false;
            const style = window.getComputedStyle(curr);
            if (
                style.display === 'none' ||
                style.visibility === 'hidden' ||
                parseFloat(style.opacity) === 0
            ) {
                return false;
            }
            if (
                (curr.getAttribute('role') === 'dialog' || curr.getAttribute('role') === 'menu') &&
                curr.parentElement
            ) {
                const pStyle = window.getComputedStyle(curr.parentElement);
                if (pStyle.pointerEvents === 'none' || parseFloat(pStyle.opacity) === 0 || pStyle.display === 'none') {
                    return false;
                }
            }
            curr = curr.parentElement;
        }
        return true;
    };

    const PLUS_BTN_SELECTOR =
        '[role="button"][aria-label="ファイルとオプションを追加"], ' +
        '[role="button"][aria-label="Add files and options"], ' +
        '[data-testid="unified-chat-plus-menu-button"]';

    const getPlusBtn = () => {
        const bar = document.getElementById('notion-ai-macro-bar');
        if (bar && bar.parentElement) {
            const scoped = Array.from(bar.parentElement.querySelectorAll(PLUS_BTN_SELECTOR))
                .find(isElementVisibleAndInteractive);
            if (scoped) return scoped;
        }
        const candidates = Array.from(document.querySelectorAll(PLUS_BTN_SELECTOR));
        return candidates.find(isElementVisibleAndInteractive) || null;
    };

    const getModelBtn = () => {
        const btns = Array.from(document.querySelectorAll('[data-testid="agent-chat-model-button"], [data-testid="unified-chat-model-button"]'));
        return btns.find(btn => btn.getClientRects().length > 0) || null;
    };

    const getWebBrowserMenuItem = () => {
        const byId = document.getElementById('agent-chat-plus-menu-web-browser');
        if (byId && isElementVisibleAndInteractive(byId)) return byId;

        const items = Array.from(document.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"]'))
            .filter(isElementVisibleAndInteractive);
        return items.find(el => {
            const t = (el.textContent || '').trim();
            return t.includes('Webブラウザ') || t.includes('Web Browser') || t.includes('Web browser');
        }) || null;
    };

    const getWebBrowserStateFromItem = (webItem) => {
        if (!webItem) return null;
        const toggle = webItem.querySelector('input[role="switch"], input[type="checkbox"], [role="switch"]');
        if (toggle) {
            if (typeof toggle.checked === 'boolean') return toggle.checked;
            if (toggle.getAttribute('aria-checked') !== null) return toggle.getAttribute('aria-checked') === 'true';
        }
        if (webItem.getAttribute('aria-checked') !== null) {
            return webItem.getAttribute('aria-checked') === 'true';
        }
        return false;
    };

    const findConfirmWebBrowserBtn = () => {
        const candidates = Array.from(document.querySelectorAll('[role="button"], button'));
        return candidates.find(b => {
            if (!isElementVisibleAndInteractive(b)) return false;
            const t = (b.textContent || '').trim();
            return (
                t === 'Webブラウザをオンにする' ||
                t === 'Turn on web browser' ||
                t.includes('Webブラウザをオンにする') ||
                t.includes('Turn on web browser')
            );
        }) || null;
    };

    const closePlusMenu = async () => {
        const plusBtn = getPlusBtn();
        if (!plusBtn || plusBtn.getAttribute('aria-expanded') !== 'true') return;

        const activeEl = document.activeElement || plusBtn || document.body;
        activeEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
        await sleep(200);

        if (plusBtn.getAttribute('aria-expanded') === 'true') {
            realClick(plusBtn);
            await sleep(150);
        }
    };

    let isMacroRunning = false;

    // wボタン (desiredState = true) / -ボタン (desiredState = false) の実行関数
    const setWebBrowserState = async (desiredState) => {
        if (isMacroRunning) return;
        isMacroRunning = true;
        logger.log(`▶️ Webブラウザ切替開始 -> ${desiredState ? 'ON (w)' : 'OFF (-)'}`);

        try {
            const plusBtn = getPlusBtn();
            if (!plusBtn) {
                logger.warn('左下のプラスボタンが見つかりません。');
                return;
            }

            // 1. 左下のプラスボタンを押してメニューを開く
            if (plusBtn.getAttribute('aria-expanded') !== 'true' || !getWebBrowserMenuItem()) {
                realClick(plusBtn);
                for (let i = 0; i < 12; i++) {
                    await sleep(80);
                    if (getWebBrowserMenuItem()) break;
                    if (i === 4 && !getWebBrowserMenuItem()) {
                        plusBtn.click();
                    }
                }
            }

            // 2. 「Webブラウザ」項目とトグルスイッチを取得
            const webItem = getWebBrowserMenuItem();
            if (!webItem) {
                logger.warn('メニュー内に「Webブラウザ」項目が見つかりません。');
                await closePlusMenu();
                return;
            }

            const toggle = webItem.querySelector('input[role="switch"], input[type="checkbox"], [role="switch"]');
            if (webItem.getAttribute('aria-disabled') === 'true' || (toggle && toggle.disabled)) {
                logger.warn('Webブラウザのトグルが現在無効化(disabled)されています（AI応答中またはモデル制限）。');
                await closePlusMenu();
                return;
            }
            const currentState = getWebBrowserStateFromItem(webItem);

            if (currentState !== desiredState) {
                if (toggle && typeof toggle.click === 'function') {
                    toggle.click();
                } else {
                    realClick(webItem);
                }

                // 3. オンにする場合、確認ダイアログの「Webブラウザをオンにする」ボタンを自動で押す
                if (desiredState === true) {
                    let confirmed = false;
                    for (let i = 0; i < 20; i++) {
                        await sleep(100);
                        const confirmBtn = findConfirmWebBrowserBtn();
                        if (confirmBtn) {
                            logger.log('確認ダイアログの「Webブラウザをオンにする」を自動クリックします。');
                            realClick(confirmBtn);
                            await sleep(150);
                            if (isElementVisibleAndInteractive(confirmBtn)) {
                                confirmBtn.click();
                                await sleep(150);
                            }
                            confirmed = true;
                            break;
                        }
                        if (i === 4 && getWebBrowserStateFromItem(webItem) !== true) {
                            realClick(toggle || webItem);
                        }
                    }
                    if (!confirmed) {
                        logger.log('確認ダイアログが表示されなかったか、既にオンになっています。');
                    }
                    await sleep(200);
                } else {
                    await sleep(180);
                    if (getWebBrowserStateFromItem(webItem) !== false) {
                        realClick(toggle || webItem);
                        await sleep(180);
                    }
                }
            } else {
                logger.log(`Webブラウザは既に ${desiredState ? 'ON' : 'OFF'} です。`);
            }

            // 4. メニューを閉じる
            await closePlusMenu();
        } catch (e) {
            logger.warn(`エラー: ${e.message}`);
        } finally {
            isMacroRunning = false;
            logger.log(`⏹️ Webブラウザ切替完了`);
        }
    };

    // --- UI構築と自動マウント ---
    const createBtn = (text, onClick) => {
        const btn = document.createElement('div');
        btn.textContent = text;
        btn.style.cssText = `
            color: var(--c-texSec); font-size: 14px; line-height: 20px; font-weight: 500;
            background: transparent; border-radius: 50px; height: 28px;
            display: flex; align-items: center; justify-content: center;
            cursor: pointer; padding-inline: 12px; transition: background 0.1s, transform 0.1s;
            user-select: none; pointer-events: auto;
        `;
        btn.addEventListener('mouseenter', () => btn.style.background = 'var(--ca-bacTerTra)');
        btn.addEventListener('mouseleave', () => btn.style.background = 'transparent');
        btn.addEventListener('mousedown', () => btn.style.transform = 'scale(0.95)');
        btn.addEventListener('mouseup', () => btn.style.transform = 'scale(1)');

        btn.addEventListener('click', (e) => {
            e.preventDefault(); e.stopPropagation();
            if (!isMacroRunning) onClick();
        });
        return btn;
    };

    const findControlsRow = (modelBtn) => {
        if (!modelBtn) return null;
        const byContainerType = modelBtn.closest('[style*="container-type: inline-size"]');
        if (byContainerType) return byContainerType;

        let curr = modelBtn.parentElement;
        while (curr && curr !== document.body) {
            if (
                curr.querySelector('[data-testid="agent-chat-send-button"]') ||
                curr.querySelector('[aria-label="ファイルとオプションを追加"]') ||
                curr.querySelector('[aria-label="Add files and options"]') ||
                curr.querySelector('[data-testid="unified-chat-plus-menu-button"]')
            ) {
                return curr;
            }
            curr = curr.parentElement;
        }
        return null;
    };

    const renderMacroUI = () => {
        let bar = document.getElementById('notion-ai-macro-bar');

        const modelBtn = getModelBtn();
        if (!modelBtn) {
            if (bar) bar.remove();
            return;
        }

        const controlsRow = findControlsRow(modelBtn);
        if (!controlsRow || !controlsRow.parentElement || controlsRow === document.body) return;

        if (bar) {
            if (bar.nextSibling !== controlsRow) {
                controlsRow.parentElement.insertBefore(bar, controlsRow);
            }
            return;
        }

        bar = document.createElement('div');
        bar.id = 'notion-ai-macro-bar';

        bar.style.cssText = `
            display: flex; gap: 4px; padding: 4px 10px 2px 10px;
            align-items: center; justify-content: flex-start; flex-wrap: wrap;
            position: relative; z-index: 100; pointer-events: auto; width: 100%;
        `;

        bar.appendChild(createBtn('w', () => setWebBrowserState(true)));
        bar.appendChild(createBtn('-', () => setWebBrowserState(false)));

        const isHidOnInit = localStorage.getItem('notion_ai_macro_hid') === '1';
        const hidBtn = createBtn('hid', () => {
            const currentlyOn = localStorage.getItem('notion_ai_macro_hid') === '1';
            const newState = currentlyOn ? '0' : '1';
            localStorage.setItem('notion_ai_macro_hid', newState);
            hidBtn.style.color = newState === '1' ? '#ff4444' : 'var(--c-texSec)';
            if (window.__macroUpdateDOMVisibility) window.__macroUpdateDOMVisibility();
        });
        hidBtn.style.color = isHidOnInit ? '#ff4444' : 'var(--c-texSec)';
        bar.appendChild(hidBtn);

        controlsRow.parentElement.insertBefore(bar, controlsRow);
    };

    const initMacroUI = () => {
        const macroObserver = new MutationObserver(() => {
            renderMacroUI();
        });
        macroObserver.observe(document.body, { childList: true, subtree: true });
        renderMacroUI();
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMacroUI);
    } else {
        initMacroUI();
    }
})();