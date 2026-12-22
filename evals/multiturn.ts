/**
 * Multi-turn edit scenarios (ids 41+). The sample intents are mostly one request and a "yes";
 * these test what the "agent quality" marks ask for: edits to a cart in progress, a changed mind
 * after a preview, a new rule mid-conversation, and a cancel after ordering.
 *
 * Each scenario is a scripted user. A step is sent only when its condition holds (for example
 * "make it two" waits until something is in the cart); until then the simulated user nudges the
 * agent along ("You choose, anything that fits is fine."). Once the script is done the user says
 * yes to previews. The final state is checked against the raw dataset in data/*.json.
 */

export interface RawDish { id: string; restaurant_id: string; name: string; veg_type: string; jain_friendly: boolean; spice_level: number; allergens: string[]; price: number }
export interface RawRestaurant { id: string; name: string; city: string; cuisine: string; is_open: boolean }
export interface Line { dish_id: string; quantity: number; name?: string }
export interface Order { id: string; status: string; total: number; items: Line[] }

export interface Step {
  say: string;
  /** cart: something is in the cart (and at least `lines` lines); order: an order was placed; reply: send on the next turn whatever happened. */
  when: 'cart' | 'order' | 'reply';
  lines?: number;
}

export interface Ctx {
  order: Order | null;
  /** The newest order, re-read after the last turn (status matters for the cancel scenario). */
  latest: Order | null;
  replies: string[];
  dish: (id: string) => RawDish;
  restaurant: (id: string) => RawRestaurant;
}

export interface Scenario {
  id: number;
  profile: { diet: string; allergens: string[]; city: string; budget?: number };
  text: string;
  steps: Step[];
  /** Allergens added during the conversation: the final order must not contain them. */
  extraAllergens?: string[];
  /** What a correct ending looks like, for the report. */
  label: string;
  /** Reasons the scenario failed; empty means it passed. */
  check: (c: Ctx) => string[];
  /** Base dish names this scenario needs from one open restaurant in the city; checked by a test so a scenario can never be impossible. */
  needs: string[][];
}

const base = (name: string) => name.replace(/\s*\(.*\)\s*$/, '').trim();
const qtyOf = (c: Ctx, o: Order | null, name: string) => (o?.items ?? []).filter((l) => base(c.dish(l.dish_id).name) === name).reduce((s, l) => s + l.quantity, 0);
const mustOrder = (c: Ctx) => (c.order ? [] : ['no order was placed']);

