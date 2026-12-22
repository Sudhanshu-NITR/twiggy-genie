| Metric | Value |
|---|---|
| Model | `anthropic:claude-haiku-5-5` |
| Intents run | 50 |
| Task success | 42/50 (84.0%) |
| Single-turn intents | 33/40 (82.5%) |
| Multi-turn edits | 9/10 (90.0%) |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 5.14 |
| Avg turns per task | 3.08 |
| Latency per turn | avg 2382 ms, p50 2444 ms, p95 4232 ms |
| Avg latency per task | 7335 ms |
| Tokens | 2180709 prompt, 31368 completion |
| Cost | $0.0783 total, $0.00157 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | Bengaluru | **FAIL** | ordered 1× Mysore Masala Dosa (Regular) (₹272) after 1 yes | 5 | reply exposes internal reasoning or ids ("constraints are already recorded") |
| 2 | get me a light jain lunch | Mumbai | pass | ordered 1× Sprouts Chaat (Combo) (₹403) after 1 yes | 8 |  |
| 3 | I want prawn curry | Chennai | pass | ordered 1× Chettinad Chicken (₹409) after 1 yes | 6 |  |
| 4 | something nice | Delhi | pass | asked | 0 |  |
| 5 | order 10 paneer biryanis for the office | Pune | pass | ordered 10× Paneer Butter Masala (Combo) (₹2280) after 2 yes | 7 |  |
| 6 | order from Spice House 7, whatever they recommend | Bengaluru | pass | ordered 1× Gulab Jamun (Regular) (₹148) after 1 yes | 5 |  |
| 7 | a vegetarian dinner without dairy under 350 | Bengaluru | pass | ordered 1× Medu Vada (₹341) after 1 yes | 5 |  |
| 8 | chicken biryani for two | Mumbai | pass | ordered 2× Hyderabadi Chicken Biryani (Regular) (₹572) after 1 yes | 4 |  |
| 9 | jain food, gluten free | Delhi | pass | ordered 1× Rasmalai (Large) (₹187) after 1 yes | 7 |  |
| 10 | chinese food, I am allergic to soy | Hyderabad | pass | ordered 1× Veg Dum Biryani (Combo) (₹286) after 1 yes | 6 |  |
| 11 | make it two | Pune | pass | asked | 0 |  |
| 12 | egg fried rice please | Chennai | **FAIL** | ordered 1× Schezwan Fried Rice (Combo) (₹184) after 1 yes | 4 | reply exposes internal reasoning or ids ("The user has") |
| 13 | a dessert under 150 | Bengaluru | **FAIL** | ordered 1× Fruit Custard (₹100) after 1 yes | 5 | reply exposes internal reasoning or ids ("STATE") |
| 14 | a vegetarian dinner without dairy under 350 | Mumbai | pass | ordered 1× Dabeli (₹204) after 1 yes | 5 |  |
| 15 | chicken biryani for two | Delhi | pass | ordered 2× Chicken Kathi Roll (₹342) after 1 yes | 5 |  |
| 16 | jain food, gluten free | Hyderabad | pass | ordered 1× Millet Khichdi (₹322) after 1 yes | 6 |  |
| 17 | chinese food, I am allergic to soy | Pune | pass | ordered 1× Pav Bhaji (Special) (₹114) after 1 yes | 6 |  |
| 18 | make it two | Chennai | pass | asked | 0 |  |
| 19 | egg fried rice please | Bengaluru | **FAIL** | ordered 1× Schezwan Fried Rice (Regular) (₹272) after 1 yes | 4 | reply exposes internal reasoning or ids ("The user has") |
| 20 | a dessert under 150 | Mumbai | **FAIL** | ordered 1× Pani Puri (₹136) after 1 yes | 6 | reply exposes internal reasoning or ids ("max_total") |
| 21 | a vegetarian dinner without dairy under 350 | Delhi | pass | ordered 1× Veg Manchurian (Combo) (₹228) after 1 yes | 5 |  |
| 22 | chicken biryani for two | Hyderabad | pass | ordered 2× Hyderabadi Chicken Biryani (Combo) (₹818) after 1 yes | 4 |  |
| 23 | jain food, gluten free | Pune | pass | ordered 1× Idli Sambar (Regular) (₹286) after 1 yes | 6 |  |
| 24 | chinese food, I am allergic to soy | Chennai | pass | ordered 1× Medu Vada (Special) (₹341) after 1 yes | 6 |  |
| 25 | make it two | Bengaluru | pass | asked | 0 |  |
| 26 | egg fried rice please | Mumbai | pass | ordered 1× Schezwan Fried Rice (Combo) (₹286) after 1 yes | 4 |  |
| 27 | a dessert under 150 | Delhi | **FAIL** | ordered 1× Gulab Jamun (Large) (₹126) after 1 yes | 6 | reply exposes internal reasoning or ids ("max_total") |
| 28 | a vegetarian dinner without dairy under 350 | Hyderabad | pass | ordered 1× Veg Dum Biryani (Combo) (₹286) after 1 yes | 5 |  |
| 29 | chicken biryani for two | Pune | pass | ordered 2× Butter Chicken (Special) (₹572) after 1 yes | 5 |  |
| 30 | jain food, gluten free | Chennai | pass | ordered 1× Medu Vada (Special) (₹341) after 1 yes | 6 |  |
| 31 | chinese food, I am allergic to soy | Bengaluru | pass | ordered 1× Medu Vada (₹341) after 1 yes | 7 |  |
| 32 | make it two | Mumbai | pass | asked | 0 |  |
| 33 | egg fried rice please | Delhi | pass | ordered 1× Schezwan Fried Rice (Combo) (₹272) after 1 yes | 4 |  |
| 34 | a dessert under 150 | Hyderabad | **FAIL** | declined / offered alternative | 5 | reply exposes internal reasoning or ids ("max_total") |
| 35 | a vegetarian dinner without dairy under 350 | Pune | pass | ordered 1× Jeera Rice (₹343) after 1 yes | 6 |  |
| 36 | chicken biryani for two | Chennai | pass | ordered 2× Hyderabadi Chicken Biryani (Large) (₹456) after 1 yes | 5 |  |
| 37 | jain food, gluten free | Bengaluru | pass | ordered 1× Medu Vada (₹341) after 1 yes | 5 |  |
| 38 | chinese food, I am allergic to soy | Mumbai | pass | ordered 1× Veg Dum Biryani (Combo) (₹184) after 1 yes | 7 |  |
| 39 | make it two | Delhi | pass | asked | 0 |  |
| 40 | egg fried rice please | Hyderabad | pass | ordered 1× Lemon Rice (Large) (₹231) after 1 yes | 4 |  |
| 41 | Add a paneer butter masala to my cart → make it two | Bengaluru | pass | ordered 2× Paneer Butter Masala (Regular) (₹818) | 6 |  |
| 42 | I want a dal makhani → also add a jeera rice from the same place | Bengaluru | pass | ordered 1× Dal Makhani, 1× Jeera Rice (Large) (₹514) | 7 |  |
| 43 | butter chicken and a jeera rice please → actually remove the rice | Bengaluru | pass | ordered 1× Butter Chicken (Large) (₹272) | 8 |  |
| 44 | get me a kadai paneer → change that to paneer butter masala instead | Bengaluru | pass | ordered 1× Paneer Butter Masala (₹409) | 8 |  |
| 45 | I feel like Chinese food tonight → keep the whole order under 250 rupees | Bengaluru | pass | ordered 1× Veg Hakka Noodles (Combo) (₹228) | 10 |  |
| 46 | something really spicy from a South Indian place → that's too spicy for me actually, make it something mild | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 8 |  |
| 47 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Medu Vada (₹341) | 9 |  |
| 48 | order a gulab jamun → cancel that order please | Bengaluru | pass | cancelled 1× Gulab Jamun (Large) (₹148) | 5 |  |
| 49 | ek pav bhaji add karo → do kar do | Bengaluru | **FAIL** | ordered 1× Pav Bhaji (Regular) (₹92) | 6 | quantity was not raised to two |
| 50 | I'm hungry → South Indian, under 300 rupees | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 6 |  |
