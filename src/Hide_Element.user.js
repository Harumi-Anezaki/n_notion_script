// ==UserScript==
// @name         Notion 要素非表示
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  Notion 要素非表示
// @author       You
// @match        https://app.notion.com/*
// @grant        none
// @run-at       document-body
// ==/UserScript==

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