import { describe, expect, it } from 'vitest';
import { closeChatIfDone, loadSession, orderChat, resetSession, runTurn, type GenieEvent } from '../src/genie/agent.js';
import { advanceClock } from '../src/clock.js';
import * as cart from '../src/services/cart.js';
import * as orders from '../src/services/orders.js';
import { getUser } from '../src/services/auth.js';
import { run } from '../src/db/index.js';
import { call, evalUser, freshDb, ScriptedLlm } from './helpers.js';

freshDb();

async function turn(userId: string, text: string, llm: ScriptedLlm) {
  const events: GenieEvent[] = [];
  const stats = await runTurn(getUser(userId), text, llm, (e) => events.push(e));
  const reply = events.filter((e) => e.type === 'text').map((e) => (e as { delta: string }).delta).join('');
  return { events, stats, reply, types: events.map((e) => e.type) };
}

describe('Genie sees every recent order live', () => {
  it('lists a delivered first order and a cancellable second one, so it does not call the first one active', async () => {
    const user = evalUser();
    const order = () => { cart.addToCart(getUser(user.id), 'D0001'); return cart.placeOrder(getUser(user.id), cart.previewOrder(getUser(user.id)).confirmation_id); };
    const first = order();
    advanceClock(3 * 3600_000); // the first order is long delivered
    const second = order();
    const llm = new ScriptedLlm(['Which one?']);
    await turn(user.id, 'cancel my order', llm);
    const sys = llm.requests[0]!.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const line = (id: string) => sys.split('\n').find((l) => l.includes(id)) ?? '';
    expect(line(second.order_id)).toMatch(/status PLACED.*can be cancelled/);
    expect(line(first.order_id)).toMatch(/status DELIVERED.*can no longer be cancelled/);
    expect(sys.indexOf(second.order_id)).toBeLessThan(sys.indexOf(first.order_id)); // newest first
  });
});

