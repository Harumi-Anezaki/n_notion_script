// ==UserScript==
// @name         n_notion_script
// @namespace    http://tampermonkey.net/
// @version      7.1.1
// @description  Notion の AI チャット保存、PDF 印刷、目次、ツリー線などをまとめたスクリプト
// @match        https://aif.notion.so/*
// @match        https://app.notion.com/*
// @match        https://app.notion.com/agent/*
// @match        https://www.notion.so/*
// @match        https://www.notion.so/agent/*
// @grant        GM_addStyle
// @grant        GM_deleteValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      api.notion.com
// @run-at       document-start
// ==/UserScript==

// このファイルは build.js が作る。直す時は src/ のファイルを直し、node build.js を実行する。

const FEATURES = [
    {"id":"macro_notionAI","name":"AI チャットの保存とマクロ","note":"Sync・w・-・hid のボタン","matches":["https://app.notion.com/*","https://aif.notion.so/*","https://www.notion.so/*"],"runAt":"document-start"},
    {"id":"printing","name":"PDF 印刷","note":"Tampermonkey のメニューから印刷","matches":["https://app.notion.com/*"],"runAt":"document-idle"},
    {"id":"table_of_contents","name":"目次","note":"Ctrl + ] で表示と非表示","matches":["https://app.notion.com/*"],"runAt":"document-idle"},
    {"id":"tree","name":"ツリー線","note":"リストの親子を線で結ぶ","matches":["https://app.notion.com/*"],"runAt":"document-start"},
    {"id":"sidebar","name":"サイドバーのプレビュー防止","note":"閉じたサイドバーを、カーソルで出さない","matches":["https://app.notion.com/*"],"runAt":"document-idle"},
    {"id":"Hide_Element","name":"使わない項目の非表示","note":"ホーム、マーケットプレイスなど","matches":["https://app.notion.com/*"],"runAt":"document-body"},
    {"id":"toggle","name":"トグルの一括開閉","note":"Alt + A で開く、Alt + S で閉じる","matches":["https://app.notion.com/*","https://www.notion.so/*"],"runAt":"document-idle"},
    {"id":"Scheduled_Execution_of_AI_Agents","name":"エージェントの定期実行","note":"オフにすると、実行中のループも止まる","resetWhenOff":["AUTO_LOOP_IS_RUNNING"],"matches":["https://app.notion.com/agent/*","https://www.notion.so/agent/*"],"runAt":"document-idle"}
];

// script.user.js の先頭に入る共通の処理。build.js が、この前に機能の一覧（FEATURES）を書き出す。

// ==========================================
// 💾 機能のオン・オフの保存
// ==========================================
// オフにした機能だけを記録する。後から足した機能は、最初からオンになる
const featureOffKey = (id) => `feature_off_${id}`;
const isFeatureOn = (id) => !GM_getValue(featureOffKey(id), false);

function setFeatureOn({ id, resetWhenOff = [] }, on) {
    if (on) {
        GM_deleteValue(featureOffKey(id));
        return;
    }
    GM_setValue(featureOffKey(id), true);
    resetWhenOff.forEach((key) => GM_deleteValue(key));
}

// ==========================================
// ▶️ 機能の起動
// ==========================================
function runFeature(id, start) {
    const { matches, runAt } = FEATURES.find((feature) => feature.id === id);
    const isTarget = matches.some((pattern) => {
        const source = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
        return new RegExp(`^${source}$`).test(location.href);
    });
    if (!isTarget || !isFeatureOn(id)) return;

    // 1 つの機能のエラーで、ほかの機能まで止めない
    const run = () => {
        try {
            start();
        } catch (error) {
            console.error(`[n_notion_script] ${id} を開始できませんでした`, error);
        }
    };

    if (runAt === 'document-start' || (runAt === 'document-body' && document.body)) {
        run();
    } else if (runAt === 'document-body') {
        new MutationObserver((mutations, observer) => {
            if (!document.body) return;
            observer.disconnect();
            run();
        }).observe(document, { childList: true, subtree: true });
    } else if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', run, { once: true });
    } else {
        run();
    }
}

// ==========================================
// 🎨 オン・オフの設定画面
// ==========================================
const SETTINGS_HOST_ID = 'n-notion-script-settings';
const SETTINGS_CSS = `
    dialog {
        --text: #37352f; --sub: #6b6a66; --back: #ffffff; --line: rgba(55, 53, 47, 0.12); --off: #c4c3bf;
        box-sizing: border-box; width: 400px; max-width: calc(100vw - 32px); max-height: calc(100vh - 32px);
        padding: 20px; overflow-y: auto; border: 1px solid var(--line); border-radius: 12px;
        background: var(--back); color: var(--text); font: 14px/1.5 -apple-system, "Segoe UI", "Hiragino Sans", Meiryo, sans-serif;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.2);
    }
    dialog.dark { --text: #e6e6e4; --sub: #a3a29e; --back: #252525; --line: rgba(255, 255, 255, 0.14); --off: #5f5e5b; }
    dialog::backdrop { background: rgba(0, 0, 0, 0.4); }
    h2 { margin: 0 0 8px; font-size: 16px; font-weight: 600; }
    label { display: flex; align-items: center; gap: 12px; padding: 7px 0; cursor: pointer; }
    label > span { flex: 1; }
    small { display: block; color: var(--sub); font-size: 12px; }
    input {
        appearance: none; flex: none; position: relative; width: 34px; height: 20px; margin: 0;
        border-radius: 50px; background: var(--off); cursor: pointer; transition: background 0.15s;
    }
    input::after {
        content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px;
        border-radius: 50%; background: #ffffff; transition: transform 0.15s;
    }
    input:checked { background: #2383e2; }
    input:checked::after { transform: translateX(14px); }
    input:focus-visible, button:focus-visible { outline: 2px solid #2383e2; outline-offset: 2px; }
    p { margin: 10px 0 12px; padding-top: 12px; border-top: 1px solid var(--line); color: var(--sub); font-size: 12px; }
    footer { display: flex; justify-content: flex-end; gap: 8px; }
    button {
        height: 28px; padding: 0 14px; border: 1px solid var(--line); border-radius: 50px;
        background: transparent; color: inherit; font: inherit; font-weight: 500; cursor: pointer;
    }
    button.primary { border-color: #2383e2; background: #2383e2; color: #ffffff; }
`;

function createElement(tag, props = {}, children = []) {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children);
    return element;
}

function createFeatureRow(feature) {
    const input = createElement('input', { type: 'checkbox', checked: isFeatureOn(feature.id) });
    input.setAttribute('role', 'switch');
    input.addEventListener('change', () => setFeatureOn(feature, input.checked));
    const text = createElement('span', {}, [feature.name, createElement('small', { textContent: feature.note })]);
    return createElement('label', {}, [text, input]);
}

function openFeatureSettings() {
    document.getElementById(SETTINGS_HOST_ID)?.remove();

    // Notion の CSS と混ざらないように、Shadow DOM の中に作る
    const host = createElement('div', { id: SETTINGS_HOST_ID });
    const closeButton = createElement('button', { type: 'button', textContent: '閉じる' });
    const reloadButton = createElement('button', { type: 'button', textContent: '再読み込み', className: 'primary' });
    const dialog = createElement('dialog', { className: document.body.classList.contains('dark') ? 'dark' : '' }, [
        createElement('h2', { textContent: '機能のオン・オフ' }),
        ...FEATURES.map(createFeatureRow),
        createElement('p', { textContent: '切り替えは、ページを再読み込みすると反映されます。' }),
        createElement('footer', {}, [closeButton, reloadButton])
    ]);
    dialog.setAttribute('aria-label', '機能のオン・オフ');

    closeButton.addEventListener('click', () => dialog.close());
    reloadButton.addEventListener('click', () => location.reload());
    dialog.addEventListener('close', () => host.remove());
    host.addEventListener('keydown', (event) => event.stopPropagation()); // Notion のショートカットを動かさない

    host.attachShadow({ mode: 'closed' }).append(createElement('style', { textContent: SETTINGS_CSS }), dialog);
    document.body.appendChild(host);
    dialog.showModal();
}

// 埋め込みフレームでの重複を避けるため、最上位のページでだけ登録する
if (window.top === window.self) GM_registerMenuCommand('⚙️ 機能のオン・オフ', openFeatureSettings);

