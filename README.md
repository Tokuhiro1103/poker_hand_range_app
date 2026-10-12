# Range Notes

プリフロップのハンドレンジを記録・比較するための、**個人用** Web アプリです。
見本レンジ（GTO など）と自分のレンジを 13×13 グリッドで並べ、ハンド単位でズレを確認できます。

- 要件定義：[`docs/requirements.md`](docs/requirements.md)
- 個人利用に限定します（収益化・共有・外部サービスからの自動取得はしません）。詳細は要件定義書 6 章

## 主な機能

| 機能 | 内容 |
|---|---|
| シチュエーション管理 | トーナメント / キャッシュ、6・8・9max、ポジション、状況（RFI / Limp / vs Open / vs Limp / vs 3bet / vs 4bet / vs All-in）、相手ポジション、間にコールした人（マルチウェイ）、BB 数、アンティ |
| レンジ編集 | ブラシ方式のドラッグ塗り（PC・スマホ）、混合頻度（0.1% 刻み）、Raise のサイズ別管理、Undo / Redo、ショートカット |
| 表示 | アクション頻度に応じた色の帯、アクション別の合計頻度・コンボ数、ハンド別の頻度表示、BB 数の切り替え |
| 比較 | 見本・マイレンジ・差分の 3 グリッド、入れすぎ / 足りない / アクション違いの判定、差分ハンド一覧、一致率・参加率、Raise 合算 / サイズ別 |
| データ管理 | JSON のエクスポート / インポート（検証つき）、バックアップを促す表示 |
| 認証 | ユーザー名 + パスワード、ログイン試行の制限、登録の ON/OFF |

## 技術スタック

Next.js 16（App Router）/ TypeScript / Tailwind CSS 4 / Radix UI / Zustand / Zod / Drizzle ORM / PostgreSQL（`pg`）/ Vitest / Playwright

## セットアップ（ローカル開発）

必要なもの：Node.js 22 以上、Docker

```bash
# 1. 依存パッケージ
npm install

# 2. ローカル DB（PostgreSQL）を起動
docker compose up -d

# 3. 環境変数
cp .env.example .env.local        # SESSION_SECRET は任意の長いランダム文字列に変更する

# 4. マイグレーション
npm run db:migrate

# 5. 最初のユーザーを作成
npm run user:set -- <ユーザー名> <パスワード（10文字以上）>

# 6. 起動
npm run dev                       # http://localhost:3000
```

> ローカル DB は **5433 番ポート**で公開しています（PC 側の PostgreSQL と 5432 が衝突しやすいため）。

### 環境変数

| 変数 | 内容 |
|---|---|
| `DATABASE_URL` | PostgreSQL 接続文字列 |
| `SESSION_SECRET` | セッショントークンの HMAC 用の秘密鍵。本番で未設定または `change-me` のままだと起動時にエラーになる |
| `ALLOW_REGISTRATION` | `true` のときだけ `/register` が有効。初期ユーザー作成後は `false`（または未設定）にする |

## 管理用スクリプト

パスワードリセットの画面は設けていません。ユーザーの作成・パスワードの再設定は、サーバーを操作できる自分だけが行える次のスクリプトで行います。

```bash
npm run user:set -- <ユーザー名> <新しいパスワード>
```

- 存在しないユーザー名なら新規作成、存在すればパスワードを更新します
- 更新時は、そのユーザーの全セッションを失効させ、ログイン失敗のロックも解除します
- `.env.local` の `DATABASE_URL` に対して実行されます。本番 DB に対して行うときは、その接続文字列を指定してください

## コマンド一覧

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー |
| `npm run build` / `npm run start` | 本番ビルド / 起動 |
| `npm run lint` / `npm run typecheck` | ESLint / 型チェック |
| `npm test` | ユニットテスト（DB 不要） |
| `npm run test:db` | DB を使うテスト（`docker compose up -d` が必要） |
| `npm run e2e` | E2E テスト（Playwright）。本番ビルドを自動で起動して実行する |
| `npm run db:generate` | スキーマ変更からマイグレーション SQL を生成 |
| `npm run db:migrate` | マイグレーションを適用 |
| `npm run user:set` | ユーザーの作成 / パスワード再設定 |

