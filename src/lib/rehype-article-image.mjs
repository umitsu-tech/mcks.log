// 本文の画像に遅延読み込みと寸法（width / height）を付けるrehypeプラグイン（issue #71）。
// 1枚目は最初の画面に入ることがあるため、遅延読み込みの対象から外す。
// 寸法があると、画像が届く前から表示場所が確保され、下の文章がずれない。
// 寸法はビルド時に画像の先頭だけを読んで調べる。失敗しても警告だけ出し、寸法なしで続ける。
// 表示サイズは今までどおり global.css（max-width / height: auto）で決まる。
import { inferRemoteSize } from 'astro/assets/utils';

const TIMEOUT_MS = 10_000;
/** 画像の多い記事で一度に取りに行くと時間切れになるので、同時に調べる枚数を絞る */
const CONCURRENCY = 8;
/** たまに応答が途切れることがあり、失敗の結果は記事のキャッシュに残るので、やり直す */
const ATTEMPTS = 3;
/** 配信元が止まっているときにビルドを長く待たせないよう、これだけ失敗したら残りは調べない */
const MAX_FAILURES = 20;

let failures = 0;

let running = 0;
const waiting = [];

async function withLimit(task) {
	if (running < CONCURRENCY) running++;
	else await new Promise((resolve) => waiting.push(resolve));
	try {
		return await task();
	} finally {
		// 待っている処理があれば枠をそのまま譲る
		const next = waiting.shift();
		if (next) next();
		else running--;
	}
}

/** 同じ画像を何度も取りに行かないための、1回のビルドの間だけのキャッシュ */
const sizes = new Map();

async function probe(url) {
	let timer;
	const timeout = new Promise((_, reject) => {
		timer = setTimeout(() => reject(new Error(`${TIMEOUT_MS / 1000}秒以内に応答がない`)), TIMEOUT_MS);
	});
	try {
		// EXIFで90度回転している写真の縦横の入れ替えは、inferRemoteSizeが済ませている
		const { width, height } = await Promise.race([inferRemoteSize(url), timeout]);
		return { width, height };
	} finally {
		clearTimeout(timer);
	}
}

async function fetchSize(url) {
	let reason = '失敗が続いたため、調べるのをやめた';
	for (let attempt = 0; attempt < ATTEMPTS && failures < MAX_FAILURES; attempt++) {
		try {
			return await probe(url);
		} catch (error) {
			reason = error.message;
		}
	}
	failures++;
	console.warn(`[article-image] 寸法を取得できないので指定せずに続けます: ${url} (${reason})`);
	return undefined;
}

function getSize(url) {
	if (!sizes.has(url)) sizes.set(url, withLimit(() => fetchSize(url)));
	return sizes.get(url);
}

// リンクカードのサムネイルなどclass付きの画像は対象外（枠線・拡大表示と同じ範囲）
function collectImages(node, images = []) {
	if (node.type === 'element' && node.tagName === 'img' && !node.properties.className) {
		images.push(node);
	}
	for (const child of node.children ?? []) collectImages(child, images);
	return images;
}

export default function rehypeArticleImage() {
	return async (tree) => {
		await Promise.all(
			collectImages(tree).map(async ({ properties }, index) => {
				if (index > 0) properties.loading = 'lazy';
				properties.decoding = 'async';
				if (!/^https?:\/\//.test(properties.src ?? '')) return;
				Object.assign(properties, await getSize(properties.src));
			}),
		);
	};
}
