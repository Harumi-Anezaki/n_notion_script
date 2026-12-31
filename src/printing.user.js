// ==UserScript==
// @name         notion_印刷
// @namespace    http://tampermonkey.net/
// @version      4.0
// @description  NotionのページをPDFで綺麗に印刷する（Mermaid図等の全スライス・余白ゼロぶつ切り改ページ対応版）
// @author       You
// @match        https://app.notion.com/*
// @icon         https://www.notion.so/images/favicon.ico
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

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