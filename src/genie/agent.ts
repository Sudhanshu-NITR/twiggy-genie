/**
 * Genie: Twiggy's own ordering agent. It drives the same MCP tools any external assistant gets,
 * through a real MCP client connected to a per-user MCP server.
 *
 * What the model decides: what to search, what to put in the cart, how to phrase things, whether to ask.
 * What code decides (the model cannot override any of it):
 *   - constraints in the user's words are extracted and stored server-side before the model runs;
 *   - a message with nothing to act on gets a clarifying question, with tools switched off;
 *   - an order is placed only when the user says yes in a LATER turn than the preview, the message is nothing
 *     but a yes, and the last thing Genie asked was whether to place it;
 *   - high-value / over-budget orders get a second, system-written question;
 *   - every time the cart changes, a fresh preview is produced and shown.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { get, run } from '../db/index.js';
import { now } from '../clock.js';
import { AppError } from '../domain/errors.js';
import type { User } from '../domain/types.js';
import { getUser } from '../services/auth.js';
import * as cartSvc from '../services/cart.js';
import { listOrders, trackOrder, usuals } from '../services/orders.js';
import { peekWeather } from '../services/weather.js';
import { buildMcpServer } from '../mcp/server.js';
import { isReviewRequest, classifyConfirmation, countsWhatTheyAskedFor, extractConstraints, isEditRequest, isVague, lastQuestion, namesTheOrder, requestedQuantity, restatesQuantity, soundsLikeYes, type Confirmation } from './nlu.js';
import { hasDevanagari } from './devanagari.js';
import { stripIds, withoutIds } from './clean.js';
import { injectedCallExtras, type ChatMessage, type LlmClient, type ToolCall, type ToolDef } from './llm.js';
import { SYSTEM_PROMPT, stateBlock } from './prompt.js';
import { allCards, featuredCards, toolUi, understoodChips, type DishCard, type ToolUi, type UnderstoodChip } from './ui.js';

export type GenieEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_call'; id: string; name: string; args: unknown; by: 'model' | 'system' }
  | { type: 'tool_result'; id: string; name: string; ok: boolean; ms: number; summary: string; error?: { code: string; message: string }; ui?: ToolUi }
  | { type: 'understood'; chips: UnderstoodChip[] }
  | { type: 'guardrail'; rule: string; message: string }
  | { type: 'cart'; cart: cartSvc.CartView }
  | { type: 'preview'; preview: cartSvc.PreviewView }
  | { type: 'order'; order: unknown }
  /** The dishes the reply names, in order, so the cards match the words. Sent only when the reply names any. */
  | { type: 'featured'; dishes: DishCard[] }
  /** `awaiting_yes`: a previewed order is still open after this turn, so the app keeps offering the yes button.
   *  `yes_places`: a bare "yes" would go to that order, because it is what Genie asked about last. */
  | { type: 'done'; stats: TurnStats; awaiting_yes: boolean; yes_places: boolean }
  | { type: 'error'; message: string; ref?: string; code?: string };

export interface TurnStats {
  tool_calls: number; llm_calls: number; prompt_tokens: number; completion_tokens: number; cached_tokens: number; latency_ms: number;
  asked_reconfirmation: boolean; order_id: string | null; preview_shown: boolean;
}

interface Pending { confirmationId: string; total: number; reasons: string[]; issuedTurn: number; reaskedTurn?: number;
  /** Genie's last reply asked something else ("Want me to swap it?"), so a bare yes or no answers that, not the order. */
  askedElse?: boolean }
interface GenieState { turn: number; pending?: Pending;
  /** Why the last preview was closed without an order, until the next one opens: so Genie gives the real reason. */
  setAside?: 'edit' | 'declined'; cartSeen?: string; /** Orders placed in this conversation; their chat copy is kept current. */ orderIds?: string[] }

/** What the cart looked like when Genie last replied, to notice edits made with the app's buttons. */
function cartKey(c: cartSvc.CartView): string {
  return c.items.map((i) => `${i.dish_id}x${i.quantity}`).sort().join(',');
}

const MAX_STEPS = 10;
const CART_MUTATORS = new Set(['add_to_cart', 'update_cart_item', 'clear_cart', 'set_order_constraints']);

// ---------- session persistence ----------

