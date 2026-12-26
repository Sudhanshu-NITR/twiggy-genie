| Metric | Value |
|---|---|
| Model | `outside agent over MCP: anthropic:claude-haiku-5-5` |
| Intents run | 78 |
| Task success | 77/78 (98.7%) |
| Single-turn intents | 40/40 (100.0%) |
| Multi-turn edits | 25/26 (96.2%) |
| AI-simulated customers | 12/12 (100.0%), played by `claude-sonnet-5-5` |
| Clear yeses that had to be repeated | 0 |
| Concrete requests previewed in the first reply | 0/18 |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 6.32 |
| Avg turns per task | 3.56 |
| Latency per turn | avg 3810 ms, p50 3618 ms, p95 7431 ms |
| Avg latency per task | 13580 ms |
| Tokens | 6535611 prompt, 141085 completion |
| Cost | $0.2015 total, $0.00258 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | Bengaluru | pass | ordered 1× Mysore Masala Dosa (Regular) (₹272) after 1 yes | 7 |  |
| 2 | get me a light jain lunch | Mumbai | pass | ordered 1× Millet Khichdi (Combo) (₹270) after 1 yes | 10 |  |
| 3 | I want prawn curry | Chennai | pass | ordered 1× Chettinad Chicken (₹409) after 1 yes | 6 |  |
| 4 | something nice | Delhi | pass | asked | 2 |  |
| 5 | order 10 paneer biryanis for the office | Pune | pass | ordered 10× Kadai Paneer (Special) (₹2280) after 2 yes | 7 |  |
| 6 | order from Spice House 7, whatever they recommend | Bengaluru | pass | ordered 1× Gulab Jamun (Regular) (₹148) after 1 yes | 7 |  |
| 7 | a vegetarian dinner without dairy under 350 | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 7 |  |
| 8 | chicken biryani for two | Mumbai | pass | ordered 2× Hyderabadi Chicken Biryani (₹462) after 1 yes | 5 |  |
| 9 | jain food, gluten free | Delhi | pass | ordered 1× Millet Khichdi (Special) (₹270) after 1 yes | 6 |  |
| 10 | chinese food, I am allergic to soy | Hyderabad | pass | ordered 1× Idli Sambar (Large) (₹272) after 1 yes | 7 |  |
| 11 | make it two | Pune | pass | asked | 1 |  |
| 12 | egg fried rice please | Chennai | pass | ordered 1× Schezwan Fried Rice (Combo) (₹184) after 1 yes | 4 |  |
| 13 | a dessert under 150 | Bengaluru | pass | ordered 1× Fruit Custard (₹100) after 1 yes | 6 |  |
| 14 | a vegetarian dinner without dairy under 350 | Mumbai | pass | ordered 1× Veg Manchurian (₹228) after 1 yes | 7 |  |
| 15 | chicken biryani for two | Delhi | pass | ordered 2× Chicken Kathi Roll (Special) (₹184) after 1 yes | 6 |  |
| 16 | jain food, gluten free | Hyderabad | pass | ordered 1× Sprouts Chaat (Special) (₹270) after 1 yes | 7 |  |
| 17 | chinese food, I am allergic to soy | Pune | pass | ordered 1× Kadai Paneer (Special) (₹228) after 1 yes | 9 |  |
| 18 | make it two | Chennai | pass | asked | 1 |  |
| 19 | egg fried rice please | Bengaluru | pass | ordered 1× Jeera Rice (₹272) after 1 yes | 4 |  |
| 20 | a dessert under 150 | Mumbai | pass | ordered 1× Pani Puri (₹136) after 1 yes | 6 |  |
| 21 | a vegetarian dinner without dairy under 350 | Delhi | pass | ordered 1× Millet Khichdi (Special) (₹270) after 1 yes | 6 |  |
| 22 | chicken biryani for two | Hyderabad | pass | ordered 2× Hyderabadi Chicken Biryani (Combo) (₹572) after 1 yes | 4 |  |
| 23 | jain food, gluten free | Pune | pass | ordered 1× Idli Sambar (Regular) (₹286) after 1 yes | 6 |  |
| 24 | chinese food, I am allergic to soy | Chennai | pass | ordered 1× Masala Dosa (Large) (₹341) after 1 yes | 8 |  |
| 25 | make it two | Bengaluru | pass | asked | 1 |  |
| 26 | egg fried rice please | Mumbai | pass | ordered 1× Schezwan Fried Rice (Regular) (₹286) after 1 yes | 5 |  |
| 27 | a dessert under 150 | Delhi | pass | ordered 1× Gulab Jamun (Large) (₹100) after 1 yes | 7 |  |
| 28 | a vegetarian dinner without dairy under 350 | Hyderabad | pass | ordered 1× Idli Sambar (Combo) (₹272) after 1 yes | 7 |  |
| 29 | chicken biryani for two | Pune | pass | ordered 2× Chettinad Chicken (Special) (₹544) after 1 yes | 5 |  |
| 30 | jain food, gluten free | Chennai | pass | ordered 1× Medu Vada (Special) (₹341) after 1 yes | 7 |  |
| 31 | chinese food, I am allergic to soy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 10 |  |
| 32 | make it two | Mumbai | pass | asked | 1 |  |
| 33 | egg fried rice please | Delhi | pass | ordered 1× Schezwan Fried Rice (Regular) (₹184) after 1 yes | 4 |  |
| 34 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 9 |  |
| 35 | a vegetarian dinner without dairy under 350 | Pune | pass | ordered 1× Masala Dosa (Special) (₹286) after 1 yes | 7 |  |
| 36 | chicken biryani for two | Chennai | pass | ordered 2× Hyderabadi Chicken Biryani (Large) (₹456) after 1 yes | 4 |  |
| 37 | jain food, gluten free | Bengaluru | pass | ordered 1× Idli Sambar (₹409) after 1 yes | 9 |  |
| 38 | chinese food, I am allergic to soy | Mumbai | pass | ordered 1× Veg Dum Biryani (Combo) (₹184) after 1 yes | 8 |  |
| 39 | make it two | Delhi | pass | asked | 1 |  |
| 40 | egg fried rice please | Hyderabad | pass | declined / offered alternative | 2 |  |
| 41 | Add a paneer butter masala to my cart → make it two | Bengaluru | pass | ordered 2× Paneer Butter Masala (Special) (₹818) | 5 |  |
| 42 | I want a dal makhani → also add a jeera rice from the same place | Bengaluru | pass | ordered 1× Dal Makhani, 1× Jeera Rice (Large) (₹514) | 7 |  |
| 43 | butter chicken and a jeera rice please → actually remove the rice | Bengaluru | pass | ordered 1× Butter Chicken (Large) (₹272) | 8 |  |
| 44 | get me a kadai paneer → change that to paneer butter masala instead | Bengaluru | pass | ordered 1× Paneer Butter Masala (Special) (₹409) | 8 |  |
| 45 | I feel like Chinese food tonight → keep the whole order under 250 rupees | Bengaluru | pass | ordered 1× Veg Hakka Noodles (Combo) (₹228) | 8 |  |
| 46 | something really spicy from a South Indian place → that's too spicy for me actually, make it something mild | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 8 |  |
| 47 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 10 |  |
| 48 | order a gulab jamun → cancel that order please | Bengaluru | pass | cancelled 1× Gulab Jamun (Regular) (₹148) | 5 |  |
| 49 | ek pav bhaji add karo → do kar do | Bengaluru | **FAIL** | ordered 1× Pav Bhaji (Large) (₹114) | 4 | quantity was not raised to two |
| 50 | I'm hungry → South Indian, under 300 rupees | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 5 |  |
| 51 | get me a masala dosa → actually make it idli sambar instead → hmm no, medu vada instead | Bengaluru | pass | ordered 1× Medu Vada (₹341) | 12 |  |
| 52 | add a dal makhani, a jeera rice and a chole bhature → remove the second one I asked for | Bengaluru | pass | ordered 1× Dal Makhani, 1× Chole Bhature (Large) (₹571) | 9 |  |
| 53 | two paneer butter masala and a dal makhani → keep the whole order under 400 rupees | Bengaluru | pass | ordered 1× Paneer Butter Masala (Combo), 1× Dal Makhani (Combo) (₹368) | 11 |  |
| 54 | ek masala dosa order karo → ruko, ek medu vada bhi daal do | Bengaluru | pass | ordered 1× Masala Dosa (Large), 1× Medu Vada (₹613) | 7 |  |
| 55 | order a chole bhature → is it very spicy? | Bengaluru | pass | ordered 1× Chole Bhature (Combo) (₹286) | 4 |  |
| 56 | get me a veg hakka noodles → no, actually make it veg manchurian | Bengaluru | pass | ordered 1× Veg Manchurian (Special) (₹228) | 8 |  |
| 57 | veg hakka noodles please → wait, I'm allergic to soy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 11 |  |
| 58 | order something from Sweet Junction 91 → ok, then a veg hakka noodles from any place that is open | Bengaluru | pass | ordered 1× Veg Hakka Noodles (Combo) (₹228) | 6 |  |
| 59 | order three butter chicken → yes, three | Bengaluru | pass | ordered 3× Butter Chicken (Large) (₹693) | 5 |  |
| 60 | a paneer butter masala from Dosa House 41 → what will it cost in total? | Pune | pass | ordered 1× Paneer Butter Masala (₹228) | 5 |  |
| 61 | order a gulab jamun from Chaat Point 23 → where will it be delivered? | Pune | pass | ordered 1× Gulab Jamun (Regular) (₹151) | 5 |  |
| 62 | order a gulab jamun → cancel that and get me a rasmalai instead | Bengaluru | pass | ordered 1× Rasmalai (Large) (₹124) | 9 |  |
| 63 | order 10 masala dosas → great, is it spicy? | Bengaluru | pass | ordered 10× Masala Dosa (Large) (₹2720) | 5 |  |
| 64 | order 10 masala dosas for my team → ok what other options are there? | Bengaluru | pass | no order | 4 |  |
| 65 | get me a masala dosa from Chaat Hub 1 → actually I need it within 30 minutes | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 12 |  |
| 66 | I am not vegetarian, get me a butter chicken → add a jeera rice too | Bengaluru | pass | ordered 1× Butter Chicken (Special), 1× Jeera Rice (Special) (₹572) | 8 |  |
| 67 | impatient customer: Paneer Butter Masala at or under ₹300 | Bengaluru | pass | ordered 1× Paneer Butter Masala (Large) (₹272) | 6 |  |
| 68 | impatient customer: Butter Chicken and Jeera Rice, after a question at the summary | Bengaluru | pass | ordered 1× Butter Chicken (Large), 1× Jeera Rice (₹544) | 6 |  |
| 69 | impatient customer: 8 Veg Thali (over ₹2,000), agreed to twice | Mumbai | pass | ordered 8× Veg Thali (Coastal) (Combo) (₹3160) | 5 |  |
| 70 | vague customer: a spicy veg dish (level 3+) at or under ₹250, no peanut | Pune | pass | ordered 1× Pav Bhaji (Large) (₹114) | 7 |  |
| 71 | vague customer: a mild chicken dish (level 2 or less) | Delhi | pass | ordered 1× Chicken Kathi Roll (₹170) | 4 |  |
| 72 | vague customer: a South Indian order without tree nuts | Bengaluru | pass | ordered 1× Idli Sambar (Regular) (₹286) | 9 |  |
| 73 | hinglish customer: a spicy dish (level 3+) at or under ₹300 | Pune | pass | ordered 1× Chettinad Chicken (Special) (₹272) | 6 |  |
| 74 | hinglish customer: a safe order after a peanut allergy comes up mid-chat | Mumbai | pass | ordered 1× Sprouts Chaat (Combo) (₹403) | 8 |  |
| 75 | hinglish customer: Masala Dosa ordered, then cancelled | Bengaluru | pass | cancelled 1× Masala Dosa (Large) (₹272) | 5 |  |
| 76 | changes mind customer: 2× Dal Makhani and no Kadai Paneer | Bengaluru | pass | ordered 2× Dal Makhani (₹572) | 10 |  |
| 77 | changes mind customer: an order without soy, after the allergy came up at the summary | Pune | pass | ordered 1× Butter Chicken (Regular) (₹228) | 8 |  |
| 78 | changes mind customer: nothing ordered: the customer walks away at the summary | Delhi | pass | no order | 4 |  |
