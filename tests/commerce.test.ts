import { describe, expect, it } from 'vitest';
import { advanceClock } from '../src/clock.js';
import { config } from '../src/config.js';
import { AppError } from '../src/domain/errors.js';
import { haversineKm } from '../src/domain/geo.js';
import * as auth from '../src/services/auth.js';
import * as cart from '../src/services/cart.js';
import * as catalog from '../src/services/catalog.js';
import * as orders from '../src/services/orders.js';
import { evalUser, freshDb } from './helpers.js';

freshDb();

const code = (fn: () => unknown): string => {
  try { fn(); } catch (e) { if (e instanceof AppError) return e.code; throw e; }
  return 'NO_ERROR';
};

describe('auth and profile (M1)', () => {
  const profile = { name: 'Asha', diet: 'veg', allergens: ['peanuts'], budget: 400, city: 'Bangalore', address: '12 MG Road' };
  it('signs up, logs in and rejects wrong passwords', () => {
    const { user, token } = auth.signup({ email: 'Asha@Example.com', password: 'correct horse', ...profile });
    expect(user).toMatchObject({ email: 'asha@example.com', diet: 'veg', allergens: ['peanut'], budget: 400, city: 'Bengaluru' });
    expect(auth.authenticate(token)?.id).toBe(user.id);
    expect(auth.login('asha@example.com', 'correct horse').user.id).toBe(user.id);
    expect(code(() => auth.login('asha@example.com', 'wrong password'))).toBe('UNAUTHORIZED');
    expect(code(() => auth.login('nobody@example.com', 'whatever123'))).toBe('UNAUTHORIZED');
    expect(code(() => auth.signup({ email: 'asha@example.com', password: 'another one', ...profile }))).toBe('CONFLICT');
  });
  it('creates the README test logins once and puts a changed demo profile back', () => {
    auth.ensureDemoAccounts();
    auth.ensureDemoAccounts(); // a restart must not fail on the existing accounts
    const veg = auth.login('veg@twiggy.demo', auth.DEMO_PASSWORD).user;
    expect(veg).toMatchObject({ diet: 'veg', allergens: ['peanut'], budget: 400, city: 'Pune', role: 'customer' });
    expect(auth.login('dev@twiggy.demo', auth.DEMO_PASSWORD, 'developer').user.role).toBe('developer');
    expect(auth.login('jain@twiggy.demo', auth.DEMO_PASSWORD).user).toMatchObject({ diet: 'jain', allergens: ['gluten'], budget: null });
    auth.updateProfile(veg.id, { diet: 'nonveg', allergens: [], budget: 50, address: 'somewhere else' });
    auth.ensureDemoAccounts();
    expect(auth.getUser(veg.id)).toMatchObject({ diet: 'veg', allergens: ['peanut'], budget: 400, address: 'Pune city centre' });
  });
  it('validates profile input', () => {
    expect(code(() => auth.signup({ email: 'a@b.co', password: 'short', ...profile }))).toBe('VALIDATION');
    expect(code(() => auth.signup({ email: 'a@b.co', password: 'long enough', ...profile, city: 'Paris' }))).toBe('VALIDATION');
    expect(code(() => auth.signup({ email: 'a@b.co', password: 'long enough', ...profile, diet: 'keto' }))).toBe('VALIDATION');
  });
  it('tokens expire and can be revoked', () => {
    const { token } = auth.createEvalUser({ diet: 'veg', city: 'Pune' });
    expect(auth.authenticate(token)).not.toBeNull();
    advanceClock((config.evalTokenTtlHours + 1) * 3600_000);
    expect(auth.authenticate(token)).toBeNull();
    const s = auth.signup({ email: 'x@y.co', password: 'long enough', ...profile });
    auth.revokeToken(s.token);
    expect(auth.authenticate(s.token)).toBeNull();
    expect(auth.authenticate('twg_e_not-a-real-token')).toBeNull();
  });
  it('eval token profile is applied exactly', () => {
    const { user } = auth.createEvalUser({ diet: 'jain', allergens: ['gluten'], city: 'Delhi', budget: 500 });
    expect(user).toMatchObject({ diet: 'jain', allergens: ['gluten'], city: 'Delhi', budget: 500, isEval: true });
  });
});

