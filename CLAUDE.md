# kban — Claude Code 向けメモ

Ken(GitHub: ktrips)の個人開発用カンバン。日本語 UI。ユーザーとのやりとりも日本語で。

## 何をするものか

リポジトリ(ktrips/kfit、ktrips/kmap など)ごとに「次に作りたいこと」をバックログに書き、
優先順位 → 進め方 → Claude Code(GitHub Actions)で実装 → テスト → デプロイ(Firebase / TestFlight)→ 確認 → 完了
を1枚のボードで回す。何からやるか・並行して何が進んでいるか・どこまで終わったかを一覧できることが中心の要件。

## 設計の要点

- **カード = GitHub Issue**(`kban` ラベル)。工程は `kban:<stage>` ラベル。stage は
  `backlog → ready → building → testing → deploying → verifying → done`(`web/lib/stages.ts`)
- Issue 本文は固定の Markdown セクション(背景 / 仕様 / 進め方 / 受入条件 / 前提 / Claude Codeへの指示)と、
  `<!-- kban:rank=… -->` などの HTML コメント(rank, reason, parallel, pr, preview)。形式は `web/lib/body.ts`、テストあり
- **ログインは Google(Auth.js v5, `web/auth.ts`)**。uid は `google:<sub>`。
  GitHub は自前の OAuth(`/api/github/connect` → `/callback`)で、トークンは AES-GCM で暗号化して Firestore のユーザーに保存
- **ボード** = リポジトリの集まり。持ち主 + メンバー(email → editor/viewer)。保存は `web/lib/store.ts`(Firestore、ローカルはメモリ)
- **権限は `web/lib/access.ts` の `access(boardId, "view"|"edit"|"owner")` で一元化**。
  GitHub 操作は常にボード持ち主のトークンで行う(共有相手は GitHub 権限不要)
- 自動で工程を進めるのは各アプリ側のワークフロー(`templates/.github/workflows/kban-*.yml` + `templates/.github/kban/resolve.js`)。
  `scripts/install.sh` でアプリのリポジトリにコピーする。工程は前にしか進めない(resolve.js)
- **「AIで進め方を作る」はアプリのリポジトリの Actions(`templates/.github/workflows/kban-plan.yml`)で、Claude の契約(`CLAUDE_CODE_OAUTH_TOKEN`)を使う Claude Code が行う**。
  サーバーは `requestPlan`(`lib/github.ts`)で workflow_dispatch し、Issue に `<!-- kban:planning=秒 -->` を付けるだけ。結果は `resolve.js` の `applyPlan` が Issue に書く(本文の形式は `body.ts` と同じ。`lib/plan.test.ts` が確認)。
  kban-plan.yml がないリポジトリだけ、サーバーに `ANTHROPIC_API_KEY` があれば従来どおり Claude API(`makePlan`)
- **「AIで優先順位」も Actions(`kban-prioritize.yml`)の Claude Code(Claude の契約)**。`requestPrioritize` で workflow_dispatch し、
  `resolve.js applyPriorities` が各カードに `<!-- kban:proposal=時刻;順番;サイズ;並行可;前提;理由 -->` を書く。画面は `lib/priority.ts collectProposal` で集めて出し、
  「この順番にする」で順番を確定して印を消す(`ai` の `dismiss`)。失敗は `GET .../ai` の最新の実行で知らせる。ワークフローがなければ API キーで従来どおり
- 差し戻しの文面・フォローアップ抽出はまだサーバーから Claude API(`web/lib/ai.ts`、`KBAN_MODEL`、要 `ANTHROPIC_API_KEY`)

- **定期チェック**: `templates/.github/workflows/kban-check.yml`(6時間ごと)→ `resolve.js checkCards` が、工程と GitHub 側の事実のずれを Issue に `<!-- kban:check=秒;種類;メッセージ -->` で書く。`lib/check.ts` が集め、リポジトリ画面の「いまやること」(RepoTodo.tsx)と「要確認」に出す。新しいずれは Issue でメンション
- **お知らせとバッジ**: `GET /api/alerts` が、GitHub の連携切れ(`lib/ghstatus.ts`: 復号できない・401・期限切れで更新不可)と、カードの確認待ち・定期チェックのずれ・24時間以内の実行中を、いまの状態から毎回作る(`lib/alerts.ts buildAlerts`、保存はしない。完了は出さない。確認を終えると数が減る)。
 「既読」だけ `User.dismissed` に覚える(`POST /api/alerts {dismiss|all}`。連携切れは既読にできず、再連携で消える。もう出ない id は GET で整理)。画面は `ui/Alerts.tsx useAlerts` が 1 分ごと・画面に戻ったときに取り、スタート画面に 1 行で最大 5 件(`AlertCards`、残りは「詳細を見る」)。行を押すと `#b/…?card=番号` でそのカードが開く。数を `navigator.setAppBadge`(ホーム画面の Web アプリ)と iPhone アプリのバッジ(WKWebView の `kbanBadge` メッセージ → `UNUserNotificationCenter.setBadgeCount`)に出す。カードを更新すると `invalidateCards` で一覧の覚えを捨て、次の取得で数が変わる。
 バッジが更新されるのはアプリ/画面を開いている間だけ(閉じている間はプッシュ通知が要る。未実装)
