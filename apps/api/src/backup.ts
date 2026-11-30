import { Hono } from 'hono';
import { ROW_SCHEMAS, SyncedTable } from '@aurelle/contracts';
import { HttpError, zodMessage } from './http.ts';
import type { AppEnv } from './env.ts';

/**
 * Backup & restore (R10). Export = every synced table as JSON (portable to any SQLite host).
 * Document IMAGES are not inside the JSON (they can be downloaded one by one); everything
 * financial and household is. Restore only fills an EMPTY ledger, so it can never merge or
 * duplicate into existing data.
 */
export const backup = new Hono<AppEnv>();

// Parents before children so foreign keys hold during restore.
const ORDER: SyncedTable[] = [
  'settings', 'accounts', 'categories', 'people', 'merchants', 'stores', 'locations', 'products',
  'transactions', 'transaction_lines', 'ious', 'settlements', 'schedules', 'occurrence_states', 'budgets',
  'balance_checks', 'planned_expenses', 'shopping_lists', 'purchases', 'purchase_items', 'list_items',
  'price_observations', 'inventory_lots', 'inventory_movements', 'documents', 'document_links',
  'product_aliases', 'user_recipes', 'recipe_favourites',
];

export const EXPORT_FORMAT = 'aurelle-export';

backup.get('/export', async (c) => {
  const tables: Record<string, unknown[]> = {};
  for (const t of ORDER) tables[t] = (await c.env.DB.prepare(`SELECT * FROM ${t}`).all()).results;
  const migrations = (await c.env.DB.prepare('SELECT name FROM d1_migrations ORDER BY id').all<{ name: string }>()).results.map((r) => r.name);
  const body = JSON.stringify({ format: EXPORT_FORMAT, version: 1, migrations, exported_at: new Date().toISOString(), tables });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="fintree-backup-${date}.json"`,
      'Cache-Control': 'no-store',
    },
  });
});

backup.post('/restore', async (c) => {
  const has = await c.env.DB.prepare(`SELECT (SELECT COUNT(*) FROM transactions) + (SELECT COUNT(*) FROM accounts) AS n`).first<{ n: number }>();
  if ((has?.n ?? 0) > 0) throw new HttpError(409, 'conflict', 'Restore only works into an empty Fintree. This one already has data.');
  const body = (await c.req.json().catch(() => null)) as { format?: string; tables?: Record<string, unknown[]> } | null;
  if (!body || body.format !== EXPORT_FORMAT || !body.tables) throw new HttpError(400, 'bad_request', 'That isn’t a Fintree backup file.');

  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];
  let rows = 0;
  for (const t of ORDER) {
    const list = body.tables[t] ?? [];
    for (const raw of list) {
      const parsed = ROW_SCHEMAS[t].safeParse(raw);
      if (!parsed.success) throw new HttpError(400, 'bad_request', `${t}: ${zodMessage(parsed.error)}`);
      const row = parsed.data as Record<string, unknown>;
      const cols = Object.keys(row);
      // System categories and locations already exist from migrations: replace them.
      statements.push(
        c.env.DB.prepare(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT (id) DO UPDATE SET ${cols.filter((x) => x !== 'id').map((x) => `${x} = excluded.${x}`).join(', ')}`).bind(...cols.map((k) => row[k] ?? null)),
        c.env.DB.prepare('INSERT INTO change_log (table_name, row_id, changed_at) VALUES (?, ?, ?)').bind(t, row.id as string, now),
      );
      rows++;
    }
  }
  // D1 batches are atomic: the restore either fully happens or not at all.
  if (statements.length) await c.env.DB.batch(statements);
  return c.json({ ok: true, rows });
});
