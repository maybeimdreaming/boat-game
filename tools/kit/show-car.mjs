// Original fastback. Front at -Z, model units in metres.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function car() {
  const model = new T.Group(), batches = new Map(), pi = Math.PI;
  function finish(name, color, metalness, roughness) {
    const m = new T.MeshStandardMaterial({ color, metalness, roughness, side: T.DoubleSide });
    m.name = name;
    batches.set(m, []);
    return m;
  }
  const paint = finish('paint', 0xb32f19, .56, .24), chrome = finish('alloy', 0xcfd9de, .86, .21);
  const dark = finish('graphite', 0x15181b, .35, .46), rubber = finish('rubber', 0x242327, 0, .84);
  const glass = finish('smoke', 0x173543, .57, .10), lens = finish('lens', 0xffefd4, .16, .18);
  const brake = finish('ruby', 0xb1100c, .23, .18), amber = finish('amber', 0xff8613, .16, .19);
  const add = (m,g,x=0,y=0,z=0) => batches.get(m).push(g.translate(x,y,z));
  const box = (m,x,y,z,w,h,d,r=0) => add(m,r ? new RoundedBoxGeometry(w,h,d,1,r) : new T.BoxGeometry(w,h,d),x,y,z);
  const line = (m,r,points) => add(m,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v))),Math.max(2,points.length*2),r,5));
  // Longitudinal stations with a continuous shoulder line and raised wheel openings.
  const wheels = [-1.37,1.34];
  const bell = x => Math.exp(-x*x);
  const width = z => .884+.042*bell((z-1.35)/.62)+.029*bell((z+1.38)/.48)-.095*(z/2.2)**8;
  const arch = z => {
    const d = Math.min(...wheels.map(a=>Math.abs(z-a)));
    return d < .392 ? .349+Math.sqrt(.392**2-d*d) : .185;
  };
  const shoulder = z => .834+.042*z+.086*bell((z+1.38)/.52)+.045*bell((z-1.42)/.51);
  function loft(m, rows) {
    const p=[], uv=[], indices=[], n=rows[0].length;
    for (const [i,row] of rows.entries()) for(const [j,v] of row.entries()) {
      p.push(...v); uv.push(j/n,i/(rows.length-1));
      if(i) {
        const a=(i-1)*n+j, b=(i-1)*n+(j+1)%n;
        indices.push(a,b,a+n,b,b+n,a+n);
      }
    }
    for(let j=1;j<n-1;j++) {
      const end=(rows.length-1)*n;
      indices.push(0,j+1,j,end,end+j,end+j+1);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(indices); g.computeVertexNormals(); add(m,g);
  }
  const zs = Array.from({length:45},(_,i)=>i*.1-2.2);
  for(const a of wheels) for(let i=0;i<=20;i++) zs.push(a+.3919*Math.cos(i*pi/20));
  loft(paint,zs.sort((a,b)=>a-b).map(z=>{
    const w=width(z),h=shoulder(z),b=arch(z), f=(h-b);
    const side=[[.68,b],[.94,b],[.983,b+.12*f],[1,b+.68*f],[1,h-.025],[.97,h+.004],[.89,h+.025],[.72,h+.017],[.59,h+.009]];
    return [...side,...side.slice().reverse().map(([x,y])=>[-x,y])].map(([x,y])=>[x*w,y,z]);
  }));
  box(dark,0,.205,0,1.29,.095,4.15,.04);
  // Wraparound glazing with narrow A pillars, broad sail panels and a floating roof edge.
  const canopy=[[-1.05,.779,.72],[-.96,.875,.711],[-.35,1.249,.60],[-.22,1.282,.59],[.36,1.298,.59],[.63,1.26,.607],[1.46,.945,.734],[1.54,.89,.75]];
  loft(glass,canopy.map(([z,y,w])=>[[-.752,.794,z],[.752,.794,z],[w,y-.029,z],[w*.92,y,z],[0,y+.025,z],[-w*.92,y,z],[-w,y-.029,z]]));
  loft(paint,canopy.slice(2,6).map(([z,y,w])=>[[-w-.018,y-.031,z],[w+.018,y-.031,z],[w+.017,y+.002,z],[w*.91,y+.031,z],[0,y+.058,z],[-w*.91,y+.031,z],[-w-.017,y+.002,z]]));
  for(const s of [-1,1]) {
    line(chrome,.014,canopy.map(([z,y,w])=>[s*.756,shoulder(z)+.032,z]));
    line(paint,.028,canopy.slice(0,4).map(([z,y,w])=>[s*w,y-.012,z]));
    line(paint,.044,canopy.slice(5).map(([z,y,w])=>[s*w,y-.012,z]));
    line(dark,.029,[[s*.752,.838,.39],[s*.60,1.279,.39]]);
    line(chrome,.012,[[s*.77,.846,-.81],[s*.62,1.242,-.32],[s*.618,1.264,.34],[s*.64,1.222,.66],[s*.752,.934,1.34]]);
    box(chrome,s*.865,.241,0,.042,.043,1.84);
    box(chrome,s*.899,.714,.32,.034,.032,.173,.013);
    line(chrome,.017,[[s*.758,.844,-.68],[s*.935,.944,-.67]]);
    box(paint,s*.953,.959,-.674,.162,.092,.10,.042);
    box(glass,s*.953,.96,-.622,.13,.066,.01);
    for(const z of wheels) {
      const lip=Array.from({length:17},(_,i)=>{
        const t=pi*i/16, q=z+.392*Math.cos(t);
        return [s*(width(q)*.979),.354+.393*Math.sin(t),q];
      });
      line(paint,.021,lip);
      const ring=(m,x,r,t)=>add(m,new T.TorusGeometry(r,t,8,32).rotateY(pi/2),s*x,.345,z);
      const disc=(m,x,r,d)=>add(m,new T.CylinderGeometry(r,r,d,28).rotateZ(pi/2),s*x,.345,z);
      disc(rubber,.776,.343,.156);
      ring(rubber,.852,.278,.067);
      ring(rubber,.706,.278,.067);
      disc(dark,.882,.232,.038);
      ring(chrome,.913,.218,.015);
      ring(chrome,.917,.191,.005);
      for(let i=0;i<5;i++){
        const a=i*2*pi/5;
        add(chrome,new T.BoxGeometry(.023,.164,.046).rotateX(a),s*.909,.345+.121*Math.cos(a),z+.121*Math.sin(a));
      }
      disc(chrome,.921,.067,.026);
      disc(paint,.937,.037,.009);
    }
  }
  box(dark,0,.542,-2.193,1.52,.237,.049,.024);
  for(let i=0;i<6;i++) box(chrome,0,.468+i*.029,-2.222,.78,.008,.008);
  for(const s of [-1,1]){
    for(const x of [.512,.692]) {
      for(const [m,r,z] of [[chrome,.087,-2.225],[lens,.073,-2.237]])
        add(m,new T.CylinderGeometry(r,r,.021,20).rotateX(pi/2),x*s,.548,z);
    }
    box(amber,s*.615,.263,-2.204,.19,.048,.042,.013);
    box(dark,s*.5,.702,2.198,.52,.143,.048,.023);
    box(brake,s*.457,.705,2.223,.392,.10,.024,.012);
    box(amber,s*.699,.705,2.223,.075,.10,.024,.012);
    add(chrome,new T.CylinderGeometry(.046,.046,.25,16,1,true).rotateX(pi/2),s*.552,.135,2.124);
  }
  for(const s of [-1,1]) box(chrome,0,.366,s*2.199,1.673,.083,.102,.035);
  // Recessed cowl vents and the creases framing the bonnet.
  for(const s of [-1,1]) {
    const seam = Array.from({length:12},(_,i)=>{
      const z=-2.16+i*.102;
      return [s*width(z)*.593,shoulder(z)+.010,z];
    });
    line(dark,.003,seam);
    for(let i=0;i<6;i++) {
      const z=-1.235+i*.026;
      box(dark,s*.25,shoulder(z)+.009,z,.317,.007,.012);
    }
    // Door shut line follows the tumblehome down to the rocker.
    for(const end of [-.826,.565]){
      const pts=[[.215,.955],[.343,.976],[.588,1],[.718,1],[shoulder(end)-.025,1],[shoulder(end)+.006,.965],[shoulder(end)+.025,.89]];
      line(dark,.0036,pts.map(([y,w])=>[s*width(end)*w,y,end]));
    }
    box(dark,s*.665,.371,2.212,.069,.123,.071,.021);
  }
  line(paint,.026,[[-.758,.973,2.127],[-.5,.990,2.136],[0,.995,2.136],[.5,.990,2.136],[.758,.973,2.127]]);
  box(paint,0,.960,2.118,1.355,.055,.071,.018);
  box(lens,0,.531,2.211,.355,.111,.023);
  box(chrome,0,.48,-2.234,.078,.077,.019);
  for(const [m,parts] of batches) {
    const g=mergeVertices(mergeGeometries(parts.map(p=>p.index?p.toNonIndexed():p)));
    const mesh=new T.Mesh(g,m);
    mesh.name=m.name; model.add(mesh);
  }
  return model;
}
