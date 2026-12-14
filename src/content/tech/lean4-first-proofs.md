---
title: "【Lean】Lean 4 ってどんなもん？手元で 1+1=2 を証明してみた"
description: "突然ですが、Lean というプログラミング言語をご存じでしょうか。"
pubDate: 2026-12-13
tags: ['lean', 'lean4', '定理証明', '数学']
qiitaId: 5e9dcdd343b537433ccc
importedDate: 2026-12-15
qiitaStats:
  views: 829
  likes: 7
  stocks: 2
  fetchedAt: 2026-12-15
---

## はじめに

突然ですが、Lean というプログラミング言語をご存じでしょうか。

私は知りません。が、そろそろ知っといた方がいい気がするので触ってみます。

## 前提環境

| 項目                  | バージョン                     |
| ------------------- | ------------------------- |
| OS                  | Windows の WSL2（Ubuntu 24.04） |
| VS Code             | 1.149.1（Windows）           |
| VS Code の拡張機能「WSL」   | 1.104.7                   |
| VS Code の拡張機能「Lean 4」 | 0.0.246                   |
| elan                | 4.5.0                     |
| Lean                | 4.36.0                    |
| Lake                | 5.0.0                     |

:::note
本記事は2026年12月時点の内容です。
:::

## Lean とは

公式サイトでは、Lean はオープンソースのプログラミング言語であり、証明支援系（proof assistant）でもあると説明されています。

https://lean-lang.org/

Lean では、示したい命題（1+1=2 のように、正しいか正しくないかが決まる主張）とその証明を書きます。証明に足りないところや間違いがあれば、Lean がエラーにします。

証明の書き方は、主に次の2つです。

- term（証明そのものを式で書く）
- tactic（`by` のあとに「帰納法を使う」「この等式で書き換える」のような手順を並べる）

数学のライブラリ Mathlib もあり、多くの定理がすでに証明されています。ただしサイズが大きく、試しにプロジェクトに入れると7.4GB になりました。

## Lean のインストール

公式のインストール手順どおり、VS Code の拡張機能「Lean 4」から入れました。

https://lean-lang.org/install/

入るのは elan・Lean 本体（lean）・Lake の3つで、関係は次の通りです。

