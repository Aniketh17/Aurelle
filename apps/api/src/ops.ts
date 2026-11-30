import {
  Operation,
  PushRequest,
  ROW_SCHEMAS,
  Rejection,
  SyncedTable,
  planOp,
  type Mutation,
  type OpResult,
  type Reader,
} from '@aurelle/contracts';
import { HttpError, zodMessage } from './http.ts';

/**
 * Apply a batch of client operations (D-010). Each operation is planned by the SAME code the
 * phone runs (packages/contracts/src/planner.ts) and applied atomically in one D1 batch
 * together with its idempotency record and change-log entries.
 */
export async function applyOps(db: D1Database, body: unknown): Promise<OpResult[]> {
  const req = PushRequest.safeParse(body);
  if (!req.success) throw new HttpError(400, 'bad_request', zodMessage(req.error));

  const results: OpResult[] = [];
  for (const raw of req.data.ops) {
    const rawId = typeof raw === 'object' && raw && 'op_id' in raw ? String((raw as { op_id: unknown }).op_id) : 'unknown';
    const parsed = Operation.safeParse(raw);
    if (!parsed.success) {
      results.push({ op_id: rawId, status: 'rejected', error: zodMessage(parsed.error) });
      continue;
    }
    results.push(await applyOne(db, parsed.data));
  }
  return results;
}

const FIELD = /^[a-z_][a-z0-9_]*$/;

/** Read access for the planner. Table names are checked against the synced-table enum. */
export function d1Reader(db: D1Database): Reader {
  return {
    async get(table, id) {
      SyncedTable.parse(table);
      return (await db.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first()) as never;
    },
    async where(table, field, value) {
      SyncedTable.parse(table);
      if (!FIELD.test(field)) throw new Error(`bad field ${field}`);
      const { results } = await db.prepare(`SELECT * FROM ${table} WHERE ${field} = ?`).bind(value).all();
      return results as never;
    },
  };
}

/** Full-row upsert. Columns come from schema-validated rows, never from raw client input. */
function upsert(db: D1Database, mutation: Mutation): D1PreparedStatement {
  const row = ROW_SCHEMAS[mutation.table].parse(mutation.row) as Record<string, unknown>;
  const cols = Object.keys(row);
  const updates = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`);
  return db
    .prepare(
      `INSERT INTO ${mutation.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT (id) DO UPDATE SET ${updates.join(', ')}`,
    )
    .bind(...cols.map((c) => row[c] ?? null));
}

async function applyOne(db: D1Database, op: Operation): Promise<OpResult> {
  const seen = await db.prepare('SELECT 1 FROM sync_ops WHERE op_id = ?').bind(op.op_id).first();
  if (seen) return { op_id: op.op_id, status: 'duplicate' };

  const now = new Date().toISOString();
  let mutations: Mutation[];
  try {
    mutations = await planOp(op, d1Reader(db), now);
  } catch (err) {
    if (err instanceof Rejection) return { op_id: op.op_id, status: 'rejected', error: err.message };
    throw err;
  }

  const statements: D1PreparedStatement[] = [];
  for (const mu of mutations) {
    statements.push(
      upsert(db, mu),
      db.prepare('INSERT INTO change_log (table_name, row_id, op_id, changed_at) VALUES (?, ?, ?, ?)').bind(mu.table, mu.row.id, op.op_id, now),
    );
  }
  statements.push(
    db
      .prepare('INSERT INTO sync_ops (op_id, op_type, received_at, result_json) VALUES (?, ?, ?, ?)')
      .bind(op.op_id, op.type, now, JSON.stringify({ status: 'applied', rows: mutations.length })),
  );

  try {
    await db.batch(statements);
    return { op_id: op.op_id, status: 'applied' };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // A concurrent request applied the same op first: the PK on sync_ops rolled this batch back.
    if (/UNIQUE constraint failed: sync_ops\.op_id/i.test(message)) return { op_id: op.op_id, status: 'duplicate' };
    if (/constraint failed/i.test(message)) {
      console.warn('Op rejected by constraint', op.type, message);
      return { op_id: op.op_id, status: 'rejected', error: 'Rejected by a data rule.' };
    }
    throw err;
  }
}
