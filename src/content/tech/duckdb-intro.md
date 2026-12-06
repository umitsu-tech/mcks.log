---
title: "【DuckDB】推しが全国区になったので、私のユースケースを元に布教したい"
description: "re:Invent 2026 で、DuckDB が AWS の分析サービスの中心に置かれました。Amazon Athena のエンジンに DuckDB を選べるようになり、Amaz…"
pubDate: 2026-12-06
tags: ['DuckDB', 'AWS', 'reinvent2026']
qiitaId: 97f03634e128345a23c2
importedDate: 2026-12-06
qiitaStats:
  views: 23
  likes: 0
  stocks: 0
  fetchedAt: 2026-12-06
---

## はじめに

re:Invent 2026 で、DuckDB が AWS の分析サービスの中心に置かれました。Amazon Athena のエンジンに DuckDB を選べるようになり、Amazon EMR と Amazon Redshift にも載る予定です。

私は2025年1月に ALB のアクセスログを集めるのに使ってから、いろいろな場所で DuckDB を使ってきました。（そのためキーノートの DuckDB の紹介パートは後方腕組みしながら聞いていました）

本記事では、私のこれまでの使い方を例にして、DuckDB の特徴を整理します。

:::note warn
2026年12月時点の情報です。コードは DuckDB 2.0.1 で動かしています。
:::

## DuckDB とは

DuckDB は、分析向けのデータベースです。アプリの中に組み込んで動くので、データベースのサーバーを用意する必要がありません。「分析向けの SQLite」と紹介されることもあります。

データベースの使い方は、大きく2つに分かれます。たくさんのデータをまとめて集計する分析（OLAP）と、アプリの注文や会員の情報を1件ずつ読み書きする処理（OLTP）です。DuckDB は前者に向いています。

MIT ライセンスのオープンソースで、DuckDB Foundation が管理しています。

https://duckdb.org/

## これまでの使い方

私がこれまで DuckDB を使ってきた例を並べると、次の通りです。

