import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';
import { SCHEMA } from './schema.js';

let handle: DatabaseSync | null = null;

export function initDb(path: string = config.dbPath): DatabaseSync {
  handle?.close();
  handle = new DatabaseSync(path);
  if (path !== ':memory:') handle.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  handle.exec(SCHEMA);
  migrate(handle);
  seedIfEmpty(handle);
  return handle;
}

/** Add columns that newer versions expect to databases created by older ones. */
function migrate(h: DatabaseSync): void {
  const cols = (h.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).map((c) => c.name);
  if (!cols.includes('role')) h.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'customer'");
  const cartCols = (h.prepare('PRAGMA table_info(cart_items)').all() as Array<{ name: string }>).map((c) => c.name);
  if (!cartCols.includes('for_guest')) h.exec('ALTER TABLE cart_items ADD COLUMN for_guest TEXT');
  if (!cartCols.includes('guest_rules')) h.exec('ALTER TABLE cart_items ADD COLUMN guest_rules TEXT');
  const tokenCols = (h.prepare('PRAGMA table_info(auth_tokens)').all() as Array<{ name: string }>).map((c) => c.name);
  if (!tokenCols.includes('grant_id')) h.exec('ALTER TABLE auth_tokens ADD COLUMN grant_id TEXT');
  const groupCols = (h.prepare('PRAGMA table_info(group_orders)').all() as Array<{ name: string }>).map((c) => c.name);
  if (!groupCols.includes('cancelled_at')) h.exec('ALTER TABLE group_orders ADD COLUMN cancelled_at INTEGER');
  const confCols = (h.prepare('PRAGMA table_info(confirmations)').all() as Array<{ name: string }>).map((c) => c.name);
  if (!confCols.includes('reconfirm_asked_at')) h.exec('ALTER TABLE confirmations ADD COLUMN reconfirm_asked_at INTEGER');
}

export function db(): DatabaseSync {
  return handle ?? initDb();
}

export type Row = Record<string, SQLInputValue>;
export const all = <T = Row>(sql: string, ...params: SQLInputValue[]): T[] => db().prepare(sql).all(...params) as T[];
export const get = <T = Row>(sql: string, ...params: SQLInputValue[]): T | undefined => db().prepare(sql).get(...params) as T | undefined;
export const run = (sql: string, ...params: SQLInputValue[]) => db().prepare(sql).run(...params);

/** Synchronous transaction. node:sqlite is single-connection and synchronous, so this is fully serialised. */
let depth = 0;
export function tx<T>(fn: () => T): T {
  if (depth > 0) return fn();
  db().exec('BEGIN IMMEDIATE');
  depth++;
  try {
    const out = fn();
    db().exec('COMMIT');
    return out;
  } catch (e) {
    db().exec('ROLLBACK');
    throw e;
  } finally {
    depth--;
  }
}

function seedIfEmpty(d: DatabaseSync): void {
  const n = (d.prepare('SELECT COUNT(*) AS n FROM restaurants').get() as { n: number }).n;
  if (n > 0) return;
  const restaurants = JSON.parse(readFileSync(join(config.dataDir, 'restaurants.json'), 'utf8')) as Array<Record<string, unknown>>;
  const dishes = JSON.parse(readFileSync(join(config.dataDir, 'dishes.json'), 'utf8')) as Array<Record<string, unknown>>;
  const insR = d.prepare('INSERT INTO restaurants (id,name,city,cuisine,description,lat,lng,rating,open_hours,is_open,price_band) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  const insD = d.prepare('INSERT INTO dishes (id,restaurant_id,name,veg_type,jain_friendly,spice_level,allergens,price,prep_minutes,rating) VALUES (?,?,?,?,?,?,?,?,?,?)');
  d.exec('BEGIN');
  for (const r of restaurants) {
    insR.run(String(r.id), String(r.name), String(r.city), String(r.cuisine), String(r.description ?? ''), Number(r.lat), Number(r.lng), Number(r.rating), String(r.open_hours), r.is_open ? 1 : 0, Number(r.price_band));
  }
  for (const x of dishes) {
    insD.run(String(x.id), String(x.restaurant_id), String(x.name), String(x.veg_type), x.jain_friendly ? 1 : 0, Number(x.spice_level), JSON.stringify(x.allergens ?? []), Number(x.price), Number(x.prep_minutes), Number(x.rating));
  }
  d.exec('COMMIT');
}