### E2E テストについて

- 事前に `npx playwright install chromium` を一度実行します
- 事前に E2E 用のユーザーを作成します：`npm run user:set -- e2euser e2e-password-1234`
- 既定では `next build` → `next start` に対して実行します。開発サーバーで実行する場合は `E2E_DEV=1 npm run e2e`
- テストは自分でデータを作って片付けます。失敗した場合は、`e2euser` のシチュエーションが残ることがあります

## ディレクトリ構成

```
src/
  app/                 画面（App Router）
    (auth)/            ログイン・新規登録
    (app)/             ログイン後の画面（シチュエーション、レンジ、比較、設定）
    actions/           Server Actions（auth / situations / ranges / data）
  components/          レンジのグリッド・エディタ・比較表示
  lib/
    poker/             ドメインロジック（ハンド、頻度、比較・一致率、状況の有効性判定）
    range/             エディタの状態（Zustand）、保存データの検証
    situations/        シチュエーションの入力検証、クエリ、レンジ複製
    data/              エクスポート / インポート
    auth/              セッション、パスワード、ログイン制限
  db/                  Drizzle のスキーマと接続
  proxy.ts             未ログイン時のリダイレクト、noindex ヘッダー
scripts/               管理用スクリプト
drizzle/               マイグレーション SQL
e2e/                   Playwright のテスト
docs/                  要件定義書
```

## 設計メモ

- **頻度は 0.1% 単位の整数**（0〜1000、合計 1000）で保持します。浮動小数点の丸め誤差を避けるためです
- **未登録のハンドは Fold 100%** として扱います。Fold のみのハンドは DB に保存しません
- **状況の有効性**はアクション順のシミュレーションで判定し、フォームには有効な選択肢だけを出します（`src/lib/poker/situation.ts`）
- **保存はそのレンジのセルを全置換**（1 トランザクション）です。最大 169 ハンドなので差分更新はしません
- **データの分離**：全クエリが `user_id` で絞られ、他ユーザーのデータは 404 になります
- **Cache Components は無効**にしています。全画面がログイン必須の動的画面のためです（`ALLOW_REGISTRATION` をリクエスト時に評価する必要もあります）
- **インポートの上限は 4MB** です（Vercel の関数リクエスト本文の上限に合わせています）

## 本番デプロイの前提（Vercel + Neon）

デプロイ手順そのものは別途確認してから行う想定です。前提だけ整理します。

- DB：Neon の **pooled 接続文字列**（ホスト名に `-pooler` を含むもの）を `DATABASE_URL` に設定し、`sslmode=require` を付けます
- マイグレーション：デプロイ前に、本番の `DATABASE_URL` を指定して `npm run db:migrate` を実行します
- 環境変数：`SESSION_SECRET`（`openssl rand -base64 32` など）、`ALLOW_REGISTRATION`
- 初期ユーザー：`ALLOW_REGISTRATION` を `true` にして登録するか、本番の `DATABASE_URL` を指定して `npm run user:set` で作成します。作成後は `ALLOW_REGISTRATION` を `false` にします
- Neon は無通信で停止し、次のアクセスで起動します。初回表示が数秒遅れることがあります（接続のタイムアウトは 20 秒）
- Vercel Hobby プランは非商用の個人利用が条件です

## 運用上の注意

- **バックアップ**：設定画面からエクスポートして保管してください。最終エクスポートから 30 日以上たつと設定画面に表示が出ます
- **見本レンジ**は、外部ツールから手で書き写す前提です。書き写したレンジをリポジトリやテストデータに含めないでください（要件定義書 C-04）
- ポーカーのプレイ中には使用しないでください（C-05）
