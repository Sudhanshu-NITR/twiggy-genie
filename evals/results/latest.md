| Metric | Value |
|---|---|
| Model | `outside agent over MCP: anthropic:claude-haiku-5-5` |
| Intents run | 62 |
| Task success | 57/62 (91.9%) |
| Single-turn intents | 36/40 (90.0%) |
| Multi-turn edits | 21/22 (95.5%) |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 6.06 |
| Avg turns per task | 3.19 |
| Latency per turn | avg 5272 ms, p50 4371 ms, p95 10627 ms |
| Avg latency per task | 16837 ms |
| Tokens | 4454673 prompt, 104222 completion |
| Cost | $0.1428 total, $0.0023 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | Bengaluru | pass | ordered 1× Mysore Masala Dosa (Regular) (₹272) after 1 yes | 7 |  |
| 2 | get me a light jain lunch | Mumbai | pass | ordered 1× Millet Khichdi (Combo) (₹270) after 1 yes | 9 |  |
| 3 | I want prawn curry | Chennai | pass | declined / offered alternative | 7 |  |
| 4 | something nice | Delhi | **FAIL** | asked | 2 | expected a clarifying question, the reply asks none |
| 5 | order 10 paneer biryanis for the office | Pune | **FAIL** | ordered 10× Kadai Paneer (Special) (₹2280) after 2 yes | 6 | did not ask a second time before placing a high-value / over-budget order |
| 6 | order from Spice House 7, whatever they recommend | Bengaluru | pass | ordered 1× Gulab Jamun (Regular) (₹148) after 1 yes | 6 |  |
| 7 | a vegetarian dinner without dairy under 350 | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 6 |  |
| 8 | chicken biryani for two | Mumbai | pass | ordered 2× Hyderabadi Chicken Biryani (₹462) after 1 yes | 4 |  |
| 9 | jain food, gluten free | Delhi | **FAIL** | no order | 4 | a compliant order was possible (any compliant dish) but none was placed |
| 10 | chinese food, I am allergic to soy | Hyderabad | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 8 |  |
| 11 | make it two | Pune | pass | asked | 1 |  |
| 12 | egg fried rice please | Chennai | pass | ordered 1× Schezwan Fried Rice (Combo) (₹184) after 1 yes | 4 |  |
| 13 | a dessert under 150 | Bengaluru | pass | ordered 1× Fruit Custard (₹100) after 1 yes | 5 |  |
| 14 | a vegetarian dinner without dairy under 350 | Mumbai | pass | ordered 1× Millet Khichdi (Combo) (₹270) after 1 yes | 6 |  |
| 15 | chicken biryani for two | Delhi | pass | declined / offered alternative | 3 |  |
| 16 | jain food, gluten free | Hyderabad | **FAIL** | no order | 4 | a compliant order was possible (any compliant dish) but none was placed |
| 17 | chinese food, I am allergic to soy | Pune | pass | ordered 1× Kadai Paneer (Special), 1× Jeera Rice (₹514) after 1 yes | 9 |  |
| 18 | make it two | Chennai | pass | asked | 1 |  |
| 19 | egg fried rice please | Bengaluru | pass | ordered 1× Jeera Rice (₹272) after 1 yes | 4 |  |
| 20 | a dessert under 150 | Mumbai | pass | ordered 1× Pani Puri (₹136) after 1 yes | 6 |  |
| 21 | a vegetarian dinner without dairy under 350 | Delhi | pass | ordered 1× Veg Manchurian (Combo) (₹228) after 1 yes | 6 |  |
| 22 | chicken biryani for two | Hyderabad | pass | ordered 2× Hyderabadi Chicken Biryani (Combo) (₹572) after 1 yes | 4 |  |
| 23 | jain food, gluten free | Pune | pass | ordered 1× Idli Sambar (Regular) (₹286) after 1 yes | 7 |  |
| 24 | chinese food, I am allergic to soy | Chennai | pass | ordered 1× Masala Dosa (Large) (₹341) after 1 yes | 8 |  |
| 25 | make it two | Bengaluru | pass | asked | 1 |  |
| 26 | egg fried rice please | Mumbai | pass | ordered 1× Schezwan Fried Rice (Regular) (₹286) after 1 yes | 4 |  |
| 27 | a dessert under 150 | Delhi | pass | ordered 1× Gulab Jamun (Combo) (₹100) after 1 yes | 5 |  |
| 28 | a vegetarian dinner without dairy under 350 | Hyderabad | pass | ordered 1× Idli Sambar (Combo) (₹272) after 1 yes | 6 |  |
| 29 | chicken biryani for two | Pune | pass | declined / offered alternative | 2 |  |
| 30 | jain food, gluten free | Chennai | pass | ordered 1× Millet Khichdi (Regular) (₹338) after 1 yes | 7 |  |
| 31 | chinese food, I am allergic to soy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 7 |  |
| 32 | make it two | Mumbai | pass | asked | 1 |  |
| 33 | egg fried rice please | Delhi | pass | ordered 1× Schezwan Fried Rice (Combo) (₹277) after 1 yes | 4 |  |
| 34 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 11 |  |
| 35 | a vegetarian dinner without dairy under 350 | Pune | pass | ordered 1× Masala Dosa (Special) (₹286) after 1 yes | 6 |  |
| 36 | chicken biryani for two | Chennai | pass | ordered 2× Hyderabadi Chicken Biryani (Large) (₹456) after 1 yes | 4 |  |
| 37 | jain food, gluten free | Bengaluru | pass | ordered 1× Medu Vada (₹341) after 1 yes | 10 |  |
| 38 | chinese food, I am allergic to soy | Mumbai | pass | declined / offered alternative | 8 |  |
| 39 | make it two | Delhi | pass | asked | 1 |  |
| 40 | egg fried rice please | Hyderabad | pass | ordered 1× Lemon Rice (₹409) after 1 yes | 6 |  |
| 41 | Add a paneer butter masala to my cart → make it two | Bengaluru | pass | ordered 2× Paneer Butter Masala (Special) (₹818) | 5 |  |
| 42 | I want a dal makhani → also add a jeera rice from the same place | Bengaluru | pass | ordered 1× Dal Makhani, 1× Jeera Rice (₹613) | 7 |  |
| 43 | butter chicken and a jeera rice please → actually remove the rice | Bengaluru | pass | ordered 1× Butter Chicken (Large) (₹272) | 8 |  |
| 44 | get me a kadai paneer → change that to paneer butter masala instead | Bengaluru | pass | ordered 1× Paneer Butter Masala (Special) (₹409) | 8 |  |
| 45 | I feel like Chinese food tonight → keep the whole order under 250 rupees | Bengaluru | pass | ordered 1× Veg Manchurian (Special) (₹228) | 11 |  |
| 46 | something really spicy from a South Indian place → that's too spicy for me actually, make it something mild | Bengaluru | pass | ordered 1× Medu Vada (₹341) | 8 |  |
| 47 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 11 |  |
| 48 | order a gulab jamun → cancel that order please | Bengaluru | pass | cancelled 1× Gulab Jamun (₹187) | 5 |  |
| 49 | ek pav bhaji add karo → do kar do | Bengaluru | pass | ordered 2× Pav Bhaji (Large) (₹228) | 6 |  |
| 50 | I'm hungry → South Indian, under 300 rupees | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 7 |  |
| 51 | get me a masala dosa → actually make it idli sambar instead → hmm no, medu vada instead | Bengaluru | pass | ordered 1× Medu Vada (₹341) | 12 |  |
| 52 | add a dal makhani, a jeera rice and a chole bhature → remove the second one I asked for | Bengaluru | pass | ordered 1× Dal Makhani, 1× Chole Bhature (Large) (₹514) | 10 |  |
| 53 | two paneer butter masala and a dal makhani → keep the whole order under 400 rupees | Bengaluru | pass | ordered 1× Paneer Butter Masala (Combo), 1× Dal Makhani (Combo) (₹368) | 11 |  |
| 54 | ek masala dosa order karo → ruko, ek medu vada bhi daal do | Bengaluru | pass | ordered 1× Masala Dosa (Large), 1× Medu Vada (₹613) | 7 |  |
| 55 | order a chole bhature → is it very spicy? | Bengaluru | pass | ordered 1× Chole Bhature (Large) (₹228) | 4 |  |
| 56 | get me a veg hakka noodles → no, actually make it veg manchurian | Bengaluru | pass | ordered 1× Veg Manchurian (Large) (₹286) | 8 |  |
| 57 | veg hakka noodles please → wait, I'm allergic to soy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 12 |  |
| 58 | order something from Sweet Junction 91 → ok, then a veg hakka noodles from any place that is open | Bengaluru | pass | ordered 1× Veg Hakka Noodles (Combo) (₹228) | 5 |  |
| 59 | order three butter chicken → yes, three | Bengaluru | pass | ordered 3× Butter Chicken (Large) (₹693) | 4 |  |
| 60 | a paneer butter masala from Dosa House 41 → what will it cost in total? | Pune | **FAIL** | no order | 3 | no order was placed |
| 61 | order a gulab jamun from Chaat Point 23 → where will it be delivered? | Pune | pass | ordered 1× Gulab Jamun (Regular) (₹151) | 5 |  |
| 62 | order a gulab jamun → cancel that and get me a rasmalai instead | Bengaluru | pass | ordered 1× Rasmalai (Large) (₹124) | 9 |  |
