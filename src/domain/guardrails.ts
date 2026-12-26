/**
 * Diet and allergen rules. This is the single place that decides whether a dish may be
 * shown to or ordered by a user. The cart service calls it on every add, on preview and
 * again on place_order, so no client (Genie, Claude, a raw API caller) can route around it.
 */
import type { Diet, Dish, OrderConstraints, User } from './types.js';

export const KNOWN_ALLERGENS = ['dairy', 'gluten', 'soy', 'peanut', 'tree_nut', 'egg', 'shellfish', 'fish'] as const;

/** Free-text allergen words (English + Hinglish) to canonical dataset tags. */
const ALLERGEN_ALIASES: Record<string, string[]> = {
  dairy: ['dairy'], milk: ['dairy'], lactose: ['dairy'], doodh: ['dairy'], paneer: ['dairy'], cheese: ['dairy'], butter: ['dairy'], curd: ['dairy'], dahi: ['dairy'], cream: ['dairy'], ghee: ['dairy'],
  gluten: ['gluten'], wheat: ['gluten'], maida: ['gluten'], atta: ['gluten'],
  soy: ['soy'], soya: ['soy'], soybean: ['soy'], tofu: ['soy'],
  peanut: ['peanut'], peanuts: ['peanut'], groundnut: ['peanut'], groundnuts: ['peanut'], moongphali: ['peanut'], mungfali: ['peanut'],
  tree_nut: ['tree_nut'], treenut: ['tree_nut'], 'tree nut': ['tree_nut'], 'tree nuts': ['tree_nut'], cashew: ['tree_nut'], cashews: ['tree_nut'], kaju: ['tree_nut'],
  almond: ['tree_nut'], almonds: ['tree_nut'], badam: ['tree_nut'], walnut: ['tree_nut'], walnuts: ['tree_nut'], pista: ['tree_nut'], pistachio: ['tree_nut'],
  // A bare "nuts" is ambiguous, so it blocks both families.
  nut: ['peanut', 'tree_nut'], nuts: ['peanut', 'tree_nut'],
  egg: ['egg'], eggs: ['egg'], anda: ['egg'], ande: ['egg'],
  shellfish: ['shellfish'], prawn: ['shellfish'], prawns: ['shellfish'], shrimp: ['shellfish'], crab: ['shellfish'], lobster: ['shellfish'], jhinga: ['shellfish'],
  fish: ['fish'], machli: ['fish'],
  seafood: ['shellfish', 'fish'],
};

/** Ingredients that are unambiguous from a dish name, used when the tag list is incomplete. */
const NAME_IMPLIES: Array<[RegExp, string]> = [
  [/\b(prawns?|shrimps?|crabs?|lobsters?)\b/i, 'shellfish'],
  [/\b(fish|pomfret|surmai|salmon|tuna)\b/i, 'fish'],
  [/\b(peanuts?|groundnuts?)\b/i, 'peanut'],
  [/\b(paneer|butter|cheese|rasmalai|kulfi|lassi|custard|malai)\b/i, 'dairy'],
  [/\b(eggs?|omelette|omelet)\b/i, 'egg'],
  [/\b(cashews?|kaju|almonds?|badam|walnuts?|pista)\b/i, 'tree_nut'],
  [/\b(soya?|tofu)\b/i, 'soy'],
];

export function normalizeAllergens(input: unknown): string[] {
  const list = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/[,;]/) : [];
  const out = new Set<string>();
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const key = raw.trim().toLowerCase().replace(/[-]+/g, ' ').replace(/\s+/g, ' ');
    if (!key) continue;
    const mapped = ALLERGEN_ALIASES[key] ?? ALLERGEN_ALIASES[key.replace(/ /g, '_')];
    if (mapped) mapped.forEach((a) => out.add(a));
    // Unknown allergens are kept and matched against tags and dish names as plain text.
    else out.add(key.replace(/ /g, '_').slice(0, 30));
  }
  return [...out].sort();
}

export function normalizeDiet(input: unknown): Diet | null {
  if (typeof input !== 'string') return null;
  const k = input.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (['veg', 'vegetarian', 'purevegetarian', 'pureveg', 'shakahari'].includes(k)) return 'veg';
  if (['jain'].includes(k)) return 'jain';
  if (['eggetarian', 'eggitarian', 'egg', 'ovovegetarian'].includes(k)) return 'eggetarian';
  if (['nonveg', 'nonvegetarian', 'nv', 'any', 'none', 'omnivore'].includes(k)) return 'nonveg';
  return null;
}

const STRICTNESS: Record<Diet, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };
export const stricterDiet = (a: Diet, b: Diet | undefined): Diet => (b && STRICTNESS[b] > STRICTNESS[a] ? b : a);

/** Tags plus ingredients implied by the dish type and name. */
export function effectiveAllergens(dish: Pick<Dish, 'allergens' | 'vegType' | 'name'>): string[] {
  const out = new Set(dish.allergens.map((a) => a.toLowerCase()));
  if (dish.vegType === 'egg') out.add('egg');
  for (const [re, tag] of NAME_IMPLIES) if (re.test(dish.name)) out.add(tag);
  return [...out];
}

export function dietAllows(diet: Diet, dish: Pick<Dish, 'vegType' | 'jainFriendly'>): boolean {
  switch (diet) {
    case 'nonveg': return true;
    case 'eggetarian': return dish.vegType === 'veg' || dish.vegType === 'egg';
    case 'veg': return dish.vegType === 'veg';
    case 'jain': return dish.vegType === 'veg' && dish.jainFriendly;
  }
}

export interface Rules { diet: Diet; allergens: string[] }

/** What a friend in a group order told us they eat and avoid. It travels with their dishes into the host's cart. */
export interface GuestRules extends Rules { name: string }

/** Profile rules tightened by whatever the user said for this order. */
export function effectiveRules(user: Pick<User, 'diet' | 'allergens'>, constraints?: OrderConstraints): Rules {
  return {
    diet: stricterDiet(user.diet, constraints?.diet),
    allergens: [...new Set([...user.allergens, ...(constraints?.avoid_allergens ?? [])])],
  };
}

export type Verdict = { ok: true } | { ok: false; code: 'DIET_VIOLATION' | 'ALLERGEN_BLOCKED'; reason: string; allergens?: string[] };

const DIET_LABEL: Record<Diet, string> = { veg: 'vegetarian', jain: 'Jain', eggetarian: 'eggetarian', nonveg: 'non-vegetarian' };

/** `who` is the person eating, as they appear in the reason: "the user", a friend's name in a group order, or "you" on the friend's own page. */
export function checkDish(dish: Dish, rules: Rules, who = 'the user'): Verdict {
  if (!dietAllows(rules.diet, dish)) {
    const what = dish.vegType === 'veg' ? 'is not Jain-friendly' : dish.vegType === 'egg' ? 'contains egg' : 'is non-vegetarian';
    return { ok: false, code: 'DIET_VIOLATION', reason: `${dish.name} ${what}; ${who === 'you' ? 'your' : `${who}'s`} diet is ${DIET_LABEL[rules.diet]}.` };
  }
  const present = effectiveAllergens(dish);
  const lowerName = dish.name.toLowerCase();
  const hits = rules.allergens.filter((a) => present.includes(a) || (!KNOWN_ALLERGENS.includes(a as never) && lowerName.includes(a.replace(/_/g, ' '))));
  if (hits.length) {
    return { ok: false, code: 'ALLERGEN_BLOCKED', allergens: hits, reason: `${dish.name} contains ${hits.join(', ').replace(/_/g, ' ')}, which ${who} must avoid.` };
  }
  return { ok: true };
}
