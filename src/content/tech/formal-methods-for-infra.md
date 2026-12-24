---
title: "【形式手法】インフラ運用で人の判定をどこまで減らせるのか考えてみる"
description: "最近 Lean を触ってみたり、AWS の発表で自動推論という言葉を見かけたりして、形式手法が気になっています。"
pubDate: 2026-12-25
tags: ['AWS', '形式手法', 'IAM', 'Anthropic', '運用']
qiitaId: 1b4f0c04698ffa57bf3f
importedDate: 2026-12-25
qiitaStats:
  views: 16
  likes: 0
  stocks: 0
  fetchedAt: 2026-12-25
---

## はじめに

最近 Lean を触ってみたり、AWS の発表で自動推論という言葉を見かけたりして、形式手法が気になっています。

https://qiita.com/ryu-ki/items/5e9dcdd343b537433ccc

この記事では、AWS と Anthropic の形式手法の話を整理して、インフラの運用でどう使えるのかを考えてみます。

:::note
本記事は2026年12月時点の内容です。
:::

## 形式手法とは

NASA のページでは、形式手法は、ソフトウェアやハードウェアの仕様を書いたり、設計や検証をしたりするための数学的に厳密な技術とツールだと説明されています。

https://shemesh.larc.nasa.gov/fm/fm-what.html

これだけだとイメージしにくいので、テストと比べてみます。

| | テスト | 形式手法での検証 |
|---|---|---|
| 調べる範囲 | 用意したケース | 数式で表した範囲の全パターン |
| 問題があるとき | 失敗したケース | 条件が崩れる例（反例） |
| 見つけられないもの | 思いつかなかったケース | 数式に表していないこと |

例えば「このバケットは外から見えないか」を確かめたいとき、テストではいくつかのリクエストを試します。形式手法では、ポリシーを数式に直して、許可されるリクエストが1つでもあるかを調べます。

これを自動でやるものは自動推論（automated reasoning）と呼ばれていて、AWS の資料ではこちらの言葉がよく出てきます。

## AWS の形式手法

AWS は自動推論を使っているサービスや機能を次のページにまとめています。

https://aws.amazon.com/security/provable-security/

インフラの運用に関係しそうなものを並べてみます。

| 名前 | 確かめられること |
|---|---|
| IAM Access Analyzer | 外部からアクセスできるリソース<br>ポリシーで許可される操作 |
| S3 Block Public Access | バケットが公開になっていないか |
| VPC Network Access Analyzer | 意図しない通信の経路 |
| VPC Reachability Analyzer | 2点間の到達性と届かない原因 |
| AWS Greenlight（プレビュー） | AI エージェントの操作を縛るルールの抜け |

IAM の場合、裏側では Zelkova というエンジンが動いています。AWS のブログでは、IAM Policy Simulator は個別のリクエストを試すもので、Zelkova はありえるすべてのリクエストについて調べるもの、と説明されています。

https://aws.amazon.com/blogs/security/protect-sensitive-data-in-the-cloud-with-automated-reasoning-zelkova/

また、AWS 自身も、失敗したときの影響が大きいところに形式手法を使っています。毎秒10億回呼ばれる認可エンジンの作り直しや、EC2 の仮想マシンどうしを分離する部分の検証がその例です。

https://www.amazon.science/publications/formally-verified-cloud-scale-authorization

https://www.amazon.science/blog/ec2s-formally-verified-isolation-engine-provides-mathematical-assurance-of-virtual-machine-isolation

## Anthropic の形式手法

ここまでに並べた AWS のサービスは、IAM ポリシーやネットワークの設定に問題が無いかを確かめるものでした。Anthropic は、AI が書いたコードに問題が無いかを確かめるために、形式手法を使おうとしています。

12月21日の記事では、人が全部の行を読むことに頼らずに AI を監督する方法の1つとして、形式検証（形式手法を使った検証）が挙げられていました。人は、プログラムがすべきことを書いた短い仕様を確認します。AI はコードと、コードが仕様を満たすことの証明を書き、証明が正しいかは専用のツールが決定論的に（同じ入力なら同じ結果になるように）チェックします。

