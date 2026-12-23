---
title: "【Wireshark】AWS 上の通信をキャプチャして覗いてみた"
description: "突然ですが、AWS 上の通信の中身を見たことはありますか？"
pubDate: 2026-12-24
tags: ['AWS', 'TrafficMirroring', 'Wireshark', 'tcpdump', 'vpc']
qiitaId: c5d4905a3325d2a061fb
importedDate: 2026-12-24
qiitaStats:
  views: 8
  likes: 0
  stocks: 0
  fetchedAt: 2026-12-24
---

## はじめに

突然ですが、AWS 上の通信の中身を見たことはありますか？

この記事では、EC2 に出入りする通信をコピーしてファイルに保存（キャプチャ）し、Wireshark で中身を確認してみたいと思います。Wireshark は、通信の中身を画面で見られるツールです。

見てみるのは、以前の記事で作ったハンズオン環境の通信です。

https://qiita.com/ryu-ki/items/222e0318ddb84b11fb82

:::note
通信の中身が見えてしまうので、使う人が私1人だけの検証用の環境で試しています。
:::

## 前提環境

| 項目 | 内容 |
|---|---|
| リージョン | ap-northeast-1（東京） |
| EC2 | t4g.small を2台（コピー元とコピー先） |
| OS | Amazon Linux 2023 |
| tcpdump | 4.99.1 |
| Wireshark | 4.6.10 |
| AWS CLI | 2.32.3 |
| 試した日 | 2026年12月8日 |

https://www.wireshark.org/download.html

## 今回やりたいこと

ハンズオン環境では、1台の EC2 で次の2つが動いています。

- code-server（ブラウザで使える VS Code）
- AI エージェントと、エージェントに質問するための UI（code-server を経由して開く）

ブラウザからのアクセスは、ALB を通って EC2 に届きます。エージェントに質問すると、EC2 から Amazon Bedrock のモデルが呼び出されます。この EC2 に出入りする通信を、次の構成で見てみます。