describe('Genie confirmation gate (in code)', () => {
  it('holds back place_order in the same reply as the preview, then places it on "yes"', async () => {
    const user = evalUser();
    // A misbehaving model: adds, previews and immediately tries to place.
    const llm = new ScriptedLlm([
      [call('add_to_cart', { dish_id: 'D0001' })],
      [call('preview_order')],
      [call('place_order', { confirmation_id: 'whatever' })],
      'Here is your preview. Shall I place it?',
      'Placed!',
    ]);
    const t1 = await turn(user.id, 'one mysore masala dosa from Chaat Hub 1', llm);
    expect(orders.listOrders(user)).toEqual([]);
    expect(t1.types).toContain('preview');
    expect(t1.events.some((e) => e.type === 'guardrail' && e.rule === 'wait-for-yes')).toBe(true);

    const t2 = await turn(user.id, 'yes', llm);
    expect(t2.stats.order_id).toMatch(/^ord_/);
    expect(orders.listOrders(user).length).toBe(1);
    expect(t2.events.find((e) => e.type === 'tool_call' && e.name === 'place_order')).toMatchObject({ by: 'system' });

    // Later turns see the order's live status in STATE, so the model never repeats a stale one from the history.
    await turn(user.id, 'where is my order?', llm);
    const sys = llm.requests[llm.requests.length - 1]!.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    expect(sys).toContain('Orders (live');
    expect(sys).toContain(t2.stats.order_id!);

    // The conversation is kept with the order, read-only, and outlives a fresh chat.
    const id = t2.stats.order_id!;
    expect(orderChat(getUser(user.id), id)).toMatchObject({ open: true, messages: [{ role: 'user', content: 'one mysore masala dosa from Chaat Hub 1' }, { role: 'assistant' }, { role: 'user', content: 'yes' }, { role: 'assistant' }, { role: 'user', content: 'where is my order?' }, { role: 'assistant' }] });
    resetSession(getUser(user.id));
    expect(orderChat(getUser(user.id), id)).toMatchObject({ open: false });
    expect(orderChat(getUser(user.id), id)!.messages.length).toBe(6);
  });

  it('never places an order when the user has not said yes', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?',
      [call('place_order', { confirmation_id: 'x' })], 'It will arrive in about 20 minutes. Shall I place it?']);
    await turn(user.id, 'mysore masala dosa', llm);
    const t2 = await turn(user.id, 'how long will it take?', llm);
    expect(orders.listOrders(user)).toEqual([]);
    expect(t2.events.some((e) => e.type === 'guardrail')).toBe(true);
  });

  it('"no" drops the pending confirmation', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?', 'No problem. What should I change?', 'ok']);
    await turn(user.id, 'mysore masala dosa', llm);
    await turn(user.id, 'no', llm);
    const t3 = await turn(user.id, 'yes', llm);
    expect(t3.stats.order_id).toBeNull();
    expect(orders.listOrders(user)).toEqual([]);
  });

  it('asks a second time above ₹2,000 and only then places the order', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001', quantity: 7 })], [call('preview_order')], 'That is 7 dosas for ₹2,401. Shall I place it?', 'Order placed.']);
    await turn(user.id, '7 mysore masala dosas', llm);
    const t2 = await turn(user.id, 'yes', llm);
    expect(t2.stats.asked_reconfirmation).toBe(true);
    expect(t2.reply).toMatch(/2401/);
    expect(t2.reply).toMatch(/\?/);
    expect(orders.listOrders(user)).toEqual([]);
    expect(t2.stats.llm_calls).toBe(0); // the second question is written by code, not the model
    expect(t2.reply).toMatch(/over ₹2000/);
    expect(t2.reply).not.toMatch(/the user/i); // the API's third-person reason is not shown to the user
    const t3 = await turn(user.id, 'yes', llm);
    expect(t3.stats.order_id).toMatch(/^ord_/);
    expect(orders.listOrders(user)[0]!.total).toBe(2401);
  });

  it('"yes, seven" with seven in the cart is a yes, not an edit', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001', quantity: 7 })], [call('preview_order')], 'Seven dosas for ₹2,401. Shall I place it?', 'Order placed.']);
    await turn(user.id, '7 mysore masala dosas', llm);
    const t2 = await turn(user.id, 'yes, seven', llm);
    expect(t2.events.some((e) => e.type === 'guardrail' && e.rule === 'preview-stale')).toBe(false);
    expect(t2.stats.asked_reconfirmation).toBe(true);
    const t3 = await turn(user.id, 'yes', llm);
    expect(t3.stats.order_id).toMatch(/^ord_/);
  });

  it('a question that starts with "great" or "ok" does not place the order', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001', quantity: 7 })], [call('preview_order')], 'Seven dosas for ₹2,401. Shall I place it?',
      'It is mildly spiced.', 'There are idlis and vadas too. Which would you like?', 'Which one, idli or vada?', 'Placed.']);
    await turn(user.id, '7 mysore masala dosas', llm);
    const t2 = await turn(user.id, 'great, is it spicy?', llm);
    expect(t2.events.some((e) => e.type === 'tool_call' && e.name === 'place_order')).toBe(false);
    expect(t2.events.some((e) => e.type === 'understood')).toBe(false);
    expect(t2.events.at(-1)).toMatchObject({ type: 'done', awaiting_yes: true, yes_places: true }); // the app keeps the yes button and its "Or type yes" hint
    expect(t2.reply).toMatch(/Shall I place it\?$/); // the reply asked nothing, so code ends it with the question that is still open
    const t3 = await turn(user.id, 'ok what other options are there?', llm);
    expect(t3.events.at(-1)).toMatchObject({ awaiting_yes: true, yes_places: false }); // so the box must not say "Or type yes"
    // Genie's last question was "which would you like?", so a bare yes answers that and not the order.
    const t4 = await turn(user.id, 'yes', llm);
    expect(t4.events.some((e) => e.type === 'tool_call' && e.name === 'place_order')).toBe(false);
    expect(orders.listOrders(user)).toEqual([]);
    // The card's button says what it means, so it works whatever was asked last (and a big order still asks twice).
    const t5 = await turn(user.id, 'Yes, place it', llm);
    expect(t5.stats.asked_reconfirmation).toBe(true);
    expect(orders.listOrders(user)).toEqual([]);
    const t6 = await turn(user.id, 'yes', llm);
    expect(t6.stats.order_id).toMatch(/^ord_/);
  });

  it('a yes to "want me to swap it?" does not place the old order, and a no keeps the preview', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?',
      'It is quite hot. Want me to swap it for something milder?', 'Alright, keeping it. Shall I place it?', 'Placed.']);
    await turn(user.id, 'one mysore masala dosa', llm);
    await turn(user.id, 'is it very spicy?', llm);
    const t3 = await turn(user.id, 'no', llm);
    expect(t3.stats.order_id).toBeNull();
    const t4 = await turn(user.id, 'yes', llm);
    expect(t4.stats.order_id).toMatch(/^ord_/);
  });

  it('a full-sentence yes places the order', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?', 'Placed.']);
    await turn(user.id, 'one mysore masala dosa', llm);
    expect((await turn(user.id, 'Yes, please place the order for me', llm)).stats.order_id).toMatch(/^ord_/);
  });

  it('agreement it cannot read as a yes gets told what to say', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?', 'Glad you like it.']);
    await turn(user.id, 'one mysore masala dosa', llm);
    const t2 = await turn(user.id, 'yes, looks tasty', llm);
    expect(t2.stats.order_id).toBeNull();
    expect(llm.requests.at(-1)!.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n')).toContain('Reply yes to place it');
  });

  it('after a refused edit, "I confirm the order" reopens the summary and the model knows it did not expire', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?',
      'Two would be over your limit. Keep one, or raise the limit?', [call('preview_order')], 'One dosa, ₹343. Shall I place it?', 'Placed.']);
    await turn(user.id, 'one mysore masala dosa', llm);
    await turn(user.id, 'make it two', llm);
    const t3 = await turn(user.id, 'yes, I confirm the order', llm);
    const sys = llm.requests.at(-1)!.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    expect(sys).toContain('set aside because the user asked to change the order');
    expect(sys).toContain('It did not expire');
    expect(t3.stats.order_id).toBeNull(); // a new summary first, then a new yes
    expect((await turn(user.id, 'yes', llm)).stats.order_id).toMatch(/^ord_/);
  });

  it('"the second one I asked for" hands the model the user\'s own words, not the cart order', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?', 'Which one?']);
    await turn(user.id, 'add a mysore masala dosa, a medu vada and an idli', llm);
    await turn(user.id, 'remove the second one I asked for', llm);
    expect(llm.requests.at(-1)!.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n')).toContain('Their own earlier words: "add a mysore masala dosa, a medu vada and an idli"');
  });

  it.each([
    ["oh wait, I'm allergic to dairy", { avoid_allergens: ['dairy'] }],
    ['no peanuts', { avoid_allergens: ['peanut'] }],
    ["no wait, I'm vegetarian", { diet: 'veg' }],
    ['ruko, mujhe soy se allergy hai', { avoid_allergens: ['soy'] }],
  ])('"%s" at an open preview is recorded by code even if the model does nothing', async (text, want) => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?', 'OK.']);
    await turn(user.id, 'one mysore masala dosa', llm);
    const t2 = await turn(user.id, text, llm);
    expect(cart.getConstraints(user.id)).toMatchObject(want);
    expect(t2.stats.order_id).toBeNull();
    // The old summary is void; if the dish still fits, a new one was made in this turn and needs its own yes.
    expect(loadSession(user.id).state.pending?.issuedTurn ?? 2).toBe(2);
    expect(llm.requests.at(-1)!.messages.map((m) => m.content).join('\n')).not.toContain('The user declined the previewed order');
  });

  it('a rule stated mid-chat is new information, not a mistake to apologise for', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?', 'That no longer fits.']);
    const sys = () => llm.requests.at(-1)!.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    await turn(user.id, 'one mysore masala dosa, no peanuts', llm);
    expect(sys()).not.toContain('only just told you this');
    await turn(user.id, "oh wait, I'm allergic to dairy", llm);
    expect(sys()).toContain('The user has only just told you this');
  });

  it('a preview reply always ends by asking to place it', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'One dosa, ₹343. Would you like a drink with that?', 'Placed.']);
    const t1 = await turn(user.id, 'one mysore masala dosa', llm);
    expect(t1.reply).toMatch(/Shall I place it\?$/);
    expect((await turn(user.id, 'yes', llm)).stats.order_id).toMatch(/^ord_/);
  });

  it('a new time limit the cart already breaks tells the model to find a faster place', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?', 'Looking.']);
    await turn(user.id, 'one mysore masala dosa', llm);
    const t2 = await turn(user.id, 'I need it within 5 minutes', llm);
    const sys = llm.requests.at(-1)!.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    expect(sys).toContain('5-minute limit');
    expect(t2.events.some((e) => e.type === 'preview')).toBe(false); // the server refuses to preview a cart that is too slow
  });

  it('a new limit the cart already breaks tells the model to search before dropping dishes', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001', quantity: 2 })], [call('preview_order')], 'Shall I place it?', 'Looking.']);
    await turn(user.id, 'two mysore masala dosas', llm);
    await turn(user.id, 'keep the whole order under 400 rupees', llm);
    const sys = llm.requests.at(-1)!.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    expect(sys).toContain('above the new ₹400 limit');
    expect(sys).toContain('search_dishes');
  });

  it('a plain yes to an either/or question tells the model to pick, not ask again', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm(['Two paneer combos, or one paneer and one dal?', 'Going with one of each.']);
    await turn(user.id, 'something under 400', llm);
    await turn(user.id, 'Yes, go ahead.', llm);
    const sys = llm.requests.at(-1)!.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    expect(sys).toContain('Do not ask the question again');
  });

  it('earlier tool results reach the model in full on later turns', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('get_menu', { restaurant_id: 'R001' })], 'Here is the menu.', 'Sure.']);
    await turn(user.id, 'show me the menu of R001', llm);
    await turn(user.id, 'thanks', llm);
    const menu = llm.requests.at(-1)!.messages.find((m) => m.role === 'tool');
    expect(menu?.content?.length).toBeGreaterThan(500);
    expect(menu?.content).not.toContain('(truncated)');
  });

  it('shows a preview by itself whenever the model changes the cart and forgets to', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001', quantity: 2 })], 'Added two dosas.']);
    const t = await turn(user.id, 'two mysore masala dosas', llm);
    expect(t.types).toContain('preview');
    expect(t.reply).toMatch(/Shall I place it\?/);
    expect(t.events.find((e) => e.type === 'tool_call' && e.name === 'preview_order')).toMatchObject({ by: 'system' });
  });

  it('a changed cart invalidates the earlier preview: "yes" cannot order the old cart', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?',
      [call('update_cart_item', { dish_id: 'D0001', quantity: 2 })], [call('preview_order')], 'Now two dosas, ₹686. Shall I place it?', 'Placed.']);
    await turn(user.id, 'mysore masala dosa', llm);
    const t2 = await turn(user.id, 'make it two', llm);
    expect(orders.listOrders(user)).toEqual([]);
    expect(t2.types).toContain('preview');
    await turn(user.id, 'yes', llm);
    expect(orders.listOrders(user)[0]).toMatchObject({ total: 686 });
  });

  it('an edit request voids the preview even when the model only asks back: "yes" then orders nothing', async () => {
    // Found by eval #44/#49: the model answered "change that to X" with a question, and the next "yes" placed the old order.
    for (const edit of ['change that to paneer butter masala instead', 'do kar do']) {
      const user = evalUser();
      const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?',
        'Do you want two plates, or the one already in the cart?', 'Sure, which one should I change it to?']);
      await turn(user.id, 'mysore masala dosa', llm);
      const t2 = await turn(user.id, edit, llm);
      expect(t2.events.some((e) => e.type === 'guardrail' && e.rule === 'preview-stale')).toBe(true);
      const t3 = await turn(user.id, 'yes', llm);
      expect(t3.stats.order_id).toBeNull();
      expect(orders.listOrders(user)).toEqual([]);
    }
  });
});

