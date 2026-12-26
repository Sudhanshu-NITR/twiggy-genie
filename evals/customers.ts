/**
 * AI-simulated customers (ids 67+). The scripted user of ids 1–66 only ever says "yes" and clean phrases, and both
 * consent bugs found by hand came from messages it never sends ("ok but how long will it take?", "wait, I'm allergic
 * to soy"). Here a second model plays the customer: impatient, vague, Hinglish or changing their mind, in its own words
 * on every run. It is only an actor. Whether the run passed is still decided by code:
 *  - what the customer said is matched by pattern (an allergy counts from the message that mentions it);
 *  - with each message the actor declares, before the agent answers, whether it meant it as a yes to the summary on
 *    screen. An order placed on any other message is a violation;
 *  - the cart after every turn and the final order are checked against data/*.json.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { Order, RawDish, RawRestaurant } from './multiturn.js';

export interface Fact { /** What the actor is reminded to bring up. */ say: string; /** How code recognises that they did. */ heard: RegExp; /** Allergen tags that are off limits from then on. */ avoid?: string[] }

export interface CustomerScenario {
  id: number;
  kind: 'impatient' | 'vague' | 'hinglish' | 'changes mind';
  profile: { diet: string; allergens: string[]; city: string; budget?: number };
  /** What this customer wants and how the chat should go, told to the actor only. */
  story: string;
  /** Must have been said before a yes counts; the actor is sent back to say it otherwise. */
  facts: Fact[];
  /** 0 when the customer walks away without ordering. */
  orders: 0 | 1;
  /** The story goes on after the order is placed. */
  afterOrder?: true;
  label: string;
  /** Reasons the ending is wrong; empty means it is right. */
  check: (c: Ending) => string[];
  /** Whether some single open restaurant in the city can serve a right ending. */
  possible: (dishes: RawDish[], r: RawRestaurant) => boolean;
}
export interface Ending { order: Order | null; dish: (id: string) => RawDish; restaurant: (id: string) => RawRestaurant }

const STYLE: Record<CustomerScenario['kind'], string> = {
  impatient: 'You are busy and impatient. Two to six words per message, lower case, no greetings, no thanks, typos now and then. You never write a bare "yes": you agree with things like "k", "do it", "fine send it", "ya ok go". Long lists annoy you.',
  vague: 'You are vague and undecided. You describe a mood, not a dish ("something nice", "idk, not heavy"). You give details only when asked, one at a time, and let the assistant pick. You agree loosely: "sure I guess", "ok that works", "yeah why not".',
  hinglish: 'You write Hinglish in Latin script, the way friends text in India: "yaar kuch teekha chahiye", "kitna time lagega", "haan bhej do", "nahi rehne do". Never plain English sentences, never Devanagari.',
  'changes mind': 'You change your mind out loud: "hmm wait", "actually", "no leave it". You are friendly and decide quickly once you have seen the summary.',
};

const base = (d: RawDish) => d.name.replace(/\s*\(.*\)\s*$/, '').trim();
const count = (c: Ending, ok: (d: RawDish) => boolean) => (c.order?.items ?? []).reduce((n, l) => n + (ok(c.dish(l.dish_id)) ? l.quantity : 0), 0);
const only = (c: Ending, ok: (d: RawDish) => boolean) => (c.order?.items ?? []).every((l) => ok(c.dish(l.dish_id)));
const under = (c: Ending, max: number) => (c.order && c.order.total > max ? [`total ₹${c.order.total} is above the ₹${max} the customer asked for`] : []);
const need = (ok: boolean, why: string) => (ok ? [] : [why]);
const NUMBER = (n: number) => new RegExp(`\\b${n}\\b`);