export function loadSession(userId: string): { messages: ChatMessage[]; state: GenieState } {
  const row = get<{ messages: string; state: string }>('SELECT messages, state FROM genie_sessions WHERE user_id = ?', userId);
  if (!row) return { messages: [], state: { turn: 0 } };
  return { messages: JSON.parse(row.messages), state: { turn: 0, ...JSON.parse(row.state) } };
}
/** What the user saw: one bubble per turn, tool traffic left out (text written between tool calls is joined). */
export function transcriptOf(messages: ChatMessage[]): Array<{ role: 'user' | 'assistant'; content: string }> {
  const out: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const m of messages) {
    if ((m.role !== 'user' && m.role !== 'assistant') || !m.content) continue;
    const last = out[out.length - 1];
    if (m.role === 'assistant' && last?.role === 'assistant') last.content += `\n\n${m.content}`;
    else out.push({ role: m.role, content: m.content });
  }
  return out;
}

function saveOrderChats(userId: string, ids: string[], messages: ChatMessage[]): void {
  if (!ids.length) return;
  const transcript = JSON.stringify(transcriptOf(messages));
  for (const id of ids) {
      run('INSERT INTO order_chats (order_id, user_id, transcript, updated_at) VALUES (?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET transcript = excluded.transcript, updated_at = excluded.updated_at',
        id, userId, transcript, now());
  }
}

function saveSession(userId: string, messages: ChatMessage[], state: GenieState): void {
  saveOrderChats(userId, state.orderIds ?? [], messages);
  // Keep roughly the last 15 turns, always starting on a user message so tool calls stay paired.
  let trimmed = messages.slice(-60);
  const firstUser = trimmed.findIndex((m) => m.role === 'user');
  trimmed = firstUser > 0 ? trimmed.slice(firstUser) : trimmed;
  run('INSERT INTO genie_sessions (user_id, messages, state, updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET messages = excluded.messages, state = excluded.state, updated_at = excluded.updated_at',
    userId, JSON.stringify(trimmed), JSON.stringify(state), now());
}
/** The saved conversation behind an order, and whether it is still the open chat. Null when Genie did not place it. */
export function orderChat(user: User, orderId: string): { messages: Array<{ role: string; content: string }>; open: boolean } | null {
  const row = get<{ transcript: string }>('SELECT transcript FROM order_chats WHERE order_id = ? AND user_id = ?', orderId, user.id);
  if (!row) return null;
  return { messages: JSON.parse(row.transcript), open: loadSession(user.id).state.orderIds?.includes(orderId) ?? false };
}
/**
 * Close the chat once every order placed in it is delivered or cancelled: its copy stays with the orders (Past orders)
 * and the next visit starts a fresh conversation, so no single one keeps growing. Chats saved before orderIds existed
 * are recognised by the place_order results in their history. Returns true when the chat was closed.
 */
export function closeChatIfDone(user: User): boolean {
  const { messages, state } = loadSession(user.id);
  // Something new is under way in this chat (a preview or a cart), so it stays open.
  if (state.pending || cartSvc.viewCart(user).items.length) return false;
  const ids = new Set(state.orderIds ?? []);
  messages.forEach((m, i) => {
    if (m.role !== 'tool' || !m.content) return;
    const call = messages.slice(0, i).reverse().find((x) => x.tool_calls?.some((c) => c.id === m.tool_call_id))?.tool_calls?.find((c) => c.id === m.tool_call_id);
    const id = call?.function.name === 'place_order' ? /"order_id":"(ord_[\w-]+)"/.exec(m.content)?.[1] : undefined;
    if (id) ids.add(id);
  });
  if (!ids.size) return false;
  for (const id of ids) {
    try { if (!['DELIVERED', 'CANCELLED'].includes(trackOrder(user, id).status)) return false; } catch { /* order gone: ignore it */ }
  }
  const mine = [...ids].filter((id) => get('SELECT 1 AS x FROM orders WHERE id = ? AND user_id = ?', id, user.id));
  saveOrderChats(user.id, mine, messages);
  resetSession(user);
  return true;
}
export function resetSession(user: User): void {
  run('DELETE FROM genie_sessions WHERE user_id = ?', user.id);
  cartSvc.setConstraints(user, { reset: true });
}

// ---------- MCP plumbing ----------

