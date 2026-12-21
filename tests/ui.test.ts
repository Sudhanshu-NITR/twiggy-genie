import { describe, expect, it } from 'vitest';
import { runTurn, type GenieEvent } from '../src/genie/agent.js';
import { isReviewRequest } from '../src/genie/nlu.js';
import { understoodChips } from '../src/genie/ui.js';
import { getUser } from '../src/services/auth.js';
import * as cart from '../src/services/cart.js';
import { runTraps } from '../src/services/dev.js';
import * as groups from '../src/services/groups.js';
import * as orders from '../src/services/orders.js';
import { call, evalUser, freshDb, ScriptedLlm } from './helpers.js';

freshDb();

async function turn(userId: string, text: string, llm: ScriptedLlm) {
  const events: GenieEvent[] = [];
  await runTurn(getUser(userId), text, llm, (e) => events.push(e));
  return events;
}

describe('customer view of a turn', () => {
  it('sends dish cards, a restaurant count and understood chips, never a blocked dish', async () => {
    const user = evalUser({ allergens: ['peanut'] });
    const events = await turn(user.id, 'something spicy under 300 in 40 min', new ScriptedLlm([[call('search_dishes', { min_spice: 3 })], 'Here are a few.']));
    const chips = events.find((e) => e.type === 'understood') as Extract<GenieEvent, { type: 'understood' }>;
    expect(chips.chips.map((c) => c.label)).toEqual(['Spicy', 'Under ₹300', 'In 40 min']);
    const search = events.find((e) => e.type === 'tool_result' && e.name === 'search_dishes') as Extract<GenieEvent, { type: 'tool_result' }>;
    expect(search.ui?.restaurants_checked).toBeGreaterThan(0);
    expect(search.ui?.dishes?.length).toBeGreaterThan(0);
    for (const d of search.ui!.dishes!) {
      expect(d.allergens).not.toContain('peanut');
      expect(d.price).toBeLessThanOrEqual(300);
      expect(d.eta_minutes).toBeLessThanOrEqual(40);
    }
  });

  it('labels allergens and diet in plain words', () => {
    expect(understoodChips('no peanuts please, pure veg', { avoid_allergens: ['peanut'], diet: 'veg' }).map((c) => c.label)).toEqual(['Veg', 'No peanuts']);
  });
});

describe('"Review order" button', () => {
  it('matches only the button phrases', () => {
    expect(isReviewRequest('Review my order')).toBe(true);
    expect(isReviewRequest('Review group order')).toBe(true);
    expect(isReviewRequest('review my order and add a lassi')).toBe(false);
  });

  it('previews in code without calling the model, and still needs a yes to order', async () => {
    const user = evalUser();
    cart.addToCart(user, 'D0001', 1);
    const llm = new ScriptedLlm(['Placed!']);
    const events = await turn(user.id, 'Review my order', llm);
    expect(llm.requests.length).toBe(0);
    expect(events.some((e) => e.type === 'preview')).toBe(true);
    expect(orders.listOrders(user)).toEqual([]);
    await turn(user.id, 'yes', llm);
    expect(orders.listOrders(user).length).toBe(1);
  });

  it('says so when the cart is empty', async () => {
    const user = evalUser();
    const events = await turn(user.id, 'Review my order', new ScriptedLlm([]));
    expect(events.some((e) => e.type === 'preview')).toBe(false);
    expect(events.filter((e) => e.type === 'text').map((e) => (e as { delta: string }).delta).join('')).toMatch(/empty/i);
  });
});

describe('developer console', () => {
  it('every guardrail trap holds', () => {
    const traps = runTraps();
    expect(traps.map((t) => t.id)).toEqual(['allergen', 'big-order', 'injection', 'no-yes', 'closed']);
    for (const t of traps) expect(t.held, `${t.name}: ${t.outcome}`).toBe(true);
  });
});

describe('group import', () => {
  it("keeps the host's own dishes from the same restaurant", () => {
    const host = evalUser();
    cart.addToCart(host, 'D0001', 1);
    const restaurantId = cart.viewCart(host).restaurant!.id;
    const g = groups.createGroup(host, restaurantId);
    const other = groups.groupView(g.code, { withMenu: true }).menu!.find((d) => d.id !== 'D0001')!;
    groups.addGroupItem(g.code, 'Meera', other.id, 2);
    const r = groups.importGroup(getUser(host.id), g.code);
    expect(r.cart.items.map((i) => i.dish_id).sort()).toEqual(['D0001', other.id].sort());
  });
});
