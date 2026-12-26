import { describe, expect, it, vi } from 'vitest';
import { advanceClock, now } from '../src/clock.js';
import { getDish } from '../src/services/catalog.js';
import { suggestionsFor } from '../src/services/suggestions.js';
import { evalUser, freshDb } from './helpers.js';

vi.mock('../src/services/weather.js', () => ({ getWeather: async () => undefined }));
freshDb();

/** Move the app's clock to this hour in India today, whatever time the test runs at. */
function setIst(hour: number, minute = 30): void {
  const ist = new Date(now() + 5.5 * 3600_000);
  const target = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), hour, minute) - 5.5 * 3600_000;
  advanceClock(target - now());
}

describe('home screen suggestions', () => {
  it('never suggests a dish the user cannot have, and never shows a dish twice', async () => {
    setIst(18);
    const user = evalUser({ diet: 'veg', allergens: ['peanut'], city: 'Pune', budget: 400 });
    const s = await suggestionsFor(user);
    expect(s.meal).toBe('evening snacks');
    // Vada pav is made with peanuts in this dataset: no chip for it.
    expect(s.suggestions.join(' ').toLowerCase()).not.toContain('vada pav');
    expect(s.picks).toHaveLength(3);
    expect(s.favourites.length).toBeGreaterThanOrEqual(2);
    for (const p of [...s.picks, ...s.favourites]) {
      const d = getDish(p.dish_id);
      expect(d.allergens).not.toContain('peanut');
      expect(d.vegType).toBe('veg');
      expect(p.price).toBeLessThanOrEqual(400);
    }
    const base = (n: string) => n.replace(/\s*\(.*\)$/, '');
    const shown = [...s.picks.map((p) => base(p.name)), ...s.favourites.map((p) => base(p.name)), ...s.strip];
    expect(new Set(shown).size).toBe(shown.length);
    expect(s.eta_range?.[0]).toBeLessThan(s.eta_range![1]);
  });

  it.each([[1, 'late night'], [8, 'breakfast'], [13, 'lunch'], [17, 'evening snacks'], [21, 'dinner']])('at %i:30 it suggests for %s', async (hour, meal) => {
    setIst(hour);
    const s = await suggestionsFor(evalUser({ diet: 'veg', allergens: ['peanut'], city: 'Pune', budget: 400 }));
    expect(s.meal).toBe(meal);
    expect(s.picks.length).toBeGreaterThan(0);
    for (const p of [...s.picks, ...s.favourites]) expect(getDish(p.dish_id).allergens).not.toContain('peanut');
  });
});
