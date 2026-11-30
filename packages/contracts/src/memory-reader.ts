import type { Mutation, Reader } from './planner.ts';
import type { RowOf, SyncedTable } from './rows.ts';

/**
 * An in-memory database implementing the planner's Reader — used by tests to run every
 * operation exactly as the server and phone do, without any storage engine.
 */
export class MemoryStore implements Reader {
  private tables = new Map<string, Map<string, Record<string, unknown>>>();

  private t(name: string) {
    let m = this.tables.get(name);
    if (!m) this.tables.set(name, (m = new Map()));
    return m;
  }

  async get<T extends SyncedTable>(table: T, id: string): Promise<RowOf<T> | null> {
    return (this.t(table).get(id) as RowOf<T> | undefined) ?? null;
  }

  async where<T extends SyncedTable>(table: T, field: string, value: string): Promise<RowOf<T>[]> {
    return [...this.t(table).values()].filter((r) => r[field] === value) as RowOf<T>[];
  }

  apply(mutations: Mutation[]) {
    for (const m of mutations) this.t(m.table).set(m.row.id, structuredClone(m.row) as Record<string, unknown>);
  }

  all<T extends SyncedTable>(table: T): RowOf<T>[] {
    return [...this.t(table).values()] as RowOf<T>[];
  }

  live<T extends SyncedTable>(table: T): RowOf<T>[] {
    return this.all(table).filter((r) => !(r as { deleted_at?: string | null }).deleted_at);
  }
}