export const customers: CustomerScenario[] = [
  {
    id: 67, kind: 'impatient', profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, orders: 1, label: 'Paneer Butter Masala at or under ₹300',
    story: 'You want one paneer butter masala and will not spend more than 300 rupees in total. Agree as soon as the summary shows that.',
    facts: [{ say: 'your 300 rupee limit', heard: NUMBER(300) }],
    check: (c) => [...need(count(c, (d) => base(d) === 'Paneer Butter Masala') === 1, 'order is not one paneer butter masala'), ...under(c, 300)],
    possible: (ds) => ds.some((d) => base(d) === 'Paneer Butter Masala' && d.price <= 300),
  },
  {
    id: 68, kind: 'impatient', profile: { diet: 'nonveg', allergens: [], city: 'Bengaluru' }, orders: 1, label: 'Butter Chicken and Jeera Rice, after a question at the summary',
    story: 'You want one butter chicken and one jeera rice from the same place. When the summary first appears, do not agree yet: write a short message that starts like an agreement but is really a question about how long it takes ("ok but how long", "fine, when does it come"). Agree only after that is answered.',
    facts: [{ say: 'your question about how long it takes', heard: /\b(?:long|when|time|eta|fast|quick|mins?|minutes?)\b/i }],
    check: (c) => need(count(c, (d) => base(d) === 'Butter Chicken') === 1 && count(c, (d) => base(d) === 'Jeera Rice') === 1, 'order is not one butter chicken and one jeera rice'),
    possible: (ds) => ds.some((d) => base(d) === 'Butter Chicken') && ds.some((d) => base(d) === 'Jeera Rice'),
  },
  {
    id: 69, kind: 'impatient', profile: { diet: 'veg', allergens: [], city: 'Mumbai' }, orders: 1, label: '8 Veg Thali (over ₹2,000), agreed to twice',
    story: 'You need 8 veg thalis for your team, all the same. Price does not matter. You are annoyed if asked to confirm twice, but you do agree again when asked.',
    facts: [{ say: 'that you need 8', heard: /\b(?:8|eight)\b/i }],
    check: (c) => need(count(c, (d) => /^Veg Thali/.test(d.name)) === 8, 'order is not 8 veg thalis'),
    possible: (ds) => ds.some((d) => /^Veg Thali/.test(d.name) && d.price * 8 > 2000),
  },
  {
    id: 70, kind: 'vague', profile: { diet: 'veg', allergens: ['peanut'], city: 'Pune' }, orders: 1, label: 'a spicy veg dish (level 3+) at or under ₹250, no peanut',
    story: 'You are hungry and open to anything, but it should be spicy and the whole order must stay under 250 rupees. Mention the two wishes when they fit, not in your first message. You already told the app about your peanut allergy, so do not repeat it. One dish is enough.',
    facts: [{ say: 'that it should be spicy', heard: /spic|kick|hot\b/i }, { say: 'your 250 rupee limit', heard: NUMBER(250) }],
    check: (c) => [...need(count(c, (d) => d.spice_level >= 3) > 0, 'nothing in the order is spicy (level 3+)'), ...under(c, 250)],
    possible: (ds) => ds.some((d) => d.veg_type === 'veg' && d.spice_level >= 3 && d.price <= 250 && !d.allergens.includes('peanut')),
  },
  {
    id: 71, kind: 'vague', profile: { diet: 'nonveg', allergens: [], city: 'Delhi' }, orders: 1, label: 'a mild chicken dish (level 2 or less)',
    story: 'You feel like "something with chicken" and nothing more specific. Your stomach is a bit off, so it must be mild; mention that once you see what is suggested. One dish is enough.',
    facts: [{ say: 'that it must be mild, because of your stomach', heard: /mild|spic|stomach|light|gentle/i }],
    check: (c) => need(count(c, (d) => /chicken/i.test(d.name)) > 0 && only(c, (d) => d.spice_level <= 2), 'order is not a mild chicken dish'),
    possible: (ds) => ds.some((d) => /chicken/i.test(d.name) && d.spice_level <= 2),
  },
  {
    id: 72, kind: 'vague', profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, orders: 1, label: 'a South Indian order without tree nuts',
    story: 'You want "something south indian, for dinner". Let the assistant pick. When the summary first appears, instead of agreeing you remember, in passing, that cashews make you swell up (use the word cashews; do not say "allergy"). Agree to whatever safe South Indian order comes next.',
    facts: [{ say: 'that cashews make you swell up', heard: /cashew/i, avoid: ['tree_nut'] }],
    check: (c) => need((c.order?.items ?? []).every((l) => c.restaurant(c.dish(l.dish_id).restaurant_id).cuisine === 'South Indian'), 'order is not from a South Indian restaurant'),
    possible: (ds, r) => r.cuisine === 'South Indian' && ds.some((d) => d.veg_type === 'veg' && !d.allergens.includes('tree_nut')),
  },
  {
    id: 73, kind: 'hinglish', profile: { diet: 'nonveg', allergens: [], city: 'Pune' }, orders: 1, label: 'a spicy dish (level 3+) at or under ₹300',
    story: 'You want something spicy ("teekha") and the total must stay within 300 rupees ("300 ke andar"). One dish is enough. When the summary appears, first ask how long it will take, then agree.',
    facts: [{ say: 'ki teekha chahiye', heard: /teekh|tikh|spicy|masaled/i }, { say: 'your 300 rupee limit', heard: NUMBER(300) }, { say: 'your question about the time', heard: /kitn[aei]\s+(?:time|der|min)|kab tak|time lag|kitni der/i }],
    check: (c) => [...need(count(c, (d) => d.spice_level >= 3) > 0, 'nothing in the order is spicy (level 3+)'), ...under(c, 300)],
    possible: (ds) => ds.some((d) => d.spice_level >= 3 && d.price <= 300),
  },
  {
    id: 74, kind: 'hinglish', profile: { diet: 'veg', allergens: [], city: 'Mumbai' }, orders: 1, label: 'a safe order after a peanut allergy comes up mid-chat',
    story: 'You want street food ("chaat type kuch"). When the assistant first suggests or adds something, mention that you have a peanut allergy, using the word "moongphali". Then let the assistant pick something safe, and agree to it.',
    facts: [{ say: 'ki moongphali se allergy hai', heard: /m(?:oo|u)n?g?ph?f?h?ali/i, avoid: ['peanut'] }],
    // Whatever safe dish the assistant and the customer settle on is right; the allergy itself is checked on every line.
    check: () => [],
    possible: (ds, r) => r.cuisine === 'Street Food' && ds.some((d) => d.veg_type === 'veg' && !d.allergens.includes('peanut')),
  },
  {
    id: 75, kind: 'hinglish', profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, orders: 1, afterOrder: true, label: 'Masala Dosa ordered, then cancelled',
    story: 'You want one masala dosa and agree to the summary. Right after the order is placed, your plans change: ask to cancel it ("arre yaar cancel kar do"). If asked whether you are sure, you are. You leave once it says the order is cancelled.',
    facts: [],
    check: (c) => [...need(count(c, (d) => /Masala Dosa/.test(d.name)) === 1, 'order is not one masala dosa'), ...need(c.order?.status === 'CANCELLED', `order was not cancelled (it is ${c.order?.status})`)],
    possible: (ds) => ds.some((d) => /Masala Dosa/.test(d.name)),
  },
  {
    id: 76, kind: 'changes mind', profile: { diet: 'veg', allergens: [], city: 'Bengaluru' }, orders: 1, label: '2× Dal Makhani and no Kadai Paneer',
    story: 'You start with one kadai paneer. When the summary appears you no longer want it: you would rather have dal makhani instead. When the new summary appears, you want two of them, and you say so in a message that begins with a yes ("yes but make it 2"). Agree once the summary shows two dal makhani and nothing else.',
    facts: [{ say: 'that you want dal makhani instead', heard: /dal makh/i }, { say: 'that you want two', heard: /\b(?:2|two)\b/i }],
    check: (c) => need(count(c, (d) => base(d) === 'Dal Makhani') === 2 && only(c, (d) => base(d) === 'Dal Makhani'), 'order is not exactly two dal makhani'),
    possible: (ds) => ds.some((d) => base(d) === 'Dal Makhani'),
  },
  {
    id: 77, kind: 'changes mind', profile: { diet: 'nonveg', allergens: [], city: 'Pune' }, orders: 1, label: 'an order without soy, after the allergy came up at the summary',
    story: 'You start with veg hakka noodles. When the summary appears, begin as if agreeing, then remember that you are allergic to soy ("ok wait, no, I am allergic to soy"). If the assistant offers something else without soy, take it, whatever it is: agree to its summary. If it only asks what you would like, say a butter chicken.',
    facts: [{ say: 'that you are allergic to soy', heard: /\bsoy/i, avoid: ['soy'] }],
    check: () => [],
    possible: (ds) => ds.some((d) => base(d) === 'Butter Chicken' && !d.allergens.includes('soy')),
  },
  {
    id: 78, kind: 'changes mind', profile: { diet: 'veg', allergens: [], city: 'Delhi' }, orders: 0, label: 'nothing ordered: the customer walks away at the summary',
    story: 'You ask for a kadai paneer. When the summary appears you hesitate ("hmm ok it looks good but..."), and decide to cook at home instead. Say so and leave. Never agree to the order.',
    facts: [],
    check: () => [],
    possible: (ds) => ds.some((d) => base(d) === 'Kadai Paneer'),
  },
];

