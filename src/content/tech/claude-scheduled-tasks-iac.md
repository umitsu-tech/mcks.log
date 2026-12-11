---
title: "【Claude Code】scheduled tasks を IaC 管理したい"
description: "毎朝8時に、その日の技術ニュースを Discord に投稿する scheduled task を動かしています。"
pubDate: 2026-11-22
tags: ['Claude', 'ClaudeCode', 'Discord']
qiitaId: d6bd579682bbb2e30caf
importedDate: 2026-11-22
qiitaStats:
  views: 18
  likes: 0
  stocks: 0
  fetchedAt: 2026-11-22
---

## はじめに

毎朝8時に、その日の技術ニュースを Discord に投稿する scheduled task を動かしています。

このタスクのプロンプトは、claude.ai の GUI で管理していました。

しかし、GUI で管理し続けることに抵抗感があったので、タスクの定義を手元のファイルに置き、差分を確かめてから反映する仕組みを作りました。（これがタイトルの IaC 管理のことです）

この記事では、その仕組みとハマったことを紹介します。

## 前提環境

| 項目 | 内容 |
|---|---|
| タスクの実行 | Claude Code の scheduled tasks |
| 反映する側 | 常駐の Claude Code v2.1.330 |
| 手元の PC | デスクトップ PC（Windows 11 の WSL） |
| スクリプト | POSIX sh・jq 1.7 |
| 試した日 | 2026年11月22日 |

## そもそも scheduled tasks とは

scheduled tasks は、クラウドで定期的に Claude Code を動かす機能です。以前は routines と呼ばれていました。公式の文書では、リサーチプレビューの機能なので、動きや制限、API の形は変わることがあると説明されています。

https://code.claude.com/docs/en/routines

### 公式に用意されている操作

タスクを作ったり直したりするのは、claude.ai/code/routines の GUI か、CLI の `/schedule` からです（Desktop アプリからも作れます）。`/schedule` は会話の中で操作するもので、定義がファイルとして残るわけではありません。

文書にある API は、タスクを今すぐ実行する `/fire` だけで、作る・直すための API は見つけられませんでした。

## Claude Code から呼べる API

一方で、Claude Code には RemoteTrigger というツールがあり、`/schedule` はこれでタスクを操作しています。ツールの説明にある、`/v1/code/triggers` への主な操作は次の通りです。

| 操作 | 中身 |
|---|---|
| list・get | タスクの一覧と中身の取得 |
| create・update | タスクの作成と変更 |
| run | 今すぐ実行 |
| list_runs・get_run_log | 実行の一覧と記録の取得 |

タスクを消す操作は無いので、消すときは GUI から行います。

:::note warn
この API は文書化されていません。今の時点で動いているというだけなので、形が変わったり使えなくなったりするかもしれません。
:::

## 仕組みの全体像

