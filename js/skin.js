/* skin.js - projects the painted elevations back onto the machine model.

   The model was rendered flat from the front, the back and both ends, each
   render was painted photorealistically (Gemini), and here every fragment
   looks itself up in the painting it was drawn into. A depth map of the
   model from the same four directions says whether that fragment was really
   visible in the painting; hidden faces get the plain paint colour. */

import * as THREE from 'three';

const VIEWS = {                       /* centre x (or z), half width, y0, height */
  front: [0, 3.9, -.08, 4.3875], back: [0, 3.9, -.08, 4.3875], xn: [0, 1, 0, 2.25], xp: [0, 1, 0, 2.25]
};

export function depthMaps(renderer, geos) {
  const scene = new THREE.Scene(), out = {};
  const mat = a => new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    vertexShader: 'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 p; void main(){gl_FragColor=vec4(${a},0.,0.,1.);}` });
  const mz = mat('p.z'), mx = mat('p.x');
  const ms = geos.map(g => { const m = new THREE.Mesh(g, mz); scene.add(m); return m; });
  const old = renderer.getRenderTarget(), cc = new THREE.Color(); renderer.getClearColor(cc); const ca = renderer.getClearAlpha();
  for (const [k, [, hw, y0, h]] of Object.entries(VIEWS)) {
    const ends = k[0] === 'x', neg = k === 'back' || k === 'xn';
    const rt = new THREE.WebGLRenderTarget(ends ? 512 : 1536, ends ? 576 : 864, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const cam = new THREE.OrthographicCamera(-hw, hw, h / 2, -h / 2, .1, 40), cy = y0 + h / 2;
    cam.position.set(ends ? (neg ? -20 : 20) : 0, cy, ends ? 0 : (neg ? -20 : 20)); cam.lookAt(0, cy, 0);
    ms.forEach(m => { m.material = ends ? mx : mz; });
    renderer.setRenderTarget(rt); renderer.setClearColor(new THREE.Color(neg ? 1 : 0, 0, 0), 1); renderer.clear(); renderer.render(scene, cam);
    out[k] = rt.texture;
  }
  renderer.setRenderTarget(old); renderer.setClearColor(cc, ca);
  return out;
}

const GLSL = `
uniform sampler2D sF,sB,sE,dF,dB,dN,dP; varying vec3 vP,vN,vC;
vec3 lin(vec3 c){return c;}
vec4 pick(sampler2D t, vec2 uv, float seen){
  vec3 c=texture2D(t,uv).rgb;                               /* sRGB textures arrive linear */
  float bg=smoothstep(.055,.02,distance(c,vec3(.835,.828,.80)));  /* backdrop leaking at an outline */
  return vec4(c,seen*(1.-bg));
}
float vis(sampler2D d, vec2 uv, float v, float s){
  vec2 e=vec2(.0009); float a=0.;
  a+=step(s*(texture2D(d,uv+e).r-v),.035); a+=step(s*(texture2D(d,uv-e).r-v),.035);
  a+=step(s*(texture2D(d,uv+vec2(e.x,-e.y)).r-v),.035); a+=step(s*(texture2D(d,uv+vec2(-e.x,e.y)).r-v),.035);
  return smoothstep(.2,.7,a*.25);
}
vec3 skin(){
  vec3 n=normalize(vN); float y=(vP.y+.08)/4.3875; vec4 s; vec3 col=vC;
  float wz=smoothstep(.12,.4,abs(n.z)), wx=smoothstep(.55,.85,abs(n.x));
  if(vP.y<2.25){ vec2 u;
    if(n.x<0.){u=vec2((vP.z+1.)*.5,vP.y/2.25); s=pick(sE,vec2(u.x*.5,u.y),vis(dN,u,vP.x,-1.));}
    else{u=vec2((1.-vP.z)*.5,vP.y/2.25); s=pick(sE,vec2(.5+u.x*.5,u.y),vis(dP,u,vP.x,1.));}
    col=mix(col,s.rgb,s.a*wx);
  }
  if(n.z>0.){vec2 u=vec2((vP.x+3.9)/7.8,y); s=pick(sF,u,vis(dF,u,vP.z,1.));}
  else{vec2 u=vec2((3.9-vP.x)/7.8,y); s=pick(sB,u,vis(dB,u,vP.z,-1.));}
  return mix(col,s.rgb,s.a*wz);
}`;

export function skinMaterial(tex, depth, o = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: .5, metalness: 0, ...o });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { sF: { value: tex.front }, sB: { value: tex.back }, sE: { value: tex.ends },
      dF: { value: depth.front }, dB: { value: depth.back }, dN: { value: depth.xn }, dP: { value: depth.xp } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aP,aN,aC; varying vec3 vP,vN,vC;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=aP;vN=aN;vC=aC;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL)
      .replace('#include <map_fragment>', 'diffuseColor.rgb*=skin();');
  };
  m.customProgramCacheKey = () => 'skin';
  return m;
}