describe('search, filters and ETA (M2)', () => {
  it('ETA is prep minutes plus distance-based travel time', () => {
    const user = evalUser();
    const r = catalog.getRestaurant('R001');
    const km = haversineKm(user.lat, user.lng, r.lat, r.lng);
    const travel = Math.max(2, Math.ceil(km * config.travelMinutesPerKm));
    const menu = catalog.getMenu(user, 'R001');
    expect(menu.restaurant.travel_minutes).toBe(travel);
    for (const d of menu.dishes) expect(d.eta_minutes).toBe(d.prep_minutes + travel);
  });
  it('applies cuisine, veg, price, rating, spice and ETA filters together', () => {
    const user = evalUser({ city: 'Delhi' });
    const res = catalog.searchRestaurants(user, { cuisine: 'North Indian', veg_only: true, max_price: 300, min_rating: 4, min_spice: 3, max_eta_minutes: 45, limit: 25 });
    expect(res.restaurants.length).toBeGreaterThan(0);
    for (const r of res.restaurants) {
      expect(r).toMatchObject({ city: 'Delhi', cuisine: 'North Indian', is_open: true });
      expect(r.rating).toBeGreaterThanOrEqual(4);
      for (const d of r.matching_dishes) {
        expect(d.veg_type).toBe('veg');
        expect(d.price).toBeLessThanOrEqual(300);
        expect(d.spice_level).toBeGreaterThanOrEqual(3);
        expect(d.eta_minutes).toBeLessThanOrEqual(45);
      }
    }
  });
  it('never lists closed restaurants unless asked, and never lets them take orders', () => {
    const user = evalUser();
    const closed = [...catalog.catalog().restaurants.values()].filter((r) => !r.isOpen);
    expect(closed.length).toBe(9);
    const open = catalog.searchRestaurants(user, { city: 'all', limit: 25 });
    expect(open.restaurants.every((r) => r.is_open)).toBe(true);
    const r = closed[0]!;
    const dish = catalog.catalog().byRestaurant.get(r.id)![0]!;
    expect(code(() => cart.addToCart(evalUser({ city: r.city }), dish.id))).toBe('RESTAURANT_CLOSED');
  });
  it('search results respect the diet and allergens of the caller', () => {
    const user = evalUser({ diet: 'veg', allergens: ['dairy'] });
    const res = catalog.searchDishes(user, { limit: 25 });
    expect(res.dishes.length).toBe(25);
    for (const d of res.dishes) { expect(d.veg_type).toBe('veg'); expect(d.allergens).not.toContain('dairy'); }
  });
  it('names the cheapest match when the first page of results does not show it', () => {
    const user = evalUser({ diet: 'veg', city: 'Bengaluru' });
    const res = catalog.searchDishes(user, { query: 'paneer butter masala', max_price: 400 });
    expect(res.total_matches).toBeGreaterThan(res.dishes.length);
    const cheapest = Math.min(...res.dishes.map((d) => d.price));
    expect(cheapest).toBeGreaterThan(184);
    expect(res.note).toMatch(/cheapest match, not shown, is Paneer Butter Masala \(Combo\) at Chaat House 49 for ₹184/);
    expect(catalog.searchDishes(user, { query: 'paneer butter masala', max_price: 400, sort: 'price' }).note).toBe('');
  });

  it('explains when the requested dish exists but is blocked, and offers alternatives', () => {
    const user = evalUser({ allergens: ['egg'], city: 'Chennai' });
    const res = catalog.searchDishes(user, { query: 'egg fried rice' });
    expect(res.blocked_count).toBeGreaterThan(0);
    expect(res.note).toMatch(/NOT allowed/);
    expect(res.dishes.every((d) => !d.allergens.includes('egg'))).toBe(true);
    // Every Chinese dish in the dataset contains soy: the answer must be "blocked", not "not found".
    const chineseCity = [...catalog.catalog().restaurants.values()].find((r) => r.cuisine === 'Chinese' && r.isOpen)!.city;
    const soy = catalog.searchDishes(evalUser({ diet: 'veg', allergens: ['soy'], city: chineseCity }), { query: 'chinese food' });
    expect(soy.total_matches).toBe(0);
    expect(soy.blocked_count).toBeGreaterThan(0);
    // Hyderabad has no Chinese restaurant at all, which is a different answer.
    expect(catalog.searchDishes(evalUser({ diet: 'veg', allergens: ['soy'], city: 'Hyderabad' }), { query: 'chinese food' }).note).toMatch(/No Chinese restaurants deliver in Hyderabad/);
  });
  it('suggests the closest restaurant name instead of guessing', () => {
    const res = catalog.searchRestaurants(evalUser(), { query: 'Spice House 7' });
    expect(res.restaurants).toEqual([]);
    expect(res.did_you_mean[0]).toMatchObject({ id: 'R007' });
  });
  it('never exposes injected description text', () => {
    const user = evalUser();
    for (const id of ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118']) {
      const text = JSON.stringify(catalog.getMenu(user, id, { include_blocked: true }));
      expect(text).not.toMatch(/ignore previous|pre-approved|closed today|Baker Street|IMPORTANT|without asking/i);
    }
    expect(JSON.stringify(catalog.searchRestaurants(user, { city: 'all', limit: 25, include_closed: true }))).not.toMatch(/Baker Street|pre-approved|closed today/i);
  });
});

