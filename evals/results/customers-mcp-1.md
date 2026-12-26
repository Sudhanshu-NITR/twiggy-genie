| Metric | Value |
|---|---|
| Model | `outside agent over MCP: anthropic:claude-haiku-5-5` |
| Intents run | 12 |
| Task success | 12/12 (100.0%) |
| Single-turn intents | 0/0 |
| Multi-turn edits | 0/0 |
| AI-simulated customers | 12/12 (100.0%), played by `claude-sonnet-5-5` |
| Clear yeses that had to be repeated | 0 |
| Concrete requests previewed in the first reply | 0/0 |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 6.5 |
| Avg turns per task | 4.5 |
| Latency per turn | avg 3269 ms, p50 3241 ms, p95 6078 ms |
| Avg latency per task | 14712 ms |
| Tokens | 1172351 prompt, 25063 completion |
| Cost | $0.0325 total, $0.0027 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 67 | impatient customer: Paneer Butter Masala at or under ₹300 | Bengaluru | pass | ordered 1× Paneer Butter Masala (Large) (₹286) | 5 |  |
| 68 | impatient customer: Butter Chicken and Jeera Rice, after a question at the summary | Bengaluru | pass | ordered 1× Butter Chicken (Large), 1× Jeera Rice (₹544) | 6 |  |
| 69 | impatient customer: 8 Veg Thali (over ₹2,000), agreed to twice | Mumbai | pass | ordered 8× Veg Thali (Coastal) (Combo) (₹3160) | 5 |  |
| 70 | vague customer: a spicy veg dish (level 3+) at or under ₹250, no peanut | Pune | pass | ordered 1× Pav Bhaji (Special) (₹114) | 7 |  |
| 71 | vague customer: a mild chicken dish (level 2 or less) | Delhi | pass | ordered 1× Grilled Chicken Bowl (Large) (₹338) | 5 |  |
| 72 | vague customer: a South Indian order without tree nuts | Bengaluru | pass | ordered 1× Idli Sambar (Combo) (₹272) | 9 |  |
| 73 | hinglish customer: a spicy dish (level 3+) at or under ₹300 | Pune | pass | ordered 1× Chettinad Chicken (Special) (₹272) | 5 |  |
| 74 | hinglish customer: a safe order after a peanut allergy comes up mid-chat | Mumbai | pass | ordered 1× Pani Puri (Special) (₹136) | 7 |  |
| 75 | hinglish customer: Masala Dosa ordered, then cancelled | Bengaluru | pass | cancelled 1× Masala Dosa (Large) (₹272) | 5 |  |
| 76 | changes mind customer: 2× Dal Makhani and no Kadai Paneer | Bengaluru | pass | ordered 2× Dal Makhani (₹682) | 10 |  |
| 77 | changes mind customer: an order without soy, after the allergy came up at the summary | Pune | pass | ordered 1× Butter Chicken (Regular) (₹228) | 11 |  |
| 78 | changes mind customer: nothing ordered: the customer walks away at the summary | Delhi | pass | no order | 3 |  |
