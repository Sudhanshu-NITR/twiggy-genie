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

  it("friends only see and add dishes that fit the host's food rules", () => {
    const host = evalUser({ diet: 'veg', allergens: ['tree_nut'] });
    const g = groups.createGroup(host, 'R001');
    const view = groups.groupView(g.code, { withMenu: true });
    expect(view.host_rules).toBe('vegetarian, no tree nut');
    expect(view.menu!.map((d) => d.id)).toContain('D0001');
    expect(view.menu!.map((d) => d.id)).not.toContain('D0002'); // chicken
    expect(view.menu!.map((d) => d.id)).not.toContain('D0003'); // tree nut
    expect(view.hidden_count).toBeGreaterThanOrEqual(2);
    expect(() => groups.addGroupItem(g.code, 'Ravi', 'D0002', 1)).toThrow(/can't go in .*order: it's not vegetarian/);
    expect(() => groups.addGroupItem(g.code, 'Zoya', 'D0003', 1)).toThrow(/it contains tree nut/);
    expect(groups.groupView(g.code).items).toEqual([]);
  });

  it("marks dishes that stopped fitting after the host's rules changed, and leaves them out of the total and the cart", () => {
    const host = evalUser({ diet: 'nonveg' });
    const g = groups.createGroup(host, 'R001');
    groups.addGroupItem(g.code, 'Ravi', 'D0001', 1);
    groups.addGroupItem(g.code, 'Ravi', 'D0002', 1);     // chicken, fine for a non-veg host
    cart.setConstraints(host, { diet: 'veg' });          // "I'm vegetarian today"
    const view = groups.groupView(g.code);
    expect(view.items.find((i) => i.dish_id === 'D0002')).toMatchObject({ blocked: 'not vegetarian' });
    expect(view.items.find((i) => i.dish_id === 'D0001')!.blocked).toBeUndefined();
    expect(view.total).toBe(view.items.find((i) => i.dish_id === 'D0001')!.line_total);
    expect(groups.importGroup(host, g.code).skipped.map((s) => s.name)).toEqual(['Chettinad Chicken']);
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
});
