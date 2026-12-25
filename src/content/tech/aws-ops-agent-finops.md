---
title: "【re:Invent 2026】FinOps Agent が AWS Ops Agent に取り込まれたので試したかったが..."
description: "re:Invent 2026 で AWS Ops Agent に取り込まれた FinOps Agent を試そうとして、FinOps の agent の作成で「Service quota reached」になるまでの手順と、途中で引っかかった点を紹介します。"
pubDate: 2026-12-03
tags: ['AWS', 'AWSOpsAgent', 'FinOps', 'reinvent2026']
qiitaId: 485def472d8947b74bab
importedDate: 2026-12-06
qiitaStats:
  views: 145
  likes: 0
  stocks: 0
  fetchedAt: 2026-12-06
---

**FinOps の agent は、1アカウント・1リージョンに1つまでのため、作成できませんでした。**

…じゃ味気ないのでそこまでの話をつらつらと書きます。

## はじめに

re:Invent 2026 で、AWS DevOps Agent が AWS Ops Agent に名前を変え、専門エージェント（Specialists）を足せるようになりました。その1つが、以前に触った FinOps Agent です。今は「AWS Ops Agent for FinOps」という名前のプレビューになっています。

https://aws.amazon.com/about-aws/whats-new/2026/12/aws-ops-agent-adds-domain-expertise/

FinOps Agent には、夏に身に覚えのない請求の調査を任せたことがあります。

https://qiita.com/ryu-ki/items/94c478b2642ac525c6c4

今回は、FinOps の agent を新しく作り、Ops Agent のチャットから専門エージェントとして呼び出すところまで試すつもりでした。ところが、FinOps の agent を作るところで「Service quota reached」になりました。今回はそこまでにして、続きは次の記事で試します。

この記事では、そこまでの手順と、途中で引っかかった点を紹介します。

## 前提環境

| 項目 | 内容 |
|------|------|
| AWS Ops Agent | 2026年12月2日時点 |
| AWS Ops Agent for FinOps | プレビュー（2026年12月2日時点） |
| リージョン | us-east-1 |
| 操作 | マネジメントコンソール、CloudShell |

:::note
FinOps は us-east-1 だけで使えます。プレビュー中は無料です。Ops Agent 本体は、チャットなどの稼働時間に応じた従量課金です。
:::

https://docs.aws.amazon.com/finops-agent/latest/userguide/connecting-to-ops-agent.html

https://aws.amazon.com/ops-agent/pricing/

## Ops Agent と FinOps の関係

名前の上では FinOps は Ops Agent の一部になりました。ただ、ドキュメントを読むと、コンソールや Web アプリは別のままで、Ops Agent からは呼び出せるようになっていました。

| 項目 | AWS Ops Agent | AWS Ops Agent for FinOps |
|------|------|------|
| 旧名 | AWS DevOps Agent | AWS FinOps Agent |
| コンソール | 別 | 別 |
| 作る単位 | Agent Space | agent（agent space） |
| つなぎ方 | Capabilities の Specialists | 1つの Agent Space に1つ |
| 対応リージョン | 15リージョン | us-east-1 だけ |

Ops Agent の Agent Space の Capabilities → Specialists で「AWS Ops Agent for FinOps」を足し、FinOps の agent を選ぶと、Ops Agent のチャットでコストの質問ができるようになります。定期レポートや自動化などの FinOps 独自の機能は、これまでどおり FinOps の Web アプリで使います。

FinOps の agent と Agent Space は、同じアカウント・同じリージョンにある必要があります。FinOps は us-east-1 だけなので、Agent Space も us-east-1 に作ることになります。

https://docs.aws.amazon.com/devopsagent/latest/userguide/specialists-finops.html

## 試したかったこと

やりたかった流れは次の通りです。

1. FinOps の前提になるサービスを有効にする
2. FinOps の agent を新しく作る（名前は finops-trial）
3. FinOps の Web アプリでコストについて質問する
4. Ops Agent の Agent Space に、FinOps を Specialists として足す
5. Ops Agent のチャットからコストについて質問する

結果から言うと、手順2の FinOps の agent の作成で止まり、手順3〜5は試せていません。

## 変える前の状態

Ops Agent のコンソールでは、左のナビゲーションに「AWS Ops Agent (旧 DevOps Agent)」と出ていました。Agent Space は、以前に作った Strands-DevOps-Demo が1つあります。

