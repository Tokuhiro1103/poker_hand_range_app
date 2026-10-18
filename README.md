# Range Notes

プリフロップのハンドレンジを記録・比較するための、**自分専用** Web アプリです。
見本レンジ（GTO など）と自分のレンジを 13×13 グリッドで並べ、ハンド単位でズレを確認できます。

- 要件定義：[`docs/requirements.md`](docs/requirements.md)
- 個人利用に限定します（収益化・共有・外部サービスからの自動取得はしません）。詳細は要件定義書 6 章

## 主な機能

| 機能 | 内容 |
|---|---|
| シチュエーション管理 | トーナメント / キャッシュ、6・8・9max、ポジション、状況（RFI / vs Open / vs Limp / vs 3bet / vs 4bet / vs All-in）、相手ポジション、間にコールした人（マルチウェイ）、BB 数、アンティ |
| レンジ編集 | ブラシ方式のドラッグ塗り（PC・スマホ）、混合頻度（0.1% 刻み）、Raise のサイズ別管理、Undo / Redo、ショートカット |
| 表示 | アクション頻度に応じた色の帯、アクション別の合計頻度・コンボ数、ハンド別の頻度表示、BB 数の切り替え |
| 比較 | 見本・マイレンジ・差分の 3 グリッド、入れすぎ / 足りない / アクション違いの判定、差分ハンド一覧、一致率・参加率、Raise 合算 / サイズ別 |
| データ管理 | JSON のエクスポート / インポート（検証つき）、バックアップを促す表示 |
| 認証 | 自分専用ログイン（ユーザー名とパスワードのハッシュを環境変数で持つ）、ログイン試行の制限 |

## 技術スタック

Next.js 16（App Router）/ TypeScript / Tailwind CSS 4 / Radix UI / Zustand / Zod / Drizzle ORM / PostgreSQL（`pg`）/ Vitest / Playwright

## セットアップ（ローカル開発）

必要なもの：Node.js 22 以上、Docker

```bash
# 1. 依存パッケージ
npm install

# 2. ローカル DB（PostgreSQL）を起動
docker compose up -d

# 3. 環境変数のひな形をコピー
cp .env.example .env.local

# 4. パスワードのハッシュを作る（対話入力。画面にもシェルの履歴にも残らない）
npm run hash-password
#    → 表示された APP_PASSWORD_HASH=... の行を .env.local に貼る
#    → APP_USERNAME と SESSION_SECRET（`openssl rand -base64 32` など）も .env.local に設定する

# 5. マイグレーション
npm run db:migrate

# 6. 起動
npm run dev                       # http://localhost:3000
```

> ローカル DB は **5433 番ポート**で公開しています（PC 側の PostgreSQL と 5432 が衝突しやすいため）。

### 環境変数

| 変数 | 内容 |
|---|---|
| `DATABASE_URL` | PostgreSQL 接続文字列 |
| `SESSION_SECRET` | セッショントークンの HMAC 用の秘密鍵。本番で未設定または `change-me` のままだと起動時にエラーになる |
| `APP_USERNAME` | ログインのユーザー名（大文字小文字は区別しない。英数字・`_`・`-`、3〜32 文字） |
| `APP_PASSWORD_HASH` | パスワードの bcrypt ハッシュを base64 にしたもの。`npm run hash-password` で作る |

`APP_USERNAME` と `APP_PASSWORD_HASH` が未設定または不正だと、ログインできません（ログイン画面にその旨が出ます）。

## 自分専用ログインについて

ユーザー登録の機能はありません。ログインできるのは、環境変数の `APP_USERNAME` と `APP_PASSWORD_HASH` に一致する 1 人だけです。