| やったこと | 動かした場所 | 記事 |
|------|------|------|
| 手作業だった ALB のログ集めを SQL のスクリプト1本に | Cloud9（CLI・Python） | [ALB のアクセスログ](https://qiita.com/ryu-ki/items/584c6b832dedc4f5fcb8) |
| Lambda から使うためにライブラリをレイヤーに追加 | Lambda | [Lambda Layer](https://qiita.com/ryu-ki/items/636c0e2f8ad34991dac0) |
| S3 の CSV を Lambda の中で SQL で集計 | Lambda | [S3 を読む Lambda](https://qiita.com/ryu-ki/items/10e456ffc1f2eb225bb4) |
| Cloud9 の代わりに CloudShell で S3 の CSV を集計 | CloudShell | [CloudShell](https://qiita.com/ryu-ki/items/5f14513682099980dddc) |
| AI エージェントにつないだ MCP サーバーの起動エラーの解消 | AI エージェント（MCP サーバー） | [mcp-server-motherduck](https://qiita.com/ryu-ki/items/48bdc968e0865f2d7355) |
| S3 にある Bedrock のコストの Parquet をモデル別に集計 | 手元（CLI） | [Bedrock のコスト](https://qiita.com/ryu-ki/items/4c4222d994b6e8f87002) |
| サーバーを置かないブログの記事検索 | ブラウザ・Node.js | [記事検索](https://qiita.com/ryu-ki/items/607e1090aa78323a56c1) |
| Athena の DuckDB のエンジンとこれまでのエンジンの比較 | Athena | [Athena の速報](https://qiita.com/ryu-ki/items/8b3e637b8bd3e44bb575) |

次の節からは、この表の例を交えて特徴を見ていきます。

## DuckDB の特徴

例には、6行だけの売上の CSV（`sales.csv`）を使います。

### サーバー不要の手軽さ

DuckDB には、インストールや保守が要るサーバーのソフトウェアがありません。公式の「Why DuckDB」では、呼び出す側のプロセスに組み込まれて動く、と説明されています。

https://duckdb.org/why_duckdb

CLI なら、インストールのコマンドを1行流せば使い始められます。Python なら `uv add duckdb` です。

```bash
curl https://install.duckdb.org | bash
duckdb
```

https://duckdb.org/docs/2.0/installation?platform=macos&environment=cli

CloudShell でも、インストールのコマンド1行ですぐに使い始めることができます。

### ファイルを直接読める SQL

CSV や Parquet、JSON のファイルは、テーブルに取り込まなくても、FROM にファイル名を書くだけで読めます。列の型も推測してくれます。Parquet は、データを列ごとにまとめて圧縮したファイルの形式で、分析でよく使われます。

```sql
SELECT * FROM 'sales.csv';
```

```text
# 実行結果
┌────────────┬─────────┬──────────┬──────────┬───────┐
│    date    │  store  │   item   │ quantity │ price │
│    date    │ varchar │ varchar  │  int64   │ int64 │
├────────────┼─────────┼──────────┼──────────┼───────┤
│ 2026-11-01 │ 東京店  │ コーヒー │        3 │   450 │
│ 2026-11-01 │ 東京店  │ ケーキ   │        1 │   520 │
│ 2026-11-01 │ 大阪店  │ コーヒー │        5 │   450 │
│ 2026-11-02 │ 東京店  │ コーヒー │        2 │   450 │
│ 2026-11-02 │ 大阪店  │ ケーキ   │        4 │   520 │
│ 2026-11-02 │ 大阪店  │ 紅茶     │        2 │   480 │
└────────────┴─────────┴──────────┴──────────┴───────┘
```

S3 にあるファイルも、認証の設定を1つ作れば同じ書き方で読めます。

`aws login` でログインしているときは、DuckDB がその認証情報をそのままでは読めませんでした。一時的な認証情報を環境変数に出してから、DuckDB を起動します。

```bash
aws login
eval "$(aws configure export-credentials --format env)"
duckdb
```

```sql
CREATE SECRET (TYPE s3, PROVIDER credential_chain);
SELECT * FROM 's3://<バケット名>/sales.parquet';
```

https://duckdb.org/docs/stable/guides/network_cloud_storage/s3_import

環境変数に出した認証情報は15分で切れて、自動では更新されません。切れたら2行目をもう一度流します。

https://docs.aws.amazon.com/sdkref/latest/guide/feature-login-credentials.html

https://docs.aws.amazon.com/cli/latest/reference/configure/export-credentials.html

Bedrock のコストのケースでは、AWS Data Exports（請求のデータを S3 に書き出す機能）が出した Parquet を、ダウンロードせずにそのまま集計しました。

### 列指向による速い集計

多くのアプリのデータベースは、1行分のデータをまとめて持つ行指向です。DuckDB は列指向で、列ごとにまとめて処理します。売上の合計なら、`quantity` と `price` の2列だけを読めば足ります。

Parquet もデータを列ごとに持つ形式なので、要らない列はファイルから読まずに済みます。CSV を Parquet に書き出して実行計画を見ると、読む列が2つだけになっていました。

```sql
COPY (FROM 'sales.csv') TO 'sales.parquet';
EXPLAIN SELECT sum(quantity * price) FROM 'sales.parquet';
```

```text
# 実行結果
╭─ Parquet Scan ┴───────────────╮
│ Function: PARQUET_SCAN        │
│ Projections: quantity, price  │
│ ~6 rows                       │
╰───────────────────────────────╯
```

https://duckdb.org/docs/stable/data/parquet/overview

記事検索のケースでは、要る列だけを読めるおかげで、記事が増えても設計を変えずに済みそうだと考えました。

### 動かせる場所の多さ

DuckDB は、CLI のほかに Python や Node.js のライブラリとしても動きます。ブラウザでは DuckDB Wasm として動きます。

https://duckdb.org/docs/stable/clients/wasm/overview

どこで動かしても、SQL は同じです。先ほどの CSV を Python から集計してみます。

```python
import duckdb
duckdb.sql("SELECT sum(quantity * price) AS total FROM 'sales.csv'").show()
```

```text
# 実行結果
┌────────┐
│ total  │
│ int128 │
├────────┤
│   8060 │
└────────┘
```

https://duckdb.org/docs/stable/clients/python/overview

Lambda・記事検索・MCP のケースは、どれも組み込んで使えることを生かした使い方です。

### 書きやすい SQL

DuckDB には、SQL を短く書くための書き方がそろっています。公式では「Friendly SQL」と呼ばれています。例えば `GROUP BY ALL` は、グループ分けに使う列を SELECT から自動で決めてくれます。

```sql
SELECT store, sum(quantity * price) AS total
FROM 'sales.csv' GROUP BY ALL ORDER BY total DESC;
```

```text
# 実行結果
┌─────────┬────────┐
│  store  │ total  │
│ varchar │ int128 │
├─────────┼────────┤
│ 大阪店  │   5290 │
│ 東京店  │   2770 │
└─────────┴────────┘
```

FROM から書き始めたり、`EXCLUDE` で要らない列だけを外したりもできます。

```sql
FROM 'sales.csv' SELECT * EXCLUDE (date, price);
```

https://duckdb.org/docs/stable/sql/dialect/friendly_sql

記事検索のケースでは、検索の処理を SQL で書けることが、DuckDB を選んだ理由の1つでした。並べ替えやタグでの絞り込みも、SQL に1行足すだけで書けます。

## 向いていないこと

DuckDB は集計や分析が得意な分、合わない使い方もありそうです。

アプリの注文や会員の情報のように、小さな書き込みが絶えず続くデータは、RDS や DynamoDB に置くほうが向いているのかなと思います。

また、組み込みで動かすときは、1つのデータベースファイルに書き込めるのは1つのプロセスだけと説明されています。複数のプロセスから書き込みたいときは、DuckDB 2.0 の Quack というクライアント・サーバーの仕組みを使う形になるようです。

https://duckdb.org/docs/stable/connect/concurrency

## re:Invent 2026 で何が変わるのか

2026年8月に、DuckDB の開発会社の DuckLabs が AWS に加わることが発表されました。DuckDB は、これまで通り MIT ライセンスのオープンソースのままです。

https://duckdb.org/2026/08/26/ducklabs-to-join-aws

そして re:Invent 2026 で、Amazon Athena powered by DuckDB がプレビューで発表されました。キーノートのスライドでは、Amazon EMR は2027年前半、Amazon Redshift は2027年後半に DuckDB を載せる予定と示されました。

![Athena・EMR・Redshift に DuckDB を載せる予定を示したキーノートのスライド](https://images.ryu-ki-learn.com/duckdb-intro/keynote-analytics-services-powered-by-duckdb.jpg)

https://aws.amazon.com/about-aws/whats-new/2026/12/amazon-athena-now-powered-by-duckdb/

発表の当日に試したときは、DuckDB のエンジンで GROUP BY ALL がそのまま通りました。

https://qiita.com/ryu-ki/items/8b3e637b8bd3e44bb575

後方腕組みで聞いていたつもりが、DuckDB を真ん中に置いた図が出たときは、びっくりしすぎてひっくり返りました。

![DuckDB を真ん中に置き、ブラウザやアプリ、Athena などへ線がつながるキーノートのスライド](https://images.ryu-ki-learn.com/duckdb-intro/keynote-build-with-your-data-duckdb.jpg)

これまで AWS の上で DuckDB を使うときは、Lambda のケースのように、自分で組み込んで動かす形でした。Athena が DuckDB で動くようになると、手元で小さく試した SQL を、同じ書き方のまま AWS の上の大きなデータに流せます。「動かせる場所の多さ」で書いた、どこでも同じ SQL で動く良さが、AWS のマネージドサービスまで広がるのかなと思います。

## おわりに

これまでの使い方を例にして、DuckDB の特徴を整理しました。

入れてすぐ使えて、ファイルをそのまま SQL で読めて、どこでも同じ SQL で動くので、気づけばいろいろな場所で DuckDB を使っていました。re:Invent 2026 の発表で、その SQL を AWS の上でも使えるようになりそうです。

CLI なら1行で入るので、手元の CSV でぜひ触ってみてください。

ありがとうございました。
