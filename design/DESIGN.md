# Twiggy Genie — design bundle for Claude Code


You (Claude Code) built the backend and know what it can do. This file sets the **look** and a few **product rules**. Everything else (which features go where, flow order, extra features, states) is your call. Where a suggestion here clashes with what the backend actually supports, follow the backend and tell me what you changed.

This is a single bundle file. **First step: split it into real files** in a `design/` folder:
- `design/DESIGN.md`: this brief (sections 1–3)
- `design/tokens-v2.css` (light and dark themes, tactile controls; replaced the original `tokens.css`) and `design/tailwind-theme.css`. These are the only colours, fonts, radii and shadows allowed.
- `design/screens/*.html`: from section 5, one file per screen, using the filename in each heading. They are real HTML + Tailwind: open them in a browser to see them, and copy spacing, sizes and class patterns from the code. They are examples of the style, not pixel specs.

---

## 1. Locked: follow exactly

### 1.1 Visual system ("Warm Bento")
- **Background** cream `#f7f1e6`. **Content lives in white tiles** (radius 20px, the one tile shadow in `tokens-v2.css`). Pressable controls get the raised and pressed look from `CLAUDE-UPGRADE.md`; nothing else gets a shadow.
- **Desktop = bento grid**: 12 columns, 16px gaps, tiles of different sizes. One big "hero" tile (usually chat, 8 cols, spans 2 rows), a tall side tile (cart/progress, 4 cols) and small square stat tiles (2 cols) with **one big confident number** (40–52px, weight 800) and a short label.
- **Mobile = the same tiles stacked in one column**, a sticky mini-cart bar above the message box.
- **Font**: Plus Jakarta Sans everywhere (400–800). Headings and numbers are bold (700–800); labels are 12–13px in `--mute`. Monospace **only** in the developer console.
- **Colour roles (do not swap):**
  - Saffron = the single primary action on a view ("Review order", "Yes, place order", "Continue"). Never decoration.
  - Leaf green = veg dot, success ticks, "Safe for you".
  - Chilli red = spice icons, allergens, errors, cancel.
  - Ink = user chat bubble (ink background, white text, 20px radius with a smaller bottom-right corner), dark secondary buttons.
  - Amber (soft tile) = gentle warnings ("Big order?").
- **Indian food cues**: veg = green dot in a green-outlined square/circle, non-veg = red; spice as 0–5 chillies; prices as `₹189` (no decimals); times as "Arrives in ~24 min".
- Chips and buttons are pills. Dish cards: photo on top (~112px), 16px radius, 1px `--line` border, no shadow.

### 1.2 Avoid (this is what makes UI look "AI-generated")
- No purple/blue gradients, glassmorphism, neon glows, glowing orbs, sparkle ✨ icons for "AI".
- No default shadcn grey look; no `rounded-lg` + `shadow-md` on everything.
- No new colours outside `tokens-v2.css`. No more than one saffron button per view.
- No generic hero text like "Your AI-powered food companion". Write like a friendly waiter.
- No even 3-column grids of identical cards for the whole page. Vary tile sizes.

### 1.3 Two areas: customer vs developer
- **Customer app**: plain everyday language only. Never show tool names, "MCP", "token", "confirmation id", "latency", JSON or status codes.
- **Developer side only**: anything about tests, evals, traces or connecting other assistants. The front page may say what a customer can count on in plain words (no scores) and link to `/dev` ("How we test Genie →"). Its "For developers" card ("Use Twiggy inside your AI assistant") is the one exception: it is the way in to the developer side.
- **Developer console** (separate route, e.g. `/dev`, reached by a small "Developer" badge, never in the customer flow): evals, MCP endpoint and token, raw tool traces, monospace allowed.
- Translation table for customer copy (adapt as needed):

