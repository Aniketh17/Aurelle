import { ChangesResponse, SyncedTable, type Change } from '@aurelle/contracts';
import { HttpError } from './http.ts';

/** Every synced table is keyed by `id` (table names are validated against SyncedTable). */
const PRIMARY_KEY = (_t: SyncedTable) => 'id';

/** Rows changed after `since`, newest version of each row, in change order. */
export async function readChanges(db: D1Database, sinceRaw: string | undefined, limitRaw: string | undefined) {
  const since = Number(sinceRaw ?? '0');
  const limit = Math.min(Math.max(Number(limitRaw ?? '200'), 1), 500);
  if (!Number.isSafeInteger(since) || since < 0 || !Number.isFinite(limit)) {
    throw new HttpError(400, 'bad_request', 'since and limit must be non-negative integers');
  }

  const { results } = await db
    .prepare('SELECT seq, table_name, row_id FROM change_log WHERE seq > ? ORDER BY seq LIMIT ?')
    .bind(since, limit + 1)
    .all<{ seq: number; table_name: string; row_id: string }>();

  const hasMore = results.length > limit;
  const page = results.slice(0, limit);

  // Keep only the last mention of each row; we send the row's current state once.
  const latest = new Map<string, { table: SyncedTable; row_id: string }>();
  for (const r of page) {
    const table = SyncedTable.safeParse(r.table_name);
    if (!table.success) continue;
    const key = `${table.data}:${r.row_id}`;
    latest.delete(key);
    latest.set(key, { table: table.data, row_id: r.row_id });
  }

  const changes: Change[] = [];
  for (const { table, row_id } of latest.values()) {
    const row = await db
      .prepare(`SELECT * FROM ${table} WHERE ${PRIMARY_KEY(table)} = ?`)
      .bind(row_id)
      .first<Record<string, unknown>>();
    changes.push({ table, row_id, row: row ?? null });
  }

  return ChangesResponse.parse({
    cursor: page.length ? page[page.length - 1]!.seq : since,
    changes,
    has_more: hasMore,
  });
}
