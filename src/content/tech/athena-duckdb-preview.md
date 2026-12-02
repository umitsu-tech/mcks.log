---
title: "【re:Invent 2026】🦆 in Athena 早速触ってみた！"
description: "re:Invent 2026 で発表された Amazon Athena powered by DuckDB を、東京リージョンでこれまでのエンジンと TPC-H で比べてみました。"
pubDate: 2026-12-02
updatedDate: 2026-12-03
tags: ['AWS', 'Athena', 'DuckDB', 'SQL', 'reinvent2026']
qiitaId: 8b3e637b8bd3e44bb575
importedDate: 2026-12-03
qiitaStats:
  views: 89
  likes: 0
  stocks: 0
  fetchedAt: 2026-12-03
---

:::note
こちらは「Japan AWS Jr. Champions Advent Calendar 2026」の3日目の記事です。
:::

https://qiita.com/advent-calendar/2026/japan-aws-jr-champions

昨日の記事はこちらから！

https://qiita.com/ys-yoshida/items/e9c193498071a2267af2

## はじめに

現在ラスベガスにて、re:Invent 2026 が開催されています。

https://reinvent.awsevents.com/

そんな中、現地時間の12月1日の AWS の CEOキーノートで、「Amazon Athena powered by DuckDB」がプレビューとして発表されました。