- **GitHub トークンの更新**: GitHub App の「ユーザー認可トークンの期限」が有効なら、連携時に `refresh_token` と期限(`User.github.refresh/expiresAt`)も保存し、`store.ts githubToken` が期限の 5 分前に更新する(`lib/ghtoken.ts`)。期限のない OAuth App のトークンでは何もしない
- **スタート画面の数**: `lib/stats.ts repoStats` が未着手・実行中・要確認・今週完了を数える。`GET /api/boards` が各リポジトリの `cards` と `pushedAt` を返す
- **リポジトリの色**: `RepoSettings.hue`(`lib/color.ts`、候補 12 色)。未設定はリポジトリ名のハッシュ。追加時は `autoHue` で既存と離れた色を選ぶ
- **Web URL の自動取り込み**: `lib/github.ts fillRepoWebUrls` が、ボード読み込み時(編集できる人のみ)に空の `url` を GitHub の `homepage` で埋める。空だった repo は 6 時間再確認しない。判定は `lib/homepage.ts`(http(s) のみ)
- **ボードの GitHub アカウント**: `Board.account`(作成した人の GitHub login)。名前を空で作るとアカウント名がボード名になる。表示ではボードのアカウントの持ち主(`ktrips/`)を省く(`shortFull`)

## スプリント(週)

- カードの `<!-- kban:sprint=YYYY-MM-DD -->`(その週の月曜、見ている端末の時刻)。工程とは別の軸。計算は `lib/sprint.ts`(テストあり)
- 量 = 未完了カードの目安(`usage.ts` の `estimate`、実装中は使った分を引く)の合計 + その週にすでに使った分(Issue の usage 履歴)。分母はボードの `weekTokens`(ボード設定で手入力)
- **Claude の使用率**(5時間枠・7日枠の %): サーバーから Claude に問い合わせる公開 API はない。手元の Claude Code のステータスラインが受け取る `rate_limits` を、
  `web/public/kban-statusline.sh` が `POST /api/limits`(Bearer `kbl_…`、ユーザーごと。`store.ts issueLimitsToken`)で送る。保存は User.limits、形式は `lib/limits.ts`。
  ボードではボードの持ち主の値を使い、今週のスプリントの使用済み % はこれを優先する(`sprintLoad` の `claude`)
- ドラッグ: マウスは HTML の draggable、タッチは `app/ui/touchDrag.ts`(長押しで持ち上げ、指の下の `data-drop` = `sprint:週` / `lane:工程` / `card:番号` に落とす)

## iPhone

- `ios/`(SwiftUI + WKWebView + 共有シート拡張。XcodeGen)。UI は web/ を表示するだけ。Google は WebView ログイン不可なので、
  `ASWebAuthenticationSession` → `/api/native/start` → `kban://done?code&token` → `/api/native/exchange`(セッション Cookie を発行)
