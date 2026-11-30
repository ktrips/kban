# kban

リポジトリごとのバックログに「次に作りたいこと」を書き溜め、何からやるか・どう進めるか・何を並行して進めているか・どこまで終わったかを1枚のカンバンで見ながら、GitHub Actions 上の Claude Code に実装させ、テスト → デプロイ → 確認まで進める仕組みです。Web アプリ(Firebase)と iOS アプリ(TestFlight)の両方に対応します。

## できること

- **Google でログイン**して、自分のボードと共有されたボードを開く
- **GitHub を連携**し、そのアカウントのリポジトリ(例: kfit、kmap)をボードに入れる。ボードは複数作れる
- **バックログ**にアイデアを書く。上ほど先にやる。▲▼やドラッグで並べ替え、「AIで優先順位」で順番・サイズ・理由・前提・並行可否を提案させる(アプリのリポジトリの Actions の Claude Code が、Claude の契約で考える。1〜2 分で提案が出る)
- **AIで進め方を作る**: アプリのリポジトリの Actions(`kban-plan.yml`)で Claude Code がコードを読み、仕様、進め方のステップ、受入条件、Claude Code への指示を Issue に書き込み、「次にやる」へ。認証は「AIに渡す」と同じ Secrets(Claude の契約)。1〜2 分でカードに反映
- **スプリント(週)**: バックログなどのカードを「スプリント」の枠へドラッグすると、その週にやるタスクになる(スマホは長押ししてから指で動かす。カードの詳細の「スプリント(週)」でも選べる)。◀▶ で来週の計画もできる。**実装が終わって「確認」以降に進んだカードは、自動でスプリントから外れます**(Actions が工程を進めた分は、開いたときに外します)。**週が終わっても実装が終わっていないカードは、開いたときに自動で今週のスプリントに回ります**(週は端末の時刻の月曜始まり。編集できる人が開いたときに1回だけ動くので、誰も開かなければ次に開くときです)。
  各カードの Claude Code のトークンの目安(同じサイズの実績の中央値、なければサイズ別の既定値)を合計し、「これから使う見込み+その週にすでに使った分」が**週の上限の何%か**を表示。
  使用済みの % は **Claude から取得した実際の値**(契約の週の枠。手元の Claude Code のステータスラインが kban に送る。トップ右上のアカウント → 設定 →「Claude の使用率を kban に送る」で設定)。見込みを % にするための「週の上限のトークン換算」はボード設定で入れる(Claude からは % しか取れないため)
- **AIに渡す**: Issue に `claude` ラベル。Claude Code が実装して PR を作り、あとはワークフローが テスト → デプロイ → 確認 と進める
- **並行・進捗の一覧**: ボードのトップで、全リポジトリの進行中の作業と前提待ち、リポジトリごとの完了率を表示。AI実装中は WIP 3 件まで
- **スタート画面の数**: リポジトリごとに、未着手・実行中・要確認・今週完了の数を出します。数を押すと、そのリポジトリの「いまやること」へ行きます。リポジトリの色は、カードの設定で選べます(追加時は、ほかと離れた色を自動で選びます)
- **いまやること**(リポジトリ画面): 「要確認」(確認待ちのカードと、定期チェックが見つけたずれ)と「実行中」(AI・Actions が進めているもの)を並べます
- **定期チェック**: `kban-check` ワークフローが6時間ごとに、工程と GitHub 側の事実(PR のマージ、経過時間)を突き合わせ、ずれを Issue に印として書きます(実装が止まっている、マージ済みなのに工程が進んでいない、確認待ちが長いなど)。ずれは「要確認」に出て、新しく見つかったものは Issue でメンションされます
- **Web の URL**: 設定の「Web の URL」が空なら、GitHub の Website(リポジトリの About の homepage)を自動で入れます。手で入れた URL は変えません。ホームのカードでは、Web / iOS のうちリンクがある側をボタンで出します
- **共有**: Google のメールアドレスでボードを共有(編集できる / 見るだけ)。編集者は GitHub のコラボレーターにも招待できる

