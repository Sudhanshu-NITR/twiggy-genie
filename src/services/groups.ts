/**
 * Group orders: the host opens a group for one restaurant and shares the link. Friends (no account)
 * add dishes under their name. The host then pulls everything into their own cart, where the normal
 * guardrails and the preview/confirm flow apply. Friends can add any dish on the menu. A dish outside the
 * host's food rules is marked on both pages, and it only reaches the host's cart if the host says so when
 * importing; that line is then marked as the friend's (cart_items.for_guest), the one case where the diet and
 * allergen check does not apply, because the host is not the one eating it.
 * Before the host brings the group into the cart, the host can call it off (cancelGroup) and a friend can leave,
 * which takes all of that friend's dishes out (leaveGroup).
 */
import { randomBytes } from 'node:crypto';
import { all, get, run } from '../db/index.js';
import { now } from '../clock.js';
import { AppError } from '../domain/errors.js';
import type { Dish, User } from '../domain/types.js';
import { checkDish, effectiveRules, type Rules } from '../domain/guardrails.js';
import { getUser } from './auth.js';
import { addToCart, clearCart, setConstraints, viewCart } from './cart.js';
import { catalog, dishView, getDish, getRestaurant, isAcceptingOrders } from './catalog.js';
import { publish } from './events.js';

interface GroupRow { code: string; host_user_id: string; restaurant_id: string; status: 'OPEN' | 'CLOSED'; created_at: number; cancelled_at: number | null }

function find(code: string): GroupRow {
  const g = get<GroupRow>('SELECT * FROM group_orders WHERE code = ?', String(code).toUpperCase());
  if (!g) throw new AppError('NOT_FOUND', 'This group order link is not valid.');
  return g;
}

/** Friends can only change an open group. The message says whether the host cancelled it or has taken it to the cart. */
function assertOpen(g: GroupRow): void {
  if (g.status === 'OPEN') return;
  const host = get<{ name: string }>('SELECT name FROM users WHERE id = ?', g.host_user_id)?.name.split(' ')[0] ?? 'The host';
  throw new AppError('CONFLICT', g.cancelled_at ? `${host} cancelled this group order.` : `${host} has already closed this group order.`);
}

export function createGroup(host: User, restaurantId: string) {
  const r = getRestaurant(restaurantId);
  if (!isAcceptingOrders(r)) throw new AppError('RESTAURANT_CLOSED', `${r.name} is closed and cannot take orders right now.`);
  const code = randomBytes(5).toString('hex').toUpperCase();
  run('INSERT INTO group_orders (code, host_user_id, restaurant_id, created_at) VALUES (?,?,?,?)', code, host.id, r.id, now());
  return groupView(code, { forHost: true });
}

const DIET_WORD: Record<string, string | null> = { veg: 'vegetarian', jain: 'Jain', eggetarian: 'eggetarian', nonveg: null };

/** The host's food rules (profile plus anything set for the current order). Dishes outside them need the host's OK. */
function hostRules(g: GroupRow): Rules {
  const host = getUser(g.host_user_id);
  return effectiveRules(host, viewCart(host).constraints);
}

/** "vegetarian, no peanut": the rules in words, for friends who cannot see the host's profile. Empty when there are none. */
function rulesLabel(rules: Rules): string {
  return [DIET_WORD[rules.diet], ...rules.allergens.map((a) => `no ${a.replace(/_/g, ' ')}`)].filter(Boolean).join(', ');
}

/** Why a dish is outside the host's rules, in a few words ("not vegetarian", "contains peanut"), or null if it fits. */
function whyNot(d: Dish, rules: Rules): string | null {
  const v = checkDish(d, rules);
  if (v.ok) return null;
  return v.code === 'DIET_VIOLATION' ? `not ${DIET_WORD[rules.diet] ?? 'allowed'}` : `contains ${(v.allergens ?? []).map((a) => a.replace(/_/g, ' ')).join(', ')}`;
}

