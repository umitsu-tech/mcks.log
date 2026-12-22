---
title: "【AWS Emulator】Docker で立てた AWS Emulator を DynamoDB で使ってみた"
description: "突然ですが、2026年11月に AWS から AWS Emulator が出ました。AWS アカウントも追加の料金もいりません。"
pubDate: 2026-12-22
tags: ['AWS', 'AWSEmulator', 'ClaudeCode', 'Docker', 'DynamoDB']
qiitaId: 3f8dfd6108ba556526dd
importedDate: 2026-12-22
qiitaStats:
  views: 28
  likes: 0
  stocks: 0
  fetchedAt: 2026-12-22
---

## はじめに

突然ですが、2026年11月に AWS から AWS Emulator が出ました。AWS アカウントも追加の料金もいりません。

個人開発しているツールで DynamoDB を使っており、そちらでの検証やテストを試すとどんな感じになるのか気になるので試してみます。

## 前提環境

| 項目 | 内容 |
|---|---|
| PC | デスクトップ PC（Windows の WSL 2） |
| OS | Ubuntu 24.04.2 LTS |
| Docker | 28.2.2 |
| AWS Emulator | 1.0.823 |
| AWS CLI | 2.32.3 |
| jq | 1.7.1 |
| Node.js | 26.13.1 |
| AWS SDK for JavaScript | v3（3.1172.0） |
| Claude Code | 2.1.332 |

:::note
AWS Emulator は1日に何度も更新されていて、試した11月29日だけでも7回リリースが出ていました。試される場合は公式ドキュメントなどを参考にしてください。
:::

## 今回やりたいこと

Docker で立てた AWS Emulator に、個人開発しているツールのテーブルを作って使ってみます。やることは次の4つです。見出しの番号は図と同じです。

