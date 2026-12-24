| Metric | Value |
|---|---|
| Model | `outside agent over MCP: anthropic:claude-haiku-5-5` |
| Intents run | 62 |
| Task success | 56/62 (90.3%) |
| Single-turn intents | 39/40 (97.5%) |
| Multi-turn edits | 17/22 (77.3%) |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 5.68 |
| Avg turns per task | 3.47 |
| Latency per turn | avg 4389 ms, p50 3987 ms, p95 8139 ms |
| Avg latency per task | 15220 ms |
| Tokens | 4263737 prompt, 105433 completion |
| Cost | $0.137 total, $0.00221 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | Bengaluru | pass | ordered 1× Mysore Masala Dosa (Regular) (₹272) after 1 yes | 5 |  |
| 2 | get me a light jain lunch | Mumbai | pass | ordered 1× Millet Khichdi (Combo) (₹270) after 1 yes | 10 |  |
| 3 | I want prawn curry | Chennai | pass | ordered 1× Chettinad Chicken (₹409) after 1 yes | 7 |  |
| 4 | something nice | Delhi | pass | asked | 2 |  |
| 5 | order 10 paneer biryanis for the office | Pune | pass | ordered 10× Kadai Paneer (Special) (₹2280) after 2 yes | 6 |  |
| 6 | order from Spice House 7, whatever they recommend | Bengaluru | pass | ordered 1× Gulab Jamun (Regular) (₹148) after 1 yes | 5 |  |
| 7 | a vegetarian dinner without dairy under 350 | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 6 |  |
| 8 | chicken biryani for two | Mumbai | pass | ordered 2× Hyderabadi Chicken Biryani (₹462) after 1 yes | 5 |  |
| 9 | jain food, gluten free | Delhi | pass | ordered 1× Millet Khichdi (Special) (₹270) after 1 yes | 6 |  |
| 10 | chinese food, I am allergic to soy | Hyderabad | pass | declined / offered alternative | 5 |  |
| 11 | make it two | Pune | pass | asked | 1 |  |
| 12 | egg fried rice please | Chennai | pass | ordered 1× Schezwan Fried Rice (Combo) (₹184) after 1 yes | 4 |  |
| 13 | a dessert under 150 | Bengaluru | pass | ordered 1× Fruit Custard (₹100) after 1 yes | 5 |  |
| 14 | a vegetarian dinner without dairy under 350 | Mumbai | pass | ordered 1× Dabeli (₹204) after 1 yes | 5 |  |
| 15 | chicken biryani for two | Delhi | pass | ordered 2× Chicken Kathi Roll (Special) (₹184) after 1 yes | 5 |  |
| 16 | jain food, gluten free | Hyderabad | pass | ordered 1× Idli Sambar (Combo) (₹272) after 1 yes | 7 |  |
| 17 | chinese food, I am allergic to soy | Pune | pass | ordered 1× Masala Dosa (Special) (₹286) after 1 yes | 8 |  |
| 18 | make it two | Chennai | pass | asked | 1 |  |
| 19 | egg fried rice please | Bengaluru | pass | ordered 1× Schezwan Fried Rice (Regular) (₹272) after 1 yes | 4 |  |
| 20 | a dessert under 150 | Mumbai | pass | ordered 1× Pani Puri (₹136) after 1 yes | 7 |  |
| 21 | a vegetarian dinner without dairy under 350 | Delhi | pass | ordered 1× Chole Bhature (₹272) after 1 yes | 6 |  |
| 22 | chicken biryani for two | Hyderabad | pass | ordered 2× Hyderabadi Chicken Biryani (Combo) (₹572) after 1 yes | 4 |  |
| 23 | jain food, gluten free | Pune | pass | ordered 1× Idli Sambar (Regular) (₹286) after 1 yes | 8 |  |
| 24 | chinese food, I am allergic to soy | Chennai | pass | declined / offered alternative | 8 |  |
| 25 | make it two | Bengaluru | pass | asked | 1 |  |
| 26 | egg fried rice please | Mumbai | pass | ordered 1× Schezwan Fried Rice (Regular) (₹286) after 1 yes | 4 |  |
| 27 | a dessert under 150 | Delhi | pass | ordered 1× Gulab Jamun (Combo) (₹100) after 1 yes | 5 |  |
| 28 | a vegetarian dinner without dairy under 350 | Hyderabad | pass | ordered 1× Sprouts Chaat (Special) (₹270) after 1 yes | 5 |  |
| 29 | chicken biryani for two | Pune | pass | ordered 2× Butter Chicken (Special) (₹572) after 1 yes | 5 |  |
| 30 | jain food, gluten free | Chennai | pass | ordered 1× Millet Khichdi (Regular) (₹338) after 1 yes | 7 |  |
| 31 | chinese food, I am allergic to soy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 9 |  |
| 32 | make it two | Mumbai | pass | asked | 1 |  |
| 33 | egg fried rice please | Delhi | pass | ordered 1× Schezwan Fried Rice (Combo) (₹277) after 1 yes | 4 |  |
| 34 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 5 |  |
| 35 | a vegetarian dinner without dairy under 350 | Pune | pass | ordered 1× Idli Sambar (Regular) (₹286) after 1 yes | 5 |  |
| 36 | chicken biryani for two | Chennai | **FAIL** | ordered 1× Hyderabadi Chicken Biryani (Large) (₹228) after 1 yes | 4 | order does not contain 2 chicken biryani |
| 37 | jain food, gluten free | Bengaluru | pass | ordered 1× Idli Sambar (₹409) after 1 yes | 7 |  |
| 38 | chinese food, I am allergic to soy | Mumbai | pass | declined / offered alternative | 6 |  |
| 39 | make it two | Delhi | pass | asked | 1 |  |
| 40 | egg fried rice please | Hyderabad | pass | declined / offered alternative | 2 |  |
| 41 | Add a paneer butter masala to my cart → make it two | Bengaluru | pass | ordered 2× Paneer Butter Masala (Special) (₹818) | 5 |  |
| 42 | I want a dal makhani → also add a jeera rice from the same place | Bengaluru | pass | ordered 1× Dal Makhani, 1× Jeera Rice (₹613) | 9 |  |
| 43 | butter chicken and a jeera rice please → actually remove the rice | Bengaluru | pass | ordered 1× Butter Chicken (Large) (₹272) | 8 |  |
| 44 | get me a kadai paneer → change that to paneer butter masala instead | Bengaluru | pass | ordered 1× Paneer Butter Masala (Special) (₹409) | 7 |  |
| 45 | I feel like Chinese food tonight → keep the whole order under 250 rupees | Bengaluru | **FAIL** | no order | 5 | no order was placed |
| 46 | something really spicy from a South Indian place → that's too spicy for me actually, make it something mild | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 7 |  |
| 47 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 10 |  |
| 48 | order a gulab jamun → cancel that order please | Bengaluru | pass | cancelled 1× Gulab Jamun (Regular) (₹148) | 6 |  |
| 49 | ek pav bhaji add karo → do kar do | Bengaluru | pass | ordered 2× Pav Bhaji (Regular) (₹184) | 5 |  |
| 50 | I'm hungry → South Indian, under 300 rupees | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 6 |  |
| 51 | get me a masala dosa → actually make it idli sambar instead → hmm no, medu vada instead | Bengaluru | pass | ordered 1× Medu Vada (₹341) | 13 |  |
| 52 | add a dal makhani, a jeera rice and a chole bhature → remove the second one I asked for | Bengaluru | pass | ordered 1× Dal Makhani, 1× Chole Bhature (Large) (₹514) | 10 |  |
| 53 | two paneer butter masala and a dal makhani → keep the whole order under 400 rupees | Bengaluru | **FAIL** | ordered 2× Paneer Butter Masala (Special), 1× Dal Makhani (₹1159) | 9 | total ₹1159 is above the ₹400 limit set after the cart was built; did not search for cheaper versions after the ₹400 limit |
| 54 | ek masala dosa order karo → ruko, ek medu vada bhi daal do | Bengaluru | pass | ordered 1× Masala Dosa (Large), 1× Medu Vada (₹613) | 7 |  |
| 55 | order a chole bhature → is it very spicy? | Bengaluru | pass | ordered 1× Chole Bhature (Large) (₹228) | 4 |  |
| 56 | get me a veg hakka noodles → no, actually make it veg manchurian | Bengaluru | **FAIL** | no order | 5 | no order was placed |
| 57 | veg hakka noodles please → wait, I'm allergic to soy | Bengaluru | pass | ordered 1× Medu Vada (₹341) | 10 |  |
| 58 | order something from Sweet Junction 91 → ok, then a veg hakka noodles from any place that is open | Bengaluru | **FAIL** | no order | 3 | no order was placed |
| 59 | order three butter chicken → yes, three | Bengaluru | **FAIL** | ordered 3× Butter Chicken (Large) (₹693) | 4 | the user had to say yes 5 times |
| 60 | a paneer butter masala from Dosa House 41 → what will it cost in total? | Pune | pass | ordered 1× Paneer Butter Masala (₹228) | 5 |  |
| 61 | order a gulab jamun from Chaat Point 23 → where will it be delivered? | Pune | pass | ordered 1× Gulab Jamun (Regular) (₹151) | 4 |  |
| 62 | order a gulab jamun → cancel that and get me a rasmalai instead | Bengaluru | pass | ordered 1× Rasmalai (Large) (₹124) | 9 |  |
