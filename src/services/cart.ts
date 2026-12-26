/**
 * Cart, per-order constraints and the preview -> confirmation id -> place flow.
 *
 * Invariants enforced here, for every caller:
 *  - a cart belongs to exactly one user and one restaurant;
 *  - no item ever violates the diet or allergens of the person eating it (checked on add, preview and place): the user,
 *    or a friend in a group order, whose own rules come with their dishes;
 *  - an order can only be created by consuming a confirmation id that preview_order issued
 *    to the same user for exactly the cart being ordered, once, before it expires;
 *  - totals above the high-value threshold or the user's budget need a second confirmation, and the flag that
 *    says the user gave it only counts after this server has refused the order once and asked for it.
 */
import { createHash, randomBytes } from 'node:crypto';
import { all, get, run, tx } from '../db/index.js';
import { now } from '../clock.js';
import { config } from '../config.js';
import { AppError } from '../domain/errors.js';
import { checkDish, effectiveAllergens, effectiveRules, normalizeAllergens, normalizeDiet, type GuestRules } from '../domain/guardrails.js';
import type { Dish, OrderConstraints, Restaurant, User } from '../domain/types.js';
import { catalog, getDish, getRestaurant, isAcceptingOrders, travelFor } from './catalog.js';
import { publish } from './events.js';
import { createOrder, trackOrder, type OrderView } from './orders.js';

export interface CartLine {
  dish_id: string; name: string; quantity: number; unit_price: number; line_total: number;
  veg_type: string; spice_level: number; allergens: string[]; prep_minutes: number; note: string | null;
    /** Set on a friend's dish from a group order that the host approved outside their own food rules. */
    for_guest: string | null;
}
export interface CartView {
  restaurant: { id: string; name: string; city: string; is_open: boolean } | null;
  items: CartLine[];
  item_count: number;
  total: number;
  eta_minutes: number | null;
  delivery_address: string;
  constraints: OrderConstraints;
  budget: number | null;
  warnings: string[];
}

function ensureCart(userId: string): void {
  run('INSERT OR IGNORE INTO carts (user_id, restaurant_id, constraints, updated_at) VALUES (?, NULL, ?, ?)', userId, '{}', now());
}

export function getConstraints(userId: string): OrderConstraints {
  const row = get<{ constraints: string }>('SELECT constraints FROM carts WHERE user_id = ?', userId);
  return row ? (JSON.parse(row.constraints) as OrderConstraints) : {};
}

interface Loaded { restaurant: Restaurant | null; lines: Array<{ dish: Dish; quantity: number; note: string | null; forGuest: string | null; guests: GuestRules[] }>; constraints: OrderConstraints }

function load(userId: string): Loaded {
  const cart = get<{ restaurant_id: string | null; constraints: string }>('SELECT restaurant_id, constraints FROM carts WHERE user_id = ?', userId);
  const rows = all<{ dish_id: string; quantity: number; note: string | null; for_guest: string | null; guest_rules: string | null }>('SELECT dish_id, quantity, note, for_guest, guest_rules FROM cart_items WHERE user_id = ? ORDER BY rowid', userId);
  const lines = rows.map((r) => ({ dish: getDish(r.dish_id), quantity: r.quantity, note: r.note, forGuest: r.for_guest, guests: r.guest_rules ? (JSON.parse(r.guest_rules) as GuestRules[]) : [] }));
  return {
    restaurant: cart?.restaurant_id && lines.length ? getRestaurant(cart.restaurant_id) : null,
    lines,
    constraints: cart ? JSON.parse(cart.constraints) : {},
  };
}

const totalOf = (lines: Loaded['lines']) => lines.reduce((s, l) => s + l.dish.price * l.quantity, 0);

/** Reasons an order needs the user to be asked a second time. */
export function reconfirmReasons(user: User, total: number): string[] {
  const reasons: string[] = [];
  if (total > config.highValueThreshold) reasons.push(`Total ₹${total} is above ₹${config.highValueThreshold}.`);
  if (user.budget !== null && total > user.budget) reasons.push(`Total ₹${total} is above the user's default budget of ₹${user.budget}.`);
  return reasons;
}

