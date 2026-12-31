'use strict';

// src/ の全スクリプトを、Tampermonkey に入れる 1 本の script.user.js にまとめる。
// 使い方: node build.js
// 動かすサイト（@match）・時機（@run-at）・権限（@grant / @connect）は、src/ の各ファイル先頭のメタデータから読み取る。

const fs = require('node:fs');
const path = require('node:path');

// ==========================================
// ⚙️ 設定
// ==========================================
const SRC_DIR = path.join(__dirname, 'src');
const RUNTIME_FILE = path.join(SRC_DIR, 'runtime.js');
const OUTPUT_FILE = path.join(__dirname, 'script.user.js');
const SCRIPT_INFO = {
    name: 'n_notion_script',
    namespace: 'http://tampermonkey.net/',
    version: '7.1.1',
    description: 'Notion の AI チャット保存、PDF 印刷、目次、ツリー線などをまとめたスクリプト'
};
// オン・オフの設定画面に出す名前と説明。ここにない機能は、各ファイルの @name と @description を使う。
// resetWhenOff は、オフにした時に消す Tampermonkey ストレージの項目
const FEATURE_INFO = {
    macro_notionAI: { name: 'AI チャットの保存とマクロ', note: 'Sync・w・-・hid のボタン' },
    printing: { name: 'PDF 印刷', note: 'Tampermonkey のメニューから印刷' },
    table_of_contents: { name: '目次', note: 'Ctrl + ] で表示と非表示' },
    tree: { name: 'ツリー線', note: 'リストの親子を線で結ぶ' },
    sidebar: { name: 'サイドバーのプレビュー防止', note: '閉じたサイドバーを、カーソルで出さない' },
    Hide_Element: { name: '使わない項目の非表示', note: 'ホーム、マーケットプレイスなど' },
    toggle: { name: 'トグルの一括開閉', note: 'Alt + A で開く、Alt + S で閉じる' },
    // 実行中の記録が残ると、オンに戻した時に自動で送信を再開してしまう
    Scheduled_Execution_of_AI_Agents: { name: 'エージェントの定期実行', note: 'オフにすると、実行中のループも止まる', resetWhenOff: ['AUTO_LOOP_IS_RUNNING'] }
};
const RUNTIME_GRANTS = ['GM_getValue', 'GM_setValue', 'GM_deleteValue', 'GM_registerMenuCommand']; // runtime.js が使う権限
const SUPPORTED_KEYS = ['name', 'namespace', 'version', 'description', 'author', 'license', 'icon', 'match', 'grant', 'connect', 'run-at'];
const SUPPORTED_RUN_AT = ['document-start', 'document-body', 'document-end', 'document-idle'];
const DEFAULT_RUN_AT = 'document-idle';

// ==========================================
// 📖 src/ の読み取り
// ==========================================
const readSource = (filePath) => fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

function readFeature(fileName) {
    const source = readSource(path.join(SRC_DIR, fileName));
    const header = source.match(/^\/\/ ==UserScript==\n([\s\S]*?)^\/\/ ==\/UserScript==\n/m);
    if (!header) throw new Error(`${fileName}: 先頭のメタデータ（==UserScript==）がありません`);

    const meta = {};
    for (const [, key, value] of header[1].matchAll(/^\/\/ @(\S+)[ \t]*(.*)$/gm)) {
        // 読み飛ばすと動きが変わるため、対応していない項目（@require など）は止める
        if (!SUPPORTED_KEYS.includes(key)) throw new Error(`${fileName}: @${key} には対応していません`);
        (meta[key] ??= []).push(value.trim());
    }

    const runAt = meta['run-at']?.[0] ?? DEFAULT_RUN_AT;
    if (!SUPPORTED_RUN_AT.includes(runAt)) throw new Error(`${fileName}: @run-at ${runAt} には対応していません`);
    if (!meta.match) throw new Error(`${fileName}: @match がありません`);

    const id = fileName.replace(/\.user\.js$/, '');
    return {
        id,
        info: FEATURE_INFO[id] ?? { name: meta.name?.[0] ?? id, note: meta.description?.[0] ?? '' },
        matches: meta.match,
        grants: (meta.grant ?? []).filter((grant) => grant !== 'none'),
        connects: meta.connect ?? [],
        runAt,
        code: source.slice(header.index + header[0].length).trim()
    };
}

// ==========================================
// 📦 1 本にまとめる
// ==========================================
const unique = (values) => [...new Set(values)].sort();

function buildHeader(features) {
    const lines = [
        ...Object.entries(SCRIPT_INFO),
        ...unique(features.flatMap(({ matches }) => matches)).map((value) => ['match', value]),
        ...unique([...RUNTIME_GRANTS, ...features.flatMap(({ grants }) => grants)]).map((value) => ['grant', value]),
        ...unique(features.flatMap(({ connects }) => connects)).map((value) => ['connect', value]),
        ['run-at', 'document-start'] // 一番早い時機で始め、各機能は runFeature が @run-at に合わせて動かす
    ];
    return ['// ==UserScript==', ...lines.map(([key, value]) => `// @${key.padEnd(12)} ${value}`), '// ==/UserScript=='].join('\n');
}

// 設定画面には、FEATURE_INFO に書いた順、その後に書いていない機能の順で並べる
function buildFeatureList(features) {
    const order = Object.keys(FEATURE_INFO);
    const rank = ({ id }) => (order.includes(id) ? order.indexOf(id) : order.length);
    const lines = [...features].sort((a, b) => rank(a) - rank(b)).map(({ id, info, matches, runAt }) => `    ${JSON.stringify({ id, ...info, matches, runAt })}`);
    return `const FEATURES = [\n${lines.join(',\n')}\n];`;
}

function buildFeature({ id, code }) {
    return [
        '// ==========================================',
        `// 🧩 src/${id}.user.js`,
        '// ==========================================',
        `runFeature(${JSON.stringify(id)}, () => {`,
        code,
        '});'
    ].join('\n');
}

const features = fs.readdirSync(SRC_DIR).filter((name) => name.endsWith('.user.js')).sort().map(readFeature);
const output = [
    buildHeader(features),
    '// このファイルは build.js が作る。直す時は src/ のファイルを直し、node build.js を実行する。',
    buildFeatureList(features),
    readSource(RUNTIME_FILE).trim(),
    ...features.map(buildFeature)
].join('\n\n') + '\n';

fs.writeFileSync(OUTPUT_FILE, output);
console.log(`script.user.js を作りました（${features.length} 機能: ${features.map(({ id }) => id).join(', ')}）`);