## 実行と進捗

- 「次にやる」のカードで **AIに渡す** と、そのリポジトリの Issue に `claude` ラベルが付き、リポジトリ側の Claude Code(GitHub Actions)が動きます。「追加の指示」を書くと、Issue の「Claude Codeへの指示」に足されます
- カードを開くと **進捗** が見えます(実装中・テスト・デプロイ・確認で表示。実行中は15秒ごとに更新): Claude Code の実行状況(実行中/成功/失敗)、Claude Code が Issue に書く進捗メモ、PR(コミット数・差分)とチェックの結果。見るだけのメンバーにも見えます

## カードのリポジトリを変える

カードを開くと **リポジトリ** の欄があります。別のリポジトリを選んで「移す」と、GitHub の Issue ごと移ります(履歴・コメント・ラベルは引き継ぎ、スクリーンショットは移し先にコピー、前提の番号は外れます。Issue 番号は移し先の新しい番号)。移せるのは、同じボードの同じオーナーのリポジトリで、「バックログ」「次にやる」のカードだけです。

## 手元の Claude で進める(指で動かす)

バックログのカードを **「AI実装中」の列へドラッグ**(スマホでは、カードを開いて **手元のClaudeで進める**)すると、

1. カードが進行中になり(GitHub Actions は動きません)、**Claude に貼り付ける指示がコピーされます**(背景・仕様・受入条件・スクリーンショットの場所つき)。「claude.ai で開く」で、指示を入れた状態で Claude を開くこともできます
2. Claude(VS Code・アプリ・claude.ai)に貼り付けて作業します
3. 終わると、指示の末尾のコマンドで Claude が kban に報告します。**カードが「確認」に進み(スプリントからは外れます)**、報告の `followups`(今回やらなかったこと・気づき)が**新しいアイデアとしてバックログに入ります**
4. 確認して OK を押すと完了です。報告されなかったときは、カードの「実装が終わった」に Claude の最後の報告を貼ります。フォローアップは AI が取り出します(1行1件で直接書いてもよい)

報告用のトークンはカードごとの使い捨てで、14日で切れます。GitHub Actions で自動実行したいときは、従来どおり **AIに渡す** です。

## 自分の Claude Code との連携

ボードのリポジトリ設定 → **Claude Code 連携** で、そのリポジトリに自分の Claude Code をつなぎます(ボードの持ち主のみ)。`install.sh` を手元で実行する代わりになります。

1. **ワークフローを入れる PR を作る**: `kban-claude.yml` など、`install.sh` と同じファイルを `kban/setup-claude` ブランチに入れて PR を作ります。マージすると有効になります
2. **認証を登録**: 手元で `claude setup-token` を実行して出るトークン(Claude の契約)か、Anthropic API キーを貼ると、リポジトリの Actions Secrets に暗号化して保存します。kban には残りません
3. **Claude GitHub App** をそのリポジトリに入れる(GitHub 上の操作。リンクあり)

連携できていないリポジトリのカードには、「AIに渡す」の前に警告が出ます。ワークフローと Secrets を書くため、GitHub の連携に `workflow` 権限が要ります(以前に連携した場合は「連携し直す」)。

## Web と iPhone で同じもの

Web と iPhone アプリは同じサーバーを見ています。画像(`kban-attachments` ブランチ)、バックログ・進捗(GitHub の Issue)、ボードと共有(Firestore)は共通で、どちらから追加・更新してもすぐ反映されます(画面の更新は20秒ごと。iPhone は引っ張って更新)。別物なのは、claude.ai 上の軽量版 `board/index.html` だけです。

## 使用量の目安

「次にやる」のカードで **AIに渡す** の前に、使用量の目安が1行で出ます(例: 約40万トークン)。週の上限に対する割合は、ボード画面のスプリントに出ます。