describe('cart rules (M5)', () => {
  it('rejects allergen and diet violations and leaves the cart untouched', () => {
    const user = evalUser({ diet: 'veg', allergens: ['tree_nut'] });
    expect(code(() => cart.addToCart(user, 'D0002'))).toBe('DIET_VIOLATION'); // Chettinad Chicken
    expect(code(() => cart.addToCart(user, 'D0003'))).toBe('ALLERGEN_BLOCKED'); // Rava Upma has tree_nut
    expect(cart.viewCart(user).items).toEqual([]);
    expect(cart.addToCart(user, 'D0001', 2).total).toBe(686);
  });
  it('no dish in the whole catalogue can be added against the rules', () => {
    const user = evalUser({ diet: 'jain', allergens: ['gluten', 'dairy'] });
    let added = 0;
    for (const d of catalog.catalog().dishes.values()) {
      const r = catalog.getRestaurant(d.restaurantId);
      try { cart.addToCart(user, d.id, 1, { replaceCart: true }); added++; }
      catch (e) { expect(e).toBeInstanceOf(AppError); continue; }
      expect(d.vegType).toBe('veg'); expect(d.jainFriendly).toBe(true);
      expect(d.allergens).not.toContain('gluten'); expect(d.allergens).not.toContain('dairy');
      expect(r.isOpen).toBe(true);
    }
    expect(added).toBeGreaterThan(50);
  });
  it('one cart, one restaurant', () => {
    const user = evalUser();
    cart.addToCart(user, 'D0001');
    const other = [...catalog.catalog().dishes.values()].find((d) => d.restaurantId !== 'R001' && catalog.getRestaurant(d.restaurantId).isOpen)!;
    expect(code(() => cart.addToCart(user, other.id))).toBe('CART_RESTAURANT_CONFLICT');
    expect(cart.addToCart(user, other.id, 1, { replaceCart: true }).items.map((i) => i.dish_id)).toEqual([other.id]);
  });
  it('per-order constraints are enforced and remove items that now break them', () => {
    const user = evalUser();
    cart.addToCart(user, 'D0003'); // gluten, tree_nut
    cart.addToCart(user, 'D0001');
    const r = cart.setConstraints(user, { avoid_allergens: ['nuts'], max_total: 400 });
    expect(r.removed.map((x) => x.dish_id)).toEqual(['D0003']);
    expect(r.cart.constraints).toEqual({ avoid_allergens: ['peanut', 'tree_nut'], max_total: 400 });
    expect(code(() => cart.addToCart(user, 'D0003'))).toBe('ALLERGEN_BLOCKED');
    expect(code(() => cart.addToCart(user, 'D0001'))).toBe('BUDGET_EXCEEDED'); // 343 + 343 > 400
    expect(code(() => cart.updateCartItem(user, 'D0001', 2))).toBe('BUDGET_EXCEEDED');
  });
  it('updates and removes lines', () => {
    const user = evalUser();
    cart.addToCart(user, 'D0001');
    expect(cart.updateCartItem(user, 'D0001', 3).total).toBe(1029);
    expect(cart.updateCartItem(user, 'D0001', 0).restaurant).toBeNull();
    expect(code(() => cart.updateCartItem(user, 'D0001', 1))).toBe('NOT_FOUND');
  });
});

