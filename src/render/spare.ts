// One copy instead of two. What is sent to the graphics card is usually kept by the page as well, so that it can go up again if the
// card loses it. On an iPhone both count against the same page, which is closed when it holds too much. There the page lets go
// of its copy once the card has it, and if the card ever loses everything the page opens again where it was (see main.ts).
import type * as THREE from 'three';

/** Set once, before anything is made. `gone`: whether something could not be sent again. */
export const spare = { on: false, gone: false };
type Pixels = { data: unknown; width: number; height: number; depth?: number; close?: () => void; getContext?: unknown };

/** For a picture that never changes: the page's copy goes when the card has it. */
export function sole<T extends THREE.Texture>(t: T): T {
  if (spare.on) t.onUpdate = () => { t.onUpdate = null; spare.gone = true; letGo(t.image as Pixels); t.mipmaps = t.mipmaps?.length ? [] : t.mipmaps; }; return t;
}
/** Lets go of a picture's pixels, whatever holds them, but not of its size. */
export function letGo(i: Pixels | null | undefined) { if (!i) return; if (typeof i.close === 'function') i.close(); else if (typeof i.getContext === 'function') i.width = i.height = 0; /* a canvas keeps its memory until it is made small */ else if (i.data) i.data = null; }
/** For a shape that never changes and that nothing measures again. Say how big it is first, because nobody can work it out afterwards. */
export function soleShape<T extends THREE.BufferGeometry>(g: T): T {
  if (!spare.on) return g; if (!g.boundingSphere) g.computeBoundingSphere();
  for (const a of [...Object.values(g.attributes), g.index] as (THREE.BufferAttribute | null)[]) if (a && a.onUpload) a.onUpload(function (this: THREE.BufferAttribute) { spare.gone = true; this.array = new (this.array.constructor as Float32ArrayConstructor)(0); }); return g;
}
/** Whether this is an iPhone or iPad, in any browser: they all draw with the same engine and the same limits. iPads say they are Macs. */
export const isApple = (n: { userAgent: string; maxTouchPoints?: number } = navigator): boolean => /iPhone|iPad|iPod/.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && (n.maxTouchPoints ?? 0) > 1);
