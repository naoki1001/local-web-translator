# ことば — Local Web Translator

GitHub Pagesで動く、日本語・英語のシンプルな翻訳ページです。
PLaMo 3 Translateの量子化モデルをブラウザー内で実行し、入力文・翻訳結果を外部に送信しません。
サーバー、アカウント、APIキーは不要です。

## できること

- 日本語 ⇄ 英語の翻訳（1回1,000文字まで）
- 翻訳結果の逐次表示、コピー、言語の入れ替え、入力クリア、例文
- Ctrl / Cmd + Enterで翻訳
- 初回ダウンロードの進捗表示、読み込み・推論の中止、失敗後の再試行
- PC・スマートフォン向けレイアウト、キーボード操作、状態通知

## 開発環境

ツールは **mise**、JavaScriptの依存関係は **pnpm** で管理します。
Node.jsやpnpmの直接インストール、npm installは使いません。

| ツール                 | 固定バージョン                     |
| ---------------------- | ---------------------------------- |
| Node.js                | 26.14.0（導入時の最新LTSメジャー） |
| pnpm                   | 12.26.0                            |
| Vite                   | 8.4.1                              |
| wllama / wllama-compat | 4.0.0                              |
| Playwright             | 1.65.2                             |
| Prettier               | 3.10.1                             |

[mise](https://mise.jdx.dev/getting-started.html)の導入後、このリポジトリで実行します。

```sh
mise trust
mise install
mise run setup
mise run dev
```

開発サーバー: `http://127.0.0.1:5173/`

`mise.toml`と`package.json`のpackageManagerを同じバージョンに固定し、
`pnpm-lock.yaml`をコミットしています。CIも同じmise設定を利用します。
`pnpm-workspace.yaml`では公開後24時間以内のパッケージを避け、依存パッケージの
インストールスクリプトを許可リスト方式（初期状態は全て未許可）にしています。
既知の信頼情報が低下する更新や、推移依存からのGit・URL取得も制限します。

依存更新時は最新LTSを[Node.js公式リリース一覧](https://nodejs.org/en/about/previous-releases)で確認し、
miseとpackage.jsonの固定版を合わせて更新してください。古いmiseの`node@lts`別名が
前のLTSメジャーを示す場合があるため、設定には確認した具体的なバージョンを使います。
変更後はlockfileを更新し、以下のチェックと実モデルテストを実行します。

## 検証

```sh
mise run check
mise run test-browser
mise exec -- pnpm audit --audit-level high
```

ブラウザーテストはビルド済みサイトを`/local-web-translator/`以下に配信します。
Windowsではインストール済みEdge、その他の環境ではPlaywright Chromiumを使用します。
必要に応じて`mise exec -- pnpm exec playwright install chromium`でテスト用ブラウザーを取得してください。
WindowsでChromiumを使う場合は`PLAYWRIGHT_CHANNEL=chromium`を指定できます。

通常のブラウザーテストは推論部分だけを通信境界でモックし、UI・進捗・中止・再試行・
コピー・言語切替・結果の無効化・モバイル表示を検証します。
実モデルによる日英双方向の翻訳、ネットワークを切断した後の推論、入力文が通信に
含まれないこと、再読み込み後のキャッシュ再利用、実推論の中止・再試行は、別のテストで確認します。
実モデルの動作確認にはWindows版Microsoft Edgeを使用しています（WebGPUなし、cross-origin isolationなし）。

```sh
# 初回は約573MBのモデルをダウンロードします。
mise run test-model
```

CIではunitテスト、ビルド、依存監査、UIテストを実行します。
大きなモデルを毎回取得しないよう、実モデルテストは手動実行です。

## GitHub Pages

1. リポジトリの **Settings → Pages → Build and deployment → Source** を **GitHub Actions** に設定します。
2. PRを`main`にマージします。
3. `Check and deploy Pages`のcheckジョブ通過後、`dist/`が公開されます。

標準の公開先は `https://naoki1001.github.io/local-web-translator/` です。
PRではチェックのみを実行し、公開はしません。`main`に対してworkflow_dispatchによる再デプロイもできます。

Viteの`base: './'`により、JS・CSS・WASMのパスは相対パスになります。
リポジトリのサブパスやカスタムドメインで動かせます。モデルファイルはPagesに含めません。
WebAssemblyを1スレッドで実行するため、Pagesで設定できないCOOP/COEPヘッダー、
SharedArrayBuffer、WebGPUには依存しません。推論自体はwllamaのWorker内で動きます。

## モデルとプライバシー

- モデル: [pfnet/plamo-3-translate-0.8b-GGUF](https://huggingface.co/pfnet/plamo-3-translate-0.8b-GGUF)
- ファイル: `plamo-3-translate-0.8b-Q4_K_M.gguf`（約573MB）
- 固定リビジョン: `7de4409f84a9d70e3a5e87b81e84883d49f77b58`
- 推論: [wllama](https://github.com/ngxson/wllama) / llama.cpp / WebAssembly
- プロンプト: モデル公式のPFML3形式。最大コンテキスト4,096トークン、最大出力1,024トークン。

初回翻訳時にHugging Faceからモデルを取得し、ブラウザーのストレージにキャッシュします。
翻訳文はHTTPリクエスト、URL、ログに入れません。アプリのJS・WASM・CSSは同じ静的サイトから取得します。
分析ツール、外部フォント、翻訳API、サーバー側の推論はありません。

モデルを読み込み済みのページでは通信がなくても続けて翻訳できます。
ページそのもののオフライン起動を保証するPWAではありません。
キャッシュが削除されたり、ブラウザーの空き容量が不足したりすると再取得が必要になります。
保存データはブラウザーのサイトデータ設定から削除できます。文章と結果は永続保存しません。

最新のChrome・Edge・Firefox・Safariが対象です。実行速度と必要メモリーは端末によって異なり、
低メモリー端末・プライベートブラウズでは動作しないことがあります。
軽量モデルの翻訳品質には限界があります。出力上限に達した場合は途中の結果であることを表示します。
文が長すぎる場合は黙って切り捨てず、短く分けるよう案内します。

## ライセンス・クレジット

PFN™ translate model

モデルは[PLaMo Community License](https://huggingface.co/pfnet/plamo-3-translate-0.8b-GGUF/tree/main/LICENSE)に従います。
モデルの重みはこのリポジトリに同梱していません。利用条件はモデル配布元を確認してください。
wllamaとwllama-compatはMITライセンスです。
