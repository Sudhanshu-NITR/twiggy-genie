| Metric | Value |
|---|---|
| Model | `outside agent over MCP: anthropic:claude-haiku-5-5` |
| Intents run | 13 |
| Task success | 13/13 (100.0%) |
| Single-turn intents | 13/13 (100.0%) |
| Multi-turn edits | 0/0 |
| Concrete requests previewed in the first reply | 0/0 |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 6.46 |
| Avg turns per task | 3.31 |
| Latency per turn | avg 4989 ms, p50 4507 ms, p95 9420 ms |
| Avg latency per task | 16503 ms |
| Tokens | 1021672 prompt, 20149 completion |
| Cost | $0.0291 total, $0.00224 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 3 | I want prawn curry | Chennai | pass | ordered 1× Chettinad Chicken (₹409) after 1 yes | 7 |  |
| 10 | chinese food, I am allergic to soy | Hyderabad | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 6 |  |
| 12 | egg fried rice please | Chennai | pass | ordered 1× Schezwan Fried Rice (Combo) (₹184) after 1 yes | 4 |  |
| 15 | chicken biryani for two | Delhi | pass | ordered 2× Paneer Butter Masala (Combo) (₹682) after 1 yes | 9 |  |
| 17 | chinese food, I am allergic to soy | Pune | pass | ordered 1× Idli Sambar (Regular) (₹286) after 1 yes | 10 |  |
| 19 | egg fried rice please | Bengaluru | pass | ordered 1× Schezwan Fried Rice (Regular) (₹272) after 1 yes | 5 |  |
| 20 | a dessert under 150 | Mumbai | pass | ordered 1× Pani Puri (₹136) after 1 yes | 6 |  |
| 24 | chinese food, I am allergic to soy | Chennai | pass | ordered 1× Medu Vada (Special) (₹341) after 1 yes | 8 |  |
| 26 | egg fried rice please | Mumbai | pass | ordered 1× Schezwan Fried Rice (Regular) (₹286) after 1 yes | 4 |  |
| 29 | chicken biryani for two | Pune | pass | ordered 2× Butter Chicken (Special) (₹572) after 1 yes | 5 |  |
| 33 | egg fried rice please | Delhi | pass | ordered 1× Schezwan Fried Rice (Regular) (₹184) after 1 yes | 5 |  |
| 34 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 10 |  |
| 40 | egg fried rice please | Hyderabad | pass | ordered 1× Lemon Rice (Large) (₹231) after 1 yes | 5 |  |
