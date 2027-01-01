/* cut.js - lets any solid in the scene be cut open by a plane.

   Three.js can throw away the half in front of a plane, but then you look
   into an empty shell. This file adds the cut face itself. */

import * as THREE from 'three';

export class Cut {                                  /* a plane that keeps n.p + c >= 0 */
  constructor() { this.plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 99); this.u = { value: new THREE.Vector4(0, 0, -1, 99) }; }
  set(n, c) { this.plane.normal.copy(n); this.plane.constant = c; this.u.value.set(n.x, n.y, n.z, c); }
  z(z) { this.set(new THREE.Vector3(0, 0, -1), z); }
}

/* For the moulded part, whose walls are known exactly: a back face seen through the
   cut is moved onto the plane and coloured by what the solver knows about that depth. */
export function inject(sh, u, body, extra = '') {
  Object.assign(sh.uniforms, u);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 cW,cL,cC;')
    .replace('#include <project_vertex>', '#include <project_vertex>\ncW=(modelMatrix*vec4(transformed,1.)).xyz; cL=transformed; cC=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 cW,cL,cC; uniform mat4 projectionMatrix; uniform vec4 uPl; uniform float uLvl,uDir,uNat; uniform vec3 uCap;
    float rnd(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }\n` + extra)
    .replace('#include <dithering_fragment>', `#include <dithering_fragment>
    gl_FragDepth=gl_FragCoord.z;
    if(!gl_FrontFacing){ vec3 rd=cW-cameraPosition; float t=-(uPl.w+dot(uPl.xyz,cameraPosition))/dot(uPl.xyz,rd);
      bool onCut=t>0.&&t<1.; vec3 P=cameraPosition+rd*t, L=cC+(cL-cC)*t, cap=uCap;
      if(onCut){ ${body} gl_FragColor=vec4(cap,1.); if(uNat<.5){ P-=normalize(rd)*uLvl*.0005; vec4 c=projectionMatrix*viewMatrix*vec4(P,1.); gl_FragDepth=c.z/c.w*.5+.5; } } }`);
}

/* Everything else is cut by counting. Looking through the plane, each surface of a
   solid that is entered or left behind it is counted in the stencil buffer; where
   more backs than fronts remain, the plane is inside the material, and that is
   exactly where a cut face is drawn. This is right for hollow, nested and
   overlapping solids alike. Solids that share a material are counted together. */
export function cutTwin(mat, cut) {
  const t = mat.clone(), base = mat.onBeforeCompile, key = mat.customProgramCacheKey(); t.clippingPlanes = [cut.plane]; t.clipShadows = true; if (mat.color) t.color = mat.color;
  t.onBeforeCompile = base; t.customProgramCacheKey = () => key; return t;
}
const FACE = {
  metal: `float a=(p.y+uDir*p.x*.25); float r=rnd(vec2(floor(p.x*7.+p.y*3.),floor(a*900.))), r2=rnd(vec2(floor(p.x*2.),floor(a*260.)));
    float fine=clamp(1.-fwidth(p.y)*700.,0.,1.), sh=.5+.5*sin(p.y*2.3+p.x*1.1+(cameraPosition.x+cameraPosition.y)*1.3+uDir);
    c*=.84+.15*sh+(r-.5)*.09*fine+(r2-.5)*.05;`,
  flat: '',
  bore: `float g=smoothstep(1.25,.55,p.x); vec2 q=floor(p/.011); c=mix(mix(pel*.82,min(pel*1.06+.02,vec3(1.)),rnd(q)),vec3(1.,.52,.13),g);`
};
export const PLASTIC = { value: new THREE.Color(.95, .93, .87) };      /* colour of the pellets where the throat and the barrel are cut */
let nth = 0;
function faceMat(o) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { c0: { value: new THREE.Color(o.cap ?? 0xc4c9ce).convertLinearToSRGB() }, uDir: { value: nth++ % 2 ? 1 : -1 }, uO: { value: new THREE.Vector2() }, pel: PLASTIC },
    vertexShader: 'uniform vec2 uO; varying vec2 p; void main(){ p=position.xy+uO; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 c0, pel; uniform float uDir; varying vec2 p; float rnd(vec2 v){ return fract(sin(dot(v,vec2(12.9898,78.233)))*43758.5453); } void main(){ vec3 c=c0; ${FACE[o.mode || 'metal']} gl_FragColor=vec4(c,1.); }`,
    stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ZeroStencilOp, stencilZFail: THREE.ZeroStencilOp, stencilZPass: THREE.ZeroStencilOp, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -8 * (o.lvl || 0) });
}
const count = (cut, side, op) => new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false, depthTest: false, clippingPlanes: [cut.plane], stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op });
export const CAP_LAYER = 1;                         /* not drawn in the floor's mirror image */
export class Faces {
  constructor(cut, parent) { this.cut = cut; this.parent = parent; this.back = count(cut, THREE.BackSide, THREE.IncrementWrapStencilOp); this.front = count(cut, THREE.FrontSide, THREE.DecrementWrapStencilOp); this.mats = new Map(); this.list = []; this.z = 0; }
  /* items: [mesh, key, options]; box: extent of the quads [x0, x1, y0, y1]; off: origin of the texture */
  show(items, box, off) {
    this.hide(); const groups = new Map(); for (const [m, k, o] of items) { if (!groups.has(k)) groups.set(k, { o, l: [] }); groups.get(k).l.push(m); }
    let i = 0; const g = new THREE.PlaneGeometry(box[1] - box[0], box[3] - box[2]); g.translate((box[0] + box[1]) / 2, (box[2] + box[3]) / 2, 0);
    for (const [k, { o, l }] of groups) {
      const ro = 10 + (o.lvl || 0) * 2 + (i++) * .012; if (!this.mats.has(k)) this.mats.set(k, faceMat(o));
      for (const m of l) for (const mt of [this.back, this.front]) { const q = new THREE.Mesh(m.geometry, mt); q.renderOrder = ro; q.layers.set(CAP_LAYER); q.raycast = () => {}; m.add(q); this.list.push(q); }
      const f = new THREE.Mesh(g, this.mats.get(k)); if (off) f.material.uniforms.uO.value.set(off.x, off.y); f.renderOrder = ro + .006; f.layers.set(CAP_LAYER); f.raycast = () => {}; f.position.z = this.z; f.isFace = true; this.parent.add(f); this.list.push(f);
    }
  }
  at(z) { this.z = z; for (const q of this.list) if (q.isFace) q.position.z = z; }
  hide() { for (const q of this.list) q.parent && q.parent.remove(q); this.list = []; }
  dispose() { this.hide(); this.mats.forEach(m => m.dispose()); this.back.dispose(); this.front.dispose(); }
}
