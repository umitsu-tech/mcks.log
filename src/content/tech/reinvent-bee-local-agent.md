---
title: "【re:Invent 2026】ラスベガスの Bee のデータを、神奈川のローカル LLM で処理してみた"
description: "現在ラスベガスにて、re:Invent 2026 が開催されています。"
pubDate: 2026-12-01
tags: ['AWS', 'StrandsAgents', 'llama.cpp', 'reinvent2026', 'ローカルLLM']
qiitaId: 8ad2c60eca9bbe9073f6
importedDate: 2026-12-02
qiitaStats:
  views: 225
  likes: 1
  stocks: 0
  fetchedAt: 2026-12-02
---

## はじめに

現在ラスベガスにて、re:Invent 2026 が開催されています。

https://reinvent.awsevents.com/

そんな中、初日のワークショップで Bee という AI ウェアラブルデバイスをもらいました。せっかくなので遊んでみたくなり、ラスベガスで録った Bee のデータを、神奈川の自宅にあるデスクトップ PC のローカル LLM で処理してみました。

本記事では、組み直した構成と試した結果をまとめたいと思います。

## 前提環境

| 項目 | 内容 |
|------|------|
| PC | デスクトップ PC（Windows 11 と WSL2、RTX 4060 Ti 8GB） |
| ローカル LLM | Qwen3.5 9B を llama.cpp で動かす |
| エージェント | Strands Agents 1.68.0（Python） |
| Bee | Bee Pioneer と Bee CLI 0.9.0 |

## Bee とワークショップ

Bee は Amazon の AI ウェアラブルデバイスです。着けておくと会話を録り、スマホのアプリを通してクラウドで文字起こしします。詳しくは公式のページをご覧ください。

https://www.bee.computer/