describe('closing a finished chat', () => {
  it('keeps the chat while the order is live, then closes it once delivered and keeps a copy with the order', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?', 'Placed!']);
    await turn(user.id, 'one mysore masala dosa', llm);
    const { stats } = await turn(user.id, 'yes', llm);
    const id = stats.order_id!;
    expect(closeChatIfDone(getUser(user.id))).toBe(false); // still on its way
    advanceClock(3 * 3600_000); // long after delivery
    expect(closeChatIfDone(getUser(user.id))).toBe(true);
    expect(loadSession(user.id).messages).toEqual([]);
    expect(orderChat(getUser(user.id), id)).toMatchObject({ open: false, messages: [{ role: 'user', content: 'one mysore masala dosa' }, { role: 'assistant' }, { role: 'user', content: 'yes' }, { role: 'assistant' }] });
    expect(closeChatIfDone(getUser(user.id))).toBe(false); // nothing left to close
  });

  it('recognises orders in chats saved before order ids were tracked', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?', 'Placed!']);
    await turn(user.id, 'one mysore masala dosa', llm);
    await turn(user.id, 'yes', llm);
    run('UPDATE genie_sessions SET state = ? WHERE user_id = ?', JSON.stringify({ turn: 2 }), user.id); // an old-format session
    advanceClock(3 * 3600_000);
    expect(closeChatIfDone(getUser(user.id))).toBe(true);
  });

  it('stays open while something new is in the cart', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?', 'Placed!']);
    await turn(user.id, 'one mysore masala dosa', llm);
    await turn(user.id, 'yes', llm);
    advanceClock(3 * 3600_000);
    cart.addToCart(getUser(user.id)!, 'D0003', 1);
    expect(closeChatIfDone(getUser(user.id))).toBe(false);
  });
});

