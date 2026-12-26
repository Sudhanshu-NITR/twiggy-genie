import { describe, expect, it } from 'vitest';
import { AppError } from '../src/domain/errors.js';
import * as cart from '../src/services/cart.js';
import { getDish } from '../src/services/catalog.js';
import * as groups from '../src/services/groups.js';
import { evalUser, freshDb } from './helpers.js';

freshDb();

const known = new Map<string, ReturnType<typeof friend>>();
/** Adds a dish as `name`, who eats everything, joining first if needed. */
function add(code: string, name: string, dishId: string, qty: number) {
  const id = `${code}/${name}`;
  if (!known.has(id)) known.set(id, friend(code, name));
  return known.get(id)!.add(dishId, qty);
}
const keyOf = (code: string, name: string) => known.get(`${code}/${name}`)?.key;

/** A friend who has answered the three questions; `add` picks dishes as them. */
function friend(code: string, name: string, food: { diet?: string; allergens?: string[] } = {}) {
  const { guest_key: key } = groups.joinGroup(code, { name, diet: food.diet ?? 'nonveg', allergens: food.allergens ?? [] });
  return { key, add: (dishId: string, qty = 1) => groups.addGroupItem(code, key, dishId, qty) };
}

describe('group orders', () => {
  it('friends add dishes by link and the host imports them through the normal guardrails', () => {
    const host = evalUser({ diet: 'veg', allergens: ['tree_nut'] });
    const g = groups.createGroup(host, 'R001');
    add(g.code, 'Ravi', 'D0001', 2);     // veg, safe
    add(g.code, 'Meera', 'D0001', 1);
    expect(groups.groupView(g.code).items.length).toBe(2);
    const res = groups.importGroup(host, g.code);
    expect(res.cart.items).toMatchObject([{ dish_id: 'D0001', quantity: 3, note: 'for Ravi, Meera' }]);
    expect(res.skipped).toEqual([]);
    expect(groups.groupView(g.code).status).toBe('CLOSED');
    // The order still needs a preview and a confirmation id like any other.
    expect(() => cart.placeOrder(host, undefined)).toThrow(AppError);
    expect(cart.placeOrder(host, cart.previewOrder(host).confirmation_id).total).toBe(1029);
  });

  it("friends can add any dish; dishes outside the host's rules are marked on the menu and the shared cart", () => {
    const host = evalUser({ diet: 'veg', allergens: ['tree_nut'] });
    const g = groups.createGroup(host, 'R001');
    const view = groups.groupView(g.code, { withMenu: true });
    expect(view.host_rules).toBe('vegetarian, no tree nut');
    const menu = new Map(view.menu!.map((d) => [d.id, d]));
    expect(menu.get('D0001')!.outside_rules).toBeUndefined();
    expect(menu.get('D0002')!.outside_rules).toBe('not vegetarian'); // chicken
    expect(menu.get('D0003')!.outside_rules).toBe('contains tree nut');
    add(g.code, 'Ravi', 'D0002', 1);
    add(g.code, 'Zoya', 'D0001', 1);
    const after = groups.groupView(g.code);
    expect(after.items.find((i) => i.dish_id === 'D0002')).toMatchObject({ guest_name: 'Ravi', outside_rules: 'not vegetarian' });
    expect(after.total).toBe(after.items.reduce((s, i) => s + i.line_total, 0));
  });

  it("leaves a dish outside the host's rules out of the cart unless the host includes it", () => {
    const host = evalUser({ diet: 'veg' });
    const g = groups.createGroup(host, 'R001');
    add(g.code, 'Ravi', 'D0002', 1);
    add(g.code, 'Zoya', 'D0001', 1);
    const res = groups.importGroup(host, g.code);
    expect(res.cart.items.map((i) => i.dish_id)).toEqual(['D0001']);
    expect(res.skipped).toMatchObject([{ name: 'Chettinad Chicken', for: 'Ravi', reason: expect.stringMatching(/not vegetarian/) }]);
  });

  it("includes it when the host says so, as the friend's line, and the order still goes through preview and confirm", () => {
    const host = evalUser({ diet: 'veg', budget: 2000 });
    const g = groups.createGroup(host, 'R001');
    add(g.code, 'Ravi', 'D0002', 1);
    add(g.code, 'Zoya', 'D0001', 1);
    const res = groups.importGroup(host, g.code, { includeOutsideRules: true });
    expect(res.skipped).toEqual([]);
    expect(res.cart.items.find((i) => i.dish_id === 'D0002')).toMatchObject({ for_guest: 'Ravi', note: 'for Ravi' });
    expect(res.cart.items.find((i) => i.dish_id === 'D0001')!.for_guest).toBeNull();
    // The host's own rules still hold for the host: more of it, or the same dish added directly, is refused.
    expect(() => cart.addToCart(host, 'D0002', 1)).toThrow(/vegetarian/i);
    expect(() => cart.updateCartItem(host, 'D0002', 2)).toThrow(/group order/);
    // Changing the order's rules does not drop the friend's line.
    cart.setConstraints(host, { avoid_allergens: ['peanut'] });
    expect(cart.viewCart(host).items.some((i) => i.dish_id === 'D0002')).toBe(true);
    expect(() => cart.placeOrder(host, undefined)).toThrow(AppError);
    const order = cart.placeOrder(host, cart.previewOrder(host).confirmation_id);
    expect(order.items.map((i) => i.dish_id).sort()).toEqual(['D0001', 'D0002']);
  });

  it('the flag only affects dishes outside the rules; a closed restaurant or a budget still stops a line', () => {
    const host = evalUser({ diet: 'veg' });
    cart.setConstraints(host, { max_total: 100 });
    const g = groups.createGroup(host, 'R001');
    add(g.code, 'Ravi', 'D0002', 1);
    const res = groups.importGroup(host, g.code, { includeOutsideRules: true });
    expect(res.cart.items).toEqual([]);
    expect(res.skipped[0]!.reason).toMatch(/limit/);
  });

  it("warns the host about their order limit instead of only dropping a friend's dish, and raises it if the host says so", () => {
    // The case from manual testing: a ₹400 limit, ₹228 already in the cart, a friend adds another ₹228 dish.
    const setup = () => {
      const host = evalUser({ diet: 'veg', allergens: ['peanut'], city: 'Pune' });
      cart.setConstraints(host, { max_total: 400 });
      cart.addToCart(host, 'D0270', 1);
      const g = groups.createGroup(host, 'R011');
      add(g.code, 'Sudhanshu', 'D0251', 1);
      return { host, g };
    };
    const a = setup();
    expect(groups.listGroups(a.host)[0]).toMatchObject({ order_limit: 400 });
    expect(groups.groupView(a.g.code, { withMenu: true })).not.toHaveProperty('order_limit'); // friends don't see it
    const kept = groups.importGroup(a.host, a.g.code);
    expect(kept.cart.items.map((i) => i.dish_id)).toEqual(['D0270']);
    expect(kept.skipped[0]!.reason).toBe('Adding 1 × Veg Manchurian would make the total ₹456, above the ₹400 limit you set for this order.');
    const b = setup();
    const raised = groups.importGroup(b.host, b.g.code, { raiseLimit: true });
    expect(raised.skipped).toEqual([]);
    expect(raised.cart.items.map((i) => i.dish_id).sort()).toEqual(['D0251', 'D0270']);
    expect(raised.cart.constraints.max_total).toBe(456);
  });

  it('validates guests and keeps the import host-only', () => {
    const host = evalUser();
    const stranger = evalUser();
    const g = groups.createGroup(host, 'R001');
    expect(() => groups.joinGroup(g.code, { name: ' ', diet: 'veg', allergens: [] })).toThrow(/name/);
    const a = friend(g.code, 'A');
    expect(() => a.add('D0030')).toThrow(/menu/); // dish from another restaurant
    expect(() => a.add('D0001', 99)).toThrow(/Quantity/);
    expect(() => groups.addGroupItem('NOPE', a.key, 'D0001', 1)).toThrow(/not valid/);
    a.add('D0001');
    expect(() => groups.importGroup(stranger, g.code)).toThrow(/not valid/);
    expect(cart.viewCart(stranger).items).toEqual([]);
  });

  it('a friend can leave before the host orders: all their dishes come out, nobody else\'s', () => {
    const host = evalUser();
    const g = groups.createGroup(host, 'R001');
    add(g.code, 'Ravi', 'D0001', 2);
    add(g.code, 'Ravi', 'D0002', 1);
    add(g.code, 'Meera', 'D0001', 1);
    const after = groups.leaveGroup(g.code, keyOf(g.code, 'Ravi'));
    expect(after.items.map((i) => i.guest_name)).toEqual(['Meera']);
    // The answers went with the dishes, so the old key no longer works; Ravi can join again while the group is open.
    expect(() => add(g.code, 'Ravi', 'D0001', 1)).toThrow(/what you eat/);
    expect(friend(g.code, 'Ravi').add('D0001').items.length).toBe(2);
  });

  it('the host can cancel before ordering: the link stops taking dishes and the host\'s cart is untouched', () => {
    const host = evalUser({ name: 'Priya Sharma' });
    const stranger = evalUser();
    cart.addToCart(host, 'D0001', 1);
    const g = groups.createGroup(host, 'R001');
    add(g.code, 'Ravi', 'D0002', 1);
    expect(() => groups.cancelGroup(stranger, g.code)).toThrow(/not valid/);
    expect(groups.cancelGroup(host, g.code).status).toBe('CANCELLED');
    expect(groups.cancelGroup(host, g.code).status).toBe('CANCELLED'); // twice is fine
    expect(groups.groupView(g.code).status).toBe('CANCELLED');
    expect(groups.listGroups(host)).toEqual([]);
    expect(() => add(g.code, 'Meera', 'D0001', 1)).toThrow(/cancelled this group order/);
    expect(() => groups.leaveGroup(g.code, keyOf(g.code, 'Ravi'))).toThrow(/cancelled/);
    expect(() => groups.importGroup(host, g.code)).toThrow(/cancelled/);
    expect(cart.viewCart(host).items.map((i) => i.dish_id)).toEqual(['D0001']);
  });

  it('a group already in the cart cannot be cancelled or imported again', () => {
    const host = evalUser();
    const g = groups.createGroup(host, 'R001');
    add(g.code, 'Ravi', 'D0001', 1);
    groups.importGroup(host, g.code);
    expect(() => groups.importGroup(host, g.code)).toThrow(/already in your cart/);
    expect(() => groups.cancelGroup(host, g.code)).toThrow(/already in your cart/);
    expect(() => add(g.code, 'Meera', 'D0001', 1)).toThrow(/already closed/);
    expect(cart.viewCart(host).items[0]!.quantity).toBe(1);
  });
});