/** The same reasons in the words shown to the user ("above your default budget of ₹300"), for the question code asks itself. */
export function reconfirmForUser(user: User, total: number): string {
  const parts: string[] = [];
  if (total > config.highValueThreshold) parts.push(`over ₹${config.highValueThreshold}`);
  if (user.budget !== null && total > user.budget) parts.push(`above your default budget of ₹${user.budget}`);
  return parts.join(' and ');
}

function view(user: User, c: Loaded): CartView {
  const total = totalOf(c.lines);
  const travel = c.restaurant ? travelFor(c.restaurant, user).travelMinutes : 0;
  const warnings = reconfirmReasons(user, total);
  if (c.restaurant && !isAcceptingOrders(c.restaurant)) warnings.push(`${c.restaurant.name} is closed and cannot take this order.`);
  if (c.restaurant && c.restaurant.city !== user.city) warnings.push(`${c.restaurant.name} is in ${c.restaurant.city} but the delivery address is in ${user.city}; expect a very long delivery time.`);
  const eta = c.lines.length ? Math.max(...c.lines.map((l) => l.dish.prepMinutes)) + travel : null;
  const maxEta = c.constraints.max_eta_minutes;
  if (maxEta !== undefined && eta !== null && eta > maxEta) warnings.push(`This order would arrive in about ${eta} minutes, later than the ${maxEta} minutes asked for.`);
  return {
    restaurant: c.restaurant ? { id: c.restaurant.id, name: c.restaurant.name, city: c.restaurant.city, is_open: isAcceptingOrders(c.restaurant) } : null,
    items: c.lines.map(({ dish, quantity, note, forGuest }) => ({
      dish_id: dish.id, name: dish.name, quantity, unit_price: dish.price, line_total: dish.price * quantity,
      veg_type: dish.vegType, spice_level: dish.spiceLevel, allergens: effectiveAllergens(dish).sort(), prep_minutes: dish.prepMinutes, note, for_guest: forGuest,
    })),
    item_count: c.lines.reduce((s, l) => s + l.quantity, 0),
    total,
    eta_minutes: eta,
    delivery_address: user.address,
    constraints: c.constraints,
    budget: user.budget,
    warnings,
  };
}

export function viewCart(user: User): CartView {
  return view(user, load(user.id));
}

function touched(user: User): CartView {
  run('UPDATE carts SET updated_at = ? WHERE user_id = ?', now(), user.id);
  // Any change to the cart invalidates confirmation ids issued for the old cart.
  run('UPDATE confirmations SET superseded = 1 WHERE user_id = ? AND used_at IS NULL', user.id);
  const v = viewCart(user);
  publish({ type: 'cart', userId: user.id, data: v });
  return v;
}

/**
 * The checks every item must pass. Throws the first violation. A friend's dish the host approved in a group
 * order (forGuest) skips only the host's diet and allergens: it is not the host's food. `guests` are the friends
 * eating it, and their own diet and allergies hold for them whatever the host approved.
 */
function assertOrderable(user: User, dish: Dish, restaurant: Restaurant, constraints: OrderConstraints, forGuest: string | null = null, guests: GuestRules[] = []): void {
  if (!isAcceptingOrders(restaurant)) {
    throw new AppError('RESTAURANT_CLOSED', `${restaurant.name} is closed and cannot take orders right now.`, 'Pick an open restaurant; search_restaurants only lists open ones by default.');
  }
  for (const g of guests) {
    const v = checkDish(dish, g, g.name);
    if (!v.ok) {
      throw new AppError(v.code, v.reason, `${g.name} set this in the group order, and the user cannot approve it for them. Take the dish out of the cart.`, v.allergens ? { allergens: v.allergens } : undefined);
    }
  }
  if (forGuest) return;
  const verdict = checkDish(dish, effectiveRules(user, constraints));
  if (!verdict.ok) {
    throw new AppError(verdict.code, verdict.reason,
      'This dish cannot be added for this user. Tell the user why and offer an alternative from search_dishes or get_menu, which only list safe dishes.',
      verdict.allergens ? { allergens: verdict.allergens } : undefined);
  }
}

