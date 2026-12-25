// @ts-check

import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { unified } from '@astrojs/markdown-remark';
import { defineConfig } from 'astro/config';
import remarkLinkCard from 'remark-link-card-plus';
import remarkCodeFilename from './src/lib/remark-code-filename.mjs';
import remarkDialogue from './src/lib/remark-dialogue.mjs';
import remarkOwnQiitaLink from './src/lib/remark-own-qiita-link.mjs';
import remarkQiitaNote from './src/lib/remark-qiita-note.mjs';
import remarkSpeakerDeck from './src/lib/remark-speaker-deck.mjs';
import markdownCacheKey from './src/lib/markdown-cache-key.mjs';
import searchIndex from './src/integrations/search-index.mjs';
import rehypeArticleImage from './src/lib/rehype-article-image.mjs';
import rehypeTableScroll from './src/lib/rehype-table-scroll.mjs';

// https://astro.build/config
// 日本語主体のサイトのためWebフォントは使わず、システムフォントで配信する（global.css参照）
export default defineConfig({
	site: 'https://blog.ryu-ki-learn.com',
	integrations: [mdx(), sitemap(), searchIndex()],
	markdown: {
		processor: unified({
			// rehypeTableScroll: 表を横スクロールできる枠で包む（src/lib/rehype-table-scroll.mjs）
			// rehypeArticleImage: 本文の画像に遅延読み込みと寸法を付ける（src/lib/rehype-article-image.mjs）
			// markdownCacheKey: プラグインを直したときに記事のキャッシュを消すための目印（src/lib/markdown-cache-key.mjs）
			rehypePlugins: [rehypeTableScroll, rehypeArticleImage, markdownCacheKey],
			// remarkLinkCard: Qiitaと同様に「URLだけの行」をビルド時にリンクカード化する。
			// インラインリンク（[text](url)）は変換されない。画像URLはカード化せず素通しする。
			// remarkSpeakerDeck: Speaker DeckのプレイヤーURLだけをiframeに変換する。
			// remarkOwnQiitaLink: 移植済みの自分の記事へのQiitaのリンクをサイト内へ向ける
			// （src/lib/remark-own-qiita-link.mjs。リンクカードより先に実行する）
			// remarkQiitaNote: Qiita互換の :::note 記法（src/lib/remark-qiita-note.mjs）
			// remarkDialogue: stream対話ログ形式の @speaker: 記法（src/lib/remark-dialogue.mjs）
			// remarkCodeFilename: Qiita互換の ```言語:ファイル名 記法（src/lib/remark-code-filename.mjs）
			// 順序が重要: リンクカードは「親がrootの段落」しか変換しないため、
			// Speaker Deckの埋め込みとリンクカードをnoteで包む前に済ませる。
			// （Speaker Deckを先に実行し、変換済みのURLをリンクカードに渡さない）
			// dialogueは発言内のURL行・:::noteも変換済みの状態で包みたいのでその後
			// 見た目はいずれもglobal.css参照
			remarkPlugins: [
				remarkSpeakerDeck,
				remarkOwnQiitaLink,
				[
					remarkLinkCard,
					{
						shortenUrl: true,
						thumbnailPosition: 'right',
						ignoreExtensions: ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif'],
					},
				],
				remarkQiitaNote,
				remarkDialogue,
				remarkCodeFilename,
			],
		}),
	},
});
