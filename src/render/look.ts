/** `?look=next` shows graphics work that is still waiting for the owner's yes (docs/GRAPHICS-PLAN.md). Without it nothing changes. Ask this once, when something is built. */
export const next = (): boolean => { try { return new URLSearchParams(globalThis.location?.search ?? '').get('look') === 'next'; } catch { return false; } };
