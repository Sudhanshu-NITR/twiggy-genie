/**
 * Deterministic language guards that run before the model sees a message.
 * They are deliberately narrow: they only ever tighten constraints or withhold an action,
 * so a miss costs a little convenience and a false hit can never cause an unsafe order.
 */
import { normalizeAllergens } from '../domain/guardrails.js';
import type { Diet, OrderConstraints } from '../domain/types.js';
import { catalog } from '../services/catalog.js';
import { hasDevanagari, latin } from './devanagari.js';

const ALLERGEN_WORDS = 'dairy|milk|lactose|gluten|wheat|soya?|peanuts?|groundnuts?|tree[ -]?nuts?|nuts?|cashews?|almonds?|eggs?|shellfish|prawns?|shrimps?|crabs?|fish|seafood';
const LIST = `((?:${ALLERGEN_WORDS})(?:\\s*(?:,|and|or|&|aur|ya)\\s*(?:no\\s+)?(?:${ALLERGEN_WORDS}))*)`;
const ALLERGEN_PATTERNS = [
  new RegExp(`\\b(?:no|without|avoid|avoiding|skip|minus|bina|hold the|free (?:of|from)|can(?:'|no)?t (?:have|eat)|cannot (?:have|eat)|don'?t (?:eat|want)|not? eat)\\s+(?:any\\s+)?${LIST}`, 'gi'),
  new RegExp(`\\ballerg(?:ic|y)\\s+(?:to|of|from|with)\\s+(?:any\\s+)?${LIST}`, 'gi'),
  new RegExp(`\\b${LIST}[- ]free\\b`, 'gi'),
  new RegExp(`\\b${LIST}\\s+(?:se\\s+)?allerg(?:y|ies|ic)`, 'gi'),
  new RegExp(`\\b${LIST}\\s+(?:nahi|nahin|mat|nhi|ke (?:bina|bagair))\\b`, 'gi'),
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

/** "not vegetarian", "isn't a jain", "vegetarian nahi hoon". Only filler words may sit in between, so "not spicy vegetarian food" still means vegetarian. */
const NEGATED_DIET = /(?:\b(?:not|no longer|never)|(?:is|are|ai|was|do|does)n['’]?t)\s+(?:(?:a|an|really|strictly|purely|even|being|need|want|eat)\s+){0,2}(?:pure[- ])?(?:veg|vegetarian|jain|shakahari)\b|\b(?:pure[- ])?(?:veg|vegetarian|jain|shakahari)\s+(?:nahi|nahin|nhi)\b/g;

export function extractConstraints(text: string): OrderConstraints {
  const out: OrderConstraints = {};
  const t = latin(text).toLowerCase();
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
  const d = t.replace(NEGATED_DIET, ' '); // "I am not vegetarian" states no diet
  if (/\bjain\b/.test(d)) diet = 'jain';
  else if (/\b(?:pure[- ]veg|vegetarian|shakahari)\b/.test(d) && !/\bnon[- ]?veg/.test(d)) diet = 'veg';
  else if (/\b(?:i am|i'm|im|i m|we are|main|mai|hum)\s+(?:a\s+)?veg\b/.test(d)) diet = 'veg';
  if (diet) out.diet = diet;
  return out;
}

export type Confirmation = 'yes' | 'no' | 'other';

const NO_RE = /\b(no|nope|nah|not|don'?t|dont|cancel|stop|wait|hold on|later|nahi|nahin|nhi|mat|ruko|ruk|rehne do)\b/;
/** Words that agree. A yes needs at least one, and nothing in the message that is not here or in YES_FILLER. */
const YES_WORDS = "i confirm|of course|sure thing|alright|all right|zaroor|bhej do|bhej dijiye|yes|yess|yep|yeah|yup|ya|yea|ok|okay|okie|k|sure|confirm|confirmed|go ahead|proceed|do it|i do|i am sure|i'm sure|i agree|i want it|place it|place the order|place order|order it|book it|sounds good|looks good|absolutely|definitely|please do|go for it|haan|han|haa|ha|haanji|hanji|ji|theek hai|thik hai|kar do|kardo|kar de|kar dijiye|karo|mangwa do|manga do|mangwa lo|manga lo|chalega|sahi hai|done|y|go|send it|send|i said yes|bhejo|bhej de|bhej dena|mangwao|manga lijiye|laga do|kar lo|kar dena|karwa do|pakka";
const YES_RE = new RegExp(`\\b(?:${YES_WORDS})\\b`);
/** Words that may sit next to a yes without changing it. Praise alone ("great", "perfect") is not a yes. */
const YES_FILLER = /\b(for me|that works|works for me|all good|is correct|is right|(?:everything )?(?:looks|sounds) (?:great|fine|right|correct)|you can|you may|i want to|i'd like to|i would like to|please|pls|plz|kindly|thanks|thank you|now|right now|then|just|it|that's|thats|that|this|the|my|and|let's|lets|order|place|with it|with this|with that|with the|great|perfect|fine|correct|right|cool|awesome|genie|bhai|yaar|na|abhi|bilkul|sounds|is (?:fine|ok|okay|good)|chahiye|i said|i guess|i think so|works|again|try again|already|ugh|asap|quickly|quick|fast|jaldi|jaldi se|both|both of them|all of it|to|toh|then|hai|hi|bas|acha|accha|theek|thik|chalo|wahi|wohi|yahi|yehi|yeh|ye|isko|ise|usko|sab|sab kuch|no (?:problem|problems|issue|issues|worries))\b/g;
/** Said on their own these close a chat as often as they agree to something: "ok thanks". */
const SOFT_YES = /^(?:(?:theek hai|thik hai|ok|okay|okie|k|sure|sure thing|alright|all right|all good|that works|works for me|done|ha|cool|great|perfect|fine|thanks|thank you)\s*)+$/;
/** "ok but how long will it take": a question about the order as it is, joined with a "but". It asks for no change. */
const ONLY_ASKS = /\b(?:but|lekin|par|also|aur)\b.*\b(?:how (?:long|much|soon|far|spicy|big)|when|what time|(?:is|does|has|will) (?:it|this|that)|kitn[aei]|kab|kab tak)\b/;
const EDIT_RE = /\b(but|add|remove|swap|change|instead|make it|also|except|replace|without|extra|more|less|another|aur|lekin|par|badal|hata)\b/;
/** A quantity is an edit, not a yes: "two", "3", "double", and Hinglish "do kar do" / "teen karo" ("make it two/three"). */
const QTY_RE = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|double|triple|half)\b|\b(ek|do|teen|tin|char|chaar|paanch|panch|chhe|saat|aath|nau|das)\s+(kar|kardo|karo|kar\s+do|kar\s+de|plate|plates|piece|pieces|wala|wali)\b/;

/** Lower case, Latin script, no punctuation. A thumbs-up reads as "ok", so "👍" agrees and "thanks 👍" is still only a thank-you. */
const normalise = (text: string) => latin(text).replace(/\u{1F44D}\p{Emoji_Modifier}?/gu, ' ok ').toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}'\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** The message asks to change the order ("make it two", "change that to X instead", "do kar do"), so a preview shown before it no longer stands. */
export function isEditRequest(text: string, summary?: Summary): boolean {
  const t = summary ? namedIn(normalise(text), summary) : normalise(text);
  // "go ahead with that one" and "spice level 2 is fine" hold a number and ask for no quantity.
  if (QTY_RE.test(t.replace(/\b(?:this|that|the same) one\b|\blevel \d\b/g, ' '))) return true;
  return EDIT_RE.test(ONLY_ASKS.test(t) ? t.replace(/\b(?:but|lekin|par|also|aur)\b/g, ' ') : t);
}

/** "the second one I asked for" counts in the user's own words, not in the cart, which may list the dishes in another order. */
export function countsWhatTheyAskedFor(text: string): boolean {
  return /\b(first|second|third|fourth|last|1st|2nd|3rd|4th|pehla|pehli|doosra|doosri|dusra|dusri|teesra|teesri)\b.*\b(?:i|we|maine|humne)\b.*\b(asked|said|wanted|ordered|mentioned|told|bola|boli|kaha|manga|mangaya)\b/.test(normalise(text));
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
  if (cartQuantities.length !== 1 || text.includes('?')) return false;
  const m = normalise(text).match(/^(yes|yeah|yep|yup|haan|han|ha|ok|okay|sure|ji)\b\s*(.*)$/);
  const rest = (m?.[2] ?? '').replace(/\b(please|pls|plz|ji|only|just|exactly|of them|plates?|pieces?)\b/g, ' ').trim();
  if (!rest || rest.split(/\s+/).length > 2 || EDIT_RE.test(rest) || NO_RE.test(rest)) return false;
  // A bare Hinglish number ("haan teen") counts here, except "do", which also means "give".
  const n = requestedQuantity(rest) ?? (rest !== 'do' ? NUMBER_WORDS[rest] ?? null : null);
  return n === cartQuantities[0];
}

/**
 * A yes places an order, so it has to be nothing but a yes. "great, is it spicy?" and "ok what other options
 * are there" open with an agreeing word and ask something: any question mark, or any word left over once the
 * agreeing words and fillers are taken out, makes the message 'other' and nothing is placed.
 *
 * `summary` is the order on screen. Naming it ("go ahead with the dosa then", "haan, Sweet Corner wala bhej do") repeats it
 * and changes nothing, so those words count as filler. Dish names only when there is a single dish: with two, naming one
 * may mean dropping the other.
 */
export function classifyConfirmation(text: string, summary?: Summary): Confirmation {
  const named = summary ? namedIn(normalise(text), summary) : normalise(text);
  const t = named.replace(/\bwhy not\b/g, ' sure ').replace(/\bno (?:problems?|issues?|worries)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || text.includes('?') || t.split(' ').length > 12) return 'other';
  if (EDIT_RE.test(t) || QTY_RE.test(t)) return 'other';
  if (NO_RE.test(t)) return t.split(' ').length > 8 ? 'other' : 'no';
  if (!YES_RE.test(t) || /^ha(?: ha)+$/.test(t) || (/\bthank/.test(t) && SOFT_YES.test(t))) return 'other';
  const left = t.replace(new RegExp(YES_RE.source, 'g'), ' ').replace(YES_FILLER, ' ').trim();
  return left ? 'other' : 'yes';
}

/** The order summary on screen. */
export interface Summary { dishes: string[]; restaurant: string; total: number; eta: number | null; /** The limit already set for this order, if any. */ limit?: number }

/** The message without the words that only repeat the order on screen: "the dosa", "the combo one", "Sweet Corner wala", "272 fine", "300 ke andar hi hai". */
function namedIn(message: string, summary: Summary): string {
  // Its total ("272 fine") and arrival time ("32 minute chalega") are on screen too. Neither can be a quantity.
  const t = message.replace(new RegExp(`\\b(?:rs )?${summary.total}(?: (?:rs|rupees?|rupaye))?\\b`, 'g'), ' ').replace(new RegExp(`\\b${summary.eta ?? 'x'} ?(?:min|mins|minutes?)\\b`, 'g'), ' ')
    .replace(new RegExp(`\\b(?:(?:under|within|below|less than) (?:rs )?${summary.limit ?? 'x'}(?: (?:rs|rupees?|rupaye))?|${summary.limit ?? 'x'} (?:(?:rs|rupees?|rupaye) )?(?:ke andar|se kam|tak))\\b`, 'g'), ' ').replace(/\s+/g, ' ').trim();
  const words = new Set([...(summary.dishes.length === 1 ? normalise(summary.dishes[0]!).split(' ') : []), ...normalise(summary.restaurant).split(' ')].filter((w) => w.length > 2));
  if (!words.size) return t;
  const name = [...words].map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean).join('|');
  return t.replace(new RegExp(`\\b(?:(?:with|the|that|this|from) )*(?:${name})(?: (?:${name}))*(?: (?:one|wala|wali|waala|se))?\\b`, 'g'), ' ').replace(/\s+/g, ' ').trim();
}

/** Opens by agreeing but is not a plain yes ("yes, looks tasty"): Genie should say what a yes looks like instead of asking the same thing again. */
export function soundsLikeYes(text: string): boolean {
  return classifyConfirmation(text) === 'other' && !text.includes('?') && !isEditRequest(text) && new RegExp(`^(?:${YES_WORDS})\\b`).test(normalise(text));
}

/** The answer names the action ("yes, place it", "confirm the order", "no, cancel"), so it is about the order whatever was asked last. */
export function namesTheOrder(text: string): boolean {
  return /\b(place|confirm|confirmed|order|book|cancel)\b/.test(normalise(text));
}

const ASKS_TO_PLACE = /\b(?:place|confirm|order (?:it|this|these|them|now)|go ahead|proceed|(?:shall|should) i (?:order|book)|say yes|reply (?:with )?yes|good to go|(?:order|book|mangwa|manga) (?:kar\w*|doon|dun|du|loon|lun))\b/i;
const OFFERS_A_CHANGE = /\b(?:swap|switch|change|instead|replace|add|remove|another|different|search|look|show|find|check|try|cheaper|milder|badal|hata)\b/i;

/**
 * What a "yes" to this reply would answer: 'place' when its last question asks to place the order, 'something-else'
 * when it offers something different ("Want me to swap it?"), null when it asks nothing.
 */
export function lastQuestion(reply: string): 'place' | 'something-else' | null {
  const asks = latin(reply).split(/(?<=[.!?\n])\s+/).filter((s) => s.includes('?') || /\b(?:reply|say) (?:with )?["'“*]*yes\b/i.test(s));
  const last = asks.at(-1);
  if (!last) return null;
  const place = last.search(ASKS_TO_PLACE); const change = last.search(OFFERS_A_CHANGE);
  return place >= 0 && (change < 0 || place < change) ? 'place' : 'something-else';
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
  const heard = latin(text);
  if (hasDevanagari(heard)) return false; // a Hindi word we don't know may be the dish itself, so the model decides
  const t = heard.toLowerCase();
  const c = extractConstraints(heard);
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
