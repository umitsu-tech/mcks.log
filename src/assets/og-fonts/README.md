# og-fonts

OG画像のビルド時生成（src/lib/og-image.ts）専用のフォント。サイトの配信アセットには含まれない。

- NotoSansJP-Bold.ttf / NotoSansMono-Regular.ttf / NotoSansMono-Bold.ttf
- 出典: Google Fonts（Noto Sans JP / Noto Sans Mono）
- ライセンス: SIL Open Font License 1.1 — https://openfontlicense.org

## 絵文字（Twemoji）

上のフォントには絵文字が無いので、タイトルの絵文字は Twemoji の SVG に差し替えて描く（issue #55）。SVG はリポジトリに置かず、ビルド時に jsDelivr から版を固定した URL（`gh/jdecked/twemoji@v17.0.3`）で取る。取れなかったときはビルドを止めず、その絵文字を空けて描く。

- 出典: Twemoji — https://github.com/jdecked/twemoji （Copyright Twitter, Inc and other contributors）
- ライセンス: CC-BY 4.0 — https://creativecommons.org/licenses/by/4.0/