/** `forHost` adds the host's own order limit, which friends on the public page don't see. */
export function groupView(code: string, opts: { withMenu?: boolean; forHost?: boolean } = {}) {
  const g = find(code);
  const r = getRestaurant(g.restaurant_id);
  const host = get<{ name: string }>('SELECT name FROM users WHERE id = ?', g.host_user_id);
  const rules = hostRules(g);
  const items = all<{ id: number; guest_name: string; dish_id: string; quantity: number }>('SELECT id, guest_name, dish_id, quantity FROM group_items WHERE code = ? ORDER BY id', g.code);
  const lines = items.map((i) => {
    const d = getDish(i.dish_id);
    const outside = whyNot(d, rules);
    return { id: i.id, guest_name: i.guest_name, dish_id: d.id, name: d.name, quantity: i.quantity, line_total: d.price * i.quantity, ...(outside ? { outside_rules: outside } : {}) };
  });
  const dishes = catalog().byRestaurant.get(r.id) ?? [];
  return {
    code: g.code,
    status: g.cancelled_at ? ('CANCELLED' as const) : g.status,
    host_name: (host?.name ?? 'A friend').split(' ')[0],
    host_rules: rulesLabel(rules),
    restaurant: { id: r.id, name: r.name, cuisine: r.cuisine, city: r.city, rating: r.rating },
    items: lines,
    total: lines.reduce((s, l) => s + l.line_total, 0),
    ...(opts.forHost ? { order_limit: viewCart(getUser(g.host_user_id)).constraints.max_total ?? null } : {}),
    // The whole menu, with dishes outside the host's rules marked so friends know those need the host's OK.
    ...(opts.withMenu ? { menu: dishes.map((d): Omit<ReturnType<typeof dishView>, 'eta_minutes'> & { outside_rules?: string } => { const { eta_minutes, ...v } = dishView(d, 0); const outside = whyNot(d, rules); return outside ? { ...v, outside_rules: outside } : v; }) } : {}),
  };
}

