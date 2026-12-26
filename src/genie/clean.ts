/**
 * Dish and restaurant ids (D1228, R050) are for the tools. The prompt tells the model not to write them, and once in a
 * while it still does ("Pani Puri (D1228) is safe"), so they are taken out of the text on its way to the user.
 */
const ID = /[ \t]*(?:\((?:[RD]\d{3,4})(?:, ?[RD]\d{3,4})*\)|\[(?:[RD]\d{3,4})\]|\b[RD]\d{3,4}\b)/g;
/** The end of a chunk that may still turn into an id once the next chunk arrives. */
const MAYBE = /[ \t]*[([]?(?:\b[RD]\d{0,4}(?:, ?(?:[RD]\d{0,4})?)*)?$/;

export const stripIds = (text: string): string => text.replace(ID, '');

/** Wraps a text sink so that ids never reach it, however the stream is cut up. Call `flush` when the reply is complete. */
export function withoutIds(sink: (text: string) => void): { push: (delta: string) => void; flush: () => void } {
  let held = '';
  return {
    push(delta) {
      held += delta;
      const cut = MAYBE.exec(held)?.index ?? held.length;
      const ready = stripIds(held.slice(0, cut));
      held = held.slice(cut);
      if (ready) sink(ready);
    },
    flush() { const rest = stripIds(held); held = ''; if (rest) sink(rest); },
  };
}