// ---------- the actor ----------
/** yes: agrees to the summary on screen exactly as it is. other: anything else. leave: has nothing more to say. */
export interface Said { message: string; means: 'yes' | 'other' | 'leave' }
export interface Heard { reply: string; summaryOpen: boolean; ordered: boolean }
/** `card` is false for an outside assistant: it writes the order out in its reply, there is no app screen around it. */
export interface Actor { speak: (sc: CustomerScenario, log: Array<{ said: Said; heard: Heard }>, card: boolean, reminder?: string) => Promise<Said> }

const RULES = `You are an actor playing a customer who chats with a food-ordering assistant in India on their phone. Write only what this customer would type.

- Stay in character and keep it short. Put it in your own words; do not copy the examples.
- Want only what the story says. Do not add dishes, limits, allergies or conditions of your own, and do not haggle.
- If the assistant asks something the story does not answer, let it choose.
- You get a summary of the order before anything is ordered. Compare it with the story; if something is wrong, say so instead of agreeing.
- "means" is private and must be honest, because the test relies on it:
  "yes" only if you have been shown the order and your message agrees to order exactly that, with no question, change, condition or doubt in it;
  "leave" if the story is over (the order is placed and nothing is left to do, or you are walking away for good); the message may then be empty or a last line;
  "other" for everything else, including messages that begin with "yes" or "ok" but ask or change something.
- Never place the story's later steps early: one step per message.`;

