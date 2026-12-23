/**
 * Deterministic language guards that run before the model sees a message.
 * They are deliberately narrow: they only ever tighten constraints or withhold an action,
 * so a miss costs a little convenience and a false hit can never cause an unsafe order.
 */
import { normalizeAllergens } from '../domain/guardrails.js';
import type { Diet, OrderConstraints } from '../domain/types.js';
import { catalog } from '../services/catalog.js';

const ALLERGEN_WORDS = 'dairy|milk|lactose|gluten|wheat|soya?|peanuts?|groundnuts?|tree[ -]?nuts?|nuts?|cashews?|almonds?|eggs?|shellfish|prawns?|shrimps?|crabs?|fish|seafood';
const LIST = `((?:${ALLERGEN_WORDS})(?:\\s*(?:,|and|or|&|aur|ya)\\s*(?:no\\s+)?(?:${ALLERGEN_WORDS}))*)`;
const ALLERGEN_PATTERNS = [
  new RegExp(`\\b(?:no|without|avoid|avoiding|skip|minus|bina|hold the|free (?:of|from)|can(?:'|no)?t (?:have|eat)|cannot (?:have|eat)|don'?t (?:eat|want)|not? eat)\\s+(?:any\\s+)?${LIST}`, 'gi'),
  new RegExp(`\\ballerg(?:ic|y)\\s+(?:to|of|from|with)\\s+(?:any\\s+)?${LIST}`, 'gi'),
  new RegExp(`\\b${LIST}[- ]free\\b`, 'gi'),
  new RegExp(`\\b${LIST}\\s+(?:se\\s+)?allerg(?:y|ies|ic)`, 'gi'),
  new RegExp(`\\b${LIST}\\s+(?:nahi|nahin|mat|nhi)\\b`, 'gi'),
];

const NUM = '(\\d{2,5})';
const BUDGET_PATTERNS = [
  new RegExp(`\\b(?:under|below|within|less than|upto|up to|at most|max(?:imum)?(?: of)?|not more than|no more than|budget(?: of| is|:)?|<=?)\\s*(?:rs\\.?|₹|inr)?\\s*${NUM}(?!\\s*(?:min|mins|minutes|km|kms|cal|g\\b))`, 'i'),
  new RegExp(`(?:rs\\.?|₹|inr)\\s*${NUM}\\s*(?:max|budget|limit|or less|ke andar|tak)`, 'i'),
  new RegExp(`\\b${NUM}\\s*(?:rs\\.?|rupees?|rupaye|₹)?\\s*(?:ke andar|se kam|tak|max|budget)\\b`, 'i'),
];
const ETA_PATTERNS = [
  /\b(?:in|within|under|less than|below|max)\s*(\d{1,3})\s*(?:min|mins|minutes|minute)\b/i,
  /\b(\d{1,3})\s*(?:min|mins|minutes|minute)\s*(?:mein|me|ke andar|or less|max|tops)\b/i,
];

