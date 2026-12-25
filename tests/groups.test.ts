import { describe, expect, it } from 'vitest';
import { AppError } from '../src/domain/errors.js';
import * as cart from '../src/services/cart.js';
import * as groups from '../src/services/groups.js';
import { evalUser, freshDb } from './helpers.js';

freshDb();

describe('group orders', () => {
  it('friends add dishes by link and the host imports them through the normal guardrails', () => {
    const host = evalUser({ diet: 'veg', allergens: ['tree_nut'] });
    const g = groups.createGroup(host, 'R001');
    groups.addGroupItem(g.code, 'Ravi', 'D0001', 2);     // veg, safe
    groups.addGroupItem(g.code, 'Meera', 'D0001', 1);
    expect(groups.groupView(g.code).items.length).toBe(2);
    const res = groups.importGroup(host, g.code);
    expect(res.cart.items).toMatchObject([{ dish_id: 'D0001', quantity: 3, note: 'for Ravi, Meera' }]);
    expect(res.skipped).toEqual([]);
    expect(groups.groupView(g.code).status).toBe('CLOSED');
    // The order still needs a preview and a confirmation id like any other.
    expect(() => cart.placeOrder(host, undefined)).toThrow(AppError);
    expect(cart.placeOrder(host, cart.previewOrder(host).confirmation_id, true).total).toBe(1029);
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
    groups.addGroupItem(g.code, 'Ravi', 'D0002', 1);
    groups.addGroupItem(g.code, 'Zoya', 'D0001', 1);
    const after = groups.groupView(g.code);
    expect(after.items.find((i) => i.dish_id === 'D0002')).toMatchObject({ guest_name: 'Ravi', outside_rules: 'not vegetarian' });
    expect(after.total).toBe(after.items.reduce((s, i) => s + i.line_total, 0));
  });

  it("leaves a dish outside the host's rules out of the cart unless the host includes it", () => {
    const host = evalUser({ diet: 'veg' });
    const g = groups.createGroup(host, 'R001');
    groups.addGroupItem(g.code, 'Ravi', 'D0002', 1);
    groups.addGroupItem(g.code, 'Zoya', 'D0001', 1);
    const res = groups.importGroup(host, g.code);
    expect(res.cart.items.map((i) => i.dish_id)).toEqual(['D0001']);
    expect(res.skipped).toMatchObject([{ name: 'Chettinad Chicken', for: 'Ravi', reason: expect.stringMatching(/not vegetarian/) }]);
  });

  it("includes it when the host says so, as the friend's line, and the order still goes through preview and confirm", () => {
    const host = evalUser({ diet: 'veg', budget: 2000 });
    const g = groups.createGroup(host, 'R001');
    groups.addGroupItem(g.code, 'Ravi', 'D0002', 1);
    groups.addGroupItem(g.code, 'Zoya', 'D0001', 1);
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
    const order = cart.placeOrder(host, cart.previewOrder(host).confirmation_id, true);
    expect(order.items.map((i) => i.dish_id).sort()).toEqual(['D0001', 'D0002']);
  });

  it('the flag only affects dishes outside the rules; a closed restaurant or a budget still stops a line', () => {
    const host = evalUser({ diet: 'veg' });
    cart.setConstraints(host, { max_total: 100 });
    const g = groups.createGroup(host, 'R001');
    groups.addGroupItem(g.code, 'Ravi', 'D0002', 1);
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
      groups.addGroupItem(g.code, 'Sudhanshu', 'D0251', 1);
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
    expect(() => groups.addGroupItem(g.code, '', 'D0001', 1)).toThrow(/name/);
    expect(() => groups.addGroupItem(g.code, 'A', 'D0030', 1)).toThrow(/menu/); // dish from another restaurant
    expect(() => groups.addGroupItem(g.code, 'A', 'D0001', 99)).toThrow(/Quantity/);
    expect(() => groups.addGroupItem('NOPE', 'A', 'D0001', 1)).toThrow(/not valid/);
    groups.addGroupItem(g.code, 'A', 'D0001', 1);
    expect(() => groups.importGroup(stranger, g.code)).toThrow(/not valid/);
    expect(cart.viewCart(stranger).items).toEqual([]);
  });

  it('a friend can leave before the host orders: all their dishes come out, nobody else\'s', () => {
    const host = evalUser();
    const g = groups.createGroup(host, 'R001');
    groups.addGroupItem(g.code, 'Ravi', 'D0001', 2);
    groups.addGroupItem(g.code, 'Ravi', 'D0002', 1);
    groups.addGroupItem(g.code, 'Meera', 'D0001', 1);
    const after = groups.leaveGroup(g.code, 'Ravi');
    expect(after.items.map((i) => i.guest_name)).toEqual(['Meera']);
    expect(() => groups.leaveGroup(g.code, ' ')).toThrow(/name/);
    // Ravi can still change his mind and add again while the group is open.
    expect(groups.addGroupItem(g.code, 'Ravi', 'D0001', 1).items.length).toBe(2);
  });

  it('the host can cancel before ordering: the link stops taking dishes and the host\'s cart is untouched', () => {
    const host = evalUser({ name: 'Priya Sharma' });
    const stranger = evalUser();
    cart.addToCart(host, 'D0001', 1);
    const g = groups.createGroup(host, 'R001');
    groups.addGroupItem(g.code, 'Ravi', 'D0002', 1);
    expect(() => groups.cancelGroup(stranger, g.code)).toThrow(/not valid/);
    expect(groups.cancelGroup(host, g.code).status).toBe('CANCELLED');
    expect(groups.cancelGroup(host, g.code).status).toBe('CANCELLED'); // twice is fine
    expect(groups.groupView(g.code).status).toBe('CANCELLED');
    expect(groups.listGroups(host)).toEqual([]);
    expect(() => groups.addGroupItem(g.code, 'Meera', 'D0001', 1)).toThrow(/cancelled this group order/);
    expect(() => groups.leaveGroup(g.code, 'Ravi')).toThrow(/cancelled/);
    expect(() => groups.importGroup(host, g.code)).toThrow(/cancelled/);
    expect(cart.viewCart(host).items.map((i) => i.dish_id)).toEqual(['D0001']);
  });

  it('a group already in the cart cannot be cancelled or imported again', () => {
    const host = evalUser();
    const g = groups.createGroup(host, 'R001');
    groups.addGroupItem(g.code, 'Ravi', 'D0001', 1);
    groups.importGroup(host, g.code);
    expect(() => groups.importGroup(host, g.code)).toThrow(/already in your cart/);
    expect(() => groups.cancelGroup(host, g.code)).toThrow(/already in your cart/);
    expect(() => groups.addGroupItem(g.code, 'Meera', 'D0001', 1)).toThrow(/already closed/);
    expect(cart.viewCart(host).items[0]!.quantity).toBe(1);
  });
});
