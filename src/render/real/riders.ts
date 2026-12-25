// Schlooper's riders: waiting on the dock, stepping deliberately across the pier gap onto the gunwale,
// stepping down into the cockpit, walking to their seat, sitting cleanly, and disembarking in reverse.
import * as THREE from 'three';
import type { Party, Rides, Ride } from '../../sim/rides.ts';
import type { Sim } from '../../sim/sim.ts';
import type { Berth } from '../../sim/berths.ts';
import type { World } from '../../sim/world.ts';
import type { Pose } from '../view.ts';
import { Person } from './people.ts';
import type { Yacht } from './yacht.ts';
import type { BoatId } from '../../sim/boats.ts';
import { upright } from '../../sim/deckster.ts';

// Mirrored boarding points in hull coordinates. The rail is also Deckster's standing spot.
export const ACCESS: Record<BoatId, { deck: number; edge: number; step: number; z: number; rail: number }> = {
  yacht:     { deck: 0.66, edge: 1.72, step: 1.44, z: 2.72, rail: 0.92 },
  runabout:  { deck: 0.56, edge: 1.40, step: 1.10, z: 1.05, rail: 1.02 },
  catamaran: { deck: 1.47, edge: 2.32, step: 1.47, z: 0.87, rail: 1.72 },
  launch:    { deck: 0.92, edge: 1.94, step: 1.54, z: 1.50, rail: 1.45 },
};

const PACE = 1.32;
const V = new THREE.Vector3();
const W = new THREE.Vector3();

type SegKind = 'walk' | 'gap' | 'stepdown' | 'stepup';

interface Rider {
  who: Person;
  of: Party;
  /** Where in the line they wait. */
  spot: number;
  along: number;
  /** Metres walked along the way aboard, or back. */
  d: number;
  wait: number;
  seat: number;
  jx: number;
  jz: number;
  turn: number;
  way: THREE.Vector3[];
  kinds: SegKind[];
  /** Has been told that this is their stop. */
  told: boolean;
  state: 'dock' | 'on' | 'return' | 'seated' | 'rail' | 'off' | 'gone';
}

export class Riders {
  /** People standing on something fixed. */
  readonly group = new THREE.Group();
  private boat: THREE.Object3D;
  private all: Rider[] = [];
  private of: Ride | null = null;
  private t = -1;
  private deck: (w: World, b: Berth) => number;
  private readonly yacht: Pick<Yacht, 'group' | 'seats' | 'spec'>;
  private lift = false;

  constructor(yacht: Pick<Yacht, 'group' | 'seats' | 'spec'>, deck: (w: World, b: Berth) => number) {
    this.yacht = yacht;
    this.boat = yacht.group;
    this.deck = deck;
  }

  dispose() {
    for (const r of this.all) r.who.dispose();
    this.all = [];
    this.of = null;
  }