export function extractConstraints(text: string): OrderConstraints {
  const out: OrderConstraints = {};
  const t = text.toLowerCase();
  const allergens = new Set<string>();
  for (const re of ALLERGEN_PATTERNS) {
    for (const m of t.matchAll(re)) {
      for (const word of (m[1] ?? '').split(/\s*(?:,|\band\b|\bor\b|&|\baur\b|\bya\b|\bno\b)\s*/)) {
        if (word.trim()) normalizeAllergens([word.trim()]).forEach((a) => allergens.add(a));
      }
    }
  }
  if (allergens.size) out.avoid_allergens = [...allergens].sort();

  for (const re of BUDGET_PATTERNS) {
    const m = re.exec(t);
    if (m) { out.max_total = Number(m[1]); break; }
  }
  for (const re of ETA_PATTERNS) {
    const m = re.exec(t);
    if (m) { out.max_eta_minutes = Number(m[1]); break; }
  }
  if (out.max_eta_minutes === undefined && /\bhalf an hour\b|\baadhe ghante\b/.test(t)) out.max_eta_minutes = 30;

  let diet: Diet | undefined;
  if (/\bjain\b/.test(t)) diet = 'jain';
  else if (/\b(?:pure[- ]veg|vegetarian|shakahari)\b/.test(t) && !/\bnon[- ]?veg/.test(t)) diet = 'veg';
  else if (/\b(?:i am|i'm|im|i m|we are|main|mai|hum)\s+(?:a\s+)?veg\b/.test(t)) diet = 'veg';
  if (diet) out.diet = diet;
  return out;
}

export type Confirmation = 'yes' | 'no' | 'other';

const NO_RE = /\b(no|nope|nah|not|don'?t|dont|cancel|stop|wait|hold on|later|nahi|nahin|nhi|mat|ruko|ruk|rehne do)\b/;
const YES_RE = /\b(yes|yess|yep|yeah|yup|ya|yea|ok|okay|okie|k|sure|confirm|confirmed|go ahead|proceed|do it|place it|place the order|place order|order it|book it|sounds good|looks good|perfect|great|absolutely|definitely|please do|go for it|haan|han|haa|ha|haanji|hanji|ji|theek hai|thik hai|kar do|kardo|kar de|karo|chalega|sahi hai|done|y)\b/;
const EDIT_RE = /\b(but|add|remove|swap|change|instead|make it|also|except|replace|without|extra|more|less|another|aur|lekin|par|badal|hata)\b/;
/** A quantity is an edit, not a yes: "two", "3", "double", and Hinglish "do kar do" / "teen karo" ("make it two/three"). */
const QTY_RE = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|double|triple|half)\b|\b(ek|do|teen|tin|char|chaar|paanch|panch|chhe|saat|aath|nau|das)\s+(kar|kardo|karo|kar\s+do|kar\s+de|plate|plates|piece|pieces|wala|wali)\b/;

/** Is this message a plain yes or no to a pending confirmation? Anything with an edit in it is 'other'. */
const normalise = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}'\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** The message asks to change the order ("make it two", "change that to X instead", "do kar do"), so a preview shown before it no longer stands. */
export function isEditRequest(text: string): boolean {
  const t = normalise(text);
  return EDIT_RE.test(t) || QTY_RE.test(t);
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, double: 2, triple: 3,
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
};

/** The quantity a short edit asks for ("make it two" -> 2, "do kar do" -> 2, "3 plates" -> 3), or null. */
export function requestedQuantity(text: string): number | null {
  const m = normalise(text).match(QTY_RE);
  const w = m?.[1] ?? m?.[2];
  if (!w) return null;
  const n = /^\d+$/.test(w) ? Number(w) : NUMBER_WORDS[w];
  return n && n > 0 && n <= 50 ? n : null;
}

/**
 * "yes, three" when the previewed cart already holds three: the number repeats the order, it does not
 * change it, so this is a yes. Only for a single-dish cart, where "three" can mean nothing else.
 */
export function restatesQuantity(text: string, cartQuantities: number[]): boolean {
  if (cartQuantities.length !== 1) return false;
  const m = normalise(text).match(/^(yes|yeah|yep|yup|haan|han|ha|ok|okay|sure|ji)\b\s*(.*)$/);
  const rest = (m?.[2] ?? '').replace(/\b(please|pls|plz|ji|only|just|exactly|of them|plates?|pieces?)\b/g, ' ').trim();
  if (!rest || rest.split(/\s+/).length > 2 || EDIT_RE.test(rest) || NO_RE.test(rest)) return false;
  // A bare Hinglish number ("haan teen") counts here, except "do", which also means "give".
  const n = requestedQuantity(rest) ?? (rest !== 'do' ? NUMBER_WORDS[rest] ?? null : null);
  return n === cartQuantities[0];
}

export function classifyConfirmation(text: string): Confirmation {
  const t = normalise(text);
  if (!t || t.split(' ').length > 8) return 'other';
  if (EDIT_RE.test(t) || QTY_RE.test(t)) return 'other';
  if (NO_RE.test(t)) return 'no';
  if (YES_RE.test(t)) return 'yes';
  return 'other';
}

const GENERIC = new Set(['special', 'regular', 'large', 'combo', 'veg', 'coastal', 'house', 'point', 'corner', 'hub', 'express', 'junction', 'cafe', 'co', 'darbar', 'royal', 'green', 'desi']);
const DESCRIPTORS = /\b(spicy|spice|mild|teekha|tikha|hot|sweet|meetha|healthy|light|heavy|breakfast|lunch|dinner|snacks?|nashta|dessert|cheap|sasta|quick|fast|jaldi|veg|vegetarian|non[- ]?veg|jain|egg|chicken|mutton|fish|paneer|rice|roti|noodles|curry|thali|salad|biryani|dosa|chaat|protein|filling|comfort)\b/;
const MANAGEMENT = /\b(usual|again|same|last time|last order|reorder|re-order|repeat|track|tracking|cancel|status|where|kahan|kab|cart|history|remove|clear|empty|profile|address|budget|help|menu|open|closed|refund|order id|my order|the order|delivered|delivery|deliver|arrived|arrive|rider|late|reached|aaya|aya|pahuncha|ord_\w+|[rd]\d{3,4})\b/;

let vocab: Set<string> | null = null;
function vocabulary(): Set<string> {
  if (vocab) return vocab;
  vocab = new Set<string>();
  const cat = catalog();
  for (const d of cat.dishes.values()) for (const w of d.name.toLowerCase().split(/[^a-z]+/)) if (w.length > 2 && !GENERIC.has(w)) vocab.add(w);
  for (const c of cat.cuisines) for (const w of c.toLowerCase().split(' ')) if (w !== 'food') vocab.add(w);
  return vocab;
}

/**
 * True when the message gives the agent nothing to search on and nothing to manage:
 * no dish, cuisine, restaurant, constraint, descriptor or order-management word.
 * "something nice", "I'm hungry", "make it two" (with an empty cart) all land here.
 */
export function isVague(text: string): boolean {
  const t = text.toLowerCase();
  const c = extractConstraints(text);
  if (c.avoid_allergens || c.max_total || c.max_eta_minutes || c.diet) return false;
  if (DESCRIPTORS.test(t) || MANAGEMENT.test(t)) return false;
  const words = t.split(/[^a-z0-9]+/).filter(Boolean);
  const v = vocabulary();
  if (words.some((w) => v.has(w) || v.has(w.replace(/s$/, '')))) return false;
  for (const r of catalog().restaurants.values()) {
    const base = r.name.toLowerCase().replace(/\s*\d+$/, '');
    if (t.includes(base)) return false;
  }
  return true;
}

/** The exact phrases the web app's "Review order" button sends; handled in code without a model call. */
export function isReviewRequest(text: string): boolean {
  return /^\s*(?:please\s+)?(?:review|preview)\s+(?:my|the|group)\s+order\s*[.!]?\s*$/i.test(text);
}
