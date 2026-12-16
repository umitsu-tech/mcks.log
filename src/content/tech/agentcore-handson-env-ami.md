---
title: "【EC2】ハンズオンのための AMI なるべく楽にいじりたい"
description: "社内勉強会向けに、Amazon Bedrock AgentCore のハンズオン環境を Terraform で作りました。"
pubDate: 2026-12-16
tags: ['AWS', 'EC2', 'awscli', 'Bash']
qiitaId: 2a530a209190a636e91d
importedDate: 2026-12-16
qiitaStats:
  views: 9
  likes: 0
  stocks: 0
  fetchedAt: 2026-12-16
---

## はじめに

社内勉強会向けに、Amazon Bedrock AgentCore のハンズオン環境を Terraform で作りました。

受講者1人に1台の EC2 を起動し、ALB で受講者ごとに振り分けています。受講者は URL とパスワードだけで、ブラウザから EC2 の code-server にアクセスします。全体の構成は、以前の構成検討編の記事にまとめています。

https://qiita.com/ryu-ki/items/222e0318ddb84b11fb82

構成検討編で、ハンズオン専用の AMI を用意すると決めました。また、前回の code-server の記事では、code-server の設定を AMI に入れておき、受講者ごとに違う値だけを起動時に渡す方法を書きました。

https://qiita.com/ryu-ki/items/711bde30c892dac7def0

この記事では、ハンズオンの当日は EC2 を起動するだけで済むように、受講者用の AMI を AWS CLI のスクリプト1つで作り直せるようにした方法と、作るときにハマったところをまとめます。

## 動作環境

| 項目 | バージョン・設定 |
|---|---|
| AWS CLI | v2 |
| スクリプトを実行した環境 | macOS の `/bin/bash` 3.2.57 |
| ベースの AMI | Amazon Linux 2023（arm64） |
| 作業用の EC2 | t4g.small |
| ルートボリューム | 15GiB（gp3） |
| AgentCore CLI | 0.28.1 |
| リージョン | 東京（ap-northeast-1） |

:::note
本記事は2026年10月時点の内容です。最後に AMI を作ったのは2026年10月23日です。
:::

## 今回やりたいこと

ハンズオンの当日は、受講者の EC2 を起動するだけで使える状態にしたいと考えました。起動時にパッケージを入れると、人数分の EC2 が同時にダウンロードして待たされ、失敗した数台のデバッグにも張り付くことになります。

そこで、必要なものは前日までに AMI に入れておき、起動時には受講者ごとの値を渡すだけにしました。

ただ、教材や設定を直すたびに AMI を作り直すことになるので、AMI を作るまでを `scripts/build-ami.sh` というスクリプト1つにしました。1回15分ほどかかります。

## AMI に入れるもの

受講者の EC2 に配置するファイル一式（エージェントのテンプレート、ハンズオンの Web アプリ、`agentcore deploy` 用の設定）を、ここではワークスペースと呼びます。何をどこに入れるかは次の通りです。

| 中身 | 入れる場所 |
|---|---|
| code-server とその設定 | AMI |
| Node.js 22・Python 3.12・uv | AMI |
| AWS CDK・AgentCore CLI | AMI |
| ワークスペース（依存パッケージのインストールとビルドまで済ませたもの） | AMI |
| パスワード・プロジェクト名・ハンズオンの Web アプリの URL | 起動時の user_data |
| デプロイの状態（`agentcore/.cli`）と API キーなど（`agentcore/.env.local`） | どちらにも入れない |

依存パッケージのインストール（`uv sync`・`npm ci`）とフロントエンドのビルドは、AMI を作るときに済ませています。当日、受講者を待たせないためです。AgentCore CLI 0.28.1 のコードを読んだ限りでは、`agentcore/cdk` に `node_modules` があれば、当日の `agentcore deploy` でも npm install がスキップされます。

表の最後の行の2つは、私が手元でハンズオンを試したときにできるファイルです。`agentcore/.cli` には私のアカウントにデプロイしたときの状態が、`agentcore/.env.local` には API キーが入っています。これが AMI に入ると、受講者全員の EC2 に私の API キーが配布されてしまいます。

そこで、tar.gz を作るときにこの2つを除外しています。念のため、できた tar.gz の中身を `tar -tzf` で一覧にして、2つが含まれていたらスクリプトを止めるようにしました。

## build-ami.sh の流れ

流れは次の通りです。