- パスワードの**平文は保存しません**。ハッシュだけを環境変数に置きます。ハッシュは `$` を含むと `.env` ファイルで変数展開されて壊れるため、base64 に包んだ 1 行にしてあり、`.env.local` にもデプロイ先の環境変数にもそのまま貼れます
- データの持ち主を結びつけるため、DB の `users` に行を持ちます。初回ログイン時に自動で作られ、同じユーザー名なら既存の行（とそのデータ）を使います。**ユーザー名を変えると、それまでのデータは見えなくなります**
- `users` に別の行があっても、`APP_USERNAME` 以外のユーザーのセッションは受け付けません
- ログイン失敗は、本人のユーザー名で 15 分間に 5 回まで（ロック中は正しいパスワードでも拒否）。本人以外のユーザー名での失敗は、名前によらず共通の枠で数えます
- 失敗のメッセージは、ユーザー名違い・パスワード違い・ロック中のどれでも**同じ文言**です。bcrypt の照合も毎回 1 回行うので、文言からも応答時間からも、ユーザー名が存在するかは分かりません

### パスワードを変えるとき

1. `npm run hash-password` で新しいハッシュを作る
2. `.env.local`（本番は環境変数）の `APP_PASSWORD_HASH` を更新する
3. **`SESSION_SECRET` も変える**（古いログインがすべて無効になる）
4. 本番は再デプロイする

## コマンド一覧

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー |
| `npm run build` / `npm run start` | 本番ビルド / 起動 |
| `npm run lint` / `npm run typecheck` | ESLint / 型チェック |
| `npm test` | ユニットテスト（DB 不要） |
| `npm run test:db` | DB を使うテスト（`docker compose up -d` が必要） |
| `npm run e2e` | E2E テスト（Playwright） |
| `npm run db:generate` | スキーマ変更からマイグレーション SQL を生成 |
| `npm run db:migrate` | マイグレーションを適用 |
| `npm run hash-password` | パスワードのハッシュを作る |

### E2E テストについて

- 事前に `npx playwright install chromium` を一度実行します
- **専用のポート（3100）で、本番ビルド（`next build` → `next start`）を自動で起動して**実行します。自分の開発サーバー（3000 番）とは干渉しません
- ログイン情報はテスト用サーバーにだけ渡されます（ユーザー名 `e2euser`）。`.env.local` の自分のログイン情報は使われず、事前のユーザー作成も不要です
- DB は `.env.local` の `DATABASE_URL`（ローカルの開発用 DB）を使います。E2E のデータは `e2euser` のものだけで、自分のデータには触れません
- テストは自分でデータを作って片付けます。失敗した場合は、`e2euser` のシチュエーションが残ることがあります

## ディレクトリ構成

```
src/
  app/                 画面（App Router）
    (auth)/            ログイン
    (app)/             ログイン後の画面（シチュエーション、レンジ、比較、設定）
    actions/           Server Actions（auth / situations / ranges / data）
  components/          レンジのグリッド・エディタ・比較表示
  lib/
    poker/             ドメインロジック（ハンド、頻度、比較・一致率、状況の有効性判定）
    range/             エディタの状態（Zustand）、保存データの検証
    situations/        シチュエーションの入力検証、クエリ、レンジ複製
    data/              エクスポート / インポート
    auth/              ログイン設定、セッション、パスワード、ログイン制限
  db/                  Drizzle のスキーマと接続
  proxy.ts             未ログイン時のリダイレクト、noindex ヘッダー
scripts/               パスワードのハッシュ作成
drizzle/               マイグレーション SQL
e2e/                   Playwright のテスト
docs/                  要件定義書
```

## 設計メモ

- **頻度は 0.1% 単位の整数**（0〜1000、合計 1000）で保持します。浮動小数点の丸め誤差を避けるためです
- **未登録のハンドは Fold 100%** として扱います。Fold のみのハンドは DB に保存しません
- **Check / Call / All-in は常にアクションに含まれます**（ON/OFF なし）。オープンリンプは RFI の Call で表し、状況としての Limp は持ちません
- **状況の有効性**はアクション順のシミュレーションで判定し、フォームには有効な選択肢だけを出します（`src/lib/poker/situation.ts`）
- **保存はそのレンジのセルを全置換**（1 トランザクション）です。最大 169 ハンドなので差分更新はしません
- **データの分離**：自分専用モードでも、全クエリが `user_id` で絞られます（`npm run test:db` の分離テストで確認）
- **Cache Components は無効**にしています。全画面がログイン必須の動的画面のためです
- **インポートの上限は 4MB** です（Vercel の関数リクエスト本文の上限に合わせています）

