// Close traffic in metres. The front is +Z, as in streets.ts. Each car is a single indexed
// mesh. Keep all three vertices of a triangle on the same finish for the instanced shader.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const paint = 0, glass = 1, head = 2, tail = 3, tyre = 4, alloy = 5, trim = 6, amber = 7, dust = 8, plate = 9;
type Point = [number, number, number];

/** Sweep counterclockwise XY sections from rear to nose. Separate end caps keep the
 * finish crisp at the grille without interrupting the smooth normals on the wings. */
function shell(rows: Point[][]) {
  const pos: number[] = [], uv: number[] = [], indices: number[] = [];
  const n = rows[0].length, last = rows.length - 1;
  for (const [i, row] of rows.entries()) for (const [j, p] of row.entries()) {
    pos.push(...p); uv.push(j / n, i / last);
    if (i) {
      const a = (i - 1) * n + j, b = (i - 1) * n + (j + 1) % n;
      indices.push(a, b, a + n, b, b + n, a + n);
    }
  }
  for (const end of [0, last]) {
    const k = pos.length / 3;
    for (const p of rows[end]) { pos.push(...p); uv.push(p[0] * .5 + .5, p[1] * .4); }
    for (let i = 1; i < n - 1; i++) {
      if (end) indices.push(k, k + i, k + i + 1);
      else indices.push(k, k + i + 1, k + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices); g.computeVertexNormals();
  return g;
}

/** Low fastback, four-door saloon and short-nose delivery van. */
export function carBody(kind: 0 | 1 | 2): THREE.BufferGeometry {
  const coupe = kind === 0, van = kind === 2;
  const end = [2.17, 2.27, 2.31][kind], width = [.90, .89, .93][kind], sill = [.84, .92, 1.01][kind];
  const axles = [[-1.31, 1.34], [-1.39, 1.38], [-1.51, 1.49]][kind];
  const parts: THREE.BufferGeometry[] = [];
  let wheel: number | null = null;
  function put(k: number, g: THREE.BufferGeometry) {
    const pivot = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2);
    if (wheel !== null) for (let i = 0; i < pivot.count; i++) pivot.setXY(i, radius, wheel);
    g.setAttribute('aWheel', pivot);
    g.setAttribute('aK', new THREE.Uint8BufferAttribute(new Uint8Array(g.attributes.position.count).fill(k), 1));
    parts.push(g);
  }
  function box(k: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    put(k, new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  }
  function bar(k: number, a: Point, b: Point, w: number, d = w) {
    const start = new THREE.Vector3(...a), finish = new THREE.Vector3(...b);
    const g = new THREE.BoxGeometry(w, start.distanceTo(finish), d);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), finish.sub(start).normalize()));
    put(k, g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
  }

  // Sample a semicircle over each tyre. The sheet metal wraps out at the arches
  // and tucks under at the rocker. The waist rises gently towards the tail.
  const radius = van ? .35 : .324, arch = radius + .049;
  const sections: [number, number][] = [[-end,.23], [-end + .15,.185], [0,.18], [end - .16,.185], [end,.23]];
  for (const z of axles) {
    sections.push([z - arch - .036,.18], [z + arch + .036,.18]);
    for (let i = 0; i <= 10; i++) {
      const angle = Math.PI * i / 10;
      sections.push([z + arch * Math.cos(angle), radius + arch * Math.sin(angle)]);
    }
  }
  const half = (z: number) => width - .067 * (z / end) ** 8 + (van ? 0 : .024 * Math.exp(-(((Math.abs(z) - 1.36) / .45) ** 2)));
  const waist = (z: number) => sill - .026 * z - (van ? 0 : .05 * (z / end) ** 8);
  put(paint, shell(sections.sort((a, b) => a[0] - b[0]).map(([z, low]) => {
    const w = half(z), h = waist(z);
    const side: Point[] = [[w - .055, low, z], [w - .016, low + .03, z], [w, h - .072, z],
      [w - .012, h - .017, z], [w - .062, h + .022, z], [w - .185, h + .034, z]];
    return [...side, ...side.slice().reverse().map(([x,y,z]): Point => [-x,y,z])];
  })));
  box(trim, 0, .247, 0, 1.39, .15, end * 2 - .24);

  // Cabin corners follow the rake of the windscreen and rear glass. Van cargo
  // panels are separate from the cab so its side windows stop behind the driver.
  const roof = [1.305,1.445,2.105][kind], top = van ? .804 : .653, belt = width - .104;
  const back = [-1.56,-1.58,-2.24][kind], c = [-.55,-.96,-2.18][kind];
  const front = [1.01,1.28,1.78][kind], a = [.286,.535,1.19][kind], b = van ? .30 : -.24;
  const low = sill - .035;
  const cabin = (z: number, upper: number): Point[] => [
    [belt,low,z], [top,roof,upper], [top-.055,roof+.028,upper], [-top+.055,roof+.028,upper], [-top,roof,upper], [-belt,low,z],
  ];
  put(glass, shell([cabin(van ? b : back, van ? b : c), cabin(front, a)]));
  if (van) put(paint, shell([cabin(back,c), cabin(b,b)]));
  const cap = (z: number, y: number): Point[] => [[top+.016,y,z],[top-.024,y+.053,z],[0,y+.086,z],[-top+.024,y+.053,z],[-top-.016,y,z]];
  put(paint, shell([cap(c-.012,roof-.038), cap((a+c)*.5,roof-.009), cap(a+.012,roof-.038)]));

  for (const s of [-1,1]) {
    for (const [base, upper, breadth] of [[front,a,.069],[back,c,van ? .093 : .128],[b,b,.087]]) {
      bar(base === b ? trim : paint, [s*belt,low,base], [s*top,roof,upper], .062, breadth);
    }
    if (!coupe && !van) bar(trim,[s*belt,low,-1.075],[s*top,roof,-.82],.044);
    bar(alloy,[s*(belt+.002),waist(back)+.036,back],[s*(belt+.002),waist(front)+.036,front],.021);
    bar(trim,[s*(belt-.025),sill+.046,front-.176],[s*(width+.076),sill+.12,front-.24],.045);
    box(paint,s*(width+.054),sill+.131,front-.24,.168,.104,.124);
    box(glass,s*(width+.054),sill+.135,front-.304,.128,.076,.009);
    const length = axles[1]-axles[0]-2*arch-.1;
    box(dust,s*(width-.018),.245,0,.029,.083,length);
    box(van ? trim : alloy,s*(width-.012),.289,0,.025,.024,length);
    for (const z of (coupe ? [-.544] : van ? [.30,-.93] : [-.24,-.882])) {
      bar(trim,[s*(half(z)-.009),.315,z],[s*half(z),waist(z)-.051,z],.011);
      box(van ? trim : alloy,s*(half(z)+.006),waist(z)-.12,z+.126,.035,.037,.174);
    }
    if (van) {
      bar(dust,[s*(belt+.004),low,-.92],[s*(top+.004),roof,-.92],.018);
      box(trim,s*(width+.004),.588,0,.025,.076,1.98);
    }
    // Five-spoke wheels. Concentric open shells form the tread and rolled sidewall.
    for (const z of axles) {
      wheel = z;
      const outer = width+.012;
      const drum = (k: number, x: number, r: number, r0: number, d: number, open = true) =>
        put(k, new THREE.CylinderGeometry(r, r0, d, 16, 1, open).rotateZ(-s*Math.PI/2).translate(s*x,radius,z));
      drum(tyre,outer-.109,radius,radius,.16);
      drum(tyre,outer-.014,radius*.92,radius,.03);
      drum(tyre,outer+.001,radius*.64,radius*.92,.003);
      drum(alloy,outer+.005,radius*.55,radius*.64,.006);
      drum(trim,outer-.006,radius*.56,radius*.56,.018,false);
      for (let i = 0; i < 5; i++) {
        const angle = i*Math.PI*.4;
        put(alloy, new THREE.BoxGeometry(.016,radius*.52,.044).rotateX(angle).translate(s*(outer+.012),radius+radius*.32*Math.cos(angle),z+radius*.32*Math.sin(angle)));
      }
      put(alloy,new THREE.CylinderGeometry(.053,.062,.027,8).rotateZ(-s*Math.PI/2).translate(s*(outer+.016),radius,z));
      wheel = null;
    }
  }
  const y = sill-.244;
  box(trim,0,y,end+.012,1.524,.214,.04);
  for (let i=0; i<4; i++) box(alloy,0,y-.073+.046*i,end+.035,.788,.012,.012);
  for (const s of [-1,1]) {
    if (coupe) {
      for (const x of [.502,.681]) for (const [k,r,d] of [[alloy,.086,.033],[head,.072,.047]])
        put(k,new THREE.CylinderGeometry(r,r,.021,12).rotateX(Math.PI/2).translate(s*x,y,end+d));
    } else box(head,s*.573,y,end+.04,.318,.131,.039);
    box(amber,s*.697,y-.158,end+.022,.13,.058,.034);
    box(tail,s*.619,sill-.13,-end-.014,van ? .158 : .365,van ? .388 : .135,.047);
    box(amber,s*.735,sill-.13,-end-.018,.088,.116,.051);
    box(trim,0,.357,s*(end+.006),1.642,.133,.102);
    box(van ? dust : alloy,0,.396,s*(end+.062),1.574,.029,.017);
    box(plate,0,.49,s*(end+.023),.376,.124,.013);
  }
  if (van) {
    bar(trim,[0,sill,-2.24],[0,roof,-2.19],.023);
    for (const s of [-1,1]) put(glass, new THREE.BoxGeometry(.657,.526,.026).rotateX(.053).translate(s*.403,1.61,-2.211));
  } else if (coupe) box(paint,0,sill+.054,-end+.106,1.56,.055,.168);
  return mergeGeometries(parts)!;
}
