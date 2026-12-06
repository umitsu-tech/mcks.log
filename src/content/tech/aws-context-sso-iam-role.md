---
title: "【re:Invent 2026】AWS Context の IAM Identity Center 設定の罠"
description: "re:Invent 2026 の会期中の2026年12月1日に、AWS Context が一般提供（GA）になりました。"
pubDate: 2026-12-06
tags: ['AWS', 'AWSContext', 'reinvent2026']
qiitaId: 0a74028e7e7146fc2dae
importedDate: 2026-12-06
qiitaStats:
  views: 15
  likes: 0
  stocks: 0
  fetchedAt: 2026-12-06
---

**（時間がない人向けまとめ）IAM Identity Center（SSO）が legacy の設定のまま許可セットから呼ぶとテーブルを読む質問は止まり、IAM ロールから呼ぶと読めました。エラーとドキュメントによると、原因は AWS Context が legacy の設定の trusted identity propagation（サインインした人の身元を、データを読むところまで引き継ぐ仕組み）に、Lake Formation では対応していないことです。**

## はじめに

re:Invent 2026 の会期中の2026年12月1日に、AWS Context が一般提供（GA）になりました。

https://aws.amazon.com/about-aws/whats-new/2026/12/aws-context-is-now-generally-available/

AWS Context は、エージェントに業務の仕組みを理解させるためのサービスです。社内のデータやドキュメントにつなぐと、用語や計算の仕方、ルールをグラフにまとめてくれるそうです。

新しい機能として出るのを待っていたのでとりあえず試してみました。

この記事では実施したことや気づいたことを紹介します。

## AWS Context とは

今回出てくる言葉です。

| 言葉              | 中身                              |
| --------------- | ------------------------------- |
| Agent Context   | エージェントが問い合わせるグラフの単位             |
| Connection      | Agent Context が読むデータの置き場所（Glue Data Catalog、ナレッジベース）を登録したもの |
| データアクセスのロール     | Connection がテーブルを読むときの IAM ロール     |
| AgenticRetrieve | 質問から答えと出典を返す操作                  |
| ExecuteSql      | テーブルに SQL を流す操作                 |

AgenticRetrieve と ExecuteSql は、MCP のツールとしても API としても呼べます。つながりを図にすると、次の通りです。

