import { chromium, devices } from "playwright";
import fs from "fs";
const NET = process.argv[2] || "4g";
const SLOW = process.argv[3] === "slow";
const b = await chromium.launch();
const ctx = await b.newContext({ ...devices["Pixel 7"] });
const p = await ctx.newPage();
p.on("pageerror", (e) => console.log("pageerror:", e.message));
p.on("console", (m) => { if (m.type() === "error" || m.type()==="warning") console.log("console:", m.text().slice(0, 160)); });
// version site : paquets pk/*.bin servis par le serveur local, donc soumis au bridage réseau
const html = fs.readFileSync("/home/user/site4/index.html", "utf8").replace(/<script>window\.PK=\{[^<]*\}<\/script>/, "");
await p.route("**/index.html", (r) => r.fulfill({ body: html, contentType: "text/html" }));
await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
const cdp = await ctx.newCDPSession(p);
const prof = { "4g": [60, 12e6], "4gplus": [40, 30e6], "wifi": [20, 50e6] }[NET];
await cdp.send("Network.enable");
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: prof[0], downloadThroughput: prof[1] / 8, uploadThroughput: 3e6 / 8 });
const t0 = Date.now();
await p.goto("http://127.0.0.1:8769/index.html", { waitUntil: "commit" });
let first = -1;
for (let i = 0; i < 60 && first < 0; i++) { await p.waitForTimeout(25); if (await p.evaluate(() => !!document.getElementById("fly").dataset.t)) first = Date.now() - t0; }
console.log(NET, "premiere image dessinee (ms):", first);
await p.waitForTimeout(800); await p.screenshot({ path: `/home/user/test/v4_${NET}_t1.jpg`, quality: 80 });
await p.waitForTimeout(3600); await p.screenshot({ path: `/home/user/test/v4_${NET}_hero.jpg`, quality: 80 });
// défilement continu au doigt (molette) sur tout le vol, ~7 s
const H = await p.evaluate(() => document.getElementById("flight").offsetHeight - innerHeight);
const tiers = { hd: 0, md: 0, lo: 0 }; let n = 0;
const steps = 70;
for (let i = 1; i <= steps; i++) {
  await p.evaluate((y) => scrollTo(0, y), (H * i) / steps);
  await p.waitForTimeout(SLOW ? 200 : 100);
  const t = await p.evaluate(() => document.getElementById("fly").dataset.t); tiers[t] = (tiers[t] || 0) + 1; n++;
  if (i === 20 || i === 45) await p.screenshot({ path: `/home/user/test/v4_${NET}_mid${i}.jpg`, quality: 80 });
}
console.log(NET, "pendant le scroll :", JSON.stringify(tiers), "sur", n);
console.log("memoire JS (Mo)", await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : -1));
await b.close();
