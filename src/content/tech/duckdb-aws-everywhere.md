---
title: "【DuckDB】手元の DuckDB から自分の AWS のリソースを SQL で調べる"
description: "re:Invent 2026 のキーノートでは、DuckDB が AWS のいろいろな場所で動くようになりそうな発表が続きました。そのうち Athena powered by Du…"
pubDate: 2026-12-08
updatedDate: 2026-12-11
tags: ['DuckDB', 'AWS', 'Steampipe', 'reinvent2026']
qiitaId: 1e4c8aca81bf7399a781
importedDate: 2026-12-12
qiitaStats:
  views: 178
  likes: 0
  stocks: 0
  fetchedAt: 2026-12-12
---

## はじめに

re:Invent 2026 のキーノートでは、DuckDB が AWS のいろいろな場所で動くようになりそうな発表が続きました。そのうち Athena powered by DuckDB は、発表の当日に試して記事にしました。

https://qiita.com/ryu-ki/items/8b3e637b8bd3e44bb575

本記事では、手元の DuckDB に Steampipe をつないで自分の AWS のリソースを SQL で調べ、CSV のメモと突き合わせてみます。

DuckDB そのものの紹介は、別の記事にまとめています。

https://qiita.com/ryu-ki/items/97f03634e128345a23c2

## Steampipe とは

AWS などのクラウドの API の結果を、PostgreSQL のテーブルとして SQL で扱えるツールです。PostgreSQL の外部テーブル（FDW）の仕組みで、クエリのたびに API を呼んで結果を返します。Turbot が開発している、AGPL 3.0 のオープンソースです。

https://steampipe.io/docs

## 前提環境

| 項目 | 内容 |
|------|------|
| 確かめた日 | 2026年12月8日 |
| OS | Ubuntu 24.04（WSL2） |
| DuckDB | 2.0.1 |
| Steampipe | 2.5.5 |
| Steampipe の AWS プラグイン | 1.38.0 |
| AWS の認証 | `aws login`（AWS CLI 2.32.3） |

## Steampipe のインストール

公式の手順（Linux）はインストールのスクリプトを sudo で流しますが、中身はリリースの tarball を置くだけなので、sudo を使わずに `~/.local/bin` に置きました。

```bash
curl -sSLO https://github.com/turbot/steampipe/releases/download/v2.5.5/steampipe_linux_amd64.tar.gz
tar -xzf steampipe_linux_amd64.tar.gz
install -m 755 steampipe ~/.local/bin/steampipe
steampipe plugin install aws
```

https://steampipe.io/downloads

AWS の接続の設定は `~/.steampipe/config/aws.spc` で、リージョンを東京とバージニア北部の2つに絞りました。認証情報は AWS CLI と同じ順で探すので、普段の `aws login` のまま読めました。

```hcl
connection "aws" {
  plugin  = "aws"
  regions = ["us-east-1", "ap-northeast-1"]
}
```

https://hub.steampipe.io/plugins/turbot/aws

## DuckDB からの接続

Steampipe をサービスとして起動すると、PostgreSQL として待ち受けます。`--database-listen` のデフォルトはすべてのアドレスで待ち受ける `network` なので、`local` で localhost だけにしました。

```bash
steampipe service start --database-listen local
```

https://steampipe.io/docs/reference/cli/service

手元の DuckDB からは、postgres 拡張で ATTACH します。ポートは9193、データベースとユーザーはどちらも `steampipe` で、同じマシンからはパスワードなしで入れました。

```sql
INSTALL postgres;
LOAD postgres;
ATTACH 'host=127.0.0.1 port=9193 dbname=steampipe user=steampipe'
  AS sp (TYPE postgres, READ_ONLY);
SELECT region, count(*) AS buckets
FROM sp.aws.aws_s3_bucket
GROUP BY region ORDER BY region;
```

| region | buckets |
|------|------:|
| ap-northeast-1 | 12 |
| us-east-1 | 14 |
| us-west-2 | 3 |

