// 移植済みの自分の記事を指すQiitaのリンクを、mcks.logのページへ向け直すremarkプラグイン（issue #70）。
//
//   https://qiita.com/ryu-ki/items/<id>  →  /<コレクション>/<slug>/
//
// 対応は各記事のfrontmatterの qiitaId から作る。原稿はQiitaと同じURLのまま置いておけばよい。
// URLだけの行のリンクカードもここで作る。カードを remark-link-card-plus に任せると公開中の
// ページへ情報を取りに行くため、同時に公開する記事どうしではまだページが無く失敗するため。
// 移植していない記事へのリンクはそのままQiitaへ飛ばす。

import fs from 'node:fs';
import YAML from 'yaml';

const CONTENT_DIR = new URL('../content/', import.meta.url);
const COLLECTIONS = ['tech', 'travel', 'memo', 'stream', 'slides'];
const SITE_HOST = 'blog.ryu-ki-learn.com';
// imachi_ryuki は変更前のQiitaのユーザー名
const ITEM_URL = String.raw`https?:\/\/qiita\.com\/(?:ryu-ki|imachi_ryuki)\/items\/([0-9a-f]{20})`;
const ITEM_URL_RE = new RegExp(String.raw`^${ITEM_URL}\/?(?:\?[^#]*)?(#.*)?$`);

/** 公開される記事（private/ と draft を除く）を読み、qiitaId → 記事 の対応と、対応の無いリンクのidを返す */
function readArticles() {
	const articles = new Map();
	const linkedIds = new Set();
	for (const collection of COLLECTIONS) {
		const dir = new URL(`${collection}/`, CONTENT_DIR);
		if (!fs.existsSync(dir)) continue;
		for (const file of fs.readdirSync(dir)) {
			if (!/\.mdx?$/.test(file)) continue;
			const raw = fs.readFileSync(new URL(file, dir), 'utf8');
			for (const [, id] of raw.matchAll(new RegExp(ITEM_URL, 'g'))) linkedIds.add(id);
			const frontmatter = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
			const data = frontmatter && YAML.parse(frontmatter[1]);
			if (!data?.qiitaId || data.draft) continue;
			const path = `${collection}/${file.replace(/\.mdx?$/, '')}`;
			articles.set(String(data.qiitaId), { path, title: data.title, description: data.description });
		}
	}
	const unresolved = [...linkedIds].filter((id) => !articles.has(id)).sort();
	return { articles, unresolved };
}

const { articles, unresolved } = readArticles();

function resolve(url) {
	const match = url.match(ITEM_URL_RE);
	const article = match && articles.get(match[1]);
	return article ? { ...article, url: `/${article.path}/${match[2] ?? ''}` } : null;
}

function escapeHtml(value) {
	return String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

// 見た目をほかのカードと揃えるため、remark-link-card-plus と同じクラス名を使う。
// サイト内のリンクなので、新しいタブでは開かない
function makeCard({ url, path, title, description }) {
	const c = (name) => `remark-link-card-plus__${name}`;
	return {
		type: 'html',
		value: `<div class="${c('container')}">
  <a href="${escapeHtml(url)}" class="${c('card')}">
    <div class="${c('main')}">
      <div class="${c('content')}">
        <div class="${c('title')}">${escapeHtml(title)}</div>
        <div class="${c('description')}">${escapeHtml(description)}</div>
      </div>
      <div class="${c('meta')}">
        <img src="/favicon.svg" class="${c('favicon')}" width="14" height="14" alt="">
        <span class="${c('url')}">${SITE_HOST}</span>
      </div>
    </div>
    <div class="${c('thumbnail')}">
      <img src="/og/${path}.png" class="${c('image')}" alt="">
    </div>
  </a>
</div>`,
	};
}

/** リンクの文字がURLそのものか（裸のURLや <URL> と書いた場合） */
function isBareLink(node) {
	return node.type === 'link' && node.children.length === 1 && node.children[0].value === node.url;
}

function rewriteLinks(node) {
	for (const child of node.children ?? []) {
		if (child.type === 'link' || child.type === 'definition') {
			const article = resolve(child.url);
			if (article) {
				// 文中の裸のURLは、行き先と表示が食い違わないよう記事のタイトルを表示する
				if (isBareLink(child)) child.children[0].value = article.title;
				child.url = article.url;
			}
		}
		rewriteLinks(child);
	}
}

function remarkOwnQiitaLink() {
	return (tree) => {
		tree.children = tree.children.map((node) => {
			// カードにするのは remark-link-card-plus と同じく、本文直下のURLだけの行に限る
			if (node.type !== 'paragraph' || node.children.length !== 1 || !isBareLink(node.children[0])) return node;
			const article = resolve(node.children[0].url);
			return article ? makeCard(article) : node;
		});
		rewriteLinks(tree);
	};
}

// unresolved は処理では使わない。リンク先の記事が後から移植されたときに設定値が変わり、
// リンク元の記事のキャッシュが作り直されるように渡している（src/lib/markdown-cache-key.mjs と同じ仕組み）
export default [remarkOwnQiitaLink, { unresolved }];