  update(rides: Rides | null, sim: Sim, p: Pose, w: World) {
    const dt = this.t < 0 ? 0.016 : Math.min(0.25, Math.max(0, sim.t - this.t));
    this.t = sim.t;
    const r = rides?.ride ?? null;
    const on = r && r.leg !== 'offer' ? r : null;
    if (this.of && on !== this.of) {
      if (this.all.some((q) => q.state === 'off') && !on) {
        this.walk(sim, dt);
        return;
      }
      this.dispose();
    }
    if (!on) return;
    if (!this.of) this.of = on;
    if (this.all.some((o) => o.state === 'dock' && !on.parties.includes(o.of))) {
      this.all = this.all.filter((o) => {
        const left = o.state === 'dock' && !on.parties.includes(o.of);
        if (left) o.who.dispose();
        return !left;
      });
    }

    const fresh = on.parties.filter((q) => !q.out && !this.all.some((o) => o.of === q));
    if (fresh.length) {
      this.all = this.all.filter((o) => {
        if (o.state === 'gone') o.who.dispose();
        return o.state !== 'gone';
      });
      const taken = new Set(this.all.filter((o) => !o.of.out).map((o) => o.seat));
      const free = this.yacht.seats.map((_, i) => i).filter((i) => i > 0 && !taken.has(i));
      const line = fresh.flatMap((q) => q.people.map((l) => ({ l, q })));
      line.forEach(({ l, q }, i) => {
        if (i >= free.length) return;
        this.all.push({
          who: new Person(l),
          of: q,
          spot: i,
          along: (i - (line.length - 1) / 2) * 0.8,
          told: false,
          d: 0,
          wait: i * 1.25,
          seat: free[i],
          jx: ((i * 7) % 5) * 0.13,
          jz: ((i * 3) % 4) * 0.12,
          turn: 0,
          way: [],
          kinds: [],
          state: 'dock',
        });
      });
    }

    const g = sim.ap.goal;
    const by = (s: { x: number; y: number } | null | undefined, q: Rider) =>
      !!s && Math.hypot(s.x - q.of.from.x, s.y - q.of.from.y) < 600;

    for (const q of this.all) {
      if (q.state !== 'dock' || q.of.on) continue;
      const m = q.who.mesh;
      const c = by(sim.moored, q) ? sim.moored : g?.mode === 'dock' && by(g, q) ? g.berth : null;
      m.visible = !!c;
      if (!c) continue;
      const z = this.deck(w, c);
      const i = q.spot;
      const along = q.along;
      const pierLip = this.yacht.spec.beam / 2 + 0.6;
      const off = Math.max(3.4, pierLip + 1.0) + q.jx;
      const x = c.x + Math.sin(c.h) * along - c.ox * off;
      const y = c.y + Math.cos(c.h) * along - c.oy * off;
      const away = Math.hypot(p.x - c.x, p.y - c.y);
      if (m.parent !== this.group) this.group.add(m);
      m.position.set(x, z, -y);
      m.rotation.y = -(away < 160 ? Math.atan2(p.x - x, p.y - y) : Math.atan2(c.ox, c.oy));
      q.who.stance = i === 0 && away < 110 && away > 9 ? 'wave' : 'stand';
      q.who.gaze = away < 160 ? 0 : i % 2 ? 0.7 : -0.7;
      if (on.leg === 'board' && c === sim.moored && on.t > q.wait + 1) this.start(q, true, p, c, z);
    }

    // Restore seated passengers on reload, or finish boarding if the simulation skipped ahead.
    for (const q of this.all) {
      if (q.of.on && (q.state === 'dock' || q.state === 'on')) this.sit(q);
    }

    if (on.leg === 'leave' && sim.moored) {
      const z = this.deck(w, sim.moored);
      let n = 0;
      for (const q of this.all) {
        if (q.of.out && !q.told) {
          q.told = true;
          q.wait = n++ * 1.5;
        }
        if (q.told && q.state === 'seated' && on.t > q.wait + 0.8) this.start(q, false, p, sim.moored, z);
      }
    }

    {
      const up = upright(on);
      for (const q of this.all) {
        if (up && q.state === 'seated') this.rise(q, true);
        else if (!up && q.state === 'rail') this.rise(q, false);
      }
      this.lift = up && !!rides?.guest?.bags.some((b) => sim.t - b.t < 0.5);
    }

    this.walk(sim, dt);
  }

  /** From the rail through the aisle to the open floor in front of the cushion. */
  private aisle(seat: number, side: number) {
    const id = this.yacht.spec.id;
    const a = ACCESS[id];
    const [x, , z] = this.yacht.seats[seat];
    const own = Math.sign(x) || side;
    const at = (ax: number, az: number) => new THREE.Vector3(ax, a.deck, az);
    const way = [at(side * a.rail, a.z)];
    switch (id) {
      case 'yacht':
        way.push(at(own * 0.77, a.z), at(own * 0.77, Math.min(4.95, z - 0.05)));
        break;
      case 'runabout':
        way.push(at(own * 0.55, a.z));
        if (z > a.z) way.push(at(own * 0.55, Math.min(2.45, z)));
        if (!x) way.push(at(0, 2.45));
        break;
      case 'catamaran':
        if (z < 2) way.push(at(own * 0.85, a.z), at(own * 0.85, 1.4));
        else {
          const row = z < 4 ? 3.35 : 4.10;
          way.push(at(0, a.z), at(0, row), at(own * Math.min(Math.abs(x), 0.85), row));
        }
        break;
      case 'launch':
        if (z < 0) way.push(at(0, a.z), at(0, z));
        else way.push(at(own * 0.85, a.z), at(own * 0.85, z));
        break;
    }
    return way;
  }

