// ==UserScript==
// @name         notion エージェント 定期実行
// @namespace    http://tampermonkey.net/
// @version      2.2
// @description  ランダム間隔での実行、履歴の非表示、ランダム回数での定期リロードを完備
// @author       Assistant
// @match        https://app.notion.com/agent/*
// @match        https://www.notion.so/agent/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// ==/UserScript==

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