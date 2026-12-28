// node tools/road-audit.mjs [--json] [place ...]
// Connectivity is undirected, using the pilot's actual roads, street crossings and height checks.
// A separate island or a nearby dead end is a review candidate, not proof of a broken route.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PLACES } from '../src/places.ts';
import { unpackStreets } from '../src/sim/city.ts';
import { Roads } from '../src/sim/roadpilot.ts';
import { loadWorld } from '../test/load.ts';

const round = x => Math.round(x * 10) / 10;
const xy = (x, y) => [round(x), round(y)];
const label = (line, roads) => line.road < 0 ? 'street ' + line.street : 'road ' + line.road + ' ' + roads[line.road].n;

// Net.part returns -1 for all lines with no junctions. Each is its own component.
function components(net, roads) {
  const groups = new Map();
  for (const [i, l] of net.lines.entries()) {
    const part = net.part(i) < 0 ? -1-i : net.part(i);
    if (!groups.has(part)) groups.set(part, {
      part, lines: 0, main: 0, metres: 0, example: label(l, roads), at: xy(l.p[0], l.p[1]),
    });
    const g = groups.get(part);
    g.lines++;
    g.main += Number(l.road >= 0);
    g.metres += l.len;
  }
  const parts = [...groups.values()].sort((a,b) => b.metres - a.metres);
  for (const g of parts) g.metres = round(g.metres);
  return parts;
}

// Also look sideways from every line end, including ends already in junctions.
// Report the shortest endpoint-to-line span per pair of components. Water is
// sampled along the chord for investigation, never treated as a road proposal.
function separations(net, world, roads, radius) {
  const best = new Map(), linePart = i => net.part(i) < 0 ? -1-i : net.part(i);
  for (const [i, l] of net.lines.entries()) {
    const a = linePart(i);
    for (const end of [0,l.len]) {
      const [x,y] = net.at(l,end);
      for (const q of net.near(x,y,radius)) {
        const b = linePart(q.line);
        if (a === b) continue;
        const key = a < b ? a+','+b : b+','+a;
        if (best.has(key) && best.get(key).metres <= q.d) continue;
        const steps = Math.max(2, Math.ceil(q.d / 4));
        let water = false;
        for (let k = 1; k < steps; k++) {
          if (world.height(x+(q.x-x)*k/steps,y+(q.y-y)*k/steps) <= 0) { water = true; break; }
        }
        best.set(key, { from: label(l,roads), to: label(net.lines[q.line],roads),
          at: xy(x,y), target: xy(q.x,q.y), metres: q.d, water,
          bothAtGround: net.level(l,end,x,y) && net.level(net.lines[q.line],q.s,q.x,q.y) });
      }
    }
  }
  return [...best.values()].sort((a,b) => a.metres-b.metres).map(q => ({ ...q, metres: round(q.metres) }));
}