https://www.anthropic.com/research/ai-changing-ai-research

10月には、実際に Claude に証明を書かせた結果も公開されています。123個の OSS ライブラリにある239個のテスト用の入り口を対象に、見つけたバグを直したうえで、64MB までのどんな入力でもクラッシュしないことを証明したそうです（RISC-V 向けにビルドしたプログラムでの結果です）。証明は約1.8億行ありますが、人が読む必要はほとんど無いとのことです。

https://www.anthropic.com/research/formal-verification

設定とコードで確かめるものは違いますが、人が全部を読むかわりに「こうなっていてほしい」という条件を決めて、満たしているかを決定論的に確かめるところは同じです。

## 運用を任せる AI の権限の確認

ここからは、実際に IAM Access Analyzer のカスタムポリシーチェックを試してみます。

障害対応を任せる AI エージェントに、IAM ポリシーを渡す場面を考えます。守りたい条件は「RDS の DB を消せないこと」です。

条件は、次のように許可したくない操作を並べて書きます。

```json:access.json
[
  {
    "actions": ["rds:DeleteDBInstance", "rds:DeleteDBCluster"]
  }
]
```

確かめたいポリシーと一緒に渡すと、結果が返ってきます。ポリシーを実際に作ったり、ロールに付けたりする必要はありません。

```bash
aws accessanalyzer check-access-not-granted \
  --policy-type IDENTITY_POLICY \
  --policy-document file://policy.json \
  --access file://access.json
```

https://docs.aws.amazon.com/cli/latest/reference/accessanalyzer/check-access-not-granted.html

5つのポリシーで試した結果がこちらです。

| ポリシーの中身 | 結果 |
|---|---|
| `rds:Describe*` と `rds:RebootDBInstance` などを許可 | PASS |
| `rds:D*` と `rds:RebootDBInstance` などを許可 | FAIL |
| `NotAction` で IAM と Organizations 以外を許可 | FAIL |
| `rds:*` を許可して `rds:Delete*` を拒否 | PASS |
| `rds:*` を許可して `env=prod` のタグが付いた DB だけ `rds:Delete*` を拒否 | FAIL |

`rds:D*` を許可したポリシーの結果は次の通りです。

```json
{
    "result": "FAIL",
    "message": "The policy document grants access to perform one or more of the listed actions.",
    "reasons": [
        {
            "description": "One or more of the listed actions in the statement with index: 0.",
            "statementIndex": 0
        }
    ]
}
```

`rds:D*` のポリシーと `NotAction` のポリシーには `Delete` という文字がどこにも出てきませんが、DB を消す操作を許可しています。反対に、`rds:Delete*` を拒否したポリシーは `rds:*` と書いてあっても DB を消す操作を許可していません。文字を探すだけのチェックだと間違えそうなところをちゃんと見分けてくれました。

`env=prod` のタグで守るポリシーは、本番の DB を守れているように見えます。ただ、タグを付け忘れた DB は守られないので条件を満たしません。さらに、`rds:*` にはタグを外す操作も含まれるので、本番の DB でもタグを外してから消されるおそれがあります。人がレビューしていたら見落としそうです。

1つ注意したいのは、このチェックで見ているのは渡したポリシー1つだけということです。ロールに別のポリシーも付いているなら、そちらも確かめる必要があります。

変更前と変更後のポリシーを渡して、権限が広がっていないかを確かめる `check-no-new-access` もあります。`rds:Describe*` を `rds:D*` に変えた場合と、拒否を `env=prod` のタグが付いた DB だけに絞った場合で試すと、どちらも FAIL になりました。もとのポリシーに問題が無ければ、AI がポリシーを直すたびに流しておいて、権限が広がる変更だけを人が見る形にできそうです。

