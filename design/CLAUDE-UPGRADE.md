# Twiggy Genie: UI upgrade brief (v2)

Read this together with the original `design/DESIGN.md`. Everything there still holds (Warm Bento look, customer vs developer separation, plain-language rule, your freedom over feature placement and flow). This brief adds four things: **real food photos, tactile 3D controls, dark mode,** and a list of fixes I saw in the current screens.

`tokens-v2.css` replaces `tokens.css`. Use its classes or copy the exact values into Tailwind. Don't invent new colours, shadows or radii.

---

## 1. Food photos

### Files
- All 46 dish photos are in this bundle and the unpack script writes them to `web/public/dishes/<slug>.webp` (800×800). Slug = dish name with the bracketed part removed, lowercased, spaces to hyphens, e.g. "Schezwan Fried Rice (Large)" → `schezwan-fried-rice`.
- 43 are free Unsplash photos (the Unsplash licence allows free use, no attribution required). `design/photo-credits.json` lists the source of each, so add a short "Food photos from Unsplash" line in the README or footer as a courtesy. 3 (rava-upma, dabeli, fruit-custard) and the hero are generated.
- The photos come from different photographers, so their backgrounds and light vary. Make them feel like one set: always crop with `object-fit: cover` (the food fills the frame), use the same corner radius everywhere, and keep a consistent aspect ratio per placement.
- Hero photo: `web/public/hero-spread.webp` (1536×1024, food on the right, empty space on the left for text).

### Where photos appear
- **Dish cards in chat:** photo on top, 4:3, `object-fit: cover` so the food fills the frame (crops out most of the plaster), radius matches the card's top corners.
- **Cart rows:** 40×40 rounded-12 thumbnail before the dish name.
- **Confirm / review order and tracking:** a small stack of the ordered dishes' thumbnails.
- **"Your usual" tile and "Late night picks":** thumbnail or a small photo strip instead of the line icon.
- **Customer sign-in page:** put `hero-spread` in the left hero tile, filling it (`object-fit: cover; object-position: right`), with the headline sitting over the empty left area. In dark mode put a soft gradient from `--tile` on the left over the photo so the text stays readable.
- **Fallback:** if a photo file is missing, show the current line icon on a `--tile-2` square. A missing photo never breaks layout. Use `loading="lazy"`, set width and height to avoid layout shift, and alt text = dish name.
- Apply `filter: var(--photo-filter)` to every food photo so the light plaster doesn't glare in dark mode.

The developer pages (`For developers` landing, console) don't need food photos. Keep them clean.

---

## 2. Tactile, "real button" controls

The current UI reads as flat shapes. Modern apps (YouTube, iOS, Linear) make pressable things feel physical. Use one simple light model: **light comes from above.**

- **Pressable things are raised:** a soft gradient (lighter top, slightly darker bottom), a 1px white highlight on the top inside edge, a darker 1–2px edge at the bottom inside, and a small drop shadow.
- **Hover** lifts 1px and grows the shadow. **Press** pushes 1px down, flattens the shadow and adds an inner shadow (90 ms). This press feedback is the most important part, so don't skip it.
- **Places you type are sunken:** inputs, the chat composer, segmented-control tracks and stepper tracks get an inner shadow. Raised controls sit inside sunken tracks.
- **Selected state = pressed in** (chips, choice cards), never just a colour change.
- Keep it subtle. It should feel like good hardware, not 2010 skeuomorphism: no glossy stripes, no heavy bevels, no textures.

Apply it to: primary button (Review order, Continue, Save changes, Create developer account), secondary buttons (Add, Log out, Look around), quick-reply chips (Make it two, Less spicy, Cheaper), allergen chips, diet choice cards, the Order food / For developers and New here / I have an account switches (segmented: sunken track + raised sliding thumb), the cart − 1 + stepper, the mic button, the ⋯ menu button, and dish cards (lift on hover, photo zooms 4%).

The **"Add" → "Added ✓"** change on dish cards should feel like a press: the button sinks, turns leaf green, the check draws in, and the cart line slides in at the same moment.

All classes are in `tokens-v2.css` (`.btn-primary`, `.btn-secondary`, `.btn-ink`, `.chip`, `.segmented`, `.choice`, `.input`, `.stepper`, `.dish-card`). Respect `prefers-reduced-motion` (already in the file).

---

## 3. Dark mode

- Themes live in `tokens-v2.css` under `[data-theme="light"]` and `[data-theme="dark"]`. Every colour must come from a variable. Search the codebase for hard-coded hex values and `bg-white` / `text-black` and replace them.
- **Default follows the system** (`prefers-color-scheme`). A sun/moon toggle in the header (next to the profile button) switches it, and the choice is saved in `localStorage` (`twiggy-theme`: `light` | `dark` | `system`).
- Set `data-theme` on `<html>` in a tiny inline script in `<head>` **before first paint**, so the page never flashes light first.
- Dark is warm, not grey: near-black brown page (`#15110d`), brown tiles, cream text. Never pure black or pure white. Saffron stays the single primary action.
- In dark mode tiles get a hairline 1px light ring instead of relying on shadows (already in `--shadow-tile`).
- Check contrast in both themes: body text ≥ 4.5:1, the mute colour only for secondary text, and leaf/chilli text on their tinted backgrounds stays readable.
- The developer console can default to dark if you think that suits it, but it uses the same tokens.
- Theme changes cross-fade (`background-color` and `color` 250 ms) rather than snapping.

---

## 4. Fixes I noticed in the current screens (suggestions, your call on how)

1. **The chat prints a markdown table as raw text** ("| 1 | Grill Cafe 59 | 4.6 | …"). Customers should never see pipes. Render restaurant lists as tappable restaurant cards/rows (name, rating, price range, minutes), or render markdown properly. Restaurant cards are better.
2. **The cart header says "Empty" while an item is in the cart.** Show the item count instead ("1 item").
3. **The customer sign-in hero tile is mostly empty.** Use `hero-spread` there (see 1).
4. **"Looking out for you" is sparse** with one line. Show every active rule as a row with an icon (diet, allergies, budget, never orders without your yes), each with the plain-language help tip from DESIGN.md.
5. **Dish cards show five spice chillies even for mild dishes.** Show the real spice level (filled vs faded chillies) with a "Spice level" help tip.
6. **Budget "No limit" slider:** when "I don't want a budget" is ticked, grey out and disable the slider so the two don't fight.
7. **Developer landing pills** ("Connect over MCP", etc.) are fine for developers, but keep that vocabulary off every customer screen.

---

## Order of work
1. Run the extract script, swap in `tokens-v2.css`, add the theme script and toggle.
2. Restyle the shared controls (buttons, chips, segmented, inputs, stepper) once, as components, so every screen picks them up.
3. Add photos to dish cards, cart, sign-in hero.
4. Do the fixes list.
5. Take screenshots of customer chat, profile and sign-in in **both** themes at 1280 px and 390 px wide and check them against this brief before saying you're done.