![elan が Lean のバージョンを入れて切り替え、そのバージョンに lake と lean が入っている。プロジェクトの lean-toolchain でバージョンが決まり、lake は lakefile.toml を読んで lean を呼び、lean が証明のファイルを確かめる](https://images.ryu-ki-learn.com/lean4-first-proofs/lean-elan-lake-overview.png)

### 拡張機能「Lean 4」

VS Code を WSL に接続した状態で、拡張機能のビューから「Lean 4」（`leanprover.lean4`）をインストールしました。発行元を信頼するかの確認が出るので、信頼してインストールします。

インストールが終わると、Setup Guide（Lean 4 Setup）が自動で開きます。

![Setup Guide の Install Lean を開いたところ。Click to install のボタンがある](https://images.ryu-ki-learn.com/lean4-first-proofs/lean4-setup-guide-vscode.png)

### elan と Lean 本体

Lean のバージョンは、elan というツールが管理します。プロジェクトごとに、使うバージョンを切り替えてくれます。

Setup Guide の「Install Lean」で「Click to install」を押すと、elan を入れてよいかの確認が出ます。「Proceed」を押すと、WSL の側で次のコマンドが実行されました。

```bash
curl "https://elan.lean-lang.org/elan-init.sh" -sSf | sh -s -- -y --default-toolchain leanprover/lean4:stable
```

Setup Guide の右側の説明は Windows の PowerShell で入れる前提で書かれていましたが、拡張機能は WSL の側で動いているので、Linux 向けのスクリプトが使われました。

10秒ほどで elan が入り、次のダイアログが出ました。

![Lean installation successful! のダイアログ。Lean のバージョンを自動で入れるか、毎回確認するかを選ぶ](https://images.ryu-ki-learn.com/lean4-first-proofs/lean4-install-success-vscode.png)

Lean のバージョンを自動で入れるか、入れる前に毎回確認するかを聞かれています。今回は「Install Lean Versions Automatically」を選びました。

elan は `~/.elan` に入り、`~/.profile` に次の行が足されました。

```bash
export PATH="$HOME/.elan/bin:$PATH"
```

Lean 本体は、まだ入っていません。`lake` や `lean` を初めて使うときや、Lean のファイルを開いたときに、必要なバージョンをダウンロードします。次の画面は、プロジェクトの Lean のファイルを開いたときのものです。

![Lean のファイルを開いたところ。右下に Installing leanprover/lean4:v4.36.0 の通知が出ている](https://images.ryu-ki-learn.com/lean4-first-proofs/lean4-downloading-vscode.png)

Lean 本体のファイルは608MB で、展開すると3.1GB になりました。私の回線では、ダウンロードと展開で23分ほどかかりました。

### プロジェクトの作成

プロジェクトは、Lean に付いてくるビルドツールの Lake で作ります。

https://github.com/leanprover/lean4/blob/master/src/lake/README.md

コマンドは VS Code のターミナルで実行します。私の環境では、インストールした直後に開いたターミナルだと `lake` が見つからず、`source ~/.profile` を実行すると使えました。VS Code を再起動したあとは、そのままで使えました。

```bash
lake new FirstProofs
cd FirstProofs
```

作られた主なファイルと、この記事で証明を書き足したファイルは次の通りです。

```text
FirstProofs/
├── lean-toolchain        使う Lean のバージョン（elan がこれを見て切り替える）
├── lakefile.toml         Lake の設定
├── FirstProofs.lean      ライブラリのエントリーポイント
├── FirstProofs/
│   ├── Basic.lean        lake new が作ったサンプル
│   ├── OneAddOne.lean    ここから下は、この記事で書いた証明
│   └── Mistakes.lean
├── Main.lean             実行ファイルのエントリーポイント
└── README.md
```

証明は `FirstProofs/` の下の `.lean` のファイルに書き、`lake env lean <ファイル>` で確認します。エラーが何も出なければ、証明できているということになります。

### VS Code での開き方

作ったプロジェクトのフォルダーを、VS Code で開きます。

拡張機能「Lean 4」を入れると、エディターの右上に ∀ のボタンが出ます。押すと、プロジェクトの作成などの操作をまとめたメニューが開きます。

![∀ のメニュー。New Project… の中に Create Standalone Project… と Create Project Using Mathlib… がある](https://images.ryu-ki-learn.com/lean4-first-proofs/lean4-menu-new-project-vscode.png)

Lean のファイルを開くと、横に InfoView というパネルが出ます。カーソルの位置で示すこと（ゴール）と、使える仮定が表示されます。閉じてしまったときは、`Ctrl+Shift+Enter`（Mac は `Cmd+Shift+Enter`）でまた開けます。

https://github.com/leanprover/vscode-lean4/blob/master/vscode-lean4/manual/manual.md

## 1+1=2 の証明

まずは 1+1=2 です。同じ命題を3通りで証明してみました。

```lean:FirstProofs/OneAddOne.lean
-- 1 + 1 = 2 を 3 通りで証明する

-- term で書く: 1 + 1 を計算すると 2 になり、両辺が同じなので rfl で通る
theorem one_add_one : 1 + 1 = 2 := rfl

-- tactic で書く: by のあとに証明の手順を並べる
example : 1 + 1 = 2 := by rfl

-- decide: 決定可能な命題を計算して確かめる
example : 1 + 1 = 2 := by decide

-- 計算してみる
#eval 1 + 1
```

`--` から行末まではコメントです。`theorem` は名前を付けた定理、`example` は名前を付けない定理です。`:` のあとが命題で、`:=` のあとが証明です。

`rfl` は reflexivity の略で、「両辺が同じなら等しい」とする証明です。1+1 は計算すると 2 になるので、両辺は同じとみなされます。`decide` は、命題が正しいかを計算で判定する tactic です。

```bash
lake env lean FirstProofs/OneAddOne.lean
```

```text
# 実行結果
2
```

エラーは出ず、3つの証明はどれも通りました。`2` は最後の `#eval 1 + 1` が計算した結果です。

VS Code で `by rfl` の `rfl` の手前にカーソルを置くと、InfoView は次のようになります。

![OneAddOne.lean の by rfl の手前にカーソルを置いたときの InfoView。Tactic state に ⊢ 1 + 1 = 2 が出ている](https://images.ryu-ki-learn.com/lean4-first-proofs/infoview-one-add-one-vscode.png)

Tactic state に、まだ示していないゴール `⊢ 1 + 1 = 2` が出ています。`⊢` の右が、これから示すことです。行番号の左の ✓✓ は、エラーも `sorry`（証明の穴、あとで出てきます）も無い定理に付くマークです。

## 間違えたときの表示

わざと間違えたときの表示も見てみました。

```lean:FirstProofs/Mistakes.lean
-- 間違えるとどうなるか（わざとエラーを出すファイル）

-- 正しくない命題を decide で証明しようとする
example : 1 + 1 = 3 := by decide

-- 何もしない skip で終えて、ゴールを残す
example : 2 + 3 = 5 := by skip

-- 証明を sorry（証明の穴）にしておく
theorem two_add_two : 2 + 2 = 4 := by sorry
```

```text
# 実行結果
FirstProofs/Mistakes.lean:4:26: error: Tactic `decide` proved that the proposition
  1 + 1 = 3
is false
FirstProofs/Mistakes.lean:7:23: error: unsolved goals
⊢ 2 + 3 = 5
FirstProofs/Mistakes.lean:10:8: warning: declaration uses `sorry`
```

1つ目は、`decide` が「1 + 1 = 3 は偽だとわかった」と返しています。

2つ目は、何もしない tactic の `skip` だけで終えたので、未解決のゴール `⊢ 2 + 3 = 5` が `unsolved goals` として出ています。

3つ目の `sorry` は、証明を後回しにするための穴です。エラーではなく警告ですが、`sorry` を使った定理は、証明が完了していないものとして扱われます。

VS Code では、エラーの箇所に赤い波線が、`sorry` を使った定理の名前に黄色い波線が付きます。

![Mistakes.lean を開いたところ。decide と by skip に赤い波線、two_add_two に黄色い波線。InfoView に unsolved goals と ⊢ 2 + 3 = 5 が出ている](https://images.ryu-ki-learn.com/lean4-first-proofs/infoview-mistakes-skip-vscode.png)

## AI エージェントと Lean

間違えたときの表示で見たように、Lean は証明の正しさを機械的に検証し、足りないところをエラーで返します。この性質は、AI に証明を書かせるときにも役立っているようです。

AI が書いた証明は、もっともらしく見えても間違っていることがあります。Lean のチェックが通れば、人が1行ずつ読まなくても正しいと確認できます。通らなければ、AI はエラーを手がかりに書き直せます。

実際に、Lean で証明を書く AI の成果がいくつも発表されています。

- AlphaProof（Google DeepMind、2024年7月）: 国際数学オリンピック（IMO）2024 の6問中3問を Lean で証明し、幾何を解く AlphaGeometry 2 と合わせて銀メダル相当の28点を獲得
- Aristotle（Harmonic、2025年7月）: IMO 2025 で金メダル相当の成績を出し、どの解答も Lean で検証してあると発表
- AlphaProof Nexus（Google DeepMind、2026年5月に論文）: LLM が証明を書き、Lean で検証することを繰り返す仕組みで、数学者エルデシュが残した未解決の問題（Erdős 問題）353問のうち9問を解いたと報告（Lean の証明は GitHub で公開）

https://deepmind.google/discover/blog/ai-solves-imo-problems-at-silver-medal-level/

https://harmonic.fun/news/imo-ios

https://arxiv.org/abs/2605.22763

https://github.com/google-deepmind/alphaproof-nexus-results

ただし、Lean が検証するのは、書かれた命題に対して証明が正しいかどうかです。その命題がもとの問題を正しく表しているかは、人が確認する必要があります。

手元の Lean 4.36.0 にも、AI エージェント向けのツールが入っていました。4.36.0（2026年11月16日）のリリースノートによると、Linux と macOS のツールチェーンに Lean Beam が含まれるようになりました。Lean Beam は、AI エージェントなどが Lean のプロジェクトを扱うための、コマンドラインツールと MCP サーバーです。言語サーバー（VS Code の InfoView にゴールやエラーを表示している仕組み）を通して動きます。

https://lean-lang.org/doc/reference/4.36.0/releases/v4.36.0/

ツールチェーンの `bin` には `lean-beam` と `lean-beam-mcp` が入っていて、`lean-beam-mcp --help` では experimental（試験的）と表示されました。今回はエージェントに接続して試してはいません。

## おわりに

以上、Lean 4 を手元に入れて、1+1=2 のような小さな証明を書き、間違えたときの表示も見てみました。あわせて、Lean が AI エージェントでどう使われているかも調べました。

証明が正しいかは Lean が検証してくれるので、通ったかどうかははっきりします。通らないときも、どのゴールが残っているかまで示してくれます。

Lean が気になっている方の参考になれば幸いです。

ありがとうございました。