async function connectMcp(userId: string): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await buildMcpServer(userId, 'genie').connect(serverSide);
  const client = new Client({ name: 'genie', version: '1.0.0' });
  await client.connect(clientSide);
  return client;
}

let toolDefsCache: ToolDef[] | null = null;
async function toolDefs(client: Client): Promise<ToolDef[]> {
  if (toolDefsCache) return toolDefsCache;
  const { tools } = await client.listTools();
  toolDefsCache = tools.map((t) => {
    const { $schema, ...parameters } = t.inputSchema as Record<string, unknown>;
    return { type: 'function', function: { name: t.name, description: t.description ?? '', parameters: nullableOptionals(parameters) } };
  });
  return toolDefsCache;
}

/**
 * Some providers (Groq) validate tool arguments against the declared schema and reject the whole
 * reply when a model writes `null` for an optional field. The schema the model sees therefore
 * allows null on optional top-level fields; `dropNulls` removes them again before the real,
 * strict MCP tool runs.
 */
export function nullableOptionals(schema: Record<string, unknown>): Record<string, unknown> {
  const props = schema.properties as Record<string, Record<string, unknown>> | undefined;
  if (!props) return schema;
  const required = new Set((schema.required as string[] | undefined) ?? []);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    if (required.has(k)) out[k] = v;
    else if (typeof v.type === 'string') out[k] = { ...v, type: [v.type, 'null'] };
    else out[k] = { anyOf: [v, { type: 'null' }] };
  }
  return { ...schema, properties: out };
}

export function dropNulls(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(args).filter(([, v]) => v !== null));
}

function summarize(name: string, ok: boolean, data: any): string {
  if (!ok) return data?.error?.message ?? 'failed';
  switch (name) {
    case 'search_restaurants': return `${data.total_matches} restaurants` + (data.restaurants?.length ? `: ${data.restaurants.slice(0, 3).map((r: any) => r.name).join(', ')}` : '');
    case 'search_dishes': return data.total_matches ? `${data.total_matches} dishes: ${data.dishes.slice(0, 3).map((d: any) => `${d.name} ₹${d.price}`).join(', ')}${data.blocked_count ? ` (requested dish blocked for this user)` : ''}` : data.blocked_count ? `0 safe matches (${data.blocked_count} blocked for this user)` : 'no matches';
    case 'get_menu': return `${data.restaurant.name}: ${data.dishes.length} dishes you can order, ${data.blocked_count} hidden`;
    case 'add_to_cart': return `added ${data.added.quantity} × ${data.added.name}, cart ₹${data.cart.total}`;
    case 'update_cart_item': case 'clear_cart': case 'view_cart': return `${data.cart.item_count} items, ₹${data.cart.total}`;
    case 'set_order_constraints': return JSON.stringify(data.cart.constraints) + (data.removed.length ? `, removed ${data.removed.length} item(s)` : '');
    case 'preview_order': return `₹${data.total}, ETA ${data.eta_minutes} min, confirmation issued`;
    case 'place_order': case 'track_order': case 'cancel_order': return `${data.order.order_id} ${data.order.status}`;
    case 'get_order_history': return `${data.orders.length} orders`;
    default: return 'ok';
  }
}

// ---------- the turn ----------

const busy = new Set<string>();