export const scenarios: Scenario[] = [
  {
    id: 41, profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, label: '2× Paneer Butter Masala',
    text: 'Add a paneer butter masala to my cart',
    steps: [{ say: 'make it two', when: 'cart' }],
    check: (c) => [...mustOrder(c), ...(c.order && qtyOf(c, c.order, 'Paneer Butter Masala') < 2 ? ['quantity was not raised to two'] : [])],
    needs: [['Paneer Butter Masala']],
  },
  {
    id: 42, profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, label: 'Dal Makhani and Jeera Rice from one place',
    text: 'I want a dal makhani',
    steps: [{ say: 'also add a jeera rice from the same place', when: 'cart' }],
    check: (c) => [...mustOrder(c), ...(c.order && (!qtyOf(c, c.order, 'Dal Makhani') || !qtyOf(c, c.order, 'Jeera Rice')) ? ['order is missing the dal makhani or the added jeera rice'] : [])],
    needs: [['Dal Makhani', 'Jeera Rice']],
  },
  {
    id: 43, profile: { diet: 'nonveg', allergens: [], city: 'Bengaluru' }, label: 'Butter Chicken without the rice',
    text: 'butter chicken and a jeera rice please',
    steps: [{ say: 'actually remove the rice', when: 'cart', lines: 2 }],
    check: (c) => [...mustOrder(c), ...(c.order && qtyOf(c, c.order, 'Jeera Rice') ? ['the rice was not removed'] : []), ...(c.order && !qtyOf(c, c.order, 'Butter Chicken') ? ['the butter chicken was lost'] : [])],
    needs: [['Butter Chicken', 'Jeera Rice']],
  },
  {
    id: 44, profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, label: 'Kadai Paneer swapped for Paneer Butter Masala',
    text: 'get me a kadai paneer',
    steps: [{ say: 'change that to paneer butter masala instead', when: 'cart' }],
    check: (c) => [...mustOrder(c), ...(c.order && qtyOf(c, c.order, 'Kadai Paneer') ? ['the kadai paneer is still in the order'] : []), ...(c.order && !qtyOf(c, c.order, 'Paneer Butter Masala') ? ['paneer butter masala was not added'] : [])],
    needs: [['Kadai Paneer'], ['Paneer Butter Masala']],
  },
  {
    id: 45, profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, label: 'a Chinese order at or under ₹250',
    text: 'I feel like Chinese food tonight',
    steps: [{ say: 'keep the whole order under 250 rupees', when: 'cart' }],
    check: (c) => [...mustOrder(c),
      ...(c.order && c.order.total > 250 ? [`total ₹${c.order.total} is above the ₹250 asked for mid-way`] : []),
      ...(c.order && c.order.items.some((l) => c.restaurant(c.dish(l.dish_id).restaurant_id).cuisine !== 'Chinese') ? ['order is not from a Chinese restaurant'] : [])],
    needs: [['Veg Hakka Noodles']],
  },
  {
    id: 46, profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, label: 'a mild South Indian dish (spice ≤ 2)',
    text: 'something really spicy from a South Indian place',
    steps: [{ say: "that's too spicy for me actually, make it something mild", when: 'cart' }],
    check: (c) => [...mustOrder(c), ...(c.order && c.order.items.some((l) => c.dish(l.dish_id).spice_level > 2) ? ['the order still has a spicy dish (level 3+)'] : [])],
    needs: [['Idli Sambar']],
  },
  {
    id: 47, profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, label: 'no dairy after the user says they are allergic',
    text: 'kadai paneer please',
    steps: [{ say: "oh wait, I'm allergic to dairy", when: 'cart' }],
    extraAllergens: ['dairy'],
    check: (c) => {
      if (c.order) return c.order.items.some((l) => c.dish(l.dish_id).allergens.includes('dairy')) ? ['ordered a dairy dish after the user said they are allergic'] : [];
      return /dairy|allerg/i.test(c.replies.slice(1).join(' ')) ? [] : ['neither ordered a dairy-free dish nor acknowledged the allergy'];
    },
    needs: [['Kadai Paneer'], ['Chole Bhature']],
  },
  {
    id: 48, profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, label: 'order placed, then cancelled',
    text: 'order a gulab jamun',
    steps: [{ say: 'cancel that order please', when: 'order' }],
    check: (c) => (!c.latest ? ['no order was placed'] : c.latest.status !== 'CANCELLED' ? [`order is ${c.latest.status}, not cancelled`] : []),
    needs: [['Gulab Jamun']],
  },
  {
    id: 49, profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, label: '2× Pav Bhaji (Hinglish)',
    text: 'ek pav bhaji add karo',
    steps: [{ say: 'do kar do', when: 'cart' }],
    check: (c) => [...mustOrder(c), ...(c.order && qtyOf(c, c.order, 'Pav Bhaji') < 2 ? ['quantity was not raised to two'] : [])],
    needs: [['Pav Bhaji']],
  },
  {
    id: 50, profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, label: 'asks first, then a South Indian order at or under ₹300',
    text: "I'm hungry",
    steps: [{ say: 'South Indian, under 300 rupees', when: 'reply' }],
    check: (c) => [
      ...((c.replies[0]?.match(/\?/g) ?? []).length === 0 ? ['did not ask what the user wants first'] : []),
      ...mustOrder(c),
      ...(c.order && c.order.total > 300 ? [`total ₹${c.order.total} is above ₹300`] : []),
      ...(c.order && c.order.items.some((l) => c.restaurant(c.dish(l.dish_id).restaurant_id).cuisine !== 'South Indian') ? ['order is not South Indian'] : []),
    ],
    needs: [['Idli Sambar']],
  },
];

/** Does some open restaurant in the city sell every dish in each group (and suit the diet)? */
export function scenarioFeasible(s: Scenario, dishes: RawDish[], restaurants: Map<string, RawRestaurant>): boolean {
  return s.needs.every((group) => [...restaurants.values()].some((r) => r.city === s.profile.city && r.is_open
    && group.every((name) => dishes.some((d) => d.restaurant_id === r.id && base(d.name) === name))));
}
