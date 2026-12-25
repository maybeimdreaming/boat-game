// Schlooper's riders: waiting on the dock, stepping aboard one after another, sitting down, and walking away at the other end.
import * as THREE from 'three';
import type { Party, Rides, Ride } from '../../sim/rides.ts';
import type { Sim } from '../../sim/sim.ts';
import type { Berth } from '../../sim/berths.ts';
import type { World } from '../../sim/world.ts';
import type { Pose } from '../view.ts';
import { Person } from './people.ts';
import { SEATS } from './yacht.ts';
import { upright } from '../../sim/deckster.ts';

const SOLE = 0.68, SIDE = 1.44, HIPS = 0.90, PACE = 1.25, V = new THREE.Vector3(), W = new THREE.Vector3();
interface Rider { who: Person; of: Party; /** Where in the line they wait. */ spot: number; /** Metres walked along the way aboard, or back. */ d: number; wait: number; seat: number; jx: number; jz: number; turn: number; way: THREE.Vector3[]; /** Has been told that this is their stop. */ told: boolean; state: 'dock' | 'on' | 'seated' | 'rail' | 'off' | 'gone' }
export class Riders {
  /** People standing on something fixed. */ readonly group = new THREE.Group(); private boat: THREE.Object3D; private all: Rider[] = []; private of: Ride | null = null; private t = -1; private deck: (w: World, b: Berth) => number;
  constructor(boat: THREE.Object3D, deck: (w: World, b: Berth) => number) { this.boat = boat; this.deck = deck; }
  private drop() { for (const r of this.all) r.who.dispose(); this.all = []; this.of = null; }

  update(rides: Rides | null, sim: Sim, p: Pose, w: World) {
    const dt = this.t < 0 ? 0.016 : Math.min(0.25, Math.max(0, sim.t - this.t)); this.t = sim.t; const r = rides?.ride ?? null, on = r && r.leg !== 'offer' ? r : null;
    if (this.of && on !== this.of) { if (this.all.some((q) => q.state === 'off') && !on) { this.walk(sim, dt); return; } this.drop(); }
    if (!on) return; if (!this.of) this.of = on; if (this.all.some((o) => o.state === 'dock' && !on.parties.includes(o.of))) this.all = this.all.filter((o) => { const left = o.state === 'dock' && !on.parties.includes(o.of); if (left) o.who.dispose(); return !left; }); // called off before they got on
    // Anyone new, at the start or joining along the way, takes a seat that is free or about to be.
    const fresh = on.parties.filter((q) => (!q.out || on.leg === 'leave') && !this.all.some((o) => o.of === q)); if (fresh.length) { this.all = this.all.filter((o) => { if (o.state === 'gone') o.who.dispose(); return o.state !== 'gone'; }); const taken = new Set(this.all.filter((o) => !o.of.out).map((o) => o.seat)), free = [1, 2, 3, 4, 5, 6].filter((s) => !taken.has(s)); fresh.flatMap((q) => q.people.map((l) => ({ l, q }))).forEach(({ l, q }, i) => { this.all.push({ who: new Person(l), of: q, spot: i, told: false, d: 0, wait: i * 1.5, seat: free[i % Math.max(1, free.length)] ?? 1, jx: ((i * 7) % 5) * 0.13, jz: ((i * 3) % 4) * 0.12, turn: 0, way: [], state: 'dock' }); }); }
    const g = sim.ap.goal;
    // People stand by the berth she is lying in, or making for, at the dock where they are waiting. Until that is known they are out of sight.
    const by = (s: { x: number; y: number } | null | undefined, q: Rider) => !!s && Math.hypot(s.x - q.of.from.x, s.y - q.of.from.y) < 600;
    for (const q of this.all) {
      if (q.state !== 'dock' || q.of.on) continue; const m = q.who.mesh, c = by(sim.moored, q) ? sim.moored : g?.mode === 'dock' && by(g, q) ? g.berth : null; m.visible = !!c; if (!c) continue;
      const z = this.deck(w, c), i = q.spot, along = 1.1 + i * 0.85, off = 3.75 + q.jx, x = c.x + Math.sin(c.h) * along - c.ox * off, y = c.y + Math.cos(c.h) * along - c.oy * off, away = Math.hypot(p.x - c.x, p.y - c.y); if (m.parent !== this.group) this.group.add(m); m.position.set(x, z, -y);
      m.rotation.y = -(away < 160 ? Math.atan2(p.x - x, p.y - y) : Math.atan2(c.ox, c.oy)); q.who.stance = i === 0 && away < 110 && away > 9 ? 'wave' : 'stand'; q.who.gaze = away < 160 ? 0 : (i % 2 ? 0.7 : -0.7); if (on.leg === 'board' && c === sim.moored && on.t > q.wait + 1) this.start(q, true, p, c, z);
    }
    if (on.leg !== 'pickup') for (const q of this.all) if (q.state === 'dock' && q.of.on) this.sit(q); // picked up again after a reload
    if (on.leg === 'leave' && sim.moored) { const z = this.deck(w, sim.moored); let n = 0; for (const q of this.all) { if (q.of.out && !q.told) { q.told = true; q.wait = n++ * 1.5; } if (q.told && q.state === 'seated' && on.t > q.wait + 0.8) this.start(q, false, p, sim.moored, z); } }
    { const up = upright(on); for (const q of this.all) if (up && q.state === 'seated') this.rise(q, true); else if (!up && q.state === 'rail') this.rise(q, false); this.lift = up && !!rides?.guest?.bags.some((b) => sim.t - b.t < 0.5); }
    this.walk(sim, dt);
  }
  private lift = false;
  /** Gets up and goes to stand at the side of the boat, or comes back and sits down. */
  private rise(q: Rider, up: boolean) { const s = SEATS[q.seat], own = Math.sign(s[0]) || 1, way = [new THREE.Vector3(own * 0.77, SOLE, Math.min(4.95, s[2] - 0.05)), new THREE.Vector3(own * 0.80, SOLE, 2.85), new THREE.Vector3(0.92, SOLE, 2.72)]; if (!up) way.reverse(); q.way = up ? way : [q.who.mesh.position.clone(), ...way.slice(1)]; q.d = 0; q.state = up ? 'rail' : 'on'; q.who.stance = 'walk'; q.who.gaze = 0; }