export function addGroupItem(code: string, guestName: unknown, dishId: unknown, quantity: unknown) {
  const g = find(code);
  assertOpen(g);
  const name = String(guestName ?? '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 30);
  if (!name) throw new AppError('VALIDATION', 'Enter your name so the host knows whose dish this is.');
  const dish = getDish(String(dishId));
  if (dish.restaurantId !== g.restaurant_id) throw new AppError('VALIDATION', 'That dish is not on this restaurant\'s menu.');
  const qty = Math.floor(Number(quantity ?? 1));
  if (!Number.isFinite(qty) || qty < 1 || qty > 10) throw new AppError('VALIDATION', 'Quantity must be between 1 and 10.');
  const count = get<{ n: number }>('SELECT COUNT(*) AS n FROM group_items WHERE code = ?', g.code)!.n;
  if (count >= 60) throw new AppError('QUANTITY_LIMIT', 'This group order is full.');
  run('INSERT INTO group_items (code, guest_name, dish_id, quantity, created_at) VALUES (?,?,?,?,?)', g.code, name, dish.id, qty, now());
  publish({ type: 'group', userId: g.host_user_id, data: groupView(g.code, { forHost: true }) });
  return groupView(g.code);
}

export function removeGroupItem(code: string, itemId: number) {
  const g = find(code);
  assertOpen(g);
  run('DELETE FROM group_items WHERE code = ? AND id = ?', g.code, itemId);
  publish({ type: 'group', userId: g.host_user_id, data: groupView(g.code, { forHost: true }) });
  return groupView(g.code);
}

/** A friend leaves before the host orders: every dish added under their name comes out. */
export function leaveGroup(code: string, guestName: unknown) {
  const g = find(code);
  assertOpen(g);
  const name = String(guestName ?? '').trim();
  if (!name) throw new AppError('VALIDATION', 'Enter the name you added your dishes under.');
  run('DELETE FROM group_items WHERE code = ? AND guest_name = ?', g.code, name);
  publish({ type: 'group', userId: g.host_user_id, data: groupView(g.code, { forHost: true }) });
  return groupView(g.code);
}

/**
 * Host only: call the group off before bringing it into the cart. The link stops taking dishes and friends see that
 * it was cancelled. The host's own cart is left as it is. A group already in the cart is changed from the cart instead.
 */
export function cancelGroup(host: User, code: string) {
  const g = find(code);
  if (g.host_user_id !== host.id) throw new AppError('NOT_FOUND', 'This group order link is not valid.');
  if (g.cancelled_at) return groupView(g.code, { forHost: true });
  if (g.status !== 'OPEN') throw new AppError('CONFLICT', 'This group order is already in your cart. Change or empty the cart instead.');
  run("UPDATE group_orders SET status = 'CLOSED', cancelled_at = ? WHERE code = ?", now(), g.code);
  return groupView(g.code, { forHost: true });
}

/**
 * Host only: add the group's items to the host's cart (kept if it is from the same restaurant). Dishes that fit the
 * host's rules go in as normal lines. Dishes outside them are left out unless the host chose to include them, and
 * then go in marked as the friends' (forGuest), skipping only the diet and allergen check. Budget, open hours and the
 * preview/confirm flow apply to every line. If the group takes the order over the limit the host set for it, the
 * host's page says so first; `raiseLimit` (the host's choice) lifts the limit to the new total, otherwise lines that
 * don't fit are left out and reported.
 */
export function importGroup(host: User, code: string, opts: { includeOutsideRules?: boolean; raiseLimit?: boolean } = {}) {
  const g = find(code);
  if (g.host_user_id !== host.id) throw new AppError('NOT_FOUND', 'This group order link is not valid.');
  if (g.cancelled_at) throw new AppError('CONFLICT', 'You cancelled this group order.');
  if (g.status !== 'OPEN') throw new AppError('CONFLICT', 'This group order is already in your cart.');
  const view = groupView(g.code);
  if (!view.items.length) throw new AppError('CART_EMPTY', 'Nobody has added anything to this group order yet.');
  if (viewCart(host).restaurant?.id !== g.restaurant_id) clearCart(host, { keepConstraints: true });
  const byDish = new Map<string, { qty: number; who: Set<string>; name: string; outside?: string }>();
  for (const i of view.items) {
    const e = byDish.get(i.dish_id) ?? { qty: 0, who: new Set<string>(), name: i.name, outside: i.outside_rules };
    e.qty += i.quantity; e.who.add(i.guest_name);
    byDish.set(i.dish_id, e);
  }
  const skipped: Array<{ name: string; for: string; reason: string }> = [];
  const limit = viewCart(host).constraints.max_total;
  if (opts.raiseLimit && limit !== undefined) {
    let needed = viewCart(host).total;
    for (const i of view.items) if (!i.outside_rules || opts.includeOutsideRules) needed += i.line_total;
    if (needed > limit) setConstraints(host, { max_total: needed });
  }
  for (const [dishId, e] of byDish) {
    const who = [...e.who].join(', ');
    if (e.outside && !opts.includeOutsideRules) { skipped.push({ name: e.name, for: who, reason: `Left out: ${e.outside}, outside your food rules.` }); continue; }
    try { addToCart(host, dishId, e.qty, { note: `for ${who}`, ...(e.outside ? { forGuest: who } : {}) }); }
    catch (err) { skipped.push({ name: e.name, for: who, reason: err instanceof AppError ? err.message.replace(/the user set/g, 'you set') : 'Could not be added.' }); }
  }
  run("UPDATE group_orders SET status = 'CLOSED' WHERE code = ?", g.code);
  return { cart: viewCart(host), skipped };
}

export function listGroups(host: User) {
  return all<{ code: string }>("SELECT code FROM group_orders WHERE host_user_id = ? AND status = 'OPEN' ORDER BY created_at DESC LIMIT 5", host.id).map((g) => groupView(g.code, { forHost: true }));
}