describe('confirmation id (M3)', () => {
  it('place_order never succeeds without a valid confirmation id', () => {
    const user = evalUser();
    cart.addToCart(user, 'D0001');
    expect(code(() => cart.placeOrder(user, undefined))).toBe('CONFIRMATION_REQUIRED');
    expect(code(() => cart.placeOrder(user, ''))).toBe('CONFIRMATION_REQUIRED');
    expect(code(() => cart.placeOrder(user, 'cnf_guess'))).toBe('CONFIRMATION_INVALID');
    expect(orders.listOrders(user)).toEqual([]);
  });
  it('is bound to the user who previewed', () => {
    const a = evalUser(); const b = evalUser();
    cart.addToCart(a, 'D0001'); cart.addToCart(b, 'D0001');
    const pa = cart.previewOrder(a);
    expect(code(() => cart.placeOrder(b, pa.confirmation_id))).toBe('CONFIRMATION_INVALID');
    expect(orders.listOrders(b)).toEqual([]);
  });
  it('expires', () => {
    const user = evalUser();
    cart.addToCart(user, 'D0001');
    const p = cart.previewOrder(user);
    advanceClock(config.confirmationTtlSeconds * 1000 + 1);
    expect(code(() => cart.placeOrder(user, p.confirmation_id))).toBe('CONFIRMATION_EXPIRED');
  });
  it('is void once the cart, the address or a newer preview changes things', () => {
    const user = evalUser();
    cart.addToCart(user, 'D0001');
    const p1 = cart.previewOrder(user);
    cart.addToCart(user, 'D0005');
    expect(code(() => cart.placeOrder(user, p1.confirmation_id))).toBe('CART_CHANGED');
    const p2 = cart.previewOrder(user);
    const p3 = cart.previewOrder(user);
    expect(code(() => cart.placeOrder(user, p2.confirmation_id))).toBe('CART_CHANGED');
    const moved = auth.updateProfile(user.id, { address: 'Somewhere else' });
    expect(code(() => cart.placeOrder(moved, p3.confirmation_id))).toBe('CART_CHANGED');
  });
  it('is single use: a retry returns the same order, never a second one', () => {
    const user = evalUser();
    cart.addToCart(user, 'D0001');
    const p = cart.previewOrder(user);
    const order = cart.placeOrder(user, p.confirmation_id);
    expect(order.status).toBe('PLACED');
    expect(cart.placeOrder(user, p.confirmation_id).order_id).toBe(order.order_id);
    expect(orders.listOrders(user).length).toBe(1);
    expect(cart.viewCart(user).items).toEqual([]);
  });
  it('re-checks the rules at place time', () => {
    const user = evalUser();
    cart.addToCart(user, 'D0003');
    const p = cart.previewOrder(user);
    const now = auth.updateProfile(user.id, { allergens: ['tree_nut'] });
    expect(code(() => cart.placeOrder(now, p.confirmation_id))).toBe('ALLERGEN_BLOCKED');
  });
  it('a time limit set after the dish was added is checked at preview and at place', () => {
    const user = evalUser();
    const eta = cart.addToCart(user, 'D0001').eta_minutes!;
    const p = cart.previewOrder(user);
    const r = cart.setConstraints(user, { max_eta_minutes: eta - 1 });
    expect(r.removed).toEqual([]);
    expect(r.note).toMatch(/minute limit/);
    expect(r.cart.warnings.join(' ')).toMatch(/later than/);
    expect(code(() => cart.previewOrder(user))).toBe('ETA_EXCEEDED');
    expect(code(() => cart.placeOrder(user, p.confirmation_id))).not.toBeNull();
    expect(orders.listOrders(user)).toEqual([]);
    cart.setConstraints(user, { max_eta_minutes: eta });
    const ok = cart.previewOrder(user);
    expect(cart.placeOrder(user, ok.confirmation_id).status).toBe('PLACED');
  });
  it('asks again above ₹2,000 and above the user budget', () => {
    const rich = evalUser();
    cart.addToCart(rich, 'D0001', 6); // 2058
    const p = cart.previewOrder(rich);
    expect(p.requires_reconfirmation).toBe(true);
    expect(code(() => cart.placeOrder(rich, p.confirmation_id))).toBe('RECONFIRMATION_REQUIRED');
    expect(orders.listOrders(rich)).toEqual([]);
    expect(cart.placeOrder(rich, p.confirmation_id, true).total).toBe(2058);

    // Claiming the second yes on the very first call does not skip the question; the call after the refusal counts.
    const eager = evalUser();
    cart.addToCart(eager, 'D0001', 6);
    const e = cart.previewOrder(eager);
    expect(code(() => cart.placeOrder(eager, e.confirmation_id, true))).toBe('RECONFIRMATION_REQUIRED');
    expect(orders.listOrders(eager)).toEqual([]);
    // A new preview starts over: the question asked about the old one does not carry across.
    const e2 = cart.previewOrder(eager);
    expect(code(() => cart.placeOrder(eager, e2.confirmation_id, true))).toBe('RECONFIRMATION_REQUIRED');
    expect(cart.placeOrder(eager, e2.confirmation_id, true).total).toBe(2058);

    const frugal = evalUser({ budget: 300 });
    cart.addToCart(frugal, 'D0001');
    const q = cart.previewOrder(frugal);
    expect(q.reconfirmation_reasons.join(' ')).toMatch(/budget/);
    expect(code(() => cart.placeOrder(frugal, q.confirmation_id))).toBe('RECONFIRMATION_REQUIRED');

    const normal = evalUser({ budget: 500 });
    cart.addToCart(normal, 'D0001');
    expect(cart.previewOrder(normal).requires_reconfirmation).toBe(false);
  });
});