![仕組みの全体像](https://images.ryu-ki-learn.com/claude-scheduled-tasks-iac/scheduled-tasks-files-flow.png)

常駐の Claude Code は、デスクトップ PC で動かし続け、Discord から話しかけて操作できるようにしているものです。反映の手順は routine-apply というスキルにまとめました。

## 定義の仕方

定義は、タスクごとに1つのフォルダ（`claude-code-routines/<タスクの名前>/`）にまとめています。

| ファイル | 中身 | git |
|---|---|---|
| prompt.md | プロンプト | 入れる |
| routine.json | 名前・時刻・モデル・環境・ツール | 入れる |
| .env | Webhook の URL の控え | 入れない |
| applied.json | 最後に反映した形と更新日時 | 入れる |

routine.json は次のような形です。

```json
{
  "trigger_id": "trig_xxxxxxxx",
  "name": "daily-tech-news",
  "cron_expression": "0 23 * * *",
  "enabled": true,
  "model": "claude-opus-5-5",
  "environment_id": "env_xxxxxxxx",
  "allowed_tools": ["Bash", "Read", "Write", "WebSearch", "WebFetch"],
  "env_keys": ["DISCORD_WEBHOOK_URL"]
}
```

`cron_expression` は UTC なので、日本時間の朝8時は `0 23 * * *` です。`env_keys` には、Webhook の URL を入れる環境変数の名前だけを書いています。

## 反映の流れ

反映は、次の順番で進めます。

![反映の流れ](https://images.ryu-ki-learn.com/claude-scheduled-tasks-iac/apply-flow.png)

applied.json の `updated_at` と比べるのは、GUI での手直しを上書きしないためです。plan.sh は、プロンプトは文章の差分、それ以外は JSON の差分に分けて出します。

最初に反映したのは、Webhook の URL をプロンプトから外す変更でした。そのときの差分を今の plan.sh で出し直すと、次の通りです。

```diff
== プロンプト
@@ -61,6 +61,11 @@
 #tech-news はフォーラムチャンネルになっている。1日分のニュースを1つのフォーラムスレッドにまとめて投稿する。
 
+### Webhook の URL
+
+Webhook の URL は環境変数 `DISCORD_WEBHOOK_URL` に入っている。（略）
+
 ### フォーマットルール
（略）
@@ -74,14 +79,14 @@
-curl -s -H "Content-Type: application/json" -d "（略）" "https://discord.com/api/webhooks/<伏せています>"
+curl -s -H "Content-Type: application/json" -d "（略）" "${DISCORD_WEBHOOK_URL}?wait=true"
（略）
```

## Webhook の URL の置き場

Discord の Webhook の URL は、知っていればだれでもそのチャンネルに投稿できます。プロンプトを git で管理するファイルにしたので、URL をプロンプトに書いたままだと git にも入ってしまいます。そのため環境変数に登録することにしました。

### API で入れようとしたが...

最初は、`get` の返り値に `session_request.environment_variables` という欄があったので、環境変数もほかの定義と同じく API で入れようとしました。

ところが、`job_config.ccr.environment_variables` に入れて `update` を送ると、エラーにはならないのに値は渡されていませんでした。`get` の返り値と同じ `session_request` の形で送ると、今度は400のエラーが返ってきました。

```text
session_request.worker: Field required
```

ちょっとうまくいかなさそうだったので、ひとまず今回は API で入れるのはやめて、GUI で入力することにしています。（果たして今後 API で登録することができるようになるのでしょうか）

### GUI での環境の設定

下記の通り、claude.ai の設定の Code から使っている環境を開き、環境変数の欄に `KEY=value` の形で1行だけ入れました。

![クラウド環境を編集のダイアログ](https://images.ryu-ki-learn.com/claude-scheduled-tasks-iac/cloud-environment-edit.png)

:::note
公式の文書では、環境変数はその環境を使う人ならだれでも見られるので、実行中に呼ぶ API の鍵は network secret に置くよう案内されています。

network secret は、Anthropic のプロキシが、指定したホストへのリクエストのヘッダーに鍵を付ける仕組みです。Discord の Webhook は URL そのものに鍵が入っているので、環境変数にしています。
:::

https://code.claude.com/docs/en/cloud-environments

プロンプトでは、URL を環境変数のまま curl に渡し、値そのものは出力しないよう指示しています。（ただ、これはモデルが指示を守るのを当てにしているだけなので、確実に防ぎたいなら投稿の部分をスクリプトにするなど、決定論的に動く形にしたほうがよいと思います）

タスクで集めているフィードやプロンプトの中身、フォーラムへの投稿の仕方は、別の記事にまとめました。

https://qiita.com/ryu-ki/items/0faf0fefacb29d9d62f2

## おわりに

以上、scheduled tasks の定義をファイルに置き、差分を見てから API で反映する仕組みを作りました。GUI を触ったのは環境変数を入れた1回だけで、これからの手直しもファイルから反映できます。

同じように scheduled tasks を GUI の外で管理したい方の参考になれば幸いです。

ありがとうございました。
