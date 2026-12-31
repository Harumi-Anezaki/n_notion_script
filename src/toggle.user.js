// ==UserScript==
// @name         Notion トグル
// @namespace    http://tampermonkey.net/
// @version      2.1
// @description  Alt+Aで全て開き、Alt+Sで全て閉じます
// @author       You
// @match        https://app.notion.com/*
// @match        https://www.notion.so/*
// @grant        none
// ==/UserScript==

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