![Ops Agentのコンソール。左のメニューに「AWS Ops Agent（旧DevOps Agent）」と表示されている](https://images.ryu-ki-learn.com/aws-ops-agent-finops/01-ops-agent-agent-spaces-before.png)

FinOps のコンソールは、画面の左上に出るサービス名が「AWS Ops Agent for FinOps (preview)」に変わっていました。Agents の一覧には、夏の記事で作った cost-investigator が残っています。

![FinOpsのコンソール。左上に「AWS Ops Agent for FinOps（preview）」と表示され、agentが1件ある](https://images.ryu-ki-learn.com/aws-ops-agent-finops/02-finops-agents-before.png)

ちなみに、Ops Agent のコンソールは日本語で表示されますが、FinOps のコンソールは英語だけです。FinOps の画面を開くと、上のヘッダーまで英語に切り替わりました。

今の FinOps のドキュメントでは、agent を作る前に次の3つを有効にしておくよう案内されています。このアカウントでは、3つともまだ有効にしていませんでした。

| サービス | 状態 |
|------|------|
| Compute Optimizer | 未オプトイン |
| Cost Optimization Hub | 未登録 |
| コスト異常検出 | モニター0個 |

https://docs.aws.amazon.com/finops-agent/latest/userguide/setting-up.html

## 前提の3つの有効化

夏に cost-investigator を作ったときは、この3つの話は出てきませんでした。3つとも無効のままで agent を作れていましたが、いまはドキュメントとマネコンの作成画面で案内されるようになっています。どれも、有効にするだけなら追加の料金はかかりません。

### Compute Optimizer と Cost Optimization Hub

どちらも、ボタンを1回押すだけで有効になりました。このアカウントだけが対象で、組織全体の選択肢は出ませんでした。

Compute Optimizer は、オプトインした直後に新機能「Compute Optimizer Automation」の紹介が出ました。今回は使わないので、そのまま閉じています。

Cost Optimization Hub は、有効にした直後だと「Compute Optimizer に登録していることを確認してください」という赤いエラーが出ました。1分前にオプトインしたばかりなので、反映を待っている状態だと思います。

![コスト最適化ハブの画面。Compute Optimizerへの登録の確認を求める赤いエラーが表示されている](https://images.ryu-ki-learn.com/aws-ops-agent-finops/09-cost-optimization-hub-after.png)

推奨が出そろうまでに、Compute Optimizer は最長12時間、Cost Optimization Hub は最長24時間かかると表示されています。試すなら、前日に有効にしておくのがよさそうです。

### コスト異常検出のモニター

ここで最初に引っかかりました。

今回はモニターを1つ作るだけで、通知はいりません。ところが、マネコンの「モニターを作成」では、2ステップ目のアラートサブスクリプションを消せません。空のまま進めると、サブスクリプション名、アラート受信者（メールアドレス）、しきい値の3つが必須だと怒られました。

![モニターを作成する2ステップ目の画面。空欄のアラートサブスクリプションに入力エラーが出ている](https://images.ryu-ki-learn.com/aws-ops-agent-finops/12-cost-monitor-wizard-subscription-required.png)

そこで、マネコンでの作成はやめて、CloudShell から CLI でモニターだけを作りました。

```bash
aws ce create-anomaly-monitor --anomaly-monitor \
  '{"MonitorName":"finops-trial-services","MonitorType":"DIMENSIONAL","MonitorDimension":"SERVICE"}' > /dev/null && echo created
```

`MonitorType` を `DIMENSIONAL`、`MonitorDimension` を `SERVICE` にすると、コンソールの「AWS のサービス」と同じ、サービスごとに見るモニターになります。

:::note
最後の `> /dev/null && echo created` は、スクリーンショットにアカウント ID を写さないためのものです。結果の ARN にはアカウント ID が入るので、画面には出さずに「created」とだけ表示しています。
:::

https://docs.aws.amazon.com/cli/latest/reference/ce/create-anomaly-monitor.html

![CloudShellでモニターを作成した結果。finops-trial-servicesが作られ、サブスクリプションは0件](https://images.ryu-ki-learn.com/aws-ops-agent-finops/13-cloudshell-create-anomaly-monitor.png)

コンソールの一覧にも、通知なしのモニターとして出てきました。

![コスト異常検出の画面。コストモニターの一覧にfinops-trial-servicesが表示されている](https://images.ryu-ki-learn.com/aws-ops-agent-finops/14-cost-monitor-after.png)

## FinOps の agent の作成

FinOps のコンソールの「Create agent」から、新しい agent を作ります。夏に作ったときは5ステップでしたが、今回は6ステップになっていました。

| ステップ | 内容 | 選んだもの |
|------|------|------|
| Step 1 | agent の名前 | finops-trial |
| Step 2 | agent 用の IAM ロール | 自動作成 |
| Step 3 | Web アプリ用の operator ロール | 自動作成 |
| Step 4 | Billing and Cost Management のツール | 変更なし |
| Step 5 | Jira・Slack の連携 | なし |
| Step 6 | 確認と作成 | Create agent |

増えたのは Step 4 です。Data Hub（プレビュー）を使うかどうかと、前提の3つのサービスを有効にするボタンが並んでいます。

![agentの作成のStep 4の画面。Data Hubの設定と、3つのサービスのEnableボタンが並んでいる](https://images.ryu-ki-learn.com/aws-ops-agent-finops/18-finops-wizard-step4-billing-tools.png)

ただ、この3つのボタンは、有効にしたあとでも「Enable」のままでした。有効かどうかは表示されません。注意書きを読むと「Compute Optimizer と Cost Optimization Hub が有効で、モニターが1つ以上あれば何もしなくてよい」とあるので、そのまま次に進みました。

Data Hub は、データセットをまだ作っていないので選べませんでした。今回は使っていません。

## Service quota reached

最後の Step 6 で「Create agent」を押すと、IAM ロールの反映を待つ進捗バーが出て、15秒ほどでこうなりました。

```text
Service quota reached
You have reached the maximum number of agents for this account. Open a support case in AWS Support Center to request a higher limit.
```

![agentの作成の確認画面。最下部にService quota reachedのエラーが表示されている](https://images.ryu-ki-learn.com/aws-ops-agent-finops/22-finops-service-quota-reached.png)

FinOps の agent は、1アカウント・1リージョンに1つまでです。夏に作った cost-investigator が残っていたので、2つ目は作れませんでした。上限は、サポートケースで引き上げを申請できます。

https://docs.aws.amazon.com/finops-agent/latest/userguide/quotas.html

言われてみればそのとおりなのですが、マネコンでは途中のステップで何も警告されず、最後の Create で初めてわかります。

### 失敗しても残る IAM ロール

さらに気になったのが、作成に失敗したのに、マネコンが自動作成した IAM ロールが残っていたことです。CloudShell で FinOps 関連のロールを並べてみました。

```bash
aws iam list-roles \
  --query "Roles[?contains(RoleName,'FinOps')].[RoleName,CreateDate]" \
  --output text
```

https://docs.aws.amazon.com/cli/latest/reference/iam/list-roles.html

![CloudShellで表示したIAMロールの一覧。8月と12月に作られたロールが2つずつ残っている](https://images.ryu-ki-learn.com/aws-ops-agent-finops/23-cloudshell-leftover-roles.png)

| ロール名の頭 | 作った時期 | 中身 |
|------|------|------|
| FinOpsAgentRole- | 2026年8月 | cost-investigator |
| FinOpsAgentOperatorRole- | 2026年8月 | cost-investigator |
| OpsAgentForFinOpsRole- | 今回 | 失敗した finops-trial |
| OpsAgentForFinOpsOperatorRole- | 今回 | 失敗した finops-trial |

agent より先にロールを作る順番になっているようです。ロール名の頭も `FinOpsAgent` から `OpsAgentForFinOps` に変わっていて、改名がこんなところにも出ていました。

同じ失敗をした場合は、IAM コンソールで `OpsAgentForFinOps` を検索して、使っていないロールを確かめるのがよいと思います。今回の2つは、一度も使われていないこと（RoleLastUsed が空）を確かめてから、AWS 管理のポリシーを外して消しました。

FinOps Agent が AWS Ops Agent の専門エージェントになったので、Ops Agent のチャットから呼び出すところまで試したかったのですが、夏に作った agent が残っていて新しい agent を作れませんでした。この問題の解決と、Ops Agent のチャットから呼び出すところの検証は、次の記事でやりたいと思います。

## おわりに

前提のサービスの有効化と、マネコンでの作成の最後のステップまでは確かめられたので、ここまでを記録しておきます。

次の記事では、上限の引き上げを申請するか、cost-investigator をそのまま使うかを決めてから試すつもりです。Ops Agent のチャットに日本語で聞いたときに、FinOps の答えが日本語で返ってくるのかも気になっています。

ありがとうございました。