- 目安は、同じサイズ(S/M/L)の完了済みカードの実績(2件以上)の中央値。なければサイズ別の既定値(S 15万 / M 50万 / L 150万)
- 実績は、リポジトリ側の `kban-claude` ワークフローが Claude Code の実行後に Issue へ記録します(`<!-- kban:tokens=… -->`。入力+出力+キャッシュ作成のトークンと概算ドル)
- 実装中のカードに、ここまでの使用量が出ます。週の「使用済み」は、`kban-claude` が Issue に残す履歴(`<!-- kban:usage=秒:トークン,… -->`)の合計で、**kban から動かした Claude Code の分だけ**です(Claude の契約の枠(%)そのものではありません)。履歴は `install.sh` を入れ直した後の実行分から溜まります。既に `install.sh` を入れたリポジトリは、`install.sh` をもう一度実行して `kban-claude.yml` と `resolve.js` を更新してください

## しくみ

カード = GitHub Issue です。工程は `kban:<工程>` ラベル、順位・理由などは Issue 本文の HTML コメントに入るので、カードの中身は GitHub にあります。kban 側に保存するのは、ユーザー・GitHub の連携・ボード・共有の情報だけです(Firestore)。

```mermaid
flowchart LR
  A[バックログ<br>kban:backlog] -->|AIで進め方を作る| B[次にやる<br>kban:ready]
  B -->|AIに渡す<br>claude ラベル| C[AI実装中<br>kban:building]
  C -->|PR が開く| D[テスト<br>kban:testing]
  D -->|kban-ci 成功| E[デプロイ<br>kban:deploying]
  E -->|プレビュー /<br>TestFlight| F[確認<br>kban:verifying]
  F -->|OK / マージ| G[完了<br>Issue を閉じる]
  D -.->|AIに差し戻す<br>@claude コメント| C
  F -.->|AIに差し戻す| C
```

| 工程 | 誰が進めるか | 何が起きるか |
|---|---|---|
| バックログ → 次にやる | ボードの「AIで進め方を作る」 | `kban-plan.yml` の Claude Code(Claude の契約)が仕様・進め方・受入条件・指示・サイズ・前提を作り、Issue 本文に書く。ワークフローがないリポジトリでは、サーバーに `ANTHROPIC_API_KEY` があるときだけ Claude API で作る |
| 次にやる → AI実装中 | ボードの「AIに渡す」 | `claude` ラベルを付ける → `kban-claude` が Claude Code を起動 |
| → テスト | `kban-flow`(PR opened) | PR の URL を Issue に記録 |
| → デプロイ | `kban-flow`(kban-ci 成功) | Web はプレビューのデプロイ(Firebase Hosting など)、iOS は `kban-testflight` |
| → 確認 | `kban-flow`(deployment_status)/ `kban-testflight` | プレビュー URL か TestFlight のビルド番号を記録 |
| 確認 → 完了 | ボードの「OK」かマージ | Issue を閉じる |
| 差し戻し | ボードの「AIに差し戻す」 | 修正指示を PR に `@claude` 付きでコメント |

## 構成

```
kban/
├─ web/                 Next.js のボード(PWA。iPhone はホーム画面に追加)
│  ├─ auth.ts           Google ログイン(Auth.js)
│  ├─ middleware.ts     未ログインは /login へ
│  ├─ app/              画面(ui/)と API(api/)
│  └─ lib/              GitHub 連携、Issue 本文の形式、工程、AI、保存(store)、権限(access)
├─ ios/                 iPhone アプリ(Web 表示 + 共有シート)。XcodeGen の project.yml
├─ templates/           各アプリのリポジトリに入れるワークフローと CLAUDE.md
├─ scripts/install.sh   templates をアプリのリポジトリに組み込む
└─ board/index.html     claude.ai 上で動く軽量版(Issue を使わずに試せる)
```

## セットアップ

### 1. ボード(web/)を Firebase App Hosting にデプロイ(https://kban--kbanprj.asia-east1.hosted.app)