Terraform のテンプレートに含まれる IAM ポリシーに、同じチェックをかけられるツールも公開されています（私はまだ試していません）。

https://github.com/awslabs/terraform-iam-policy-validator

料金は1回0.002ドルです。まれに判定しきれないときは、FAIL になると説明されています。

https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-checks-validating-policies.html

https://aws.amazon.com/iam/access-analyzer/pricing/

## 運用での人の判定

個人的には、人が判定するところはできるだけ少なくしたいです。

コードの世界では、すでにそうなってきています。Claude Code の開発チームのレビューを紹介したブログでも、このスピードで出していると人が1行ずつレビューするのはかなり難しい、と書かれていました。信頼している人が出したリスクの低い変更なら、自動チェックだけでマージしてよいかをリポジトリの担当者が決められるそうです。

https://claude.dev/blog/solving-code-review-at-anthropic/

では、失敗したときの影響が大きいインフラ運用の現場でも同じことができるのでしょうか。

### 決定論的に確かめられそうな判定

起きてはいけないことを条件として書けるものは、決定論的に確かめられそうです。

| 場面 | 条件の例 | 確かめる方法 |
|---|---|---|
| 権限の変更 | DB を消せない<br>前より権限が広がらない | IAM Access Analyzer |
| ネットワークの変更 | インターネットから DB に届かない | VPC Network Access Analyzer |
| AI エージェントの操作 | 本人確認なしでパスワードをリセットしない | AWS Greenlight |

こうすると、操作のたびに人が承認する必要は無くなりそうです。人が見るのは、条件を決めるときと、条件を破る方法が見つかったときだけです。

![操作のたびに人が承認する形と、人が条件を決めて決定論的に確かめる形の比較](https://images.ryu-ki-learn.com/formal-methods-for-infra/human-judgement-flow.png)

### 人に残りそうな判定

一方で、次の3つは人に残りそうです。

1つ目は、条件を決めることです。10月の Anthropic の記事にも、形式検証済みはバグが無いという意味ではなく、仕様が現実に合っているかまでは証明をチェックするツールにはわからない、とあります。

2つ目は、条件に書けないことです。DB を消せないことは確かめられても、障害のときに DB を再起動するべきだったのかまでは確かめられません。

3つ目は、チェックしても結論が出なかったものです。Greenlight のドキュメントには、成り立つとも成り立たないとも言えない Inconclusive という結果があると書かれています。

https://docs.aws.amazon.com/greenlight/latest/userguide/limitations.html

以前、AWS 公式のヘルプデスクのサンプルで Greenlight を試したときも、手順書の中に、ルールでは守れない要件が20件見つかりました。

次の画面は、そのうちの1つです。「1つのインシデントで2つ以上のアカウントをリセットしない」という要件に対して、ルールでは2つ目のリセットを止められない操作の順番を見つけてくれています。

![ルールでは2つ目のアカウントのリセットを止められない6回の呼び出し](https://images.ryu-ki-learn.com/formal-methods-for-infra/greenlight-counterexample.png)

全部を任せられるわけではありませんが、どこが守れていないのかを先に教えてくれるので、人が見るべきところは絞れそうです。

### 影響の大きい分野での自律化

影響の大きい分野ほど AI には任せにくそうですが、整理してみると、形式手法とは相性が良いのかもしれません。DB を消さない、外に公開しない、承認なしに権限を付けないなど、起きてはいけないことがはっきりしているからです。

起きてはいけないことを先に決定論的なルールで塞いでおけば、その内側の調査や復旧は AI に任せやすくなります。元に戻せない操作だけは人の承認を残す、くらいから始めるのがよさそうです。

## おわりに

以上、AWS と Anthropic の形式手法の話を整理して、インフラの運用でどう使えるのかを考えてみました。

形式手法というと難しそうですが、IAM Access Analyzer のように、数式を書かずに使えるものがすでにあります。まずは、守りたい条件を1つ書いてみるところから始めてみるのもいいかもしれません。

ありがとうございました。
