import { chromium } from "playwright"; import fs from "fs";
const [,, mode, outDir] = process.argv;
const b = await chromium.launch({ channel: "chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--js-flags=--max-old-space-size=8192"] });
const p = await b.newPage({ viewport: { width: 400, height: 400 } });
p.on("pageerror", (e) => console.log("pageerror:", e.message));
p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log(m.type(), m.text().slice(0, 200)); });
await p.goto("http://127.0.0.1:8766/render/r.html");
const t0 = Date.now();
for (;;) { await p.waitForTimeout(3000); const t = await p.title(); if (t === "pret") break; if ((Date.now() - t0) % 30000 < 3000) console.log(t); }
console.log("charge en", (Date.now() - t0) / 1000, "s");
fs.mkdirSync(outDir, { recursive: true });
const jobs = JSON.parse(fs.readFileSync(mode, "utf8"));
for (const j of jobs) {
  if (fs.existsSync(`${outDir}/${j.name}.jpg`)) continue;
  if ((globalThis.__n = (globalThis.__n || 0) + 1) > 70) break;
  const s = Date.now();
  await p.evaluate(([w, h, ss]) => R.size(w, h, ss), [j.w, j.h, j.ss ?? 1]);
  const d = await p.evaluate(([a, k, q]) => R.frame(a, k, q), [j.p, j.k, j.q ?? 0.9]);
  fs.writeFileSync(`${outDir}/${j.name}.jpg`, Buffer.from(d.split(",")[1], "base64"));
  console.log(j.name, (Date.now() - s) / 1000);
}
await b.close();