1. Firebase コンソールでプロジェクトを作り(Blaze プランが必要)、**Firestore** をネイティブモードで作成。`.firebaserc` のプロジェクト ID は `kbanprj`
2. `firebase deploy --only firestore:rules` でルールを反映(ブラウザからの直接アクセスは全拒否。データはサーバーからだけ読み書きする)
3. Google Cloud Console で OAuth クライアント ID(ウェブ)を作り、承認済みの JavaScript 生成元に `https://kban--kbanprj.asia-east1.hosted.app`、リダイレクト URI に `https://kban--kbanprj.asia-east1.hosted.app/api/auth/callback/google` を登録
4. GitHub → Settings → Developer settings → **OAuth Apps** で新規作成し、callback URL に `https://kban--kbanprj.asia-east1.hosted.app/api/github/callback` を登録
5. 秘密の値を Secret Manager に登録(名前は `web/apphosting.yaml` と同じ):
   ```bash
   for n in kban-auth-secret kban-google-id kban-google-secret kban-github-id kban-github-secret kban-anthropic-key; do
     firebase apphosting:secrets:set $n
   done
   ```
   `kban-auth-secret` は `openssl rand -base64 32` の値(後で変えると GitHub 連携が全員やり直し)。ログインを絞るなら `apphosting.yaml` の `KBAN_ALLOWED_EMAILS` を有効にする
6. `firebase apphosting:backends:create --backend kban --root-dir web` で backend を作り、`ktrips/kban` の main に GitHub 連携する(push で自動デプロイ)
7. Firebase コンソール → App Hosting → kban → 設定 → ドメインで `kban.ktrips.net` `kanban.ktrips.net` `board.ktrips.net` を追加し(標準 URL へ転送されます)、表示された DNS レコードを `ktrips.net` に登録
8. 開いて Google でログイン → GitHub を連携 → ボードを作成 → リポジトリを追加

ローカルで動かすとき:

```bash
cd web
cp .env.example .env.local   # Firestore の設定を空にするとメモリ保存(再起動で消える)
npm install
npm run dev                  # http://localhost:3000(OAuth のリダイレクト先も localhost で登録)
```

### 2. iPhone アプリ(ios/)

画面は Web(web/)をそのまま表示します。ネイティブなのは「Google ログイン」と「共有シートからの追加」だけです。

- **共有シートから追加**: 写真・スクリーンショットの共有ボタン → **kban** → メモを書いて「追加」。追加先は前回のリポジトリが初期値です。Safari の URL やテキストも同じように送れます
- **Web の追加欄でも**: 「📷 スクリーンショット」で写真から選ぶ、貼り付け、ドラッグ&ドロップのどれでも添付できます(長辺 1600px に縮めて送信)
- 画像は、そのリポジトリの `kban-attachments` ブランチに保存され、Issue の「背景」に載ります。kban では共有メンバーにも表示されます

ビルド(Mac): `brew install xcodegen && cd ios && DEVELOPMENT_TEAM=<チームID> xcodegen && open Kban.xcodeproj`

1. Apple Developer で App Group `group.net.ktrips.kban` を作り、`net.ktrips.kban` と `net.ktrips.kban.share` の両方に付ける
2. 実機で起動 → 「Google でログイン」(ASWebAuthenticationSession。Google は WebView 内のログインを拒否するため)
3. 以後は共有シートに kban が出ます。トークンは Web のトップ右上のアカウント → 設定 →「iPhone から追加」で作り直せます(古いものは無効)

#### iPhone アプリを TestFlight に配信する

`ios-testflight` ワークフロー(Actions → ios-testflight → Run workflow)が、署名・ビルド・TestFlight へのアップロードまでを行います。署名は App Store Connect の API キーによる自動署名で、証明書のリポジトリ(fastlane match)は要りません。

最初に一度だけ:

