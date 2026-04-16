import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, '../data/fee-schedule.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS consumables (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  province   TEXT NOT NULL DEFAULT '',
  code       TEXT DEFAULT '',
  name       TEXT DEFAULT '',
  category   TEXT DEFAULT '',
  spec       TEXT DEFAULT '',
  unit       TEXT DEFAULT '',
  price      TEXT DEFAULT '',
  notes      TEXT DEFAULT '',
  source_file TEXT DEFAULT '',
  source_row  INT  DEFAULT 0,
  raw_text   TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_province ON consumables(province);
CREATE INDEX IF NOT EXISTS idx_code     ON consumables(code);
`;

let _SQL: SqlJsStatic | null = null;
let _db: Database | null = null;

export async function getDb(): Promise<Database> {
  if (_db) return _db;
  if (!_SQL) _SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    _db = new _SQL.Database(fs.readFileSync(DB_PATH));
  } else {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    _db = new _SQL.Database();
    _db.run(SCHEMA);
    saveDb(_db);
  }
  return _db;
}

export function saveDb(db: Database): void {
  const buf = Buffer.from(db.export());
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, buf);
}

export function dbQuery<T extends object>(db: Database, sql: string, params: unknown[] = []): T[] {
  const stmt = db.prepare(sql);
  stmt.bind(params as Parameters<typeof stmt.bind>[0]);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as T);
  }
  stmt.free();
  return rows;
}

export function dbRun(db: Database, sql: string, params: unknown[] = []): void {
  db.run(sql, params as Parameters<typeof db.run>[1]);
}

export function dbRunBatch(db: Database, sql: string, rowsParams: unknown[][]): void {
  const stmt = db.prepare(sql);
  for (const params of rowsParams) {
    stmt.run(params as Parameters<typeof stmt.run>[0]);
  }
  stmt.free();
}
