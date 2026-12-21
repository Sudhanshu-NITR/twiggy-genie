/**
 * Orders and the status simulator.
 * At placement we fix a schedule (when each status becomes due). The simulator ticks once a
 * second and advances due orders; reads also advance lazily, so a restart never strands an order.
 */
import { randomBytes } from 'node:crypto';
import { all, get, run, tx } from '../db/index.js';
import { now } from '../clock.js';
import { config } from '../config.js';
import { AppError } from '../domain/errors.js';
import type { Dish, OrderStatus, Restaurant, User } from '../domain/types.js';
import { publish } from './events.js';

export const LIFECYCLE: OrderStatus[] = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
/** An order can be cancelled until it leaves the kitchen. */
const CANCELLABLE: OrderStatus[] = ['PLACED', 'ACCEPTED', 'PREPARING'];

export interface OrderView {
  order_id: string;
  status: OrderStatus;
  restaurant: { id: string; name: string };
  items: Array<{ dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }>;
  total: number;
  delivery_address: string;
  placed_at: string;
  eta_minutes: number;
  estimated_delivery_at: string;
  timeline: Array<{ status: OrderStatus; at: string }>;
  next_status: OrderStatus | null;
  next_status_in_seconds: number | null;
  can_cancel: boolean;
}

type Schedule = Partial<Record<OrderStatus, number>>;

/** Simulated minutes from placement at which each status starts. */
export function buildSchedule(placedAt: number, prepMinutes: number, travelMin: number): Schedule {
  const ms = (simMinutes: number) => placedAt + simMinutes * config.simSecondsPerMinute * 1000;
  const prep = Math.max(prepMinutes, 3);
  return { PLACED: placedAt, ACCEPTED: ms(1), PREPARING: ms(2), OUT_FOR_DELIVERY: ms(prep), DELIVERED: ms(prep + travelMin) };
}

