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
