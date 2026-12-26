import { describe, expect, it } from 'vitest';
import { classifyConfirmation, countsWhatTheyAskedFor, extractConstraints, isEditRequest, isVague, lastQuestion, namesTheOrder, requestedQuantity, restatesQuantity, soundsLikeYes } from '../src/genie/nlu.js';
import { freshDb } from './helpers.js';

freshDb();

describe('constraint extraction', () => {
  it('reads the brief headline request', () => {
    expect(extractConstraints('order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I am vegetarian'))
      .toEqual({ avoid_allergens: ['peanut'], max_total: 300, max_eta_minutes: 30, diet: 'veg' });
  });
  it.each([
    ['a vegetarian dinner without dairy under 350', { avoid_allergens: ['dairy'], max_total: 350, diet: 'veg' }],
    ['jain food, gluten free', { avoid_allergens: ['gluten'], diet: 'jain' }],
    ['chinese food, I am allergic to soy', { avoid_allergens: ['soy'] }],
    ['a dessert under 150', { max_total: 150 }],
    ['no nuts or dairy please', { avoid_allergens: ['dairy', 'peanut', 'tree_nut'] }],
    ['mujhe peanut se allergy hai, 200 ke andar kuch teekha', { avoid_allergens: ['peanut'], max_total: 200 }],
    ['something within 25 mins', { max_eta_minutes: 25 }],
    ['chicken biryani for two', {}],
    ['egg fried rice please', {}],
    ['non-veg thali under 30 minutes', { max_eta_minutes: 30 }],
    // A diet the user says they do not follow is not a constraint.
    ['I am not vegetarian', {}], ["I'm not a vegetarian, get me chicken", {}], ["we aren't veg", {}], ['main vegetarian nahi hoon', {}],
    ["I'm not jain", {}], ['no longer vegetarian', {}],
    // ...and the word still counts when the "not" is about something else.
    ['not spicy vegetarian food', { diet: 'veg' }], ['I want vegetarian food', { diet: 'veg' }], ["I'm not vegetarian but my wife is jain", { diet: 'jain' }],
  ])('%s', (text, expected) => { expect(extractConstraints(text)).toEqual(expected); });
});

describe('confirmation classifier', () => {
  it.each(['yes', 'Yes!', 'yep go ahead', 'ok', 'haan kar do', 'confirm', 'sure, place it', 'theek hai', 'Yes, place it', 'Yes, go ahead.', 'yes please', 'yes, thanks', 'great, go ahead', 'ok perfect, place the order', 'haan ji', 'haan bhai order kar do', 'yes yes', 'sounds good', 'yes I\'m sure', 'yes that\'s right', 'ok fine', 'haan mangwa do'])('yes: %s', (t) => { expect(classifyConfirmation(t)).toBe('yes'); });
  it.each(['no', 'nahi', "don't", 'wait', 'cancel it', 'not now', 'don’t place it'])('no: %s', (t) => { expect(classifyConfirmation(t)).toBe('no'); });
  it.each(['yes but make it two', 'ok add a dessert too', 'what is the ETA?', 'swap the paneer for something less spicy', 'make it two', '', 'do kar do', 'teen karo', 'two', 'ok 3', 'haan double kar do'])('other: %s', (t) => { expect(classifyConfirmation(t)).toBe('other'); });
});

// Full-sentence yeses. The first rule after the review rejected these, and repeating one never placed the order.
describe('a yes said in a full sentence is still a yes', () => {
  it.each(['Yes, please place the order for me', 'yes, I confirm the order', 'I confirm', 'of course', 'sure thing', 'yes that works', 'yes, all good', 'yes that is correct', 'haan bhej do', '👍', '👍🏽', 'ok 👍',
    'yes, that works for me', 'alright, place it', 'yes you can place the order', 'yes, I want to place the order', "yes, I'd like to order it", 'yes everything looks great', 'haan zaroor',
  ])('%s', (t) => { expect(classifyConfirmation(t)).toBe('yes'); });
  it.each(['thanks 👍', 'ok all good thanks', 'alright thanks', 'ok that works for lunch', 'yes for my friend', 'i confirm nothing', 'yes that works for two people', 'of course I am allergic to nuts', 'all good', 'that works',
    'sure thing, what is in it', 'yes I want to order biryani', 'yes everything', 'ok you can tell me more', '👍 is it spicy?', 'alright and the price', 'yes is that right?',
  ])('not a yes: %s', (t) => { expect(classifyConfirmation(t)).toBe('other'); });
  it.each([['of course not', 'no'], ['👎', 'other']])('%s -> %s', (t, want) => { expect(classifyConfirmation(t)).toBe(want); });
  it.each([['yes, looks tasty', true], ['ok my kids will love it', true], ['yes', false], ['yes, is it spicy?', false], ['ok add a lassi', false], ['the paneer one', false]])('%s sounds like a yes: %s', (t, want) => { expect(soundsLikeYes(t as string)).toBe(want); });
});

