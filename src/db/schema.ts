/** SQLite schema. Every user-owned row carries user_id and every query in the services filters on it. */
export const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT UNIQUE,                 -- NULL for eval users
  password_hash TEXT,                        -- scrypt, NULL for eval users
  name          TEXT NOT NULL,
  diet          TEXT NOT NULL CHECK (diet IN ('veg','jain','eggetarian','nonveg')),
  allergens     TEXT NOT NULL DEFAULT '[]',  -- JSON array of canonical tags
  budget        INTEGER CHECK (budget IS NULL OR budget > 0),
  city          TEXT NOT NULL,
  address       TEXT NOT NULL,
  lat           REAL NOT NULL,
  lng           REAL NOT NULL,
  is_eval       INTEGER NOT NULL DEFAULT 0,
  role          TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','developer')),
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash   TEXT PRIMARY KEY,             -- sha256 of the bearer token; the token itself is never stored
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('session','api','eval')),
  label        TEXT,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  last_used_at INTEGER,
  grant_id     TEXT                          -- set on access tokens an assistant got through OAuth (oauth_grants.id)
);
CREATE INDEX IF NOT EXISTS idx_tokens_user ON auth_tokens(user_id);

-- OAuth for /mcp (services/oauth.ts). Codes and tokens are stored as SHA-256 only.
CREATE TABLE IF NOT EXISTS oauth_clients (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, redirect_uris TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER
);
CREATE TABLE IF NOT EXISTS oauth_requests (   -- waiting for the user's answer on /connect
  id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, state TEXT, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, expires_at INTEGER NOT NULL,
  grant_id TEXT                               -- set once used; a second use ends that grant
);
CREATE TABLE IF NOT EXISTS oauth_grants (     -- one connected assistant
  id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_hash TEXT NOT NULL UNIQUE, previous_hash TEXT, rotated_at INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_grants_user ON oauth_grants(user_id);

CREATE TABLE IF NOT EXISTS restaurants (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, cuisine TEXT NOT NULL,
  description TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, rating REAL NOT NULL,
  open_hours TEXT NOT NULL, is_open INTEGER NOT NULL, price_band INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);

CREATE TABLE IF NOT EXISTS dishes (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  name TEXT NOT NULL,
  veg_type TEXT NOT NULL CHECK (veg_type IN ('veg','egg','nonveg')),
  jain_friendly INTEGER NOT NULL,
  spice_level INTEGER NOT NULL,
  allergens TEXT NOT NULL DEFAULT '[]',
  price INTEGER NOT NULL,
  prep_minutes INTEGER NOT NULL,
  rating REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes(restaurant_id);

-- One open cart per user, tied to one restaurant.
CREATE TABLE IF NOT EXISTS carts (
  user_id       TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT REFERENCES restaurants(id),
  constraints   TEXT NOT NULL DEFAULT '{}',  -- per-order constraints the user stated (JSON)
  updated_at    INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS cart_items (
  user_id  TEXT NOT NULL REFERENCES carts(user_id) ON DELETE CASCADE,
  dish_id  TEXT NOT NULL REFERENCES dishes(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  note     TEXT,
  -- A friend's dish from a group order that the host approved although it is outside the host's diet or
  -- allergens. Only importGroup sets it; such a line skips the host's food rules and nothing else.
  for_guest TEXT,
  -- The friends eating this line and what each told us they avoid (JSON: [{name, diet, allergens}]). Checked on
  -- add, preview and place like the host's own rules, whether or not the host approved the dish.
  guest_rules TEXT,
  PRIMARY KEY (user_id, dish_id)
);

-- preview_order writes a row here; place_order consumes it exactly once.
CREATE TABLE IF NOT EXISTS confirmations (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_hash   TEXT NOT NULL,                 -- fingerprint of restaurant + items + prices + address
  total       INTEGER NOT NULL,
  reconfirm_reasons TEXT NOT NULL DEFAULT '[]',
  reconfirm_asked_at INTEGER,                -- when place_order first answered RECONFIRMATION_REQUIRED
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  used_at     INTEGER,
  superseded  INTEGER NOT NULL DEFAULT 0,
  order_id    TEXT
);
CREATE INDEX IF NOT EXISTS idx_confirmations_user ON confirmations(user_id);

CREATE TABLE IF NOT EXISTS orders (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id   TEXT NOT NULL REFERENCES restaurants(id),
  restaurant_name TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')),
  total           INTEGER NOT NULL,
  eta_minutes     INTEGER NOT NULL,
  address         TEXT NOT NULL,             -- snapshot of the profile address at order time
  placed_at       INTEGER NOT NULL,
  schedule        TEXT NOT NULL,             -- JSON: status -> due timestamp (ms), fixed at placement
  confirmation_id TEXT NOT NULL UNIQUE REFERENCES confirmations(id),
  finished_at     INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, placed_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_active ON orders(status);

CREATE TABLE IF NOT EXISTS order_items (
  order_id   TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  dish_id    TEXT NOT NULL,
  name       TEXT NOT NULL,
  unit_price INTEGER NOT NULL,
  quantity   INTEGER NOT NULL,
  note       TEXT,
  PRIMARY KEY (order_id, dish_id)
);

CREATE TABLE IF NOT EXISTS order_events (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status   TEXT NOT NULL,
  at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_order ON order_events(order_id);

CREATE TABLE IF NOT EXISTS genie_sessions (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  messages   TEXT NOT NULL DEFAULT '[]',
  state      TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);

-- A read-only copy of the Genie conversation that led to each order, shown under Past orders.
CREATE TABLE IF NOT EXISTS order_chats (
  order_id   TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  transcript TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- One row per MCP tool call (Genie's and outside agents'), for the developer console's live traffic view.
-- No foreign key: the record outlives a deleted test user.
CREATE TABLE IF NOT EXISTS tool_calls (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         INTEGER NOT NULL,
  source     TEXT NOT NULL CHECK (source IN ('outside','genie')),
  user_id    TEXT NOT NULL,
  is_eval    INTEGER NOT NULL,
  tool       TEXT NOT NULL,
  ok         INTEGER NOT NULL,
  error_code TEXT,
  ms         INTEGER NOT NULL,
  args       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tool_calls_at ON tool_calls(at);

-- Group orders: friends add items from a shared link, the host pulls them into their own cart.
CREATE TABLE IF NOT EXISTS group_orders (
  code          TEXT PRIMARY KEY,
  host_user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  status        TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
  created_at    INTEGER NOT NULL,
  -- Set when the host called the group off before ordering (status is then CLOSED too).
  cancelled_at  INTEGER
);
-- A friend in a group order: their own diet and allergies, asked before they can add a dish. The key is handed to
-- their browser once, so nobody else with the link can loosen their rules or change their dishes.
CREATE TABLE IF NOT EXISTS group_guests (
  code       TEXT NOT NULL REFERENCES group_orders(code) ON DELETE CASCADE,
  name       TEXT NOT NULL COLLATE NOCASE,
  diet       TEXT NOT NULL,
  allergens  TEXT NOT NULL,
  key_hash   TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (code, name)
);
CREATE TABLE IF NOT EXISTS group_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT NOT NULL REFERENCES group_orders(code) ON DELETE CASCADE,
  guest_name TEXT NOT NULL,
  dish_id    TEXT NOT NULL REFERENCES dishes(id),
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  created_at INTEGER NOT NULL
);
`;
