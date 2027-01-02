/** Milliseconds that self-driving has taken, added up until somebody sets it back to 0: working out what to do, and looking about. For the list of stutters; nothing in the game goes by it. */
export const spent = { think: 0, look: 0 };
export const clock = globalThis.performance ?? Date;
