// Strass Go — vol pré-calculé au-dessus de Strasbourg.
// Chaque image a été calculée à l'avance à partir du photomaillage 3D complet (textures HD, cathédrale en 4K) :
// le navigateur n'a plus qu'à afficher des images. Basse définition d'abord, haute définition ensuite.
(() => {
  const NI = 48, NS = 144, INTRO_MS = 3200;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cv = document.getElementById("fly"), cx = cv.getContext("2d", { alpha: false });
  const flight = document.getElementById("flight"), dim = document.getElementById("dim"), prog = document.getElementById("prog");
  const chapters = [...document.querySelectorAll(".ch")].map((el) => ({ el, a: +el.dataset.a, b: +el.dataset.b, on: false, seen: false }));

  // ---------- images ----------
  const orient = () => (innerWidth / innerHeight < 0.8 ? "p" : "l");
  let O = orient();
  const name = (kind, i) => `${kind}${String(i).padStart(3, "0")}`;
  // Les images arrivent par paquets de 8 (fichiers .glb : en-tête JSON + bloc binaire SGPK).
  // On garde les octets compressés de tout le vol (~50 Mo max), mais on ne décode que les images
  // proches de la position courante : la mémoire reste basse, même sur téléphone.
  const PK = window.PK || {};
  const G = 8, NG = NI / G, SGN = NS / G;
  const blobs = { p: new Map(), l: new Map() };  // "hd/s012" -> Blob AVIF
  const bm = { p: new Map(), l: new Map() };     // "hd/s012" -> image décodée
  const decoding = new Set(), fetched = new Set();
  let queue = [], active = 0;
  const MAX = 4;
  // première image HD seule (préchargée par la page) : affichée tout de suite
  for (const o of ["p", "l"]) {
    const img = new Image(); img.decoding = "async"; img.src = `f/${o}/hd/i000.avif`;
    img.decode().then(() => { if (!bm[o].has("hd/i000")) { img.keep = true; bm[o].set("hd/i000", img); } }, () => {});
  }
  async function load(o, tier, kind, g) {
    const key = `${o}/${tier}/${kind}${String(g).padStart(2, "0")}`;
    if (fetched.has(key)) return; fetched.add(key);
    try {
      // artefact : paquets stockés comme ressources /_blob (.glb) ; site : fichiers pk/*.bin
      const r = await fetch(PK[key] ? `/_blob/${PK[key]}` : `pk/${key}.bin`); if (!r.ok) throw new Error(r.status);
      const buf = await r.arrayBuffer(), v = new DataView(buf);
      const bo = v.getUint32(0, true) === 0x46546c67 ? 20 + v.getUint32(12, true) + 8 : 0; // en-tête glb éventuel
      const n = v.getUint32(bo + 4, true); let off = bo + 8 + n * 4;
      for (let j = 0; j < n; j++) {
        const len = v.getUint32(bo + 8 + j * 4, true);
        blobs[o].set(`${tier}/${name(kind, g * G + j)}`, new Blob([new Uint8Array(buf, off, len)], { type: "image/avif" }));
        off += len;
      }
      upkeep();
    } catch (e) { fetched.delete(key); console.warn("paquet", key, e); }
  }
  function pump() {
    while (active < MAX && queue.length) {
      const j = queue.shift(); active++;
      load(...j).finally(() => { active--; pump(); });
    }
  }
  // ordre : ouverture en BD, tout le vol en BD, puis la HD autour de la position courante
  function plan() {
    const o = O, q = [];
    const cur = Math.floor((pos * (NS - 1)) / G);
    const near = [...Array(SGN).keys()].sort((a, b) => Math.abs(a - cur) - Math.abs(b - cur));
    if (!introDone) for (let g = 0; g < NG; g++) q.push([o, "lo", "i", g]);
    for (const g of near) q.push([o, "lo", "s", g]);
    if (!introDone) for (let g = 0; g < NG; g++) q.push([o, "hd", "i", g]);
    for (const g of near) q.push([o, "hd", "s", g]);
    queue = q.filter(([o2, t, k, g]) => !fetched.has(`${o2}/${t}/${k}${String(g).padStart(2, "0")}`));
    pump();
  }
  // décode autour de la position, libère le reste
  const RH = 5, RL = 16;
  function centre() { return introDone ? ["s", Math.round(pos * (NS - 1)), NS] : ["i", Math.round(introU * (NI - 1)), NI]; }
  function upkeep() {
    const o = O, [kind, c, n] = centre(), B = blobs[o], M = bm[o];
    for (const [k, img] of M) {
      const [t, f] = k.split("/"), kk = f[0], i = +f.slice(1);
      const keep = img.keep || (kk === kind ? Math.abs(i - c) <= (t === "hd" ? RH + 2 : RL + 4) : kk === "s" && i < 4);
      if (!keep) { img.close && img.close(); M.delete(k); }
    }
    const want = [];
    for (let d = 0; d <= RL; d++) for (const i of d ? [c + d, c - d] : [c]) {
      if (i < 0 || i >= n) continue;
      const h = `hd/${name(kind, i)}`, l = `lo/${name(kind, i)}`;
      if (d <= RH && B.has(h)) { if (!M.has(h)) want.push(h); }
      else if (!M.has(h) && B.has(l) && !M.has(l)) want.push(l);
    }
    if (!introDone) for (let i = 0; i < 3; i++) { const l = `lo/${name("s", i)}`; if (B.has(l) && !M.has(l)) want.push(l); }
    for (const k of want) {
      if (decoding.size >= 3) break;
      if (decoding.has(o + k)) continue;
      decoding.add(o + k);
      createImageBitmap(B.get(k)).then((img) => { bm[o].set(k, img); const lo = "lo/" + k.slice(3); if (k[0] === "h" && bm[o].has(lo)) { bm[o].get(lo).close?.(); bm[o].delete(lo); } }, () => {})
        .finally(() => { decoding.delete(o + k); upkeep(); });
    }
  }
  // meilleure image décodée pour (kind, i), en cherchant au plus près
  function best(kind, i, n) {
    const c = bm[O];
    for (let d = 0; d < n; d++) {
      for (const j of d ? [i - d, i + d] : [i]) {
        if (j < 0 || j >= n) continue;
        const h = c.get(`hd/${name(kind, j)}`); if (h) return h;
        const l = c.get(`lo/${name(kind, j)}`); if (l) return l;
      }
      if (d > 3 && kind === "i") return best("s", 0, NS);
    }
    return null;
  }

  // ---------- dessin ----------
  let W = 0, H = 0;
  function resize() {
    const r = Math.min(devicePixelRatio || 1, 2);
    W = cv.width = Math.round(innerWidth * r); H = cv.height = Math.round(innerHeight * r);
    const o = orient(); if (o !== O) { O = o; plan(); }
    onScroll(); dirty = true;
  }
  function cover(img, alpha, zoom) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const s = Math.max(W / iw, H / ih) * zoom;
    const w = iw * s, h = ih * s;
    cx.globalAlpha = alpha; cx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  }
  function draw(kind, f, n, zoom) {
    const a = Math.floor(f), b = Math.min(n - 1, a + 1), t = f - a;
    const A = best(kind, a, n), B = t > 0.01 ? best(kind, b, n) : null;
    if (!A) return false;
    cover(A, 1, zoom);
    if (B && B !== A) cover(B, t, zoom);
    cx.globalAlpha = 1; return true;
  }

  // ---------- défilement ----------
  let target = 0, pos = 0, panelQ = 0, dirty = true;
  function onScroll() {
    const span = Math.max(1, flight.offsetHeight - innerHeight);
    target = Math.min(1, Math.max(0, scrollY / span));
    const docH = document.documentElement.scrollHeight - innerHeight;
    prog.style.transform = `scaleX(${docH > 0 ? scrollY / docH : 0})`;
    // passage au panneau final : la ville s'assombrit, le contenu prend le relais
    panelQ = Math.min(1, Math.max(0, (scrollY - span + innerHeight * 0.15) / (innerHeight * 0.7)));
    dim.style.background = `rgba(8,10,15,${(panelQ * 0.5).toFixed(3)})`;
    document.body.classList.toggle("inpanel", panelQ > 0.2);
    if (scrollY > 8) { document.body.classList.add("moved"); if (!introDone) introDone = true; }
  }
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", resize);

  // ---------- chapitres ----------
  const ease = (x) => 1 - Math.pow(1 - x, 3);
  function chapters_(p) {
    for (const c of chapters) {
      const fi = Math.min(1, Math.max(0, (p - c.a) / 0.05)), fo = Math.min(1, Math.max(0, (c.b - p) / 0.05));
      let o = Math.min(fi, fo);
      if (c.a === 0) o = introDone ? Math.min(introFade, fo) : 0;
      o = o * (1 - panelQ);
      const on = o > 0.01;
      if (on !== c.on) { c.on = on; c.el.classList.toggle("on", on); }
      if (on) { c.el.style.opacity = o.toFixed(3); c.el.style.transform = `translateY(${((1 - ease(o)) * 24).toFixed(1)}px)`; }
      if (on && o > 0.6 && !c.seen) { c.seen = true; count(c.el); }
    }
  }
  function count(el) {
    for (const b of el.querySelectorAll("[data-n]")) {
      const n = +b.dataset.n, s = b.dataset.s || "", t0 = performance.now();
      if (reduce) continue;
      const step = (t) => { const k = ease(Math.min(1, (t - t0) / 1400)); b.textContent = Math.round(n * k).toLocaleString("fr-FR") + s; if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }
  }

  // ---------- ouverture : plongée vers la cathédrale ----------
  let introDone = reduce || scrollY > 8, introStart = 0, introFade = introDone ? 1 : 0;
  const t00 = performance.now();
  function introReady() { let n = 0; for (let i = 0; i < NI; i++) if (blobs[O].has(`lo/${name("i", i)}`) || blobs[O].has(`hd/${name("i", i)}`)) n++; return n; }
  let introU = 0, lastKeep = 0;

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!introDone) {
      // on démarre dès que l'ouverture est chargée, ou au plus tard après 1,2 s
      if (!introStart && (introReady() >= NI || now - t00 > 1200) && best("i", 0, NI)) introStart = now;
      if (introStart) {
        const u = (introU = Math.min(1, (now - introStart) / INTRO_MS));
        draw("i", u * (NI - 1), NI, 1);
        if (u >= 1) introDone = true;
      } else draw("i", 0, NI, 1);
    } else {
      pos += (target - pos) * Math.min(1, dt * 7);
      const breathe = reduce ? 1 : 1 + 0.01 * (1 - Math.cos(now / 4000)) * (1 - panelQ);
      draw("s", pos * (NS - 1), NS, breathe);
      introFade = Math.min(1, introFade + dt * 1.6);
    }
    if (now - lastKeep > 90) { lastKeep = now; upkeep(); }
    chapters_(introDone ? pos : 0);
    requestAnimationFrame(frame);
  }
  resize(); plan();
  // la HD suit la position : on replanifie quand on s'arrête de défiler
  let to; addEventListener("scroll", () => { clearTimeout(to); to = setTimeout(plan, 120); }, { passive: true });
  requestAnimationFrame(frame);
})();
