-- 状況「Limp」を廃止する。オープンリンプは RFI の Call アクションで表す。
ALTER TABLE "situations" ALTER COLUMN "scenario" SET DATA TYPE text;--> statement-breakpoint
-- 既存の Limp は RFI に変換する（アクション・レンジはそのまま引き継ぐ）。
-- 同じ条件の RFI が既にある行は変換せずに残す。その場合、下の型変更が失敗してこのマイグレーション全体が
-- 取り消される（データは失われない）。手動で整理してから再実行すること。
UPDATE "situations" AS s
SET "scenario" = 'rfi',
    "unique_key" = replace(s."unique_key", '|limp|', '|rfi|')
WHERE s."scenario" = 'limp'
  AND NOT EXISTS (
    SELECT 1 FROM "situations" AS o
    WHERE o."user_id" = s."user_id"
      AND o."unique_key" = replace(s."unique_key", '|limp|', '|rfi|')
  );--> statement-breakpoint
DROP TYPE "public"."scenario";--> statement-breakpoint
CREATE TYPE "public"."scenario" AS ENUM('rfi', 'vs_open', 'vs_limp', 'vs_3bet', 'vs_4bet', 'vs_allin');--> statement-breakpoint
ALTER TABLE "situations" ALTER COLUMN "scenario" SET DATA TYPE "public"."scenario" USING "scenario"::"public"."scenario";
