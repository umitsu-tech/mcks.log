---
title: "【code-server】ハンズオンの受講者が開いてすぐ作業できるように code-server をカスタマイズしてみた"
description: "社内勉強会向けに、Amazon Bedrock AgentCore のハンズオン環境を Terraform で作りました。"
pubDate: 2026-12-11
tags: ['AWS', 'AgentCore', 'Terraform', 'code-server']
qiitaId: 711bde30c892dac7def0
importedDate: 2026-12-12
qiitaStats:
  views: 122
  likes: 0
  stocks: 0
  fetchedAt: 2026-12-12
---

## はじめに

社内勉強会向けに、Amazon Bedrock AgentCore のハンズオン環境を Terraform で作りました。

受講者1人に1台の EC2 を立て、ALB で受講者ごとに振り分けています。受講者は URL とパスワードだけで、ブラウザから EC2 の code-server に入ります。全体の構成は以前の記事にまとめています。

https://qiita.com/ryu-ki/items/222e0318ddb84b11fb82

その記事では code-server を置くところまでを書きました。ただ、code-server は入れただけだと、フォルダを開いていない画面や Welcome のタブから始まり、受講者が迷いそうな表示がいくつも出ます。

この記事では、受講者が開いてすぐ作業できるように code-server に入れた設定と、それを人数分に配る方法をまとめます。

## 動作環境

| 項目 | バージョン・設定 |
|---|---|
| code-server | 4.141.0 |
| OS | Amazon Linux 2023（arm64） |
| インスタンスタイプ | t4g.small |
| Terraform | 1.16.0 |
| リージョン | 東京（ap-northeast-1） |
| 挙動の確認 | Docker の code-server 4.141.0（2026年11月22日） |

:::note
本記事は2026年10月時点の内容です。code-server の挙動は、記事を書くにあたって2026年11月22日に手元の Docker（`codercom/code-server:4.141.0`）で確かめ直しました。
:::

## 今回やりたいこと

何も設定しないで開いた画面と、設定して開いた画面を並べると次の通りです。