  /** Gets up and goes to stand at the side of the boat, or comes back and sits down. */
  private rise(q: Rider, up: boolean) {
    const way = this.aisle(q.seat, 1);
    if (up) way.reverse();
    else way[0] = q.who.mesh.position.clone();
    q.way = way;
    q.kinds = Array(Math.max(0, way.length - 1)).fill('walk');
    q.d = 0;
    q.state = up ? 'rail' : 'return';
    q.who.stance = 'walk';
    q.who.gaze = 0;
  }

  /** Lays out the path between the dock and a seat, tagging gap step-overs and deck step-downs cleanly. */
  private start(q: Rider, aboard: boolean, p: Pose, b: Berth, z: number) {
    this.boat.updateMatrixWorld(true);
    const ch = Math.cos(p.h);
    const sh = Math.sin(p.h);
    const side = -b.ox * ch + b.oy * sh > 0 ? 1 : -1;
    const L = (x: number, y: number, h: number) => this.boat.worldToLocal(new THREE.Vector3(x, h, -y));
    const bsh = Math.sin(b.h);
    const bch = Math.cos(b.h);
    const bow = (a: number, off: number) => {
      const x = b.x + bsh * a - b.ox * off;
      const y = b.y + bch * a - b.oy * off;
      return L(x, y, z);
    };
    const gate = ACCESS[this.yacht.spec.id];
    // Berth.off is open-water approach standoff (13..33 m); the pier water lip is beam/2 + 0.6 m from berth center.
    const pierLip = this.yacht.spec.beam / 2 + 0.6;
    const pierEdgeOff = pierLip + 0.25;
    const walkOff = Math.max(3.8, pierLip + 1.35) + q.jx;
    // Project the boat's boarding gate onto the pier edge so the step-across is always directly abeam.
    const gateX = p.x - sh * gate.z;
    const gateY = p.y - ch * gate.z;
    const alongGate = (gateX - b.x) * bsh + (gateY - b.y) * bch;
    const edge = L(b.x + bsh * alongGate - b.ox * pierEdgeOff, b.y + bch * alongGate - b.oy * pierEdgeOff, z);
    const gunwale = new THREE.Vector3(side * gate.edge, gate.step, gate.z);
    const aisleWay = this.aisle(q.seat, side);
    const hasStepDiff = Math.abs(gate.step - gate.deck) > 0.12;

    if (aboard) {
      q.who.mesh.getWorldPosition(V);
      const startPt = this.boat.worldToLocal(V.clone());
      // startPt -> pier edge ('walk') -> gunwale ('gap') -> rail ('stepdown') -> aisle ('walk'...)
      q.way = [startPt, edge, gunwale, ...aisleWay];
      q.kinds = [
        'walk',
        'gap',
        hasStepDiff ? 'stepdown' : 'walk',
        ...Array<SegKind>(Math.max(0, aisleWay.length - 1)).fill('walk'),
      ];
    } else {
      const revAisle = [...aisleWay].reverse();
      // seat aisle ('walk'...) -> gunwale ('stepup') -> pier edge ('gap') -> pier walk ('walk', 'walk')
      q.way = [...revAisle, gunwale, edge, bow(-2.4 + q.jz, walkOff), bow(16 + q.seat * 1.4, walkOff)];
      q.kinds = [
        ...Array<SegKind>(Math.max(0, revAisle.length - 1)).fill('walk'),
        hasStepDiff ? 'stepup' : 'walk',
        'gap',
        'walk',
        'walk',
      ];
    }

    q.d = 0;
    q.state = aboard ? 'on' : 'off';
    q.who.stance = 'walk';
    q.who.stepPhase = 0;
    q.who.gaze = 0;
    this.boat.add(q.who.mesh);
    q.who.mesh.position.copy(q.way[0]);
    const a = q.way[1];
    q.turn = Math.atan2(-(a.x - q.way[0].x), -(a.z - q.way[0].z));
    q.who.mesh.rotation.y = q.turn;
  }

  private sit(q: Rider) {
    const s = this.yacht.seats[q.seat];
    this.boat.add(q.who.mesh);
    q.state = 'seated';
    q.who.stance = 'sit';
    q.who.mesh.visible = true;
    q.who.seat(...s);
    q.turn = s[3];
  }

