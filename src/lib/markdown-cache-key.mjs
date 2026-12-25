// Markdownプラグインの変更を記事のキャッシュに反映させるための目印（issue #43）。
// Astroは設定を文字列にして前回と比べ、変わっていれば記事のキャッシュを消す。
// しかしプラグインは関数なので文字列にすると null になり、中身を直しても気づかれない。
// プラグインのソースと package-lock.json から作ったハッシュを設定値として渡し、
// プラグインや依存パッケージが変わったときだけ設定の変更として扱わせる。

import { createHash } from 'node:crypto';
import fs from 'node:fs';

const LIB_DIR = new URL('./', import.meta.url);
const LOCK_FILE = new URL('../../package-lock.json', import.meta.url);
const PLUGIN_RE = /^(remark|rehype)-.+\.mjs$/;

function createCacheKey() {
	const plugins = fs
		.readdirSync(LIB_DIR)
		.filter((name) => PLUGIN_RE.test(name))
		.sort()
		.map((name) => new URL(name, LIB_DIR));
	const hash = createHash('sha256');
	for (const file of [...plugins, LOCK_FILE]) hash.update(fs.readFileSync(file));
	return hash.digest('hex');
}

// 何も変換しないプラグイン。オプションの値が設定の比較に含まれることだけを使う
function markdownCacheKey() {}

export default [markdownCacheKey, { key: createCacheKey() }];
