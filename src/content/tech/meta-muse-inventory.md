---
title: "【Muse】Muse を AWS re:Invent で使い倒してみた"
description: "私は11月の中ごろから Muse のアプリを使い始め、AWS re:Invent 2026 参加中には、ほとんどの用事を Muse に頼むようになりました。"
pubDate: 2026-12-10
tags: ['AIエージェント', 'Claude', 'meta', 'Muse', 'tailscale']
qiitaId: 862c0838d5f1163914d2
importedDate: 2026-12-12
qiitaStats:
  views: 509
  likes: 2
  stocks: 1
  fetchedAt: 2026-12-12
---

## はじめに

私は11月の中ごろから Muse のアプリを使い始め、AWS re:Invent 2026 参加中には、ほとんどの用事を Muse に頼むようになりました。

この記事では、re:Invent の出張中に使い倒した話を書きます。

## 前提環境

| 項目 | 内容 |
|---|---|
| 調べた日 | 2026年11月27日（12月8日に見直し） |
| Muse を使い始めた日 | 2026年11月13日 |
| Muse を使った端末 | iOS と Mac のアプリ |
| つないだ先 | デスクトップ PC（Windows 11） |

:::note
本記事は2026年12月時点の公式の発表で確かめた内容です。
:::

## Muse とは

Muse は、Meta が2026年9月に出した個人エージェントです。メールの送信や旅行の予約などの用事を、チャットで頼むと代わりにやってくれます。利用者ごとの専用の仮想マシン（Muse Secure VM）で動き、アプリを閉じても用事を進めて、承認が必要なときや状況が変わったときに知らせてきます。日本では2026年10月23日から、iOS、Android、muse.ai で使えるようになりました。

https://about.fb.com/ja/news/2026/10/muse-personal-ai-agent-launches-in-japan/

## Muse の VM からデスクトップ PC への SSH

### つなごうと思った理由

re:Invent に出発する前の日（11月27日）に、Muse の VM から自宅のデスクトップ PC（Windows 11）に SSH で入れるようにしました。今は、作業の本体がデスクトップ PC だからです。

Meta の公式の説明では、Muse の VM から外のマシンに SSH するやり方は見つかりませんでした。書かれているのは、VM が Linux のコンピューターで、Muse の書いたコードのコンパイルなどもでき、外への通信は Muse とは別の Sentinel というエージェントが見る、というところまでです。

https://muse.ai/blog/security-and-safety-for-ai-agents-our-approach-with-muse

一方、Tailscale のブログには Muse とつなぐ機能の紹介があります。ID プロバイダーでログインすると、Muse が自分の Tailscale のネットワーク（tailnet）に1台のマシンとして入り、他のマシンの様子を見たり、SSH でコマンドを動かしたりできる、と説明されています。

https://tailscale.com/blog/meta-muse-ai-agent-tailscale

### つないだ形

Muse の VM を自分の tailnet に入れ、デスクトップ PC の Tailscale の IP アドレスあてに、普通の SSH でつなぎます。

鍵は、Muse の VM が作った公開鍵を、デスクトップ PC に足しました。Windows の OpenSSH では、管理者のユーザーの鍵は `administrators_authorized_keys` というファイルに入れます。

![Muse の VM から、tailnet の中で自宅のデスクトップ PC に SSH でつなぐ構成](https://images.ryu-ki-learn.com/meta-muse-inventory/muse-ssh-architecture.png)

## re:Invent の出張中の Muse

SSH をつないだ次の日の11月28日から12月5日まで、AWS re:Invent 2026 でラスベガスへ行きました。出張中は、移動や食事からセッション選びまで、ほとんどの用事を Muse に頼んでいました。

よく使ったのは次の機能です。

- 予定タスク：往復の便の見守り、毎朝のセッションカタログのチェック、出発の朝のリマインダー
- 写真の読み取り：メニュー、レシート、看板、チェックアウトのテレビの画面
- スペース：Muse がチャットの中で作って更新する自分専用の Web アプリ、旅のしおり的に利用

![Muse が作ったスペース「re:Invent 管理アプリ」の予定のタブ](https://images.ryu-ki-learn.com/meta-muse-inventory/muse-reinvent-space-schedule.png)

![メニューの写真を送って、軽めのステーキを選んでもらった](https://images.ryu-ki-learn.com/meta-muse-inventory/muse-reinvent-menu-photo.png)

頼まなくても、Muse のほうから知らせてくることが多くありました。毎朝その日の予定と会場の移動をまとめて送ってきたり、往路の便が遅れて出発したことや、雨の予報が強まったことを知らせてきたりしました。（出張中に頼んだのは暮らしの用事がほとんどで、自宅の PC への SSH の出番はありませんでした）

## おまけ：出張中の通信

海外にいるあいだ、スマホの通信は au の「海外放題」でローミングしていました。国際ローミングには、通信がいったん日本の携帯会社の設備に戻ってからインターネットに出る形（ホームルーティング）もあります。ただ、au の案内には、どこを通るかまでは書かれていませんでした。

ラスベガスに持って行った Mac は、自宅のデスクトップ PC と Tailscale でつないでいました。デスクトップ PC の Tailscale のログを見ると、Mac 側の中継（DERP）は日によって変わっていて、通信がいろいろなところを経由していたのが面白かったです。

| 日付 | Mac 側の中継 |
|---|---|
| 11月28日 | 香港 |
| 11月29日〜30日 | ロサンゼルス |
| 12月1日 | ロサンゼルス、シアトル、デンバー、サンフランシスコ |

Tailscale は、端末から一番近い中継を選びます。Mac の通信の出口が、アメリカのあちこちに変わっていたようです。中継を通さず、日本のデスクトップ PC と直接つながっている時間も多くありました。

https://tailscale.com/kb/1232/derp-servers

## おわりに

名前しか知らなかった Muse を、自宅の PC につなぎ、re:Invent の出張で使い倒してみました。移動や食事のような暮らしの用事では、先回りして知らせてくれるのが助かりました。

今後、Anthropic の Claude Duet に上手いこと移りたいと考えています。

https://claude.com/resources/articles/claude-duet

その辺りの知見があればまた共有したいと思います。

ありがとうございました。
