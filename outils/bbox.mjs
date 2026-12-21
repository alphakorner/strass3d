// node bbox.mjs dir... : boîte englobante (X, Y CC48 local) de chaque dalle -> /home/user/tiles_bbox.json
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import fs from "fs";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS); const out = {};
for (const dir of process.argv.slice(2)) for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".glb"))) {
  const d = await io.read(`${dir}/${f}`); const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const a = p.getAttribute("POSITION"), x = a.getMin([]), y = a.getMax([]); for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], x[i]); mx[i] = Math.max(mx[i], y[i]); } }
  out[f.slice(0, 6)] = [mn[0], -mx[2], mx[0], -mn[2]]; // X0, Y0, X1, Y1
}
fs.writeFileSync("/home/user/tiles_bbox.json", JSON.stringify(out)); console.log(Object.keys(out).length);
