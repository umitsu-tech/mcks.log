// 記事内の表を <div class="table-scroll"> で包むrehypeプラグイン（issue #69）。
// 狭い画面で列の多い表がはみ出したとき、ページ全体ではなく表だけを横スクロールさせる。
// table自体を display: block にすると表として読み上げられなくなる環境があるため、外側で包む。
// tabindexは、キーボードだけでも横に動かせるようにするため（コードブロックのpreと同じ）。
// 見た目は global.css 参照。

function transform(parent) {
	parent.children = parent.children.map((node) => {
		if (node.type === 'element' && node.tagName === 'table') {
			return {
				type: 'element',
				tagName: 'div',
				properties: { className: ['table-scroll'], tabIndex: 0 },
				children: [node],
			};
		}
		if (node.children) transform(node);
		return node;
	});
}

export default function rehypeTableScroll() {
	return transform;
}