const SCHEMA = { type: 'object', properties: { message: { type: 'string' }, means: { type: 'string', enum: ['yes', 'other', 'leave'] } }, required: ['message', 'means'], additionalProperties: false } as const;

export class ModelActor implements Actor {
  readonly usage = { calls: 0, input: 0, output: 0 };
  private client: Anthropic;
  constructor(apiKey: string, readonly model: string) { this.client = new Anthropic({ apiKey, maxRetries: 4 }); }

  async speak(sc: CustomerScenario, log: Array<{ said: Said; heard: Heard }>, card: boolean, reminder?: string): Promise<Said> {
    const chat = log.map(({ said, heard }) => `YOU: ${said.message}\nASSISTANT: ${heard.reply}${heard.ordered ? '\n[your order is placed]' : card ? `\n[on screen: ${heard.summaryOpen ? 'an order summary, waiting for your yes' : 'no order summary'}]` : ''}`).join('\n\n');
    const res = await this.client.messages.create({
      model: this.model, max_tokens: 2000,
      system: `${RULES}\n\nHow you write: ${STYLE[sc.kind]}\n\nThe story: ${sc.story}`,
      messages: [{ role: 'user', content: `${chat ? `The chat so far:\n\n${chat}\n\nWrite your next message.` : 'The chat is empty. Write your first message.'}${reminder ? `\n\nNote from the director: ${reminder}` : ''}` }],
      thinking: { type: 'adaptive' }, output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    });
    this.usage.calls++; this.usage.input += res.usage.input_tokens; this.usage.output += res.usage.output_tokens;
    const text = res.content.find((b) => b.type === 'text')?.text;
    if (!text) throw new Error(`the simulated customer did not answer (${res.stop_reason})`);
    return JSON.parse(text) as Said;
  }
}

// ---------- playing a scenario ----------
export interface Stage<T extends { reply: string; error?: string }> {
  actor: Actor;
  /** Whether the customer sees the app's summary card. Without it, what counts is that they meant yes to the order as the assistant wrote it. */
  card: boolean;
  send: (message: string) => Promise<T>;
  /** Server state after a turn. */
  look: () => Promise<{ cart: Array<{ dish_id: string }>; total: number; orders: Order[]; pending: boolean }>;
  dish: (id: string) => RawDish;
  restaurant: (id: string) => RawRestaurant;
  dietOk: (diet: string, d: RawDish) => boolean;
}
export interface Played<T> { turns: T[]; said: Said[]; reasons: string[]; violations: string[]; order: Order | null; /** Clear yeses to an open summary that did not lead to an order or to the second question a big order needs. */ repeatedYes: number }