// ==========================================
// 🧩 src/Hide_Element.user.js
// ==========================================
runFeature("Hide_Element", () => {
(function() {
    'use strict';

    /**
     * 指定された要素を非表示にするメインの関数
     */
    const hideElements = () => {

        // --- サイドバー等の要素 (①〜⑤) ---

        // ① Notion AIアップグレードの案内
        document.querySelectorAll('div').forEach(div => {
            const text = div.innerText;
            if (text.includes('Notion AI') && text.includes('無料の応答を使い切りました')) {
                // 要素全体を囲むコンテナを探して非表示にする
                const container = div.closest('div[style*="background: transparent; margin: 8px;"]');
                if (container && container.style.display !== 'none') {
                    container.style.display = 'none';
                }
            }
        });

        // ② ホーム
        document.querySelectorAll('a').forEach(el => {
            // 'home'クラスを持つSVGアイコンがあり、テキストが「ホーム」で始まるものを対象
            if (el.querySelector('svg.home') && el.innerText.trim().startsWith('ホーム')) {
                if (el.style.display !== 'none') el.style.display = 'none';
            }
        });

        // ③ Notion AI (サイドバー)
        document.querySelectorAll('a[data-testid="sidebar-ai-button"]').forEach(el => {
            if (el.style.display !== 'none') el.style.display = 'none';
        });

        // ④ 下部ツールバー（Notionカレンダー、メール、変更履歴、ヘルプなど）
        document.querySelectorAll('svg.calendarDate25').forEach(el => {
            // カレンダーアイコンを起点に、ツールバー全体を囲む親要素を探して非表示にする
            const toolbar = el.closest('div[style*="padding: 10px 12px;"]');
            if (toolbar && toolbar.style.display !== 'none') {
                toolbar.style.display = 'none';
            }
        });

        // ⑤ マーケットプレイス
        document.querySelectorAll('div[role="button"]').forEach(el => {
            // 'templates'クラスを持つSVGアイコンがあり、テキストが「マーケットプレイス」で始まるものを対象
            if (el.querySelector('svg.templates') && el.innerText.trim().startsWith('マーケットプレイス')) {
                if (el.style.display !== 'none') el.style.display = 'none';
            }
        });
        
        // ⑥ ミーティング (追加)
        document.querySelectorAll('a[href="/meet"]').forEach(el => {
            if (el.style.display !== 'none') el.style.display = 'none';
        });
        
        // 右下のNotion AIフローティングボタン
        document.querySelectorAll('.notion-assistant-corner-origin-container').forEach(el => {
            if (el.style.display !== 'none') {
                el.style.display = 'none';
            }
        });


        // --- モーダル(⑭)内の要素 (⑥〜⑫) ---

        // モーダル（右上の「...」メニュー）が表示されているか確認
        const modal = document.querySelector('div[role="dialog"][style*="width: 256px"]');
        if (modal) {

            // ⑥ フォント選択 (デフォルト, Serif, Mono)
            const fontDefault = Array.from(modal.querySelectorAll('div[role="option"]')).find(el => el.innerText.includes('デフォルト'));
            if (fontDefault) {
                // 3つのフォント選択肢を囲む親コンテナを探す
                const fontContainer = fontDefault.closest('div[style*="display: flex; justify-content: space-between;"]');
                if (fontContainer && fontContainer.innerText.includes('Serif') && fontContainer.innerText.includes('Mono')) {
                    // さらにその親要素（paddingを持つコンテナ）を非表示にする
                    if (fontContainer.parentElement && fontContainer.parentElement.style.display !== 'none') {
                        fontContainer.parentElement.style.display = 'none';
                    }
                }
            }

            // ⑦ 複製
            modal.querySelectorAll('div[role="option"]').forEach(el => {
                if (el.querySelector('svg.duplicate') && el.innerText.includes('複製')) {
                    if (el.style.display !== 'none') el.style.display = 'none';
                }
            });

            // ⑧ 別ページへ移動
            modal.querySelectorAll('div[role="option"]').forEach(el => {
                if (el.querySelector('svg.arrowTurnUpRight') && el.innerText.includes('別ページへ移動')) {
                    if (el.style.display !== 'none') el.style.display = 'none';
                }
            });

            // ⑨ 翻訳
            modal.querySelectorAll('div[role="option"]').forEach(el => {
                if (el.querySelector('svg.textTranslate') && el.innerText.includes('翻訳')) {
                    // 区切り線を含む親コンテナごと非表示にする
                    const container = el.closest('div[style*="margin-top: 1px"]');
                    if (container && container.style.display !== 'none') {
                        container.style.display = 'none';
                    }
                }
            });

            // ⑩ 更新一覧・アナリティクス
            modal.querySelectorAll('div[role="option"]').forEach(el => {
                if (el.querySelector('svg.clock') && el.innerText.includes('更新一覧・アナリティクス')) {
                    if (el.style.display !== 'none') el.style.display = 'none';
                }
            });

            // ⑪ 通知設定
            modal.querySelectorAll('div[role="option"]').forEach(el => {
                if (el.querySelector('svg.bell') && el.innerText.includes('通知設定')) {
                    // 区切り線を含む親コンテナごと非表示にする
                    const container = el.closest('div[style*="margin-top: 1px"]');
                    if (container && container.style.display !== 'none') {
                        container.style.display = 'none';
                    }
                }
            });

            // ⑫ Windowsアプリで開く
            modal.querySelectorAll('div[role="option"]').forEach(el => {
                if (el.querySelector('svg.notion') && el.innerText.includes('Windowsアプリで開く')) {
                    // 区切り線を含む親コンテナごと非表示にする
                    const container = el.closest('div[style*="margin-top: 1px"]');
                    if (container && container.style.display !== 'none') {
                        container.style.display = 'none';
                    }
                }
            });
        }
    };

    // Notionはページ遷移や操作で動的にDOMを書き換えるため、
    // MutationObserverを使ってページの変更を常に監視し、要素を非表示にし続ける
    const observer = new MutationObserver(hideElements);

    // body要素が読み込まれたら監視を開始
    const startObserver = () => {
        if (document.body) {
            observer.observe(document.body, {
                childList: true, // 子要素の追加・削除を監視
                subtree: true    // すべての子孫要素を監視
            });
            // ページ読み込み時に一度実行
            hideElements();
        } else {
            // bodyがまだ利用できない場合は少し待って再試行
            setTimeout(startObserver, 100);
        }
    };

    startObserver();

})();
});

// ==========================================
// 🧩 src/Scheduled_Execution_of_AI_Agents.user.js
// ==========================================
runFeature("Scheduled_Execution_of_AI_Agents", () => {
(function() {
    'use strict';

    // =========================================================
    // ⚙️ ユーザー設定
    // =========================================================

    const MIN_WAIT_TIME_MS = 30000; // 待機時間の最小値（ミリ秒）
    const MAX_WAIT_TIME_MS = 40000; // 待機時間の最大値（ミリ秒）

    // 🧹 メモリ解放設定：何回ループしたらページをリロードするか（ランダム範囲）
    const MIN_RELOAD_LOOPS = 5;  // 最小 5回
    const MAX_RELOAD_LOOPS = 10; // 最大 10回

    // =========================================================

    const STATE_KEY = 'AUTO_LOOP_IS_RUNNING';
    const LOOP_COUNT_KEY = 'AUTO_LOOP_CURRENT_COUNT';
    const TARGET_COUNT_KEY = 'AUTO_LOOP_TARGET_COUNT'; // 今回のリロード目標回数を保存するキー
    const STYLE_ID = 'notion-agent-hide-history-style';

    const getRandomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    // ---------------------------------------------------------
    // 👁️ 履歴要素を非表示にする機能（描画負荷の軽減）
    // ---------------------------------------------------------
    function toggleHistoryVisibility(hide) {
        let styleEl = document.getElementById(STYLE_ID);
        
        if (hide) {
            if (!styleEl) {
                styleEl = document.createElement('style');
                styleEl.id = STYLE_ID;
                styleEl.innerHTML = `
                    /* チャット履歴、テーブル履歴、さらに表示ボタンを非表示 */
                    div[role="button"]:has(svg.chatBubbleSmall),
                    div[role="button"]:has(svg.viewTableSmall),
                    div[role="button"]:has(svg.ellipsisFill) {
                        display: none !important;
                    }
                `;
                document.head.appendChild(styleEl);
                console.log("[AutoLoop] 履歴要素を非表示にしました（描画負荷軽減）");
            }
        } else {
            if (styleEl) {
                styleEl.remove();
                console.log("[AutoLoop] 履歴要素の非表示を解除しました");
            }
        }
    }

    // ---------------------------------------------------------
    // ⌨️ 入力・クリック操作
    // ---------------------------------------------------------
    function insertTextToContentEditable(element, text) {
        element.focus();
        document.execCommand('insertText', false, text);
        element.dispatchEvent(new Event('input', { bubbles: true }));
    }

    async function performSequence() {
        console.log("[AutoLoop] シーケンス開始");

        // 1. テキストボックスを見つけて「実行して」と入力
        const inputBox = document.querySelector('div[contenteditable="true"][role="textbox"]');
        if (inputBox) {
            insertTextToContentEditable(inputBox, '実行して');
            await sleep(1000);
        } else {
            console.warn("[AutoLoop] 入力ボックスが見つかりません。");
            return false;
        }

        // 2. 送信ボタンを押す
        const sendBtn = document.querySelector('div[data-testid="agent-send-message-button"]:not([aria-disabled="true"])');
        if (sendBtn) {
            sendBtn.click();
            await sleep(3000);
        } else {
            console.warn("[AutoLoop] 送信ボタンが無効または見つかりません");
            return false;
        }

        // 3. 固有クラスを持つボタンをクリック
        const targetClasses = ['x1fgtraw', 'xmzvs34', 'xf159sx'];
        const allButtons = document.querySelectorAll('div[role="button"]');
        let targetBtn = null;

        for (let btn of allButtons) {
            if (targetClasses.every(cls => btn.classList.contains(cls))) {
                targetBtn = btn;
                break;
            }
        }

        if (targetBtn) {
            targetBtn.click();
            console.log("[AutoLoop] 手順3のボタンをクリックしました");
            return true;
        } else {
            console.warn("[AutoLoop] 手順3のボタンが見つかりません");
            return false;
        }
    }

    // ---------------------------------------------------------
    // 🔄 メインループ
    // ---------------------------------------------------------
    async function startLoop() {
        if (!GM_getValue(STATE_KEY, false)) return;

        console.log("[AutoLoop] ループ稼働中...");
        toggleHistoryVisibility(true); // ループ中は履歴を隠す

        // 目標回数が未設定の場合（初回起動時など）はランダムに設定する
        if (!GM_getValue(TARGET_COUNT_KEY)) {
            GM_setValue(TARGET_COUNT_KEY, getRandomInt(MIN_RELOAD_LOOPS, MAX_RELOAD_LOOPS));
        }

        while (GM_getValue(STATE_KEY, false)) {
            let currentCount = GM_getValue(LOOP_COUNT_KEY, 0);
            let targetCount = GM_getValue(TARGET_COUNT_KEY, 10);

            // 🧹 メモリ解放のための定期リロード判定
            if (currentCount >= targetCount) {
                console.log(`[AutoLoop] 実行回数が目標の ${targetCount} 回に達しました。メモリ解放のためページをリロードします...`);
                
                // 次回用の目標回数を新しくランダムに決定して保存
                const nextTarget = getRandomInt(MIN_RELOAD_LOOPS, MAX_RELOAD_LOOPS);
                GM_setValue(TARGET_COUNT_KEY, nextTarget);
                GM_setValue(LOOP_COUNT_KEY, 0); // カウントリセット
                
                await sleep(2000);
                location.reload(); // ページリロード（リロード後に自動再開されます）
                return; // 現在のループを終了
            }

            const success = await performSequence();

            if (success) {
                currentCount++;
                GM_setValue(LOOP_COUNT_KEY, currentCount);
                console.log(`[AutoLoop] 現在の実行回数: ${currentCount} / ${targetCount} (目標)`);
            }

            const waitTime = getRandomInt(MIN_WAIT_TIME_MS, MAX_WAIT_TIME_MS);
            console.log(`[AutoLoop] 次の実行まで ${waitTime / 1000} 秒待機します...`);
            await sleep(waitTime);
        }

        // ループを抜けた（停止された）場合は非表示を解除
        toggleHistoryVisibility(false);
    }

    // ---------------------------------------------------------
    // 🎛️ メニューコマンドと初期化
    // ---------------------------------------------------------
    GM_registerMenuCommand("▶️ 自動ループを開始", () => {
        if (!GM_getValue(STATE_KEY, false)) {
            GM_setValue(STATE_KEY, true);
            GM_setValue(LOOP_COUNT_KEY, 0); // 開始時にカウントリセット
            
            // 開始時に今回の目標リロード回数を決定
            const target = getRandomInt(MIN_RELOAD_LOOPS, MAX_RELOAD_LOOPS);
            GM_setValue(TARGET_COUNT_KEY, target);
            
            startLoop();
            alert(`自動ループを開始しました。\n（今回は ${target} 回実行後に自動リロードします）`);
        }
    });

    GM_registerMenuCommand("⏹️ 自動ループを停止", () => {
        GM_setValue(STATE_KEY, false);
        toggleHistoryVisibility(false); // 即座に履歴を表示に戻す
        alert("停止指示を受け付けました。現在の待機終了後に完全に停止します。");
    });

    // ロード時の自動再開
    window.addEventListener('load', () => {
        if (GM_getValue(STATE_KEY, false)) {
            console.log("[AutoLoop] ページロードを検知。5秒後に再開します...");
            // リロード直後も履歴を隠す
            toggleHistoryVisibility(true);
            setTimeout(startLoop, 5000);
        }
    });

})();
});

