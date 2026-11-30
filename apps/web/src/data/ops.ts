import { uuidv7 } from '@aurelle/core';
import { Operation, Rejection, planOp, type Mutation, type OpOf, type OperationType, type Reader } from '@aurelle/contracts';
import { SYNCED_TABLE_NAMES, db, syncedTable, type AurelleDB } from './db.ts';
import { scheduleSync } from './sync.ts';

/** A domain rule refused the operation (same rule, same message as the server). */
export class OpRejected extends Error {}

/** IndexedDB as the planner's Reader. */
function dexieReader(database: AurelleDB): Reader {
  const table = (name: string) => {
    const t = database.tables.find((x) => x.name === name);
    if (!t) throw new Error(`unknown table ${name}`);
    return t;
  };
  return {
    async get(name, id) {
      return ((await table(name).get(id)) ?? null) as never;
    },
    async where(name, field, value) {
      const t = table(name);
      const indexed = t.schema.indexes.some((i) => i.name === field);
      return (indexed ? await t.where(field).equals(value).toArray() : await t.filter((r) => r[field] === value).toArray()) as never;
    },
  };
}

async function applyMutations(mutations: Mutation[]) {
  for (const m of mutations) await syncedTable(m.table)!.put(m.row as never);
}

/** Plan and apply an operation locally (also used to re-apply queued ops after a pull). */
export async function applyLocally(database: AurelleDB, op: Operation): Promise<void> {
  try {
    await applyMutations(await planOp(op, dexieReader(database), new Date().toISOString()));
  } catch (err) {
    // Re-applying an op that the pulled server state already contains may legitimately be refused.
    if (!(err instanceof Rejection)) throw err;
  }
}

export const ALL_TABLES = () => [...SYNCED_TABLE_NAMES.map((n) => syncedTable(n)!), db.outbox];

/**
 * The only way the UI writes data: validate → plan with the shared planner → apply locally →
 * queue for the server, all in one IndexedDB transaction.
 */
export async function submit<T extends OperationType>(type: T, payload: OpOf<T>['payload']): Promise<string> {
  const op = Operation.parse({ op_id: uuidv7(), client_time: new Date().toISOString(), type, payload });
  await db.transaction('rw', ALL_TABLES(), async () => {
    let mutations: Mutation[];
    try {
      mutations = await planOp(op, dexieReader(db), new Date().toISOString());
    } catch (err) {
      if (err instanceof Rejection) throw new OpRejected(err.message);
      throw err;
    }
    await applyMutations(mutations);
    await db.outbox.add({ op_id: op.op_id, op, created_at: op.client_time, status: 'pending' });
  });
  scheduleSync(200);
  return op.op_id;
}

/** Submit several operations in order; stops at the first refusal. */
export async function submitAll(ops: { [K in OperationType]: { type: K; payload: OpOf<K>['payload'] } }[OperationType][]): Promise<void> {
  for (const o of ops) await submit(o.type, o.payload as never);
}