// A judge's agent placed a ₹2,160 order with the second of these. Each one opens with an agreeing word and is not a yes.
describe('a question or a remark is never a yes', () => {
  it.each(['great, is it spicy?', 'ok what other options are there?', 'ok what other options are there', 'yes?', 'sure?', 'yes, is it spicy', 'ok how long will it take',
    'okay and where is it from', 'perfect, does it have nuts?', 'sure what is the total', 'ok tell me about the restaurant', 'yes it looks spicy', 'haan kitna time lagega', 'ok show me desserts',
    'ok I am good', 'ok thanks', 'great', 'perfect', 'ha ha', 'can you confirm the price?', 'is it ok?', 'yes, three?', 'ok cool, which place is this',
  ])('%s', (t) => { expect(classifyConfirmation(t)).toBe('other'); expect(restatesQuantity(t, [3])).toBe(false); });
});

describe('what a yes would answer', () => {
  it.each([
    ['Here it is: ₹231, about 53 minutes. Shall I place it?', 'place'], ['It is medium spicy. Shall I place the order, or would you like to change something?', 'place'],
    ['Do you still want me to go ahead? Reply yes to place it, or tell me what to change.', 'place'], ['₹231 hai. Order kar doon?', 'place'], ['Sweet Corner wala order karun?', 'place'],
    ['It is quite hot. Want me to swap it for something milder?', 'something-else'], ['Want me to add a lassi, or place it as it is?', 'something-else'],
    ['Shall I place it? Or should I look for a cheaper one?', 'something-else'], ['Which one would you like?', 'something-else'], ['It is medium spicy.', null],
  ])('%s -> %s', (r, want) => { expect(lastQuestion(r as string)).toBe(want); });
  it.each([['yes', false], ['ok', false], ['yes, place it', true], ['confirm', true], ['no, cancel', true], ['no', false]])('%s names the order: %s', (t, want) => { expect(namesTheOrder(t as string)).toBe(want); });
});

describe('vagueness signal', () => {
  it.each(['something nice', "I'm hungry", 'make it two', 'surprise me', 'kuch accha khila do', 'hello'])('vague: %s', (t) => { expect(isVague(t)).toBe(true); });
  it.each(['chicken biryani for two', 'get me a light jain lunch', 'a dessert under 150', 'order from Spice House 7, whatever they recommend', 'where is my order', 'my usual', 'something spicy', 'I want prawn curry', 'cancel it', 'but the order says delivered?', 'has it arrived yet', 'khana kab aayega'])('specific: %s', (t) => { expect(isVague(t)).toBe(false); });
});

describe('counting in the order they asked', () => {
  it.each([['remove the second one I asked for', true], ['take out the last dish I ordered', true], ['jo doosra maine bola tha wo hata do', true], ['remove the second one', false], ['what did I ask for?', false], ['I want a second dosa', false]])('%s -> %s', (t, want) => {
    expect(countsWhatTheyAskedFor(t as string)).toBe(want);
  });
});

describe('requestedQuantity', () => {
  it.each([['make it two', 2], ['do kar do', 2], ['teen karo', 3], ['ok 3', 3], ['haan double kar do', 2], ['change that to paneer butter masala instead', null], ['yes', null]])('%s -> %s', (t, n) => {
    expect(requestedQuantity(t as string)).toBe(n);
  });
});

describe('restatesQuantity', () => {
  it.each([
    ['yes, three', [3], true], ['haan teen', [3], true], ['yes 3 please', [3], true], ['ok, two plates', [2], true],
    ['yes, three', [1], false], ['yes, three', [3, 1], false], ['yes but make it three', [3], false],
    ['three', [3], false], ['yes', [3], false], ['yes, three more', [3], false],
  ])('%s with cart %j -> %s', (t, q, want) => {
    expect(restatesQuantity(t as string, q as number[])).toBe(want);
  });
});

