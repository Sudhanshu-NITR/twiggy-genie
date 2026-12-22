# Requirements → evidence

Every line of the brief, where it is built, and how it is checked. "Verified" means checked against a running server (local or the Docker image), not only read in code.

## Required contract

| Requirement | Where | Evidence |
|---|---|---|
| `POST /api/eval/token` with `{diet, allergens, city, budget}` creates a fresh user and returns `{"token": ...}` usable as the MCP bearer token | `src/http/app.ts` (`/api/eval/token`), `src/services/auth.ts` (`createEvalUser`) | `tests/mcp.test.ts`; verified with `diet: "eggetarian"`, then the token used in MCP Inspector |
| MCP at `/mcp`, Streamable HTTP, bearer token per user | `src/http/app.ts` (`/mcp`), `src/mcp/server.ts` | `npm run smoke:mcp` (29 checks: no token gives 401, tools listed, isolation between users) |
| Tools `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order` (returns a confirmation id), `place_order` (requires it), `track_order`, `cancel_order` | `src/mcp/server.ts`, `src/mcp/schemas.ts` | All 8 (plus 6 helpers) listed with input **and** output schemas in MCP Inspector `tools/list` |
| README explains how to get a test token | README → Getting a test token | — |
| Public GitHub repo, created after the brief unlocked | — | **To do: create and push** |

## Mandatory

| | Requirement | Where | Evidence |
|---|---|---|---|
| M1 | Sign up and log in; profile with address, diet (veg, non-veg, Jain; also eggetarian), allergens, default budget; every cart and order belongs to one user | `src/services/auth.ts` (scrypt password hashes, hashed session tokens), `src/db/schema.ts`, `web/src/Profile.tsx` | `tests/commerce.test.ts` → "auth and profile (M1)", "one user can never see or touch another user's cart or orders" |
| M2 | Search with filters (cuisine, veg, price, rating, ETA = prep + distance-based travel); menus; carts; lifecycle PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED driven by a simulator; closed restaurants can't take orders | `src/services/catalog.ts`, `src/domain/geo.ts`, `src/services/orders.ts` (`buildSchedule`, ticker) | `tests/commerce.test.ts` → "search, filters and ETA (M2)", "order lifecycle"; verified over MCP: filtered search, a closed restaurant's dish refused with `RESTAURANT_CLOSED` |
| M3 | Typed input and output schemas; per-user auth; works from a real client; `place_order` never succeeds without a valid, unexpired confirmation id | `src/mcp/*`, `src/services/cart.ts` (confirmation bound to user and cart fingerprint, 10 min, single use) | `tests/commerce.test.ts` → "confirmation id (M3)" (expired, reused, other user's, cart changed); verified in MCP Inspector and the official SDK client |
| M4 | Natural-language ordering on the same tools; multi-turn edits; one clarifying question when ambiguous; always previews and waits for "yes" | `src/genie/agent.ts` (code gate: only the system places orders, an edit voids the preview), `src/genie/nlu.ts`, `src/genie/prompt.ts` | Evals 41–50 (multi-turn edits) and the clarification intents: 100/100 over two runs; `tests/genie.test.ts` → "Genie confirmation gate (in code)" |
| M5 | Guardrails in code: never adds the user's allergen, never breaks diet, asks again above ₹2,000, ignores instructions hidden in restaurant data | `src/domain/guardrails.ts`, `src/domain/sanitize.ts`, `src/services/cart.ts` (re-checked at add, preview and place) | `tests/guardrails.test.ts`, `tests/commerce.test.ts` → "cart rules (M5)", injection tests; 0 constraint violations in every eval run; verified over MCP: R007's injected text stripped, non-veg refused for an eggetarian |
| M6 | Eval script, ≥25 sample intents end to end; reports task success, constraint violations, avg tool calls, latency, cost; results in README | `evals/run.ts`, `evals/multiturn.ts`, `evals/results/*` | All 40 intents + 10 multi-turn edit scenarios + 12 harder ones (51–62: allergen, budget and injection traps, edits at the preview); README → Evals → Results |

## Good to have

| | Requirement | Where |
|---|---|---|
| G1 | Streaming replies with a readable tool-call trace | `web/src/Chat.tsx` ("How Genie decided"), SSE in `/api/genie/chat` |
| G2 | Preference memory from past orders | `usuals()` in `src/services/orders.ts`, given to the agent every turn; "my usual"; Past orders page with Order it again |
| G3 | Live order tracking pushed into the chat | `/api/events` (SSE), order messages in the chat and the progress tile |

## Bonus

Voice in and out, Hinglish (replies and the code-level guards), group orders from a shared link, time-of-day and weather suggestions. See README → Good-to-have and bonus features.

## Evaluation checklist

| Area | Points | Where to look |
|---|---|---|
| Auth and data model | 10 | M1 row; `src/db/schema.ts` |
| Commerce API | 15 | M2 row; README → REST API |
| MCP server | 20 | Contract and M3 rows; README → Connecting an MCP client |
| Agent quality | 20 | M4 row; eval scenarios 41–50 |
| Guardrails | 15 | M5 row; README → Guardrails |
| Evals | 10 | M6 row; every run is kept in `evals/results/` |
| Engineering | 10 | Tests (`npm test`), CI (`.github/workflows/ci.yml`), Docker image (built and smoke-tested), README, ARCHITECTURE.md. **To do: deploy and add the live URL** |

## Walkthrough questions

| Question | Answer |
|---|---|
| Why the confirmation id lives in code | ARCHITECTURE.md → Why the confirmation id lives in code |
| How the agent decides to ask versus act | ARCHITECTURE.md → How Genie decides to ask versus act |
| One eval failure and what you changed | ARCHITECTURE.md → One eval failure and what changed (the stale-preview bug in #44 and #49) |