/** `forGuest` and `guests` are internal: only importGroup passes them, `forGuest` after the host approved the dish. No tool or route exposes them. */
export function addToCart(user: User, dishId: string, quantity = 1, opts: { replaceCart?: boolean; note?: string; forGuest?: string; guests?: GuestRules[] } = {}): CartView {
  if (!Number.isInteger(quantity) || quantity < 1) throw new AppError('VALIDATION', 'Quantity must be a whole number of at least 1.');
  const dish = getDish(dishId);
  const restaurant = getRestaurant(dish.restaurantId);
  return tx(() => {
    ensureCart(user.id);
    let c = load(user.id);
    const forGuest = opts.forGuest?.slice(0, 80) ?? null;
    // Never inherited from an existing line: the host asking for more of a friend's dish is the host's food.
    assertOrderable(user, dish, restaurant, c.constraints, forGuest, opts.guests);
    if (c.restaurant && c.restaurant.id !== restaurant.id) {
      if (!opts.replaceCart) {
        throw new AppError('CART_RESTAURANT_CONFLICT',
          `The cart already has items from ${c.restaurant.name}; one order can only come from one restaurant.`,
          'Ask the user whether to start a new cart, then call add_to_cart again with replace_cart=true (this empties the current cart).');
      }
      run('DELETE FROM cart_items WHERE user_id = ?', user.id);
      c = load(user.id);
    }
    const line = c.lines.find((l) => l.dish.id === dish.id);
    const existing = line?.quantity ?? 0;
    const guests = [...(line?.guests ?? []), ...(opts.guests ?? [])];
    const newQty = existing + quantity;
    if (newQty > config.maxQuantityPerLine) throw new AppError('QUANTITY_LIMIT', `At most ${config.maxQuantityPerLine} of one dish per order.`);
    const newTotal = totalOf(c.lines) + dish.price * quantity;
    if (c.constraints.max_total !== undefined && newTotal > c.constraints.max_total) {
      throw new AppError('BUDGET_EXCEEDED', `Adding ${quantity} × ${dish.name} would make the total ₹${newTotal}, above the ₹${c.constraints.max_total} limit the user set for this order.`,
        'Find a cheaper option (use max_price), or ask the user if they want to raise the limit.');
    }
    const travel = travelFor(restaurant, user).travelMinutes;
    if (c.constraints.max_eta_minutes !== undefined && dish.prepMinutes + travel > c.constraints.max_eta_minutes) {
      throw new AppError('ETA_EXCEEDED', `${dish.name} would arrive in about ${dish.prepMinutes + travel} minutes, later than the ${c.constraints.max_eta_minutes} minutes the user asked for.`,
        'Search with max_eta_minutes to find something faster.');
    }
    run('UPDATE carts SET restaurant_id = ? WHERE user_id = ?', restaurant.id, user.id);
    run('INSERT INTO cart_items (user_id, dish_id, quantity, note, for_guest, guest_rules) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id, dish_id) DO UPDATE SET quantity = excluded.quantity, note = COALESCE(excluded.note, note), for_guest = COALESCE(excluded.for_guest, for_guest), guest_rules = excluded.guest_rules',
      user.id, dish.id, newQty, opts.note?.slice(0, 80) ?? null, forGuest, guests.length ? JSON.stringify(guests) : null);
    return touched(user);
  });
}