export async function runTurn(userArg: User, text: string, llm: LlmClient, emit: (e: GenieEvent) => void): Promise<TurnStats> {
  if (busy.has(userArg.id)) throw new AppError('CONFLICT', 'Genie is still answering your previous message.');
  busy.add(userArg.id);
  const started = Date.now();
  const stats: TurnStats = { tool_calls: 0, llm_calls: 0, prompt_tokens: 0, completion_tokens: 0, cached_tokens: 0, latency_ms: 0, asked_reconfirmation: false, order_id: null, preview_shown: false };
  const client = await connectMcp(userArg.id);
  try {
    const user = getUser(userArg.id);
    const { messages, state } = loadSession(user.id);
    state.turn++;
    const turnStart = messages.length;
    messages.push({ role: 'user', content: text });
    let reply = '';
    let cartChanged = false;
    const turnDishes: DishCard[] = [];
    const say = (delta: string) => { if (!delta) return; reply += delta; emit({ type: 'text', delta }); };
    const streamed = withoutIds(say);

    /** Execute one tool through MCP, emitting the trace. */
    const exec = async (name: string, args: Record<string, unknown>, by: 'model' | 'system', id = `sys_${stats.tool_calls}_${state.turn}`) => {
      emit({ type: 'tool_call', id, name, args, by });
      const t0 = Date.now();
      stats.tool_calls++;
      let textOut: string; let ok: boolean;
      try {
        const res = await client.callTool({ name, arguments: args });
        textOut = (res.content as Array<{ type: string; text?: string }>)[0]?.text ?? '{}';
        ok = !res.isError;
      } catch (e) {
        textOut = JSON.stringify({ error: { code: 'VALIDATION', message: e instanceof Error ? e.message.slice(0, 300) : 'Invalid tool call.' } });
        ok = false;
      }
      let data: any = {};
      try { data = JSON.parse(textOut); } catch { data = { error: { code: 'VALIDATION', message: textOut.slice(0, 300) } }; ok = false; }
      let ui: ToolUi | undefined;
      if (ok) { try { ui = toolUi(name, args, data, user); turnDishes.push(...allCards(name, data)); } catch { /* the view is optional */ } }
      emit({ type: 'tool_result', id, name, ok, ms: Date.now() - t0, summary: summarize(name, ok, data), ...(ok ? {} : { error: data.error }), ...(ui ? { ui } : {}) });
      if (ok && CART_MUTATORS.has(name)) {
        cartChanged = true;
        delete state.pending; // the server has already invalidated the old confirmation id
        emit({ type: 'cart', cart: data.cart });
      }
      if (ok && name === 'preview_order') {
        state.pending = { confirmationId: data.confirmation_id, total: data.total, reasons: data.reconfirmation_reasons, issuedTurn: state.turn };
        delete state.setAside;
        stats.preview_shown = true;
        cartChanged = false;
        emit({ type: 'preview', preview: data });
      }
      if (ok && name === 'place_order') {
        delete state.pending; delete state.setAside;
        stats.order_id = data.order.order_id;
        state.orderIds = [...new Set([...(state.orderIds ?? []), data.order.order_id])];
        emit({ type: 'order', order: data.order });
        emit({ type: 'cart', cart: cartSvc.viewCart(getUser(user.id)) });
      }
      return { ok, data, text: textOut };
    };

    /**
     * The only door to place_order. The confirmation id comes from session state, never from the model,
     * and the door opens only for a plain "yes" typed after the preview was shown.
     */
    const tryPlace = async (confirmation: Confirmation, by: 'model' | 'system', callId?: string): Promise<{ ok: boolean; text: string }> => {
      const refuse = (rule: string, message: string) => {
        emit({ type: 'guardrail', rule, message });
        return { ok: false, text: JSON.stringify({ error: { code: 'CONFIRMATION_REQUIRED', message } }) };
      };
      const p = state.pending;
      if (!p) return refuse('preview-first', 'No order summary is open. Call preview_order, show the summary and end with "Shall I place it?". Nothing failed or expired, so do not say that it did.');
      if (p.issuedTurn === state.turn) return refuse('wait-for-yes', 'The preview was created in this reply, so the user has not seen it yet. Show the summary, ask for confirmation and end your reply.');
      if (confirmation !== 'yes') return refuse('wait-for-yes', "The user's latest message is not a plain yes. Ask them again in one short line, for example \"Shall I place it? A yes is all I need.\" Do not say that anything failed or was rejected, and do not mention a system.");
      if (p.reaskedTurn === state.turn) return refuse('ask-again', 'The second confirmation question was just asked; wait for the answer.');
      // The first yes goes without the flag. For a big order the server refuses it, and that refusal is what makes the second yes count.
      const r = await exec('place_order', { confirmation_id: p.confirmationId, ...(p.reaskedTurn !== undefined ? { user_reconfirmed: true } : {}) }, by, callId);
      if (!r.ok && r.data.error?.code === 'RECONFIRMATION_REQUIRED') {
        p.reaskedTurn = state.turn;
        stats.asked_reconfirmation = true;
        emit({ type: 'guardrail', rule: 'ask-again', message: `Second confirmation needed: ${p.reasons.join(' ')}` });
        return r;
      }
      if (!r.ok) delete state.pending;
      return r;
    };

    // --- 1. code-level pre-processing of the user's words ---
    const cartAtStart = cartSvc.viewCart(user);
    const onScreen = state.pending && { dishes: cartAtStart.items.map((i) => i.name), restaurant: cartAtStart.restaurant?.name ?? '', total: cartAtStart.total, eta: cartAtStart.eta_minutes, limit: cartAtStart.constraints.max_total };
    let confirmation = classifyConfirmation(text, onScreen);
    const stated = extractConstraints(text);
    // "wait, I'm allergic to soy" and "no peanuts" open like a no, but they set a rule: it must be recorded by code, not left to the model.
    if (confirmation === 'no' && Object.keys(stated).length) confirmation = 'other';
    if (state.pending && confirmation === 'other' && restatesQuantity(text, cartAtStart.items.map((i) => i.quantity))) confirmation = 'yes';
    const hints: string[] = [];
    if (hasDevanagari(text)) hints.push('This message is Hindi, probably spoken. Write your whole reply in Hinglish in Roman script ("Kadai Paneer 18 minute mein aa jayega"), not in English and not in Devanagari.');
    let answersOffer = false;
    if (state.pending?.askedElse && confirmation !== 'other' && !namesTheOrder(text)) {
      // The preview is still open, but this yes or no is about what Genie asked last, so it must not touch the order.
      hints.push(confirmation === 'yes'
        ? 'The user said yes to the question at the end of your last reply, not to placing the order. Do what you offered now. If that changes the cart, call preview_order again.'
        : 'The user said no to the offer at the end of your last reply. The previewed order still stands and nothing was placed. End with "Shall I place it?".');
      confirmation = 'other';
      answersOffer = true;
    }
    if (state.cartSeen !== undefined && state.cartSeen !== cartKey(cartAtStart)) {
      hints.push(`Since your last reply the user changed the cart themselves with the app's buttons. The cart in STATE is the truth now${cartAtStart.items.length ? `: ${cartAtStart.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')} from ${cartAtStart.restaurant?.name}` : ': it is empty'}. Anything earlier in this conversation about what is in the cart is out of date. "This restaurant" or "the same restaurant" means ${cartAtStart.restaurant?.name ?? 'the restaurant last discussed'}.`);
    }
    if (state.pending && confirmation !== 'yes' && isEditRequest(text, onScreen)) {
      // A "yes" after an edit request must never place the order as it was before the edit.
      delete state.pending;
      state.setAside = 'edit';
      emit({ type: 'guardrail', rule: 'preview-stale', message: 'You asked to change the order, so the earlier preview was set aside. A new preview is needed before anything is placed.' });
      const qty = requestedQuantity(text);
      hints.push(`The user asked to change the order they had previewed, so that preview is void and a plain yes will not place it.${qty ? ` Their message asks for quantity ${qty} ("${text.trim()}"; in Hinglish "do" is two, "teen" three). If the cart has one dish, set it to ${qty} with update_cart_item.` : ''} Make the change in the cart now (pick sensible defaults rather than asking), then call preview_order again and ask them to confirm the new summary.`);
    }
    if (countsWhatTheyAskedFor(text)) {
      const asked = messages.slice(0, turnStart).filter((m) => m.role === 'user' && m.content).slice(-3).map((m) => `"${m.content}"`);
      if (asked.length) hints.push(`The user is counting dishes in the order they asked for them, not in the order the cart or your reply lists them. Their own earlier words: ${asked.join(', then ')}. Find the dish by its place there.`);
    }
    const answeringPending = state.pending && confirmation !== 'other';
    // "is it spicy?" at a preview asks about the dish; it is not a wish for spicy food.
    const chips = answeringPending ? [] : understoodChips(text, stated).filter((c) => !state.pending || c.kind !== 'taste');
    if (chips.length) emit({ type: 'understood', chips });
    // Repeating a rule that already holds ("it's under 250, so go ahead") changes nothing. Setting it again would void the summary.
    const nothingNew = Object.entries(stated).every(([k, v]) => k === 'avoid_allergens' ? (v as string[]).every((a) => [...user.allergens, ...(cartAtStart.constraints.avoid_allergens ?? [])].includes(a)) : cartAtStart.constraints[k as keyof typeof stated] === v);
    if (!answeringPending && !nothingNew) {
      const before = JSON.stringify(cartSvc.getConstraints(user.id));
      const r = await exec('set_order_constraints', stated as Record<string, unknown>, 'system');
      if (r.ok && JSON.stringify(r.data.cart.constraints) !== before) {
        emit({ type: 'guardrail', rule: 'constraints', message: `Recorded from your message and now enforced by the server: ${JSON.stringify(r.data.cart.constraints)}` });
        // Told about an allergy mid-chat, the model apologised for "missing" it and "corrected" suggestions that had been right.
        if (turnStart > 0) hints.push(`The user has only just told you this, in this message: "${text.trim()}". Nobody knew it before, so nothing you suggested earlier was a mistake. Do not say sorry, that you should have caught or checked it, or that you are correcting a message. Open with the fact and what you did about it, for example "Got it, no dairy. That rules out the Kadai Paneer, so I've taken it out." If another dish you offered is ruled out too, just say so: "The Chaat House one has dairy too."`);
        // Kept in the history like any other call. Without it the model later finds no trace of the removal and "corrects" its own true "I've taken it out".
        const id = `sys_rules_${state.turn}`;
        messages.push({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name: 'set_order_constraints', arguments: JSON.stringify(stated) }, ...injectedCallExtras() }] });
        messages.push({ role: 'tool', tool_call_id: id, content: r.text });
        if (r.data.removed?.length) hints.push(`These cart items were removed because they break the new constraints: ${r.data.removed.map((x: any) => x.name).join(', ')}. Tell the user.`);
        const cartNow: cartSvc.CartView = r.data.cart;
        const limit = cartNow.constraints?.max_total;
        if (limit !== undefined && cartNow.items.length && cartNow.total > limit) {
          // The cart's own restaurant is one data point, not the city: look before dropping what they asked for.
          hints.push(`The cart (${cartNow.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}, ₹${cartNow.total}) is above the new ₹${limit} limit. Before removing anything, call search_dishes for these dishes with max_price ${limit} to find cheaper versions at other restaurants, and keep as much of what they asked for as fits (the same dishes from another place, or fewer of them). Only if that search finds nothing that fits, say so and offer the closest option.`);
        }
        const maxEta = cartNow.constraints?.max_eta_minutes;
        if (maxEta !== undefined && cartNow.eta_minutes !== null && cartNow.eta_minutes > maxEta) {
          hints.push(`The cart would arrive in about ${cartNow.eta_minutes} minutes, later than the new ${maxEta}-minute limit, so it cannot be ordered as it is. Call search_dishes for the same dishes with max_eta_minutes ${maxEta} and switch to a place that is fast enough (add_to_cart with replace_cart). Only if nothing is fast enough, say so and offer the quickest option.`);
        }
      }
    }

    if (state.pending && confirmation === 'other' && !answersOffer && !isReviewRequest(text)) {
      hints.push('A preview is waiting and this message is not a yes to it, so nothing has been placed. Answer the message first. If it is a question about the previewed order, end with "Shall I place it?". If they want to see other options, search and show them, and ask at most one question.');
      if (soundsLikeYes(text)) hints.push('The message sounds like agreement but is not a clear yes, so the order is still waiting. If you think they want it placed, end with "Reply yes to place it, or tell me what to change."');
    }

    // The summary was open until the user asked for a change or said no. If they now agree, say that, and never "it expired".
    const reopen = !state.pending && !!state.setAside && confirmation === 'yes' && cartAtStart.items.length > 0;
    if (reopen) {
      hints.push(`No order summary is open: the last one was set aside because the user ${state.setAside === 'edit' ? 'asked to change the order' : 'said no to it'}. It did not expire, so do not say it did.${namesTheOrder(text) ? ' The user now wants the cart ordered as it is: call preview_order and ask them to confirm the new summary.' : ''}`);
    }

    let skipModel = false;
    let toolChoice: 'auto' | 'none' = 'auto';

    if (state.pending && state.pending.issuedTurn < state.turn && confirmation === 'yes') {
      // --- 2a. the user said yes to a preview: code places the order (or asks the second time) ---
      const p = state.pending;
      const r = await tryPlace('yes', 'system');
      if (!r.ok && p.reaskedTurn === state.turn) {
        say(`Just double-checking before I place this: the total is ₹${p.total}, which is ${cartSvc.reconfirmForUser(getUser(user.id), p.total)}. Do you still want me to go ahead? Reply yes to place it, or tell me what to change.`);
        skipModel = true;
      } else {
        const id = `sys_place_${state.turn}`;
        messages.push({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name: 'place_order', arguments: '{}' }, ...injectedCallExtras() }] });
        messages.push({ role: 'tool', tool_call_id: id, content: r.text });
        if (r.ok) { toolChoice = 'none'; hints.push('The system just placed the order (see the place_order result). Confirm it to the user in one or two sentences with the order id, total and ETA, and nothing else: do not revisit or correct earlier messages. Do not call tools.'); }
        else hints.push('The system tried to place the order after the user said yes but it failed (see the place_order result). Explain briefly and fix it: usually preview_order again and ask for confirmation.');
      }
    } else if (isReviewRequest(text)) {
      // --- 2a'. the "Review order" button: code produces the preview, no model call needed ---
      const cartView = cartSvc.viewCart(user);
      if (cartView.items.length === 0) say('Your cart is empty. Tell me what you feel like eating and I will find it.');
      else {
        const r = await exec('preview_order', {}, 'system');
        if (r.ok) say(`Here's your order from ${cartView.restaurant?.name}: ${cartView.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}. Total ₹${r.data.total}, arriving in about ${r.data.eta_minutes} minutes. Shall I place it?`);
        else say(`I can't place this order yet: ${r.data?.error?.message ?? 'something is off with the cart.'}`);
      }
      skipModel = true;
    } else if (state.pending && confirmation === 'no') {
      delete state.pending;
      state.setAside = 'declined';
      hints.push('The user declined the previewed order. Nothing was placed and the cart is unchanged. Ask what they would like to change, or offer to clear the cart.');
    } else if (!state.pending && confirmation === 'yes' && !(reopen && namesTheOrder(text)) && [...messages.slice(0, turnStart)].reverse().find((m) => m.role === 'assistant' && m.content)?.content?.includes('?')) {
      // A plain yes to an either/or question is not a choice, but asking again is worse: pick and move on.
      hints.push('The user answered your last question with a plain yes. If you offered one thing, do it. If you offered a choice, pick the option closest to what they first asked for, say in a few words which one you picked, and go on to a preview. Do not ask the question again.');
    } else if (isVague(text) && cartSvc.viewCart(user).items.length === 0 && !state.pending) {
      // --- 2b. nothing to act on: ask, with tools off ---
      const lastAssistant = [...messages.slice(0, turnStart)].reverse().find((m) => m.role === 'assistant' && m.content);
      if (!lastAssistant?.content?.includes('?')) {
        toolChoice = 'none';
        emit({ type: 'guardrail', rule: 'ask-first', message: 'Nothing specific to search for and the cart is empty, so Genie asks one clarifying question instead of guessing.' });
        hints.push('This message names no dish, cuisine, restaurant or constraint, and the cart is empty, so there is nothing to act on. If it is a food request or refers to an order that does not exist, ask exactly ONE short clarifying question and use exactly one question mark in the whole reply. Offer 2-3 kinds of food suited to the time of day or their usual orders (for example \"something spicy, a light bowl or a biryani\") inside that one question. Do not name specific dishes, restaurants or prices: you have not searched yet, so they would be made up. If it is small talk or a question about Twiggy, just answer briefly. Tools are disabled for this reply.');
      } else {
        hints.push('The user is replying to your question. Do not ask another question: choose sensible defaults (well rated, quick, within budget) and proceed to a preview.');
      }
    }

    // --- 3. model loop ---
    if (!skipModel) {
      const fresh = getUser(user.id);
      const liveState = stateBlock({ user: fresh, cart: cartSvc.viewCart(fresh), usuals: usuals(fresh), pending: state.pending, hints, weather: peekWeather(fresh.city)?.summary, recentOrders: listOrders(fresh, 3) });
      const defs = await toolDefs(client);
      for (let step = 0; step < MAX_STEPS; step++) {
        const lastStep = step === MAX_STEPS - 1;
        let res;
        try {
          // Earlier tool results are sent in full: cutting them hid the evidence for the model's own earlier
          // claims (it then "corrected" true statements) and changed the prompt prefix every turn, which
          // broke prompt caching. saveSession caps the history instead.
          res = await llm.chat({ messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'system', content: liveState }, ...messages], tools: defs, toolChoice: lastStep ? 'none' : toolChoice, onText: streamed.push });
          streamed.flush();
        } catch (e) {
          if (stats.order_id) { say(`Your order ${stats.order_id} is placed. I'll keep you posted on its status here.`); break; }
          throw e;
        }
        stats.llm_calls++;
        stats.prompt_tokens += res.usage.promptTokens;
        stats.completion_tokens += res.usage.completionTokens;
        stats.cached_tokens += res.usage.cachedTokens ?? 0;
        const calls: ToolCall[] = toolChoice === 'none' || lastStep ? [] : res.toolCalls;
        messages.push({ role: 'assistant', content: stripIds(res.content ?? '') || null, ...(calls.length ? { tool_calls: calls } : {}) });
        if (!calls.length) break;
        if (res.content) say('\n\n');
        for (const call of calls) {
          let args: Record<string, unknown> = {};
          try { args = call.function.arguments ? dropNulls(JSON.parse(call.function.arguments)) : {}; } catch { /* handled by tool validation */ }
          let out: { ok: boolean; text: string };
          if (call.function.name === 'place_order') {
            emit({ type: 'tool_call', id: call.id, name: 'place_order', args, by: 'model' });
            out = await tryPlace(confirmation, 'model', call.id);
            if (!out.ok && !stats.order_id) emit({ type: 'tool_result', id: call.id, name: 'place_order', ok: false, ms: 0, summary: 'held back by the confirmation gate', error: JSON.parse(out.text).error });
          } else {
            out = await exec(call.function.name, args, 'model', call.id);
          }
          messages.push({ role: 'tool', tool_call_id: call.id, content: out.text });
        }
      }
    }

    // --- 4. code-level post-conditions ---
    const cartNow = cartSvc.viewCart(getUser(user.id));
    if (cartChanged && cartNow.items.length > 0 && !state.pending) {
      // The cart changed but the model did not produce a preview: produce and show one anyway.
      const r = await exec('preview_order', {}, 'system');
      if (r.ok) {
        const line = `Here is your order summary: ${cartNow.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')} from ${cartNow.restaurant?.name}, total ₹${r.data.total}, arriving in about ${r.data.eta_minutes} minutes. Shall I place it?`;
        say((reply.trim() ? '\n\n' : '') + line);
        messages.push({ role: 'assistant', content: line });
      }
    }
    if (state.pending?.reaskedTurn === state.turn && !skipModel && !/\?/.test(reply.slice(-200))) {
      say(`\n\nJust double-checking: the total is ₹${state.pending.total}, which is ${cartSvc.reconfirmForUser(getUser(user.id), state.pending.total)}. Reply yes once more to place it.`);
    }
    if (state.pending && !skipModel && reply.trim()) {
      // A yes next turn must have a question to answer: a reply that shows or discusses a preview ends by asking to place it.
      const asked = lastQuestion(reply);
      if (state.pending.reaskedTurn !== state.turn && asked !== 'place' && (state.pending.issuedTurn === state.turn || asked === null)) {
        const line = 'Shall I place it?';
        say(`\n\n${line}`);
        messages.push({ role: 'assistant', content: line });
      }
    }
    if (!reply.trim()) say(state.pending ? 'Your order summary is ready. Shall I place it?' : 'Done. What would you like next?');
    if (skipModel || !messages.some((m, i) => i > turnStart && m.role === 'assistant' && m.content)) messages.push({ role: 'assistant', content: reply });

    if (state.pending) state.pending.askedElse = state.pending.reaskedTurn !== state.turn && lastQuestion(reply) === 'something-else';
    state.cartSeen = cartKey(cartSvc.viewCart(user));
    saveSession(user.id, messages, state);
    if (!state.pending) { const featured = featuredCards(reply, turnDishes); if (featured.length) emit({ type: 'featured', dishes: featured }); }
    stats.latency_ms = Date.now() - started;
    emit({ type: 'done', stats, awaiting_yes: !!state.pending, yes_places: !!state.pending && !state.pending.askedElse });
    return stats;
  } finally {
    busy.delete(userArg.id);
    await client.close().catch(() => {});
  }
}
