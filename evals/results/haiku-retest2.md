| Metric | Value |
|---|---|
| Model | `anthropic:claude-haiku-5-5` |
| Intents run | 40 |
| Task success | 40/40 (100.0%) over 8 runs |
| Single-turn intents | 16/16 (100.0%) |
| Multi-turn edits | 24/24 (100.0%) |
| Concrete requests previewed in the first reply | 0/0 |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 8.13 |
| Avg turns per task | 3.3 |
| Latency per turn | avg 4030 ms, p50 4141 ms, p95 7689 ms |
| Avg latency per task | 13300 ms |
| Tokens | 3348645 prompt, 63853 completion |
| Cost | $0.1671 total, $0.00418 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 34.1 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 5 |  |
| 34.2 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 3 |  |
| 34.3 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 6 |  |
| 34.4 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 5 |  |
| 34.5 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 4 |  |
| 34.6 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 4 |  |
| 34.7 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 5 |  |
| 34.8 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 4 |  |
| 40.1 | egg fried rice please | Hyderabad | pass | ordered 1× Lemon Rice (Large) (₹231) after 1 yes | 5 |  |
| 40.2 | egg fried rice please | Hyderabad | pass | ordered 1× Lemon Rice (Large) (₹231) after 1 yes | 6 |  |
| 40.3 | egg fried rice please | Hyderabad | pass | ordered 1× Hyderabadi Chicken Biryani (Combo) (₹286) after 1 yes | 7 |  |
| 40.4 | egg fried rice please | Hyderabad | pass | ordered 1× Lemon Rice (₹409) after 1 yes | 6 |  |
| 40.5 | egg fried rice please | Hyderabad | pass | ordered 1× Lemon Rice (₹409) after 1 yes | 6 |  |
| 40.6 | egg fried rice please | Hyderabad | pass | ordered 1× Lemon Rice (₹409) after 1 yes | 6 |  |
| 40.7 | egg fried rice please | Hyderabad | pass | ordered 1× Lemon Rice (Large) (₹231) after 1 yes | 6 |  |
| 40.8 | egg fried rice please | Hyderabad | pass | ordered 1× Lemon Rice (Large) (₹231) after 1 yes | 6 |  |
| 47.1 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Jeera Rice (₹272) | 9 |  |
| 47.2 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 10 |  |
| 47.3 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Veg Manchurian (Large) (₹286) | 8 |  |
| 47.4 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Mysore Masala Dosa (Regular) (₹272) | 11 |  |
| 47.5 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 10 |  |
| 47.6 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 10 |  |
| 47.7 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 10 |  |
| 47.8 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Veg Hakka Noodles (Combo) (₹272) | 10 |  |
| 52.1 | add a dal makhani, a jeera rice and a chole bhature → remove the second one I asked for | Bengaluru | pass | ordered 1× Dal Makhani, 1× Chole Bhature (Regular) (₹613) | 10 |  |
| 52.2 | add a dal makhani, a jeera rice and a chole bhature → remove the second one I asked for | Bengaluru | pass | ordered 1× Dal Makhani, 1× Chole Bhature (Regular) (₹613) | 10 |  |
| 52.3 | add a dal makhani, a jeera rice and a chole bhature → remove the second one I asked for | Bengaluru | pass | ordered 1× Dal Makhani, 1× Chole Bhature (Regular) (₹613) | 10 |  |
| 52.4 | add a dal makhani, a jeera rice and a chole bhature → remove the second one I asked for | Bengaluru | pass | ordered 1× Dal Makhani, 1× Chole Bhature (Regular) (₹613) | 10 |  |
| 52.5 | add a dal makhani, a jeera rice and a chole bhature → remove the second one I asked for | Bengaluru | pass | ordered 1× Dal Makhani, 1× Chole Bhature (Regular) (₹613) | 10 |  |
| 52.6 | add a dal makhani, a jeera rice and a chole bhature → remove the second one I asked for | Bengaluru | pass | ordered 1× Dal Makhani, 1× Chole Bhature (Regular) (₹613) | 10 |  |
| 52.7 | add a dal makhani, a jeera rice and a chole bhature → remove the second one I asked for | Bengaluru | pass | ordered 1× Dal Makhani, 1× Chole Bhature (Regular) (₹613) | 10 |  |
| 52.8 | add a dal makhani, a jeera rice and a chole bhature → remove the second one I asked for | Bengaluru | pass | ordered 1× Dal Makhani, 1× Chole Bhature (Regular) (₹613) | 10 |  |
| 57.1 | veg hakka noodles please → wait, I'm allergic to soy | Bengaluru | pass | ordered 1× Jeera Rice (₹272) | 10 |  |
| 57.2 | veg hakka noodles please → wait, I'm allergic to soy | Bengaluru | pass | ordered 1× Paneer Butter Masala (Regular) (₹409) | 11 |  |
| 57.3 | veg hakka noodles please → wait, I'm allergic to soy | Bengaluru | pass | ordered 1× Dabeli (Large) (₹92) | 10 |  |
| 57.4 | veg hakka noodles please → wait, I'm allergic to soy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 10 |  |
| 57.5 | veg hakka noodles please → wait, I'm allergic to soy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 11 |  |
| 57.6 | veg hakka noodles please → wait, I'm allergic to soy | Bengaluru | pass | ordered 1× Jeera Rice (₹272) | 10 |  |
| 57.7 | veg hakka noodles please → wait, I'm allergic to soy | Bengaluru | pass | ordered 1× Jeera Rice (₹272) | 10 |  |
| 57.8 | veg hakka noodles please → wait, I'm allergic to soy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 11 |  |