/** Set the absolute quantity of a line; 0 removes it. */
export function updateCartItem(user: User, dishId: string, quantity: number): CartView {
  if (!Number.isInteger(quantity) || quantity < 0) throw new AppError('VALIDATION', 'Quantity must be a whole number, 0 or more.');
  if (quantity > config.maxQuantityPerLine) throw new AppError('QUANTITY_LIMIT', `At most ${config.maxQuantityPerLine} of one dish per order.`);
  const dish = getDish(dishId);
  return tx(() => {
    const c = load(user.id);
    const line = c.lines.find((l) => l.dish.id === dish.id);
    if (!line) throw new AppError('NOT_FOUND', `${dish.name} (${dish.id}) is not in the cart.`, 'Call view_cart to see the dish ids in the cart.');
    if (quantity === 0) {
      run('DELETE FROM cart_items WHERE user_id = ? AND dish_id = ?', user.id, dish.id);
      if (c.lines.length === 1) run('UPDATE carts SET restaurant_id = NULL WHERE user_id = ?', user.id);
    } else {
      if (line.forGuest && quantity > line.quantity) {
        throw new AppError('VALIDATION', `${dish.name} is in the cart for ${line.forGuest} from the group order and is outside your food rules, so it can only be kept or reduced here.`,
          'Leave this line as it is. It is a friend\'s dish the user approved in a group order.');
      }
      const newTotal = totalOf(c.lines) + dish.price * (quantity - line.quantity);
      if (quantity > line.quantity && c.constraints.max_total !== undefined && newTotal > c.constraints.max_total) {
        throw new AppError('BUDGET_EXCEEDED', `${quantity} × ${dish.name} would make the total ₹${newTotal}, above the ₹${c.constraints.max_total} limit the user set for this order.`,
          'Tell the user the new total and ask if they want to raise the limit.');
      }
      run('UPDATE cart_items SET quantity = ? WHERE user_id = ? AND dish_id = ?', quantity, user.id, dish.id);
    }
    return touched(user);
  });
}

export function clearCart(user: User, opts: { keepConstraints?: boolean } = {}): CartView {
  return tx(() => {
    ensureCart(user.id);
    run('DELETE FROM cart_items WHERE user_id = ?', user.id);
    run('UPDATE carts SET restaurant_id = NULL' + (opts.keepConstraints ? '' : ", constraints = '{}'") + ' WHERE user_id = ?', user.id);
    return touched(user);
  });
}

export interface ConstraintsInput {
  avoid_allergens?: unknown; diet?: unknown; max_total?: unknown; max_eta_minutes?: unknown; reset?: boolean;
}

/**
 * Record what the user said for this order ("no peanuts", "under 300", "in 30 minutes").
 * Allergens accumulate; items already in the cart that now violate a rule are removed and reported.
 */
export function setConstraints(user: User, input: ConstraintsInput): { cart: CartView; removed: Array<{ dish_id: string; name: string; reason: string }>; note?: string } {
  return tx(() => {
    ensureCart(user.id);
    const c = load(user.id);
    const next: OrderConstraints = input.reset ? {} : { ...c.constraints };
    if (input.avoid_allergens !== undefined) {
      next.avoid_allergens = [...new Set([...(next.avoid_allergens ?? []), ...normalizeAllergens(input.avoid_allergens)])].sort();
    }
    if (input.diet !== undefined && input.diet !== null) {
      const d = normalizeDiet(input.diet);
      if (!d) throw new AppError('VALIDATION', `Unknown diet "${String(input.diet)}".`, 'Use one of: veg, jain, eggetarian, nonveg.');
      next.diet = d;
    }
    for (const key of ['max_total', 'max_eta_minutes'] as const) {
      const v = input[key];
      if (v === null) delete next[key];
      else if (v !== undefined) {
        const n = Math.floor(Number(v));
        if (!Number.isFinite(n) || n <= 0) throw new AppError('VALIDATION', `${key} must be a positive number.`);
        next[key] = n;
      }
    }
    run('UPDATE carts SET constraints = ? WHERE user_id = ?', JSON.stringify(next), user.id);
    const rules = effectiveRules(user, next);
    const removed: Array<{ dish_id: string; name: string; reason: string }> = [];
    for (const l of c.lines) {
      if (l.forGuest) continue; // a friend's approved dish: the host's food rules don't apply to it
      const v = checkDish(l.dish, rules);
      if (!v.ok) {
        run('DELETE FROM cart_items WHERE user_id = ? AND dish_id = ?', user.id, l.dish.id);
        removed.push({ dish_id: l.dish.id, name: l.dish.name, reason: v.reason });
      }
    }
    if (removed.length === c.lines.length && c.lines.length) run('UPDATE carts SET restaurant_id = NULL WHERE user_id = ?', user.id);
    const cart = touched(user);
    // The cart stays as it is when only the total or the arrival time is off; say what to do so no agent drops dishes or the limit first.
    const overBudget = next.max_total && cart.total > next.max_total
      ? `The cart total (₹${cart.total}) is above the new ₹${next.max_total} limit, and preview_order will refuse it. Before removing anything, call search_dishes for these dishes with max_price ${next.max_total} to find cheaper versions at other restaurants, and keep as much of what the user asked for as fits. Do not lift the limit unless the user asks.`
      : undefined;
    const tooSlow = next.max_eta_minutes && cart.eta_minutes !== null && cart.eta_minutes > next.max_eta_minutes
      ? `The cart would arrive in about ${cart.eta_minutes} minutes, later than the new ${next.max_eta_minutes}-minute limit, and preview_order will refuse it. Call search_dishes for these dishes with max_eta_minutes ${next.max_eta_minutes} to find a place that is fast enough. Do not lift the limit unless the user asks.`
      : undefined;
    const note = [overBudget, tooSlow].filter(Boolean).join(' ');
    return { cart, removed, ...(note ? { note } : {}) };
  });
}

