// Strass Go — vol pré-calculé au-dessus de Strasbourg (photomaillage 3D open data, 3 km × 3 km).
// V5 : le vol est une vraie vidéo AV1 (1080 px portrait, 1440 px paysage, et 720 px), découpée en paquets de 16 images qui commencent
// chacun par une image clé. Le navigateur décode uniquement les paquets proches de la position (WebCodecs),
// ce qui donne 576 images nettes pour moins de poids que des photos séparées.
// Navigateurs sans décodeur AV1 : repli automatique sur les images AVIF (1080 / 720 / 540 px).
(() => {
  const NI = 72, NS = 575, INTRO_MS = 3200;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cv = document.getElementById("fly"), cx = cv.getContext("2d", { alpha: false });
  const flight = document.getElementById("flight"), dim = document.getElementById("dim"), prog = document.getElementById("prog");
  const sheet = document.querySelector("#panel .sheet");
  const chapters = [...document.querySelectorAll(".ch")].map((el) => ({ el, a: +el.dataset.a, b: +el.dataset.b, on: false, seen: false }));
  const PK = window.PK || {};

  const orient = () => (innerWidth / innerHeight < 0.8 ? "p" : "l");
  let O = orient();
  const name = (kind, i) => `${kind}${String(i).padStart(3, "0")}`;
  const g2 = (g) => String(g).padStart(2, "0");

  // ---------- niveaux de qualité ----------
  // v = vidéo 1440 px, vl = vidéo 720 px ; hd/md/lo = images AVIF (repli). Rang 0 = le plus net.
  const RANK = { v: 0, hd: 1, vl: 2, md: 3, lo: 4 };
  const RAD = { v: 8, hd: 8, vl: 14, md: 18, lo: 30 };   // rayon gardé en mémoire autour de la position (en images de vol)
  const SHARP = ["v", "hd", "vl", "md"];
  const VG = 16, AG = 8;                                 // images par paquet : vidéo / AVIF
  // les images AVIF du défilement n'existent qu'une sur deux (288) : image AVIF i = image de vol 2i
  const avifIdx = (kind, i) => (kind === "s" ? i * 2 : i);

  let video = false;                                     // décidé au démarrage
  const CODEC = { v: { p: [1080, 1920], l: [2560, 1440] }, vl: { p: [720, 1280], l: [1280, 720] } };
  const vcfg = (t, o) => ({ codec: "av01.0.12M.08", codedWidth: CODEC[t][o][0], codedHeight: CODEC[t][o][1] });

  const raw = { p: new Map(), l: new Map() };   // avif : "hd/s012" -> Blob ; vidéo : "v/s03" -> { base, chunks }
  const bm = { p: new Map(), l: new Map() };    // "v/s012" -> image décodée prête à dessiner
  const fetched = new Set(), busy = new Set();
  let queue = [], active = 0, dirty = true;
  const MAXNET = 4;

  // première image (720 px, ~120 Ko, préchargée par la page) : affichée tout de suite
  const firstDone = new Set();
  function first(o) {
    if (firstDone.has(o)) return; firstDone.add(o);
    const img = new Image(); img.decoding = "async"; img.src = `f/${o}/first.avif`;
    img.decode().then(() => { if (!bm[o].has("md/i000")) { img.keep = true; img.t = "md"; bm[o].set("md/i000", img); dirty = true; } }, () => {});
  }

  // ---------- réseau ----------
  async function load(o, tier, kind, g) {
    const key = `${o}/${tier}/${kind}${g2(g)}`;
    if (fetched.has(key)) return; fetched.add(key);
    try {
      // artefact : paquets stockés comme ressources /_blob (.glb) ; site : fichiers pk/*.bin
      const r = await fetch(PK[key] ? `/_blob/${PK[key]}` : `pk/${key}.bin`); if (!r.ok) throw new Error(r.status);
      const buf = await r.arrayBuffer(), dv = new DataView(buf);
      const bo = dv.getUint32(0, true) === 0x46546c67 ? 20 + dv.getUint32(12, true) + 8 : 0; // en-tête glb éventuel
      const n = dv.getUint32(bo + 4, true); let off = bo + 8 + n * 4;
      const parts = [];
      for (let j = 0; j < n; j++) { const len = dv.getUint32(bo + 8 + j * 4, true); parts.push(new Uint8Array(buf, off, len)); off += len; }
      if (tier === "v" || tier === "vl") raw[o].set(`${tier}/${kind}${g2(g)}`, { base: g * VG, chunks: parts });
      else parts.forEach((p, j) => raw[o].set(`${tier}/${name(kind, avifIdx(kind, g * AG + j))}`, new Blob([p], { type: "image/avif" })));
      upkeep();
    } catch (e) { fetched.delete(key); console.warn("paquet", key, e); }
  }
  function pump() {
    while (active < MAXNET && queue.length) { const j = queue.shift(); active++; load(...j).finally(() => { active--; pump(); }); }
  }
  // ordre : la qualité arrive d'abord là où l'on regarde
  function plan() {
    const o = O, q = [], intro = !introDone;
    const G = video ? VG : AG, nS = video ? Math.ceil(NS / VG) : 288 / AG, nI = Math.ceil(NI / G);
    const cur = Math.min(nS - 1, Math.floor((video ? pos * (NS - 1) : pos * 287) / G));
    const near = [...Array(nS).keys()].sort((a, b) => Math.abs(a - cur) - Math.abs(b - cur));
    const d = (g) => Math.abs(g - cur);
    const fast = !!(navigator.connection && navigator.connection.downlink >= 15);
    const [HI, MID] = video ? ["v", "vl"] : ["hd", "md"];
    if (intro) for (let g = 0; g < nI; g++) q.push([o, video ? "vl" : "lo", "i", g]);
    for (const g of near) if (d(g) <= 1) q.push([o, MID, "s", g]);
    if (!video) for (const g of near) if (d(g) <= 2) q.push([o, "lo", "s", g]);
    if (intro && fast) for (let g = 0; g < nI; g++) q.push([o, HI, "i", g]);
    for (const g of near) if (d(g) <= 0) q.push([o, HI, "s", g]);
    for (const g of near) if (d(g) <= 3) q.push([o, MID, "s", g]);
    for (const g of near) if (d(g) <= 2) q.push([o, HI, "s", g]);
    for (const g of near) q.push([o, MID, "s", g]);
    if (!video) for (const g of near) q.push([o, "lo", "s", g]);
    for (const g of near) q.push([o, HI, "s", g]);
    queue = q.filter(([o2, t, k, g]) => !fetched.has(`${o2}/${t}/${k}${g2(g)}`));
    pump();
  }

  // ---------- décodage autour de la position ----------
  function centre() { return introDone ? ["s", Math.round(pos * (NS - 1)), NS] : ["i", Math.round(introU * (NI - 1)), NI]; }
  function topRank(M, f) { let r = 9; for (const t in RANK) if (M.has(`${t}/${f}`)) r = Math.min(r, RANK[t]); return r; }
  function upkeep() {
    const o = O, [kind, c, n] = centre(), R = raw[o], M = bm[o];
    // libère ce qui est loin, ou ce qui existe déjà en mieux
    for (const [k, img] of M) {
      if (img.keep) continue;
      const [t, f] = k.split("/"), kk = f[0], i = +f.slice(1);
      let keep = kk === kind ? Math.abs(i - c) <= RAD[t] + 3 : kk === "s" && i < 6 && t !== "v";
      if (keep && topRank(M, f) < RANK[t]) keep = false;
      if (!keep) { img.close && img.close(); M.delete(k); }
    }
    if (video) {
      // paquets vidéo à décoder : celui de la position, puis les voisins (net d'abord)
      for (const t of ["v", "vl"]) {
        const lo = Math.max(0, c - RAD[t]), hi = Math.min(n - 1, c + RAD[t]);
        const gs = []; for (let g = Math.floor(lo / VG); g <= Math.floor(hi / VG); g++) gs.push(g);
        gs.sort((a, b) => Math.abs(a * VG + VG / 2 - c) - Math.abs(b * VG + VG / 2 - c));
        for (const g of gs) {
          if (busy.size >= 2) return;
          const key = `${t}/${kind}${g2(g)}`, pk = R.get(key);
          if (!pk || busy.has(o + key)) continue;
          let need = false;
          for (let i = Math.max(lo, g * VG); i <= Math.min(hi, g * VG + VG - 1) && !need; i++) if (topRank(M, name(kind, i)) > RANK[t]) need = true;
          if (need) decodePack(o, t, kind, g, pk);
        }
      }
    } else {
      const want = [];
      for (let dd = 0; dd <= RAD.lo; dd++) for (const i of dd ? [c + dd, c - dd] : [c]) {
        if (i < 0 || i >= n) continue;
        const f = name(kind, i), t = ["hd", "md", "lo"].find((t) => dd <= RAD[t] && R.has(`${t}/${f}`));
        if (t && RANK[t] < topRank(M, f)) want.push(`${t}/${f}`);
      }
      for (const k of want) {
        if (busy.size >= 4) break;
        if (busy.has(o + k)) continue;
        busy.add(o + k);
        createImageBitmap(R.get(k)).then((img) => { img.t = k.slice(0, 2); M.set(k, img); dirty = true; }, () => {})
          .finally(() => { busy.delete(o + k); upkeep(); });
      }
    }
  }
  // décode un paquet de 16 images ; ne garde que celles proches de la position, recadrées à la taille de l'écran
  function decodePack(o, t, kind, g, pk) {
    const id = o + `${t}/${kind}${g2(g)}`; busy.add(id);
    const M = bm[o], jobs = [];
    const done = () => { busy.delete(id); dirty = true; upkeep(); };
    let dec;
    try {
      dec = new VideoDecoder({
        output: (fr) => {
          const i = pk.base + fr.timestamp, k = `${t}/${name(kind, i)}`, [k2, c] = centre();
          if (k2 !== kind || Math.abs(i - c) > RAD[t] + 2 || topRank(M, name(kind, i)) <= RANK[t]) { fr.close(); return; }
          let opt;
          if (t === "v") {
            // recadrage « cover » à la taille réelle du canevas : net au pixel près, mémoire minimale
            const vw = fr.displayWidth, vh = fr.displayHeight, s = Math.max(W / vw, H / vh), sw = W / s, sh = H / s;
            opt = [Math.round((vw - sw) / 2), Math.round((vh - sh) / 2), Math.round(sw), Math.round(sh), { resizeWidth: W, resizeHeight: H, resizeQuality: "high" }];
          }
          jobs.push((opt ? createImageBitmap(fr, ...opt) : createImageBitmap(fr)).then((img) => { img.t = t; M.set(k, img); dirty = true; }, () => {}).finally(() => fr.close()));
        },
        error: (e) => console.warn("décodage", id, e),
      });
      dec.configure(vcfg(t, o));
      pk.chunks.forEach((data, j) => dec.decode(new EncodedVideoChunk({ type: j === 0 ? "key" : "delta", timestamp: j, data })));
      dec.flush().then(() => Promise.all(jobs)).catch(() => {}).finally(() => { try { dec.close(); } catch (e) {} done(); });
    } catch (e) { console.warn(e); done(); }
  }
  // meilleure image décodée : une image nette à ±3 vaut mieux qu'une image floue exacte
  function sharp(kind, j) { const c = bm[O]; for (const t of SHARP) { const x = c.get(`${t}/${name(kind, j)}`); if (x) return x; } return null; }
  function best(kind, i, n) {
    const c = bm[O];
    for (let d = 0; d <= 3; d++) for (const j of d ? [i - d, i + d] : [i]) { if (j >= 0 && j < n) { const s = sharp(kind, j); if (s) return s; } }
    for (let d = 0; d < n; d++) {
      for (const j of d ? [i - d, i + d] : [i]) { if (j < 0 || j >= n) continue; const s = sharp(kind, j) || c.get(`lo/${name(kind, j)}`); if (s) return s; }
      if (d > 3 && kind === "i") return best("s", 0, NS);
    }
    return null;
  }

  // ---------- dessin ----------
  let W = 0, H = 0;
  function resize() {
    // jusqu'à 3 pixels physiques par pixel CSS : sur un téléphone 1080 px, le canevas fait 1080 px (net au pixel près)
    const r = Math.min(devicePixelRatio || 1, 3);
    // hauteur stable (100lvh) : la barre d'adresse Android qui apparaît/disparaît ne réalloue plus le canevas
    const box = cv.parentElement || document.documentElement;
    const nW = Math.round(box.clientWidth * r), nH = Math.round(box.clientHeight * r);
    if (nW === W && nH === H) { onScroll(); return; }
    W = cv.width = nW; H = cv.height = nH; lastA = null;
    cx.imageSmoothingQuality = "high";
    const o = orient(); if (o !== O) { O = o; first(o); plan(); }
    onScroll(); dirty = true;
  }
  function cover(img, alpha, zoom) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const s = Math.max(W / iw, H / ih) * zoom, w = iw * s, h = ih * s;
    cx.globalAlpha = alpha; cx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  }
  // fondu entre deux images voisines (très rapprochées) uniquement si les deux sont nettes
  // ne redessine que si l'image affichée change (économise le processeur graphique des téléphones Android)
  let lastA = null, lastB = null, lastT = -1, lastW = 0;
  function draw(kind, f, n, zoom) {
    const a = Math.floor(f), t = f - a, A = best(kind, a, n);
    if (!A) return false;
    let B = null, tb = 0;
    if (t > 0.02 && a + 1 < n) { B = sharp(kind, a + 1); if (!B || B === A || A.t === "lo") B = null; else tb = Math.round(t * 32) / 32; }
    if (A === lastA && B === lastB && tb === lastT && W === lastW) return true;
    lastA = A; lastB = B; lastT = tb; lastW = W;
    cover(A, 1, zoom);
    if (B) cover(B, tb, zoom);
    cx.globalAlpha = 1; cv.dataset.t = A.t || "hd"; return true;
  }

  // ---------- défilement ----------
  // le vol continue pendant que le panneau final monte : pas de coupure à la fin
  let target = 0, pos = 0, panelQ = 0;
  function spanPx() { return Math.max(1, flight.offsetHeight - innerHeight * 0.25); }
  function onScroll() {
    const span = spanPx();
    target = Math.min(1, Math.max(0, scrollY / span));
    const docH = document.documentElement.scrollHeight - innerHeight;
    prog.style.transform = `scaleX(${docH > 0 ? scrollY / docH : 0})`;
    const end = flight.offsetHeight - innerHeight;
    panelQ = Math.min(1, Math.max(0, (scrollY - end + innerHeight * 0.35) / (innerHeight * 0.9)));
    const e = panelQ * panelQ * (3 - 2 * panelQ);
    dim.style.background = `rgba(8,10,15,${(e * 0.55).toFixed(3)})`;
    if (sheet) {
      sheet.style.opacity = (0.15 + 0.85 * e).toFixed(3);
      sheet.style.transform = `translateY(${((1 - e) * 70).toFixed(1)}px) scale(${(0.955 + 0.045 * e).toFixed(4)})`;
    }
    document.body.classList.toggle("inpanel", panelQ > 0.25);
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
  let introDone = reduce || scrollY > 8, introStart = 0, introFade = introDone ? 1 : 0, introU = 0, lastKeep = 0;
  const t00 = performance.now();
  function introReady() {
    if (video) { let n = 0; for (let g = 0; g < Math.ceil(NI / VG); g++) if (raw[O].has(`vl/i${g2(g)}`) || raw[O].has(`v/i${g2(g)}`)) n++; return n >= Math.ceil(NI / VG); }
    let n = 0; for (let i = 0; i < NI; i++) if (raw[O].has(`lo/${name("i", i)}`) || raw[O].has(`hd/${name("i", i)}`)) n++; return n >= NI;
  }
  // l'ouverture ne démarre que si les images de la suite sont prêtes (sinon on attendrait au milieu de la plongée)
  function introDecoded() { let n = 0; for (let i = 0; i < 12; i++) if (sharp("i", i)) n++; return n >= 10; }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!introDone) {
      if (!introStart && ((introReady() && introDecoded()) || now - t00 > 1600) && best("i", 0, NI)) introStart = now;
      if (introStart) {
        const u = (introU = Math.min(1, (now - introStart) / INTRO_MS));
        draw("i", u * (NI - 1), NI, 1);
        if (u >= 1) introDone = true;
      } else draw("i", 0, NI, 1);
    } else {
      // suit le doigt de près (réactif) tout en lissant les à-coups de la molette
      pos += (target - pos) * Math.min(1, dt * 11);
      if (Math.abs(target - pos) < 1e-5) pos = target;
      draw("s", pos * (NS - 1), NS, 1);
      introFade = Math.min(1, introFade + dt * 1.6);
    }
    if (now - lastKeep > 80) { lastKeep = now; upkeep(); }
    chapters_(introDone ? pos : 0); railUpdate(introDone ? pos : 0);
    requestAnimationFrame(frame);
  }

  // titres : apparition mot par mot
  for (const h of document.querySelectorAll(".ch .big")) {
    let i = 0;
    const walk = (node) => {
      for (const c of [...node.childNodes]) {
        if (c.nodeType === 3) {
          const frag = document.createDocumentFragment();
          for (const part of c.textContent.split(/(\s+)/)) {
            if (!part) continue;
            if (/^\s+$/.test(part)) { frag.append(" "); continue; }
            const w = document.createElement("span"); w.className = "w";
            const inner = document.createElement("span"); inner.textContent = part; inner.style.setProperty("--i", i++);
            w.append(inner); frag.append(w);
          }
          c.replaceWith(frag);
        } else if (c.nodeType === 1) walk(c);
      }
    };
    walk(h);
  }
  const rail = [...document.querySelectorAll(".rail i")];
  function railUpdate(p) {
    chapters.forEach((c, k) => { const r = rail[k]; if (!r) return; const f = Math.min(1, Math.max(0, (p - c.a) / (c.b - c.a))); r.style.setProperty("--f", f.toFixed(3)); r.classList.toggle("on", p >= c.a && p <= c.b + 0.03); });
  }
  const io = "IntersectionObserver" in window && new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }, { rootMargin: "0px 0px -8% 0px" });
  if (io && !reduce) for (const el of document.querySelectorAll("#panel .sh, #panel .f, #panel .sc, #panel .st, #panel .g, #panel .plan, #panel .inst, #panel .final, #panel footer")) { el.classList.add("rv"); io.observe(el); }

  // ---------- démarrage ----------
  async function start() {
    first(O);
    // vidéo si le navigateur sait décoder l'AV1 1440 px, sinon images AVIF
    try {
      if ("VideoDecoder" in window && "EncodedVideoChunk" in window && !/[?&]avif\b/.test(location.search)) {
        const s = await VideoDecoder.isConfigSupported(vcfg("v", O));
        video = !!(s && s.supported) && Object.keys(PK).some((k) => k.includes("/v/")) || (!Object.keys(PK).length && !!(s && s.supported));
      }
    } catch (e) { video = false; }
    document.documentElement.dataset.mode = video ? "video" : "avif";
    resize(); plan();
    let to, lastPlan = 0;
    addEventListener("scroll", () => {
      const t = performance.now(); if (t - lastPlan > 250) { lastPlan = t; plan(); }
      clearTimeout(to); to = setTimeout(plan, 120);
    }, { passive: true });
  }
  resize();
  start();
  requestAnimationFrame(frame);
})();
