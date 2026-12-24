// 配信Workerのうち、静的アセットに一致しなかったリクエストだけを受ける（issue #37）。
// 記事ページなどの配信はこれまでどおりアセット側で完結し、このコードは通らない。
//
//   GET    /api/likes/<コレクション>/<id>  いいね数を返す
//   POST   /api/likes/<コレクション>/<id>  +1
//   DELETE /api/likes/<コレクション>/<id>  -1（取り消し。0未満にはならない）
//
// 「1人1回」はブラウザのlocalStorageで覚えるだけで、サーバーでは押した人を識別しない
// （IPアドレスなども保存しない）。

const LIKES_PATH = /^\/api\/likes\/((?:tech|travel|memo|stream|slides)\/[a-z0-9][a-z0-9._-]*)$/;

const json = (body, status = 200, headers = {}) =>
	Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

async function handleLikes(request, env, url, post) {
	const { method } = request;

	if (method === 'GET') {
		const row = await env.DB.prepare('SELECT count FROM likes WHERE post = ?').bind(post).first();
		return json({ count: row?.count ?? 0 });
	}

	if (method !== 'POST' && method !== 'DELETE') {
		return json({ error: 'method not allowed' }, 405, { Allow: 'GET, POST, DELETE' });
	}

	// ほかのサイトに置かれたページから押させない
	if (request.headers.get('Origin') !== url.origin) {
		return json({ error: 'forbidden' }, 403);
	}

	if (method === 'DELETE') {
		const row = await env.DB.prepare(
			'UPDATE likes SET count = MAX(count - 1, 0) WHERE post = ? RETURNING count',
		)
			.bind(post)
			.first();
		return json({ count: row?.count ?? 0 });
	}

	// 実在しない記事の行を作らせない
	const page = await env.ASSETS.fetch(new Request(new URL(`/${post}/`, url), { method: 'HEAD' }));
	if (!page.ok) return json({ error: 'not found' }, 404);

	const row = await env.DB.prepare(
		`INSERT INTO likes (post, count) VALUES (?, 1)
		 ON CONFLICT (post) DO UPDATE SET count = count + 1 RETURNING count`,
	)
		.bind(post)
		.first();
	return json({ count: row.count });
}

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

		const post = url.pathname.match(LIKES_PATH)?.[1];
		if (!post) return json({ error: 'not found' }, 404);

		try {
			return await handleLikes(request, env, url, post);
		} catch (error) {
			// D1の無料枠超過やテーブル未作成など。ブラウザ側はボタンを出さないだけで記事は読める
			console.error('likes api failed', error);
			return json({ error: 'unavailable' }, 503);
		}
	},
};