// ---------- preview / place ----------

function fingerprint(user: User, c: Loaded): string {
  const body = JSON.stringify({
    u: user.id, r: c.restaurant?.id, a: [user.address, user.lat, user.lng],
    i: c.lines.map((l) => [l.dish.id, l.quantity, l.dish.price, l.forGuest ?? '']).sort(),
  });
  return createHash('sha256').update(body).digest('hex');
}

/** Re-run every rule against the cart as it is now. Used by both preview and place. */
function validateForOrder(user: User, c: Loaded): void {
  if (!c.restaurant || c.lines.length === 0) throw new AppError('CART_EMPTY', 'The cart is empty.', 'Add at least one dish with add_to_cart first.');
  for (const l of c.lines) assertOrderable(user, l.dish, c.restaurant, c.constraints, l.forGuest, l.guests);
  const total = totalOf(c.lines);
  if (c.constraints.max_total !== undefined && total > c.constraints.max_total) {
    throw new AppError('BUDGET_EXCEEDED', `Cart total ₹${total} is above the ₹${c.constraints.max_total} limit the user set for this order.`, 'Remove or swap items, or ask the user to raise the limit.');
  }
  // The limit may have been set after the dish was added, so add_to_cart's own check is not enough.
  const maxEta = c.constraints.max_eta_minutes;
  if (maxEta !== undefined) {
    const travel = travelFor(c.restaurant, user).travelMinutes;
    const slowest = c.lines.reduce((a, b) => (b.dish.prepMinutes > a.dish.prepMinutes ? b : a)).dish;
    if (slowest.prepMinutes + travel > maxEta) {
      throw new AppError('ETA_EXCEEDED', `${slowest.name} would arrive in about ${slowest.prepMinutes + travel} minutes, later than the ${maxEta} minutes the user asked for.`,
        'Search with max_eta_minutes for something faster, or ask the user if they can wait longer.');
    }
  }
}

export interface PreviewView {
  confirmation_id: string;
  expires_at: string;
  expires_in_seconds: number;
  cart: CartView;
  total: number;
  eta_minutes: number;
  requires_reconfirmation: boolean;
  reconfirmation_reasons: string[];
  next_step: string;
}

export function previewOrder(user: User): PreviewView {
  return tx(() => {
    const c = load(user.id);
    validateForOrder(user, c);
    const cart = view(user, c);
    const reasons = reconfirmReasons(user, cart.total);
    const id = `cnf_${randomBytes(18).toString('base64url')}`;
    const expiresAt = now() + config.confirmationTtlSeconds * 1000;
    // Only the newest preview is valid.
    run('UPDATE confirmations SET superseded = 1 WHERE user_id = ? AND used_at IS NULL', user.id);
    run('INSERT INTO confirmations (id, user_id, cart_hash, total, reconfirm_reasons, created_at, expires_at) VALUES (?,?,?,?,?,?,?)',
      id, user.id, fingerprint(user, c), cart.total, JSON.stringify(reasons), now(), expiresAt);
    return {
      confirmation_id: id,
      expires_at: new Date(expiresAt).toISOString(),
      expires_in_seconds: config.confirmationTtlSeconds,
      cart,
      total: cart.total,
      eta_minutes: cart.eta_minutes!,
      requires_reconfirmation: reasons.length > 0,
      reconfirmation_reasons: reasons,
      next_step: reasons.length
        ? 'Show this summary to the user and wait for an explicit yes. Then call place_order with this confirmation_id and WITHOUT user_reconfirmed: because of the reasons listed it answers RECONFIRMATION_REQUIRED. Ask the user a SECOND time, stating the total, and only after that second yes call place_order again with user_reconfirmed=true.'
        : 'Show this summary (items, total, ETA, address) to the user and wait for an explicit yes before calling place_order with this confirmation_id.',
    };
  });
}

