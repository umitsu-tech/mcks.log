// 記事の読了時間の目安（分）をMarkdown本文から見積もる。
// 日本語は文字数、英数字は単語数、コードは行数で数えて足し合わせる。
// 速さを変えたいときは下の3つの定数だけ直せばよい。
const JAPANESE_CHARS_PER_MINUTE = 500;
const WORDS_PER_MINUTE = 200;
const CODE_LINES_PER_MINUTE = 60; // コードは流し読みされる前提

const CODE_BLOCK_RE = /^[ \t]*(`{3,}|~{3,})([^\n]*)\n([\s\S]*?)^[ \t]*\1[ \t]*$/gm;

export function readingMinutes(markdown: string): number {
	let codeLines = 0;
	const prose = markdown
		.replace(/\r\n/g, '\n')
		.replace(CODE_BLOCK_RE, (_block, _fence, lang: string, code: string) => {
			// mermaidは図として表示されるので数えない
			if (!lang.trim().startsWith('mermaid')) {
				codeLines += code.split('\n').filter((line) => line.trim() !== '').length;
			}
			return '';
		})
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/!\[[^\]]*\]\([^)]*\)/g, '') // 画像
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // リンクは文字だけ残す
		.replace(/https?:\/\/\S+/g, '')
		.replace(/<\/?[a-z][^>]*>/gi, '') // HTMLタグ
		.replace(/^:::.*$/gm, ''); // :::note などの行

	const japaneseChars =
		prose.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/gu)?.length ?? 0;
	const words = prose.match(/[A-Za-z0-9][A-Za-z0-9'._-]*/g)?.length ?? 0;

	const minutes =
		japaneseChars / JAPANESE_CHARS_PER_MINUTE +
		words / WORDS_PER_MINUTE +
		codeLines / CODE_LINES_PER_MINUTE;
	return Math.max(1, Math.round(minutes));
}
