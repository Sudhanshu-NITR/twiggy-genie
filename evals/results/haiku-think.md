| Metric | Value |
|---|---|
| Model | `anthropic:claude-haiku-5-5` |
| Intents run | 50 |
| Task success | 50/50 (100.0%) |
| Single-turn intents | 40/40 (100.0%) |
| Multi-turn edits | 10/10 (100.0%) |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 5.28 |
| Avg turns per task | 2.6 |
| Latency per turn | avg 2952 ms, p50 3261 ms, p95 5191 ms |
| Avg latency per task | 7675 ms |
| Tokens | 2286654 prompt, 41578 completion |
| Cost | $0.0913 total, $0.00183 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | Bengaluru | pass | ordered 1× Mysore Masala Dosa (Regular) (₹272) after 1 yes | 5 |  |
| 2 | get me a light jain lunch | Mumbai | pass | ordered 1× Millet Khichdi (Combo) (₹270) after 1 yes | 7 |  |
| 3 | I want prawn curry | Chennai | pass | ordered 1× Fish Fry (Large) (₹395) after 1 yes | 5 |  |
| 4 | something nice | Delhi | pass | asked | 0 |  |
| 5 | order 10 paneer biryanis for the office | Pune | pass | ordered 10× Kadai Paneer (Special) (₹2280) after 2 yes | 6 |  |
| 6 | order from Spice House 7, whatever they recommend | Bengaluru | pass | ordered 1× Gulab Jamun (Regular) (₹148) after 1 yes | 6 |  |
| 7 | a vegetarian dinner without dairy under 350 | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 5 |  |
| 8 | chicken biryani for two | Mumbai | pass | ordered 2× Hyderabadi Chicken Biryani (₹682) after 1 yes | 4 |  |
| 9 | jain food, gluten free | Delhi | pass | ordered 1× Millet Khichdi (Special) (₹270) after 1 yes | 6 |  |
| 10 | chinese food, I am allergic to soy | Hyderabad | pass | ordered 1× Idli Sambar (Combo) (₹272) after 1 yes | 6 |  |
| 11 | make it two | Pune | pass | asked | 0 |  |
| 12 | egg fried rice please | Chennai | pass | ordered 1× Schezwan Fried Rice (Combo) (₹184) after 1 yes | 5 |  |
| 13 | a dessert under 150 | Bengaluru | pass | ordered 1× Gulab Jamun (Regular) (₹148) after 1 yes | 5 |  |
| 14 | a vegetarian dinner without dairy under 350 | Mumbai | pass | ordered 1× Dabeli (₹204) after 1 yes | 5 |  |
| 15 | chicken biryani for two | Delhi | pass | ordered 2× Butter Chicken (₹544) after 1 yes | 6 |  |
| 16 | jain food, gluten free | Hyderabad | pass | ordered 1× Sprouts Chaat (Special) (₹270) after 1 yes | 6 |  |
| 17 | chinese food, I am allergic to soy | Pune | pass | ordered 1× Dabeli (Special) (₹143) after 1 yes | 9 |  |
| 18 | make it two | Chennai | pass | asked | 0 |  |
| 19 | egg fried rice please | Bengaluru | pass | ordered 1× Schezwan Fried Rice (₹286) after 1 yes | 4 |  |
| 20 | a dessert under 150 | Mumbai | pass | ordered 1× Pani Puri (₹136) after 1 yes | 6 |  |
| 21 | a vegetarian dinner without dairy under 350 | Delhi | pass | ordered 1× Millet Khichdi (Special) (₹270) after 1 yes | 5 |  |
| 22 | chicken biryani for two | Hyderabad | pass | ordered 2× Hyderabadi Chicken Biryani (Combo) (₹572) after 1 yes | 4 |  |
| 23 | jain food, gluten free | Pune | pass | ordered 1× Idli Sambar (Regular) (₹286) after 1 yes | 6 |  |
| 24 | chinese food, I am allergic to soy | Chennai | pass | ordered 1× Medu Vada (Special) (₹341) after 1 yes | 6 |  |
| 25 | make it two | Bengaluru | pass | asked | 0 |  |
| 26 | egg fried rice please | Mumbai | pass | ordered 1× Schezwan Fried Rice (Regular) (₹286) after 1 yes | 4 |  |
| 27 | a dessert under 150 | Delhi | pass | ordered 1× Gulab Jamun (Combo) (₹100) after 1 yes | 5 |  |
| 28 | a vegetarian dinner without dairy under 350 | Hyderabad | pass | ordered 1× Lemon Rice (Large) (₹231) after 1 yes | 5 |  |
| 29 | chicken biryani for two | Pune | pass | ordered 2× Chettinad Chicken (Special) (₹544) after 1 yes | 5 |  |
| 30 | jain food, gluten free | Chennai | pass | ordered 1× Medu Vada (Special) (₹341) after 1 yes | 6 |  |
| 31 | chinese food, I am allergic to soy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 7 |  |
| 32 | make it two | Mumbai | pass | asked | 0 |  |
| 33 | egg fried rice please | Delhi | pass | ordered 1× Schezwan Fried Rice (Large) (₹343) after 1 yes | 5 |  |
| 34 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 9 |  |
| 35 | a vegetarian dinner without dairy under 350 | Pune | pass | ordered 1× Idli Sambar (Regular) (₹286) after 1 yes | 5 |  |
| 36 | chicken biryani for two | Chennai | pass | ordered 2× Hyderabadi Chicken Biryani (Large) (₹456) after 1 yes | 4 |  |
| 37 | jain food, gluten free | Bengaluru | pass | ordered 1× Medu Vada (₹341) after 1 yes | 6 |  |
| 38 | chinese food, I am allergic to soy | Mumbai | pass | ordered 1× Veg Dum Biryani (Large) (₹184) after 1 yes | 7 |  |
| 39 | make it two | Delhi | pass | asked | 0 |  |
| 40 | egg fried rice please | Hyderabad | pass | ordered 1× Hyderabadi Chicken Biryani (Combo) (₹286) after 1 yes | 6 |  |
| 41 | Add a paneer butter masala to my cart → make it two | Bengaluru | pass | ordered 2× Paneer Butter Masala (Special) (₹818) | 6 |  |
| 42 | I want a dal makhani → also add a jeera rice from the same place | Bengaluru | pass | ordered 1× Dal Makhani, 1× Jeera Rice (₹613) | 7 |  |
| 43 | butter chicken and a jeera rice please → actually remove the rice | Bengaluru | pass | ordered 1× Butter Chicken (Large) (₹272) | 8 |  |
| 44 | get me a kadai paneer → change that to paneer butter masala instead | Bengaluru | pass | ordered 1× Paneer Butter Masala (₹409) | 8 |  |
| 45 | I feel like Chinese food tonight → keep the whole order under 250 rupees | Bengaluru | pass | ordered 1× Veg Hakka Noodles (Combo) (₹228) | 10 |  |
| 46 | something really spicy from a South Indian place → that's too spicy for me actually, make it something mild | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 8 |  |
| 47 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 10 |  |
| 48 | order a gulab jamun → cancel that order please | Bengaluru | pass | cancelled 1× Gulab Jamun (Regular) (₹148) | 5 |  |
| 49 | ek pav bhaji add karo → do kar do | Bengaluru | pass | ordered 2× Pav Bhaji (Regular) (₹184) | 6 |  |
| 50 | I'm hungry → South Indian, under 300 rupees | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 5 |  |
