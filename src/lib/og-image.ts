// 記事ごとのOG画像(1200x630)をビルド時に生成するレンダラー。
// satoriがテキストをパス化したSVGを作り、sharpでPNGに変換する。
// フォントはsrc/assets/og-fonts/に同梱（ビルド時のみ使用、配信はしない）。
// 絵文字はフォントに無いので、Twemojiの絵に差し替えて描く（issue #55）。
// 形はQiita/Zenn風（色付き背景 + 角丸カード + タイトル + 下段にサイト名）、配色はサイトのライトテーマ。
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import satori from 'satori';
import sharp from 'sharp';

// global.cssのライトテーマと同じ配色（OG画像は常にライト固定）
const CARD_BG = '#faf9f4';
const INK_STRONG = '#211f19';
const MUTED = '#8b8678';
const ACCENT = '#4a7c59';
const SECTION_COLORS: Record<string, string> = {
	tech: '#4a7c59',
	memo: '#567d84',
	travel: '#b0713f',
	stream: '#6b7aa1',
	slides: '#8b6f9e',
};

// 背景はセクション色に生成りを25%混ぜた薄めの単色（2026-07-05リュウキ選定）
const BG_LIGHTEN_RATIO = 0.25;

// セクション色に生成り(#faf9f4)を混ぜて薄くする
function lighten(hex: string, ratio: number): string {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
	const cream = [250, 249, 244];
	return `#${[r, g, b]
		.map((v, i) => Math.round(v * (1 - ratio) + cream[i] * ratio))
		.map((v) => v.toString(16).padStart(2, '0'))
		.join('')}`;
}

const FONT_DIR = path.resolve('./src/assets/og-fonts');

type Font = { name: string; data: Buffer; weight: 400 | 700; style: 'normal' };
let fontsCache: Promise<Font[]> | null = null;

function loadFonts(): Promise<Font[]> {
	fontsCache ??= Promise.all([
		readFile(path.join(FONT_DIR, 'NotoSansJP-Bold.ttf')).then(
			(data): Font => ({ name: 'Noto Sans JP', data, weight: 700, style: 'normal' })
		),
		readFile(path.join(FONT_DIR, 'NotoSansMono-Regular.ttf')).then(
			(data): Font => ({ name: 'Noto Sans Mono', data, weight: 400, style: 'normal' })
		),
		readFile(path.join(FONT_DIR, 'NotoSansMono-Bold.ttf')).then(
			(data): Font => ({ name: 'Noto Sans Mono', data, weight: 700, style: 'normal' })
		),
	]);
	return fontsCache;
}

// 絵文字の絵はTwemoji（jdecked/twemoji、CC-BY 4.0）のSVGをビルド時にjsDelivrから取る。
// 版を固定して、同じ記事なら何度ビルドしても同じ絵になるようにする。
const TWEMOJI_BASE = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@v17.0.3/assets/svg/';
const TWEMOJI_TIMEOUT_MS = 10_000;
// 取れなかったときに代わりに置く、何も描かない透明なSVG（ビルドは落とさない）
const BLANK_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"/>';

// Twemojiのファイル名の候補。コードポイントを16進で「-」つなぎにし、
// ZWJ(U+200D)を含まない並びでは異体字セレクタ(U+FE0F)を外す（twemoji本家と同じ決まり）。
// ZWJの並びでもFE0Fを外した名前のファイルがあるので、2つ目の候補として試す
function twemojiNames(emoji: string): string[] {
	const toName = (s: string) => Array.from(s, (c) => c.codePointAt(0)!.toString(16)).join('-');
	const withoutFe0f = toName(emoji.replace(/️/g, ''));
	const primary = emoji.includes('‍') ? toName(emoji) : withoutFe0f;
	return primary === withoutFe0f ? [primary] : [primary, withoutFe0f];
}

