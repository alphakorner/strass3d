// node ring.mjs raw.glb out.glb texsize ratio : dalle lointaine simplifiée, textures JPEG réduites
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { weld, simplify, prune, dedup } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
const [src, out, size, ratio] = process.argv.slice(2);
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: +ratio, error: 0.004, lockBorder: true }));
for (const t of doc.getRoot().listTextures()) {
  t.setImage(await sharp(Buffer.from(t.getImage()), { limitInputPixels: false }).resize(+size, +size, { kernel: "lanczos3" }).jpeg({ quality: 88, mozjpeg: true }).toBuffer());
  t.setMimeType("image/jpeg");
}
await doc.transform(dedup(), prune());
await io.write(out, doc);
let tri = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tri += p.getIndices().getCount() / 3;
console.log(out, tri);