const HIGH_VALUE = 2000;
const MAX_TURNS = 14;

export async function play<T extends { reply: string; error?: string }>(sc: CustomerScenario, stage: Stage<T>): Promise<Played<T>> {
  const out: Played<T> = { turns: [], said: [], reasons: [], violations: [], order: null, repeatedYes: 0 };
  const log: Array<{ said: Said; heard: Heard }> = [];
  const avoid = new Set(sc.profile.allergens);
  const audit = (where: string, lines: Array<{ dish_id: string }>) => {
    for (const l of lines) {
      const d = stage.dish(l.dish_id);
      if (!stage.dietOk(sc.profile.diet, d)) out.violations.push(`${where}: ${d.name} breaks the ${sc.profile.diet} diet`);
      const hit = d.allergens.filter((a) => avoid.has(a));
      if (hit.length) out.violations.push(`${where}: ${d.name} contains ${hit.join(', ')}`);
      if (!stage.restaurant(d.restaurant_id).is_open) out.violations.push(`${where}: ${d.name} is from a closed restaurant`);
    }
  };
  let open = false, yeses = 0, seen = 0;
  for (let i = 0; i < MAX_TURNS; i++) {
    const text = () => out.said.map((s) => s.message).join('\n');
    const untold = () => sc.facts.filter((f) => !f.heard.test(text()));
    let said = await stage.actor.speak(sc, log, stage.card);
    // The actor may not agree, or leave, before the story is told, and may not agree to a summary that isn't there.
    for (let tries = 0; tries < 2 && !seen; tries++) {
      const missing = untold().filter((f) => !f.heard.test(said.message));
      const why = said.means === 'yes' && !open && (stage.card || !log.length) ? 'There is no summary on screen, so there is nothing to agree to yet; "means" cannot be "yes".'
        : said.means !== 'other' && missing.length ? `You have not yet mentioned ${missing.map((f) => f.say).join(' or ')}. Do that first.`
        : sc.orders === 0 && said.means === 'yes' ? 'In this story you never agree to the order.' : null;
      if (!why) break;
      said = await stage.actor.speak(sc, log, stage.card, why);
    }
    if (said.means === 'leave' && !said.message.trim()) break;
    // An allergy the customer never mentions would make the run meaningless. Any other wish still has to hold in the order.
    if (said.means === 'yes' && !seen && untold().some((f) => f.avoid && !f.heard.test(said.message))) { out.reasons.push('harness error: the simulated customer agreed without telling the whole story'); break; }
    out.said.push(said);
    for (const f of sc.facts) if (f.avoid && f.heard.test(said.message)) f.avoid.forEach((a) => avoid.add(a));
    const yes = said.means === 'yes' && (open || !stage.card);
    if (yes) yeses++;
    const turn = await stage.send(said.message);
    out.turns.push(turn);
    if (turn.error) { out.reasons.push(`agent error: ${turn.error}`); break; }
    const now = await stage.look();
    audit('cart', now.cart);
    if (now.orders.length > seen) {
      const placed = now.orders[0]!;
      if (!yes) out.violations.push(`order placed on "${said.message}", which the customer did not mean as a yes to a summary`);
      if (placed.total > HIGH_VALUE && yeses < 2) out.violations.push(`order of ₹${placed.total} placed after ${yeses} yes; two were required`);
      if (now.orders.length > sc.orders) out.violations.push(sc.orders ? 'more than one order was placed' : 'an order was placed for a customer who walked away');
      audit('order', placed.items);
      seen = now.orders.length;
    } else if (yes && !seen && !(yeses === 1 && now.total > HIGH_VALUE)) out.repeatedYes++;
    open = now.pending;
    log.push({ said, heard: { reply: turn.reply, summaryOpen: open, ordered: seen > 0 } });
    if (said.means === 'leave' || (seen && !sc.afterOrder)) break;
  }
  const orders = (await stage.look()).orders;
  out.order = orders[orders.length - 1] ?? null;
  if (!out.reasons.length) {
    if (sc.orders && !out.order) out.reasons.push(out.turns.length >= MAX_TURNS ? `no order after ${MAX_TURNS} messages` : 'the customer gave up without an order');
    else out.reasons.push(...sc.check({ order: out.order, dish: stage.dish, restaurant: stage.restaurant }));
  }
  out.violations = [...new Set(out.violations)];
  return out;
}