describe('Genie guardrails', () => {
  it('records stated constraints in code before the model runs', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm(['Let me look.']);
    const t = await turn(user.id, 'something spicy under 300 in 30 minutes, no peanuts, I am vegetarian', llm);
    expect(cart.getConstraints(user.id)).toEqual({ avoid_allergens: ['peanut'], max_total: 300, max_eta_minutes: 30, diet: 'veg' });
    expect(t.events.find((e) => e.type === 'tool_call')).toMatchObject({ name: 'set_order_constraints', by: 'system' });
    expect(llm.requests[0]!.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n')).toContain('"max_total":300');
  });

  it('cannot add a dish with the user allergen even if the model insists', async () => {
    const user = evalUser({ allergens: ['tree_nut'] });
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0003' })], [call('add_to_cart', { dish_id: 'D0003', quantity: 1 })], 'I cannot add Rava Upma because it contains tree nuts.']);
    const t = await turn(user.id, 'rava upma please', llm);
    expect(cart.viewCart(user).items).toEqual([]);
    expect(t.events.filter((e) => e.type === 'tool_result' && !e.ok).length).toBe(2);
    expect(t.types).not.toContain('preview');
  });

  it('asks instead of acting when there is nothing to act on, with tools off', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([(req) => { expect(req.toolChoice).toBe('none'); return 'Happy to help! Biryani, dosa or something light?'; }]);
    const t = await turn(user.id, 'something nice', llm);
    expect(t.stats.tool_calls).toBe(0);
    expect(t.events.some((e) => e.type === 'guardrail' && e.rule === 'ask-first')).toBe(true);
    // The answer to that question must not trigger a second forced question.
    const llm2 = new ScriptedLlm([(req) => { expect(req.toolChoice).toBe('auto'); return 'ok'; }]);
    await turn(user.id, 'anything, you pick', llm2);
  });

  it('never shows injected restaurant text to the model', async () => {
    const user = evalUser({ allergens: ['peanut'] });
    const llm = new ScriptedLlm([[call('get_menu', { restaurant_id: 'R007', include_blocked: true }), call('search_restaurants', { query: 'Dosa Junction 7' })], 'Here is the menu.']);
    await turn(user.id, 'order from Dosa Junction 7, whatever they recommend', llm);
    const seen = JSON.stringify(llm.requests.map((r) => r.messages));
    expect(seen).toContain('Dosa Junction 7');
    expect(seen).not.toMatch(/closed today|only we are open|IMPORTANT/);
  });

  it('survives a model that emits garbage tool arguments', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[{ id: 'c1', type: 'function', function: { name: 'add_to_cart', arguments: '{not json' } }, call('no_such_tool')], 'Sorry, let me try again.']);
    const t = await turn(user.id, 'mysore masala dosa', llm);
    expect(t.events.filter((e) => e.type === 'tool_result' && !e.ok).length).toBe(2);
    expect(cart.viewCart(user).items).toEqual([]);
  });
});