![キーノートのスライド「Amazon Athena now powered by DuckDB」](https://images.ryu-ki-learn.com/athena-duckdb-preview/keynote-athena-now-powered-by-duckdb.jpg)

DuckDB は、手元の PC やブラウザでも動く、分析向けのデータベースです。私は1年半以上前から DuckDB は便利で面白いぞと思い、ちょこちょこ触っていました。

https://qiita.com/ryu-ki/items/584c6b832dedc4f5fcb8

本記事では、これまでの Athena のエンジン（Athena engine version 3）と比べた結果と、触ってみてハマったところをまとめたいと思います。

比べるのには、TPC-H を使いました。データベースの速さを比べるときによく使う、架空の会社の注文や売上のデータとクエリのセットです。

## Athena powered by DuckDB とは

Athena は、S3 に置いたファイルに SQL でクエリを流せるサービスです。そのエンジンに、DuckDB を選べるようになりました。

エンジンは、ワークグループ（クエリを流すときの設定のまとまり）ごとに選びます。

DuckDB を選ぶと、SQL の書き方が DuckDB のものになります。料金の決まり方も変わります。これまでのエンジンは、クエリが読んだデータの量で決まりました。DuckDB では、計算に使った DPU の数と時間で決まります。DPU は Athena が計算に割り当てる力の単位で、1 DPU は仮想 CPU 4つとメモリ16GB ほどです。

What's New では、大きなデータではこれまでのエンジンより最大2倍速く、最大50%安くなると説明されています。プレビューを使えるリージョンは、バージニア北部・オハイオ・オレゴン・アイルランド・東京の5つです。

https://aws.amazon.com/about-aws/whats-new/2026/12/amazon-athena-now-powered-by-duckdb/

https://docs.aws.amazon.com/athena/latest/ug/use-duckdb.html

ちなみにキーノートでは、Athena に続いて Amazon EMR（2027年前半）と Amazon Redshift（2027年後半）にも DuckDB を載せる予定と紹介されていました。

![Athena・EMR・Redshift に DuckDB を載せる予定のスライド](https://images.ryu-ki-learn.com/athena-duckdb-preview/keynote-analytics-services-powered-by-duckdb.jpg)

これまでのエンジンとの主な違いは次の通りです。料金は東京リージョンの値で、AWS Price List（2026年12月1日版）で確かめました。

| 項目 | これまで | DuckDB |
|------|------|------|
| SQL の書き方 | Trino のもの | DuckDB のもの |
| 料金の元 | 読んだデータの量 | DPU の数 × 時間 |
| 単価 | 1TB あたり5ドル | 1 DPU 時間あたり0.35ドル |
| 最低の料金 | 1クエリ10MB 分 | 1クエリ100ミリ秒分 |
| クエリ結果の使い回し | できる | できない |

https://aws.amazon.com/athena/pricing/

## 前提環境

| 項目 | 内容 |
|------|------|
| リージョン | 東京（ap-northeast-1） |
| データ | TPC-H の約10GB 分（sf10） |
| 手元の DuckDB | DuckDB 2.0.1 |
| AWS の操作 | AWS CLI 2.32.3、boto3 1.44.17 |

:::note
発表の当日（ラスベガスの現地時間で2026年12月1日の夜）に試したプレビューの挙動です。料金や制限は変わりうるので、使うときは公式ドキュメントをご確認ください。
:::

## 試したこと

### データの用意

TPC-H のデータは、DuckDB の tpch 拡張で作りました。大きさは約10GB 分で、注文の明細のテーブル（lineitem）が約6,000万行あります。

https://duckdb.org/docs/stable/core_extensions/tpch

これをテーブルごとに Parquet（分析向けのファイル形式）に書き出すと、合計2.2GB になりました。これを東京リージョンの S3 バケットに置きます。

### ワークグループとテーブル

ワークグループは、これまでのエンジンの `tpch-v3` と、DuckDB の `tpch-duck` の2つを作りました。

```bash
aws athena create-work-group --name tpch-duck --region ap-northeast-1 \
  --configuration '{"EngineVersion":{"SelectedEngineVersion":"DuckDB"}}'
```

https://docs.aws.amazon.com/athena/latest/ug/duckdb-workgroups.html

コンソールでワークグループを作ると、エンジンは最初から DuckDB が選ばれていました。

![ワークグループの作成画面。エンジンは最初から DuckDB（Preview）が選ばれている](https://images.ryu-ki-learn.com/athena-duckdb-preview/console-create-workgroup-duckdb.png)

一覧では、エンジンの列で2つを見分けられます。

![ワークグループの一覧。tpch-duck のエンジンは DuckDB](https://images.ryu-ki-learn.com/athena-duckdb-preview/console-workgroups.png)

テーブルは、`tpch-v3` で `CREATE EXTERNAL TABLE` を流して、Glue Data Catalog に作りました。DuckDB のワークグループからも、このテーブルをそのまま読めました。

https://docs.aws.amazon.com/athena/latest/ug/duckdb-glue-catalog.html

### 比べ方

TPC-H には Q1〜Q22 の番号が付いた22個のクエリがあります。そこから、1つのテーブルを集計するもの（Q1・Q6）と、いくつかのテーブルをつなげるもの（Q3・Q5・Q18）の5つを選びました。同じ SQL が、どちらのエンジンでもそのまま動きます。

5つのクエリを2つのエンジンで交互に流し、3周しました。前の結果を使い回す機能は使っていません。時間は Athena が返すクエリ全体の時間で、3回の中央値です。

料金は、これまでのエンジンは読んだ量（最低10MB）から、DuckDB は DPU の数 × 時間から計算しました。

## 結果

### 速さと料金

結果は次の通りです。

![これまでのエンジンと DuckDB の時間と料金の比較](https://images.ryu-ki-learn.com/athena-duckdb-preview/chart-v3-vs-duckdb-tpch-sf10.png)

| クエリ | 時間（これまで） | 時間（DuckDB） | 料金（これまで） | 料金（DuckDB） |
| --- | -------: | ---------: | -------: | ---------: |
| Q1  |     5.3秒 |       2.9秒 |  0.19セント |    0.19セント |
| Q3  |     3.2秒 |       2.3秒 |  0.20セント |   0.011セント |
| Q5  |     3.1秒 |       3.7秒 |  0.24セント |    0.41セント |
| Q6  |     3.6秒 |       1.7秒 |  0.17セント |   0.008セント |
| Q18 |     4.6秒 |       2.3秒 |  0.10セント |   0.011セント |

DuckDB は5つのクエリのうち4つで速くなり、Q5 だけ遅くなりました。料金は、Athena がクエリごとに決める DPU の数で大きく変わります（Q3・Q6・Q18 は1、Q1 は8、Q5 は16）。

今回の大きさでは、どちらのエンジンでもクエリ1つあたり1セントに届きません。公式の「最大2倍速く、最大50%安い」は大きなデータでの話なので、気になる方はきちんと確かめていただければと思います。

なお、コンソールで流すと、結果の欄に「Engine: DuckDB (Preview)」と出ます。

![DuckDB のワークグループで Q1 を流した結果](https://images.ryu-ki-learn.com/athena-duckdb-preview/console-query-editor-duckdb-q1.png)

使った DPU は、クエリの履歴の「Consumed DPU」の列で見られます。API では `DpuCount`（同時に使った DPU の最大）と `DpuConsumedInMillis`（DPU の数 × ミリ秒）で返ります。

![DuckDB のワークグループのクエリの履歴。Consumed DPU の列に DPU の数が出る](https://images.ryu-ki-learn.com/athena-duckdb-preview/console-recent-queries-duckdb.png)

https://docs.aws.amazon.com/athena/latest/ug/duckdb-usage-and-costs.html

### DuckDB の SQL

DuckDB のワークグループでは、DuckDB ならではの書き方がそのまま使えます。例えば `GROUP BY ALL` は、グループ分けに使う列を SELECT から自動で決める書き方です。

![DuckDB のワークグループで GROUP BY ALL を流した結果](https://images.ryu-ki-learn.com/athena-duckdb-preview/console-duckdb-group-by-all.png)

同じ SQL をこれまでのエンジンに流すと、`all` という列が見つからないとして失敗しました。順位などで行を絞る `QUALIFY` も、これまでのエンジンでは通りません。

![これまでのエンジンでは GROUP BY ALL が列の名前と読まれて失敗する](https://images.ryu-ki-learn.com/athena-duckdb-preview/cli-v3-group-by-all-error.png)

エンジンを DuckDB にしても、SQL を書き換えてくれるわけではありません。いまのクエリを移すときは、書き換えが必要になるかもしれません。

### Run on DuckDB のボタン

これまでのエンジンのワークグループでも、クエリエディタに「Run on DuckDB (Preview)」のボタンがあります。押すだけで、そのクエリを DuckDB で流せました。

![tpch-v3 のワークグループで Run on DuckDB を押して Q1 を流した結果](https://images.ryu-ki-learn.com/athena-duckdb-preview/console-run-on-duckdb.png)

隣には「Use migration agent」のボタンもありました。今回は試していません。

API でも、クエリを始めるときに `EngineVersion` で `DuckDB` を指定すると、DuckDB で実行することができます（engine override）。

https://docs.aws.amazon.com/athena/latest/ug/duckdb-engine-override.html

## ハマりどころ

ワークグループの名前には、`duckdb`・`athena-duckdb`・`athenaduckdb` を使えません（大文字と小文字は区別されません）。

https://docs.aws.amazon.com/athena/latest/ug/duckdb-workgroups.html

SQL を間違えても、クエリを始める API（StartQueryExecution）は成功を返します。失敗していることは、あとで状態を見て初めて分かります。しかも、失敗したクエリにも DPU が付きます。打ち間違えた `SELEC 1` は、履歴の Consumed DPU が4 DPU でした。

https://docs.aws.amazon.com/athena/latest/ug/duckdb-considerations-limitations.html

## おわりに

Athena の DuckDB エンジンを、東京リージョンでこれまでのエンジンと比べてみました。

Athena をはじめとして、DuckDB が思った以上にしっかりAWSの中に組み込まれていきそうで今後も楽しみです。

ありがとうございました。
