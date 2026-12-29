// Reads a finished shader the way a graphics card's compiler does, far enough to tell which pictures it really looks at.
// It goes by names, not by values, so a picture behind an `if` that is never true still counts.

/** Keeps the lines that the `#if`s let through, and collects what is `#define`d. */
function preprocess(src: string): { text: string; macros: Map<string, string> } {
  const macros = new Map([['GL_ES', '1'], ['__VERSION__', '300']]), out: string[] = [], stack: { on: boolean; done: boolean; up: boolean }[] = []; let on = true;
  const value = (e: string, deep = 0): string => e.replace(/defined\s*\(?\s*(\w+)\s*\)?/g, (_, n: string) => (macros.has(n) ? '1' : '0')).replace(/\b[A-Za-z_]\w*\b/g, (n) => (macros.has(n) && deep < 20 ? `(${value(macros.get(n)!, deep + 1) || '0'})` : '0'));
  const holds = (e: string) => { const v = value(e); if (!/^[\s\d.()!<>=&|+\-*/%]*$/.test(v)) throw new Error(`can't read #if ${e}`); return !!new Function(`return (${v});`)(); };
  for (const line of src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '').replace(/\\\n/g, ' ').split('\n')) {
    const m = /^\s*#\s*(\w+)\s*(.*)$/.exec(line); if (!m) { if (on) out.push(line); continue; } const [, what, rest] = m;
    if (what === 'if' || what === 'ifdef' || what === 'ifndef') { const yes: boolean = on && (what === 'if' ? holds(rest) : macros.has(rest.trim()) === (what === 'ifdef')); stack.push({ on, done: yes, up: on }); on = yes; }
    else if (what === 'elif') { const s = stack.at(-1)!; on = s.up && !s.done && holds(rest); s.done ||= on; }
    else if (what === 'else') { const s = stack.at(-1)!; on = s.up && !s.done; s.done = true; }
    else if (what === 'endif') on = stack.pop()!.up;
    else if (on && what === 'define') { const d = /^(\w+)(\([^)]*\))?\s*(.*)$/.exec(rest)!; macros.set(d[1], d[3]); }
    else if (on && what === 'undef') macros.delete(rest.trim());
  }
  return { text: out.join('\n'), macros };
}

/** The pictures a shader looks at, a list counting once for each in it. Those only declared, or used by code that nothing calls, don't count. */
export function samplers(src: string): string[] {
  const { text, macros } = preprocess(src), size = (s: string): number => { const t = s.trim(); return /^\d+$/.test(t) ? Number(t) : macros.has(t) ? size(macros.get(t)!) : NaN; };
  const bodies = new Map<string, string[]>(), add = (n: string, b: string) => { const l = bodies.get(n); if (l) l.push(b); else bodies.set(n, [b]); }; for (const [n, b] of macros) add(n, b);
  // What stands outside every pair of braces, and each function's body under its name, its own arguments' names left out.
  let top = ''; for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{') { top += text[i]; continue; } let j = i + 1; for (let d = 1; d && j < text.length; j++) d += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
    const f = /(\w+)\s*\(([^()]*)\)\s*$/.exec(top); if (f) { const own = new Set(f[2].split(',').map((a) => /(\w+)\s*(\[[^\]]*\])?\s*$/.exec(a.trim())?.[1])); add(f[1], text.slice(i, j).replace(/\b[A-Za-z_]\w*\b/g, (n) => (own.has(n) ? '' : n))); top = `${top.slice(0, f.index)};`; } i = j - 1;
  }
  const held = new Map<string, number>(); for (const m of top.matchAll(/\buniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w+\s+([^;]+);/g)) for (const n of m[1].split(',')) { const q = /^\s*(\w+)\s*(?:\[([^\]]*)\])?\s*$/.exec(n)!; held.set(q[1], q[2] === undefined ? 1 : size(q[2])); }
  const seen = new Set<string>(), go = ['main'], names: string[] = []; if (!bodies.has('main')) throw new Error('a shader without main');
  while (go.length) for (const b of bodies.get(go.pop()!) ?? []) for (const [n] of b.matchAll(/\b[A-Za-z_]\w*\b/g)) if (!seen.has(n)) { seen.add(n); if (bodies.has(n)) go.push(n); }
  for (const [n, k] of held) if (seen.has(n)) { if (!(k >= 0)) throw new Error(`how many ${n}?`); for (let i = 0; i < k; i++) names.push(k > 1 ? `${n}[${i}]` : n); } return names;
}
