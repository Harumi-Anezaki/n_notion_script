// ==UserScript==
// @name         Notion サイドバー
// @namespace    http://tampermonkey.net/
// @version      1.1
// @description  Notionで閉じたサイドバーにカーソルを合わせた際に、プレビュー表示されるのを防ぎます。
// @author       Your Name
// @match        https://app.notion.com/*
// @grant        GM_addStyle
// @license      MIT
// ==/UserScript==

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