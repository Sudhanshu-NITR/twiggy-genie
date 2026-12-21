/**
 * Leniency shim for MCP clients that guess argument names. The published schemas stay strict and typed;
 * this only renames well-known aliases (dishId, id, qty, ...) and coerces "2" to 2 before validation.
 */
const snake = (k: string) => k.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/-/g, '_').toLowerCase();

const COMMON: Record<string, string> = { qty: 'quantity', count: 'quantity', q: 'query', search: 'query', text: 'query', keyword: 'query', veg: 'veg_only', vegetarian: 'veg_only',
  max_eta: 'max_eta_minutes', eta: 'max_eta_minutes', max_delivery_minutes: 'max_eta_minutes', price_max: 'max_price', max_cost: 'max_price', rating: 'min_rating',
  restaurant: 'restaurant_id', dish: 'dish_id', item_id: 'dish_id', confirmation: 'confirmation_id', confirm_id: 'confirmation_id', order: 'order_id', reconfirmed: 'user_reconfirmed' };
const ID_FOR: Record<string, string> = { get_menu: 'restaurant_id', add_to_cart: 'dish_id', update_cart_item: 'dish_id', place_order: 'confirmation_id', track_order: 'order_id', cancel_order: 'order_id' };
const NUMERIC = new Set(['quantity', 'max_price', 'min_price', 'min_rating', 'max_eta_minutes', 'min_spice', 'max_spice', 'limit', 'max_total']);
const BOOLEAN = new Set(['veg_only', 'include_closed', 'include_blocked', 'replace_cart', 'user_reconfirmed', 'reset']);

export function normalizeToolArgs(tool: string, args: unknown): unknown {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return args;
  const out: Record<string, unknown> = {};
  for (const [rawKey, value] of Object.entries(args as Record<string, unknown>)) {
    let key = snake(rawKey);
    if (key === 'id' && ID_FOR[tool]) key = ID_FOR[tool]!;
    key = COMMON[key] ?? key;
    if (out[key] !== undefined) continue;
    let v = value;
    if (typeof v === 'string' && NUMERIC.has(key) && v.trim() !== '' && Number.isFinite(Number(v))) v = Number(v);
    if (typeof v === 'string' && BOOLEAN.has(key) && /^(true|false)$/i.test(v)) v = /^true$/i.test(v);
    out[key] = v;
  }
  return out;
}

/** Apply the shim to a JSON-RPC request body (single message or batch) in place. */
export function normalizeRpcBody(body: unknown): void {
  for (const msg of Array.isArray(body) ? body : [body]) {
    const m = msg as { method?: string; params?: { name?: string; arguments?: unknown } };
    if (m?.method === 'tools/call' && m.params?.name) m.params.arguments = normalizeToolArgs(m.params.name, m.params.arguments ?? {});
  }
}
