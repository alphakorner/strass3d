import * as THREE from '/home/user/tool3/node_modules/three/build/three.module.js';
import fs from 'fs';
const orbit = new THREE.CatmullRomCurve3([[2.36,430,290],[1.75,300,190],[1.0,235,135],[0.2,215,120],[-0.7,240,140],[-1.6,330,220],[-2.5,560,430]].map(p=>new THREE.Vector3(...p)));
const aim = new THREE.CatmullRomCurve3([[25,40,10],[20,55,0],[25,50,5],[40,40,0],[35,35,-5],[20,25,-20],[40,0,-60]].map(p=>new THREE.Vector3(...p)));
const INTRO = new THREE.Vector3(2.36,820,560);
const all4 = JSON.parse(fs.readFileSync('/home/user/render/all4.json'));
const ks = {}; for (const j of all4) if (j.name.startsWith('p/i')) ks[j.name.slice(2)] = j.k;
const out = {};
const cam = new THREE.PerspectiveCamera(60,1,1,1e5);
const P=new THREE.Vector3(),L=new THREE.Vector3(),O2=new THREE.Vector3();
function f(p,k){O2.copy(orbit.getPoint(p));aim.getPoint(p,L);O2.lerpVectors(INTRO,O2,k);P.set(Math.cos(O2.x)*O2.y,O2.z,Math.sin(O2.x)*O2.y);cam.position.copy(P);cam.lookAt(L);cam.updateMatrixWorld();return {pos:P.toArray(),m:cam.matrixWorld.elements.slice()};}
for (const n in ks) out[n]=f(0,ks[n]);
for (let j=0;j<575;j++) out['s'+String(j).padStart(3,'0')]=f(j/574,1);
fs.writeFileSync('cams.json',JSON.stringify(out));
console.log(Object.keys(out).length, out.s000.pos, out.i000.pos);
