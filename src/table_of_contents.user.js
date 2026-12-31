// ==UserScript==
// @name         Notion 目次
// @namespace    http://tampermonkey.net/
// @version      3.0
// @description  Ctrl+]でジャンプ機能付きカスタム目次の表示/非表示を切り替え、マウスオーバーでの純正目次表示を無効化します。
// @author       Your Name
// @match        https://app.notion.com/*
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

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