// Rendu hors ligne du vol Strass Go : toutes les dalles en HD + horizon (OSM) + relief lointain.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const O = new THREE.Vector3(15261.21, 143.0, -20481.8);
const rev = await (await fetch("rev.json")).json();
const U = (u) => rev[u] || u;
const log = (...a) => { console.log(...a); document.title = a.join(" "); };

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("c"), antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
const ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
const HZ = new THREE.Color("#cfdbe6");
scene.fog = new THREE.FogExp2(HZ, 0.0003); // brume : la ville se fond doucement au loin
const camera = new THREE.PerspectiveCamera(48, 1, 1, 80000);

// Ciel
const SUN = new THREE.Vector3(-0.5, 0.45, -0.74).normalize();
scene.add(new THREE.Mesh(new THREE.SphereGeometry(60000, 64, 32), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color("#2f7bdc") }, mid: { value: new THREE.Color("#a2c9ef") }, bot: { value: HZ }, sun: { value: SUN } },
  vertexShader: "varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `uniform vec3 top,mid,bot,sun;varying vec3 p;void main(){
    float h=clamp(p.y*1.4,0.,1.);vec3 c=mix(bot,mid,smoothstep(0.,.32,h));c=mix(c,top,smoothstep(.22,1.,h));
    float s=max(dot(p,sun),0.);c+=vec3(1.,.88,.65)*(pow(s,900.)*3.+pow(s,30.)*.3+pow(s,5.)*.1);gl_FragColor=vec4(c,1.);}`,
})));

// Relief lointain : Vosges à l'ouest, Forêt-Noire à l'est (silhouettes dans la brume)
{
  const n = 1440, D = 30000, pos = [], hs = [];
  const noise = (a) => Math.sin(a * 23.1) * 0.35 + Math.sin(a * 57.7 + 1.3) * 0.2 + Math.sin(a * 131.0 + 2.1) * 0.1 + Math.sin(a * 7.3 + 0.4) * 0.35;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
    // a = 0 : est ; a = π : ouest ; z<0 : nord
    const west = Math.exp(-Math.pow((Math.abs(((a - Math.PI) + Math.PI * 3) % (Math.PI * 2) - Math.PI)) / 0.7, 2));
    const east = Math.exp(-Math.pow(Math.atan2(Math.sin(a - 0.15), Math.cos(a - 0.15)) / 0.75, 2));
    let h = 60 + west * 1000 + east * 820; h *= 1 + 0.22 * noise(a); h = Math.max(30, h);
    const d = D * (1 - 0.12 * east);
    pos.push(x * d, -40, z * d, x * d, h, z * d); hs.push(0, h);
  }
  const idx = []; for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("h", new THREE.Float32BufferAttribute(hs, 1)); g.setIndex(idx);
  scene.add(new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false, uniforms: { hz: { value: HZ }, ink: { value: new THREE.Color("#8796ab") } },
    vertexShader: "attribute float h;varying float vh;void main(){vh=h;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "uniform vec3 hz,ink;varying float vh;void main(){float k=smoothstep(0.,900.,vh);gl_FragColor=vec4(mix(hz,ink,.5*pow(k,.7)),1.);}",
  })));
}

// Sol : plan d'occupation des sols (OSM) sur 14 km, prolongé par la plaine
const tl = new THREE.TextureLoader();
const groundTex = await tl.loadAsync("/site/hz/ground.jpg");
groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.anisotropy = ANISO;
const plain = new THREE.Mesh(new THREE.PlaneGeometry(120000, 120000), new THREE.MeshBasicMaterial({ color: new THREE.Color("#9ea886") }));
plain.rotation.x = -Math.PI / 2; plain.position.y = -25; scene.add(plain);
const groundM = new THREE.MeshBasicMaterial({ map: groundTex, color: new THREE.Color(0.92, 0.92, 0.9) });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000), groundM);
ground.rotation.x = -Math.PI / 2; ground.position.y = -3; scene.add(ground);

// Bâtiments OSM extrudés autour du photomaillage
{
  const buf = await (await fetch("/site/hz/bld.bin")).arrayBuffer();
  const dv = new DataView(buf), nv = dv.getUint32(0, true), ni = dv.getUint32(4, true);
  let o = 8; const pos = new Float32Array(buf, o, nv * 3); o += nv * 12;
  const c8 = new Uint8Array(buf, o, nv * 3); o += nv * 3; o = (o + 3) & ~3;
  const idx = new Uint32Array(buf.slice(8 + nv * 15, 8 + nv * 15 + ni * 4));
  const col = new Float32Array(nv * 3); for (let i = 0; i < col.length; i++) col[i] = Math.pow(c8[i] / 255, 2.2);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  log("osm", nv, ni / 3);
}

// Photomaillage
const city = new THREE.Group(); city.position.copy(O).negate(); scene.add(city);
const grade = { sat: { value: 1.12 }, con: { value: 1.06 } };
function makeMat(map) {
  const m = new THREE.MeshBasicMaterial({ map });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, grade);
    s.fragmentShader = "uniform float sat,con;\n" + s.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n{vec3 c=diffuseColor.rgb;float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,sat);c=(c-.18)*con+.18;diffuseColor.rgb=max(c,0.);}");
  };
  return m;
}
// mémoire : une fois la texture envoyée au GPU, on libère la copie côté JS
function freeAfterUpload(t) { t.onUpdate = () => { if (t.image && t.image.close) t.image.close(); if (t.mipmaps) t.mipmaps.length = 0; t.onUpdate = null; }; renderer.initTexture(t); }
const prep = (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; freeAfterUpload(t); return t; };
const ktx2 = new KTX2Loader().setTranscoderPath("/site/basis/").detectSupport(renderer);
const gltf = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
const get = async (u) => { const r = await fetch(U(u)); if (!r.ok) throw new Error(u); return r.arrayBuffer(); };
function unwrap(buf) {
  const v = new DataView(buf); let o = 12, n = 0;
  while (o < buf.byteLength) {
    const len = v.getUint32(o, true), type = v.getUint32(o + 4, true);
    if (type === 0x4e4f534a) n = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, o + 8, len))).buffers[0].byteLength;
    if (type === 0x004e4942) return buf.slice(o + 8, o + 8 + (n || len));
    o += 8 + len;
  }
}
const man = await (await fetch("/site/manifest.json")).json();
let k = 0;
await Promise.all(Array.from({ length: 4 }, async (_, w) => {
  for (let i = w; i < man.tiles.length; i += 4) {
    const t = man.tiles[i];
    const g = await gltf.parseAsync(await get(t.g[0]), "");
    const files = t.u || t.t, texs = [];
    for (const [url, , kk] of files) texs[kk] = await new Promise(async (res, rej) => ktx2.parse(unwrap(await get(url)), res, rej));
    g.scene.traverse((o) => { if (o.isMesh) { const kk = +o.material.name.slice(-1); const tex = texs[kk] ? prep(texs[kk]) : o.material.map && prep(o.material.map); o.material = makeMat(tex); } });
    city.add(g.scene); log("dalle", ++k, "/", man.tiles.length);
  }
}));

// Anneau : ~840 dalles de photomaillage autour (textures 1K puis 512, maillage simplifié) : la vraie ville jusqu'à 1,5 km
{
  const ids = (await (await fetch("/ringids.txt")).text()).split(/\s+/).filter(Boolean);
  const plainLoader = new GLTFLoader();
  let n = 0;
  await Promise.all(Array.from({ length: 6 }, async (_, w) => {
    for (let i = w; i < ids.length; i += 6) {
      const r = await fetch(`/ring/${ids[i]}.glb`); if (!r.ok) continue;
      let g; try { g = await plainLoader.parseAsync(await r.arrayBuffer(), ""); } catch (e) { continue; }
      g.scene.traverse((o) => { if (o.isMesh) { const m = o.material.map; o.material = makeMat(m && prep(m)); } });
      city.add(g.scene); if (++n % 50 === 0) log("anneau", n);
    }
  }));
  log("anneau ok", n);
}

// Trajectoire (identique au site)
const orbit = new THREE.CatmullRomCurve3([
  [2.36, 430, 290], [1.75, 300, 190], [1.0, 235, 135], [0.2, 215, 120], [-0.7, 240, 140], [-1.6, 330, 220], [-2.5, 560, 430],
].map((p) => new THREE.Vector3(...p)));
const aim = new THREE.CatmullRomCurve3([[25, 40, 10], [20, 55, 0], [25, 50, 5], [40, 40, 0], [35, 35, -5], [20, 25, -20], [40, 0, -60]].map((p) => new THREE.Vector3(...p)));
const INTRO = new THREE.Vector3(2.36, 820, 560);
const pose = (o, P) => P.set(Math.cos(o.x) * o.y, o.z, Math.sin(o.x) * o.y);
const P = new THREE.Vector3(), L = new THREE.Vector3(), O2 = new THREE.Vector3(), L0 = new THREE.Vector3();

window.R = {
  size(w, h, ss = 1) { renderer.setSize(Math.round(w * ss), Math.round(h * ss), false); camera.aspect = w / h; camera.fov = w / h < 0.8 ? 62 : 48; camera.updateProjectionMatrix(); },
  // p : position du scroll (0..1) ; k : avancement de l'ouverture (0 = très haut, 1 = trajectoire)
  frame(p, k, q = 0.86) {
    O2.copy(orbit.getPoint(p)); aim.getPoint(p, L);
    O2.lerpVectors(INTRO, O2, k);
    pose(O2, P); camera.position.copy(P); camera.lookAt(L);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/jpeg", q);
  },
};
renderer.render(scene, camera); await new Promise((r) => setTimeout(r, 500));
log("pret");
