// Qiita互換の「```言語:ファイル名」記法をファイル名付きコードブロックへ変換するremarkプラグイン。
//
//   ```python:simple_agent.py   → 言語 python、ラベル simple_agent.py
//   ```python: roc_auc.py       → コロンの後ろに空白があっても同じ
//   ```:result                  → 言語指定なし、ラベルだけ
//
// そのままだと「python:simple_agent.py」全体が言語名として扱われ、ハイライトが効かず
// ファイル名も表示されない。言語名を取り出してコードブロックに戻し、ラベルを添えた
// figure.code-block に包む。見た目は global.css 参照。

const LANG_RE = /^([^:]*):(.*)$/;

// コードブロックが「言語:ファイル名」形式なら figure に包んで返す。違えば null
function toNamedBlock(node) {
	const m = node.lang?.match(LANG_RE);
	if (!m) return null;
	// Markdownは最初の空白までを言語、残りをmetaとして分けるので、つなぎ直す
	const filename = [m[2], node.meta].filter(Boolean).join(' ').trim();
	const code = { ...node, lang: m[1] || null, meta: null };
	if (!filename) return code;
	return {
		type: 'codeBlock',
		data: { hName: 'figure', hProperties: { className: ['code-block'] } },
		children: [
			{
				type: 'codeFilename',
				data: { hName: 'figcaption', hProperties: { className: ['code-filename'] } },
				children: [{ type: 'text', value: filename }],
			},
			code,
		],
	};
}

// 箇条書きやnoteの中のコードブロックも対象にするため、再帰的にたどる
function transform(parent) {
	parent.children = parent.children.map((node) => {
		if (node.type === 'code') return toNamedBlock(node) ?? node;
		if (node.children) transform(node);
		return node;
	});
}

export default function remarkCodeFilename() {
	return transform;
}
