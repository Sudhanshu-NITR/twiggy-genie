| Metric | Value |
|---|---|
| Model | `anthropic:claude-haiku-5-5` |
| Intents run | 2 |
| Task success | 2/2 (100.0%) |
| Single-turn intents | 0/0 |
| Multi-turn edits | 2/2 (100.0%) |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 7 |
| Avg turns per task | 3.5 |
| Latency per turn | avg 6664 ms, p50 5132 ms, p95 19014 ms |
| Avg latency per task | 23326 ms |
| Tokens | 136649 prompt, 1915 completion |
| Cost | $0.0066 total, $0.00329 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 48 | order a gulab jamun → cancel that order please | Bengaluru | pass | cancelled 1× Gulab Jamun (Regular) (₹148) | 5 |  |
| 62 | order a gulab jamun → cancel that and get me a rasmalai instead | Bengaluru | pass | ordered 1× Rasmalai (Large) (₹124) | 9 |  |