![AMI を作るまでの流れ](https://images.ryu-ki-learn.com/agentcore-handson-env-ami/build-ami-flow-v2.png)

1. ワークスペースを tar.gz にまとめて、S3 にアップロード
2. 作業用の EC2 を起動し、user_data でセットアップのスクリプト（`setup-instance.sh`）を実行
3. SSM で `cloud-init status --wait` を実行し、セットアップの完了を待機（成否は、ログの最後の「セットアップ完了」の有無で判定）
4. 再起動して、code-server の `/healthz` とハンズオンの Web アプリの `/api/context` の応答を確認（受講者の EC2 と同じく、起動しただけでサービスが動くかの確認）
5. `create-image` で AMI を作成
6. 作業用の EC2 を削除（途中で失敗したときも、`trap cleanup EXIT` で必ず削除）
7. 新しい AMI ID を、Terraform が読む設定ファイルに書き込み

AWS CLI の `wait` は、`aws ssm wait command-executed` が約100秒、`aws ec2 wait image-available` が約10分でタイムアウトします。10分前後かかるセットアップには足りないので自分でポーリングし、AMI の作成は `wait` を最大4回繰り返しています。

https://docs.aws.amazon.com/cli/latest/reference/ssm/wait/command-executed.html

https://docs.aws.amazon.com/cli/latest/reference/ec2/wait/image-available.html

スクリプトの全体はリポジトリにあります。

https://github.com/umitsu-tech/agentcore-handson-env/blob/main/scripts/build-ami.sh

## 古い AMI の片付け

作り直すたびに、AMI とそのスナップショットが増えていきます。そこで、`--prune` を付けて実行したときだけ、新しい AMI 以外の AMI を登録解除し、スナップショットも削除するようにしました。付けなければ、古い AMI は残します。新しい AMI で受講環境が動くと確認するまでは、何かあったときに戻せるようにしておきたいためです。

AMI は登録解除しただけでは、スナップショットが残ります。そのため、`describe-images` で AMI ごとのスナップショットの ID を取得しておき、登録解除のあとに1つずつ削除しています。なお、`deregister-image` には2025年6月から `--delete-associated-snapshots` というオプションがあり、登録解除と一緒にスナップショットも削除できます。

https://docs.aws.amazon.com/cli/latest/reference/ec2/deregister-image.html

古い AMI の削除は、新しい AMI ID を設定ファイルに書き込んだあとに行います。書き込みに失敗したときに、設定に書かれたままの古い AMI を削除してしまわないためです。

## ハマったところ

### 説明文の日本語

IAM ロールを作るとき、`iam create-role --description` に日本語の説明を入れたら ValidationError で落ちました。CreateRole の Description に使える文字は、API リファレンスで ASCII と Latin-1 の一部などに決まっています。

https://docs.aws.amazon.com/IAM/latest/APIReference/API_CreateRole.html

英語にして進むと、今度は `ec2 create-image --description` が「Character sets beyond ASCII are not supported」で落ちました。CreateImage の API リファレンスには文字の制約は書かれていませんが、実際には ASCII しか通りませんでした。

https://docs.aws.amazon.com/AWSEC2/latest/APIReference/API_CreateImage.html

一方で、タグの値（Name など）は日本語が通りました。説明文の類は、最初から英語で書いておくのが無難そうです。

### 作ったばかりのインスタンスプロファイル

作業用の EC2 のために IAM ロールとインスタンスプロファイルを作った直後の `run-instances` が、`Invalid IAM Instance Profile` で失敗しました。そこで、このエラーのときだけ10秒待って、6回まで再試行するようにしています。

IAM のユーザーガイドには、IAM の変更が反映されるまでに時間がかかることがある、という一般的な説明があります。このエラーを名指しした公式の説明は見つけられませんでしたが、作ったばかりのインスタンスプロファイルが、EC2 からはまだ見えていなかったのだと思います。

https://docs.aws.amazon.com/IAM/latest/UserGuide/troubleshoot.html#troubleshoot_general_eventual-consistency

### 変数の直後の全角文字

`echo "$BASE_AMI（..."` のように、変数の直後に全角の「（」を続けた行でスクリプトが落ちました。同じ形を `fullwidth.sh` にして手元で試すと、次の通りです。

```bash
set -u
BASE_AMI=ami-0123456789abcdef0
echo "$BASE_AMI（ルートデバイス /dev/xvda）"
```

```text
# macOS の /bin/bash 3.2.57
fullwidth.sh: line 3: BASE_AMI�: unbound variable

# Linux の bash 5.2.21
ami-0123456789abcdef0（ルートデバイス /dev/xvda）
```

macOS の bash 3.2 では、「（」の先頭のバイトが変数名の続きとして読まれ、`set -u` で止まります。次のように、変数名を波かっこで囲めば落ちません。

```bash
echo "${BASE_AMI}（ルートデバイス /dev/xvda）"
```

## おわりに

以上、ハンズオンの当日は EC2 を起動するだけで済むように、受講者用の AMI をスクリプト1つで作り直せるようにした方法と、作るときにハマったところを書いてきました。

準備をできるだけ AMI に寄せて、AMI を作るところまでをスクリプトにしておいたので、教材を直したあとも、実行して15分待てば受講者に渡せる状態に戻せました。

ハンズオンを円滑に進めることができるので個人的にはこの辺りの作業をしておくことがおすすめに感じました。

同じようなハンズオン環境を用意したい方の参考になれば幸いです。

ありがとうございました。
