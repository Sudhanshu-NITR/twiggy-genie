| Metric | Value |
|---|---|
| Model | `outside agent over MCP: anthropic:claude-haiku-5-5` |
| Intents run | 6 |
| Task success | 5/6 (83.3%) |
| Single-turn intents | 1/1 (100.0%) |
| Multi-turn edits | 4/5 (80.0%) |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 6.5 |
| Avg turns per task | 3.83 |
| Latency per turn | avg 8442 ms, p50 6071 ms, p95 21645 ms |
| Avg latency per task | 32360 ms |
| Tokens | 532166 prompt, 14264 completion |
| Cost | $0.0187 total, $0.00312 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 36 | chicken biryani for two | Chennai | pass | ordered 2× Hyderabadi Chicken Biryani (Large) (₹456) after 1 yes | 4 |  |
| 45 | I feel like Chinese food tonight → keep the whole order under 250 rupees | Bengaluru | pass | ordered 1× Veg Hakka Noodles (Combo) (₹228) | 9 |  |
| 53 | two paneer butter masala and a dal makhani → keep the whole order under 400 rupees | Bengaluru | pass | ordered 1× Paneer Butter Masala (₹231) | 11 |  |
| 56 | get me a veg hakka noodles → no, actually make it veg manchurian | Bengaluru | pass | ordered 1× Veg Manchurian (Large) (₹272) | 8 |  |
| 58 | order something from Sweet Junction 91 → ok, then a veg hakka noodles from any place that is open | Bengaluru | pass | ordered 1× Veg Hakka Noodles (Regular) (₹286) | 6 |  |
| 59 | order three butter chicken → yes, three | Bengaluru | **FAIL** | no order | 1 | no order, and the budget was never mentioned |