![この記事でやること](https://images.ryu-ki-learn.com/aws-emulator-trial/article-flow.png)

## AWS Emulator とは

AWS Emulator は、AWS の API を手元で受けるエミュレーターです。本物の AWS と同じところ・違うところは次の通りです。

| 項目 | 本物の AWS | AWS Emulator |
|---|---|---|
| 呼び方 | AWS CLI・SDK からの API の呼び出し | そのまま（変えるのは接続先だけ） |
| アカウントと料金 | 自分のアカウント・利用料金 | アカウント `000000000000` のみ・追加の料金なし |
| 権限のチェック | IAM・バケットポリシーなどで判定 | 本物と同じようには判定しない（起動時に作られる鍵のリクエストは断られず、バケットポリシーも見ない） |
| テーブルなどの中身 | 削除するまで保持 | メモリだけ（停止で消去） |
| データの送信 | ― | 使い方とエラーの匿名データを送信（デフォルト）／今回は `EMULATOR_TELEMETRY=off` で停止 |

どこまで本物と同じかは、本物の AWS で作ったテスト（fidelity tests）でリリースごとに採点され、公開されています。採点のファイル（`scores.json.gz`）は、GitHub のリリースごとに付いています（下の画像は2026年12月17日に開いたものです）。

![GitHub のリリースに付いている採点のファイル](https://images.ryu-ki-learn.com/aws-emulator-trial/github-release-assets.png)

https://docs.aws.amazon.com/emulator/latest/userguide/what-is-service.html

https://docs.aws.amazon.com/emulator/latest/userguide/security.html

https://docs.aws.amazon.com/emulator/latest/userguide/fidelity.html

https://github.com/aws/aws-emulator/releases

## ① AWS Emulator の起動

![AWS Emulator の起動](https://images.ryu-ki-learn.com/aws-emulator-trial/emulator-startup.png)

Linux では RPM や Debian のパッケージでも入れられますが、今回は Docker で動かしました。公開されているイメージは無いので、公式ドキュメントの Dockerfile を空のフォルダに置いてイメージを作ります。

https://docs.aws.amazon.com/emulator/latest/userguide/getting-started-docker.html

```bash
docker build -t aws-emulator .
mkdir -p ~/.aws/emulator
docker run -d --rm --name aws-emulator --user "$(id -u):$(id -g)" \
  --memory=2g --memory-swap=2g \
  -p 127.0.0.1:9297:9297 \
  -e HOME="$HOME" -e EMULATOR_TELEMETRY=off \
  -v "$HOME/.aws/emulator:$HOME/.aws/emulator" \
  aws-emulator -p 9297
```

## ② 接続先の切り替え

![接続先の切り替え](https://images.ryu-ki-learn.com/aws-emulator-trial/env-switch.png)

自作ツールは Node.js で動くので、公式ドキュメントの環境変数に `NODE_EXTRA_CA_CERTS` を足してファイルにまとめ、コマンドごとにサブシェルで読み込みます。

```bash:~/.aws/emulator/9297.env
export AWS_ENDPOINT_URL=https://127.0.0.1:9297
export AWS_SHARED_CREDENTIALS_FILE=$HOME/.aws/emulator/9297/emulator_credentials
export AWS_CONFIG_FILE=$HOME/.aws/emulator/9297/config
export AWS_CA_BUNDLE=$HOME/.aws/emulator/9297/ca.pem
export NODE_EXTRA_CA_CERTS=$HOME/.aws/emulator/9297/ca.pem
export AWS_EC2_METADATA_DISABLED=true
export AWS_DISABLE_HOST_PREFIX_INJECTION=true
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION=us-east-1
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_PROFILE
```

https://docs.aws.amazon.com/emulator/latest/userguide/point-sdk-to-emulator.html

```bash
( . ~/.aws/emulator/9297.env && aws sts get-caller-identity )
```

アカウントが `000000000000` なら、エミュレーターに届いています。ほかの値が出たら本物の AWS につながっているので、そこで止めます。

## ③ テーブルの作成と自作ツールでの確認

![テーブルの作成から画面で見るまで](https://images.ryu-ki-learn.com/aws-emulator-trial/state-table-flow.png)

自作ツールが使う3つのテーブルを AWS CLI で作り、ツールからデータを入れて、画面で見てみます。ツールのコードは変えず、接続先は②の環境変数、テーブルの名前などはツールの設定ファイルで渡しました。

```bash
( . ~/.aws/emulator/9297.env
aws dynamodb create-table --table-name OshiRe-StateItems \
  --attribute-definitions AttributeName=id,AttributeType=S \
  --key-schema AttributeName=id,KeyType=HASH \
  --provisioned-throughput ReadCapacityUnits=5,WriteCapacityUnits=5
# 残りの2つ（ソートキーつき、GSI つき）も同じように作る（略）
)
```

https://docs.aws.amazon.com/cli/latest/reference/dynamodb/create-table.html

ツールからの読み書き（Scan・GetItem・TransactWriteItems）は、そのまま動きました。

:::note warn
テーブルを作った直後にデータを入れると、23〜30秒かかりました。容量を1にしたテーブルへ30件を同時に書くと26件が `ProvisionedThroughputExceededException` で断られたので、書き込みの容量まで真似ているようです。作ってから2分半ほどおくと、0.15秒ほどで終わりました。ここは試した 1.0.823 での話で、翌日に 1.0.888 で試すと再現しませんでした。
:::

ツールの画面は S3 のバケットも読むので、バケットも1つ作ってから起動すると、エミュレーターのデータで画面が動きました（下の画面は2026年12月16日に 1.0.1287 で撮ったものです）。

![エミュレーターにつないだ自作ツールの画面](https://images.ryu-ki-learn.com/aws-emulator-trial/board-on-emulator-cropped.png)

エミュレーターを起動し直すと、テーブルもバケットも消え、画面は `NoSuchBucket` で起動しなくなりました。

## ④ Map のキーの並びの確認

個人開発のツールを本物の DynamoDB で動かしたとき、Map のキーが書いた順とは違う並びで返ってきました。エミュレーターでも同じ並びで返るかを試しました。

そのツールでは、この並びに頼ったコードが本物で壊れたことがあります。DynamoDB の公式ドキュメントでも、Map は順序のない名前と値の集まりと説明されています。

https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.NamingRulesDataTypes.html

試し方は、4つのキーを持つ Map を `ledger`、`section`、`discord_ids`、`related` の順に書いて読み返すだけです。

```bash
( . ~/.aws/emulator/9297.env
aws dynamodb put-item --table-name OshiRe-StateItems \
  --item '{"id":{"S":"test:map-order"},"refs":{"M":{"ledger":{"S":"tasks.md"},"section":{"S":"未完了"},"discord_ids":{"L":[]},"related":{"L":[]}}}}'
aws dynamodb get-item --table-name OshiRe-StateItems --key '{"id":{"S":"test:map-order"}}' \
  --output json | jq -c '.Item.refs.M | keys_unsorted'
)
```

https://docs.aws.amazon.com/cli/latest/reference/dynamodb/put-item.html

https://docs.aws.amazon.com/cli/latest/reference/dynamodb/get-item.html

本物と同じなら、手元で本物を見たときと同じアルファベット順の `["discord_ids","ledger","related","section"]` が返るはずです。

```text
# 実行結果（同じ項目を5回読んだとき。5回ともこの並び）
["discord_ids","section","ledger","related"]

# 実行結果（put-item で書き直すたびに読んだとき）
["ledger","related","section","discord_ids"]
["ledger","section","discord_ids","related"]
["related","discord_ids","section","ledger"]
```

書いた順と、本物・エミュレーターで返った並びを並べると次の通りです。

| | キーの並び |
|---|---|
| 書いた順 | `ledger, section, discord_ids, related` |
| 本物の DynamoDB（手元で見たとき） | `discord_ids, ledger, related, section`（アルファベット順） |
| AWS Emulator（同じ項目を5回読んだとき） | `discord_ids, section, ledger, related`（5回とも同じ） |
| AWS Emulator（書き直すたびに読んだとき） | 書き直すたびに別の並び |

並び方は本物と違いましたが、書いた順で返るとは限らない点は同じです。直す前のツールで試すと、エミュレーターでも、変えていないデータを「変わった」と判定する不具合が出たので、並びに頼ったコードには手元でも気づけます。

## 使ってみてわかったこと

Docker で立てた AWS Emulator を DynamoDB で使ってみて、良かったところは次の通りです。

- AWS アカウントも追加の料金も不要で、`aws login` もせずに試せた
- 呼び方はそのままで、接続先の環境変数と設定ファイルだけで、自作ツールのコードを変えずに動いた
- Docker のコンテナ1つで立ち、止めればすべて消えるので、消し忘れを気にしなくて済んだ
- 試した 1.0.823 では書き込みの容量まで真似ていて、容量を1にしたテーブルではスロットリングで断られた

気をつけるところは次の通りです。

- 権限のチェックは本物と同じようには動かない（起動時に作られる鍵のリクエストは断られず、バケットポリシーも見ない）
- 中身はメモリだけで、起動し直すとテーブルもバケットも消える（自作ツールの画面は `NoSuchBucket` で起動しなくなった）
- 試した 1.0.823 では、テーブルを作った直後にデータを入れるのに23〜30秒かかった
- Map のキーの並びのように、本物と違う振る舞いがある
- リリースが頻繁なので（試した11月29日だけで7回）、試すときは公式ドキュメントとリリースを見ておく

エミュレーターで通っても、本物で1回は確かめるのがよさそうです。

試す前に、公式の aws-emulator スキルで Claude Code に動くかを見てもらった判定は WILL NOT WORK でした（未確認の操作が残ったため）。ただ、実際に自作ツールを動かすと、未確認だった TransactWriteItems も動いたので、判定は自分で動かして確かめる場所の目印に使うのがよさそうです。

https://docs.aws.amazon.com/emulator/latest/userguide/check-project.html

## おわりに

以上、AWS Emulator を Docker で動かしてみました。

今後は、CDK のデプロイの先をエミュレーターにするところまで試しつつ、テストなどで有効に使っていければと思います。

ありがとうございました。
