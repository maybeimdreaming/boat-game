// Preserve object identity across branches. Hazard crews share vessels with traffic,
// bridges own gates in the world, and camera tracks alias the follower's leads.
export function checkpoint(root: object, immutable: object[] = []): () => void {
  const seen = new Set(immutable), undo: (() => void)[] = [];
  function visit(value: unknown) {
    if (typeof value === 'function') {
      if ('mark' in value && typeof value.mark === 'function') undo.push(value.mark());
      return;
    }
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (ArrayBuffer.isView(value)) {
      const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength), copy = bytes.slice();
      undo.push(() => bytes.set(copy));
    } else if (value instanceof Map) {
      const entries = [...value];
      undo.push(() => { value.clear(); for (const [k, v] of entries) value.set(k, v); });
      for (const [k, v] of entries) { visit(k); visit(v); }
    } else if (value instanceof Set) {
      const items = [...value];
      undo.push(() => { value.clear(); for (const item of items) value.add(item); });
      items.forEach(visit);
    } else if (Array.isArray(value)) {
      const items = value.slice();
      undo.push(() => { value.length = items.length; for (let i = 0; i < items.length; i++) if (value[i] !== items[i]) value[i] = items[i]; });
      items.forEach(visit);
    } else {
      const obj = value as Record<string, unknown>, saved = { ...obj };
      undo.push(() => {
        for (const k of Object.keys(obj)) if (!Object.hasOwn(saved, k)) delete obj[k];
        for (const k of Object.keys(saved)) if (obj[k] !== saved[k]) obj[k] = saved[k];
      });
      Object.values(saved).forEach(visit);
    }
  }
  visit(root);
  return () => { for (const restore of undo) restore(); };
}
