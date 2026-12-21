export interface User { id: string; email: string | null; name: string; diet: string; allergens: string[]; budget: number | null; city: string; address: string; lat: number; lng: number }
export interface CartLine { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number; veg_type: string; spice_level: number; allergens: string[]; note: string | null }
export interface Cart {
  restaurant: { id: string; name: string; city: string; is_open: boolean } | null; items: CartLine[]; item_count: number; total: number;
  eta_minutes: number | null; delivery_address: string; budget: number | null; warnings: string[];
  constraints: { avoid_allergens?: string[]; diet?: string; max_total?: number; max_eta_minutes?: number };
}
export interface Order {
  order_id: string; status: string; restaurant: { id: string; name: string }; items: Array<{ name: string; quantity: number; line_total: number }>;
  total: number; eta_minutes: number; placed_at: string; estimated_delivery_at: string; can_cancel: boolean; next_status_in_seconds: number | null;
  timeline: Array<{ status: string; at: string }>;
}
export interface Preview { confirmation_id: string; cart: Cart; total: number; eta_minutes: number; requires_reconfirmation: boolean; reconfirmation_reasons: string[] }
export interface Group {
  code: string; status: string; host_name: string; restaurant: { id: string; name: string; cuisine: string; city: string; rating: number };
  items: Array<{ id: number; guest_name: string; dish_id: string; name: string; quantity: number; line_total: number }>; total: number;
  menu?: Array<{ id: string; name: string; veg_type: string; jain_friendly: boolean; spice_level: number; allergens: string[]; price: number; rating: number }>;
}

export class ApiError extends Error { constructor(message: string, public code: string, public status: number) { super(message); } }

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers: opts.body === undefined ? {} : { 'content-type': 'application/json' },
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
  | { type: 'tool_result'; id: string; name: string; ok: boolean; ms: number; summary: string; error?: { code: string; message: string } }
  | { type: 'guardrail'; rule: string; message: string }
  | { type: 'cart'; cart: Cart }
  | { type: 'preview'; preview: Preview }
  | { type: 'order'; order: Order }
  | { type: 'done'; stats: { tool_calls: number; llm_calls: number; latency_ms: number; prompt_tokens: number; completion_tokens: number } }
  | { type: 'error'; message: string };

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

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
export const ALLERGENS = ['dairy', 'gluten', 'soy', 'peanut', 'tree_nut', 'egg', 'shellfish', 'fish'];
export const pretty = (s: string) => s.replace(/_/g, ' ');