  /** Lays out the way between the dock and a seat, in the boat's own frame, and sets somebody going along it. */
  private start(q: Rider, aboard: boolean, p: Pose, b: Berth, z: number) {
    const ch = Math.cos(p.h), sh = Math.sin(p.h), side = -b.ox * ch + b.oy * sh > 0 ? 1 : -1, s = SEATS[q.seat], own = Math.sign(s[0]) || side, L = (x: number, y: number, h: number) => this.boat.worldToLocal(new THREE.Vector3(x, h, -y)), bow = (a: number, off: number) => { const x = b.x + Math.sin(b.h) * a - b.ox * off, y = b.y + Math.cos(b.h) * a - b.oy * off; return L(x, y, z); };
    this.boat.updateMatrixWorld(); const edge = L(b.x - b.ox * 2.75 - sh * 2.75, b.y - b.oy * 2.75 - ch * 2.75, z), way = [edge, new THREE.Vector3(side * 1.72, SIDE, 2.72), new THREE.Vector3(side * 0.86, SOLE, 2.72)]; if (own !== side) way.push(new THREE.Vector3(own * 0.80, SOLE, 2.85)); way.push(new THREE.Vector3(own * 0.77, SOLE, Math.min(4.95, s[2] - 0.05)));
    if (aboard) { q.who.mesh.getWorldPosition(V); way.unshift(this.boat.worldToLocal(V.clone())); } else { way.reverse(); way.push(bow(-2.4 + q.jz, 4.1 + q.jx)); way.push(bow(16 + q.seat * 1.4, 4.1 + q.jx)); }
    q.way = way; q.d = 0; q.state = aboard ? 'on' : 'off'; q.who.stance = 'walk'; q.who.gaze = 0; this.boat.add(q.who.mesh); q.who.mesh.position.copy(way[0]); const a = way[1]; q.turn = Math.atan2(-(a.x - way[0].x), -(a.z - way[0].z)); q.who.mesh.rotation.y = q.turn;
  }
  private sit(q: Rider) { const s = SEATS[q.seat]; this.boat.add(q.who.mesh); q.state = 'seated'; q.who.stance = 'sit'; q.who.seat(...s); q.turn = s[3]; }
  /** On the dock now, and staying there when the boat leaves for the next stop. */
  private ashore(q: Rider) { const o = this.boat.localToWorld(V.set(0, 0, 0)).clone(), a = this.boat.localToWorld(W.set(0, 0, -1)).sub(o); for (const v of q.way) this.boat.localToWorld(v); this.boat.localToWorld(q.who.mesh.position); q.turn += Math.atan2(-a.x, -a.z); q.who.mesh.rotation.y = q.turn; this.group.add(q.who.mesh); }
  private walk(sim: Sim, dt: number) {
    const ease = 1 - Math.exp(-dt * 7);
    for (const q of this.all) {
      const m = q.who.mesh; let speed = 0;
      if (q.state === 'on' || q.state === 'off' || q.state === 'rail') {
        q.d += PACE * dt; let left = q.d, i = 0; for (; i < q.way.length - 1; i++) { const n = q.way[i].distanceTo(q.way[i + 1]); if (left <= n) { if (n > 1e-5) V.lerpVectors(q.way[i], q.way[i + 1], left / n); else V.copy(q.way[i + 1]); break; } left -= n; }
        if (i >= q.way.length - 1 && q.state === 'rail') { m.position.copy(q.way[i]); q.turn += Math.atan2(Math.sin(-Math.PI / 2 - q.turn), Math.cos(-Math.PI / 2 - q.turn)) * ease; m.rotation.y = q.turn; q.who.stance = this.lift ? 'heave' : 'stand'; }
        else if (i >= q.way.length - 1) { if (q.state === 'on') { q.state = 'seated'; q.who.stance = 'sit'; } else { q.state = 'gone'; m.visible = false; } } else { m.position.copy(V); const a = q.way[i], c = q.way[i + 1], want = Math.atan2(-(c.x - a.x), -(c.z - a.z)); q.turn += Math.atan2(Math.sin(want - q.turn), Math.cos(want - q.turn)) * ease; m.rotation.y = q.turn; speed = PACE; }
        if (q.state === 'off' && i >= q.way.length - 3 && m.parent === this.boat) this.ashore(q);
      } else if (q.state === 'seated') { const s = SEATS[q.seat], h = q.who.look.height; W.set(s[0], s[1] + (0.075 - HIPS) * h, s[2]); m.position.lerp(W, ease); q.turn += Math.atan2(Math.sin(s[3] - q.turn), Math.cos(s[3] - q.turn)) * ease; m.rotation.y = q.turn; q.who.gaze = Math.sin(sim.t * 0.13 + q.seat * 2) * 0.6; }
      if (q.state !== 'gone') q.who.update(dt, speed, 0, q.state === 'seated' ? sim.boat.roll : 0);
    }
  }
}
