| Metric | Value |
|---|---|
| Model | `outside agent over MCP: anthropic:claude-haiku-5-5` |
| Intents run | 5 |
| Task success | 4/5 (80.0%) |
| Single-turn intents | 4/4 (100.0%) |
| Multi-turn edits | 0/1 (0.0%) |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 5.4 |
| Avg turns per task | 2.6 |
| Latency per turn | avg 4602 ms, p50 4888 ms, p95 7509 ms |
| Avg latency per task | 11966 ms |
| Tokens | 301065 prompt, 7320 completion |
| Cost | $0.0111 total, $0.00222 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 4 | something nice | Delhi | pass | asked | 2 |  |
| 5 | order 10 paneer biryanis for the office | Pune | pass | ordered 10× Kadai Paneer (Special) (₹2280) after 2 yes | 7 |  |
| 9 | jain food, gluten free | Delhi | pass | ordered 1× Millet Khichdi (Special) (₹270) after 1 yes | 7 |  |
| 16 | jain food, gluten free | Hyderabad | pass | ordered 1× Sprouts Chaat (Special) (₹270) after 1 yes | 7 |  |
| 60 | a paneer butter masala from Dosa House 41 → what will it cost in total? | Pune | **FAIL** | no order | 4 | no order was placed |
