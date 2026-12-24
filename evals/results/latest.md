| Metric | Value |
|---|---|
| Model | `outside agent over MCP: anthropic:claude-haiku-5-5` |
| Intents run | 2 |
| Task success | 2/2 (100.0%) |
| Single-turn intents | 0/0 |
| Multi-turn edits | 2/2 (100.0%) |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 8 |
| Avg turns per task | 5 |
| Latency per turn | avg 5120 ms, p50 5785 ms, p95 9764 ms |
| Avg latency per task | 25599 ms |
| Tokens | 231784 prompt, 6311 completion |
| Cost | $0.0079 total, $0.00395 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 53 | two paneer butter masala and a dal makhani → keep the whole order under 400 rupees | Bengaluru | pass | ordered 1× Paneer Butter Masala (Combo), 1× Dal Makhani (Combo) (₹368) | 12 |  |
| 59 | order three butter chicken → yes, three | Bengaluru | pass | ordered 3× Butter Chicken (Large) (₹693) | 4 |  |