export function createOrder(user: User, restaurant: Restaurant, lines: Array<{ dish: Dish; quantity: number; note: string | null }>, total: number, travelMin: number, confirmationId: string): OrderView {
  const id = `ord_${randomBytes(9).toString('base64url')}`;
  const placedAt = now();
  const prep = Math.max(...lines.map((l) => l.dish.prepMinutes));
  const schedule = buildSchedule(placedAt, prep, travelMin);
  run('INSERT INTO orders (id,user_id,restaurant_id,restaurant_name,status,total,eta_minutes,address,placed_at,schedule,confirmation_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    id, user.id, restaurant.id, restaurant.name, 'PLACED', total, prep + travelMin, user.address, placedAt, JSON.stringify(schedule), confirmationId);
  for (const l of lines) {
    run('INSERT INTO order_items (order_id,dish_id,name,unit_price,quantity,note) VALUES (?,?,?,?,?,?)', id, l.dish.id, l.dish.name, l.dish.price, l.quantity, l.note);
  }
  run('INSERT INTO order_events (order_id,status,at) VALUES (?,?,?)', id, 'PLACED', placedAt);
  const view = loadView(id)!;
  publish({ type: 'order', userId: user.id, data: view });
  return view;
}

function loadView(orderId: string): OrderView | null {
  const o = get<Record<string, any>>('SELECT * FROM orders WHERE id = ?', orderId);
  if (!o) return null;
  const items = all<Record<string, any>>('SELECT * FROM order_items WHERE order_id = ? ORDER BY rowid', orderId);
  const events = all<{ status: OrderStatus; at: number }>('SELECT status, at FROM order_events WHERE order_id = ? ORDER BY id', orderId);
  const schedule = JSON.parse(o.schedule) as Schedule;
  const idx = LIFECYCLE.indexOf(o.status);
  const next = idx >= 0 && idx < LIFECYCLE.length - 1 ? LIFECYCLE[idx + 1]! : null;
  return {
    order_id: o.id,
    status: o.status,
    restaurant: { id: o.restaurant_id, name: o.restaurant_name },
    items: items.map((i) => ({ dish_id: i.dish_id, name: i.name, quantity: i.quantity, unit_price: i.unit_price, line_total: i.unit_price * i.quantity })),
    total: o.total,
    delivery_address: o.address,
    placed_at: new Date(o.placed_at).toISOString(),
    eta_minutes: o.eta_minutes,
    estimated_delivery_at: new Date(schedule.DELIVERED!).toISOString(),
    timeline: events.map((e) => ({ status: e.status, at: new Date(e.at).toISOString() })),
    next_status: next,
    next_status_in_seconds: next ? Math.max(0, Math.ceil((schedule[next]! - now()) / 1000)) : null,
    can_cancel: CANCELLABLE.includes(o.status),
  };
}

/** Advance one order to wherever its schedule says it should be. Returns true if it moved. */
function advance(orderId: string): boolean {
  return tx(() => {
    const o = get<{ status: OrderStatus; schedule: string; user_id: string }>('SELECT status, schedule, user_id FROM orders WHERE id = ?', orderId);
    if (!o) return false;
    const schedule = JSON.parse(o.schedule) as Schedule;
    let idx = LIFECYCLE.indexOf(o.status);
    if (idx < 0) return false; // CANCELLED
    let moved = false;
    while (idx < LIFECYCLE.length - 1 && schedule[LIFECYCLE[idx + 1]!]! <= now()) {
      idx++;
      const status = LIFECYCLE[idx]!;
      run('UPDATE orders SET status = ?, finished_at = ? WHERE id = ?', status, status === 'DELIVERED' ? schedule.DELIVERED! : null, orderId);
      run('INSERT INTO order_events (order_id,status,at) VALUES (?,?,?)', orderId, status, schedule[status]!);
      // One event per transition, so a client never misses a status even if several became due at once.
      publish({ type: 'order', userId: o.user_id, data: loadView(orderId) });
      moved = true;
    }
    return moved;
  });
}

/** One simulator tick: advance every active order that is due. */
export function tick(): number {
  const active = all<{ id: string }>("SELECT id FROM orders WHERE status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY')");
  let moved = 0;
  for (const o of active) if (advance(o.id)) moved++;
  return moved;
}

let timer: NodeJS.Timeout | null = null;
export function startSimulator(intervalMs = 1000): void {
  if (timer) return;
  timer = setInterval(() => { try { tick(); } catch (e) { console.error('simulator tick failed', e); } }, intervalMs);
  timer.unref();
}
export function stopSimulator(): void { if (timer) clearInterval(timer); timer = null; }

function owned(user: User, orderId: unknown): string {
  const id = typeof orderId === 'string' ? orderId.trim() : '';
  // Scoping by user_id means another user's order id looks exactly like a missing one.
  const row = get<{ id: string }>('SELECT id FROM orders WHERE id = ? AND user_id = ?', id, user.id);
  if (!row) throw new AppError('NOT_FOUND', `Order ${id || '(none)'} was not found for this user.`, 'Call track_order without an order_id to get the most recent order.');
  return row.id;
}

export function trackOrder(user: User, orderId?: unknown): OrderView {
  let id: string;
  if (orderId === undefined || orderId === null || orderId === '') {
    const latest = get<{ id: string }>('SELECT id FROM orders WHERE user_id = ? ORDER BY placed_at DESC, rowid DESC LIMIT 1', user.id);
    if (!latest) throw new AppError('NOT_FOUND', 'This user has not placed any orders yet.');
    id = latest.id;
  } else id = owned(user, orderId);
  advance(id);
  return loadView(id)!;
}

export function cancelOrder(user: User, orderId: unknown): OrderView {
  const id = owned(user, orderId);
  advance(id);
  return tx(() => {
    const o = get<{ status: OrderStatus }>('SELECT status FROM orders WHERE id = ?', id)!;
    if (o.status === 'CANCELLED') throw new AppError('ORDER_NOT_CANCELLABLE', 'This order is already cancelled.');
    if (!CANCELLABLE.includes(o.status)) {
      throw new AppError('ORDER_NOT_CANCELLABLE', `This order is ${o.status} and can no longer be cancelled.`, 'Orders can be cancelled only before they are out for delivery.');
    }
    run("UPDATE orders SET status = 'CANCELLED', finished_at = ? WHERE id = ?", now(), id);
    run('INSERT INTO order_events (order_id,status,at) VALUES (?,?,?)', id, 'CANCELLED', now());
    const view = loadView(id)!;
    publish({ type: 'order', userId: user.id, data: view });
    return view;
  });
}

export function listOrders(user: User, limit = 10): OrderView[] {
  const rows = all<{ id: string }>('SELECT id FROM orders WHERE user_id = ? ORDER BY placed_at DESC, rowid DESC LIMIT ?', user.id, Math.min(Math.max(limit, 1), 50));
  return rows.map((r) => { advance(r.id); return loadView(r.id)!; });
}

/** Preference memory: what this user orders most, derived from past (non-cancelled) orders. */
export function usuals(user: User) {
  const dishes = all<{ dish_id: string; name: string; restaurant_id: string; restaurant_name: string; times: number; qty: number; last: number }>(
    `SELECT i.dish_id, i.name, o.restaurant_id, o.restaurant_name, COUNT(*) AS times, SUM(i.quantity) AS qty, MAX(o.placed_at) AS last
     FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE o.user_id = ? AND o.status != 'CANCELLED'
     GROUP BY i.dish_id ORDER BY times DESC, last DESC LIMIT 5`, user.id);
  const restaurants = all<{ restaurant_id: string; restaurant_name: string; orders: number }>(
    `SELECT restaurant_id, restaurant_name, COUNT(*) AS orders FROM orders WHERE user_id = ? AND status != 'CANCELLED'
     GROUP BY restaurant_id ORDER BY orders DESC, MAX(placed_at) DESC LIMIT 3`, user.id);
  return {
    favourite_restaurants: restaurants,
    usual_dishes: dishes.map((d) => ({ dish_id: d.dish_id, name: d.name, restaurant_id: d.restaurant_id, restaurant_name: d.restaurant_name, times_ordered: d.times, usual_quantity: Math.max(1, Math.round(d.qty / d.times)) })),
  };
}
