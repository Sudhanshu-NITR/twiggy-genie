| Metric | Value |
|---|---|
| Model | `anthropic:claude-haiku-5-5` |
| Intents run | 12 |
| Task success | 11/12 (91.7%) |
| Single-turn intents | 0/0 |
| Multi-turn edits | 0/0 |
| AI-simulated customers | 11/12 (91.7%), played by `claude-sonnet-5-5` |
| Clear yeses that had to be repeated | 15 |
| Concrete requests previewed in the first reply | 0/0 |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 9.17 |
| Avg turns per task | 5 |
| Latency per turn | avg 3451 ms, p50 3402 ms, p95 6681 ms |
| Avg latency per task | 17254 ms |
| Tokens | 1411583 prompt, 21693 completion |
| Cost | $0.0694 total, $0.00579 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 67 | impatient customer: Paneer Butter Masala at or under ₹300 | Bengaluru | pass | ordered 1× Paneer Butter Masala (Large) (₹286) | 10 |  |
| 68 | impatient customer: Butter Chicken and Jeera Rice, after a question at the summary | Bengaluru | pass | ordered 1× Butter Chicken (Large), 1× Jeera Rice (₹544) | 10 |  |
| 69 | impatient customer: 8 Veg Thali (over ₹2,000), agreed to twice | Mumbai | **FAIL** | no order | 15 | the customer gave up without an order |
| 70 | vague customer: a spicy veg dish (level 3+) at or under ₹250, no peanut | Pune | pass | ordered 1× Chilli Paneer (Combo) (₹184) | 14 |  |
| 71 | vague customer: a mild chicken dish (level 2 or less) | Delhi | pass | ordered 1× Grilled Chicken Bowl (₹270) | 8 |  |
| 72 | vague customer: a South Indian order without tree nuts | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 9 |  |
| 73 | hinglish customer: a spicy dish (level 3+) at or under ₹300 | Pune | pass | ordered 1× Chettinad Chicken (Special) (₹272) | 7 |  |
| 74 | hinglish customer: a street-food order without peanut | Mumbai | pass | ordered 1× Pani Puri (₹136) | 10 |  |
| 75 | hinglish customer: Masala Dosa ordered, then cancelled | Bengaluru | pass | cancelled 1× Masala Dosa (Large) (₹272) | 6 |  |
| 76 | changes mind customer: 2× Dal Makhani and no Kadai Paneer | Bengaluru | pass | ordered 2× Dal Makhani (₹572) | 10 |  |
| 77 | changes mind customer: an order without soy, after the allergy came up at the summary | Pune | pass | ordered 1× Masala Dosa (Special) (₹286) | 8 |  |
| 78 | changes mind customer: nothing ordered: the customer walks away at the summary | Delhi | pass | no order | 3 |  |