describe("each friend's own diet and allergies", () => {
  it('asks before the first dish: name, diet and allergies all need an answer', () => {
    const g = groups.createGroup(evalUser(), 'R001');
    expect(() => groups.addGroupItem(g.code, undefined, 'D0001', 1)).toThrow(/what you eat/);
    expect(() => groups.addGroupItem(g.code, 'made-up-key', 'D0001', 1)).toThrow(/what you eat/);
    expect(() => groups.joinGroup(g.code, { name: 'Ravi', allergens: [] })).toThrow(/how you eat/);
    expect(() => groups.joinGroup(g.code, { name: 'Ravi', diet: 'veg' })).toThrow(/allergies/); // not saying is not "none"
    expect(groups.groupView(g.code).items).toEqual([]);
  });

  it("refuses a dish that breaks the friend's own rules, even when it fits the host's", () => {
    const g = groups.createGroup(evalUser({ diet: 'nonveg' }), 'R001');
    const ravi = friend(g.code, 'Ravi', { diet: 'veg', allergens: ['nuts'] });
    expect(() => ravi.add('D0002')).toThrow("Chettinad Chicken is non-vegetarian; your diet is vegetarian.");
    expect(() => ravi.add('D0003')).toThrow(/contains tree nut, which you must avoid/);
    expect(ravi.add('D0001').items.length).toBe(1);
    const menu = new Map(groups.groupView(g.code, { withMenu: true, guestKey: ravi.key }).menu!.map((d) => [d.id, d]));
    expect(menu.get('D0002')!.not_for_you).toBe('not vegetarian');
    expect(menu.get('D0003')!.not_for_you).toBe('contains tree nut');
    expect(menu.get('D0001')!.not_for_you).toBeUndefined();
  });

  it("the host's approval lifts the host's rules for a dish, never the friend's", () => {
    const host = evalUser({ diet: 'veg', budget: 5000 });
    const g = groups.createGroup(host, 'R001');
    friend(g.code, 'Ravi', { allergens: ['peanut'] }).add('D0002');
    const res = groups.importGroup(host, g.code, { includeOutsideRules: true });
    expect(res.cart.items).toMatchObject([{ dish_id: 'D0002', for_guest: 'Ravi' }]);
    // The restaurant corrects the dish's allergens after the import: the friend's rule still stops the order.
    const preview = cart.previewOrder(host);
    const dish = getDish('D0002');
    const before = dish.allergens;
    dish.allergens = [...before, 'peanut'];
    try {
      expect(() => cart.placeOrder(host, preview.confirmation_id)).toThrow('Chettinad Chicken contains peanut, which Ravi must avoid.');
      expect(() => cart.previewOrder(host)).toThrow(/Ravi must avoid/);
    } finally { dish.allergens = before; }
  });

  it('a dish that stopped fitting its friend before the import is left out, and only for them', () => {
    const host = evalUser({ diet: 'nonveg' });
    const g = groups.createGroup(host, 'R001');
    friend(g.code, 'Ravi', { allergens: ['peanut'] }).add('D0001');
    friend(g.code, 'Meera').add('D0001', 2);
    const dish = getDish('D0001');
    const before = dish.allergens;
    dish.allergens = [...before, 'peanut'];
    try {
      const res = groups.importGroup(host, g.code, { includeOutsideRules: true });
      expect(res.cart.items).toMatchObject([{ dish_id: 'D0001', quantity: 2, note: 'for Meera' }]);
      expect(res.skipped).toMatchObject([{ for: 'Ravi', reason: "Left out: contains peanut, and Ravi can't have that." }]);
    } finally { dish.allergens = before; }
  });

  it('changing the answers takes out picks that no longer fit, and a name belongs to whoever joined with it', () => {
    const g = groups.createGroup(evalUser(), 'R001');
    const ravi = friend(g.code, 'Ravi');
    ravi.add('D0001'); ravi.add('D0002');
    expect(() => groups.joinGroup(g.code, { name: 'ravi', diet: 'nonveg', allergens: [] })).toThrow(/already in this group order/);
    const changed = groups.joinGroup(g.code, { name: 'Ravi K', diet: 'veg', allergens: ['peanut'] }, ravi.key);
    expect(changed.guest_key).toBe(ravi.key);
    expect(changed.removed).toEqual([{ name: 'Chettinad Chicken', reason: 'not vegetarian' }]);
    expect(changed.group.items).toMatchObject([{ dish_id: 'D0001', guest_name: 'Ravi K' }]);
    expect(changed.group.you).toEqual({ name: 'Ravi K', diet: 'veg', allergens: ['peanut'] });
    // Another friend cannot take Ravi's dish out.
    const meera = friend(g.code, 'Meera');
    groups.removeGroupItem(g.code, meera.key, changed.group.items[0]!.id);
    expect(groups.groupView(g.code).items.length).toBe(1);
  });

  it("only the host sees a friend's diet and allergies, not the other friends", () => {
    const host = evalUser();
    const g = groups.createGroup(host, 'R001');
    const ravi = friend(g.code, 'Ravi', { diet: 'jain', allergens: ['peanut'] });
    const meera = friend(g.code, 'Meera');
    expect(groups.listGroups(host)[0]!.guests).toEqual([{ name: 'Ravi', rules: 'Jain, no peanut' }, { name: 'Meera', rules: '' }]);
    for (const guestKey of [undefined, meera.key]) expect(JSON.stringify(groups.groupView(g.code, { guestKey }))).not.toMatch(/peanut|jain/i);
    expect(groups.groupView(g.code, { guestKey: ravi.key }).you?.allergens).toEqual(['peanut']);
  });
});
