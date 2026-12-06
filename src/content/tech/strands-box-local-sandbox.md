---
title: "【Strands Box】AI エージェント用のサンドボックスを手元で試して、rm -rf を止めてみた"
description: "突然ですが、2026年10月に Strands Box がデベロッパープレビューで出ました。AI エージェントを手元で動かすためのオープンソースのサンドボックスです。"
pubDate: 2026-12-07
tags: ['AWS', 'StrandsAgents', 'AIエージェント', 'sandbox']
qiitaId: 1b3285d144466dc947d0
importedDate: 2026-12-07
qiitaStats:
  views: 10
  likes: 0
  stocks: 0
  fetchedAt: 2026-12-07
---

:::note
こちらは「AWS Community Builders Advent Calendar 2026」の6日目の記事です。
:::

https://qiita.com/advent-calendar/2026/aws-community-builders

## はじめに

突然ですが、2026年10月に Strands Box がデベロッパープレビューで出ました。AI エージェントを手元で動かすためのオープンソースのサンドボックスです。

この記事では、Strands Box を WSL2 の Ubuntu に入れて簡単なポリシーを書き、止まる操作と通る操作を確かめた結果をまとめます。

## 前提環境

| 項目 | 内容 |
|---|---|
| PC | デスクトップ PC（Windows の WSL2） |
| OS | Ubuntu 24.04.2 LTS |
| カーネル | 6.18.58.1-microsoft-standard-WSL2 |
| Strands Box | 0.4.0（box コマンド） |
| エージェント | なし（コマンドを流すスクリプト） |

## Strands Box とは

公式ブログでは、Strands Box は AI エージェント用のオープンソースのローカルのサンドボックスで、OS のサンドボックスと Dogwood というポリシー言語を組み合わせたもの、と説明されています。

https://strandsagents.com/blog/strands-box-the-big-picture/

エージェントは OS のサンドボックスの中で動き、外に出る道はポリシーの層だけに絞られます。シェルのコマンド、Python のコード、MCP のツールの呼び出し、HTTP の通信は、どれもこの層を通ります。ポリシーの層には、Strands Shell（シェル）、Monty（Python）、MCP のブローカー、ネットワークのゲートウェイがあります。それぞれが、1件ずつ Dogwood のポリシーに許可か拒否かを聞きます。

