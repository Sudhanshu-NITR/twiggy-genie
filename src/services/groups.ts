/**
 * Group orders: the host opens a group for one restaurant and shares the link. Friends (no account)
 * add dishes under their name. The host then pulls everything into their own cart, where the normal
 * guardrails and the preview/confirm flow apply. Items the host's rules forbid are skipped and reported.
 */
import { randomBytes } from 'node:crypto';
import { all, get, run } from '../db/index.js';
import { now } from '../clock.js';
import { AppError } from '../domain/errors.js';
import type { User } from '../domain/types.js';
import { addToCart, clearCart, viewCart } from './cart.js';
import { catalog, dishView, getDish, getRestaurant, isAcceptingOrders } from './catalog.js';
import { publish } from './events.js';

interface GroupRow { code: string; host_user_id: string; restaurant_id: string; status: 'OPEN' | 'CLOSED'; created_at: number }

function find(code: string): GroupRow {
  const g = get<GroupRow>('SELECT * FROM group_orders WHERE code = ?', String(code).toUpperCase());
  if (!g) throw new AppError('NOT_FOUND', 'This group order link is not valid.');
  return g;
}

export function createGroup(host: User, restaurantId: string) {
  const r = getRestaurant(restaurantId);
  if (!isAcceptingOrders(r)) throw new AppError('RESTAURANT_CLOSED', `${r.name} is closed and cannot take orders right now.`);
  const code = randomBytes(5).toString('hex').toUpperCase();
  run('INSERT INTO group_orders (code, host_user_id, restaurant_id, created_at) VALUES (?,?,?,?)', code, host.id, r.id, now());
  return groupView(code);
}

export function groupView(code: string, opts: { withMenu?: boolean } = {}) {
  const g = find(code);
  const r = getRestaurant(g.restaurant_id);
  const host = get<{ name: string }>('SELECT name FROM users WHERE id = ?', g.host_user_id);
  const items = all<{ id: number; guest_name: string; dish_id: string; quantity: number }>('SELECT id, guest_name, dish_id, quantity FROM group_items WHERE code = ? ORDER BY id', g.code);
  const lines = items.map((i) => { const d = getDish(i.dish_id); return { id: i.id, guest_name: i.guest_name, dish_id: d.id, name: d.name, quantity: i.quantity, line_total: d.price * i.quantity }; });
  return {
    code: g.code,
    status: g.status,
    host_name: (host?.name ?? 'A friend').split(' ')[0],
    restaurant: { id: r.id, name: r.name, cuisine: r.cuisine, city: r.city, rating: r.rating },
    items: lines,
    total: lines.reduce((s, l) => s + l.line_total, 0),
    ...(opts.withMenu ? { menu: (catalog().byRestaurant.get(r.id) ?? []).map((d) => dishView(d, 0)).map(({ eta_minutes, ...d }) => d) } : {}),
  };
}

export function addGroupItem(code: string, guestName: unknown, dishId: unknown, quantity: unknown) {
  const g = find(code);
  if (g.status !== 'OPEN') throw new AppError('CONFLICT', 'The host has already closed this group order.');
  const name = String(guestName ?? '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 30);
  if (!name) throw new AppError('VALIDATION', 'Enter your name so the host knows whose dish this is.');
  const dish = getDish(String(dishId));
  if (dish.restaurantId !== g.restaurant_id) throw new AppError('VALIDATION', 'That dish is not on this restaurant\'s menu.');
  const qty = Math.floor(Number(quantity ?? 1));
  if (!Number.isFinite(qty) || qty < 1 || qty > 10) throw new AppError('VALIDATION', 'Quantity must be between 1 and 10.');
  const count = get<{ n: number }>('SELECT COUNT(*) AS n FROM group_items WHERE code = ?', g.code)!.n;
  if (count >= 60) throw new AppError('QUANTITY_LIMIT', 'This group order is full.');
  run('INSERT INTO group_items (code, guest_name, dish_id, quantity, created_at) VALUES (?,?,?,?,?)', g.code, name, dish.id, qty, now());
  const view = groupView(g.code);
  publish({ type: 'group', userId: g.host_user_id, data: view });
  return view;
}

export function removeGroupItem(code: string, itemId: number) {
  const g = find(code);
  if (g.status !== 'OPEN') throw new AppError('CONFLICT', 'The host has already closed this group order.');
  run('DELETE FROM group_items WHERE code = ? AND id = ?', g.code, itemId);
  const view = groupView(g.code);
  publish({ type: 'group', userId: g.host_user_id, data: view });
  return view;
}

/** Host only: add the group's items to the host's cart (kept if it is from the same restaurant). Each item still passes the host's guardrails. */
export function importGroup(host: User, code: string) {
  const g = find(code);
  if (g.host_user_id !== host.id) throw new AppError('NOT_FOUND', 'This group order link is not valid.');
  const view = groupView(g.code);
  if (!view.items.length) throw new AppError('CART_EMPTY', 'Nobody has added anything to this group order yet.');
  if (viewCart(host).restaurant?.id !== g.restaurant_id) clearCart(host, { keepConstraints: true });
  const byDish = new Map<string, { qty: number; who: Set<string>; name: string }>();
  for (const i of view.items) {
    const e = byDish.get(i.dish_id) ?? { qty: 0, who: new Set<string>(), name: i.name };
    e.qty += i.quantity; e.who.add(i.guest_name);
    byDish.set(i.dish_id, e);
  }
  const skipped: Array<{ name: string; for: string; reason: string }> = [];
  for (const [dishId, e] of byDish) {
    try { addToCart(host, dishId, e.qty, { note: `for ${[...e.who].join(', ')}` }); }
    catch (err) { skipped.push({ name: e.name, for: [...e.who].join(', '), reason: err instanceof AppError ? err.message : 'Could not be added.' }); }
  }
  run("UPDATE group_orders SET status = 'CLOSED' WHERE code = ?", g.code);
  return { cart: viewCart(host), skipped };
}

export function listGroups(host: User) {
  return all<{ code: string }>("SELECT code FROM group_orders WHERE host_user_id = ? AND status = 'OPEN' ORDER BY created_at DESC LIMIT 5", host.id).map((g) => groupView(g.code));
}
