/** Overridable clock so the order simulator and confirmation expiry are testable. */
let offsetMs = 0;
export const now = (): number => Date.now() + offsetMs;
export const advanceClock = (ms: number): void => { offsetMs += ms; };
export const resetClock = (): void => { offsetMs = 0; };