![何も設定しないで開いた code-server](https://images.ryu-ki-learn.com/agentcore-handson-env-code-server/code-server-default.png)

![設定して開いた code-server](https://images.ryu-ki-learn.com/agentcore-handson-env-code-server/code-server-customized.png)

何も設定しないと、受講者が困りそうなところは次の通りです。

- フォルダを開いていない画面から始まる
- Welcome のタブが開く
- フォルダを開くと、信頼していないフォルダとして制限モード（Restricted Mode）になり、画面の上に帯が出る
- 右側に Copilot のチャットが開いている

設定を置く場所は4か所あります。

| 置き場所 | 決めること |
|---|---|
| systemd のユニット | 動かすユーザー・開くフォルダ |
| `~/.config/code-server/config.yaml` | 待ち受けるポート・認証 |
| `~/.local/share/code-server/User/settings.json` | エディタの見た目と動き |
| `/usr/lib/code-server/lib/vscode/extensions/` | 最初から入っている拡張 |

これらは AMI に焼いておき、受講者ごとに違う値だけを起動時に差し込むことにしました。

![設定を AMI に焼き、人ごとの値は起動時に差し込む](https://images.ryu-ki-learn.com/agentcore-handson-env-code-server/bake-and-inject.png)

前日までに1台で作り込んで AMI にし、当日は Terraform が受講者ごとの値を user_data に入れて起動する、という分担です。

## code-server の設定

### インストールと動かすユーザー

code-server は公式の install.sh で入れています。Amazon Linux 2023 では rpm のパッケージで入り、systemd のテンプレートユニット `code-server@.service` が付いてきます。

https://coder.com/docs/code-server/install#installsh

受講者用に `handson` というユーザーを作り、`systemctl enable code-server@handson` で、このユーザーとして動かしています。

```bash
useradd --create-home --shell /bin/bash handson || true
install -d -o handson -g handson /home/handson/workspace

export HOME="${HOME:-/root}"
if ! command -v code-server > /dev/null 2>&1; then
  curl -fsSL https://code-server.dev/install.sh | sh
fi

systemctl enable code-server@handson
```

`command -v` で入っているかを見ているのは、入っている状態で流し直すと、install.sh の中の `rpm -U` が失敗して止まるためです。

:::note warn
このスクリプトは AMI を焼くときに cloud-init（user_data）から流しています。cloud-init の実行環境には HOME が無く、install.sh は `set -eu` のもとで `$HOME` を参照するので、そのまま流すと unbound variable で落ちます。先に `export HOME` しておくと通ります。
:::

### 待ち受けとパスワード

`config.yaml` は次の4行です。

```yaml
bind-addr: 0.0.0.0:8080
auth: password
cert: false
password: CHANGE_ME_AT_BOOT
```

`cert` は false にしています。TLS は ALB で終端しているので、EC2 の中は HTTP のままです。

パスワードの行はプレースホルダーにしておき、起動時に受講者ごとの値へ置き換えます。置き換え方は後半の「受講者ごとの値の差し込み」に書きます。

ALB のヘルスチェックには `/healthz` を使っています。code-server の FAQ では、このエンドポイントは認証なしで応答すると説明されています。`/` はログイン画面への302になるので、ヘルスチェックには向きません。

https://coder.com/docs/code-server/FAQ#what-is-the-healthz-endpoint

```hcl
  health_check {
    path                = "/healthz"
    matcher             = "200"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
```

### 作業フォルダを開いた状態での起動

何も渡さずに起動すると、「You have no recent folders, open a folder to start」の画面から始まります。受講者には、最初から雛形のフォルダが見えている状態で渡したいところです。

code-server が開くフォルダは、URL の `workspace`・`folder` のクエリ、コマンドラインの引数、最後に開いたフォルダの順で決まります。

https://coder.com/docs/code-server/FAQ#how-does-code-server-decide-what-workspace-or-folder-to-open

そこで、起動時の引数で作業フォルダを渡すことにしました。元のユニットの `ExecStart` は `/usr/bin/code-server` だけなので、ドロップイン（`override.conf`）で上書きします。

```ini
# /etc/systemd/system/code-server@handson.service.d/override.conf
[Service]
ExecStart=
ExecStart=/usr/bin/code-server /home/handson/workspace
```

`ExecStart=` を一度空にしているのは、空の値を入れるとそれまでのコマンドの一覧がリセットされるためです。空にせずに書くと `ExecStart` が2つ並び、`Type=exec` の元のユニットでは受け付けられません。

https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html#ExecStart=

待ち受けるアドレスは `config.yaml` に書いてあるので、引数には含めていません。

### 迷わせる表示の抑制

エディタの設定は `~/.local/share/code-server/User/settings.json` に書きます。FAQ では、VS Code の設定などは `~/.local/share/code-server` に置かれると説明されています。

https://coder.com/docs/code-server/FAQ#where-is-vs-code-configuration-stored

```js
{
  "workbench.startupEditor": "readme",            // フォルダに README があれば、Welcome の代わりに開く
  "extensions.ignoreRecommendations": true,       // 拡張のおすすめを出さない
  "telemetry.telemetryLevel": "off",              // テレメトリを送らない
  "workbench.tips.enabled": false,                // エディタを開いていないときのヒントを出さない
  "security.workspace.trust.enabled": false,      // フォルダの信頼の確認をせず、制限モードにしない
  "update.mode": "none",                          // 更新を確認しない
  "chat.disableAIFeatures": true,                 // Copilot のチャットなど AI の機能を切る
  // （略）
}
```

`startupEditor` を `readme` にしているので、開いた瞬間に作業フォルダの `README.md` のプレビューが出ます。README には、このフォルダにあるもの、最初に開くもの（ハンズオンの画面の URL）、ターミナルの開き方、最後に自分のデプロイを消すコマンドだけを書きました。

ハンズオンの画面は、エージェントの動きを見るために用意した Web アプリです。code-server の `/proxy/3000/` で開く仕組みは、教材の記事に書いています。

https://qiita.com/ryu-ki/items/a6cb026b2d3a54d175cc

### 同梱の Copilot の停止

VS Code 1.116 から Copilot のチャットが本体に組み込まれ、code-server にも同梱されています。受講者は使わないので、止めることにしました。

https://code.visualstudio.com/updates/v1_116

2026年9月に作業していたとき（当時の code-server は 4.135 前後）は、起動直後から `@github/copilot-linux-arm64` というプロセスが130MBほどメモリを使っていました。t4g.small のメモリは2GBなので、使わないものに取られるのは避けたいところです。

code-server の CLI には拡張を無効にするフラグが無く、要望の Issue も Open のままです。

https://github.com/coder/code-server/issues/7601

`chat.disableAIFeatures` も入れましたが、当時のバージョンでは画面から消えるだけで、プロセスは残りました。そこで AMI を作るときに、組み込みの拡張のうち `package.json` の name が copilot で始まるフォルダを消すことにしました。

```bash
BUILTIN_EXT_DIR=/usr/lib/code-server/lib/vscode/extensions
for d in "$BUILTIN_EXT_DIR"/*/; do
  [ -f "$d/package.json" ] || continue
  if grep -q '"name": *"copilot' "$d/package.json"; then
    rm -rf "$d"
  fi
done
```

当時はこれで、Copilot のプロセスがなくなりました。

:::note warn
組み込みの拡張を消すのは、code-server が用意している方法ではありません。バージョンを上げたら `ps` で Copilot のプロセスが残っていないかを確かめたほうがよさそうです。
:::

## 人数分への配り方

### AMI への焼き込み

AMI にしたのは、当日は EC2 を起動するだけで使える状態にしたかったためです（詳しくは構成検討編に書きました）。

ここまでの設定はすべて `scripts/setup-instance.sh` に書いてあり、`scripts/build-ami.sh` で AMI に焼いています。焼く前に一度再起動して、code-server とハンズオンの画面が自動で起動するかを確かめています。

https://github.com/umitsu-tech/agentcore-handson-env/blob/main/scripts/build-ami.sh

AMI を作るスクリプトの流れと、作るときにハマったところは、別の記事にまとめました。

https://qiita.com/ryu-ki/items/2a530a209190a636e91d

### 受講者ごとの値の差し込み

AMI から起動した EC2 は、全員同じ中身です。受講者ごとに違うのは次の3つで、AMI にはプレースホルダーを書いておき、起動時の user_data で置き換えています。

| 値 | AMI のプレースホルダー | 置き換えるファイル |
|---|---|---|
| code-server のパスワード | `CHANGE_ME_AT_BOOT` | `config.yaml` |
| プロジェクト名 | `handsonPARTICIPANT` | `agentcore.json` |
| ハンズオンの画面の URL | `HANDSON_UI_URL_PLACEHOLDER` | `README.md` |

プロジェクト名は `agentcore deploy` が作る CloudFormation のスタック名に入るので、全員同じだとデプロイがぶつかります。

Terraform 側では、`random_password` で人数分のパスワードを作り、`templatefile` で user_data に渡しています。

```hcl
resource "random_password" "code_server" {
  for_each = local.participants

  length  = 20
  special = false
}

resource "aws_instance" "participant" {
  for_each = local.participants

  ami           = var.ami_id
  instance_type = var.instance_type
  # （略）

  user_data = templatefile("${path.module}/templates/configure-instance.sh.tftpl", {
    code_server_password = random_password.code_server[each.key].result
    participant          = each.key
    account_id           = data.aws_caller_identity.current.account_id
    hostname             = local.participants[each.key].hostname
  })
  user_data_replace_on_change = true

  metadata_options {
    http_tokens                 = "required"
    http_endpoint               = "enabled"
    http_put_response_hop_limit = 1
  }
}
```

https://developer.hashicorp.com/terraform/language/functions/templatefile

user_data にパスワードが入るので、インスタンスのメタデータは IMDSv2 を必須にしています。

EC2 側のテンプレートでは、`sed` で置き換えてから code-server を再起動し、`/healthz` が返るまで待ちます。

```bash
CONFIG_FILE=/home/handson/.config/code-server/config.yaml
AGENTCORE_JSON=/home/handson/workspace/agentcore/agentcore.json

sed -i "s/^password: CHANGE_ME_AT_BOOT$/password: ${code_server_password}/" "$CONFIG_FILE"
# （略）
systemctl restart code-server@handson

for _ in $(seq 1 30); do
  if curl -fsS http://localhost:8080/healthz > /dev/null; then
    break
  fi
  sleep 2
done

sed -i "s/handsonPARTICIPANT/handson${participant}/" "$AGENTCORE_JSON"
# （略）
sed -i "s|HANDSON_UI_URL_PLACEHOLDER|https://${hostname}/proxy/3000/|" /home/handson/workspace/README.md
# （略）
```

`${code_server_password}` や `${participant}` は、Terraform が `templatefile` で展開する変数です。`account_id` は全員同じ値で、省いたところで AgentCore CLI の設定ファイル（`aws-targets.json`）に書き込んでいます。

:::note
`templatefile` のテンプレートの中では、`${...}` が Terraform の式として展開されます。シェルの変数を `${VAR}` の形で書きたいときは、`$${VAR}` とエスケープします。このテンプレートでは、シェルの変数を `$CONFIG_FILE` のように波かっこなしで書いて、エスケープせずに済ませています。
:::

https://developer.hashicorp.com/terraform/language/expressions/strings#escape-sequences

置き換えたプロジェクト名は、後片付けで受講者が作ったものを名前で探すときにも使っています。

https://qiita.com/ryu-ki/items/b28dca1867058156de46

## おわりに

以上、受講者が開いてすぐ作業できるように code-server に入れた設定と、それを人数分に配る方法を書いてきました。

code-server が思った以上にカスタマイズできそうで面白かったです。

同じようなハンズオン環境を用意したい方の参考になれば幸いです。

ありがとうございました。