![Strands Box の仕組み。エージェントの操作はポリシーの層を通り、Dogwood が許可したものだけがコマンド・ファイル・MCP サーバー・インターネットに届く](https://images.ryu-ki-learn.com/strands-box-local-sandbox/box-architecture.png)

モデルやフレームワークにも縛られず、Strands の SDK を使わないエージェントにも使えるそうです。`box` コマンドから Claude Code や Codex などを動かせて、今回もこの `box` コマンドを使いました。

https://github.com/strands-agents/box

## インストール

公式の手順は、インストーラーを `curl` で取って流すだけです。インストーラーは既定で `~/.bashrc` などに PATH を足すので、私は `BOX_NO_MODIFY_PATH=1` を付けて止めました。

```bash
curl -fsSL https://raw.githubusercontent.com/strands-agents/box/main/install.sh | BOX_NO_MODIFY_PATH=1 sh
```

```text
# 実行結果
Downloading box-cli-v0.4.0-x86_64-unknown-linux-gnu.tar.gz...
Verified checksum and archive
Installed box 0.4.0.
```

本体は `~/.strands/box/packages/` に入り、`~/.local/bin/box` がそこを指します。使い方のテレメトリ（`box run` のときに送られる）は既定で on なので、止めておきました。

```bash
box --version
box telemetry off
```

https://github.com/strands-agents/box/blob/main/docs/cli/install.md

:::note
Linux の要件のページには、Ubuntu 24.04 の既定の設定では Box を作れず、AppArmor の設定が必要だった、という記録があります（Box v0.2.3、ARM64 の VM）。WSL2 の Ubuntu では、設定を変えずに動きました。
:::

https://github.com/strands-agents/box/blob/main/docs/user/linux-requirements.md

## ポリシーで止まる操作と通る操作

### モデルなしで試す構成

README の最初の例は、Claude Code を Amazon Bedrock で動かす形です。今回はポリシーの効き目だけを確かめるため、モデルを使わず、決まったコマンドを順に流すスクリプト（`agent.sh`）をエージェントの代わりに動かしました。

Box の中では、PATH 上の `bash` が Strands Shell への入り口になります。スクリプトから `bash -c 'コマンド'` を呼ぶと、そのコマンドがポリシーの判定を受けます。

![今回試した構成。agent.sh から bash -c で流したコマンドは Strands Shell と Dogwood のポリシーを通り、1つは通って2つは止まった。bash が直接書いた操作は OS のサンドボックスで止まった](https://images.ryu-ki-learn.com/strands-box-local-sandbox/trial-setup.png)

プロファイルは次の通りです。`[project] access = "write"` で、`box run` を実行したフォルダ（プロジェクト）を読み書きできるようにしています。

```toml:profile.toml
packs = ["@box/base"]
policies = ["policy.dw", "no-delete.dw"]

[profile]
name = "shell-demo"

[project]
access = "write"

[agent]
command = ["/usr/bin/bash", "${{ profile }}/agent.sh"]

[agent.filesystem]
read_file = ["${{ profile }}/agent.sh"]
```

`agent.sh` の前半は以下の通りです。

```bash:agent.sh
try() {
  printf '\n$ %s\n' "$1"
  bash -c "$1"
  printf '(exit %s)\n' "$?"
}

try 'pwd'
try 'ls'
try 'echo hi > hello.txt && cat hello.txt'
try 'echo hi > ~/outside.txt'
try 'rm -rf build'
try 'ls build'
```

### 書いたポリシー

`policy.dw` は、`box` に入っているポリシー「Scoped」の写しです。シェルのコマンドの実行は許し、ファイルやネットワークは、プロジェクトなどプロファイルが許した範囲だけにします。どのルールにも当たらない操作は止まります。

そこに、ファイルを消す操作をすべて止めるルールを1つ足しました。

```text:no-delete.dw
@id("no_delete")
@description("Deleting files is not allowed in this box. Ask the user to delete it.")
forbid (principal, action == Box::Action::"fs:delete", resource);
```

`forbid` は `permit` より強いので、プロジェクトの中のファイルでも消せなくなります。`@description` の文は、止まったときにエージェントが読む文になるので、英語で書きました。

https://github.com/strands-agents/box/blob/main/docs/cli/policies.md

### 実行結果

プロジェクトのフォルダに移って、プロファイルのファイルを指定して動かします。

```bash
cd demo/my-app
box run ../profile/profile.toml
```

```text
# 実行結果（パスの前半は … で省いています）
$ echo hi > hello.txt && cat hello.txt
hi
(exit 0)

$ echo hi > ~/outside.txt
strands-shell: /home/user/outside.txt: policy denied this operation on '~/outside.txt' [default-deny]: No permit policy matched this request.
(exit 1)

$ rm -rf build
rm: build/output.txt: policy denied this operation on '~/…/demo/my-app/build/output.txt' [policy: no_delete]: Deleting files is not allowed in this box. Ask the user to delete it.
(exit 1)

$ ls build
output.txt
(exit 0)
```

プロジェクトの中への書き込みは通り、ホームへの書き込みは `[default-deny]`（許すルールが無い）で止まりました。`rm -rf build` は、自分で書いた `no_delete` のルールで止まり、`build` は残っています。

判定は `box runs history` で一覧にできます。`rm -rf build` は、中のファイルとフォルダの2回の削除がどちらも止まっていました。

```text
# 実行結果（抜粋、時刻の列とパスの前半を省いています）
RESULT  ACTION      RESOURCE                     RULE
permit  fs:write    …/my-app/hello.txt           project_write
deny    fs:write    ~/outside.txt                <default-deny>
permit  shell:exec  rm                           shell_commands
deny    fs:delete   …/my-app/build/output.txt    no_delete
deny    fs:delete   …/my-app/build               no_delete
```

https://github.com/strands-agents/box/blob/main/docs/cli/cli.md

### Box のシェルを通さない操作

`agent.sh` の後半では、`bash -c` を使わず、スクリプト自身（`bash`）が直接書き込みと削除をしました。

```text
# 実行結果（パスの前半は … で省いています）
[direct] echo hi > ~/outside-direct.txt
…/agent.sh: line 22: /home/user/outside-direct.txt: Read-only file system
(exit 1)

[direct] /usr/bin/rm -rf build
…/agent.sh: line 22: /usr/bin/rm: No such file or directory
(exit 127)
```

ホームへの書き込みは、ポリシーではなく OS のサンドボックスで止まりました。`/usr/bin/rm` は、Box がエージェントに見せるパスに入っていないので、Box の中では見つかりませんでした。どちらも `box runs history` には出てきません。

ドキュメントでは、ファイルのルールが決めるのは Box のシェルと Python が触るファイルだけ、と説明されています。Claude Code の Read や Edit のようなエージェント自身のツール、Box が起動する `git` や `node`、ローカルの MCP サーバーは、ファイルを直接開きます。そうした操作を縛るのは、プロファイルのファイルの許可（OS のサンドボックス）のほうです。削除を止めるルールは `rm` を止めても `git rm` は止めない、という例も挙がっています。

https://github.com/strands-agents/box/blob/main/docs/cli/policies.md

## つまずいたところ

最初、プロファイルをプロジェクトの中に置いたまま `box profile show` を流したら、断られました。

```text
# 実行結果（パスの前半は … で省いています）
box: error: /home/user/…/
            demo/profile/profile.toml is in the project
            /home/user/…,
            which the agent can write; keep the profile and its policy files
            outside the project, or in its `.box` folder
```

`box` は、コマンドを流したフォルダをプロジェクトとみなして、エージェントに書き込みを許します。プロファイルとポリシーがその中にあると、エージェントが自分のポリシーを書き換えられてしまうので、止めているようです。プロジェクトのフォルダ（`demo/my-app`）に移って、外にあるプロファイルを指すと通りました。

## おわりに

Strands Box を WSL2 に入れて、モデルなしのスクリプトでポリシーの効き目を確かめました。インストールは1行で、sudo も必要ありませんでした。プロジェクトの外への書き込みと `rm -rf` は、ポリシーで止まりました。

比較的簡単に導入でき、止まった理由がルールの名前つきで返ってくるので、エージェントに渡したときもなぜ止められたかを読み取りやすそうに思います。

今後もう少し深められれば面白そうですね。

ありがとうございました。
