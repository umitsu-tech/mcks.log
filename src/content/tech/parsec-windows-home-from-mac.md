---
title: "【Parsec】Windows 11 Home の PC を Mac からリモートで操作してみた"
description: "自宅のゲーミング PC（Windows 11 Home）を、外出先の Mac からも操作したくなりました。"
pubDate: 2026-12-12
tags: ['parsec', 'Windows11', 'Mac', 'リモートデスクトップ']
qiitaId: c91292f0ec36e13cd972
importedDate: 2026-12-12
qiitaStats:
  views: 69
  likes: 0
  stocks: 0
  fetchedAt: 2026-12-12
---

## はじめに

自宅のゲーミング PC（Windows 11 Home）を、外出先の Mac からも操作したくなりました。

ただ、Windows 11 Home は、Windows 標準のリモートデスクトップで接続される側になれません（Pro エディションが必要です）。

https://support.microsoft.com/ja-jp/windows/how-to-use-remote-desktop-5fe128d5-8fb1-7a23-3b8a-41e636865e8c

そこで現在私は Parsec を使っていて良い感じです。

この記事では、Windows 11 Home の PC に Parsec を入れて、Mac からつなぐまでの手順をまとめます。

## 前提環境

| 項目     | 内容                       |
| ------ | ------------------------ |
| 操作される側 | Windows 11 Home 25H2     |
| 操作する側  | macOS 27.0.1             |
| Parsec | 150-105c（Mac・Windows とも） |

## Parsec とは

Parsec は、Unity が開発しているリモートデスクトップのアプリです。ゲームを遊べるくらい遅延が小さく、個人の非商用なら無料で使えます。

https://parsec.app/

Parsec のサーバーはログインと接続の仲介をするだけで、画面と入力は2台のあいだで直接（P2P で）やりとりします。そのため、ルーターのポートを開けなくてもつながります。

![Mac と Windows の PC が Parsec のサーバーで接続を仲介してもらい、画面と入力は直接やりとりする構成図](https://images.ryu-ki-learn.com/parsec-windows-home-from-mac/parsec-connection-overview.png)

https://support.parsec.app/hc/en-us/articles/32381460716180-Parsec-Connectivity-Requirements

## 手順

### 1. Windows 側

1. Parsec のアカウントを作り、二段階認証をオンにする
2. ダウンロードのページから Windows 用のインストーラーを取ってくる
3. コンポーネントを選ぶ画面（Choose Components）で Next を押し、次のインストールの種類で Per Computer を選んで入れる
4. Parsec を起動してログインする

https://parsec.app/downloads

https://support.parsec.app/hc/en-us/articles/32361365988116-Enable-Two-Factor-Authentication

![Parsec のインストーラーで、インストールの種類に Per Computer を選んだ画面](https://images.ryu-ki-learn.com/parsec-windows-home-from-mac/parsec-install-per-computer.png)

Per Computer（以前の名前は Shared）で入れると、Windows にサインインする前のログイン画面からつながります。

Per Computer を選ぶと、この PC を使う人は誰でも同じ Parsec のアカウントでつなげるようになる、という注意が赤字で出ます。使うのが自分だけか、信頼できる人だけの PC で選びます。

https://support.parsec.app/hc/en-us/articles/32381368159124-Install-Parsec-App-on-Windows

ホストの機能（Hosting Enabled）は、Windows ではデフォルトで有効です。スリープ中はつながらないので、設定でスリープしないようにしておきます。

### 2. Mac 側

Mac にも Parsec を入れます。Mac 用のインストーラーはパッケージ（.pkg）で、途中で管理者パスワードを聞かれます。

私は Homebrew で .pkg を取ってきて、それを開いて入れました。Homebrew の cask が取ってくるのも、公式の `https://builds.parsec.app/package/parsec-macos.pkg` です。

```bash
brew fetch --cask parsec
open "$(brew --cache --cask parsec)"
```

https://formulae.brew.sh/cask/parsec

入力監視やアクセシビリティは許可しなくても、文字入力とマウスは使えていそうです。⌘+Tab などを送りたいときだけ、アクセシビリティを許可します。

https://support.parsec.app/hc/en-us/articles/32381394408596-Parsec-App-for-macOS

### 3. 接続

Mac の Parsec で Computers の一覧を開き、Windows の PC の Connect を押します。自分のアカウントの PC なので、承認の操作はありませんでした。

![Mac の Parsec の Computers の一覧。この Mac と Windows の PC が並び、Windows の PC に Connect のボタンがある（アカウント名と PC の名前はぼかした）](https://images.ryu-ki-learn.com/parsec-windows-home-from-mac/parsec-computers-connect.png)

つながると、Mac の画面に Windows のデスクトップが出ます。

![Mac の Parsec のウィンドウに、Windows のデスクトップが出ているところ](https://images.ryu-ki-learn.com/parsec-windows-home-from-mac/parsec-desktop-on-mac.png)

私の環境では、Mac をスマホのテザリングにつないでも、ルーターのポートを開けずにつながりました。

Windows のアプリも、そのまま Mac から操作できます。Steam を開くとこうなります。

![Mac の Parsec のウィンドウの中で、Windows の Steam のストアを開いたところ。後ろに Mac のデスクトップが見えている（Steam のアカウント名はぼかした）](https://images.ryu-ki-learn.com/parsec-windows-home-from-mac/parsec-steam-on-mac.png)

これで Mac でもゲームができますね。

## おわりに

以上、Windows 11 Home の PC に Parsec を入れて、Mac から操作するまでの手順をまとめました。

同じように Home の PC をリモートで操作したい方の参考になれば幸いです。

ありがとうございました。
