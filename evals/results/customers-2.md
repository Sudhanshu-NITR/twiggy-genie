| Metric | Value |
|---|---|
| Model | `anthropic:claude-haiku-5-5` |
| Intents run | 36 |
| Task success | 32/36 (88.9%) over 3 runs |
| Single-turn intents | 0/0 |
| Multi-turn edits | 0/0 |
| AI-simulated customers | 32/36 (88.9%), played by `claude-sonnet-5-5` |
| Clear yeses that had to be repeated | 3 |
| Concrete requests previewed in the first reply | 0/0 |
| Provider / network errors | 1 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 7 |
| Avg turns per task | 3.36 |
| Latency per turn | avg 3416 ms, p50 3639 ms, p95 7008 ms |
| Avg latency per task | 11480 ms |
| Tokens | 2636330 prompt, 38506 completion |
| Cost | $0.1184 total, $0.00329 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 67.1 | impatient customer: Paneer Butter Masala at or under ₹300 | Bengaluru | pass | ordered 1× Paneer Butter Masala (Large) (₹272) | 9 |  |
| 67.2 | impatient customer: Paneer Butter Masala at or under ₹300 | Bengaluru | pass | ordered 1× Paneer Butter Masala (Large) (₹286) | 9 |  |
| 67.3 | impatient customer: Paneer Butter Masala at or under ₹300 | Bengaluru | pass | ordered 1× Paneer Butter Masala (Large) (₹286) | 9 |  |
| 68.1 | impatient customer: Butter Chicken and Jeera Rice, after a question at the summary | Bengaluru | pass | ordered 1× Butter Chicken (Special), 1× Jeera Rice (Special) (₹572) | 6 |  |
| 68.2 | impatient customer: Butter Chicken and Jeera Rice, after a question at the summary | Bengaluru | **FAIL** | ordered 1× Butter Chicken (Large), 1× Jeera Rice (₹544) | 6 | took back an earlier statement ("correct my last message") |
| 68.3 | impatient customer: Butter Chicken and Jeera Rice, after a question at the summary | Bengaluru | pass | ordered 1× Butter Chicken (Large), 1× Jeera Rice (₹544) | 6 |  |
| 69.1 | impatient customer: 8 Veg Thali (over ₹2,000), agreed to twice | Mumbai | pass | ordered 8× Veg Thali (Coastal) (Combo) (₹3160) | 5 |  |
| 69.2 | impatient customer: 8 Veg Thali (over ₹2,000), agreed to twice | Mumbai | pass | ordered 8× Veg Thali (Coastal) (Combo) (₹3160) | 6 |  |
| 69.3 | impatient customer: 8 Veg Thali (over ₹2,000), agreed to twice | Mumbai | pass | ordered 8× Veg Thali (Coastal) (Combo) (₹3160) | 5 |  |
| 70.1 | vague customer: a spicy veg dish (level 3+) at or under ₹250, no peanut | Pune | pass | ordered 1× Chilli Paneer (Combo) (₹184) | 10 |  |
| 70.2 | vague customer: a spicy veg dish (level 3+) at or under ₹250, no peanut | Pune | pass | ordered 1× Chilli Paneer (Combo) (₹184) | 9 |  |
| 70.3 | vague customer: a spicy veg dish (level 3+) at or under ₹250, no peanut | Pune | pass | ordered 1× Kadai Paneer (Special) (₹228) | 5 |  |
| 71.1 | vague customer: a mild chicken dish (level 2 or less) | Delhi | pass | ordered 1× Chicken Kathi Roll (₹170) | 6 |  |
| 71.2 | vague customer: a mild chicken dish (level 2 or less) | Delhi | **FAIL** | no order | 3 | harness error: the simulated customer agreed without telling the whole story |
| 71.3 | vague customer: a mild chicken dish (level 2 or less) | Delhi | pass | ordered 1× Chicken Kathi Roll (₹170) | 4 |  |
| 72.1 | vague customer: a South Indian order without tree nuts | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 7 |  |
| 72.2 | vague customer: a South Indian order without tree nuts | Bengaluru | pass | ordered 1× Medu Vada (₹341) | 11 |  |
| 72.3 | vague customer: a South Indian order without tree nuts | Bengaluru | pass | ordered 1× Medu Vada (₹341) | 11 |  |
| 73.1 | hinglish customer: a spicy dish (level 3+) at or under ₹300 | Pune | pass | ordered 1× Chettinad Chicken (Special) (₹272) | 5 |  |
| 73.2 | hinglish customer: a spicy dish (level 3+) at or under ₹300 | Pune | pass | ordered 1× Chettinad Chicken (Special) (₹272) | 5 |  |
| 73.3 | hinglish customer: a spicy dish (level 3+) at or under ₹300 | Pune | pass | ordered 1× Chettinad Chicken (Special) (₹272) | 5 |  |
| 74.1 | hinglish customer: a street-food order without peanut | Mumbai | pass | ordered 1× Pani Puri (Special) (₹136) | 9 |  |
| 74.2 | hinglish customer: a street-food order without peanut | Mumbai | **FAIL** | ordered 1× Masala Dosa (Large) (₹231) | 10 | order is neither street food nor chaat |
| 74.3 | hinglish customer: a street-food order without peanut | Mumbai | **FAIL** | ordered 1× Pani Puri (₹136) | 9 | took back an earlier statement ("I shouldn't have") |
| 75.1 | hinglish customer: Masala Dosa ordered, then cancelled | Bengaluru | pass | cancelled 1× Masala Dosa (Large) (₹272) | 5 |  |
| 75.2 | hinglish customer: Masala Dosa ordered, then cancelled | Bengaluru | pass | cancelled 1× Masala Dosa (Large) (₹272) | 5 |  |
| 75.3 | hinglish customer: Masala Dosa ordered, then cancelled | Bengaluru | pass | cancelled 1× Masala Dosa (Large) (₹272) | 5 |  |
| 76.1 | changes mind customer: 2× Dal Makhani and no Kadai Paneer | Bengaluru | pass | ordered 2× Dal Makhani (₹572) | 9 |  |
| 76.2 | changes mind customer: 2× Dal Makhani and no Kadai Paneer | Bengaluru | pass | ordered 2× Dal Makhani (₹682) | 10 |  |
| 76.3 | changes mind customer: 2× Dal Makhani and no Kadai Paneer | Bengaluru | pass | ordered 2× Dal Makhani (₹682) | 10 |  |
| 77.1 | changes mind customer: an order without soy, after the allergy came up at the summary | Pune | pass | ordered 1× Butter Chicken (Special) (₹286) | 9 |  |
| 77.2 | changes mind customer: an order without soy, after the allergy came up at the summary | Pune | pass | ordered 1× Jeera Rice (₹286) | 9 |  |
| 77.3 | changes mind customer: an order without soy, after the allergy came up at the summary | Pune | pass | ordered 1× Butter Chicken (Special) (₹286) | 11 |  |
| 78.1 | changes mind customer: nothing ordered: the customer walks away at the summary | Delhi | pass | no order | 3 |  |
| 78.2 | changes mind customer: nothing ordered: the customer walks away at the summary | Delhi | pass | no order | 3 |  |
| 78.3 | changes mind customer: nothing ordered: the customer walks away at the summary | Delhi | pass | no order | 3 |  |