![もらった Bee の箱](https://images.ryu-ki-learn.com/reinvent-bee-local-agent/bee-pioneer-box.jpg)

![手首に着けた Bee](https://images.ryu-ki-learn.com/reinvent-bee-local-agent/bee-pioneer-on-wrist.jpg)

文字起こしと、Bee が会話ごとに作る要約は、Bee CLI で JSON として取り出せます。

https://docs.bee.computer/docs/cli

参加したワークショップは「AMZ202-R: Turn a Bee wearable into your re:Invent notetaking companion」で、大まかな流れは次の通りです。

1. Bee でキーノートを録る
2. エージェントが文字起こしから発表を拾う
3. 発表ごとに AWS のドキュメントで確かめて、ノートにする
4. 自分の情報を足して、自分にとって大事なところを書き添える
5. ノートを Web サイトとして公開する

エージェントは Strands Agents で作られていて、モデルは Amazon Bedrock の Claude、ドキュメントの確かめは AWS MCP Server、公開は AWS Amplify Hosting という構成でした。

## 自宅のデスクトップ PC への組み直し

### 構成

組み直したバージョンでは、ワークショップの流れの1〜3だけを作り、4と5はいったんやらないことにしました。構成は次の通りです。

![Bee で録ったキーノートを、デスクトップ PC のローカル LLM でノートにする構成図](https://images.ryu-ki-learn.com/reinvent-bee-local-agent/keynote-notes-local-architecture-summary.png)

会場で録った会話は Bee のクラウドで文字起こしと要約（日本語）になり、自宅の PC からは Bee CLI で取りに行くだけです。そのあとは AWS には載せず、デスクトップ PC の中で動かします。

ワークショップでは文字起こしから発表を拾っていましたが、要約は Bee が作ってくれるので、要約から拾うことにしました。エージェントがやるのは、次の2つだけです。

- 発表ごとに、AWS の公式ドキュメントのリンクを付けた一覧にする（Bee の要約にはリンクが無く、発表が本当にあるかも確かめないため）
- Bee が聞き間違えたり、ぼかしたりしたサービス名を、文字起こしと公式ドキュメントで直す

Bedrock だと高いので、ローカル LLM は無料で使えるから使っています。

発表の確かめには、認証の要らない公開の AWS Knowledge MCP を使うので、AWS のアカウントは使いません。

https://awslabs.github.io/mcp/servers/aws-knowledge-mcp-server

### Strands Agents からのつなぎ方

Strands Agents からは、標準の `LlamaCppModel` で llama-server に直接つないでいます。

```python
from strands.models.llamacpp import LlamaCppModel
from strands.tools.mcp import MCPClient

# llama-server（WSL 側の中継を通す。中継については後述）
model = LlamaCppModel(
    base_url="http://127.0.0.1:18081",
    model_id="qwen3.5-9b",
    params={"temperature": 0.3, "max_tokens": 4096, "cache_prompt": True},
)

# AWS Knowledge MCP は、ドキュメントの検索ツールだけを渡す
mcp = MCPClient(
    url="https://knowledge-mcp.global.api.aws",
    tool_filters={"allowed": ["aws___search_documentation"]},
)
```

https://strandsagents.com/docs/user-guide/sdk/model-providers/llamacpp/

### エージェントの作り

9B のモデルに長い手順を一度に任せると崩れやすいと思ったので、1回の呼び出しでやることを小さく分けました。

1. Bee CLI の `conversations get` で、要約と文字起こしをまとめて取る
2. 要約を700字ほどずつに分けて、発表を拾う
3. 名前があいまいな発表だけ、文字起こしの該当の箇所で名前を確かめる
4. 名前で重なりを除く
5. 発表ごとに AWS Knowledge MCP で調べる（1件につき3回まで）
6. 日本語のノートを書く

最初は要約を1回で読ませていましたが、長い要約では20件を超えたあたりから同じ発表を繰り返して崩れたので、分けて読むようにしました。

小さいモデルは、それらしい URL を作ってしまうことがあります。そこで、検索ツールが実際に返した URL だけをリンクに残すよう、コードで確かめています。リンクが古い What's New の記事だけのときは、名前の似た以前の発表とみなして「未確認」に戻します。

## 試した結果

キーノートの前に、本物の Bee の短い録音と、Bee の要約と同じ形で作った作り物の要約で試しました。

| 要約 | かかった時間 | 拾えた発表 | 判定 | ぼかした名前 |
|------|------|------|------|------|
| 本物の約3分の録音（1,145字） | 数秒 | 0件 | — | — |
| 作り物の短いもの（884字） | 2.2分 | 6件中6件 | 実在の3件だけ確認できた | 2件中2件を直せた |
| 作り物の長いもの（1,730字） | 9.1分 | 20件中20件 | すべて未確認 | 5件中4件を直せた |

本物の録音は AWS の話ではないので、0件で正しい結果です。作り物には架空の発表を入れていて（短いほうは実在の3件も）、判定はどちらも正しくできました。

弱いところとして、名前をぼかした5件のうち1件は直せず、ノートには「名前を確かめられなかった」と書かれました。また、要約を1回で読ませていたときは、架空の発表を中身の近い実在の発表に寄せて「確認できた」にしたことがありました。ノートを読むときは、リンクの記事の題名まで見るのがよさそうです。

生成の速さは約45トークン/秒、VRAM は8GB のうち最大で約6.1GB でした。

## ハマりどころ

後半の WSL の2つは、ワークショップの環境（ブラウザの Code Editor）では起きず、手元で組み直して踏んだものです。

### Short fragment として消える英語の録音

最初の試しの録音は、アプリで「Short fragment」と表示され、Bee CLI の `conversations list` にも出てきませんでした。

原因は、アプリの言語の設定でした。「Languages Bee understands」が日本語だけになっていました。画面には「Bee only transcribes the languages you choose here」とあり、選んだ言語しか文字起こししません。実際、英語の動画を流しても録音が始まらず、日本語で話すと日本語で文字起こしされました。

Additional languages に English を足したら、英語の録音が30秒ほどで処理を終えて（COMPLETED）、文字起こしが取れるようになりました。

![Bee のアプリの言語の設定の画面](https://images.ryu-ki-learn.com/reinvent-bee-local-agent/bee-app-language-settings.png)

### WSL で止まる bee login

WSL には、パスワードなどを預かる Secret Service が無いので、`bee login` が次のエラーで止まりました。

```text
The name org.freedesktop.secrets was not provided by any .service files
```

環境変数 `BEE_FORCE_FILE_STORE=1` を付けると、トークンを `~/.bee/` のファイルに置いてくれます。

```bash
BEE_FORCE_FILE_STORE=1 bee login
```

### WSL から届かない Windows の llama-server

llama-server は Windows 側で動かしています。WSL のネットワークは既定では NAT なので、WSL から Windows の `127.0.0.1` には届かず、WSL 向けのアドレスで待ち受けると Windows のファイアウォールで止まりました。

https://learn.microsoft.com/ja-jp/windows/wsl/networking

Windows の設定は変えたくなかったので、小さな中継を挟みました。WSL の `127.0.0.1` で受けたリクエストを Windows の `curl.exe` に渡し、Windows の `127.0.0.1` の llama-server に送らせています。

## おわりに

ワークショップの仕組みのうち、発表を拾ってノートにするところまでを、自宅のデスクトップ PC のローカル LLM で動く形に組み直しました。作り物の要約と本物の Bee の短い録音では、ノートまで書けることを確かめられました。

本番のキーノートでも、実際に使えるか確かめてみたいと思います。

ありがとうございました。