https://duckdb.org/docs/2.0/core_extensions/postgres/overview

## 試したこと

### S3 のバケットと手元の CSV

バケットの名前のパターンと用途を書いたメモの CSV（中身は例です）と JOIN しました。

```csv
pattern,purpose
example-cdk-assets-%,CDK のアセット置き場
example-athena-results-%,Athena の結果
```

```sql
CREATE TEMP TABLE memo AS SELECT * FROM read_csv('bucket_purpose.csv');
-- 用途をつけて並べる（メモに無いものは NULL）
SELECT b.region, b.name, m.purpose
FROM sp.aws.aws_s3_bucket b
LEFT JOIN memo m ON b.name LIKE m.pattern
ORDER BY m.purpose NULLS LAST, b.name;
-- メモに無いバケットの数
SELECT count(*) AS not_in_memo
FROM sp.aws.aws_s3_bucket b
ANTI JOIN memo m ON b.name LIKE m.pattern;
```

29個のうち17個がメモに無いバケットで、消すか用途を書き足すかの候補です。バケットの一覧を取るのは Steampipe 側、CSV との JOIN は DuckDB 側で動いていました。

### IAM のロール

同じ ATTACH のまま、90日以上使っていない IAM のロールを数えました。

```sql
SELECT
  count(*) AS roles,
  count(*) FILTER (WHERE path LIKE '/aws-service-role/%') AS service_linked,
  count(*) FILTER (WHERE role_last_used_date IS NULL) AS never_used,
  count(*) FILTER (WHERE role_last_used_date < now() - INTERVAL 90 DAY) AS unused_90d
FROM sp.aws.aws_iam_role;
```

| roles | service_linked | never_used | unused_90d |
|------:|------:|------:|------:|
| 102 | 19 | 9 | 54 |

102個のうち54個が、90日以上使われていませんでした。ロールごとに GetRole を呼ぶので、7秒ほどかかりました。

## ATTACH しない読み方

サービスを起動しないなら、`steampipe query` の結果を CSV にして DuckDB に流し込めます。1回だけ見るならこちら、手元のファイルと何度も JOIN するなら ATTACH が便利です。

```bash
steampipe query "select name, region from aws_s3_bucket" --output csv \
  | duckdb -c "SELECT region, count(*) AS buckets FROM read_csv('/dev/stdin') GROUP BY region ORDER BY region"
```

https://steampipe.io/docs/reference/cli/query

## ハマりどころ

### regions を絞っても出るほかのリージョンのバケット

regions を2つに絞っても、aws_s3_bucket には us-west-2 のバケットも出ました。バケットの一覧を取る API がリージョンをまたいで返すためだと見ています。EC2 や VPC は、絞った2つの分だけでした。

### 5分間の結果のキャッシュ

Steampipe は既定で結果を300秒キャッシュします（S3 の件数は1回目が0.85秒、すぐ2回目は0.007秒）。作ったばかりのリソースが出ないときは、時間をおくか設定を見直すのが良さそうです。

https://steampipe.io/docs/reference/config-files/workspace

## かかった料金

Steampipe 自体は無料で、呼ぶのは読むだけの API です。CloudTrail のイベント履歴で数えると、今回呼んだ API は117回で、うち103回が IAM の ListRoles・GetRole でした。リクエストに料金がありそうなのは S3 の ListBuckets（5回）だけで、仮に LIST の単価（1,000回で0.005ドル、us-east-1）で数えても0.000025ドルです。請求では確かめていませんが、実質0円の見込みです。

https://aws.amazon.com/s3/pricing/

## おわりに

手元の DuckDB から、Steampipe 経由で自分の AWS のリソースを SQL で調べてみました。ATTACH するだけで、S3 のバケットや IAM のロールをいつもの SQL で扱え、手元のメモとも突き合わせられました。

一時期、私はこれを使って AI エージェントに AWS リソースの調査をしてもらっていたりしたのですが、意外と認知度が低そうなので記事にしてみました。

参考になれば幸いです。

ありがとうございました。