![Claude Code から MCP で Agent Context に問い合わせ、Connection の先の Glue のテーブルとナレッジベースを読む](https://images.ryu-ki-learn.com/aws-context-sso-iam-role/overview-v2.png)

料金は、質問などの操作が1 agent unit あたり0.04ドルです。グラフの保存は、AWS の構造化データから作った分は無料で、ドキュメントなどから作った分は1 GB-month あたり5ドルです。最初の30日は、3,750 agent unit の無料トライアルがあります。

https://aws.amazon.com/data/context/pricing/

## 前提環境

| 項目 | 内容 |
|------|------|
| リージョン | us-east-1 |
| 最初に試したときの呼び出し元 | IAM Identity Center の許可セット（AdministratorAccess） |
| 最初に試したときの認証情報 | AWS CLI の `aws login`（IAM Identity Center から入ったコンソールのセッション） |
| IAM Identity Center の trusted identity propagation | legacy の設定 |
| IAM ロールから聞いたときの呼び出し元 | IAM ロール（許可セットのセッションから引き受け） |
| MCP のプロキシ | mcp-proxy-for-aws 2.0.0 |
| boto3 | 1.44.19 |

## サンプルの作成と Claude Code からの接続

コンソールの Overview にある「Create context with sample data」のボタンから、サンプルの Agent Context を作れます。API や CLI では作れず、このボタンだけです。

![Overview にあるサンプルを作るボタン](https://images.ryu-ki-learn.com/aws-context-sso-iam-role/get-started-sample-button.png)

https://docs.aws.amazon.com/context/latest/userguide/gs-tutorial-sample.html

押すと「このページを離れないで」と表示され、約2分で Active になりました。

![サンプルを作っている途中の表示。このページを離れないよう案内が出る](https://images.ryu-ki-learn.com/aws-context-sso-iam-role/create-sample-in-progress.png)

中身は小さなオンラインストアのデータで、グラフにはテーブルやドキュメントなどのエンティティが111個入っていました。

![Active になった agent-context-sample の詳細の画面とグラフ](https://images.ryu-ki-learn.com/aws-context-sso-iam-role/sample-detail-graph.png)

ちなみに、Overview の画像のボタンの上の説明には「sample sales data, like accounts, pipeline, and sales playbooks」とあり、営業のデータと書かれています。説明と中身が合ってなさそうな感じがします。（私が読み取れていないだけ？）

Claude Code からつなぐコマンドは、ドキュメントでは次の通りです。

```bash
claude mcp add agent-context \
  --env AWS_PROFILE=<プロファイル名> --env AWS_REGION=us-east-1 \
  -- uvx mcp-proxy-for-aws https://context-mcp.us-east-1.api.aws/mcp \
  --service context-mcp --region us-east-1
```

https://docs.aws.amazon.com/context/latest/userguide/gs-mcp-add.html

`claude mcp add` は、Claude Code の設定に MCP サーバーを登録します。私は試すだけだったので登録はせず、同じ内容を書いた使い捨ての設定ファイルを `--mcp-config` で渡して起動しました。ツールは18個ありました。

## Claude Code からの質問

### 返品・交換の手順

日本語で「届いた商品を返品・交換したいとき、どんな条件や手順がありますか？」と聞くと、AgenticRetrieve を使って日本語で答えてくれました。共通の前提と交換の手順を抜き出すと、次の通りです。

```markdown
## 共通の前提

- 最初に本人確認が必要です。メールアドレス、または氏名と郵便番号でユーザーIDを特定します。ユーザーIDを提示された場合も同様です。
- 注文のステータスが「delivered(配達済み)」の場合のみ、返品・交換ができます。処理前にステータスを確認します。
- 返品・交換を実行する前に、内容を一覧で示し、ユーザーから明示的な同意(yes)を得る必要があります。
- 1回の会話で対応できるのは1人のユーザーのみです。他のユーザーに関する依頼は断ります。

（返品の手順は略）

## 交換(Exchange)の手順

- 交換できるのは、同じ商品(product)の別オプションの在庫品だけです。商品の種類は変えられません。たとえばシャツを靴に交換することはできません。
- 交換する商品はすべてまとめて確認します。交換のツールは1回しか呼び出せないため、依頼漏れがないか必ず確認します。
- 差額の支払い、または返金を受ける支払い方法をユーザーが指定します。ギフトカードを指定する場合は、差額をカバーできる残高が必要です。
- ユーザーが同意すると、注文ステータスが「exchange requested」に変わります。元の商品の返送方法を案内するメールが届きます。新たに注文する必要はありません。
- サポートチャットの例では、差額の返金が行われ、元の商品の返送手順がメールで届き、新しい商品が発送されるという流れでした。
```

<details><summary>答えの全文</summary>

```markdown
配達済みの注文の返品・交換には、次の条件と手順があります。

## 共通の前提

- 最初に本人確認が必要です。メールアドレス、または氏名と郵便番号でユーザーIDを特定します。ユーザーIDを提示された場合も同様です。
- 注文のステータスが「delivered(配達済み)」の場合のみ、返品・交換ができます。処理前にステータスを確認します。
- 返品・交換を実行する前に、内容を一覧で示し、ユーザーから明示的な同意(yes)を得る必要があります。
- 1回の会話で対応できるのは1人のユーザーのみです。他のユーザーに関する依頼は断ります。

## 返品(Return)の手順

1. 注文IDを確認します。
2. 返品する商品のリストを確認します。
3. 返金を受け取る支払い方法を確認します。返金先は元の支払い方法か、既存のギフトカードのいずれかです。
4. ユーザーが同意すると、注文ステータスが「return requested」に変わります。返品方法を案内するメールがユーザーに届きます。

## 交換(Exchange)の手順

- 交換できるのは、同じ商品(product)の別オプションの在庫品だけです。商品の種類は変えられません。たとえばシャツを靴に交換することはできません。
- 交換する商品はすべてまとめて確認します。交換のツールは1回しか呼び出せないため、依頼漏れがないか必ず確認します。
- 差額の支払い、または返金を受ける支払い方法をユーザーが指定します。ギフトカードを指定する場合は、差額をカバーできる残高が必要です。
- ユーザーが同意すると、注文ステータスが「exchange requested」に変わります。元の商品の返送方法を案内するメールが届きます。新たに注文する必要はありません。
- サポートチャットの例では、差額の返金が行われ、元の商品の返送手順がメールで届き、新しい商品が発送されるという流れでした。

## 注意点

- 配達済みの注文以外(pending、processed、cancelled)は、返品・交換の対象外です。
- ポリシーにない手順を案内することはできません。範囲外の依頼は人間のエージェントに引き継ぎます。
```

</details>

引用は13か所で、うち12か所は英語で書かれた店のポリシーの文書（`documents/store_policy.md`）です。かかった時間は24秒でした。

### いちばん注文の多い顧客

チュートリアルの「Which customer has placed the most orders?」も聞きました。ドキュメントでは、Harper Johansson の9件が答えです。

Claude Code は orders のテーブルを探して ExecuteSql で数えようとしましたが、403で止まりました。

```text
The Glue Data Catalog source was not queried because this IAM Identity Center sign-in uses the legacy experience of trusted identity propagation, which AWS Context doesn't support for Lake Formation. Turn on Simplified trusted identity propagation in IAM Identity Center, then sign in again.
```

AgenticRetrieve も「no data-access role is configured」と答え、数えるべきテーブルと列を出典つきで示すところまででした。

コンソールのチャットでも「No authorized DataAccessRole is configured for source」で止まり、数え方の説明まででした。下の画面の上部に書かれている通り、チャットもエージェントと同じ AgenticRetrieveStream の API で答えています。Claude Code から MCP で聞いたときだけの問題ではないようです。

![コンソールのチャットの答え。orders を読めず、数え方の説明までで止まっている](https://images.ryu-ki-learn.com/aws-context-sso-iam-role/console-chat-most-orders.png)

### エラーとドキュメントの該当箇所

エラーに出てくる trusted identity propagation は、サインインした人の身元を、データを読むところまで引き継ぐ仕組みです。IAM Identity Center（SSO）には、以前からの legacy の設定と、新しい Simplified の設定があります。

ドキュメントでは、ユーザーの身元を使えないケースの1つに「The user signs in with a permission set in the legacy experience」が挙がっています。このページと今回の結果から、呼び出し元ごとの違いをまとめると次の通りです。

https://docs.aws.amazon.com/context/latest/userguide/identity-user-level-access.html

![呼び出し元ごとの違い。legacy の設定の許可セットは止まり、Simplified の設定は試しておらず、IAM ロールはデータアクセスのロールで読める](https://images.ryu-ki-learn.com/aws-context-sso-iam-role/caller-identity-paths-v3.png)

SSO ならいつも止まるわけではなく、止まるのは legacy の設定のまま許可セットから呼んだときのようです。Simplified の設定はエラー文でも案内されていますが、IAM Identity Center の設定を変えることになるので試していません。

## IAM ロールからの質問

そこで日を改めて、IAM Identity Center の設定は変えずに、IAM ロールから boto3 で同じ質問をしてみました。

Agent Context は最初に試したあとに消していたので、残っていた Connection 2つから API（CreateAgentContext）で作り直しました。最初に試したときと条件は完全には同じではなく、この日は SSO からは聞いていません。

https://docs.aws.amazon.com/context/latest/APIReference/API_CreateAgentContext.html

作り直すときは、タグ `agent-context:sample = true` を付けました。Glue の取り込みのロールが、このタグの付いた Agent Context にだけ取り込みを許しているためです。

### 呼び出し用のロール

呼び出し用に aws-context-trial-caller というロールを作り、SSO の AdministratorAccess から引き受けました。権限は最初、作り直した Agent Context への AgenticRetrieve と ExecuteSql だけです。

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AskAgentContextSample",
      "Effect": "Allow",
      "Action": [
        "context:AgenticRetrieve",
        "context:ExecuteSql"
      ],
      "Resource": "arn:aws:context:us-east-1:<アカウントID>:agent-context/<Agent Context の ID>"
    }
  ]
}
```

Glue・S3・Lake Formation の権限は付けていません。IAM ロールからだと、Connection のデータアクセスのロールでテーブルを読むためです。

https://docs.aws.amazon.com/context/latest/userguide/glue-data-catalog-source.html

### ExecuteSql での集計

ExecuteSql には、orders を user_id ごとに数えて customers とつなぐ SQL を渡しました。

```sql
SELECT "c"."user_id", "c"."first_name", "c"."last_name", COUNT("o"."order_id") AS "order_count"
FROM "arn:aws:glue:us-east-1:<アカウントID>:table/agent_context_sample_database/orders" AS "o"
JOIN "arn:aws:glue:us-east-1:<アカウントID>:table/agent_context_sample_database/customers" AS "c"
  ON "o"."user_id" = "c"."user_id"
GROUP BY "c"."user_id", "c"."first_name", "c"."last_name"
ORDER BY "order_count" DESC LIMIT 5
```

https://docs.aws.amazon.com/context/latest/APIReference/API_ExecuteSql.html

結果は1.8秒で返り、Harper Johansson が9件でドキュメントの答えと合いました。最初に試したときの403は出ていません。

| 顧客 | 注文の数 |
|------|------|
| Harper Johansson | 9件 |
| Emma Santos | 7件 |
| Olivia Jackson | 6件 |
| Ava Nguyen | 6件 |
| Fatima Muller | 6件 |

### SQL の書き方のクセ

この SQL になるまでに2回弾かれました。1回目は、名前を引用符で囲まずに書きました。

```sql
FROM agent_context_sample_database.orders o
JOIN agent_context_sample_database.customers c ON o.user_id = c.user_id
```

エラーは `Object 'AGENT_CONTEXT_SAMPLE_DATABASE' not found` でした。囲まない名前は大文字にされます。2回目は、二重引用符で囲みました。

```sql
FROM "agent_context_sample_database"."orders" o
JOIN "agent_context_sample_database"."customers" c ON o.user_id = c.user_id
```

今度は `Object 'agent_context_sample_database' not found` でした。データベース名.テーブル名の形では指せないようです。通ったのは、Glue のテーブルの ARN を二重引用符で囲む形です。列名や別名も二重引用符で囲みます。

```sql
FROM "arn:aws:glue:us-east-1:<アカウントID>:table/agent_context_sample_database/orders" AS "o"
JOIN "arn:aws:glue:us-east-1:<アカウントID>:table/agent_context_sample_database/customers" AS "c"
  ON "o"."user_id" = "c"."user_id"
```

API の説明にもそう書かれていました。（ドキュメントはちゃんと読みましょう）

https://docs.aws.amazon.com/context/latest/APIReference/API_SqlQuery.html

### AgenticRetrieve の4回の答え

同じ質問を AgenticRetrieve でも、ロールの権限を足しながら4回聞きました。4回とも数は出ていません。

| 回 | ロールの権限 | 答え | 時間 |
|------|------|------|------|
| 1回目 | AgenticRetrieve・ExecuteSql | SearchAgentContext の権限が無い | 10.7秒 |
| 2回目 | ＋SearchAgentContext | テーブルの問い合わせ先が見つからない | 12.1秒 |
| 3回目 | 2回目と同じ（取り込みのあと） | orders にデータアクセスのロールが無い | 17.9秒 |
| 4回目 | ＋TraverseAgentContext | orders にデータアクセスのロールが無い | 14.7秒 |

答えとエラーから読み取った AgenticRetrieve の中の流れと、止まったところを図にしました。

![AgenticRetrieve の中の流れと、4回が止まったところ。右は ExecuteSql の通り道](https://images.ryu-ki-learn.com/aws-context-sso-iam-role/agentic-retrieve-flow.png)

1回目の答えから、AgenticRetrieve は中で SearchAgentContext を呼び出し元の権限で呼んでいるようです。ドキュメントの例どおり、SearchAgentContext・TraverseAgentContext・AgenticRetrieveStream も含めた5つを許しておくのが無難そうです（今回試したのは、4回目の4つまでです）。

https://docs.aws.amazon.com/context/latest/userguide/authentication-and-identity-for-mcp.html

2回目は、作り直した Agent Context がまだ空でした。74秒で `ACTIVE` になりましたが、検索にテーブルが出たのは約6分後です。`ACTIVE` は取り込みが済んだという意味ではないと、ドキュメントにも書かれています。

https://docs.aws.amazon.com/context/latest/userguide/build-and-ingestion-states.html

3回目と4回目は、最初に試したときの AgenticRetrieve と同じ答えでした。答えの材料（retrievedContext）には、payments などの Glue のテーブルのノードはあっても、orders と customers のノードはありませんでした。

推測ですが、orders を S3 の系譜のノードやドキュメントから問い合わせようとして、ロールが無いと判断されたのかなと思っています。

### わかったこと

数を確実に出したいときは、エージェントに ExecuteSql で SQL を書かせるのがよさそうです。AgenticRetrieve は、今回のようにテーブルの探し方しだいで止まることがあります。

legacy の設定のままなら IAM ロールから呼ぶ手もありますが、ユーザーごとの絞り込みは効かなくなります。

## 片付け

サンプルのナレッジベースは、消すまでストレージの料金がかかります。ドキュメントの Clean up は、コンソールで agent-context-sample を Delete するだけです。

https://docs.aws.amazon.com/context/latest/userguide/gs-cleanup.html

最初に試したあと、この通り消しました。ダイアログにも、Connection は外すだけで元のデータは残るとあります。

![Delete のダイアログ。Connection は外すだけで元のデータは残ると書かれている](https://images.ryu-ki-learn.com/aws-context-sso-iam-role/delete-dialog-impact.png)

実際に消えたのは Agent Context だけでした。DeleteConnection の説明にもある通り、AWS Context は元のデータを変えないので、残りは自分で消します。

https://docs.aws.amazon.com/context/latest/APIReference/API_DeleteConnection.html

消えたもの・残ったものと、IAM ロールから試したあとに API で消した順番です。

![コンソールの Delete で消えるのは Agent Context だけ。残ったものを矢印の順に API から消した](https://images.ryu-ki-learn.com/aws-context-sso-iam-role/cleanup-leftovers-v2.png)

かかった時間は次の通りです。

| 順番 | 消したもの | 時間・メモ |
|------|------|------|
| 1 | Agent Context | 1秒 |
| 2 | Connection 2つ | すぐ |
| 3 | ナレッジベース | データソースと本体で約13分 |
| 4 | S3 バケット | 中身10個を消してから |
| 5 | Glue のデータベース | テーブル9つごと |
| 6 | IAM ロールとポリシー | ポリシーを外してから |

IAM ロールにはタグ `agent-context:sample = true` が付かないので、名前で探しました。サンプルが作るロールは、名前が AgentContextSample で始まります。

ただ、ナレッジベースの実行ロール（AmazonBedrockExecutionRoleForKnowledgeBase_…）だけは名前が違います。そのため、最初に試したあとに残ったものを書き出したときは、見落としていました。このロールもサンプルを作ったときにできたもので、権限は CloudWatch にメトリクスを書くことだけです。使っているナレッジベースがほかに無いことを確かめてから消しました。

### かかった料金

最初に試した日の分を Cost Explorer で見ると、次の通りでした（us-east-1）。

| 使用タイプ | 量 | 料金 |
|------|------|------|
| AWS Context の Agent-Operation:Trial | 12.2394 agent unit | 0ドル |
| AWS Context の Graph-Storage:Paid | - | 0.00124865ドル |
| Bedrock のナレッジベースの Retrieval | 3回 | 0.003ドル |

質問などの操作は無料トライアルに収まりました。グラフの保存とナレッジベースの分を合わせて0.00424865ドルでした。翌日と翌々日は0ドルです。S3 などの分は、アカウントのほかの用途と混ざっていて分けていません。

グラフの保存に料金が付いたのは、ドキュメントから作った分ではないかと思っています（確かめてはいません）。

IAM ロールから試した分（Agent Context の作り直し、AgenticRetrieve 4回、ExecuteSql 3回など）は、書いている時点ではまだ請求に出ていません。

## おわりに

以上、簡単でしたが AWS Context をサンプルで試しました。

ドキュメントから答える質問は日本語でも出典つきで通り、テーブルを数える質問は、IAM Identity Center が legacy の設定のまま許可セットから呼ぶと止まりました。IAM ロールからなら、ExecuteSql で期待どおりの数が出ています。

普段 SSO でコンソールや CLI を使っていると、最初の一歩でつまずきやすそうだなと感じました。Simplified の設定を試せたら、続きとして書きたいと思います。

参考になれば幸いです。

ありがとうございました。