- 共有シートは個人トークン(`kbt_…`、`store.ts` にハッシュで保存)を Bearer で `/api/capture` に送る。追加処理は `lib/capture.ts` で Web の追加欄と共通
- スクリーンショットは `lib/attach.ts` が `kban-attachments` ブランチに commit し、Issue の背景に Markdown 画像で入れる。表示は `/api/boards/.../img/[name]`
- 画像の読み出しは `lib/image.ts`。Octokit の `mediaType: raw` は charset=utf-8 付きの応答を文字列にして**バイナリを壊す**ので使わない(base64 / blob API)。アップロード時は `sniffImageType` で中身から形式を判定
- **一部未検証**: Swift のコードはこの環境(Linux)でビルドしていない。CI の `ios-testflight`(実行 #9、2026-11-29)で Archive と TestFlight アップロードまで通ったが、実機での動作は未確認(`ios-build.yml` も含む)

## 手元の Claude で進める

- 「AI実装中」へのドロップ / 「手元のClaudeで進める」→ `POST .../cards/[n]/handoff`: 工程を building にし、Issue に `<!-- kban:runner=local -->`(`claude` ラベルは付けない)。指示は `lib/prompt.ts`、カード専用の使い捨てトークン `kbc_…`(`store.ts`、14日)を末尾に入れる
- Claude が `POST /api/done`(Bearer `kbc_…`)で `{summary, followups[]}` を報告 → `lib/complete.ts` が**「確認」に進めて**(スプリントから外れる。OK で完了)、followups をバックログの新カードにする。画面の「完了にする」(`.../complete`)は summary から `ai.ts extractFollowups` でも取り出せる
- クリップボードは Safari の制約で、操作の直後に Promise のまま `ClipboardItem` に渡す(`ui/Handoff.tsx`)

- カードのリポジトリ変更: `POST .../cards/[n]/move` → `lib/move.ts`(GraphQL `transferIssue`)。同じオーナー・backlog/ready のみ。画像は移し先にコピーして URL を差し替える。**未検証**(実際の GitHub では動かしていない)
- 新しいリポジトリにする: 同じ route に `{create:{name,private}}`(ボードの持ち主のみ)→ `graduateCard`: リポジトリ作成 → カードを最初のタスクに移す → ボードに追加 → `installClaude` の PR。**未検証**
- 実装が終わって確認以降(verifying/done)に進んだカードはスプリントから外れる: `updateCard` が stage を verifying/done にするとき sprint を空にする。workflow(resolve.js)が進めた分は `exitTargets` を画面が開いたとき片付ける
- スプリントの自動繰り越し: 週が過ぎても実装が終わっていないカード(`lib/sprint.ts rolloverTargets`、確認以降は対象外)を、画面が開いたとき `ui/useRollover.ts` → `POST /api/boards/[id]/rollover {week}` で今週に回す。週の区切りが端末の時刻なので、サーバーの定時実行ではなく画面から呼ぶ

## Claude Code 連携(リポジトリ側)

- `templates/` が元。Firebase の build は `web/` だけでも動くよう、`web/scripts/sync-templates.mjs`(`prebuild`)が `web/lib/templates.generated.ts` に埋め込む。**templates を変えたら `npm run sync-templates` してコミット**(テストが古さを検出)
- `web/lib/install.ts` は `scripts/install.sh` と同じ内容(片方を変えたらもう片方も)。`lib/github.ts` の `installClaude`(PR 作成)/ `setClaudeSecret`(libsodium で暗号化)/ `claudeStatus`
- GitHub OAuth のスコープは `repo workflow read:user`

## もう一つのボード(claude.ai 版)

`board/index.html` は claude.ai の Artifact として公開しているボード(Ken の claude.ai アカウント)。
データは Artifact のデータベース、AI は Artifact の sample、リポジトリ一覧は Claude Code Remote コネクタの list_repos。
Issue とは同期していない(Issue 作成は GitHub の新規 Issue 画面へのリンクで渡す)。本番は web/。
見た目(CSS トークン)は両者で共通。`web/app/globals.css` は board/index.html の `<style>` から作っている。

## コマンド

```bash
cd web && npm install
npm test           # node --test(body / stages / store)
npm run typecheck
npm run build
npm run dev        # .env.local が必要(.env.example 参照)
```

## 現状と残作業

できている:
- web: Google ログイン、GitHub 連携、ボード作成・削除・改名、リポジトリ追加/設定/削除、共有(email + 権限、任意で GitHub コラボレーター招待)、
  リポジトリのボード(バックログ順位、AI 優先順位、AI 進め方、前提・並行可・サイズ、WIP、進捗)、見るだけモード
- スタート画面の数・リポジトリの色・Web URL の自動取り込み・ホームのリポジトリカードの Web / iOS ボタン・リポジトリ画面の「いまやること」
- templates: Claude Code 起動、工程自動移動、Web CI、iOS CI、TestFlight、定期チェック(kban-check)
- テスト(54 件)・型チェック・ビルドは通る。Firebase App Hosting にデプロイ済み(`main` の push で自動。https://kban--kbanprj.asia-east1.hosted.app)
- iOS: `ios-testflight` で Archive と TestFlight アップロードまで成功(2026-11-29、実行 #9)

次にやること(優先順):
1. 実環境での通し確認(Google OAuth、GitHub OAuth App、Firestore、ANTHROPIC_API_KEY。デプロイ自体は済み)
2. kfit / kmap に `scripts/install.sh` を入れ、1件を backlog → done まで通す。`claude-code-action@v1` の入力名を実物で確認
3. GitHub の 1 リクエストずつのカード更新(setRanks)が遅ければ GraphQL でまとめる
4. ボード更新は 20 秒ポーリング。必要なら GitHub Webhook → 再読込に変える
5. 共有の招待メール送信(いまは相手がログインすると表示されるだけ)
6. claude.ai 版ボードのデータを web 版(Issue)へ移す仕組み(必要なら)
