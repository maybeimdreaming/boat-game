// Zero-allocation world-object collider for Verlet ropes, cables, anchor chains, and tow hawsers.
// Prevents lines from clipping through docks/piers, seawalls, boat hulls, charging posts, marina pilings, rocks, and seabed.
import type { BoatSpec } from './boats.ts';
import { solidsNear } from './contact.ts';
import { resolveCylinder, resolveHullBox, resolvePierBox } from './rope.ts';
import type { RopeContact, RopeCylinder, RopeHullBox, RopePierBox } from './rope.ts';
import { marinaPilings } from './stations.ts';
import type { World } from './world.ts';

/** Per-boat gunwale top height (m) inset just below cleats & charging sockets so pinned ends sit cleanly outside the hull box. */
const HULL_TOP_Y: Record<BoatSpec['id'], number> = {
  runabout: 0.86,
  yacht: 1.00,
  launch: 1.16,
  catamaran: 1.36,
};

/** What a point can touch is looked up by the square of dock it is in, this many metres across, with some room around it for being pushed out of one thing towards another. */
const SQUARE = 4, ROOM = SQUARE * Math.SQRT1_2 + 2;
interface Reach { piers: RopePierBox[]; cyls: RopeCylinder[] }

export class RopeWorldCollider {
  private world: World;
  private piers: RopePierBox[] = [];
  private cyls: RopeCylinder[] = [];
  private readonly squares = new Map<number, Reach>();
  private cacheX = Infinity;
  private cacheY = Infinity;
  private hasPost = false;
  private readonly postCyl: RopeCylinder = { x: 0, z: 0, r: 0.19, bottomY: 0, topY: 1.5 };
  private readonly hull: RopeHullBox = {
    x: 0,
    y: 0,
    sh: 0,
    ch: 1,
    baseY: 0,
    halfLen: 5,
    halfBeam: 1.5,
    bottomY: -1,
    topY: 1,
  };
  private includeHull = true;
  private bedFloor = -Infinity;

  /** Pre-bound collider callback so passing `collider.resolve` into `RopeStepEnv.collide` allocates zero closures per frame. */
  readonly resolve: (pt: RopeContact, rad: number) => boolean;

  constructor(world: World) {
    this.world = world;
    this.resolve = (pt: RopeContact, rad: number) => this.resolvePoint(pt, rad);
  }

  /** Refreshes boat hull collider, optional charging post cylinder, and cached nearby docks/pilings/obstacles. */
  sync(
    x: number,
    y: number,
    h: number,
    baseY: number,
    spec: BoatSpec,
    post?: { x: number; z: number; deckY: number } | null,
    includeHull = true,
    bedFloor = -Infinity,
  ) {
    this.includeHull = includeHull;
    this.bedFloor = bedFloor;
    this.hull.x = x;
    this.hull.y = y;
    this.hull.sh = Math.sin(h);
    this.hull.ch = Math.cos(h);
    this.hull.baseY = baseY;
    this.hull.halfLen = spec.length * 0.455;
    this.hull.halfBeam = spec.beam * 0.43;
    this.hull.bottomY = -Math.max(0.6, spec.draft);
    this.hull.topY = HULL_TOP_Y[spec.id] ?? 1.0;

    if (post) {
      this.hasPost = true;
      this.postCyl.x = post.x;
      this.postCyl.z = post.z;
      this.postCyl.r = 0.19;
      this.postCyl.bottomY = post.deckY;
      this.postCyl.topY = post.deckY + 1.48;
    } else {
      this.hasPost = false;
    }

    if (Math.hypot(x - this.cacheX, y - this.cacheY) > 4.0) {
      this.cacheX = x;
      this.cacheY = y;
      this.piers.length = 0;
      this.cyls.length = 0;
      this.squares.clear();

      // Nearby piers (including raised 20 cm wooden edge trim & edge pilings matching land.ts), seawalls, bridge pylons, and ruins
      for (const seg of this.world.near(x, y, 36)) {
        const k = seg.s.k;
        if (k !== 'pier' && k !== 'wall' && k !== 'pylon' && k !== 'ruin') continue;
        const isPier = k === 'pier';
        this.piers.push({
          ax: seg.ax,
          ay: seg.ay,
          bx: seg.bx,
          by: seg.by,
          r: seg.r,
          topY: seg.s.h,
          // Matches land.ts furniture(): timber edge bull-rail at g.r + 0.05 (width 0.24 -> +0.17 out, height +0.20)
          trimOut: isPier ? 0.18 : 0,
          trimH: isPier ? 0.21 : 0,
        });
        if (isPier) {
          const l = Math.hypot(seg.bx - seg.ax, seg.by - seg.ay);
          if (l >= 4) {
            const tx = (seg.bx - seg.ax) / l;
            const ty = (seg.by - seg.ay) / l;
            const n = Math.floor(l / 5.5);
            for (const s of seg.s.c ? [0] : [1, -1]) {
              const ox = ty * (seg.r + 0.05) * s;
              const oy = -tx * (seg.r + 0.05) * s;
              for (let i = 0; i <= n; i++) {
                const d = n ? (i / n) * l : l / 2;
                const px = seg.ax + tx * d + ox;
                const py = seg.ay + ty * d + oy;
                if (Math.hypot(px - x, py - y) <= 28) {
                  this.cyls.push({
                    x: px,
                    z: -py,
                    r: 0.21,
                    bottomY: -2,
                    topY: seg.s.h + 1.12,
                  });
                }
              }
            }
          }
        }
      }

      // Nearby full-service marina dolphin pilings
      for (const pil of marinaPilings(this.world)) {
        if (Math.hypot(pil.x - x, pil.y - y) <= 38) {
          this.cyls.push({
            x: pil.x,
            z: -pil.y,
            r: pil.r,
            bottomY: -8,
            topY: 7.6,
          });
        }
      }

      // Nearby charted rocks, buoys, and wrecks
      for (const s of solidsNear(this.world, x, y, 36)) {
        this.cyls.push({
          x: s.x,
          z: -s.y,
          r: s.r,
          bottomY: -14,
          topY: 2.2,
        });
      }
    }
  }