| Backend concept | Customer sees |
| --- | --- |
| search_restaurants / get_menu calls | "Checked 12 restaurants nearby · found 3 great matches" |
| tool trace | "How Genie decided ▾" (plain steps when opened) |
| preview_order confirmation id + expiry | "Price held for 4:32" with a **?** |
| PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED | Placed → Accepted → Cooking → On the way → Delivered |
| ETA = prep + travel | "Arrives in 24 min (cooking 14 + ride 10)" |
| allergen / diet guardrail block | "Skipped 2 dishes with peanuts" |
| prompt injection ignored | "We ignored a suspicious note on one restaurant's page" + **?** |
| > ₹2,000 second confirmation | "Big order? Genie asks you twice, just to be safe." |
| closed restaurant | "Closed right now · opens at 7 PM" |

- **Help rule**: if a slightly technical word must appear for customers (e.g. "Jain", "price held", "group order closes"), put a small **?** next to it that opens a one-sentence plain explanation.

### 1.4 Product behaviours the UI must make visible
- Genie shows what it understood as chips ("Genie understood: Spicy · Under ₹300 · …") with an Edit link.
- A "Looking out for you" tile always shows ✓ diet ✓ allergens ✓ budget for the current cart.
- Nothing is ordered without the confirm card + an explicit yes. The cart locks ("Paused while you review") during confirmation.
- Genie asks at most one clarifying question at a time, with tappable answers.

---

## 2. Open: your call (suggestions only)

Use what the backend supports. Rearrange, merge, drop or add tiles as you see fit, as long as section 1 holds.

Suggested screens (reference files in section 5 / `design/screens/`):

| Screen | Reference file | What it covers |
| --- | --- | --- |
| Sign up → food profile | `Sign up food profile (bento-onboarding) screen.html` | diet, allergens, budget, address, spice comfort |
| Customer chat (hero) | `Customer chat plain language (bento-customer-home) screen.html` | chat, cart, budget, ETA, "Looking out for you", usual, time/weather picks |
| Confirm order | `Customer confirm order (bento-customer-confirm) screen.html` | confirm card, locked cart, price-held countdown, > ₹2,000 note |
| Live tracking | `Live order tracking (bento-tracking) screen.html` | updates in chat, progress tile, countdown, map, save-as-usual |
| Group order | `Group order (bento-group) screen.html` | shared link, items per person, split bill, closing timer |
| Mobile chat | `Mobile chat (bento-mobile-chat) screen.html` | single-column tiles, sticky mini-cart |
| Developer console | `Developer console (bento-dev-console) screen.html` | evals, guardrail traps, MCP endpoint/token, trace, intents table |
| Original bento layout | `Warm bento tiles (warm-bento) screen.html` | first version of the grid; some copy here is too technical for customers, follow the plain-language one above |

Feature ideas, if the backend has or can cheaply add them:
- "How Genie decided" timeline (customer words) mirrored by the raw trace in `/dev`.
- "Why this dish?" on each card: which of the user's rules it passed + ETA breakdown.
- Multi-turn edit highlights: changed cart line flashes green, removed item struck through.
- Voice in/out (mic in message box), Hinglish understanding.
- Time/weather-based suggestions tile.
- Save-as-usual after delivery; "Your usual" reorder tile.
- One-click trap demo in `/dev` (peanut trap, ₹2,500 order, injected menu) for the pitch.
- "Use Twiggy in your AI assistant" page (customer-friendly steps with ? helps; technical config lives in `/dev`).

You decide: component structure, routing, empty/loading/error states (keep them on-brand, e.g. warm copy and the tile style), animations (subtle, ≤200ms), accessibility (contrast AA, focus rings in ink, keyboard nav, aria-live for streaming and tracking).

---

## 3. How to work
1. First, list the features and endpoints the backend actually has, and map them to tiles/screens. Tell me where you're departing from the suggestions.
2. Set up `tokens-v2.css` / the Tailwind theme and a small set of shared components (Tile, StatTile, Chip, PillButton, DishCard, HelpTip, ChatBubble).
3. **Build the customer chat screen first** and compare it with `design/screens/Customer chat plain language (bento-customer-home) screen.html` (open it in a browser). Fix the look before building the rest.
4. Then build the remaining screens, reusing the same components.
5. Replace placeholder photos with dishes from the dataset or neutral food images.

