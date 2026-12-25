// 本文の画像に遅延読み込みと寸法（width / height）を付けるrehypeプラグイン（issue #71）。
// 1枚目は最初の画面に入ることがあるため、遅延読み込みの対象から外す。
// 寸法があると、画像が届く前から表示場所が確保され、下の文章がずれない。
// 寸法はビルド時に画像の先頭だけを読んで調べる。失敗しても警告だけ出し、寸法なしで続ける。
// 表示サイズは今までどおり global.css（max-width / height: auto）で決まる。
import { inferRemoteSize } from 'astro/assets/utils';

const TIMEOUT_MS = 10_000;

/** 同じ画像を何度も取りに行かないための、1回のビルドの間だけのキャッシュ */
const sizes = new Map();

async function fetchSize(url) {
	let timer;
	const timeout = new Promise((_, reject) => {
		timer = setTimeout(() => reject(new Error(`${TIMEOUT_MS / 1000}秒以内に応答がない`)), TIMEOUT_MS);
	});
	try {
		// EXIFで90度回転している写真の縦横の入れ替えは、inferRemoteSizeが済ませている
		const { width, height } = await Promise.race([inferRemoteSize(url), timeout]);
		return { width, height };
	} catch (error) {
		console.warn(`[article-image] 寸法を取得できないので指定せずに続けます: ${url} (${error.message})`);
		return undefined;
	} finally {
		clearTimeout(timer);
	}
}

function getSize(url) {
	if (!sizes.has(url)) sizes.set(url, fetchSize(url));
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