  /** On the dock now, and staying there when the boat leaves for the next stop. */
  private ashore(q: Rider) {
    const o = this.boat.localToWorld(V.set(0, 0, 0)).clone();
    const a = this.boat.localToWorld(W.set(0, 0, -1)).sub(o);
    for (const v of q.way) this.boat.localToWorld(v);
    this.boat.localToWorld(q.who.mesh.position);
    q.turn += Math.atan2(-a.x, -a.z);
    q.who.mesh.rotation.y = q.turn;
    this.group.add(q.who.mesh);
  }

  private walk(sim: Sim, dt: number) {
    const ease = 1 - Math.exp(-dt * 9);
    for (const q of this.all) {
      const m = q.who.mesh;
      let speed = 0;
      if (q.state === 'on' || q.state === 'return' || q.state === 'off' || q.state === 'rail') {
        q.d += PACE * dt;
        let left = q.d;
        let i = 0;
        let segU = 0;
        let segKind: SegKind = 'walk';
        for (; i < q.way.length - 1; i++) {
          const n = q.way[i].distanceTo(q.way[i + 1]);
          if (left <= n) {
            segKind = q.kinds[i] ?? 'walk';
            segU = n > 1e-5 ? left / n : 1;
            if (n > 1e-5) {
              if (segKind === 'gap' || segKind === 'stepdown' || segKind === 'stepup') {
                // Grounded step trajectory: smoothstep horizontally, with natural ease-in descent (step down)
                // or ease-out push-up (step up) and subtle clearance instead of a midair hop.
                const aPt = q.way[i];
                const bPt = q.way[i + 1];
                const su = segU * segU * (3 - 2 * segU);
                const dy = bPt.y - aPt.y;
                V.x = aPt.x + (bPt.x - aPt.x) * su;
                V.z = aPt.z + (bPt.z - aPt.z) * su;
                if (dy < -0.15) {
                  V.y = aPt.y + dy * (segU * segU) + Math.sin(segU * Math.PI) * 0.04;
                } else if (dy > 0.15) {
                  const up = 1 - (1 - segU) * (1 - segU);
                  V.y = aPt.y + dy * up + Math.sin(segU * Math.PI) * 0.06;
                } else {
                  V.y = aPt.y + dy * su + Math.sin(segU * Math.PI) * 0.07;
                }
              } else {
                V.lerpVectors(q.way[i], q.way[i + 1], segU);
              }
            } else {
              V.copy(q.way[i + 1]);
            }
            break;
          }
          left -= n;
        }

        if (i >= q.way.length - 1 && q.state === 'rail') {
          m.position.copy(q.way[i]);
          q.turn += Math.atan2(Math.sin(-Math.PI / 2 - q.turn), Math.cos(-Math.PI / 2 - q.turn)) * ease;
          m.rotation.y = q.turn;
          q.who.stance = this.lift ? 'heave' : 'stand';
        } else if (i >= q.way.length - 1) {
          if (q.state === 'on' || q.state === 'return') {
            q.state = 'seated';
            q.who.stance = 'sit';
          } else {
            q.state = 'gone';
            m.visible = false;
          }
        } else {
          m.position.copy(V);
          const a = q.way[i];
          const c = q.way[i + 1];
          const want = Math.atan2(-(c.x - a.x), -(c.z - a.z));
          q.turn += Math.atan2(Math.sin(want - q.turn), Math.cos(want - q.turn)) * ease;
          m.rotation.y = q.turn;
          if (segKind === 'gap' || segKind === 'stepdown' || segKind === 'stepup') {
            q.who.stance = 'step';
            q.who.stepPhase = segU;
            q.who.stepLeg = segKind === 'gap' ? 1 : -1;
            speed = PACE * 0.55;
          } else {
            q.who.stance = 'walk';
            speed = PACE;
          }
        }
        if (q.state === 'off' && i >= q.way.length - 3 && m.parent === this.boat) this.ashore(q);
      } else if (q.state === 'seated') {
        const s = this.yacht.seats[q.seat];
        W.set(s[0], q.who.seatedY(s[1]), s[2]);
        m.position.lerp(W, ease);
        q.turn += Math.atan2(Math.sin(s[3] - q.turn), Math.cos(s[3] - q.turn)) * ease;
        m.rotation.y = q.turn;
        q.who.gaze = Math.sin(sim.t * 0.13 + q.seat * 2) * 0.6;
      }
      if (q.state !== 'gone') q.who.update(dt, speed, 0, q.state === 'seated' ? sim.boat.roll : 0);
    }
  }
}
