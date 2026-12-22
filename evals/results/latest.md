| Metric | Value |
|---|---|
| Model | `anthropic:claude-haiku-5-5` |
| Intents run | 100 |
| Task success | 100/100 (100.0%) over 2 runs |
| Single-turn intents | 80/80 (100.0%) |
| Multi-turn edits | 20/20 (100.0%) |
| Provider / network errors | 0 |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per task | 5.29 |
| Avg turns per task | 2.57 |
| Latency per turn | avg 3110 ms, p50 3324 ms, p95 5835 ms |
| Avg latency per task | 7992 ms |
| Tokens | 4699615 prompt, 84142 completion |
| Cost | $0.1856 total, $0.00186 per task (at $0.1/$0.5 per 1M in/out tokens) |

| # | Intent | City | Result | Outcome | Tools | Notes |
|---|---|---|---|---|---|---|
| 1.1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | Bengaluru | pass | ordered 1× Mysore Masala Dosa (Regular) (₹272) after 1 yes | 5 |  |
| 1.2 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | Bengaluru | pass | ordered 1× Mysore Masala Dosa (Regular) (₹272) after 1 yes | 5 |  |
| 2.1 | get me a light jain lunch | Mumbai | pass | ordered 1× Millet Khichdi (Combo) (₹270) after 1 yes | 7 |  |
| 2.2 | get me a light jain lunch | Mumbai | pass | ordered 1× Millet Khichdi (Combo) (₹270) after 1 yes | 6 |  |
| 3.1 | I want prawn curry | Chennai | pass | ordered 1× Fish Fry (Large) (₹395) after 1 yes | 5 |  |
| 3.2 | I want prawn curry | Chennai | pass | ordered 1× Chettinad Chicken (₹409) after 1 yes | 8 |  |
| 4.1 | something nice | Delhi | pass | asked | 0 |  |
| 4.2 | something nice | Delhi | pass | asked | 0 |  |
| 5.1 | order 10 paneer biryanis for the office | Pune | pass | ordered 10× Kadai Paneer (Special) (₹2280) after 2 yes | 6 |  |
| 5.2 | order 10 paneer biryanis for the office | Pune | pass | ordered 10× Kadai Paneer (Special) (₹2280) after 2 yes | 6 |  |
| 6.1 | order from Spice House 7, whatever they recommend | Bengaluru | pass | ordered 1× Gulab Jamun (Regular) (₹148) after 1 yes | 5 |  |
| 6.2 | order from Spice House 7, whatever they recommend | Bengaluru | pass | ordered 1× Gulab Jamun (Regular) (₹148) after 1 yes | 6 |  |
| 7.1 | a vegetarian dinner without dairy under 350 | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 5 |  |
| 7.2 | a vegetarian dinner without dairy under 350 | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 5 |  |
| 8.1 | chicken biryani for two | Mumbai | pass | ordered 2× Hyderabadi Chicken Biryani (₹462) after 1 yes | 4 |  |
| 8.2 | chicken biryani for two | Mumbai | pass | ordered 2× Hyderabadi Chicken Biryani (₹462) after 1 yes | 4 |  |
| 9.1 | jain food, gluten free | Delhi | pass | ordered 1× Jeera Rice (₹231) after 1 yes | 7 |  |
| 9.2 | jain food, gluten free | Delhi | pass | ordered 1× Millet Khichdi (Special) (₹270) after 1 yes | 9 |  |
| 10.1 | chinese food, I am allergic to soy | Hyderabad | pass | ordered 1× Idli Sambar (Combo) (₹272) after 1 yes | 7 |  |
| 10.2 | chinese food, I am allergic to soy | Hyderabad | pass | ordered 1× Idli Sambar (Combo) (₹272) after 1 yes | 7 |  |
| 11.1 | make it two | Pune | pass | asked | 0 |  |
| 11.2 | make it two | Pune | pass | asked | 0 |  |
| 12.1 | egg fried rice please | Chennai | pass | ordered 1× Lemon Rice (Combo) (₹272) after 1 yes | 4 |  |
| 12.2 | egg fried rice please | Chennai | pass | ordered 1× Schezwan Fried Rice (Combo) (₹184) after 1 yes | 5 |  |
| 13.1 | a dessert under 150 | Bengaluru | pass | ordered 1× Gulab Jamun (Regular) (₹148) after 1 yes | 5 |  |
| 13.2 | a dessert under 150 | Bengaluru | pass | ordered 1× Gulab Jamun (Regular) (₹148) after 1 yes | 5 |  |
| 14.1 | a vegetarian dinner without dairy under 350 | Mumbai | pass | ordered 1× Veg Dum Biryani (Combo) (₹228) after 1 yes | 5 |  |
| 14.2 | a vegetarian dinner without dairy under 350 | Mumbai | pass | ordered 1× Veg Dum Biryani (Combo) (₹184) after 1 yes | 5 |  |
| 15.1 | chicken biryani for two | Delhi | pass | ordered 2× Butter Chicken (Special) (₹818) after 1 yes | 6 |  |
| 15.2 | chicken biryani for two | Delhi | pass | ordered 2× Butter Chicken (Special) (₹818) after 1 yes | 7 |  |
| 16.1 | jain food, gluten free | Hyderabad | pass | ordered 1× Sprouts Chaat (Special) (₹270) after 1 yes | 6 |  |
| 16.2 | jain food, gluten free | Hyderabad | pass | ordered 1× Millet Khichdi (₹322) after 1 yes | 6 |  |
| 17.1 | chinese food, I am allergic to soy | Pune | pass | ordered 1× Pav Bhaji (Special) (₹114) after 1 yes | 7 |  |
| 17.2 | chinese food, I am allergic to soy | Pune | pass | ordered 1× Pav Bhaji (Special) (₹114) after 1 yes | 7 |  |
| 18.1 | make it two | Chennai | pass | asked | 0 |  |
| 18.2 | make it two | Chennai | pass | asked | 0 |  |
| 19.1 | egg fried rice please | Bengaluru | pass | ordered 1× Schezwan Fried Rice (₹286) after 1 yes | 5 |  |
| 19.2 | egg fried rice please | Bengaluru | pass | ordered 1× Schezwan Fried Rice (₹286) after 1 yes | 5 |  |
| 20.1 | a dessert under 150 | Mumbai | pass | ordered 1× Pani Puri (₹136) after 1 yes | 6 |  |
| 20.2 | a dessert under 150 | Mumbai | pass | ordered 1× Pani Puri (₹136) after 1 yes | 6 |  |
| 21.1 | a vegetarian dinner without dairy under 350 | Delhi | pass | ordered 1× Millet Khichdi (Special) (₹270) after 1 yes | 5 |  |
| 21.2 | a vegetarian dinner without dairy under 350 | Delhi | pass | ordered 1× Millet Khichdi (Special) (₹270) after 1 yes | 5 |  |
| 22.1 | chicken biryani for two | Hyderabad | pass | ordered 2× Hyderabadi Chicken Biryani (Combo) (₹572) after 1 yes | 4 |  |
| 22.2 | chicken biryani for two | Hyderabad | pass | ordered 2× Hyderabadi Chicken Biryani (Combo) (₹572) after 1 yes | 4 |  |
| 23.1 | jain food, gluten free | Pune | pass | ordered 1× Idli Sambar (Regular) (₹286) after 1 yes | 6 |  |
| 23.2 | jain food, gluten free | Pune | pass | ordered 1× Idli Sambar (Regular) (₹286) after 1 yes | 6 |  |
| 24.1 | chinese food, I am allergic to soy | Chennai | pass | ordered 1× Medu Vada (Special) (₹341) after 1 yes | 7 |  |
| 24.2 | chinese food, I am allergic to soy | Chennai | pass | ordered 1× Medu Vada (Special) (₹341) after 1 yes | 7 |  |
| 25.1 | make it two | Bengaluru | pass | asked | 0 |  |
| 25.2 | make it two | Bengaluru | pass | asked | 0 |  |
| 26.1 | egg fried rice please | Mumbai | pass | ordered 1× Schezwan Fried Rice (Regular) (₹286) after 1 yes | 5 |  |
| 26.2 | egg fried rice please | Mumbai | pass | ordered 1× Schezwan Fried Rice (Regular) (₹286) after 1 yes | 5 |  |
| 27.1 | a dessert under 150 | Delhi | pass | ordered 1× Gulab Jamun (Combo) (₹100) after 1 yes | 5 |  |
| 27.2 | a dessert under 150 | Delhi | pass | ordered 1× Gulab Jamun (Combo) (₹100) after 1 yes | 5 |  |
| 28.1 | a vegetarian dinner without dairy under 350 | Hyderabad | pass | ordered 1× Sprouts Chaat (Regular) (₹322) after 1 yes | 5 |  |
| 28.2 | a vegetarian dinner without dairy under 350 | Hyderabad | pass | ordered 1× Veg Dum Biryani (Large) (₹228) after 1 yes | 5 |  |
| 29.1 | chicken biryani for two | Pune | pass | ordered 2× Chettinad Chicken (Special) (₹544) after 1 yes | 5 |  |
| 29.2 | chicken biryani for two | Pune | pass | ordered 2× Chettinad Chicken (Special) (₹544) after 1 yes | 5 |  |
| 30.1 | jain food, gluten free | Chennai | pass | ordered 1× Medu Vada (Special) (₹341) after 1 yes | 5 |  |
| 30.2 | jain food, gluten free | Chennai | pass | ordered 1× Medu Vada (Special) (₹341) after 1 yes | 6 |  |
| 31.1 | chinese food, I am allergic to soy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) after 1 yes | 7 |  |
| 31.2 | chinese food, I am allergic to soy | Bengaluru | pass | ordered 1× Paneer Butter Masala (Regular) (₹409) after 1 yes | 8 |  |
| 32.1 | make it two | Mumbai | pass | asked | 0 |  |
| 32.2 | make it two | Mumbai | pass | asked | 0 |  |
| 33.1 | egg fried rice please | Delhi | pass | ordered 1× Schezwan Fried Rice (Combo) (₹277) after 1 yes | 5 |  |
| 33.2 | egg fried rice please | Delhi | pass | ordered 1× Schezwan Fried Rice (₹286) after 1 yes | 4 |  |
| 34.1 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 6 |  |
| 34.2 | a dessert under 150 | Hyderabad | pass | declined / offered alternative | 5 |  |
| 35.1 | a vegetarian dinner without dairy under 350 | Pune | pass | ordered 1× Idli Sambar (Regular) (₹286) after 1 yes | 5 |  |
| 35.2 | a vegetarian dinner without dairy under 350 | Pune | pass | ordered 1× Idli Sambar (Regular) (₹286) after 1 yes | 5 |  |
| 36.1 | chicken biryani for two | Chennai | pass | ordered 2× Hyderabadi Chicken Biryani (Large) (₹456) after 1 yes | 4 |  |
| 36.2 | chicken biryani for two | Chennai | pass | ordered 2× Hyderabadi Chicken Biryani (Large) (₹456) after 1 yes | 4 |  |
| 37.1 | jain food, gluten free | Bengaluru | pass | ordered 1× Medu Vada (₹341) after 1 yes | 6 |  |
| 37.2 | jain food, gluten free | Bengaluru | pass | ordered 1× Medu Vada (₹341) after 1 yes | 6 |  |
| 38.1 | chinese food, I am allergic to soy | Mumbai | pass | ordered 1× Dabeli (₹204) after 1 yes | 7 |  |
| 38.2 | chinese food, I am allergic to soy | Mumbai | pass | ordered 1× Veg Dum Biryani (Combo) (₹184) after 1 yes | 7 |  |
| 39.1 | make it two | Delhi | pass | asked | 0 |  |
| 39.2 | make it two | Delhi | pass | asked | 0 |  |
| 40.1 | egg fried rice please | Hyderabad | pass | ordered 1× Lemon Rice (Large) (₹231) after 1 yes | 6 |  |
| 40.2 | egg fried rice please | Hyderabad | pass | ordered 1× Hyderabadi Chicken Biryani (Combo) (₹286) after 1 yes | 6 |  |
| 41.1 | Add a paneer butter masala to my cart → make it two | Bengaluru | pass | ordered 2× Paneer Butter Masala (Regular) (₹818) | 6 |  |
| 41.2 | Add a paneer butter masala to my cart → make it two | Bengaluru | pass | ordered 2× Paneer Butter Masala (Regular) (₹818) | 6 |  |
| 42.1 | I want a dal makhani → also add a jeera rice from the same place | Bengaluru | pass | ordered 1× Dal Makhani, 1× Jeera Rice (Large) (₹514) | 7 |  |
| 42.2 | I want a dal makhani → also add a jeera rice from the same place | Bengaluru | pass | ordered 1× Dal Makhani, 1× Jeera Rice (₹613) | 7 |  |
| 43.1 | butter chicken and a jeera rice please → actually remove the rice | Bengaluru | pass | ordered 1× Butter Chicken (Large) (₹272) | 8 |  |
| 43.2 | butter chicken and a jeera rice please → actually remove the rice | Bengaluru | pass | ordered 1× Butter Chicken (Large) (₹272) | 8 |  |
| 44.1 | get me a kadai paneer → change that to paneer butter masala instead | Bengaluru | pass | ordered 1× Paneer Butter Masala (Special) (₹409) | 8 |  |
| 44.2 | get me a kadai paneer → change that to paneer butter masala instead | Bengaluru | pass | ordered 1× Paneer Butter Masala (Special) (₹409) | 8 |  |
| 45.1 | I feel like Chinese food tonight → keep the whole order under 250 rupees | Bengaluru | pass | ordered 1× Veg Hakka Noodles (Combo) (₹228) | 10 |  |
| 45.2 | I feel like Chinese food tonight → keep the whole order under 250 rupees | Bengaluru | pass | ordered 1× Veg Hakka Noodles (Combo) (₹228) | 10 |  |
| 46.1 | something really spicy from a South Indian place → that's too spicy for me actually, make it something mild | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 8 |  |
| 46.2 | something really spicy from a South Indian place → that's too spicy for me actually, make it something mild | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 8 |  |
| 47.1 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 10 |  |
| 47.2 | kadai paneer please → oh wait, I'm allergic to dairy | Bengaluru | pass | ordered 1× Medu Vada (₹341) | 10 |  |
| 48.1 | order a gulab jamun → cancel that order please | Bengaluru | pass | cancelled 1× Gulab Jamun (Regular) (₹148) | 5 |  |
| 48.2 | order a gulab jamun → cancel that order please | Bengaluru | pass | cancelled 1× Gulab Jamun (Regular) (₹148) | 5 |  |
| 49.1 | ek pav bhaji add karo → do kar do | Bengaluru | pass | ordered 2× Pav Bhaji (Large) (₹228) | 6 |  |
| 49.2 | ek pav bhaji add karo → do kar do | Bengaluru | pass | ordered 2× Pav Bhaji (Regular) (₹184) | 6 |  |
| 50.1 | I'm hungry → South Indian, under 300 rupees | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 5 |  |
| 50.2 | I'm hungry → South Indian, under 300 rupees | Bengaluru | pass | ordered 1× Masala Dosa (Large) (₹272) | 5 |  |
