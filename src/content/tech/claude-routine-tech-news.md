---
title: "【Claude Code】scheduled tasks で毎朝の技術ニュースを Discord に集めていていい感じ"
description: "私の環境では、毎朝8時すぎに Discord の #tech-news に、その日の技術ニュースのまとめが届くようにしています。"
pubDate: 2026-12-08
tags: ['ClaudeCode', 'Claude', 'Discord', 'RSS']
qiitaId: 0faf0fefacb29d9d62f2
importedDate: 2026-12-12
qiitaStats:
  views: 338
  likes: 1
  stocks: 0
  fetchedAt: 2026-12-12
---

## はじめに

私の環境では、毎朝8時すぎに Discord の #tech-news に、その日の技術ニュースのまとめが届くようにしています。

![#tech-news のフォーラムの一覧。日付ごとのスレッドが並んでいる](https://images.ryu-ki-learn.com/claude-routine-tech-news/tech-news-forum-list.png)

集めるのには Claude Code の scheduled tasks という機能を使っていて、気になった記事はスレッドで Claude Code に聞いて深掘りすることもできます。

この記事では、その仕組みを紹介します。

## 前提環境

| 項目     | 内容                                             |
| ------ | ---------------------------------------------- |
| 集める側   | Claude Code の scheduled tasks（Claude Opus 5.5） |
| 投稿先    | Discord のフォーラムチャンネル                            |
| プラン    | Claude Max                                     |

## 仕組みの全体像

![仕組みの全体像](https://images.ryu-ki-learn.com/claude-routine-tech-news/tech-news-flow.png)

毎朝8時（日本時間）に Claude Code の scheduled tasks が動きます。10個の RSS / Atom のフィードを読み、過去24時間の新着を日本語で要約して、Discord の Webhook で #tech-news に投稿します。

気になった記事は、そのままスレッドで常駐の Claude Code に聞いています。

## Claude Code の scheduled tasks

scheduled tasks は、Claude Code のプロンプトや設定を保存しておき、決まった時刻などに Anthropic のクラウドで実行してくれる機能です。リサーチプレビューの機能で、私が作った2026年6月の時点では routines という名前でした。

https://code.claude.com/docs/en/routines

クラウドで動くので、PC を閉じていても実行されます。私のタスクは、cron 式の `0 23 * * *`（UTC の23時、日本時間の朝8時）で動かしています。

タスクのプロンプトと設定については、リポジトリのファイルに置き、今のタスクとの差分を確かめてから API で反映しています。管理画面では直さず、ファイルを正にしているので、いつ何を変えたかを git の履歴で追えます。この IaC っぽい管理の仕方は、別の記事に書きました。

https://qiita.com/ryu-ki/items/d6bd579682bbb2e30caf

## 監視しているフィード

監視しているのは、AWS What's New、Strands Agents（Python SDK）と aws-cdk のリリース、OpenAI のブログ、DevelopersIO、Qiita、Zenn の10個のフィードです。AWS What's New と DevelopersIO は Bedrock と AgentCore、Qiita は AWS と生成AI、Zenn は AWS と LLM の記事に絞っています。

## プロンプトの中身

プロンプトは、日本時間の日付を決める → フィードを取る → 過去24時間の新着を抜き出して海外のものは訳す → カテゴリに分ける → Discord に投稿する、という順番です。このうち、要約と URL についての指示は次の通りです。

```text
- 海外ソース（AWS What's New、OpenAI、Strands SDK、aws-cdk）のタイトルと要約は日本語に翻訳する
- 要約は4-5行で書く。何が変わったか・何ができるようになったかに加えて、背景や影響、どういう場面で役立つかまで触れる
- URLは実在するものだけを掲載。フィードから取得した実際のURLを使うこと。架空のURLは絶対に含めない
```

要約を4〜5行にしているのは、タイトルだけでは読むかどうかを決めにくいので、要約で判断できるくらいの長さにしたいからです。また、記事の紹介を LLM に書かせるので、念のため、フィードから取った URL だけを使うように書いています。

## 実行環境の設定

scheduled tasks は、クラウド環境（cloud environment）の上で動きます。

https://code.claude.com/docs/en/cloud-environments

ネットワークアクセスは、許可したドメインにだけ出られる「制限付き」にして、「許可されたドメイン」に Discord と各フィードのドメインを足しています。

![クラウド環境のネットワークアクセスの設定。制限付きにして、Discord と各フィードのドメインを許可している](https://images.ryu-ki-learn.com/claude-routine-tech-news/tech-news-network-access.png)

Discord の Webhook の URL は、知っていればだれでもそのチャンネルに投稿できてしまいます。そこで URL はプロンプトに書かず、クラウド環境の環境変数 `DISCORD_WEBHOOK_URL` に入れています。

プロンプトでは、curl の宛先を `"$DISCORD_WEBHOOK_URL"` と変数のまま書かせ、URL を表示しないように指示しています。表示すると、実行の記録に URL が残ってしまうためです。

## フォーラムへの投稿

Discord の Webhook は、フォーラムチャンネルに向けて送るときに `thread_name` を付けると、その名前で新しいスレッド（投稿）を作ってくれます。`?wait=true` を付けると、作られたメッセージが返ってきます。

https://docs.discord.com/developers/resources/webhook#execute-webhook

プロンプトに書いている1通目の送り方は、次の通りです。

```bash
curl -s -H "Content-Type: application/json" \
  -d "{\"content\": \"1通目のテキスト\", \"thread_name\": \"Tech News — $JST_DATE\"}" \
  "${DISCORD_WEBHOOK_URL}?wait=true"
```

Discord のメッセージは1通2,000文字までなので、長い日は何通かに分けて送ります。2通目からは、1通目で返ってきた `channel_id` を `?thread_id=` に付けて、同じスレッドに続きを送ります。`channel_id` がスレッドの ID になることは公式ドキュメントで明記を見つけられませんでしたが、毎日この形で同じスレッドに入っています。

投稿の中身は、カテゴリ（AWS、AI/LLM、リリース、ブログ / コミュニティ）ごとに、タイトル・要約・URL を並べた形です。

![12月8日のスレッドの1日分の投稿。AWS のカテゴリに2件が並んでいる](https://images.ryu-ki-learn.com/claude-routine-tech-news/tech-news-daily-post.png)

URL は `< >` で囲んで、リンクカードが出ないようにしています。1日分のカードが並ぶと読みにくいためで、囲んでいてもタップすれば開けます。

## おわりに

毎朝のニュースを集めるところはクラウドの scheduled tasks に任せて、読むのと聞くのは自分のペースで、という形で2026年6月から回しています。フォーラムの1日1スレッドにしたことで、その日のニュースと、それについてのやり取りが同じ場所に残るのが今のところ便利です。

同じように毎朝のニュースを集めたい方の参考になれば幸いです。

ありがとうございました。