![キャプチャの構成](https://images.ryu-ki-learn.com/wireshark-traffic-mirroring/mirror-overview.png)

やることは次の3つです。

1. EC2 に出入りする通信を、別の EC2 にコピーする（VPC Traffic Mirroring）
2. コピーされてきた通信を、ファイルに保存する（tcpdump）
3. ファイルを手元の PC で開いて、中身を見る（Wireshark）

以降は図に合わせて、コピー元をソースの EC2、コピー先をターゲットの EC2 と呼びます。

自分の EC2 なので、中で直接 tcpdump を実行してもキャプチャはできます。今回は、ソースの EC2 に手を入れずに済む Traffic Mirroring を使いました。

キャプチャしたファイルの中身は tcpdump でも読めますが、見たい通信だけに絞ったり、接続先を一覧に並べたりするのは Wireshark のほうが楽です。AWS の通信を Wireshark で見てみたかった、というのもあります。

## VPC Traffic Mirroring とは

VPC Traffic Mirroring は、EC2 に出入りする通信をコピーして、別の EC2 などに送る機能です。コピーの単位は、EC2 の通信の出入り口にあたる ENI（ネットワークインターフェース）です。

設定に登場するのは次の4つです。

| 名前 | 役割 |
|---|---|
| ソース | コピー元の ENI |
| ターゲット | コピーの送り先（別の EC2 の ENI など） |
| フィルター | どの通信をコピーするかのルール |
| セッション | 上の3つの組み合わせ |

料金は、東京リージョンではセッション1時間あたり0.018ドルで、セッションを削除するまでかかります。データ転送の料金は別です。

https://docs.aws.amazon.com/vpc/latest/mirroring/what-is-traffic-mirroring.html

https://aws.amazon.com/vpc/pricing/

## キャプチャの準備

### ターゲットの EC2 の用意

コピーを受け取るための EC2 を、ソースの EC2 と同じサブネットに1台立てます。

コピーされたパケット（通信を小さく区切ったもの）は、ターゲットの EC2 宛ての別のパケットに包まれて届きます。元のパケットに書かれている宛先は、ターゲットの EC2 ではないためです。この包み方を VXLAN といい、UDP の4789番ポートを使います。

![元のパケットが VXLAN で包まれてターゲットの EC2 に届く図](https://images.ryu-ki-learn.com/wireshark-traffic-mirroring/vxlan-encapsulation.png)

そのため、ターゲットの EC2 のセキュリティグループでは、ソースの EC2 からの UDP 4789番だけを許可しました。

Traffic Mirroring で届くパケットの形は、AWS の公式ドキュメントで説明されています。VXLAN そのものの仕様は RFC 7348 です。

https://docs.aws.amazon.com/vpc/latest/mirroring/traffic-mirroring-packet-formats.html

https://datatracker.ietf.org/doc/html/rfc7348

### Traffic Mirroring の設定

AWS CLI で、ターゲット、フィルター、セッションの順に作ります。

フィルターは、ルールが無いと何もコピーしません。今回はすべてコピーしたいので、受信（`ingress`）と送信（`egress`）のルールを1つずつ足しました。

```bash
# ターゲット（ターゲットの EC2 の ENI）
aws ec2 create-traffic-mirror-target \
  --network-interface-id eni-0fedcba9876543210

# フィルター（受信と送信をすべてコピーする）
aws ec2 create-traffic-mirror-filter
for dir in ingress egress; do
  aws ec2 create-traffic-mirror-filter-rule \
    --traffic-mirror-filter-id tmf-0123456789abcdef0 \
    --traffic-direction "$dir" \
    --rule-number 100 \
    --rule-action accept \
    --source-cidr-block 0.0.0.0/0 \
    --destination-cidr-block 0.0.0.0/0
done

# セッション（ソースの EC2 の ENI と、上の2つを組み合わせる）
aws ec2 create-traffic-mirror-session \
  --network-interface-id eni-0123456789abcdef0 \
  --traffic-mirror-target-id tmt-0123456789abcdef0 \
  --traffic-mirror-filter-id tmf-0123456789abcdef0 \
  --session-number 1
```

https://docs.aws.amazon.com/vpc/latest/mirroring/traffic-mirroring-getting-started.html

https://docs.aws.amazon.com/cli/latest/reference/ec2/create-traffic-mirror-session.html

### tcpdump でのキャプチャ

ターゲットの EC2 に届いたパケットを、tcpdump でファイルに保存します。tcpdump は通信を記録するコマンドで、Amazon Linux 2023 の AMI に最初から入っていました。

```bash
tcpdump -i ens5 -nn -U -Z root -w /var/tmp/mirror.pcap udp port 4789
```

`-i` は記録するネットワークインターフェース、`-w` は保存先のファイルです。最後の `udp port 4789` で、コピーされてきたパケットだけに絞っています。

https://www.tcpdump.org/manpages/tcpdump.1.html

コマンドは、Systems Manager の Run Command から、バックグラウンドで実行しました（`systemd-run` を使っています）。

https://docs.aws.amazon.com/systems-manager/latest/userguide/run-command.html

キャプチャしているあいだに、次の2つを行いました。

- ブラウザで code-server を開いてログインする
- エージェントに「貸し出せるプロジェクターはある？」と質問する

1分ほどで tcpdump を止めると、3,008パケット、約8.9MB のファイルになりました。これを、S3 のバケットを経由して手元の PC に持ってきました。

## Wireshark での確認

### Wireshark の画面の見方

以下は、ファイルを Wireshark で開き、HTTP の通信だけに絞った画面です（列と欄は一部を隠しています）。

![VXLAN の中に元のパケットが入っている画面](https://images.ryu-ki-learn.com/wireshark-traffic-mirroring/vxlan-layers.png)

上半分がパケットの一覧で、1行が1つのパケットです。下半分には、選んだパケットの中身が表示されます。絞り込みには、画面の上にある表示フィルターの欄を使います（ここでは `http`）。

下半分の `Virtual eXtensible Local Area Network` の行が、先ほどの VXLAN です。この行より上が包んでいる外側のパケット、下がコピーされた元のパケットです。

画面の `user01` はソースの EC2、`mirror-target` はターゲットの EC2 です。一覧で選んでいるのは60番の `GET /login` で、VXLAN の行より下を見ると、送信元（`Src`）が `alb`、宛先（`Dst`）が `user01`、宛先のポート（`Dst Port`）が8080だとわかります。EC2 と ALB の IP アドレスと MAC アドレスは、例示用の値に置き換えています。

### 中身が読める ALB と EC2 のあいだの通信

ブラウザから ALB までは、HTTPS で暗号化されています。今回の環境では ALB が暗号化を解き、EC2 には HTTP で送っています。HTTP は暗号化されていないので、コピーしたパケットから中身をそのまま読めます。

例えば、以下は code-server のログイン画面です。

![code-server のログインの画面](https://images.ryu-ki-learn.com/wireshark-traffic-mirroring/code-server-login.png)

ここでログインしたときの通信が、上の Wireshark の画面の109番にある `POST /login` です。この中には、入力したパスワードの項目（`password`）も、暗号化されずに入っていました（値は表示していません）。

Traffic Mirroring を設定できる人は、ソースの EC2 にログインしなくても、自分が使える EC2 にコピーを送れば、ここまで見えてしまいます。`ec2:CreateTrafficMirrorSession` などの権限を誰に渡すかは、気をつけたほうがよさそうです。

https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonec2.html

### 接続先だけがわかる Bedrock への通信

次は、エージェントに質問したときの通信です。

![エージェントに質問した画面](https://images.ryu-ki-learn.com/wireshark-traffic-mirroring/handson-ui-question.png)

EC2 と Bedrock のあいだは HTTPS で暗号化されているので、この通信からは質問や答えの中身を読めません（ブラウザから送った質問のほうは、ALB と EC2 のあいだを HTTP で通っています）。

ただ、どこに接続しているかはわかります。HTTPS では、暗号化を始める前に、ClientHello というメッセージを接続先に送ります。今回の通信では、この中に接続先のホスト名（SNI）がそのまま入っていました。

接続先は DNS の問い合わせからもわかるので、表示フィルターに `dns || tls.handshake.type == 1`（DNS または ClientHello）と入れてみました。`SNI=` のうしろが、接続先のホスト名です。

![ClientHello の SNI の一覧](https://images.ryu-ki-learn.com/wireshark-traffic-mirroring/clienthello-sni.png)

`bedrock-runtime.ap-northeast-1.amazonaws.com` が、モデルを呼び出すときの接続先です。ほかの3つは、何が送っているのかを確認していません。

### コピーされなかった通信

表示フィルターに `dns` も入れたのに、DNS の問い合わせは1つも出てきませんでした。ほかも確認すると、次の3つがファイルに入っていませんでした。

| 通信 | 内容 | コピーされなかった理由 |
|---|---|---|
| インスタンスメタデータ | EC2 が自分の情報を取得する通信 | Traffic Mirroring の対象外 |
| DNS | ホスト名から IP アドレスを調べる通信 | フィルターに DNS 用の指定（`amazon-dns`）が必要（推測） |
| code-server からエージェントの UI | 同じ EC2 の中の通信 | ENI を通らない |

https://docs.aws.amazon.com/vpc/latest/mirroring/traffic-mirroring-network-limitations.html

https://docs.aws.amazon.com/vpc/latest/mirroring/create-traffic-mirroring-filter.html

## 片付け

セッションを削除するまで料金がかかるので、セッションから順に削除します。

```bash
aws ec2 delete-traffic-mirror-session --traffic-mirror-session-id tms-0123456789abcdef0
aws ec2 delete-traffic-mirror-target --traffic-mirror-target-id tmt-0123456789abcdef0
aws ec2 delete-traffic-mirror-filter --traffic-mirror-filter-id tmf-0123456789abcdef0
```

https://docs.aws.amazon.com/cli/latest/reference/ec2/delete-traffic-mirror-session.html

そのあと、ターゲットの EC2 とハンズオン環境も削除しました。キャプチャしたファイルにはパスワードがそのまま入っているので、S3 に置いたものも含めて忘れずに削除します。

## おわりに

以上、AWS 上の通信を Traffic Mirroring でキャプチャして、Wireshark で確認してみました。

以前も Wireshark を使ったことはあるのですが、AWS での通信を見たのは初めてだったので面白かったです。

色々調べながらさわったものの、まだまだ知識があやふやな部分もあります。
もし記事に誤り等があればご指摘ください。訂正いたします。

ありがとうございました。
