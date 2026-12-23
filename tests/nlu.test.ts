import { describe, expect, it } from 'vitest';
import { classifyConfirmation, extractConstraints, isVague, requestedQuantity, restatesQuantity } from '../src/genie/nlu.js';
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
  ])('%s', (text, expected) => { expect(extractConstraints(text)).toEqual(expected); });
});

describe('confirmation classifier', () => {
  it.each(['yes', 'Yes!', 'yep go ahead', 'ok', 'haan kar do', 'confirm', 'sure, place it', 'theek hai'])('yes: %s', (t) => { expect(classifyConfirmation(t)).toBe('yes'); });
  it.each(['no', 'nahi', "don't", 'wait', 'cancel it', 'not now'])('no: %s', (t) => { expect(classifyConfirmation(t)).toBe('no'); });
  it.each(['yes but make it two', 'ok add a dessert too', 'what is the ETA?', 'swap the paneer for something less spicy', 'make it two', '', 'do kar do', 'teen karo', 'two', 'ok 3', 'haan double kar do'])('other: %s', (t) => { expect(classifyConfirmation(t)).toBe('other'); });
});

describe('vagueness signal', () => {
  it.each(['something nice', "I'm hungry", 'make it two', 'surprise me', 'kuch accha khila do', 'hello'])('vague: %s', (t) => { expect(isVague(t)).toBe(true); });
  it.each(['chicken biryani for two', 'get me a light jain lunch', 'a dessert under 150', 'order from Spice House 7, whatever they recommend', 'where is my order', 'my usual', 'something spicy', 'I want prawn curry', 'cancel it', 'but the order says delivered?', 'has it arrived yet', 'khana kab aayega'])('specific: %s', (t) => { expect(isVague(t)).toBe(false); });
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
