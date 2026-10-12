import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// dev のホットリロードで接続が増え続けないよう、Pool を globalThis に保持する。
// サーバーレス（Vercel）では 1 関数あたりの接続数を絞る。
const globalForDb = globalThis as unknown as { pgPool?: Pool };

function createPool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return new Pool({
    connectionString: url,
    max: process.env.VERCEL ? 1 : 5,
    // Neon は無通信で停止し、次のアクセスで起動する。コールドスタートを待てる長さにする
    connectionTimeoutMillis: 20_000,
    idleTimeoutMillis: 10_000,
  });
}

const pool = globalForDb.pgPool ?? createPool();
if (process.env.NODE_ENV !== "production") globalForDb.pgPool = pool;

export const db = drizzle(pool, { schema });
export { schema };