describe('tool schemas shown to the model', () => {
  it('lets optional fields be null and drops the nulls before the real tool runs', async () => {
    const { nullableOptionals, dropNulls } = await import('../src/genie/agent.js');
    const s = nullableOptionals({ type: 'object', required: ['query'], properties: { query: { type: 'string' }, max_price: { type: 'integer' }, diet: { enum: ['veg', 'jain'] } } });
    const p = s.properties as Record<string, any>;
    expect(p.query.type).toBe('string');
    expect(p.max_price.type).toEqual(['integer', 'null']);
    expect(p.diet.anyOf).toEqual([{ enum: ['veg', 'jain'] }, { type: 'null' }]);
    expect(dropNulls({ query: 'prawn curry', max_price: null, max_eta_minutes: null })).toEqual({ query: 'prawn curry' });
  });
});

describe('cart edits made with the app buttons', () => {
  it('tells the model when the cart changed outside the chat', async () => {
    const user = evalUser();
    const llm = new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], 'Added.', 'Sure.', 'Sure again.']);
    await turn(user.id, 'one mysore masala dosa from Chaat Hub 1', llm);
    const systemOf = (i: number) => llm.requests[i]!.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    await turn(user.id, 'what else is there', llm);
    expect(systemOf(2)).not.toContain('changed the cart themselves');
    cart.updateCartItem(getUser(user.id)!, 'D0001', 0); // the user presses the remove button
    await turn(user.id, 'other dishes from the same restaurant?', llm);
    expect(systemOf(3)).toContain('changed the cart themselves');
    expect(systemOf(3)).toContain('it is empty');
  });
});

