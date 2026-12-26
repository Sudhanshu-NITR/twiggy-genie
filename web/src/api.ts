export interface User { id: string; email: string | null; name: string; role: 'customer' | 'developer'; guest: boolean; diet: string; allergens: string[]; budget: number | null; city: string; address: string; lat: number; lng: number }
export interface CartLine { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number; veg_type: string; spice_level: number; allergens: string[]; prep_minutes: number; note: string | null; for_guest?: string | null }
export interface Cart {
  restaurant: { id: string; name: string; city: string; is_open: boolean } | null; items: CartLine[]; item_count: number; total: number;
  eta_minutes: number | null; delivery_address: string; budget: number | null; warnings: string[];
  constraints: { avoid_allergens?: string[]; diet?: string; max_total?: number; max_eta_minutes?: number };
}
export interface Order {
  order_id: string; status: string; restaurant: { id: string; name: string }; items: Array<{ name: string; quantity: number; line_total: number }>;
  total: number; delivery_address: string; eta_minutes: number; placed_at: string; estimated_delivery_at: string; can_cancel: boolean; next_status_in_seconds: number | null;
  timeline: Array<{ status: string; at: string }>;
}
export interface Preview { confirmation_id: string; expires_at: string; expires_in_seconds: number; cart: Cart; total: number; eta_minutes: number; requires_reconfirmation: boolean; reconfirmation_reasons: string[] }
export interface Group {
  code: string; status: string; host_name: string; host_rules: string; restaurant: { id: string; name: string; cuisine: string; city: string; rating: number };
  /** outside_rules: why the dish is outside the host's food rules ("not vegetarian"); it goes in the cart only if the host includes it. */
  items: Array<{ id: number; guest_name: string; dish_id: string; name: string; quantity: number; line_total: number; outside_rules?: string }>; total: number;
  /** Host only: the limit the host set for this order, if any. */
  order_limit?: number | null;
  /** Host only: what each friend told us they eat and avoid, in words ("" = anything). */
  guests?: Array<{ name: string; rules: string }>;
  /** The friend's own answers, only for the browser that gave them. */
  you?: { name: string; diet: string; allergens: string[] };
  menu?: Array<{ id: string; name: string; veg_type: string; jain_friendly: boolean; spice_level: number; allergens: string[]; price: number; rating: number; outside_rules?: string; not_for_you?: string }>;
}

export interface DishCard {
  id: string; name: string; restaurant_id: string; restaurant_name: string; price: number;
  eta_minutes: number; prep_minutes: number; spice_level: number; veg_type: string; jain_friendly: boolean; rating: number; allergens: string[];
}
export interface RestaurantCard {
  id: string; name: string; cuisine: string; rating: number; price_min: number; price_max: number;
  eta_minutes: number | null; dish_count: number; photo_dish: string | null;
}
export interface ToolUi {
  restaurants_checked?: number; matches?: number; dishes?: DishCard[]; restaurants?: RestaurantCard[];
  skipped?: { count: number; allergens: string[]; diet: boolean };
  suspicious_notes?: number; restaurant_name?: string; added?: { name: string; quantity: number }; removed?: string[];
}
export interface UnderstoodChip { label: string; kind: 'taste' | 'budget' | 'eta' | 'allergen' | 'diet' }
export interface Meta { cities: string[]; cuisines: string[]; high_value_threshold: number; confirmation_ttl_seconds: number }
export interface Usuals { usual_dishes: Array<{ dish_id: string; name: string; restaurant_id: string; restaurant_name: string; times_ordered: number; usual_quantity: number }> }

export class ApiError extends Error { constructor(message: string, public code: string, public status: number) { super(message); } }

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers: { ...(opts.body === undefined ? {} : { 'content-type': 'application/json' }), ...opts.headers },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data?.error?.message ?? `Request failed (${res.status})`, data?.error?.code ?? 'ERROR', res.status);
  return data as T;
}

export type GenieEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_call'; id: string; name: string; args: unknown; by: 'model' | 'system' }
  | { type: 'tool_result'; id: string; name: string; ok: boolean; ms: number; summary: string; error?: { code: string; message: string }; ui?: ToolUi }
  | { type: 'understood'; chips: UnderstoodChip[] }
  | { type: 'guardrail'; rule: string; message: string }
  | { type: 'cart'; cart: Cart }
  | { type: 'preview'; preview: Preview }
  | { type: 'order'; order: Order }
  | { type: 'featured'; dishes: DishCard[] }
  | { type: 'done'; stats: { tool_calls: number; llm_calls: number; latency_ms: number; prompt_tokens: number; completion_tokens: number }; awaiting_yes: boolean; yes_places: boolean }
  | { type: 'error'; message: string; ref?: string; code?: string };

/** POST a chat message and read Genie's reply as a stream of server-sent events. */
export async function streamChat(message: string, onEvent: (e: GenieEvent) => void): Promise<void> {
  const res = await fetch('/api/genie/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message }), credentials: 'same-origin' });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data?.error?.message ?? 'Genie is unavailable.', data?.error?.code ?? 'ERROR', res.status);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sep: number;
    while ((sep = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      const data = block.split('\n').find((l) => l.startsWith('data:'));
      if (data) { try { onEvent(JSON.parse(data.slice(5))); } catch { /* ignore malformed frame */ } }
    }
  }
}

export const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
export const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'shellfish', 'egg', 'fish'];

/** Client-side navigation without a router library. */
export function go(path: string): void {
  if (location.pathname + location.search + location.hash !== path) history.pushState(null, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
  scrollTo(0, 0);
}