// ==========================================
// 🧩 src/macro_notionAI.user.js
// ==========================================
runFeature("macro_notionAI", () => {
(function() {
    'use strict';

    // ==========================================
    // 👁️ DOM監視ロジック (描画負荷軽減: hid機能)
    // ==========================================
    window.__macroLastCssText = '';
    window.__macroPauseHidForSync = false;

    const VISIBLE_TURN_COUNT = 2;

    function setHiddenCss(cssText) {
        if (cssText === window.__macroLastCssText) return;
        window.__macroHiddenStylesEl.textContent = cssText;
        window.__macroLastCssText = cssText;
    }

    // 自分の発言から次の発言の手前までを、1つのターンにまとめる
    function groupIntoTurns(elements, isTurnStart) {
        const turns = [];
        for (const el of elements) {
            if (isTurnStart(el)) turns.push([el]);
            else if (turns.length > 0) turns[turns.length - 1].push(el);
        }
        return turns;
    }

    // 最新のターンを残し、それより前を隠すCSSを作る。各ターンの先頭2要素にだけ「hidden」と表示する
    function buildHiddenCss(turns, getSelector, { badgeMargin, badgeOpacity, collapsedExtra }) {
        let cssText = '';
        for (const turn of turns.slice(0, -VISIBLE_TURN_COUNT)) {
            turn.forEach((el, index) => {
                const selector = getSelector(el);
                if (!selector) return;
                cssText += `${selector} > * { display: none !important; } `;
                if (index < 2) {
                    cssText += `${selector}::before { content: "hidden"; display: inline-block; text-align: center; color: #888; font-size: 13px; padding: 6px 16px; margin: ${badgeMargin} 0; background: rgba(128,128,128,${badgeOpacity}); border-radius: 6px; font-style: italic; } `;
                } else {
                    cssText += `${selector} { margin: 0 !important; padding: 0 !important; height: 0 !important; ${collapsedExtra}border: none !important; overflow: hidden !important; } `;
                }
            });
        }
        return cssText;
    }

    // 新UI: [data-agent-service-scroll-anchor] ベース
    function hideOldTurnsInNewUI(anchorRows) {
        const getAnchor = (el) => el.getAttribute('data-agent-service-scroll-anchor') || '';
        const getSelector = (el) => {
            const anchor = getAnchor(el);
            return anchor && `[data-agent-service-scroll-anchor="${anchor.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
        };
        const turns = groupIntoTurns(anchorRows, (el) => getAnchor(el).startsWith('local:'));
        setHiddenCss(buildHiddenCss(turns, getSelector, { badgeMargin: '6px', badgeOpacity: '0.06', collapsedExtra: 'min-height: 0 !important; ' }));
    }

    // すべての発言を含む、いちばん内側の要素を返す
    function findLegacyChatContainer(userSteps) {
        let container = userSteps[0];
        for (let i = 1; i < userSteps.length; i++) {
            let parent = container.parentNode;
            while (parent) {
                if (parent.contains(userSteps[i])) {
                    container = parent;
                    break;
                }
                parent = parent.parentNode;
            }
        }
        return container;
    }

    function getLegacyTopLevelElements(container) {
        const isNested = (el) => {
            let parent = el.parentElement;
            while (parent && parent !== container) {
                if (parent.hasAttribute('data-block-id') || parent.hasAttribute('data-agent-chat-user-step-id')) return true;
                parent = parent.parentElement;
            }
            return false;
        };
        return Array.from(container.querySelectorAll('[data-agent-chat-user-step-id], [data-block-id]')).filter(el => !isNested(el));
    }

    function getLegacySelector(el) {
        for (const name of ['data-agent-chat-user-step-id', 'data-block-id']) {
            if (el.hasAttribute(name)) return `[${name}="${el.getAttribute(name)}"]`;
        }
        if (!el.id) el.id = 'macro-hidden-element-' + Math.random().toString(36).substr(2, 9);
        return '#' + el.id;
    }

    // 旧UIフォールバック: [data-agent-chat-user-step-id] ベース
    function hideOldTurnsInLegacyUI() {
        const userSteps = document.querySelectorAll('[data-agent-chat-user-step-id]');
        if (userSteps.length <= VISIBLE_TURN_COUNT) {
            setHiddenCss('');
            return;
        }
        const container = findLegacyChatContainer(userSteps);
        if (container === document.body || container === document.documentElement) return;

        const isTurnStart = (el) => el.hasAttribute('data-agent-chat-user-step-id') || el.querySelector('[data-agent-chat-user-step-id]');
        const turns = groupIntoTurns(getLegacyTopLevelElements(container), isTurnStart);
        if (turns.length <= VISIBLE_TURN_COUNT) return;
        setHiddenCss(buildHiddenCss(turns, getLegacySelector, { badgeMargin: '8px', badgeOpacity: '0.05', collapsedExtra: '' }));
    }

    function enforceChatLimitDOM() {
        if (!window.__macroHiddenStylesEl) {
            window.__macroHiddenStylesEl = document.createElement('style');
            window.__macroHiddenStylesEl.id = 'notion-macro-hidden-styles';
            (document.head || document.documentElement).appendChild(window.__macroHiddenStylesEl);
        }

        const isHidOn = localStorage.getItem('notion_ai_macro_hid') === '1';
        if (!isHidOn || window.__macroPauseHidForSync) {
            setHiddenCss('');
            return;
        }

        const anchorRows = document.querySelectorAll('[data-agent-service-scroll-anchor]');
        if (anchorRows.length > 0) hideOldTurnsInNewUI(anchorRows);
        else hideOldTurnsInLegacyUI();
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

    function childrenToMarkdown(node) {
        return Array.from(node.childNodes).map(domToMarkdown).join('');
    }

    function isIgnoredNode(node, tag) {
        return (
            tag === 'BUTTON' || tag === 'SVG' || tag === 'STYLE' || tag === 'SCRIPT' ||
            node.getAttribute('role') === 'button' ||
            node.hasAttribute('data-citation-token-block-id') ||
            (node.getAttribute('aria-label') || '').startsWith('Citation:') ||
            node.classList.contains('pseudoBefore') || node.classList.contains('notion-list-item-box-left')
        );
    }

    // 数式の要素でなければ null を返す
    function equationToMarkdown(node) {
        const hasClass = (...names) => names.some(name => node.classList.contains(name));
        const isBlock = hasClass('katex-display', 'notion-equation-block');
        const isInline = hasClass('notion-text-equation-token', 'katex');
        if (!isBlock && !isInline) return null;

        const annotation = node.querySelector('annotation[encoding="application/x-tex"]');
        const tex = annotation ? annotation.textContent.trim() : "";
        if (isBlock && tex) return `\n$$\n${tex}\n$$\n`;
        if (isInline) return tex ? INLINE_EQUATION_MARK + tex + INLINE_EQUATION_MARK : "";
        return null;
    }

    function codeBlockToMarkdown(node) {
        const codeEl = node.querySelector('code') || node;
        const codeText = codeEl.textContent.replace(/\n$/, "");
        const langMatch = codeEl.className.match(/language-([a-zA-Z0-9_+-]+)/);
        const lang = langMatch ? langMatch[1].toLowerCase() : 'plain text';
        return `\n\`\`\`${lang}\n${codeText}\n\`\`\`\n\n`;
    }

    function tableToMarkdown(node) {
        let mdTable = "\n";
        node.querySelectorAll('tr').forEach((row, i) => {
            const cells = Array.from(row.querySelectorAll('th, td'));
            const mdCells = cells.map(cell => {
                const cellMd = childrenToMarkdown(cell)
                    .replace(/\|/g, '\\|')
                    .replace(/\n+/g, '<br>')
                    .trim();
                return ` ${cellMd || ' '} |`;
            });
            mdTable += "|" + mdCells.join('') + "\n";
            if (i === 0 && cells.length > 0) {
                mdTable += "|" + cells.map(() => " --- ").join("|") + "|\n";
            }
        });
        return mdTable + "\n";
    }

    // リスト項目の字下げと行頭の記号を、親のリストの数と種類から決める
    function getListItemPrefix(node) {
        let depth = -1;
        let isOrdered = false;
        let curr = node.parentElement;
        while (curr && curr !== document.body && !curr.hasAttribute('data-agent-service-scroll-anchor')) {
            const tag = curr.tagName.toUpperCase();
            if (tag === 'UL' || tag === 'OL') {
                depth++;
                if (depth === 0) isOrdered = (tag === 'OL');
            }
            curr = curr.parentElement;
        }
        return { indent: "  ".repeat(Math.max(0, depth)), bullet: isOrdered ? "1. " : "- " };
    }

    function listItemToMarkdown(node) {
        const { indent, bullet } = getListItemPrefix(node);
        if (Array.from(node.querySelectorAll('pre')).some(pre => pre.closest('li') === node)) {
            return listItemWithCodeToMarkdown(node, indent, bullet);
        }

        let inlineText = "";
        let nestedText = "";
        node.childNodes.forEach(child => {
            const tag = child.tagName ? child.tagName.toUpperCase() : '';
            if (tag === 'UL' || tag === 'OL') nestedText += domToMarkdown(child);
            else inlineText += domToMarkdown(child);
        });
        return `${indent}${bullet}${inlineText.replace(/\n+/g, ' ').trim()}\n${nestedText.replace(/^\n+/, '')}`;
    }

    function linkToMarkdown(node) {
        const mentionTitle = node.querySelector('.notion-page-mention-token__title');
        const label = mentionTitle ? mentionTitle.textContent.trim() : childrenToMarkdown(node).trim();
        const href = node.getAttribute('href');
        return href ? `[${label || 'link'}](${href})` : label;
    }

    // 太字・斜体・取消線の記号。装飾がなければ空文字
    function getDecorationMark(node, tag) {
        const style = node.style || {};
        if (tag === 'B' || tag === 'STRONG' || style.fontWeight === "600" || style.fontWeight === "bold") return "**";
        if (tag === 'I' || tag === 'EM' || style.fontStyle === "italic") return "*";
        if (tag === 'S' || tag === 'DEL' || style.textDecoration === "line-through") return "~~";
        return "";
    }

    function domToMarkdown(node) {
        if (!node) return "";
        if (node.nodeType === Node.TEXT_NODE) return node.textContent.replace(/\$/g, LITERAL_DOLLAR_MARK);
        if (node.nodeType !== Node.ELEMENT_NODE) return "";

        const tag = node.tagName.toUpperCase();
        if (isIgnoredNode(node, tag)) return "";
        if (tag === 'IMG') return node.classList.contains('notion-emoji') ? node.getAttribute('alt') || "" : "";

        const equation = equationToMarkdown(node);
        if (equation !== null) return equation;

        if (tag === 'PRE') return codeBlockToMarkdown(node);
        if (tag === 'TABLE') return tableToMarkdown(node);
        if (tag === 'LI') return listItemToMarkdown(node);
        if (tag === 'UL' || tag === 'OL') return `\n${childrenToMarkdown(node)}\n`;
        if (/^H[1-6]$/.test(tag)) {
            const level = Math.min(4, Number(tag[1]));
            const inner = childrenToMarkdown(node).replace(/\n+/g, ' ').trim();
            return inner ? `\n${'#'.repeat(level)} ${inner}\n\n` : "";
        }
        if (tag === 'BLOCKQUOTE') {
            const inner = childrenToMarkdown(node).trim();
            return inner ? `\n> ${inner.replace(/\n/g, '\n> ')}\n\n` : "";
        }
        if (tag === 'HR') return "\n---\n\n";
        if (tag === 'BR') return "\n";
        if (tag === 'P') {
            const inner = childrenToMarkdown(node).trim();
            if (!inner) return "";
            return node.closest('li') ? inner : `${inner}\n\n`;
        }
        if (tag === 'CODE' || node.classList.contains('notion-inline-code-container')) return "`" + childrenToMarkdown(node) + "`";
        if (tag === 'A') return linkToMarkdown(node);

        const inner = childrenToMarkdown(node);
        const mark = inner.trim() ? getDecorationMark(node, tag) : "";
        return mark + inner + mark;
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

    const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    // 最上部までさかのぼり、過去の履歴をすべて読み込ませる
    async function loadFullHistory(scrollContainer, stopIfNavigated) {
        let lastHeight = scrollContainer.scrollHeight;
        let stuckCount = 0;
        while (stuckCount < 2) {
            scrollContainer.scrollTop = 0;
            await wait(800);
            stopIfNavigated();

            if (scrollContainer.scrollHeight === lastHeight) {
                stuckCount++;
            } else {
                stuckCount = 0;
                lastHeight = scrollContainer.scrollHeight;
            }
        }
        scrollContainer.scrollTop = 0;
    }

    // 上から下までスクロールしながら、表示された発言を重複なしで集める
    async function collectChatLog(scrollContainer, stopIfNavigated) {
        const seenElements = new Set();
        const chatLog = [];
        let currentScroll = 0;
        let stuckCount = 0;
        while (stuckCount < 2) {
            parseVisibleBlocks(scrollContainer, seenElements, chatLog);

            scrollContainer.scrollTop += Math.max(scrollContainer.clientHeight, 400);
            await wait(400);
            stopIfNavigated();

            if (Math.abs(scrollContainer.scrollTop - currentScroll) < 5) stuckCount++;
            else stuckCount = 0;
            currentScroll = scrollContainer.scrollTop;
        }
        parseVisibleBlocks(scrollContainer, seenElements, chatLog);
        return chatLog;
    }

    // 続いているAIの応答を1件にまとめる
    function mergeChatLogIntoTurns(chatLog) {
        const turns = [];
        let modelText = "";
        const flushModelText = () => {
            if (modelText) turns.push({ role: 'model', text: modelText.trim() });
            modelText = "";
        };
        chatLog.forEach(item => {
            if (item.type === 'user') {
                flushModelText();
                turns.push({ role: 'user', text: item.text });
            } else {
                modelText += item.text + "\n\n";
            }
        });
        flushModelText();
        return turns;
    }

    async function createSyncPage(title, stopIfNavigated) {
        const pageRes = await fetchNotionAPI(ENDPOINT_PAGES, "POST", {
            parent: { database_id: GM_getValue(STORAGE_NOTION_DATABASE, '') },
            properties: { "title": { title: [{ text: { content: title } }] } }
        });
        stopIfNavigated();
        currentNotionPageId = String(pageRes.id).trim();
        // 読み取り権限のないインテグレーションでは url が返らないため、IDから組み立てる
        currentNotionPageUrl = pageRes.url || `https://www.notion.so/${currentNotionPageId.replace(/-/g, '')}`;
        return currentNotionPageId;
    }

    // 1件の発言をトグルにして保存し、本文の送信に失敗した数を返す
    async function saveTurn(pageId, turn, stopIfNavigated) {
        const isUser = turn.role === 'user';
        const toggleBlock = {
            object: "block",
            type: "toggle",
            toggle: {
                rich_text: [{ type: "text", text: { content: isUser ? '👤 あなた' : '🤖 AI' } }],
                color: isUser ? 'blue_background' : 'gray_background',
            }
        };
        const toggleRes = await fetchNotionAPI(ENDPOINT_BLOCKS + pageId + "/children", "PATCH", { children: [toggleBlock] });
        stopIfNavigated();
        const failedCount = await appendBlocksRecursively(toggleRes.results[0].id, convertMarkdownToNotionBlocks(turn.text));
        stopIfNavigated();
        return failedCount;
    }

    function showSyncError(error, isPageCreated) {
        if (error.status === 401 || error.status === 403) {
            showToast("🚨 Notion APIキーが無効か、権限が足りません。Tampermonkey メニューの「Notion APIキーを設定／変更」から設定し直してください。", true, 10000);
        } else if (error.status === 404 && !isPageCreated) {
            showToast("🚨 保存先のデータベースが見つかりません。データベースIDと、インテグレーションがデータベースに接続されているかを確認してください。", true, 10000);
        } else {
            showToast("🚨 エラーが発生しました。コンソールを確認してください。", true);
        }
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

        let pageId = '';
        try {
            await loadFullHistory(scrollContainer, stopIfNavigated);
            const chatLog = await collectChatLog(scrollContainer, stopIfNavigated);
            if (chatLog.length === 0) {
                showToast("同期する履歴が見つかりませんでした", true);
                updateProgressUI('default');
                return;
            }

            const turns = mergeChatLogIntoTurns(chatLog);
            updateProgressUI('syncing', 0);
            showToast(`${turns.length} 件のやり取りをNotionに保存します...`);
            pageId = await createSyncPage(extractChatTitle(turns), stopIfNavigated);

            let failedTurns = 0;
            for (const [index, turn] of turns.entries()) {
                if (await saveTurn(pageId, turn, stopIfNavigated) > 0) failedTurns++;
                updateProgressUI('syncing', Math.floor(((index + 1) / turns.length) * 100));
            }

            if (failedTurns > 0) {
                showToast(`⚠️ ${turns.length} 件中 ${failedTurns} 件で、本文の一部を保存できませんでした。保存先のページを確認してください。`, true, 10000);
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
            showSyncError(e, Boolean(pageId));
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

    const HEADING_TYPES = { '#': 'heading_1', '##': 'heading_2', '###': 'heading_3', '####': 'heading_3' };

    const getIndent = (line) => line.length - line.trimStart().length;
    const createTextBlock = (type, text) => ({ object: 'block', type, [type]: { rich_text: parseRichText(text) } });
    const createEquationBlock = (expression) => ({ object: 'block', type: 'equation', equation: { expression } });

    // 行のない表では null を返す
    function createTableBlock(tableContent) {
        const rows = [];
        tableContent.trim().split('\n').forEach((line, index) => {
            // 区切り行 (| --- | --- |) は必ず2行目。空のセルや「-」だけのセルを持つデータ行と混同しない
            if (index === 1 && /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line)) return;
            const cells = line.split(/(?<!\\)\|/).map(c => c.trim());
            if (cells[0] === '') cells.shift();
            if (cells[cells.length - 1] === '') cells.pop();
            if (cells.length > 0) rows.push(cells.map(cell => parseRichText(cell.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n'))));
        });
        if (rows.length === 0) return null;

        const width = Math.max(...rows.map(cells => cells.length));
        rows.forEach(cells => {
            while (cells.length < width) cells.push([{ type: 'text', text: { content: " " } }]);
        });
        return {
            object: 'block', type: 'table',
            table: {
                table_width: width, has_column_header: true, has_row_header: false,
                children: rows.map(cells => ({ type: 'table_row', table_row: { cells } }))
            }
        };
    }

    // 段落とリストの親子を組み立てながら、ブロックを順に並べる
    function createBlockBuilder() {
        const blocks = [];
        let listStack = [];
        let paragraph = ''; let paragraphParent = null;

        const pushBlock = (block, parent) => {
            if (!parent) {
                blocks.push(block);
                return;
            }
            const parentBody = parent[parent.type];
            if (!parentBody.children) parentBody.children = [];
            parentBody.children.push(block);
        };

        // 字下げの深さから、親になるリスト項目を探す。なければリストを終えて null を返す
        const findListParent = (indent, isAllowed = () => true) => {
            const level = Math.floor(indent / 2);
            const item = listStack.findLast(entry => entry.level < level);
            if (item && isAllowed(item.block)) return item.block;
            listStack = [];
            return null;
        };

        const flushParagraph = () => {
            let remaining = paragraph.trim() ? paragraph : '';
            while (remaining.length > 0) {
                const chunk = safeSlice(remaining, 2000);
                const elements = parseInlineElements(chunk);
                for (let i = 0; i < elements.length; i += RICH_TEXT_LIMIT) {
                    pushBlock({ object: 'block', type: 'paragraph', paragraph: { rich_text: elements.slice(i, i + RICH_TEXT_LIMIT) } }, paragraphParent);
                }
                remaining = remaining.slice(chunk.length);
            }
            paragraph = '';
            paragraphParent = null;
        };

        const endListAndParagraph = () => {
            flushParagraph();
            listStack = [];
        };

        const addListItem = (indent, block) => {
            flushParagraph();
            const level = Math.floor(indent / 2);
            while (listStack.length > 0 && listStack[listStack.length - 1].level >= level) listStack.pop();
            pushBlock(block, listStack[listStack.length - 1]?.block);
            listStack.push({ level, block });
        };

        const addParagraphLine = (line) => {
            // コードブロックを持つリスト項目の続きの文章だけは、同じ項目の子にする
            const hasCode = (block) => (block[block.type].children || []).some(child => child.type === 'code');
            const parent = findListParent(getIndent(line), hasCode);
            if (paragraph && paragraphParent !== parent) flushParagraph();
            paragraphParent = parent;
            paragraph += (paragraph ? '\n' : '') + (parent ? line.trim() : line);
        };

        return { blocks, pushBlock, findListParent, flushParagraph, endListAndParagraph, addListItem, addParagraphLine };
    }

    function convertMarkdownToNotionBlocks(text) {
        const builder = createBlockBuilder();
        let code = null;       // コードブロックの途中だけ { lang, indent, parent, content }
        let equation = null;   // 数式ブロックの途中だけ文字列
        let table = '';

        const flushCode = () => {
            const codeBlock = { rich_text: splitCodeContent(code.content), language: sanitizeLanguage(code.lang) };
            builder.pushBlock({ object: 'block', type: 'code', code: codeBlock }, code.parent);
            code = null;
        };
        const flushTable = () => {
            const block = table && createTableBlock(table);
            if (block) builder.pushBlock(block);
            table = '';
        };
        const startCode = (line) => {
            const indent = getIndent(line);
            const langMatch = line.trim().match(/^```([a-zA-Z0-9_+-]+)/);
            code = { lang: langMatch ? langMatch[1] : 'plain text', indent, parent: builder.findListParent(indent), content: '' };
        };
        const addSimpleBlock = (block) => {
            builder.endListAndParagraph();
            builder.pushBlock(block);
        };

        for (const line of text.split('\n')) {
            const trimmed = line.trim();

            if (trimmed.startsWith('```')) {
                flushTable();
                builder.flushParagraph();
                if (code) flushCode();
                else startCode(line);
                continue;
            }
            if (code) {
                // リスト項目の中のコードは、字下げした分だけ行頭の空白を取り除く
                const extraIndent = code.parent ? Math.min(code.indent, getIndent(line)) : 0;
                code.content += line.slice(extraIndent) + '\n';
                continue;
            }

            if (trimmed === '$$') {
                flushTable();
                builder.endListAndParagraph();
                if (equation === null) {
                    equation = '';
                } else {
                    if (equation.trim()) builder.pushBlock(createEquationBlock(equation.trim()));
                    equation = null;
                }
                continue;
            }
            if (equation !== null) {
                equation += line + '\n';
                continue;
            }

            if (trimmed.startsWith('|')) {
                builder.endListAndParagraph();
                table += line + '\n';
                continue;
            }
            flushTable();

            const headingMatch = trimmed.match(/^(#{1,4}) ([\s\S]*)$/);
            const listMatch = line.match(/^(\s*)([-*+]|\d+\.|▸)\s+(.*)/);
            if (headingMatch) {
                addSimpleBlock(createTextBlock(HEADING_TYPES[headingMatch[1]], headingMatch[2]));
            } else if (trimmed === '---') {
                addSimpleBlock({ object: 'block', type: 'divider', divider: {} });
            } else if (listMatch) {
                const type = /\d/.test(listMatch[2]) ? 'numbered_list_item' : 'bulleted_list_item';
                builder.addListItem(listMatch[1].length, createTextBlock(type, listMatch[3]));
            } else if (trimmed.startsWith('> ')) {
                addSimpleBlock(createTextBlock('quote', trimmed.slice(2)));
            } else if (trimmed === '') {
                builder.flushParagraph();
            } else {
                builder.addParagraphLine(line);
            }
        }

        builder.flushParagraph();
        flushTable();
        if (code && code.content) flushCode();
        if (equation) builder.pushBlock(createEquationBlock(equation.trim()));
        return builder.blocks;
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
            return t.includes('Webブラウザをオンにする') || t.includes('Turn on web browser');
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
                    for (let i = 0; i < 20; i++) {
                        await sleep(100);
                        const confirmBtn = findConfirmWebBrowserBtn();
                        if (confirmBtn) {
                            realClick(confirmBtn);
                            await sleep(150);
                            if (isElementVisibleAndInteractive(confirmBtn)) {
                                confirmBtn.click();
                                await sleep(150);
                            }
                            break;
                        }
                        if (i === 4 && getWebBrowserStateFromItem(webItem) !== true) {
                            realClick(toggle || webItem);
                        }
                    }
                    await sleep(200);
                } else {
                    await sleep(180);
                    if (getWebBrowserStateFromItem(webItem) !== false) {
                        realClick(toggle || webItem);
                        await sleep(180);
                    }
                }
            }

            // 4. メニューを閉じる
            await closePlusMenu();
        } catch (e) {
            logger.warn(`エラー: ${e.message}`);
        } finally {
            isMacroRunning = false;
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
});

// ==========================================
// 🧩 src/printing.user.js
// ==========================================
runFeature("printing", () => {
(function() {
    'use strict';

    /**
     * 要件1: Tampermonkeyに「PDF印刷」ボタンを表示
     */
    GM_registerMenuCommand("📄 PDF印刷 (カスタム)", startPrintProcess);

    /**
     * 印刷プロセス全体を管理するメイン関数
     */
    async function startPrintProcess() {
        // 印刷対象となるメインのスクロール領域を特定
        const scroller = document.querySelector('.notion-scroller');
        if (!scroller) {
            alert("Notionのコンテンツ領域が見つかりませんでした。ページが正しく読み込まれているか確認してください。");
            return;
        }

        try {
            /**
             * 要件6: 仮想DOM対策として、ページ最下部まで自動スクロール
             */
            await autoScrollToBottom(scroller);

            // 現在のブラウザの表示幅を取得（要件4で利用）
            const currentWidth = document.body.clientWidth;

            /**
             * 改善(v4.0): 画像およびMermaid図(SVG)をすべてスライス対象とし、
             * ページまたぎで「途中でぶつ切り」できるようにする
             */
            await sliceLargeMedia();

            /**
             * 要件2, 3, 4, 7, 8: 全ての印刷用CSSを生成し、<head>に注入
             */
            const styleElement = injectPrintStyles(currentWidth);

            /**
             * 要件5: ブラウザの印刷機能を実行
             */
            window.print();

            // 【重要】後始末：印刷ダイアログが閉じられた後、注入したスタイルを削除
            document.head.removeChild(styleElement);
            
            // スライスしたメディアを元に戻し、DOM構造をリセットする
            restoreMedia();

        } catch (e) {
            console.error("Notion PDF Print Error:", e);
            alert("印刷処理中にエラーが発生しました。詳細はブラウザのコンソールを確認してください。");
        }
    }

    /**
     * ページ最下部まで自動スクロールして全要素をレンダリングさせる関数
     */
    async function autoScrollToBottom(element) {
        return new Promise((resolve) => {
            let lastScrollTop = -1;
            let noChangeCount = 0;
            const maxNoChange = 5; // スクロール停止の判定をより確実にするための回数

            const scrollInterval = setInterval(() => {
                // 一定間隔で下方向にスクロールさせる
                element.scrollTop += 800;

                // スクロール位置に変化がなくなったか（＝最下部に到達したか）を判定
                if (element.scrollTop === lastScrollTop) {
                    noChangeCount++;
                } else {
                    noChangeCount = 0;
                    lastScrollTop = element.scrollTop;
                }

                // 複数回連続でスクロール位置が変わらなければ、最下部とみなして処理を終了
                if (noChangeCount >= maxNoChange) {
                    clearInterval(scrollInterval);
                    // 印刷の開始位置をページの先頭に揃えるため、一番上に戻す
                    element.scrollTop = 0;
                    // スクロール位置変更後の再描画を待つ
                    setTimeout(resolve, 200);
                }
            }, 100); // 100ミリ秒ごとに実行
        });
    }

    /**
     * 改善: SVG要素を Base64 Data URI 画像(img) に変換するヘルパー関数
     */
    function svgToImageElement(svgEl) {
        const width = svgEl.clientWidth || svgEl.getBoundingClientRect().width || 600;
        const height = svgEl.clientHeight || svgEl.getBoundingClientRect().height || 400;
        
        // SVGのシリアライズと Base64 エンコード
        const serializer = new XMLSerializer();
        let svgString = serializer.serializeToString(svgEl);
        // 名前空間がない場合の補完
        if (!svgString.match(/^<svg[^>]+xmlns="http\:\/\/www\.w3\.org\/2000\/svg"/)) {
            svgString = svgString.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
        }
        const encodedSvg = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgString)));

        const img = document.createElement('img');
        img.src = encodedSvg;
        img.style.width = `${width}px`;
        img.style.height = `${height}px`;
        return { img, width, height };
    }

    /**
     * 改善(v4.0): 親コンテナの break-inside をすべて auto に設定し、
     * スライスされた短冊がページ境界で綺麗に「ぶつ切り」されるように最適化する
     */
    function optimizeParentContainersForPaging(element) {
        let parent = element.parentElement;
        while (parent && parent !== document.body) {
            parent.style.setProperty('break-inside', 'auto', 'important');
            parent.style.setProperty('page-break-inside', 'auto', 'important');
            parent = parent.parentElement;
        }
    }

    /**
     * 改善(v4.0): 画像およびMermaid等のSVG図を100px以上の全件対象で
     * 物理的に50pxごとの短冊に分割する関数（750px制限を撤廃）
     */
    async function sliceLargeMedia() {
        const sliceHeight = 50;

        // 1. 通常画像の取得
        const images = Array.from(document.querySelectorAll('.notion-page-content img'));
        // 2. MermaidなどのSVG図を取得
        const svgs = Array.from(document.querySelectorAll('.notion-page-content svg'));

        const allMedia = [];

        // imgの処理準備
        for (const img of images) {
            if (img.clientHeight < 100 || img.clientWidth === 0) continue;
            allMedia.push({
                element: img,
                src: img.src,
                width: img.clientWidth,
                height: img.clientHeight,
                isSvg: false
            });
        }

        // svgの処理準備(v4.0: 750px超の制限を廃止し、100px以上のすべてのSVGを対象とする)
        for (const svg of svgs) {
            const height = svg.clientHeight || svg.getBoundingClientRect().height;
            if (height >= 100) {
                const { img, width, height: svgHeight } = svgToImageElement(svg);
                allMedia.push({
                    element: svg,
                    src: img.src,
                    width: width,
                    height: svgHeight,
                    isSvg: true
                });
            }
        }

        for (const item of allMedia) {
            const { element, src, width, height } = item;

            const container = document.createElement('div');
            container.className = 'sliced-media-container';
            container.style.width = `${width}px`;
            container.style.height = 'auto';
            container.style.display = 'block';
            container.style.margin = '0 auto';
            container.style.breakInside = 'auto';
            container.style.pageBreakInside = 'auto';

            const numSlices = Math.ceil(height / sliceHeight);

            for (let i = 0; i < numSlices; i++) {
                const currentSliceHeight = (i === numSlices - 1) 
                    ? height - (i * sliceHeight) 
                    : sliceHeight;

                const sliceDiv = document.createElement('div');
                sliceDiv.style.height = `${currentSliceHeight}px`;
                sliceDiv.style.width = '100%';
                sliceDiv.style.overflow = 'hidden';
                sliceDiv.style.position = 'relative';
                sliceDiv.style.margin = '0';
                sliceDiv.style.padding = '0';
                sliceDiv.style.breakInside = 'avoid';
                sliceDiv.style.pageBreakInside = 'avoid';

                const sliceImg = document.createElement('img');
                sliceImg.src = src;
                sliceImg.style.setProperty('width', `${width}px`, 'important');
                sliceImg.style.setProperty('height', `${height}px`, 'important');
                sliceImg.style.setProperty('max-width', 'none', 'important');
                sliceImg.style.position = 'absolute';
                sliceImg.style.top = `-${i * sliceHeight}px`;
                sliceImg.style.left = '0';
                sliceImg.style.margin = '0';
                sliceImg.style.padding = '0';
                sliceImg.style.border = 'none';

                sliceDiv.appendChild(sliceImg);
                container.appendChild(sliceDiv);
            }

            // 元の要素を非表示にしてスライスコンテナを挿入
            element.style.display = 'none';
            element.setAttribute('data-hidden-by-slice', 'true');
            element.parentNode.insertBefore(container, element);

            // 親コンテナの break-inside を auto に最適化（ページ途中のぶつ切りを可能にする）
            optimizeParentContainersForPaging(container);
        }
        
        return new Promise(resolve => setTimeout(resolve, 500));
    }

    /**
     * 改善: スライスされたメディアを元に戻す関数
     */
    function restoreMedia() {
        const containers = document.querySelectorAll('.sliced-media-container');
        containers.forEach(container => {
            const originalEl = container.nextElementSibling;
            if (originalEl && originalEl.getAttribute('data-hidden-by-slice') === 'true') {
                originalEl.style.display = '';
                originalEl.removeAttribute('data-hidden-by-slice');
            }
            container.remove();
        });
    }

    /**
     * 全ての要件を満たす印刷用CSSを生成・注入する関数
     */
    function injectPrintStyles(pageWidth) {
        const css = `
            @media print {
                @page {
                    size: A4;
                    margin: 5mm 0mm;
                }

                .notion-sidebar-container,
                .notion-topbar,
                .notion-help-button,
                .notion-overlay-container,
                .notion-page-controls {
                    display: none !important;
                }

                html, body, #notion-app, .notion-app-inner, .notion-frame, .notion-scroller {
                    overflow: visible !important;
                    height: auto !important;
                    position: static !important;
                    display: block !important;
                }

                body {
                    background: white !important;
                    min-width: ${pageWidth}px !important;
                }

                .notion-frame {
                    width: 100% !important;
                    max-height: none !important;
                    transform: none !important;
                    transition: none !important;
                    padding-bottom: 0 !important;
                }

                .notion-page-content,
                div[style*="width: 100%"] > div[style*="max-width"] {
                    width: 100% !important;
                    max-width: none !important;
                    padding: 0 20px !important;
                    box-sizing: border-box;
                }

                * {
                    break-inside: auto !important;
                    page-break-inside: auto !important;
                    print-color-adjust: exact !important;
                    -webkit-print-color-adjust: exact !important;
                }

                /**
                 * 改善(v4.0): コードブロック、コールアウト、Mermaid等の親コンテナはすべて改ページを許可(auto)にし、
                 * ページ末尾の空白（余白）を除去して「途中でぶつ切り」でスムーズに次ページへ分割させる
                 */
                .notion-selectable.notion-code-block,
                .notion-code-block,
                div[class*="mermaid"],
                .notion-callout-block,
                .notion-quote-block,
                .notion-to-do-block,
                .notion-bulleted-list-block,
                .notion-numbered-list-block,
                .sliced-media-container {
                    break-inside: auto !important;
                    page-break-inside: auto !important;
                }

                /**
                 * 物理スライスされた個々の50pxの短冊自体は内部で割れないように保護
                 */
                .sliced-media-container > div {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                    page-break-after: auto !important;
                    break-after: auto !important;
                }

                /**
                 * 改善: svg の height: auto !important を分離・排除し、アスペクト比の崩れを防ぐ
                 */
                img, iframe, video {
                    max-width: 100% !important;
                    height: auto !important;
                }
                svg {
                    max-width: 100% !important;
                }
            }
        `;

        const style = document.createElement('style');
        style.id = 'custom-notion-print-style';
        style.appendChild(document.createTextNode(css));
        document.head.appendChild(style);
        return style;
    }

})();
});

// ==========================================
// 🧩 src/sidebar.user.js
// ==========================================
runFeature("sidebar", () => {
(function() {
    'use strict';

    // このスクリプトは、サイドバーが閉じている状態（コンテナの幅が0px）で、
    // マウスホバーによって一時的に表示されるサイドバーのプレビューを非表示にします。
    // サイドバーを意図的に開いた（ピン留めした）場合には影響しません。
    const style = `
        /*
         * サイドバーコンテナの幅が0px（閉じている状態）の場合に、
         * その中にあるプレビュー用のサイドバー(.notion-sidebar)を完全に非表示にします。
         * !important を使用して、Notionが動的に適用するインラインスタイルを上書きします。
        */
        .notion-sidebar-container[style*="width: 0px"] .notion-sidebar {
            visibility: hidden !important;
            opacity: 0 !important;
            pointer-events: none !important;
        }
    `;

    // 作成したCSSをページに適用します。
    GM_addStyle(style);
})();
});

// ==========================================
// 🧩 src/table_of_contents.user.js
// ==========================================
runFeature("table_of_contents", () => {
(function() {
    'use strict';

    // --- 1. マウスオーバーによる純正目次の表示を無効化 ---
    GM_addStyle(`
        /* 純正目次表示のトリガーとなる右側のポインターエリアを完全に無効化 */
        .notion-floating-table-of-contents {
            display: none !important;
        }
        /* 純正目次が表示されるコンテナも非表示に（念のため） */
        .notion-overlay-container {
            pointer-events: none !important;
        }
    `);

    let tocVisible = false;
    const tocContainerId = 'custom-toc-container-by-script';

    // --- 2. ショートカットキーのリスナーを設定 ---
    document.addEventListener('keydown', function(e) {
        // ショートカットキーが「Ctrl + ]」であるか判定
        if (e.ctrlKey && e.key === ']') {
            e.preventDefault();
            e.stopPropagation();

            const existingToc = document.getElementById(tocContainerId);

            if (tocVisible && existingToc) {
                // 目次が表示されていれば、非表示にする
                existingToc.remove();
                tocVisible = false;
            } else {
                // 目次が非表示であれば、生成して表示する
                if (existingToc) existingToc.remove(); // 念のため既存のものを削除
                createAndShowToc();
                tocVisible = true;
            }
        }
    });

    // --- 3. カスタム目次を生成して表示する関数 ---
    function createAndShowToc() {
        // Notionのメインコンテンツエリアを特定
        const mainContent = document.querySelector('.notion-page-content');
        if (!mainContent) {
            console.log('目次生成失敗: コンテンツエリアが見つかりません。');
            return;
        }

        // Notionの見出し要素をすべて取得 (H1, H2, H3)
        const headers = mainContent.querySelectorAll(
            '.notion-header-block, .notion-sub_header-block, .notion-sub_sub_header-block'
        );

        if (headers.length === 0) {
            console.log('ページ内に見出しがありません。');
            return; // 見出しがなければ何もしない
        }

        // 目次コンテナを作成
        const tocContainer = document.createElement('div');
        tocContainer.id = tocContainerId;

        // 目次のリスト部分を作成
        const tocList = document.createElement('div');
        tocList.style.padding = '6px';

        headers.forEach(header => {
            const blockId = header.dataset.blockId;
            const textElement = header.querySelector('[contenteditable="true"]');

            if (!blockId || !textElement) return;

            const text = textElement.textContent || '（無題の見出し）';
            const level = getHeaderLevel(header.className); // 見出しレベルを取得

            // 各目次項目（リンク）を作成
            const tocItem = document.createElement('a');
            tocItem.textContent = text;
            tocItem.className = 'custom-toc-item';
            tocItem.style.marginLeft = `${(level - 1) * 15}px`; // レベルに応じてインデント
            tocItem.dataset.targetBlockId = blockId; // ジャンプ先のIDを保持

            // ★★★【重要】クリック時のジャンプ処理を実装 ★★★
            tocItem.addEventListener('click', function(event) {
                event.preventDefault(); // 通常のリンク動作をキャンセル
                const targetId = this.dataset.targetBlockId;
                const targetHeader = document.querySelector(`[data-block-id="${targetId}"]`);

                if (targetHeader) {
                    // 対象の見出しブロックまでスムーズにスクロール
                    targetHeader.scrollIntoView({ behavior: 'smooth', block: 'start' });

                    // URLのハッシュも更新して、Notionの純正動作に近づける
                    const newHash = `#${targetId.replace(/-/g, '')}`;
                    if (window.location.hash !== newHash) {
                        history.pushState(null, '', newHash);
                    }
                }
            });

            tocList.appendChild(tocItem);
        });

        tocContainer.appendChild(tocList);
        document.body.appendChild(tocContainer);
    }

    // クラス名から見出しレベル (1, 2, 3) を判定するヘルパー関数
    function getHeaderLevel(className) {
        if (className.includes('notion-header-block')) return 1;
        if (className.includes('notion-sub_header-block')) return 2;
        if (className.includes('notion-sub_sub_header-block')) return 3;
        return 1;
    }

    // --- 4. カスタム目次のためのCSSスタイルを適用 ---
    GM_addStyle(`
        #${tocContainerId} {
            position: fixed;
            top: 60px; /* ヘッダーと被らないように少し下げる */
            right: 20px;
            width: 260px;
            max-height: calc(100vh - 80px); /* 画面の高さいっぱいに広がらないように */
            background-color: white;
            border-radius: 8px;
            box-shadow: rgba(0, 0, 0, 0.1) 0px 4px 12px, rgba(0, 0, 0, 0.05) 0px 1px 2px;
            border: 1px solid rgba(0, 0, 0, 0.07);
            z-index: 9999;
            overflow-y: auto;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, "Apple Color Emoji", Arial, sans-serif, "Segoe UI Emoji", "Segoe UI Symbol";
            font-size: 14px;
            line-height: 1.4;
        }
        .custom-toc-item {
            display: block;
            padding: 6px 10px;
            color: rgb(55, 53, 47);
            text-decoration: none;
            border-radius: 4px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            cursor: pointer;
        }
        .custom-toc-item:hover {
            background-color: rgba(55, 53, 47, 0.08);
        }
    `);
})();
});

// ==========================================
// 🧩 src/toggle.user.js
// ==========================================
runFeature("toggle", () => {
(function() {
    'use strict';

    /**
     * トグルを一括操作する関数
     * @param {string} action - 'open' または 'close'
     */
    function toggleAll(action) {
        // 'open'なら、現在閉じている(false)ものを探す
        // 'close'なら、現在開いている(true)ものを探す
        const targetState = action === 'close' ? 'true' : 'false';

        // 対象となるボタンを取得
        const selector = `div[role="button"][aria-expanded="${targetState}"]`;
        const candidates = document.querySelectorAll(selector);

        candidates.forEach(btn => {
            // 特定のアイコンクラスを持つものだけに限定（誤爆防止）
            const icon = btn.querySelector('svg.arrowCaretDownFillSmall');

            if (icon) {
                btn.click();
            }
        });
    }

    document.addEventListener('keydown', function(e) {
        // Altキーのみが押されているか確認 (CtrlやShiftとの同時押しによる誤爆を防ぐ)
        if (e.altKey && !e.ctrlKey && !e.shiftKey) {

            // --- ① Alt + A : 全て開く ---
            if (e.code === 'KeyA' || e.key === 'a' || e.key === 'A') {
                e.preventDefault(); // ブラウザのデフォルト動作を防ぐ
                toggleAll('open');
            }

            // --- ② Alt + S : 全て閉じる ---
            else if (e.code === 'KeyS' || e.key === 's' || e.key === 'S') {
                e.preventDefault();
                toggleAll('close');
            }
        }
    });
})();
});

// ==========================================
// 🧩 src/tree.user.js
// ==========================================
runFeature("tree", () => {
(function() {
    'use strict';

    // --- 設定項目 ---
    const TARGET_HEIGHT_THRESHOLD = 50; // 判定に使用する高さの閾値
    const DEBOUNCE_DELAY = 1000;        // 更新間隔

    // =================================================================
    // ステップ1: CSSを注入
    // =================================================================
    const css = `
        /* --- レイヤー1: ベースとなるツリー線 (拡張機能Bベース) --- */
        .notion-bulleted_list-block,
        .notion-numbered_list-block,
        .notion-to_do-block,
        .notion-toggle-block {
            position: relative;
            background-image: var(--conditional-line-image);
            background-repeat: no-repeat;
        /* 👇 ここが動的線の位置（左から18.5or13.8px、上から変数指定）を決めている箇所 👇 */
            background-position: 13.8px var(--conditional-line-top, 15px);
            background-size: 1px var(--conditional-line-height, 0);
        }
        div[data-block-id] :is(.notion-bulleted_list-block, .notion-numbered_list-block, .notion-to_do-block, .notion-toggle-block)::before,
        div[data-block-id] :is(.notion-bulleted_list-block, .notion-numbered_list-block, .notion-to_do-block, .notion-toggle-block)::after {
            content: ''; position: absolute; background-color: #dcdcdc; z-index: 0; pointer-events: none;
        }
        div[data-block-id] :is(.notion-bulleted_list-block, .notion-numbered_list-block, .notion-to_do-block, .notion-toggle-block)::before {
            top: 15px; left: -14px; width: 14px; height: 1px;
        }
        div[data-block-id] :is(.notion-bulleted_list-block, .notion-numbered_list-block, .notion-to_do-block, .notion-toggle-block)::after {
            top: 0; bottom: 0; left: -14px; width: 1px;
        }
        div[data-block-id] :is(.notion-bulleted_list-block, .notion-numbered_list-block, .notion-to_do-block, .notion-toggle-block):last-of-type::after {
            height: 15px;
        }
        :is(.notion-bulleted_list-block, .notion-numbered_list-block, .notion-to_do-block, .notion-toggle-block) :is(.notion-bulleted_list-block:not(:has(div > div > .notion-selectable)), .notion-numbered_list-block:not(:has(div > div > .notion-selectable)), .notion-to_do-block:not(:has(div > div > .notion-selectable)), .notion-toggle-block[aria-expanded="true"]:not(:has(div > div > .notion-selectable)))::before,
        :is(.notion-bulleted_list-block, .notion-numbered_list-block, .notion-to_do-block, .notion-toggle-block) :is(.notion-bulleted_list-block:not(:has(div > div > .notion-selectable)), .notion-numbered_list-block:not(:has(div > div > .notion-selectable)), .notion-to_do-block:not(:has(div > div > .notion-selectable)), .notion-toggle-block[aria-expanded="true"]:not(:has(div > div > .notion-selectable)))::after {
            display: none;
        }
        body.dark div[data-block-id] :is(.notion-bulleted_list-block, .notion-numbered_list-block, .notion-to_do-block, .notion-toggle-block)::before,
        body.dark div[data-block-id] :is(.notion-bulleted_list-block, .notion-numbered_list-block, .notion-to_do-block, .notion-toggle-block)::after {
            background-color: #4a4a4a;
        }
    `;
    GM_addStyle(css);

    // =================================================================
    // ステップ2: デバッグ用ロジックの実装
    // =================================================================

    const targetSelectors = [
        '.notion-bulleted_list-block',
        '.notion-numbered_list-block',
        '.notion-to_do-block',
        '.notion-toggle-block'
    ].join(', ');

    // --- デバッグ用ヘルパー関数群 ---

    /** ブロックから表示テキストを抽出し、改行を '\n' で表現 */
    function getTextFromBlock(block) {
        const contentEditable = block.querySelector('[contenteditable="true"]');
        if (!contentEditable) return '(テキスト要素なし)';
        return contentEditable.innerText.replace(/\n/g, '\\n').trim() || '(空)';
    }

    /** ブロックのインデントレベルを計算 */
    function getIndentLevel(block) {
        let level = 0;
        let current = block;
        while (current) {
            current = current.parentElement.closest(targetSelectors);
            if (current) level++;
        }
        return level;
    }

/**
 * ブロックが末端ノード（子を持たない）かどうかを判定する【v3: 閉じたトグル対応版】
 * - 自分自身を子としてカウントするバグを修正
 * - 幽霊ブロックを無視し、本物のコンテンツを持つ子のみを認識
 * - DOM階層の深さに依存しない堅牢なロジック
 * - 【修正】閉じたトグルリストも子として正しく認識するように判定ロジックを変更
 */
function isLeafNode(block) {
    const descendantBlocks = block.querySelectorAll(targetSelectors);

    for (const descendant of descendantBlocks) {
        // 検査対象の子孫(descendant)が、自分自身(block)ではないことを確認する
        if (descendant === block) {
            continue; // 自分自身ならスキップして次のループへ
        }

        // その子孫候補が「直下の子」であるかを確認する
        if (descendant.parentElement.closest(targetSelectors) === block) {
            // 【修正点】直下の子が「本物のコンテンツ」(編集可能なテキストエリアを持つ)かチェックする。
            // 以前の `querySelector('.notion-selectable')` は孫要素の存在をチェックしてしまっていたため、
            // 子要素を持たない閉じたトグルを末端ノードと誤判定していた。
            // `querySelector('[contenteditable="true"]')` に変更することで、
            // トグル自身がテキストを持つため子として正しく認識され、テキストを持たない幽霊ブロックは無視される。
            if (descendant.querySelector('[contenteditable="true"]')) {
                return false; // 本物の直下の子が見つかったので、親ノード
            }
        }
    }

    // 本物の直下の子が一人も見つからなかった場合、末端ノード
    return true;
}

    /** 拡張機能B（静的線）の表示状態をJSでシミュレート */
    function simulateCssTreeLine(block, isLeaf) {
        const parentBlock = block.parentElement.closest(`div[data-block-id]`);
        if (!parentBlock) return '非表示 (ルート)';
        if (isLeaf) return '非表示 (CSS:hasで末端判定)';

        let nextSibling = block.nextElementSibling;
        let isLastOfType = true;
        while (nextSibling) {
            if (nextSibling.matches(targetSelectors)) {
                isLastOfType = false;
                break;
            }
            nextSibling = nextSibling.nextElementSibling;
        }
        return isLastOfType ? '表示 (└)' : '表示 (├)';
    }

    /**
     * 全ブロックをスキャンし、デバッグ情報をコンソールに出力するメイン関数
     */
function runDebuggerAndApplyStyles() {
        console.clear();
        const startTime = performance.now();
        const startMemory = performance.memory ? performance.memory.usedJSHeapSize : 0;
        console.log(`%c[Notion Tree Debugger] ${new Date().toLocaleTimeString()} - 解析開始`, 'color: #fff; background-color: #007acc; padding: 2px 5px; border-radius: 3px;');

        const allTargetBlocks = document.querySelectorAll(targetSelectors);
        const debugData = [];

        allTargetBlocks.forEach(block => {
            // --- 1. 基本情報の収集 ---
            const blockId = block.dataset.blockId || 'IDなし';
            const indent = getIndentLevel(block);
            const text = ' '.repeat(indent * 2) + `[${indent}] ` + getTextFromBlock(block);

            // --- 2. 高さ関連の計算（バグの最有力容疑箇所） ---
            const parentHeight = block.offsetHeight;
            const childBlocks = block.querySelectorAll(`:scope > div ${targetSelectors}`);
            let childrenHeight = 0;
            childBlocks.forEach(child => {
                if (child.parentElement.closest(targetSelectors) === block) {
                    childrenHeight += child.offsetHeight;
                }
            });
            const nodeOnlyHeight = parentHeight - childrenHeight;

            // --- 3. 判定ロジックの実行 ---
            const isLeaf = isLeafNode(block);
            const heightConditionMet = nodeOnlyHeight >= TARGET_HEIGHT_THRESHOLD;
            const parentConditionMet = !isLeaf;

            // --- 4. 拡張機能A' (動的線) の状態判定 ---
            const layer2ShouldDisplay = heightConditionMet && parentConditionMet;
            const layer2Status = layer2ShouldDisplay ? '✅ 表示' : '❌ 非表示';
            const layer2Reason = `高さ条件(${Math.round(nodeOnlyHeight)}px >= ${TARGET_HEIGHT_THRESHOLD}px) -> ${heightConditionMet} | 親ノード条件(!isLeaf) -> ${parentConditionMet}`;

            // --- 5. 拡張機能B (静的線) の状態判定 ---
            const layer1Status = simulateCssTreeLine(block, isLeaf);

            // --- 6. データをテーブル用に整形 ---
            debugData.push({
                'ノード内テキスト': `${text} (${blockId.slice(-6)})`,
                '全高': parentHeight,
                '子合計高': childrenHeight,
                'ノード単体高': Math.round(nodeOnlyHeight),
                'isLeafNode()': isLeaf,
                '動的線(A\')': layer2Status,
                '動的線 判定理由': layer2Reason,
                '静的線(B)': layer1Status,
            });

// --- 7. 実際のスタイル適用（元の機能も維持） ---
            const isDarkMode = document.body.classList.contains('dark');
            const lineColor = isDarkMode ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.15)';
            if (layer2ShouldDisplay) {
                const lineHeight = Math.max(0, nodeOnlyHeight - 17);
                block.style.setProperty('--conditional-line-image', `linear-gradient(to bottom, ${lineColor}, ${lineColor})`);
                block.style.setProperty('--conditional-line-height', `${lineHeight}px`);
                block.style.setProperty('--conditional-line-top', '15px');
            } else {
                // 【修正】プロパティを削除するのではなく、'none'をセットして継承を明示的に断ち切る
                block.style.setProperty('--conditional-line-image', 'none');
            }
        });

// --- 8. コンソールに表形式で出力 ---
        if (debugData.length > 0) {
            console.table(debugData);
        } else {
            console.log('デバッグ対象のリストブロックが見つかりませんでした。');
        }

        // --- 9. パフォーマンスとメモリ使用量の出力 ---
        const endTime = performance.now();
        const duration = (endTime - startTime).toFixed(2);

        if (performance && performance.memory) {
            const endMemory = performance.memory.usedJSHeapSize;
            const memoryDelta = ((endMemory - startMemory) / 1024).toFixed(2); // 処理で増減したKB
            const usedMB = (endMemory / (1024 * 1024)).toFixed(2);
            const totalMB = (performance.memory.totalJSHeapSize / (1024 * 1024)).toFixed(2);
            console.log(`%c[Performance] 処理時間: ${duration}ms | RAM一時増減: ${memoryDelta} KB | 現在のRAM使用量: ${usedMB} MB / 確保済: ${totalMB} MB`, 'color: #fff; background-color: #28a745; padding: 2px 5px; border-radius: 3px;');
        } else {
            console.log(`%c[Performance] 処理時間: ${duration}ms | RAM: お使いのブラウザは未対応です`, 'color: #fff; background-color: #6c757d; padding: 2px 5px; border-radius: 3px;');
        }
    }
    

    function debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    }

    const debouncedRun = debounce(runDebuggerAndApplyStyles, DEBOUNCE_DELAY);

    // =================================================================
    // ステップ3: DOMの変更を監視し、デバッガーを起動
    // =================================================================
    const initObserver = new MutationObserver((mutations, obs) => {
        const notionScroller = document.querySelector('.notion-frame .notion-scroller');
        if (notionScroller) {
            console.log('Notion Tree Debugger: 監視を開始します。');
            runDebuggerAndApplyStyles(); // 初期実行
            const mainObserver = new MutationObserver(() => debouncedRun());
            mainObserver.observe(notionScroller, {
                childList: true, subtree: true, attributes: true, characterData: true
            });
            const themeObserver = new MutationObserver(() => debouncedRun());
            themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
            obs.disconnect();
        }
    });

    initObserver.observe(document.documentElement, { childList: true, subtree: true });

})();
});