1. Apple Developer で App Group `group.net.ktrips.kban` を作る(上の手順 1)
2. [App Store Connect](https://appstoreconnect.apple.com/apps) で新規 App を作る。バンドル ID は `net.ktrips.kban`(`net.ktrips.kban.share` は拡張なので、App は 1 つでよい)
3. App Store Connect → ユーザとアクセス → 統合 → App Store Connect API で、**管理者(Admin)** の権限のキーを作り(「App 管理」では、配布用の署名をクラウドで作れず Export が失敗する)、`.p8` をダウンロードする(一度しか取れない)
4. このリポジトリ(ktrips/kban)の Settings → Secrets and variables → Actions に登録する

| 種類 | 名前 | 値 |
|---|---|---|
| Secret | `ASC_KEY_ID` | API キーの Key ID |
| Secret | `ASC_ISSUER_ID` | Issuer ID |
| Secret | `ASC_KEY_P8` | `.p8` ファイルの中身(`-----BEGIN PRIVATE KEY-----` から末尾まで) |
| Variable | `DEVELOPMENT_TEAM` | Apple Developer のチーム ID(10 文字) |

アップロード後、App Store Connect → TestFlight で処理が終わると、TestFlight アプリから入れられます。ビルド番号は Actions の実行番号です。

### 3. アプリのリポジトリに Claude Code 連携を入れる

```bash
bash scripts/install.sh ~/src/kfit both Kfit    # iOS+Web。最後の引数は Xcode の scheme
bash scripts/install.sh ~/src/kmap both Komap
```

対象リポジトリで:

1. 追加されたファイルをコミットして main に push
2. Claude GitHub App をインストール(ターミナルの Claude Code で `/install-github-app`)
3. Secrets に `CLAUDE_CODE_OAUTH_TOKEN`(`claude setup-token`。Claude の契約=Subscription で動く)。契約を使わないときだけ `ANTHROPIC_API_KEY`(従量課金)。両方あっても、トークンがあれば API キーは使われません
4. Web: PR ごとのプレビューのデプロイ(Firebase Hosting のプレビューチャンネルなど)を用意する。GitHub の `deployment_status` が成功になると自動で「確認」へ進む(Firebase でこのイベントが出るかは未確認)
5. iOS: TestFlight 用 Secrets を登録し、手元で一度 `fastlane match appstore`

| Secret | 用途 |
|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN`(優先)/ `ANTHROPIC_API_KEY` | Claude Code の実行(前者は Claude の契約、後者は API の従量課金) |
| `ASC_KEY_ID` / `ASC_ISSUER_ID` / `ASC_KEY_P8` | App Store Connect API キー |
| `MATCH_GIT_URL` / `MATCH_PASSWORD` / `MATCH_GIT_BASIC_AUTHORIZATION` | 署名証明書(fastlane match) |

## 共有について

- 共有はボード単位です。リポジトリ1つだけを共有したいときは、そのリポジトリだけのボードを作って共有します
- 共有された人がボードで Issue を動かすと、GitHub 上は**ボードの持ち主のアカウント**で操作されます。相手は GitHub の権限がなくても使えます
- 「見るだけ」の人は API 側でも書き込みが拒否されます

## 開発

```bash
cd web
npm test          # Issue 本文の形式、工程判定、保存と共有、トークン暗号化
npm run typecheck
npm run build
```

## 注意点

- `kban-check`(定期チェック)は `install.sh` で入ります。すでに入れたアプリのリポジトリは、`scripts/install.sh` をもう一度実行して `kban-check.yml` と `resolve.js` を更新してください
- `kban-ci` というワークフロー名で CI を見ています。名前を変えるときは `kban-flow.yml` と `kban-testflight.yml` も変更してください
- `anthropics/claude-code-action@v1` の入力(`label_trigger`、`claude_args` など)はアクションの更新で変わることがあります
- `AUTH_SECRET` を変えると、保存済みの GitHub トークンを復号できなくなります(全員 GitHub の連携し直し)
