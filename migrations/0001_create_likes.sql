-- 記事ごとのいいね数（issue #37）。post は "tech/記事id" の形
CREATE TABLE likes (
	post TEXT PRIMARY KEY,
	count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0)
) WITHOUT ROWID;