/** Every line here was typed by an AI-simulated customer (evals/customers.ts) who meant it that way. */
describe('how people really agree', () => {
  const dosa = { dishes: ['Masala Dosa (Large)'], restaurant: 'Sweet Corner 85', total: 272, eta: 32 };
  const combo = { dishes: ['Chilli Paneer (Combo)'], restaurant: 'Grill Cafe 59', total: 184, eta: 43 };
  it.each([
    ['ya ok go', dosa], ['k yes do it', dosa], ['k fine send it', dosa], ['yes i said do it, send', dosa], ['ya try again, go', dosa], ['yes ugh, just place it', dosa],
    ['yeah why not, go ahead', dosa], ['ok that works, go ahead with the dosa then', dosa], ['haan theek hai, Sweet Corner wala hi bhej do', dosa],
    ['haan yaar bhej do jaldi', dosa], ['ok the combo one works, sure I guess', combo], ['sure I guess', combo], ['yes no problem, go ahead', dosa],
    ['ya ok go, 272 fine', dosa], ['theek hai, 272 hai toh 300 ke andar hi hai. haan bhej do', { ...dosa, limit: 300 }], ['haan haan, wahi chahiye. bhej do', dosa], ['theek hai, 32 minute chalega. haan bhej do', dosa],
  ] as const)('yes: %s', (t, on) => { expect(classifyConfirmation(t, { ...on, dishes: [...on.dishes] })).toBe('yes'); });
  it.each([
    ['ok the large one', combo], ['haan masala dosa aur chai', dosa], ['yes the dosa but two', dosa], ['ok, not the dosa', dosa], ['the dosa', dosa], ['agar dosa safe hai to bhej do', dosa],
    ['ok send the menu', dosa], ['sure if it is mild', dosa], ['go back', dosa], ['yes to butter chicken', dosa], ['sweet corner?', dosa], ['ok the dosa is spicy', dosa],
    ['ok 32', dosa], ['ok 300 ke andar bhej do', dosa], ['ok under 200 rupees', dosa], ['yes in 20 minutes', dosa],
  ] as const)('not a yes: %s', (t, on) => { expect(classifyConfirmation(t, { ...on, dishes: [...on.dishes] })).not.toBe('yes'); });
  it('naming one of two dishes is not a yes to both', () => {
    const two = { dishes: ['Butter Chicken', 'Jeera Rice'], restaurant: 'Dosa Co 25', total: 544, eta: 27 };
    expect(classifyConfirmation('ok go with the butter chicken', two)).toBe('other');
    expect(classifyConfirmation('ok send both', two)).toBe('yes');
  });
  it.each([['ok but how long again', false], ['haan lekin kitna time lagega', false], ['ok but is it spicy', false], ['yes but make it 2', true], ['ok but less spicy', true], ['yes, go ahead with that one', false], ['ok spice level 2 is fine', false], ['one more', true], ['but how about something else instead', true]])('%s asks for a change: %s', (t, want) => {
    expect(isEditRequest(t)).toBe(want);
  });
});

/** Chrome's voice input writes Hindi in Devanagari. It has to reach the same decisions as the same words in Latin script. */
describe('spoken Hindi, written in Devanagari', () => {
  it.each(['हाँ', 'हां', 'जी हाँ', 'हाँ कर दो', 'हाँ भेज दो', 'ठीक है', 'ओके', 'यस प्लीज़', 'हाँ, ऑर्डर कर दो।', 'जल्दी भेज दो'])('"%s" is a yes', (t) => expect(classifyConfirmation(t)).toBe('yes'));
  it.each(['नहीं', 'नहीं रहने दो', 'रुको', 'मत करो', 'कैंसिल कर दो'])('"%s" is a no', (t) => expect(classifyConfirmation(t)).toBe('no'));
  it.each(['हाँ लेकिन कितना टाइम लगेगा', 'हाँ और एक लस्सी', 'क्या ये तीखा है', 'हाँ पर तीखा कम', 'ठीक है थैंक्यू', 'हाँ मम्मी से पूछता हूं', 'दो कर दो'])('"%s" is not a yes', (t) => expect(classifyConfirmation(t)).toBe('other'));
  it('hears edits and quantities', () => {
    expect(requestedQuantity('दो कर दो')).toBe(2);
    expect(requestedQuantity('तीन प्लेट')).toBe(3);
    for (const t of ['दो कर दो', 'एक और', 'इसे हटा दो', 'बदल दो']) expect(isEditRequest(t), t).toBe(true);
  });
  it('hears allergies, limits and diets', () => {
    expect(extractConstraints('मुझे मूंगफली से एलर्जी है').avoid_allergens).toEqual(['peanut']);
    expect(extractConstraints('बिना अंडे के').avoid_allergens).toEqual(['egg']);
    expect(extractConstraints('मूंगफली के बिना').avoid_allergens).toEqual(['peanut']);
    expect(extractConstraints('३०० रुपये के अंदर')).toEqual({ max_total: 300 });
    expect(extractConstraints('₹300 से कम, 30 मिनट में')).toEqual({ max_total: 300, max_eta_minutes: 30 });
    expect(extractConstraints('मैं शाकाहारी हूं').diet).toBe('veg');
  });
  it('a dish it cannot read is left to the model, not called vague', () => expect(isVague('मसाला डोसा')).toBe(false));
  it('knows when a Hindi reply asks to place the order', () => expect(lastQuestion('कुल ₹272। ऑर्डर कर दूं?')).not.toBeNull());
});