  /** Allows toggling boat-hull exclusion or seabed floor between dock lines, cables, and anchor chain without re-querying world. */
  setMode(includeHull: boolean, bedFloor = -Infinity) {
    this.includeHull = includeHull;
    this.bedFloor = bedFloor;
  }

  /** The few docks and posts within reach of a point. */
  private around(x: number, z: number): Reach {
    const i = Math.floor(x / SQUARE), j = Math.floor(z / SQUARE), key = i * 1e6 + j;
    let q = this.squares.get(key);
    if (!q) {
      const cx = (i + 0.5) * SQUARE, cz = (j + 0.5) * SQUARE;
      q = {
        piers: this.piers.filter((p) => {
          const dx = p.bx - p.ax, dy = p.by - p.ay, t = Math.max(0, Math.min(1, ((cx - p.ax) * dx + (-cz - p.ay) * dy) / (dx * dx + dy * dy || 1)));
          return Math.hypot(p.ax + dx * t - cx, p.ay + dy * t + cz) <= p.r * Math.SQRT2 + ROOM;
        }),
        cyls: this.cyls.filter((c) => Math.hypot(c.x - cx, c.z - cz) <= c.r + ROOM),
      };
      this.squares.set(key, q);
    }
    return q;
  }

  private resolvePoint(pt: RopeContact, rad: number): boolean {
    let hit = false;
    const { piers, cyls } = this.around(pt.x, pt.z);

    // 1. Docks, piers, seawalls (top deck + vertical side walls)
    for (let i = 0; i < piers.length; i++) {
      if (resolvePierBox(pt, rad, piers[i])) hit = true;
    }

    // 2. Shore-power charging post cylinder
    if (this.hasPost && resolveCylinder(pt, rad, this.postCyl)) hit = true;

    // 3. Marina pilings, rocks, buoys, wrecks
    for (let i = 0; i < cyls.length; i++) {
      if (resolveCylinder(pt, rad, cyls[i])) hit = true;
    }

    // 4. Own boat hull flanks / bow / transom
    if (this.includeHull && resolveHullBox(pt, rad, this.hull)) hit = true;

    // 5. Real terrain / seabed height (prevents clipping into shore banks or below seabed)
    const groundY = Math.max(this.bedFloor, this.world.height(pt.x, -pt.z));
    if (pt.y < groundY + rad) {
      pt.y = groundY + rad;
      hit = true;
    }

    return hit;
  }
}
