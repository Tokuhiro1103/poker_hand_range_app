import { sql } from "drizzle-orm";
import type { db } from "@/db";

type Executor = Pick<typeof db, "execute">;

/**
 * 削除するアクション（fromId）の頻度を移行先（toId）へ加算する（F-23a）。
 * 移行先が Fold の場合、Fold 100% だけになったセルは「未登録＝Fold 100%」と同じなので保存しない。
 * 呼び出し側でトランザクションを張ること。
 */
export async function migrateFrequency(tx: Executor, fromId: string, toId: string): Promise<void> {
  await tx.execute(sql`
    insert into range_cells (range_id, hand, action_id, frequency)
    select range_id, hand, ${toId}::uuid, frequency
    from range_cells
    where action_id = ${fromId}::uuid
    on conflict (range_id, hand, action_id)
    do update set frequency = range_cells.frequency + excluded.frequency
  `);
  await tx.execute(sql`delete from range_cells where action_id = ${fromId}::uuid`);
  await tx.execute(sql`
    delete from range_cells
    where action_id = ${toId}::uuid
      and frequency = 1000
      and exists (select 1 from actions a where a.id = ${toId}::uuid and a.type = 'fold')
  `);
}
