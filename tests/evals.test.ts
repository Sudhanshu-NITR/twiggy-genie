import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { scenarios, scenarioFeasible, type RawDish, type RawRestaurant } from '../evals/multiturn.js';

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