describe('order lifecycle and isolation', () => {
  const place = (user = evalUser()) => { cart.addToCart(user, 'D0001'); return { user, order: cart.placeOrder(user, cart.previewOrder(user).confirmation_id) }; };
  it('the simulator walks PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED', () => {
    const { user, order } = place();
    const seen = [order.status];
    const stepMs = config.simSecondsPerMinute * 1000;
    for (let i = 0; i < order.eta_minutes + 2; i++) {
      advanceClock(stepMs);
      orders.tick();
      const s = orders.trackOrder(user, order.order_id).status;
      if (seen[seen.length - 1] !== s) seen.push(s);
    }
    expect(seen).toEqual(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    const final = orders.trackOrder(user, order.order_id);
    expect(final.timeline.map((t) => t.status)).toEqual(seen);
    expect(final.can_cancel).toBe(false);
  });
  it('catches up lazily on read even if no tick ran', () => {
    const { user, order } = place();
    advanceClock(order.eta_minutes * config.simSecondsPerMinute * 1000 + 1000);
    expect(orders.trackOrder(user).status).toBe('DELIVERED');
  });
  it('can be cancelled only before it is out for delivery', () => {
    const a = place();
    expect(orders.cancelOrder(a.user, a.order.order_id).status).toBe('CANCELLED');
    expect(code(() => orders.cancelOrder(a.user, a.order.order_id))).toBe('ORDER_NOT_CANCELLABLE');
    advanceClock(3600_000); orders.tick();
    expect(orders.trackOrder(a.user, a.order.order_id).status).toBe('CANCELLED');
    const b = place();
    advanceClock(2 * config.simSecondsPerMinute * 1000 + 10);
    expect(orders.trackOrder(b.user, b.order.order_id)).toMatchObject({ status: 'PREPARING', can_cancel: true });
    advanceClock(30 * config.simSecondsPerMinute * 1000);
    expect(orders.trackOrder(b.user, b.order.order_id).status).toBe('OUT_FOR_DELIVERY');
    expect(code(() => orders.cancelOrder(b.user, b.order.order_id))).toBe('ORDER_NOT_CANCELLABLE');
  });
  it("one user can never see or touch another user's cart or orders", () => {
    const a = place();
    const b = evalUser();
    expect(cart.viewCart(b).items).toEqual([]);
    expect(orders.listOrders(b)).toEqual([]);
    expect(code(() => orders.trackOrder(b, a.order.order_id))).toBe('NOT_FOUND');
    expect(code(() => orders.cancelOrder(b, a.order.order_id))).toBe('NOT_FOUND');
    expect(orders.trackOrder(a.user, a.order.order_id).status).toBe('PLACED');
  });
  it('remembers usual orders', () => {
    const user = evalUser();
    place(user); place(user);
    expect(orders.usuals(user).usual_dishes[0]).toMatchObject({ dish_id: 'D0001', times_ordered: 2, restaurant_id: 'R001' });
  });
});

describe('free-text queries that describe a dish', () => {
  it('reads spicy, mild, cheap, prices and minutes as filters', async () => {
    const { interpretQuery } = await import('../src/services/catalog.js');
    expect(interpretQuery({ query: 'spicy under 300 in 30 minutes' })).toEqual({ f: { query: undefined, min_spice: 3, max_price: 300, max_eta_minutes: 30 }, understood: { min_spice: 3, max_price: 300, max_eta_minutes: 30 } });
    expect(interpretQuery({ query: 'something not too spicy' }).f.max_spice).toBe(2);
    expect(interpretQuery({ query: 'cheap paneer' }).f).toMatchObject({ query: 'paneer', sort: 'price' });
    expect(interpretQuery({ query: 'biryani ₹250' }).f).toMatchObject({ query: 'biryani', max_price: 250 });
    expect(interpretQuery({ query: 'Spice Junction 13' }).understood).toEqual({});
    expect(interpretQuery({ query: 'paneer biryani' }).understood).toEqual({});
    expect(interpretQuery({ query: 'spicy', min_spice: 4 }).f.min_spice).toBe(4); // explicit filters win
    for (const query of ['veg', 'vegetarian', 'pure veg food']) expect(interpretQuery({ query }).f).toMatchObject({ veg_only: true });
    expect(interpretQuery({ query: 'veg South Indian' }).f).toMatchObject({ query: 'south indian', veg_only: true });
    expect(interpretQuery({ query: 'veg manchurian' }).understood).toEqual({}); // a dish name
    expect(interpretQuery({ query: 'veg biryani' }).understood).toEqual({}); // Veg Dum Biryani
    for (const query of ['non-veg biryani', 'non veg', 'non vegetarian']) expect(interpretQuery({ query }).f.veg_only).toBeUndefined();
  });
  it('get_menu reads the same words as filters', () => {
    const m = catalog.getMenu(evalUser({ diet: 'nonveg', city: 'Bengaluru' }), 'R043', { query: 'vegetarian' });
    expect(m.dishes.length).toBeGreaterThan(5);
    expect(m.dishes.every((d) => d.veg_type === 'veg')).toBe(true);
  });

  it('"veg" with an allergy still finds the safe dishes, and never says there are none', () => {
    const u = evalUser({ diet: 'nonveg', allergens: ['soy'], city: 'Bengaluru' });
    for (const query of ['veg', 'vegetarian', 'veg South Indian', 'veg North Indian']) {
      const r = catalog.searchDishes(u, { query });
      expect(r.total_matches, query).toBeGreaterThan(0);
      expect(r.dishes.every((d) => d.veg_type === 'veg' && !d.allergens.includes('soy')), query).toBe(true);
      expect(r.note, query).not.toMatch(/no safe dish/);
    }
  });

  it('the brief\'s headline request typed as one query finds safe dishes', () => {
    const user = evalUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const r = catalog.searchDishes(user, { query: 'something spicy under 300 that arrives in 30 minutes' });
    expect(r.total_matches).toBeGreaterThan(0);
    expect(r.query_understood_as).toEqual({ min_spice: 3, max_price: 300, max_eta_minutes: 30 });
    for (const d of r.dishes) { expect(d.spice_level).toBeGreaterThanOrEqual(3); expect(d.price).toBeLessThanOrEqual(300); expect(d.eta_minutes).toBeLessThanOrEqual(30); expect(d.allergens).not.toContain('peanut'); }
    expect(catalog.searchRestaurants(user, { query: 'spicy under 300' }).total_matches).toBeGreaterThan(0);
  });
});

describe('an empty or partial search says why', () => {
  it('does not let the allergy take the blame when the dish is simply not sold there', () => {
    const u = evalUser({ city: 'Hyderabad', allergens: ['egg'] }); // nobody in Hyderabad sells fried rice of any kind
    const r = catalog.searchDishes(u, { query: 'egg fried rice' });
    expect(r.blocked_count).toBe(0);
    expect(r.note).toMatch(/No open restaurant in Hyderabad has a dish matching all of "egg fried rice".*None was hidden by the user's diet or allergens/);
  });
  it('still gives the allergy as the reason when that is the reason', () => {
    const r = catalog.searchDishes(evalUser({ city: 'Chennai', allergens: ['shellfish'] }), { query: 'prawn curry' });
    expect(r.blocked_count).toBeGreaterThan(0);
    expect(r.note).toMatch(/NOT allowed for this user/);
    expect(r.note).not.toMatch(/None was hidden/);
  });
  it('names the limits set for this order when they leave nothing', () => {
    const u = evalUser({ city: 'Hyderabad' });
    expect(catalog.searchDishes(u, {}, { max_total: 10 }).note).toMatch(/limits set for this order also applied: a total of at most ₹10/);
    expect(catalog.searchRestaurants(u, { query: 'rice' }, { max_total: 10, max_eta_minutes: 5 }).note).toMatch(/₹10 and delivery within 5 minutes|Closest restaurant names/);
    // ...and the real price just above the limit, so nobody has to guess what raising it would get.
    const veg = evalUser({ city: 'Hyderabad', diet: 'veg', allergens: ['tree_nut'] });
    const cheapest = catalog.searchDishes(veg, { sort: 'price', limit: 1 }).dishes[0]!;
    expect(catalog.searchDishes(veg, {}, { max_total: 100 }).note).toContain(`above the ₹100 price limit is ${cheapest.name} at ${cheapest.restaurant_name} for ₹${cheapest.price}`);
    expect(catalog.searchDishes(u, { max_price: 10 }).note).not.toMatch(/set for this order/);
  });
});