function svgDataUri(svg: string): string {
	return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

async function fetchTwemoji(emoji: string): Promise<string> {
	let reason = 'not found';
	for (const name of twemojiNames(emoji)) {
		try {
			const res = await fetch(`${TWEMOJI_BASE}${name}.svg`, {
				signal: AbortSignal.timeout(TWEMOJI_TIMEOUT_MS),
			});
			if (res.ok) return svgDataUri(await res.text());
			reason = `HTTP ${res.status}`;
		} catch (e) {
			// 通信の失敗やタイムアウトは、別の名前で試しても同じなのでやめる
			reason = e instanceof Error ? e.message : String(e);
			break;
		}
	}
	console.warn(`[og-image] Twemojiを取れなかったので、${emoji} を空けて描きます（${reason}）`);
	return svgDataUri(BLANK_SVG);
}

// 同じ絵文字はビルド1回につき1度だけ取る
const emojiCache = new Map<string, Promise<string>>();

// satoriはフォントに無い字を見つけると、これを呼んで足りない絵やフォントを求める
async function loadAdditionalAsset(code: string, segment: string) {
	if (code !== 'emoji') return []; // 絵文字以外は今までどおり何も足さない
	let svg = emojiCache.get(segment);
	if (!svg) {
		svg = fetchTwemoji(segment);
		emojiCache.set(segment, svg);
	}
	return svg;
}

// satoriはJSXなしだと {type, props} のオブジェクトツリーを受け取る
function el(type: string, style: Record<string, unknown>, children?: unknown) {
	return { type, props: { style, children } };
}

export interface OgImageInput {
	title: string;
	collection: string;
	pubDate: Date;
}

export async function renderOgImage({ title, collection, pubDate }: OgImageInput): Promise<Buffer> {
	const fonts = await loadFonts();
	const sectionColor = SECTION_COLORS[collection] ?? ACCENT;
	const date = pubDate.toISOString().slice(0, 10);
	// 長いタイトルは少し縮めて3行に収める（あふれた分はlineClampで省略）
	const titleSize = title.length > 44 ? 50 : 58;

	const tree = el(
		'div',
		{
			display: 'flex',
			width: '100%',
			height: '100%',
			padding: '44px',
			backgroundColor: lighten(sectionColor, BG_LIGHTEN_RATIO),
			fontFamily: 'Noto Sans JP',
		},
		// 角丸カード
		el(
			'div',
			{
				display: 'flex',
				flexDirection: 'column',
				justifyContent: 'space-between',
				flexGrow: 1,
				backgroundColor: CARD_BG,
				borderRadius: 28,
				padding: '56px 60px 48px 60px',
				boxShadow: '0 10px 36px rgba(33, 31, 25, 0.25)',
			},
			[
				// タイトル（最大3行）
				el(
					'div',
					{
						display: 'block',
						lineClamp: 3,
						fontSize: titleSize,
						fontWeight: 700,
						color: INK_STRONG,
						lineHeight: 1.45,
					},
					title
				),
				// 下段: サイト名(カーソル付き) / セクションバッジ + 日付
				el('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }, [
					el('div', { display: 'flex', alignItems: 'center' }, [
						el(
							'div',
							{
								display: 'flex',
								fontFamily: 'Noto Sans Mono',
								fontSize: 40,
								fontWeight: 700,
								color: INK_STRONG,
							},
							'mcks.log'
						),
						el('div', {
							display: 'flex',
							width: 12,
							height: 32,
							backgroundColor: ACCENT,
							marginLeft: 8,
						}),
					]),
					el('div', { display: 'flex', alignItems: 'center' }, [
						el(
							'div',
							{
								display: 'flex',
								fontFamily: 'Noto Sans Mono',
								fontSize: 25,
								color: sectionColor,
								border: `2px solid ${sectionColor}`,
								borderRadius: 999,
								padding: '2px 24px',
							},
							collection
						),
						el(
							'div',
							{
								display: 'flex',
								fontFamily: 'Noto Sans Mono',
								fontSize: 25,
								color: MUTED,
								marginLeft: 24,
							},
							date
						),
					]),
				]),
			]
		)
	);

	const svg = await satori(tree as any, { width: 1200, height: 630, fonts, loadAdditionalAsset });
	return sharp(Buffer.from(svg)).png().toBuffer();
}