function audit(place) {
  const world = loadWorld(place.id), roads = world.meta.roads ?? [], gates = world.meta.drawbridges ?? [];
  const streets = place.streets ? unpackStreets(new Uint8Array(gunzipSync(
    readFileSync(new URL('../public/data/' + place.streets, import.meta.url))))) : null;
  const issues = [], ends = new Map();
  const add = (kind, where, at) => issues.push({ kind, where, at });
  let invalid = false;
  for (const [i, r] of roads.entries()) {
    const name = 'road ' + i + ' ' + r.n;
    if (!Array.isArray(r.p) || r.p.length < 4 || r.p.length % 2 || !r.p.every(Number.isFinite)
      || !Array.isArray(r.h) || r.h.length * 2 !== r.p.length || !r.h.every(Number.isFinite)) {
      invalid = true;
      add('invalid points or heights', name);
      continue;
    }
    if (!Array.isArray(r.lanes) || !r.lanes.length || r.lanes.some(v => !Number.isFinite(v) || Math.abs(v) >= r.half)) {
      add('invalid lanes', name);
    }
    if (r.gate !== undefined && !gates[r.gate]) add('invalid drawbridge reference', name);
    if (r.e === undefined) add('missing junction IDs', name);
    else if (!Array.isArray(r.e) || r.e.length !== 2 || !r.e.every(Number.isSafeInteger)) {
      invalid = true;
      add('invalid junction IDs', name);
    } else for (const [side, id] of r.e.entries()) {
      const k = side ? r.h.length - 1 : 0;
      const x = r.p[2*k], y = r.p[2*k+1], z = r.h[k], prev = ends.get(id);
      if (prev && (Math.hypot(prev.x-x, prev.y-y) >= 1 || Math.abs(prev.z-z) >= 0.35)) {
        add('junction position or height mismatch', name + ' junction ' + id + ' vs ' + prev.name, xy(x,y));
      }
      if (!prev) ends.set(id, { x,y,z,name });
    }
  }
  gates.forEach((g,i) => {
    if (!roads.some(r => r.gate === i)) add('no road over opening', g.n, [g.a,g.b]);
  });
  const report = { id: place.id, issues };
  if (invalid) return report;
  const main = new Roads(world).net, net = streets ? new Roads(world, streets).net : main;
  const parts = components(net, roads), mainParts = components(main, roads);
  const gaps = [], isolated = [], steep = [];
  const mainSpans = mainParts.length > 1 ? separations(main, world, roads, 500) : [];
  const spans = parts.length > 1 ? separations(net, world, roads, 100) : [];
  let deadEnds = 0;
  for (const [i, l] of net.lines.entries()) {
    const name = label(l, roads);
    if (!(l.half > 0) || !Number.isFinite(l.half)) add('bad width', name);
    if (!(l.len > 0) || !Number.isFinite(l.len)) {
      add('invalid centreline', name);
      continue;
    }
    for (let j = 1; j < l.s.length; j++) {
      const ds = l.s[j] - l.s[j-1];
      if (ds <= 0) add('repeated point', name, xy(l.p[2*j],l.p[2*j+1]));
      else if (l.road >= 0) {
        const h = roads[l.road].h;
        if (Math.abs(h[j]-h[j-1]) >= ds*0.14) add('grade at least 14%', name, xy(l.p[2*j],l.p[2*j+1]));
      }
    }
    // A steep hill is a review item. Sample along the street because terrain
    // may crest or dip between the vertices kept by the map compressor.
    if (l.road < 0) {
      const steps = Math.ceil(l.len / 2), ds = l.len / steps;
      let previous = world.height(l.p[0], l.p[1]), worst = 0, at;
      for (let k = 1; k <= steps; k++) {
        const [x,y] = net.at(l,k*ds), h = world.height(x,y);
        const grade = Math.abs(h-previous) / ds;
        if (grade > worst) { worst = grade; at = xy(x,y); }
        previous = h;
      }
      if (worst > .20) steep.push({ name, percent: round(100*worst), at });
    }
    if (net.part(i) < 0) isolated.push({ name, metres: round(l.len), at: xy(l.p[0], l.p[1]) });
    for (const s of [0,l.len]) {
      if (l.stops.some(t => Math.abs(t.s-s) < 1 && net.nodes[t.node].at.length > 1)) continue;
      deadEnds++;
      const [x,y] = net.at(l,s);
      if (!net.level(l,s,x,y)) continue;
      const [bx,by] = net.at(l,s ? Math.max(0,s-5) : Math.min(5,l.len));
      // Nearest unjoined surface just ahead. Ignore parallel neighbours, flyovers,
      // junctions merged a few metres back, and centreline gaps wider than 24 m.
      for (const q of net.near(x,y,24)) {
        const b = net.lines[q.line];
        if (q.line === i || q.d - b.half > 12 || !net.level(b,q.s,q.x,q.y)) continue;
        if ((q.x-x)*(x-bx)+(q.y-y)*(y-by) < 0.65 * q.d * Math.hypot(x-bx,y-by)) continue;
        if (l.stops.some(t => Math.abs(t.s-s) < 12 && net.nodes[t.node].at.some(a => a.line === q.line))) continue;
        const across = net.part(i) < 0 || net.part(i) !== net.part(q.line);
        gaps.push({ from: name, to: label(b,roads), at: xy(x,y), target: xy(q.x,q.y),
          metres: round(q.d), across, endpoint: Math.min(q.s,b.len-q.s) < 1,
          water: world.height((x+q.x)/2,(y+q.y)/2) <= 0 });
        break;
      }
    }
  }
  gaps.sort((a,b) => Number(b.across)-Number(a.across) || a.metres-b.metres);
  return { ...report, mainParts, parts, lines: net.lines.length, nodes: net.nodes.length,
    deadEnds, isolated, steep: steep.sort((a,b) => b.percent-a.percent), mainSpans, spans, gapEnds: gaps.length, across: gaps.filter(q => q.across).length, gaps };
}

const args = process.argv.slice(2), ids = args.filter(a => a !== '--json');
const results = (ids.length ? ids : PLACES.map(p => p.id)).map(id => {
  const place = PLACES.find(p => p.id === id);
  if (!place) throw Error('Unknown place ' + id);
  return audit(place);
});
if (args.includes('--json')) console.log(JSON.stringify(results,null,2));
else for (const r of results) {
  console.log(r.id, 'issues:', r.issues.length);
  for (const issue of r.issues.slice(0,8)) console.log(' ', JSON.stringify(issue));
  if (!r.parts) continue;
  console.log('  main components (roads):', r.mainParts.map(g => g.lines).join(', '));
  console.log('  combined components (lines):', r.parts.map(g => g.lines).join(', '));
  console.log(' ', r.lines, 'lines,', r.nodes, 'nodes,', r.deadEnds, 'free ends,', r.isolated.length, 'isolated lines');
  console.log(' ', r.parts.filter(p => !p.main).reduce((sum,p) => sum+p.lines,0), 'local streets without a main road,', r.steep.length, 'above 20% grade');
  console.log(' ', r.gapEnds, 'candidate gap ends,', r.across, 'between components');
  console.log(' ', r.mainSpans.length, 'main component pairs within 500 m,', r.spans.length, 'combined pairs within 100 m');
  for (const q of [...r.isolated,...r.spans.filter(q => !q.water && q.bothAtGround),...r.gaps.slice(0,3)]) console.log(' ', JSON.stringify(q));
}