## 本番デプロイの前提（Vercel + Neon）

デプロイ手順そのものは別途確認してから行う想定です。前提だけ整理します。

- DB：Neon の **pooled 接続文字列**（ホスト名に `-pooler` を含むもの）を `DATABASE_URL` に設定し、`sslmode=require` を付けます
- マイグレーション：デプロイ前に、本番の `DATABASE_URL` を指定して `npm run db:migrate` を実行します
- 環境変数：`SESSION_SECRET`、`APP_USERNAME`、`APP_PASSWORD_HASH`（`.env.local` と同じ値をそのまま貼れます）。`NEXT_PUBLIC_` は付けないので、ブラウザには出ません
- 初回ログイン時に、本番 DB に自分のユーザー行が自動で作られます。本番 DB に対するスクリプト実行は不要です
- Neon は無通信で停止し、次のアクセスで起動します。初回表示が数秒遅れることがあります（接続のタイムアウトは 20 秒）
- Vercel Hobby プランは非商用の個人利用が条件です

## セキュリティ

主な対策と、既知の制約です。

| 項目 | 内容 |
|---|---|
| 認証 | 環境変数のユーザー名とパスワードのハッシュ（bcrypt cost 12）。DB のセッションには、Cookie のトークンそのものではなく HMAC を保存。`APP_USERNAME` 以外のセッションは無効 |
| Cookie | `httpOnly` / `Secure`（本番）/ `SameSite=Lax`。有効期間 30 日、ログアウトで DB のセッションも削除 |
| CSRF | すべての更新は Server Actions（Next.js の Origin 検証）＋ SameSite=Lax。Route Handlers・GET での更新はなし |
| データの分離 | 全クエリが `user_id` で絞られる（DB の統合テストで確認）。全 Server Actions が冒頭で認証を確認 |
| 入力の検証 | すべての入力を Zod で検証。SQL はパラメータ化（Drizzle）。インポートは 4MB まで・件数上限・全体検証 |
| ヘッダー | CSP（本番）、HSTS（本番）、`X-Frame-Options: DENY`、`nosniff`、`Referrer-Policy`、`Permissions-Policy`。`X-Powered-By` なし |
| 検索エンジン | `noindex`（メタタグ・ヘッダー）と `robots.txt` で全拒否。未ログインではレンジを一切表示しない |
| 依存パッケージ | `npm audit --omit=dev` で脆弱性 0 件（デプロイ前にもう一度確認する） |

**既知の制約（許容している）**

- **ロックによる締め出し**：本人のユーザー名を知っている人が、15 分間に 5 回失敗させ続けると、ログインできなくなります（データは見られません）。IP 単位の制限は設けていません。ユーザー名を推測されにくいものにする、デプロイ先のファイアウォール / レート制限を使う、といった対策が可能です
- **CPU の消費**：ログインの試行ごとに bcrypt の計算が 1 回走ります（応答時間を揃えるため）。大量のリクエストへの対策はデプロイ先のファイアウォールに任せます
- **CSP の `unsafe-inline`**：Next.js のインラインスクリプトに必要なため許可しています。外部スクリプトの読み込み・外部への送信・フォーム送信先の変更・埋め込みは禁止されています

## 運用上の注意

- **環境変数をコードやリポジトリに書かない**でください。`.env.local` は `.gitignore` 済みで、`.env.example` にはプレースホルダーしか入っていません
- **バックアップ**：設定画面からエクスポートして保管してください。最終エクスポートから 30 日以上たつと設定画面に表示が出ます
- **見本レンジ**は、外部ツールから手で書き写す前提です。書き写したレンジをリポジトリやテストデータに含めないでください（要件定義書 C-04）
- ポーカーのプレイ中には使用しないでください（C-05）
