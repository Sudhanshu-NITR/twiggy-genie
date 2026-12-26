import { describe, expect, it } from 'vitest';
import { stripIds, withoutIds } from '../src/genie/clean.js';

describe('ids never reach the user', () => {
  it.each([
    ['Pani Puri (D1228) ki listing mein sirf gluten hai.', 'Pani Puri ki listing mein sirf gluten hai.'], ['From Dosa Hub R001, ₹286.', 'From Dosa Hub, ₹286.'],
    ['Order ID ord_R001D1228x is placed. Dosa (Large) for ₹286.', 'Order ID #228X is placed. Dosa (Large) for ₹286.'], ['Placed: ord_aB-c_dEfgHiJ.', 'Placed: #GHIJ.'], ['Your order for the door', 'Your order for the door'], ['Two (D0001, D0002) dishes [R050] now', 'Two dishes now'],
    ['Do it? Really (yes)', 'Do it? Really (yes)'],
  ])('%s', (text, want) => {
    expect(stripIds(text)).toBe(want);
    for (const size of [1, 2, 3, 7]) {
      let out = '';
      const s = withoutIds((t) => { out += t; });
      for (let i = 0; i < text.length; i += size) s.push(text.slice(i, i + size));
      s.flush();
      expect(out).toBe(want);
    }
  });
});
