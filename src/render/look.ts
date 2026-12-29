/** `?look=next` shows graphics work that is still waiting for the owner's yes (docs/GRAPHICS-PLAN.md). Without it none of that is drawn. Ask this once, when something is built. */
export const next = (): boolean => { try { return new URLSearchParams(globalThis.location?.search ?? '').get('look') === 'next'; } catch { return false; } };

/** `?look=old` brings back what the approved graphics work replaced, to compare the two. */
export const old = (): boolean => { try { return new URLSearchParams(globalThis.location?.search ?? '').get('look') === 'old'; } catch { return false; } };
