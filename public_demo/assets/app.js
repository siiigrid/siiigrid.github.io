/* Histology-to-RNA search demo. Vanilla JS, no dependencies; data come from data/demo.js (window.DEMO) and
   data/visium/<section>.js (window.DEMO_SPOTS), loaded with <script> tags so the page also works from file://. */
(function () {
  "use strict";
  const D = window.DEMO;
  if (!D) { document.getElementById("detail").innerHTML = '<p class="empty">Data file data/demo.js is missing.</p>'; return; }

  const $ = (s, el = document) => el.querySelector(s);
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "html") el.innerHTML = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
    return el;
  };
  const SVGNS = "http://www.w3.org/2000/svg";
  const s = (tag, attrs = {}, ...kids) => {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
    for (const c of kids.flat()) if (c != null) el.append(c.nodeType ? c : document.createTextNode(c));
    return el;
  };
  const fmt = (v, d = 2) => (v == null || !isFinite(v) ? "–" : (v < 0 ? "−" : "") + Math.abs(v).toFixed(d));
  const fmtS = (v, d = 2) => (v == null || !isFinite(v) ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d));
  const CLS = { 1: "Inflamed", 0: "Non-inflamed" };
  const clsKey = (y) => (y === 1 ? "infl" : "non");
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const GENES = D.genes, NINF = D.inflamed.length;
  const LUT = D.luts;

  // ── data views ────────────────────────────────────────────────────────────
  const TQ = D.tcga.queries, GAL = D.tcga.gallery, VS = D.visium.sections;
  const SETS = {
    tcga: { ids: Object.keys(TQ), get: (id) => TQ[id] },
    visium: { ids: Object.keys(VS), get: (id) => VS[id] },
  };
  const models = (rec) => Object.keys(rec.models).map(Number).sort();
  const slideType = (sid) => {
    const t = sid.split("-").pop() || "";
    return t.startsWith("DX") ? "FFPE diagnostic slide" : t.startsWith("TS") ? "Frozen section (top)" : t.startsWith("BS") ? "Frozen section (bottom)" : "Slide";
  };
  const thumbOf = (sid) => `img/thumbs/${sid}.jpg`;

  // ── state ─────────────────────────────────────────────────────────────────
  const st = { set: "tcga", id: null, model: 1, layerA: "t", layerB: "score", opacity: 0.7, cls: "pick", q: "",
               view: { s: 1, tx: 0, ty: 0 } };

  // clear held-out cases the model gets right, with the model to open them with
  const PICKS = {"TCGA-CD-5801-01Z-00-DX1": 1, "TCGA-FP-7998-01Z-00-DX1": 4, "TCGA-BR-8588-01Z-00-DX1": 2, "TCGA-BR-4368-01A-01-BS1": 1, "TCGA-BR-8364-01Z-00-DX1": 2, "TCGA-BR-8381-01Z-00-DX1": 2, "TCGA-BR-4187-01A-01-BS1": 1, "TCGA-HU-A4G3-01Z-00-DX1": 5, "TCGA-D7-8573-01Z-00-DX1": 3, "TCGA-D7-8575-01Z-00-DX2": 2, "TCGA-CG-4440-01Z-00-DX1": 1, "TCGA-F1-6177-01Z-00-DX1": 5, "TCGA-HU-A4G6-01Z-00-DX1": 3, "TCGA-CD-8531-01Z-00-DX1": 5, "TCGA-EQ-8122-01A-01-BS1": 3};

  // ── tooltip ───────────────────────────────────────────────────────────────
  const tip = $("#tip");
  function showTip(html, x, y) {
    tip.innerHTML = html; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    let lx = x + 14, ly = y + 14;
    if (lx + r.width > innerWidth - 8) lx = x - r.width - 14;
    if (ly + r.height > innerHeight - 8) ly = y - r.height - 14;
    tip.style.left = Math.max(8, lx) + "px"; tip.style.top = Math.max(8, ly) + "px";
  }
  const hideTip = () => { tip.hidden = true; };

  // ── picker ────────────────────────────────────────────────────────────────
  $("#n-tcga").textContent = SETS.tcga.ids.length;
  $("#n-visium").textContent = SETS.visium.ids.length;
  const NOTES = {
    pick: `${Object.keys(PICKS).length} clear cases, picked from the ones the model gets right. Choose All to see every slide.`,
    tcga: "Slides from the TCGA cohort, each shown only with the models that never saw it.",
    visium: "Independent public cohort (GEO GSE251950), low-resolution images. Exploratory.",
  };
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => {
    if (st.set === b.dataset.set) return;
    switchSet(b.dataset.set);
    const first = filtered()[0];
    if (first) select(st.set, first);
  }));
  function switchSet(set) {
    st.set = set;
    document.querySelectorAll(".tabs button").forEach((x) => x.setAttribute("aria-selected", String(x.dataset.set === set)));
    $("#q").value = ""; st.q = "";
    $("#cls-filter [data-cls=pick]").hidden = set !== "tcga";
    setCls(set === "tcga" ? "pick" : "all");
  }
  function setCls(c) {
    st.cls = c;
    $("#cls-filter").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.cls === c)));
    $("#set-note").textContent = NOTES[c === "pick" ? "pick" : st.set];
    renderList();
  }
  $("#q").addEventListener("input", (e) => {
    st.q = e.target.value.trim().toLowerCase();
    if (st.q && st.cls === "pick") setCls("all"); else renderList();
  });
  $("#cls-filter").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    setCls(b.dataset.cls);
  });
  $("#random").addEventListener("click", () => {
    const ids = filtered().filter((i) => i !== st.id);
    if (!ids.length) return;
    const id = ids[Math.floor(Math.random() * ids.length)];
    select(st.set, id, st.cls === "pick" ? PICKS[id] : undefined);
  });
  function filtered() {
    const S = SETS[st.set];
    return S.ids.filter((id) => {
      const r = S.get(id);
      if (st.cls === "pick") { if (!PICKS[id]) return false; }
      else if (st.cls !== "all" && String(r.y) !== st.cls) return false;
      if (st.q && !(id.toLowerCase().includes(st.q) || (r.patient || "").toLowerCase().includes(st.q))) return false;
      return true;
    });
  }
  function renderList() {
    const list = $("#list"); list.innerHTML = "";
    const ids = filtered();
    if (!ids.length) { list.append(h("p", { class: "empty" }, "No slide matches the filter.")); return; }
    for (const id of ids) {
      const r = SETS[st.set].get(id);
      const sub = st.set === "tcga"
        ? [h("i", { class: `dot ${clsKey(r.y)}` }), CLS[r.y], ", ", (r.hist || "unknown").toLowerCase()]
        : [h("i", { class: `dot ${clsKey(r.y)}` }), CLS[r.y], r.metastasis ? ", metastasis" : ", primary"];
      list.append(h("button", { class: "item", role: "option", "aria-selected": String(id === st.id), "data-id": id,
        onclick: () => select(st.set, id, st.cls === "pick" ? PICKS[id] : undefined), type: "button" },
        h("span", { class: "th" }, h("img", { src: st.set === "tcga" ? thumbOf(id) : r.thumb, alt: "", loading: "lazy", decoding: "async" })),
        h("span", {}, h("span", { class: "id" }, st.set === "tcga" ? id.slice(0, 12) : `${id}`,
            st.set === "tcga" ? h("span", { class: "tok" }, id.split("-").pop()) : null),
          h("span", { class: "sub" }, ...sub))));
    }
    markSelected();
  }
  function markSelected() {
    document.querySelectorAll("#list .item").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.id === st.id)));
  }
  $("#list").addEventListener("keydown", (e) => {
    if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const items = [...document.querySelectorAll("#list .item")];
    const i = items.indexOf(document.activeElement); if (i < 0) return;
    const j = Math.min(items.length - 1, Math.max(0, i + (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1)));
    items[j].focus(); items[j].click(); e.preventDefault();
  });

  // ── selection ─────────────────────────────────────────────────────────────
  function select(set, id, model) {
    if (st.set !== set) switchSet(set);
    const rec = SETS[set].get(id); if (!rec) return;
    if (st.cls === "pick" && !PICKS[id]) setCls("all");
    const avail = models(rec);
    st.id = id;
    st.model = avail.includes(model) ? model : avail.includes(st.model) ? st.model : avail[0];
    st.view = { s: 1, tx: 0, ty: 0 };
    if (set === "tcga" && !["t", "att", "he"].includes(st.layerA)) st.layerA = "t";
    markSelected();
    const cur = document.querySelector(`#list .item[data-id="${CSS.escape(id)}"]`);
    if (cur) revealInList(cur);
    render();
    setHash();
  }
  function revealInList(el, again = true) {   // scroll the picker only, never the page
    const list = $("#list"), pad = 8;
    if (list.scrollWidth > list.clientWidth + 1) {          // horizontal strip (small screens)
      const l = el.offsetLeft, r = l + el.offsetWidth;
      if (l < list.scrollLeft + pad || r > list.scrollLeft + list.clientWidth - pad) list.scrollLeft = Math.max(0, l - pad);
    } else {                                                 // vertical list
      const t = el.offsetTop, b = t + el.offsetHeight;
      if (t < list.scrollTop + pad) list.scrollTop = Math.max(0, t - pad);
      else if (b > list.scrollTop + list.clientHeight - pad) list.scrollTop = b - list.clientHeight + pad;
    }
    if (again) requestAnimationFrame(() => revealInList(el, false));   // once more after layout settles
  }
  function setHash() {     // shareable link; silently skipped where the host page does not allow it
    try { history.replaceState(null, "", location.pathname + location.search + `#/${st.set}/${encodeURIComponent(st.id)}/${st.model}`); }
    catch (e) { /* sandboxed or <base>-rewritten embedding */ }
  }
  function setModel(m) {
    st.model = m;
    setHash();
    render(true);
  }

  // ── render detail ─────────────────────────────────────────────────────────
  function render(keepView) {
    const rec = SETS[st.set].get(st.id), M = rec.models[st.model];
    const isT = st.set === "tcga";
    $("#d-kicker").textContent = isT ? "Held-out slide from TCGA-STAD" : "External Visium section from GEO GSE251950";
    $("#d-title").textContent = isT ? st.id : `${st.id}${rec.metastasis ? " (metastasis)" : ""}`;
    const meta = $("#d-meta"); meta.innerHTML = "";
    if (isT) {
      meta.append(h("span", {}, "Patient ", h("span", { class: "mono" }, rec.patient)), h("span", {}, slideType(st.id)),
        h("span", {}, `Histology: ${rec.hist || "Unknown"}`));
    } else {
      meta.append(h("span", {}, `Patient ${rec.patient}`), h("span", {}, rec.metastasis ? "Peritoneal metastasis of GC6" : "Primary tumour"),
        h("span", {}, `${rec.n_spots.toLocaleString("en")} spots under tissue`), h("span", {}, "Subtype given to the model: unknown"));
    }
    renderPills(rec);
    renderViewer(rec, M, keepView);
    renderCall(rec, M);
    renderAxis(rec, M);
    renderSpatial(rec, M);
    renderSearch(rec, M);
  }

  function renderPills(rec) {
    const el = $("#pills"); el.innerHTML = "";
    const avail = models(rec);
    $("#models-label").textContent = "TCGA model (five-fold cross-validation)";
    for (let m = 1; m <= 5; m++) {
      const ok = avail.includes(m);
      el.append(h("button", { type: "button", "aria-pressed": String(m === st.model), disabled: !ok,
        title: ok ? `Show model ${m}` : `Model ${m} saw this slide during training or validation`,
        onclick: () => setModel(m) }, String(m)));
    }
  }

  // ── colour scales ─────────────────────────────────────────────────────────
  const SC = { tcga: D.tcga.scales, visium: D.visium.scales };
  const LAYERS = {
    he: { label: "H&E" },
    t: { label: "Inflamedness t", scale: "t", lo: "non-inflamed", hi: "inflamed" },
    att: { label: "Attention", scale: "att", lo: "below uniform", hi: "above uniform" },
    score: { label: "10-gene score", scale: "score", lo: "low", hi: "high" },
    xin: { label: "Inflamed genes", scale: "genes", lo: "below average", hi: "above average" },
    xno: { label: "Non-inflamed genes", scale: "genes", lo: "below average", hi: "above average" },
  };
  function colourOf(scale, v) {
    const L = LUT[scale.cmap];
    let u = (v - (scale.mid - scale.half)) / (2 * scale.half);
    u = Math.min(1, Math.max(0, u));
    return L[Math.round(u * (L.length - 1))];
  }
  function colorbar(layer) {
    const def = LAYERS[layer];
    const cb = h("div", { class: "colorbar" + (def.scale ? "" : " off") });
    if (!def.scale) { cb.append(h("span", {}, " ")); return cb; }
    const sc = SC[st.set][def.scale], L = LUT[sc.cmap];
    const stops = []; for (let i = 0; i < L.length; i += 16) stops.push(L[i]); stops.push(L[L.length - 1]);
    const lo = sc.mid - sc.half, hi = sc.mid + sc.half, bar = `background:linear-gradient(90deg,${stops.join(",")})`;
    if (sc.pct) {
      cb.append(h("span", {}, "lowest"), h("span", { class: "bar", style: bar, title: "Rank of each spot within this section (percentile), as in the Spearman correlation" }), h("span", {}, "highest in section"));
      return cb;
    }
    const num = layer === "att" ? (v) => "×" + Math.pow(2, v).toFixed(v < 0 ? 2 : 1) : (v) => fmt(v, 2);
    cb.append(h("span", {}, `${num(lo)} ${def.lo}`), h("span", { class: "bar", style: bar,
      title: layer === "t" ? "Centre (t = 0.5) is halfway between the non-inflamed and inflamed RNA centroids" : layer === "att" ? "Attention relative to a uniform weight over the patches (log scale)" : "" }),
      h("span", {}, `${def.hi} ${num(hi)}`));
    return cb;
  }

  // ── viewer ────────────────────────────────────────────────────────────────
  let panels = [];          // [{el, viewer, stage, he, ov, hl, layer, kind}]
  let geom = null;          // {w, h}
  let spots = null, spotGrid = null;

  function renderViewer(rec, M, keepView) {
    const isT = st.set === "tcga";
    geom = { w: rec.w, h: rec.h };
    const box = $("#panels"); box.innerHTML = ""; panels = [];
    box.className = "panels" + (isT ? "" : " two");
    const defs = isT
      ? [{ key: "layerA", title: "Model", layers: ["he", "t", "att"] }]
      : [{ key: "layerA", title: "What the model sees", layers: ["t", "att", "he"] },
         { key: "layerB", title: "What the RNA says (Visium)", layers: ["score", "xin", "xno", "he"] }];
    for (const d of defs) {
      if (!d.layers.includes(st[d.key])) st[d.key] = d.layers[0];
      const p = { key: d.key, layers: d.layers };
      const btns = h("div", { class: "layers", role: "group", "aria-label": d.title });
      for (const l of d.layers) btns.append(h("button", { type: "button", "aria-pressed": String(st[d.key] === l),
        onclick: () => { st[d.key] = l; btns.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.textContent === LAYERS[l].label))); updateLayers(); } }, LAYERS[l].label));
      p.viewer = h("div", { class: "viewer" });
      p.stage = h("div", { class: "stage" });
      p.he = h("img", { class: "he", alt: isT ? `H&E image of ${st.id}` : `H&E image of Visium section ${st.id}`, draggable: "false", decoding: "async" });
      p.stage.append(p.he);
      if (isT) { p.ov = h("img", { class: "ov", alt: "", draggable: "false" }); p.stage.append(p.ov); }
      else {
        p.ov = h("canvas", { class: "ov" }); p.hl = h("canvas", { class: "hl" });
        p.stage.append(p.ov, p.hl);
      }
      const loading = h("div", { class: "loading" }, "Loading image…");
      p.viewer.append(p.stage, loading);
      p.he.addEventListener("load", () => loading.remove(), { once: true });
      p.he.addEventListener("error", () => { loading.textContent = "Image not found."; }, { once: true });
      p.he.src = isT ? `img/slides/${st.id}.jpg` : rec.img;
      p.cbWrap = h("div", {});
      p.el = h("div", { class: "panel" }, h("div", { class: "layer-row" }, h("span", { class: "panel-title" }, d.title), btns), p.viewer, p.cbWrap);
      box.append(p.el);
      bindViewer(p);
      panels.push(p);
    }
    if (!keepView) st.view = { s: 1, tx: 0, ty: 0 };
    $("#viewer-note").textContent = isT
      ? "Each coloured square is one tissue patch scored on its own. Pinch or Ctrl + scroll to zoom, drag to pan."
      : "Each disc is one Visium spot. Hover a spot to compare both maps. Pinch or Ctrl + scroll to zoom, drag to pan.";
    if (isT) { spots = null; updateLayers(); layout(); }
    else {
      spots = null; updateLayers(); layout();
      const want = st.id;
      loadSpots(rec).then((sp) => { if (st.set === "visium" && st.id === want) { spots = sp; buildSpotGrid(); updateLayers(); } })
        .catch(() => { $("#viewer-note").textContent = "Spot data could not be loaded."; });
    }
  }
  const spotCache = {};
  function loadSpots(rec) {
    const key = st.id;
    if (window.DEMO_SPOTS && window.DEMO_SPOTS[key]) return Promise.resolve(window.DEMO_SPOTS[key]);
    if (spotCache[key]) return spotCache[key];
    spotCache[key] = new Promise((res, rej) => {
      const sc = document.createElement("script");
      sc.src = rec.spots; sc.onload = () => (window.DEMO_SPOTS && window.DEMO_SPOTS[key] ? res(window.DEMO_SPOTS[key]) : rej());
      sc.onerror = () => { delete spotCache[key]; rej(); }; document.head.append(sc);
    });
    return spotCache[key];
  }
  function buildSpotGrid() {
    const c = spots.cols, cell = spots.r * 2, g = new Map();
    for (let i = 0; i < spots.n; i++) {
      const k = Math.floor(c.x[i] / cell) + "," + Math.floor(c.y[i] / cell);
      if (!g.has(k)) g.set(k, []); g.get(k).push(i);
    }
    spotGrid = { cell, g };
  }
  function nearestSpot(ix, iy) {
    if (!spots || !spotGrid) return -1;
    const { cell, g } = spotGrid, cx = Math.floor(ix / cell), cy = Math.floor(iy / cell), c = spots.cols;
    let best = -1, bd = (spots.r * 1.05) ** 2;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const i of g.get((cx + dx) + "," + (cy + dy)) || []) {
        const d = (c.x[i] - ix) ** 2 + (c.y[i] - iy) ** 2; if (d < bd) { bd = d; best = i; }
      }
    }
    return best;
  }
  const colFor = (layer) => "p_" + (layer === "t" ? `t${st.model}` : layer === "att" ? `a${st.model}` : layer);   // percentile ranks

  function updateLayers() {
    const isT = st.set === "tcga";
    const rec = SETS[st.set].get(st.id), M = rec.models[st.model];
    for (const p of panels) {
      const layer = st[p.key];
      p.cbWrap.innerHTML = ""; p.cbWrap.append(colorbar(layer));
      if (isT) {
        if (layer === "he") { p.ov.style.display = "none"; }
        else { p.ov.style.display = ""; p.ov.src = M.maps[layer]; p.ov.style.opacity = st.opacity; }
      } else {
        drawSpots(p, layer);
      }
    }
  }
  function drawSpots(p, layer) {
    const cv = p.ov, ctx = cv.getContext("2d");
    const k = 2;
    if (cv.width !== geom.w * k) { cv.width = geom.w * k; cv.height = geom.h * k; p.hl.width = cv.width; p.hl.height = cv.height; }
    ctx.clearRect(0, 0, cv.width, cv.height);
    cv.style.opacity = st.opacity;
    if (layer === "he" || !spots) { cv.style.display = layer === "he" ? "none" : ""; return; }
    cv.style.display = "";
    const c = spots.cols, vals = c[colFor(layer)], sc = SC.visium[LAYERS[layer].scale], r = spots.r * k;
    for (let i = 0; i < spots.n; i++) {
      const v = vals[i]; if (v == null) continue;
      ctx.fillStyle = colourOf(sc, v);
      ctx.beginPath(); ctx.arc(c.x[i] * k, c.y[i] * k, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  function highlight(i) {
    for (const p of panels) {
      if (!p.hl) continue;
      const ctx = p.hl.getContext("2d"); ctx.clearRect(0, 0, p.hl.width, p.hl.height);
      if (i < 0) continue;
      const k = 2, c = spots.cols;
      ctx.lineWidth = 2.5 * k / Math.max(1, st.view.s * 0.8); ctx.strokeStyle = "#111";
      ctx.beginPath(); ctx.arc(c.x[i] * k, c.y[i] * k, spots.r * k * 1.25, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.2 * k / Math.max(1, st.view.s * 0.8);
      ctx.beginPath(); ctx.arc(c.x[i] * k, c.y[i] * k, spots.r * k * 1.25, 0, Math.PI * 2); ctx.stroke();
    }
  }
  const pc = (v) => (v == null ? "–" : Math.round(v * 100) + "%");
  function spotTip(i) {
    const c = spots.cols, m = st.model, a = c[`a${m}`][i];
    return `<b>Visium spot</b> (rank within this section)<br>Position t, model ${m}: <b>${pc(c[`p_t${m}`][i])}</b><br>` +
      `10-gene score: <b>${pc(c.p_score[i])}</b> (score ${fmtS(c.score[i])})<br>` +
      `Inflamed genes ${fmtS(c.xin[i])}, non-inflamed ${fmtS(c.xno[i])}<br>Attention: ${a == null ? "–" : "×" + Math.pow(2, a).toFixed(2) + " of uniform"}`;
  }

  // layout and pan / zoom (one view shared by all panels)
  let fit = null;
  function layout() {
    if (!panels.length) return;
    const w0 = panels[0].viewer.clientWidth || 600;
    const maxH = Math.min(640, Math.max(300, innerHeight * 0.68));
    const vh = Math.round(Math.min(maxH, w0 * geom.h / geom.w));
    for (const p of panels) p.viewer.style.height = vh + "px";
    const vw = w0, base = Math.min(vw / geom.w, vh / geom.h);
    fit = { vw, vh, base, ox: (vw - geom.w * base) / 2, oy: (vh - geom.h * base) / 2 };
    for (const p of panels) { p.stage.style.width = geom.w * base + "px"; p.stage.style.height = geom.h * base + "px"; }
    clampView(); applyView();
  }
  function clampView() {
    const v = st.view, f = fit;
    v.s = Math.min(8, Math.max(1, v.s));
    const W = geom.w * f.base * v.s, H = geom.h * f.base * v.s;
    v.tx = W <= f.vw ? (f.vw - W) / 2 - f.ox : Math.min(-f.ox, Math.max(f.vw - W - f.ox, v.tx));
    v.ty = H <= f.vh ? (f.vh - H) / 2 - f.oy : Math.min(-f.oy, Math.max(f.vh - H - f.oy, v.ty));
  }
  function applyView() {
    const v = st.view, f = fit;
    for (const p of panels) p.stage.style.transform = `translate(${f.ox + v.tx}px, ${f.oy + v.ty}px) scale(${v.s})`;
    for (const p of panels) p.viewer.style.touchAction = v.s > 1 ? "none" : "pan-y";   // at fit, a vertical swipe scrolls the page
  }
  function zoomAt(px, py, factor) {
    const v = st.view, f = fit, s1 = Math.min(8, Math.max(1, v.s * factor));
    const r = s1 / v.s;
    v.tx = px - f.ox - (px - f.ox - v.tx) * r; v.ty = py - f.oy - (py - f.oy - v.ty) * r; v.s = s1;
    clampView(); applyView();
  }
  function toImage(p, clientX, clientY) {
    const b = p.viewer.getBoundingClientRect(), v = st.view, f = fit;
    return [(clientX - b.left - f.ox - v.tx) / (f.base * v.s), (clientY - b.top - f.oy - v.ty) / (f.base * v.s)];
  }
  function bindViewer(p) {
    const vp = p.viewer, pts = new Map();
    let last = null, pinch = null;
    vp.addEventListener("pointerdown", (e) => {
      vp.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) { last = [e.clientX, e.clientY]; vp.classList.add("dragging"); }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; }
      hideTip(); highlight(-1);
    });
    vp.addEventListener("pointermove", (e) => {
      if (pts.has(e.pointerId)) {
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        if (pts.size === 2 && pinch) {
          const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = vp.getBoundingClientRect();
          zoomAt((a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top, d / pinch.d); pinch.d = d;
        } else if (pts.size === 1 && last) {
          st.view.tx += e.clientX - last[0]; st.view.ty += e.clientY - last[1]; last = [e.clientX, e.clientY];
          clampView(); applyView();
        }
        return;
      }
      if (st.set === "visium" && spots && e.pointerType === "mouse") {
        const [ix, iy] = toImage(p, e.clientX, e.clientY), i = nearestSpot(ix, iy);
        highlight(i);
        if (i >= 0) showTip(spotTip(i), e.clientX, e.clientY); else hideTip();
      }
    });
    const end = (e) => {
      pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
      if (!pts.size) { last = null; vp.classList.remove("dragging"); }
      else last = [...pts.values()][0];
    };
    vp.addEventListener("pointerup", end); vp.addEventListener("pointercancel", end);
    vp.addEventListener("pointerleave", () => { hideTip(); highlight(-1); });
    vp.addEventListener("click", (e) => {     // tap on touch devices shows the spot readout
      if (st.set !== "visium" || !spots || e.pointerType === "mouse") return;
      const [ix, iy] = toImage(p, e.clientX, e.clientY), i = nearestSpot(ix, iy);
      highlight(i); if (i >= 0) showTip(spotTip(i), e.clientX, e.clientY); else hideTip();
    });
    vp.addEventListener("wheel", (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault(); const r = vp.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0025));
    }, { passive: false });
    vp.addEventListener("dblclick", (e) => { const r = vp.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, 2); });
  }
  $("#z-in").addEventListener("click", () => fit && zoomAt(fit.vw / 2, fit.vh / 2, 1.6));
  $("#z-out").addEventListener("click", () => fit && zoomAt(fit.vw / 2, fit.vh / 2, 1 / 1.6));
  $("#z-reset").addEventListener("click", () => { st.view = { s: 1, tx: 0, ty: 0 }; if (fit) { clampView(); applyView(); } });
  $("#opacity").addEventListener("input", (e) => {
    st.opacity = e.target.value / 100;
    for (const p of panels) p.ov.style.opacity = st.opacity;
  });
  let rz = 0;
  addEventListener("resize", () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { layout(); drawAxisAgain(); drawProfileAgain(); }); });
  addEventListener("scroll", hideTip, { passive: true });

  // ── class call ────────────────────────────────────────────────────────────
  const chip = (y) => h("span", { class: `chip ${clsKey(y)}` }, h("i", { class: "dot" }), CLS[y]);
  const ICON_OK = () => { const e = s("svg", { width: 18, height: 18, viewBox: "0 0 20 20", "aria-hidden": "true" }, s("circle", { cx: 10, cy: 10, r: 9, fill: "none", stroke: css("--ok"), "stroke-width": 1.6 }), s("path", { d: "M6 10.4l2.6 2.6L14 7.6", fill: "none", stroke: css("--ok"), "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" })); return e; };
  const ICON_NO = () => s("svg", { width: 18, height: 18, viewBox: "0 0 20 20", "aria-hidden": "true" }, s("circle", { cx: 10, cy: 10, r: 9, fill: "none", stroke: css("--warn"), "stroke-width": 1.6 }), s("path", { d: "M7 7l6 6M13 7l-6 6", stroke: css("--warn"), "stroke-width": 1.8, "stroke-linecap": "round" }));
  function renderCall(rec, M) {
    const isT = st.set === "tcga", el = $("#call-card"); el.innerHTML = "";
    const ok = M.call === rec.y;
    el.append(h("h3", {}, "Class call"),
      h("div", { class: "calls" },
        h("div", {}, h("div", { class: "call-label" }, `Model ${st.model} call`), chip(M.call)),
        h("div", {}, h("div", { class: "call-label" }, isT ? "Measured (bulk RNA)" : "Measured (Visium pseudo-bulk)"), chip(rec.y))),
      h("div", { class: "agree" }, ok ? ICON_OK() : ICON_NO(), ok ? "The call matches the measured class." : "The call does not match the measured class."),
      h("p", { class: "note" }, `Classifier output ${fmt(M.p, 3)} against a threshold of ${fmt(M.thr, 3)}, set on model ${st.model}'s TCGA training slides. Outputs stay close to 0.5, so the position below is easier to read.`));
    const five = h("div", { class: "five" });
    const dots = h("span", { class: "five-dots", "aria-hidden": "true" });
    for (let m = 1; m <= 5; m++) {
      const r = rec.models[m];
      dots.append(h("i", { title: r ? `Model ${m}: ${CLS[r.call]}` : `Model ${m}: not shown (saw this slide)`,
        style: r ? `background:var(--${clsKey(r.call)})` : "background:transparent;box-shadow:inset 0 0 0 1.5px var(--line-2)" }));
    }
    if (isT) {
      const av = models(rec), agree = av.filter((m) => rec.models[m].call === rec.y).length;
      five.append(av.length > 1 ? `Models that never saw this slide: ${agree} of ${av.length} match the measured class` : "Only one model never saw this slide", dots);
    } else {
      five.append(`All five models (mean output ${fmt(rec.five.p, 3)} vs mean threshold ${fmt(rec.five.thr, 3)}): `, h("b", {}, CLS[rec.five.call]), dots);
    }
    el.append(five);
  }

  // ── inflamedness axis ─────────────────────────────────────────────────────
  let axisArgs = null;
  function renderAxis(rec, M) { axisArgs = [rec, M]; drawAxisAgain(); }
  function drawAxisAgain() {
    if (!axisArgs) return;
    const [rec, M] = axisArgs, box = $("#axis"); box.innerHTML = "";
    const ref = D.tcga.axis_ref[st.model] || [];
    const ts = ref.map((r) => r[0]).sort((a, b) => a - b), q = (p) => ts[Math.floor(p * (ts.length - 1))];
    let lo = Math.min(-0.25, q(0.01)), hi = Math.max(1.25, q(0.99));
    lo = Math.floor(lo * 4) / 4; hi = Math.ceil(hi * 4) / 4;
    const W = Math.max(280, box.clientWidth || 340), H = 150, padL = 14, padR = 14;
    const x = (t) => padL + (Math.min(hi, Math.max(lo, t)) - lo) / (hi - lo) * (W - padL - padR);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Position t = ${fmt(M.t, 2)} on the inflamedness axis, with TCGA training slides for reference` });
    const yTop = 30, yAx = 84;
    svg.append(s("line", { x1: x(lo), x2: x(hi), y1: yAx, y2: yAx, class: "axis-line", "stroke-width": 1 }));
    for (let t = Math.ceil(lo * 2) / 2; t <= hi + 1e-9; t += 0.5) {
      svg.append(s("line", { x1: x(t), x2: x(t), y1: yAx, y2: yAx + 4, class: "axis-line" }));
      svg.append(s("text", { x: x(t), y: yAx + 16, "text-anchor": "middle", class: "axis-text" }, Number.isInteger(t) ? fmt(t, 0) : fmt(t, 1)));
    }
    for (const [t, l1] of [[0, "non-inflamed"], [1, "inflamed"]]) {
      svg.append(s("line", { x1: x(t), x2: x(t), y1: yTop - 4, y2: yAx, stroke: css(t ? "--infl" : "--non"), "stroke-width": 1.2, "stroke-dasharray": "3 3" }));
      svg.append(s("text", { x: x(t), y: yAx + 33, "text-anchor": "middle", class: "axis-text", fill: css(t ? "--infl" : "--non"), style: `fill:${css(t ? "--infl" : "--non")}` },
        s("tspan", { x: x(t) }, l1), s("tspan", { x: x(t), dy: 13 }, "centroid")));
    }
    // reference dots: deterministic jitter
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const g = s("g", { opacity: 0.5 });
    for (const [t, y] of ref) g.append(s("circle", { cx: x(t), cy: yTop + 6 + rnd() * (yAx - yTop - 16), r: 2.4, fill: css(y ? "--infl" : "--non") }));
    svg.append(g);
    // query marker
    const qx = x(M.t), out = M.t < lo || M.t > hi;
    svg.append(s("line", { x1: qx, x2: qx, y1: 16, y2: yAx, stroke: css("--ink"), "stroke-width": 1.8 }));
    svg.append(s("circle", { cx: qx, cy: yAx, r: 4.5, fill: css("--ink"), stroke: css("--surface"), "stroke-width": 1.5 }));
    const label = `${st.set === "tcga" ? "This slide" : "This section"}: t = ${fmt(M.t, 2)}${out ? (M.t > hi ? " →" : " ←") : ""}`;
    const anchor = qx < W * 0.3 ? "start" : qx > W * 0.7 ? "end" : "middle";
    svg.append(s("text", { x: qx + (anchor === "start" ? -2 : anchor === "end" ? 2 : 0), y: 11, "text-anchor": anchor, class: "axis-strong" }, label));
    box.append(svg);
    $("#axis-note").innerHTML = `Dots: model ${st.model}'s TCGA training slides, <span style="color:var(--infl)">inflamed</span> and <span style="color:var(--non)">non-inflamed</span> by their RNA. ` +
      (st.set === "tcga" ? "<i>t</i> projects the slide embedding onto the line between the two RNA centroids."
        : "<i>t</i> projects the section embedding, after label-free alignment to TCGA, onto the line between the two RNA centroids.") +
      (st.set === "visium" ? ` All five models: mean <i>t</i> = ${fmt(rec.five.t, 2)}.` : "");
  }

  // ── spatial agreement (Visium) ────────────────────────────────────────────
  function spearman(a, b) {
    const idx = []; for (let i = 0; i < a.length; i++) if (a[i] != null && b[i] != null) idx.push(i);
    const rank = (v) => { const o = idx.map((i, k) => [v[i], k]).sort((p, q) => p[0] - q[0]), r = new Array(o.length);
      for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; const m = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[o[k][1]] = m; i = j + 1; } return r; };
    const ra = rank(a), rb = rank(b), n = idx.length, ma = (n + 1) / 2;
    let sab = 0, saa = 0, sbb = 0; for (let k = 0; k < n; k++) { const da = ra[k] - ma, db = rb[k] - ma; sab += da * db; saa += da * da; sbb += db * db; }
    return sab / Math.sqrt(saa * sbb);
  }
  function renderSpatial(rec, M) {
    const el = $("#spatial-card");
    if (st.set !== "visium") { el.hidden = true; return; }
    el.hidden = false; el.innerHTML = "";
    el.append(h("h3", {}, "Does the map follow the genes?"));
    const rows = h("div", { class: "kv", style: "margin-top:10px;display:grid;grid-template-columns:1fr auto;gap:4px 12px;font-size:13.5px;color:var(--ink-2)" },
      h("span", {}, `Position t, model ${st.model}`), h("b", {}, `ρ = ${fmt(M.rho, 2)}`),
      h("span", {}, "Position t, mean of five models"), h("b", {}, `ρ = ${fmt(rec.five.rho, 2)}`),
      h("span", {}, `Attention, model ${st.model}`), h("b", { id: "rho-att" }, spots ? `ρ = ${fmt(spearman(spots.cols["a" + st.model], spots.cols.score), 2)}` : "…"));
    el.append(rows);
    // strip of all ten sections for this model
    const W = 320, H = 46, lo = -0.3, hi = 0.5, x = (v) => 10 + (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * (W - 20);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, style: "width:100%;height:auto;margin-top:10px;overflow:visible", role: "img", "aria-label": "Within-section correlation for all ten sections" });
    svg.append(s("line", { x1: x(lo), x2: x(hi), y1: 22, y2: 22, class: "axis-line" }), s("line", { x1: x(0), x2: x(0), y1: 12, y2: 32, class: "axis-line" }));
    for (const v of [-0.2, 0, 0.2, 0.4]) svg.append(s("text", { x: x(v), y: 44, "text-anchor": "middle", class: "axis-text" }, fmt(v, 1)));
    for (const [id, r] of Object.entries(VS)) {
      const cur = id === st.id, c = s("circle", { cx: x(r.models[st.model].rho), cy: 22, r: cur ? 6 : 4, fill: cur ? css("--ink") : css("--ink-3"), opacity: cur ? 1 : 0.55, style: "cursor:pointer" });
      c.addEventListener("mousemove", (e) => showTip(`<b>${id}</b>: ρ = ${fmt(r.models[st.model].rho, 2)}`, e.clientX, e.clientY));
      c.addEventListener("mouseleave", hideTip);
      c.addEventListener("click", () => select("visium", id, st.model));
      svg.append(c);
    }
    const npos = Object.values(VS).filter((r) => r.five.rho > 0).length;
    el.append(svg, h("p", { class: "note" }, `Spearman ρ between the map and the 10-gene score over the ${rec.n_spots.toLocaleString("en")} spots of this section. The strip shows all ten sections for model ${st.model}, with this section as the large dot. At this image resolution the agreement is weak; with the five-model mean it is positive in ${npos} of 10 sections.`));
    if (!spots) {
      const want = st.id, m = st.model;
      loadSpots(rec).then((sp) => { const b = $("#rho-att"); if (b && st.id === want && st.model === m) b.textContent = `ρ = ${fmt(spearman(sp.cols["a" + m], sp.cols.score), 2)}`; }).catch(() => {});
    }
  }

  // ── search by case ────────────────────────────────────────────────────────
  function spark(z) {
    const W = 120, H = 30, n = GENES.length, gap = 6, bw = (W - gap) / n - 2, mid = H / 2, sc = (H / 2 - 2) / 2.5;
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", height: H, class: "spark", role: "img",
      "aria-label": "10-gene profile: " + GENES.map((g, i) => `${g} ${fmtS(z[i], 1)}`).join(", ") });
    svg.append(s("line", { x1: 0, x2: W, y1: mid, y2: mid, class: "zero-line" }));
    GENES.forEach((g, i) => {
      const v = Math.max(-2.5, Math.min(2.5, z[i] || 0)), x0 = i * (bw + 2) + (i >= NINF ? gap : 0);
      svg.append(s("rect", { x: x0, width: bw, y: v >= 0 ? mid - v * sc : mid, height: Math.max(0.8, Math.abs(v) * sc), rx: 1, fill: css("--ink-3") },
        s("title", {}, `${g}: z = ${fmtS(z[i], 2)}`)));
    });
    return svg;
  }
  function renderSearch(rec, M) {
    const isT = st.set === "tcga";
    const ntr = (D.tcga.axis_ref[st.model] || []).length;
    $("#search-note").textContent = isT
      ? `Model ${st.model} compares this slide's embedding with the RNA embeddings of its ${ntr} TCGA training slides and returns the five most similar (cosine similarity). The slide's own patient is never among them.`
      : `After label-free alignment, model ${st.model} compares this section's embedding with the RNA embeddings of its ${ntr} TCGA training slides and returns the five most similar (cosine similarity).`;
    const ol = $("#hits"); ol.innerHTML = "";
    const seen = {};
    M.ret.forEach(([sid, sim], i) => {
      const g = GAL[sid]; if (!g) return;
      const canOpen = !!TQ[sid], dup = seen[g.patient]; if (!dup) seen[g.patient] = i + 1;
      ol.append(h("li", { class: "hit" },
        h("div", { class: "th" }, h("img", { src: thumbOf(sid), alt: `Thumbnail of ${sid}`, loading: "lazy", decoding: "async" }), h("span", { class: "rank" }, `#${i + 1}`)),
        h("div", { class: "body" },
          h("span", { class: "pid", title: sid }, g.patient, h("span", { class: "tok" }, sid.split("-").pop())),
          dup ? h("span", { class: "dup" }, `Another slide of #${dup}`) : null,
          h("div", { class: "row" }, h("span", { class: `cls ${clsKey(g.y)}` }, h("i", { class: `dot ${clsKey(g.y)}` }), CLS[g.y]), h("span", { class: "kv", title: "Cosine similarity between the slide embedding and this case's RNA embedding" }, `sim ${fmt(sim, 3)}`)),
          h("div", { class: "row" }, h("span", {}, g.hist || "Unknown"), h("span", {}, slideType(sid).startsWith("FFPE") ? "FFPE" : "frozen")),
          spark(g.z),
          canOpen ? h("button", { class: "open", type: "button", onclick: () => { select("tcga", sid); $("#explore").scrollIntoView({ behavior: "smooth" }); } }, "Open as query") : null)));
    });
    const same = M.ret.filter(([sid]) => GAL[sid] && GAL[sid].y === rec.y).length;
    const inf = M.ret.filter(([sid]) => GAL[sid] && GAL[sid].y === 1).length;
    const vote = $("#vote"); vote.innerHTML = "";
    vote.append(h("span", {}, h("b", {}, `${same} of 5`), ` share this ${isT ? "patient's" : "section's"} measured class`),
      h("span", {}, "Majority of the five: ", h("b", { style: `color:var(--${inf >= 3 ? "infl" : "non"})` }, CLS[inf >= 3 ? 1 : 0])));
    renderProfile(rec, M);
  }

  let profArgs = null;
  function renderProfile(rec, M) { profArgs = [rec, M]; drawProfileAgain(); }
  function drawProfileAgain() {
    if (!profArgs) return;
    const [rec, M] = profArgs, isT = st.set === "tcga", box = $("#profile-chart"); box.innerHTML = "";
    const meas = rec.z, imp = M.imp, ink = css("--ink"), acc = css("--accent"), surf = css("--surface");
    const lg = $("#profile-legend"); lg.innerHTML = "";
    lg.append(h("span", {}, s("svg", { width: 14, height: 14, "aria-hidden": "true" }, s("circle", { cx: 7, cy: 7, r: 4.2, fill: ink })), isT ? "This patient (measured bulk RNA)" : "This section (Visium pseudo-bulk)"),
      h("span", {}, s("svg", { width: 14, height: 14, "aria-hidden": "true" }, s("circle", { cx: 7, cy: 7, r: 5.5, fill: "none", stroke: acc, "stroke-width": 2 })), "Mean of the five retrieved cases"));
    const W = Math.max(560, box.clientWidth || 700), H = 210, padL = 34, padR = 8, top = 26, bot = 34;
    const lim = Math.min(3, Math.max(1.5, Math.ceil(Math.max(...meas.map(Math.abs), ...imp.map(Math.abs)) * 2) / 2));
    const n = GENES.length, gapG = 0.6, slots = n + gapG, step = (W - padL - padR) / slots;
    const xg = (i) => padL + (i + 0.5 + (i >= NINF ? gapG : 0)) * step;
    const y = (v) => top + (lim - Math.max(-lim, Math.min(lim, v))) / (2 * lim) * (H - top - bot);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `10-gene z-scores, measured against the mean of the retrieved cases; Pearson r ${fmt(M.r, 2)}` });
    for (let v = -Math.floor(lim); v <= lim; v += 1) {
      svg.append(s("line", { x1: padL, x2: W - padR, y1: y(v), y2: y(v), class: v === 0 ? "zero-line" : "grid-line", "stroke-width": 1 }));
      svg.append(s("text", { x: padL - 6, y: y(v) + 3.5, "text-anchor": "end", class: "axis-text" }, v === 0 ? "0" : fmtS(v, 0)));
    }
    svg.append(s("text", { x: 4, y: top - 12, class: "axis-text" }, "z-score"));
    svg.append(s("text", { x: (xg(0) + xg(NINF - 1)) / 2, y: top - 12, "text-anchor": "middle", class: "g-group" }, "Inflamed genes"));
    svg.append(s("text", { x: (xg(NINF) + xg(n - 1)) / 2, y: top - 12, "text-anchor": "middle", class: "g-group" }, "Non-inflamed genes"));
    svg.append(s("line", { x1: (xg(NINF - 1) + xg(NINF)) / 2, x2: (xg(NINF - 1) + xg(NINF)) / 2, y1: top - 4, y2: H - bot + 4, class: "grid-line", "stroke-dasharray": "3 3" }));
    GENES.forEach((gname, i) => {
      const gx = xg(i);
      svg.append(s("text", { x: gx, y: H - bot + 18, "text-anchor": "middle", class: "g-label" }, gname));
      svg.append(s("line", { x1: gx, x2: gx, y1: y(meas[i]), y2: y(imp[i]), stroke: css("--line-2"), "stroke-width": 2 }));
      svg.append(s("circle", { cx: gx, cy: y(meas[i]), r: 4.2, fill: ink }));
      svg.append(s("circle", { cx: gx, cy: y(imp[i]), r: 6.5, fill: "none", stroke: acc, "stroke-width": 2.2 }));
      const hit = s("rect", { x: gx - step / 2, y: top, width: step, height: H - top - bot, fill: "transparent" });
      hit.addEventListener("mousemove", (e) => showTip(`<b>${gname}</b> (${i < NINF ? "inflamed" : "non-inflamed"} gene)<br>${isT ? "This patient" : "This section"}: z = ${fmtS(meas[i])}<br>Retrieved mean: z = ${fmtS(imp[i])}`, e.clientX, e.clientY));
      hit.addEventListener("mouseleave", hideTip);
      svg.append(hit);
    });
    box.append(svg);
    $("#profile-note").innerHTML = `Pearson <i>r</i> between the two profiles across the 10 genes: <b>${fmt(M.r, 2)}</b> (1 = same shape). ` +
      (isT ? "z-scores over the 265 TCGA patients." : "This section is z-scored over the nine primary Visium sections and the retrieved cases over the 265 TCGA patients, so only the shapes are comparable.");
  }

  // ── at a glance ───────────────────────────────────────────────────────────
  (function glance() {
    const pm = Object.values(D.tcga.per_model), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const p5 = pm.map((m) => m.p5), vt = pm.map((m) => m.vote);
    const auc = (m) => {     // Mann-Whitney AUROC of the classifier output on model m's held-out slides
      const pos = [], neg = [];
      for (const r of Object.values(TQ)) if (r.models[m]) (r.y === 1 ? pos : neg).push(r.models[m].p);
      let w = 0; for (const a of pos) for (const b of neg) w += a > b ? 1 : a === b ? 0.5 : 0;
      return w / (pos.length * neg.length);
    };
    const aucs = [1, 2, 3, 4, 5].map(auc);
    const rng = (a, d = 0, k = 100) => `${(Math.min(...a) * k).toFixed(d)}–${(Math.max(...a) * k).toFixed(d)}`;
    const n = pm.reduce((x, m) => x + m.n, 0);
    const box = $("#glance");
    box.append(
      h("div", { class: "card" }, h("p", { class: "big" }, `${(mean(p5) * 100).toFixed(0)}%`, h("small", {}, "of retrieved cases")),
        h("p", {}, `share the query slide's measured class on held-out TCGA slides (five models, ${rng(p5)}%; about 50% by chance).`)),
      h("div", { class: "card" }, h("p", { class: "big" }, `${(mean(vt) * 100).toFixed(0)}%`, h("small", {}, "majority vote")),
        h("p", {}, `of held-out TCGA slides get the right class from the majority of their five retrieved cases (five models, ${rng(vt)}%).`)),
      h("div", { class: "card" }, h("p", { class: "big" }, fmt(mean(aucs), 2), h("small", {}, "AUROC")),
        h("p", {}, `of the class call on each model's own held-out TCGA slides (five models, ${fmt(Math.min(...aucs), 2)}–${fmt(Math.max(...aucs), 2)}).`)));
    $("#build-info").textContent = `Demo data version ${D.version}. ${Object.keys(TQ).length} held-out TCGA slides (${n} slide–model pairs), ${Object.keys(GAL).length} reference slides shown, ${Object.keys(VS).length} Visium sections.`;
  })();

  // ── start ─────────────────────────────────────────────────────────────────
  function fromHash() {
    const m = location.hash.match(/^#\/(tcga|visium)\/([^/]+)\/?(\d)?/);
    if (!m) return false;
    const id = decodeURIComponent(m[2]);
    if (!SETS[m[1]].get(id)) return false;
    select(m[1], id, m[3] ? Number(m[3]) : undefined);
    return true;
  }
  function featured() {     // landing example: a held-out slide the model gets right, with a close RNA match
    let best = null;
    for (const [id, r] of Object.entries(TQ)) for (const [m, M] of Object.entries(r.models)) {
      if (r.y !== 1 || M.call !== r.y || M.p5 < 1) continue;
      if (!best || M.r > best.r) best = { id, m: Number(m), r: M.r };
    }
    return best || { id: SETS.tcga.ids[0], m: models(TQ[SETS.tcga.ids[0]])[0] };
  }
  switchSet("tcga");
  addEventListener("hashchange", fromHash);
  if (!fromHash()) { const f = featured(); select("tcga", f.id, f.m); }
})();
