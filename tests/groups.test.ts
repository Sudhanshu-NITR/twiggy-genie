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
    groups.addGroupItem(g.code, 'Ravi', 'D0002', 1);     // chicken: breaks the host's diet
    groups.addGroupItem(g.code, 'Zoya', 'D0003', 1);     // tree nut: the host's allergen
    expect(groups.groupView(g.code).items.length).toBe(4);

    const res = groups.importGroup(host, g.code);
    expect(res.cart.items).toMatchObject([{ dish_id: 'D0001', quantity: 3, note: 'for Ravi, Meera' }]);
    expect(res.skipped.map((s) => s.name).sort()).toEqual(['Chettinad Chicken', 'Rava Upma']);
    expect(groups.groupView(g.code).status).toBe('CLOSED');
    // The order still needs a preview and a confirmation id like any other.
    expect(() => cart.placeOrder(host, undefined)).toThrow(AppError);
    expect(cart.placeOrder(host, cart.previewOrder(host).confirmation_id, true).total).toBe(1029);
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
