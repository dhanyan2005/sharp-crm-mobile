import { open } from '@op-engineering/op-sqlite';

const db = open({ name: 'sharp_crm.db' });

db.executeSync(
  'CREATE TABLE IF NOT EXISTS kv_store (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);'
);

const SQLiteStorage = {
  async getItem(key: string): Promise<string | null> {
    const res = await db.execute('SELECT value FROM kv_store WHERE key = ?;', [key]);
    const rows = res.rows ?? [];
    return rows.length > 0 ? String(rows[0].value) : null;
  },
  async setItem(key: string, value: string): Promise<void> {
    await db.execute(
      'INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?);',
      [key, value]
    );
  },
  async removeItem(key: string): Promise<void> {
    await db.execute('DELETE FROM kv_store WHERE key = ?;', [key]);
  },
};

export default SQLiteStorage;