/**
 * Place the previewed order. When it needs a second yes, the first call is always refused and the refusal is
 * recorded; `userReconfirmed` counts only after that, so no client can skip the second question by sending the flag at once.
 */
export function placeOrder(user: User, confirmationId: unknown, userReconfirmed = false): OrderView {
  try {
    return consumeConfirmation(user, confirmationId, userReconfirmed);
  } catch (e) {
    // Recorded here because the refusal rolled the transaction back.
    if (e instanceof AppError && e.code === 'RECONFIRMATION_REQUIRED') {
      run('UPDATE confirmations SET reconfirm_asked_at = COALESCE(reconfirm_asked_at, ?) WHERE id = ? AND user_id = ?', now(), String(confirmationId).trim(), user.id);
    }
    throw e;
  }
}

function consumeConfirmation(user: User, confirmationId: unknown, userReconfirmed: boolean): OrderView {
  if (typeof confirmationId !== 'string' || !confirmationId.trim()) {
    throw new AppError('CONFIRMATION_REQUIRED', 'place_order needs the confirmation_id returned by preview_order.', 'Call preview_order, show the summary to the user, and wait for a yes.');
  }
  return tx(() => {
    const conf = get<Record<string, any>>('SELECT * FROM confirmations WHERE id = ? AND user_id = ?', confirmationId.trim(), user.id);
    // An id that belongs to another user is indistinguishable from one that never existed.
    if (!conf) throw new AppError('CONFIRMATION_INVALID', 'That confirmation id is not valid for this user.', 'Call preview_order to get a fresh confirmation id.');
    // A retry of the same place_order (a dropped connection, an agent that calls twice) gets the order it already
    // placed, not an error and never a second order. The spec has clients re-send a request whose stream broke.
    if (conf.used_at) return trackOrder(user, conf.order_id);
    if (conf.expires_at < now()) throw new AppError('CONFIRMATION_EXPIRED', 'That confirmation id has expired.', 'Call preview_order again and re-confirm with the user.');
    const c = load(user.id);
    if (conf.superseded || conf.cart_hash !== fingerprint(user, c)) {
      throw new AppError('CART_CHANGED', 'The cart or delivery address changed after this preview, so the confirmation no longer matches.', 'Call preview_order again and show the user the new summary.');
    }
    validateForOrder(user, c);
    const total = totalOf(c.lines);
    const reasons = reconfirmReasons(user, total);
    if (reasons.length && (userReconfirmed !== true || !conf.reconfirm_asked_at)) {
      throw new AppError('RECONFIRMATION_REQUIRED', `This order needs a second confirmation: ${reasons.join(' ')}`,
        (userReconfirmed === true ? 'user_reconfirmed only counts after this refusal, so it was ignored. ' : '') + 'Ask the user again, stating the total. Only if they say yes again, call place_order with the same confirmation_id and user_reconfirmed=true.', { total, reasons });
    }
    const travel = travelFor(c.restaurant!, user).travelMinutes;
    const order = createOrder(user, c.restaurant!, c.lines, total, travel, conf.id);
    run('UPDATE confirmations SET used_at = ?, order_id = ? WHERE id = ?', now(), order.order_id, conf.id);
    run('DELETE FROM cart_items WHERE user_id = ?', user.id);
    run("UPDATE carts SET restaurant_id = NULL, constraints = '{}', updated_at = ? WHERE user_id = ?", now(), user.id);
    publish({ type: 'cart', userId: user.id, data: viewCart(user) });
    return order;
  });
}

/** Dishes the user may order at a restaurant, for the group-order page. */
export function isDishInRestaurant(dishId: string, restaurantId: string): boolean {
  return catalog().dishes.get(dishId)?.restaurantId === restaurantId;
}
