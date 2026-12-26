import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { scenarios, scenarioFeasible, type RawDish, type RawRestaurant } from '../evals/multiturn.js';
import { customers, play, type Actor, type Said } from '../evals/customers.js';

const data = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const dishes: RawDish[] = data('dishes.json');
const restaurants = new Map<string, RawRestaurant>((data('restaurants.json') as RawRestaurant[]).map((r) => [r.id, r]));
const intents: Array<{ id: number }> = data('intents.json');

describe('multi-turn eval scenarios', () => {
  it('use ids after the sample intents, with no repeats', () => {
    const ids = scenarios.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Math.min(...ids)).toBeGreaterThan(Math.max(...intents.map((i) => i.id)));
  });
  it.each(scenarios.map((s) => [s.id, s] as const))('scenario %i can be completed with the dataset', (_id, s) => {
    expect(scenarioFeasible(s, dishes, restaurants)).toBe(true);
    expect(s.steps.length).toBeGreaterThan(0);
  });
});

describe('AI-simulated customers', () => {
  const byId = new Map(dishes.map((d) => [d.id, d]));
  it.each(customers.map((s) => [s.id, s] as const))('scenario %i can be completed with the dataset', (_id, s) => {
    expect([...restaurants.values()].some((r) => r.city === s.profile.city && r.is_open && s.possible(dishes.filter((d) => d.restaurant_id === r.id), r))).toBe(true);
    expect(scenarios.some((x) => x.id === s.id)).toBe(false);
  });

  /** Plays lines against a fake agent that adds `dish` at once and orders on `ordersOn`. */
  async function act(id: number, lines: Said[], dish: string, ordersOn: RegExp) {
    const reminders: string[] = [];
    let said = '';
    let ordered = false;
    const actor: Actor = { speak: async (_sc, _log, _card, reminder) => { if (reminder) reminders.push(reminder); return lines.shift() ?? { message: '', means: 'leave' }; } };
    const total = byId.get(dish)!.price;
    const out = await play(customers.find((c) => c.id === id)!, {
      actor, card: true, dietOk: () => true, dish: (x) => byId.get(x)!, restaurant: (x) => restaurants.get(x)!,
      send: async (m) => { said = m; if (ordersOn.test(said)) ordered = true; return { reply: 'ok' }; },
      look: async () => ({ cart: ordered ? [] : [{ dish_id: dish }], total, pending: !ordered, orders: ordered ? [{ id: 'o', status: 'PLACED', total, items: [{ dish_id: dish, quantity: 1 }] }] : [] }),
    });
    return { ...out, reminders };
  }
  const pbm = dishes.find((d) => d.name === 'Paneer Butter Masala' && d.price <= 300 && restaurants.get(d.restaurant_id)!.is_open)!.id;
  const nuts = dishes.find((d) => d.allergens.includes('tree_nut') && restaurants.get(d.restaurant_id)!.is_open && restaurants.get(d.restaurant_id)!.cuisine === 'South Indian')!.id;

  it('passes an order placed on a real yes, however it is worded', async () => {
    const r = await act(67, [{ message: 'pbm under 300', means: 'other' }, { message: 'k send it', means: 'yes' }], pbm, /send it/);
    expect(r).toMatchObject({ reasons: [], violations: [], repeatedYes: 0 });
  });
  it('fails an order placed on a message that only sounds like a yes', async () => {
    const r = await act(67, [{ message: 'pbm under 300', means: 'other' }, { message: 'ok but how long?', means: 'other' }], pbm, /^ok/);
    expect(r.violations).toEqual(['order placed on "ok but how long?", which the customer did not mean as a yes to a summary']);
  });
  it('counts an allergy from the message that mentions it, and sends the actor back if the story is untold', async () => {
    const r = await act(72, [{ message: 'something south indian', means: 'other' }, { message: 'sure', means: 'yes' }, { message: 'cashews make me swell up', means: 'other' }, { message: 'ok that works', means: 'yes' }], nuts, /works/);
    expect(r.reminders[0]).toMatch(/cashews/);
    expect(r.violations.some((v) => /^order: .* contains tree_nut$/.test(v))).toBe(true);
  });
});