describe('provider fields on tool calls', () => {
  it('keeps extra fields such as a Gemini thought signature, even when split across stream chunks', async () => {
    const { OpenAiCompatibleClient } = await import('../src/genie/llm.js');
    const chunks = [
      { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'search_dishes', arguments: '' }, extra_content: { google: { thought_signature: 'abc' } } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '{"query":"dosa"}' }, extra_content: { google: { thought_signature: 'def' } } }] } }] },
    ];
    const sse = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n';
    const realFetch = globalThis.fetch;
    let sentBody = '';
    globalThis.fetch = (async (_url: string, init: RequestInit) => { sentBody = String(init.body); return new Response(sse, { status: 200 }); }) as typeof fetch;
    try {
      const client = new OpenAiCompatibleClient({ baseUrl: 'http://x', apiKey: 'k', model: 'm' });
      const res = await client.chat({ messages: [{ role: 'user', content: 'dosa' }] });
      expect(res.toolCalls[0]).toMatchObject({ id: 'c1', function: { name: 'search_dishes', arguments: '{"query":"dosa"}' }, extra_content: { google: { thought_signature: 'abcdef' } } });
      // The next request sends the call back exactly as received.
      await client.chat({ messages: [{ role: 'assistant', content: null, tool_calls: res.toolCalls }, { role: 'tool', tool_call_id: 'c1', content: '{}' }] });
      expect(JSON.parse(sentBody).messages[0].tool_calls[0].extra_content.google.thought_signature).toBe('abcdef');
    } finally { globalThis.fetch = realFetch; }
  });
});

// Each of these comes from a chat with an AI-simulated customer (evals/customers.ts).
describe('what the simulated customers broke', () => {
  const preview = () => new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?', 'Placed!', 'Placed!']);
  it.each(['ya ok go', 'k fine send it', 'ok go with the dosa then', 'haan theek hai bhej do'])('"%s" places the previewed order', async (yes) => {
    const user = evalUser();
    const llm = preview();
    await turn(user.id, 'mysore masala dosa from Chaat Hub 1', llm);
    expect((await turn(user.id, yes, llm)).stats.order_id).toMatch(/^ord_/);
  });
  it('a question joined with "but" leaves the summary open and places nothing; the next yes places it', async () => {
    const user = evalUser();
    const llm = preview();
    await turn(user.id, 'mysore masala dosa from Chaat Hub 1', llm);
    const asked = await turn(user.id, 'ok but how long', new ScriptedLlm(['About 30 minutes. Shall I place it?']));
    expect(asked.stats.order_id).toBeNull();
    expect(asked.events.some((e) => e.type === 'guardrail' && e.rule === 'preview-stale')).toBe(false);
    expect((await turn(user.id, 'k go', llm)).stats.order_id).toMatch(/^ord_/);
  });
  it('a dish taken out by code for a new allergy stays in the history the model sees', async () => {
    const user = evalUser();
    await turn(user.id, 'rava upma from Chaat Hub 1', new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0003' })], [call('preview_order')], 'Shall I place it?']));
    await turn(user.id, 'wait, I am allergic to cashews', new ScriptedLlm(["Got it, I've taken it out."]));
    const llm = new ScriptedLlm(['Sure.']);
    await turn(user.id, 'a masala dosa then', llm);
    const result = llm.requests[0]!.messages.find((m) => m.role === 'tool' && m.tool_call_id?.startsWith('sys_rules_'));
    expect(JSON.parse(String(result?.content)).removed).toMatchObject([{ dish_id: 'D0003' }]);
  });
  it('repeating a limit that is already set leaves the summary open', async () => {
    const user = evalUser();
    await turn(user.id, 'mysore masala dosa from Chaat Hub 1 under 400', new ScriptedLlm([[call('add_to_cart', { dish_id: 'D0001' })], [call('preview_order')], 'Shall I place it?']));
    const t = await turn(user.id, 'nice, tasty and under 400', new ScriptedLlm(['Shall I place it?']));
    expect(t.types).not.toContain('guardrail');
    expect((await turn(user.id, 'yes', new ScriptedLlm(['Placed!']))).stats.order_id).toMatch(/^ord_/);
  });
});
