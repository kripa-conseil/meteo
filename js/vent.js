/* Carte du vent animée (façon Windfinder), calculée dans ton navigateur. Déplaçable et zoomable.
   Données : grille 9 x 11 points (Météo-France AROME, repli ARPEGE) via Open-Meteo, toutes les heures du jour.
   Quand tu déplaces ou zoomes, une nouvelle grille est chargée pour la zone affichée (≈ 99 appels du quota, en cache 1 h).
   Fond : relief ombré Esri. Couleur = vent moyen. Traînées = sens et vitesse. Étiquettes = moyen / rafales. */
(function () {
  const {esc, r0, gcol} = M;
  const NI = 9, NJ = 11, ZMIN = 7, ZMAX = 13;
  const STOPS = [[0, "#5b4fc4"], [10, "#3f7fd8"], [20, "#2fb5b0"], [30, "#58c95a"], [40, "#d8d83e"], [50, "#f2a23a"],
                 [60, "#e8603a"], [75, "#c8304a"], [90, "#a0287a"], [110, "#6a1f8a"]].map(([v, c]) => [v, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
  const col = v => { v = Math.max(0, Math.min(110, v)); let k = 0; while (k < STOPS.length - 2 && v > STOPS[k + 1][0]) k++;
    const [a, b] = [STOPS[k], STOPS[k + 1]], f = (v - a[0]) / (b[0] - a[0]); return [1, 2, 3].map(i => Math.round(a[i] + (b[i] - a[i]) * f)); };
  /* repères, du plus important au moins important (les moins importants s'effacent s'ils se chevauchent) */
  const REP = [["Perpignan", 42.70, 2.90], ["Canigou", 42.52, 2.46], ["Narbonne", 43.18, 3.00], ["Argelès", 42.55, 3.02], ["Leucate", 42.91, 3.03],
    ["Prades", 42.62, 2.42], ["Céret", 42.49, 2.75], ["Font-Romeu", 42.50, 2.04], ["Quillan", 42.87, 2.18], ["Collioure", 42.53, 3.08],
    ["Canet", 42.70, 3.03], ["Thuir", 42.63, 2.76], ["Rivesaltes", 42.77, 2.87], ["Port-Vendres", 42.52, 3.11], ["Banyuls", 42.48, 3.13],
    ["Estagel", 42.77, 2.70], ["Le Perthus", 42.46, 2.86], ["Ille-sur-Têt", 42.67, 2.62], ["Amélie", 42.47, 2.67], ["St-Paul-de-F.", 42.81, 2.50],
    ["Mont-Louis", 42.51, 2.12], ["Puigcerdà", 42.43, 1.93], ["Figueres", 42.27, 2.96], ["Roses", 42.26, 3.18], ["Carcassonne", 43.21, 2.35],
    ["Limoux", 43.05, 2.22], ["Lézignan", 43.20, 2.76], ["Gruissan", 43.11, 3.09], ["Ax-les-Thermes", 42.72, 1.84], ["Andorre", 42.51, 1.52]];
  let G = null, V = null, anim = null, tiles = new Map(), fetchT = 0, fetchId = 0;

  M.ventCard = () => `<div class="card"><h2>${M.icon("g_vent", 22)} Carte du vent</h2>
    <div class="wm" id="wm"><div class="wmt" id="wmt"></div><canvas id="wmf"></canvas><canvas id="wmp"></canvas><div class="wml" id="wml"></div>
      <div class="wmz"><button type="button" id="wmzi" aria-label="Zoomer">+</button><button type="button" id="wmzo" aria-label="Dézoomer">−</button><button type="button" id="wmzc" aria-label="Recentrer">◎</button></div>
      <div class="wmload" id="wmload" hidden>Chargement du vent…</div><div class="wmc">Relief © Esri</div></div>
    <div class="wmbar"><button class="chip" id="wmplay" type="button">▶︎ Animer</button><input type="range" id="wmh" min="0" max="23" value="15"><b id="wmhl">15 h</b></div>
    <div class="wmleg" id="wmleg"></div>
    <p class="note" id="wmnote">Chargement de la carte…</p></div>`;

  /* Web Mercator : pixels « monde » au zoom z (z peut être fractionnaire) */
  const wx = (lon, z) => (lon + 180) / 360 * 256 * 2 ** z;
  const wy = (lat, z) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z; };
  const lonOf = (X, z) => X / (256 * 2 ** z) * 360 - 180;
  const latOf = (Y, z) => Math.atan(Math.sinh(Math.PI - 2 * Math.PI * Y / (256 * 2 ** z))) * 180 / Math.PI;
  /* écran <-> géographie, selon la vue V = {lat, lon, z, W, H} */
  const sx = lon => wx(lon, V.z) - wx(V.lon, V.z) + V.W / 2, sy = lat => wy(lat, V.z) - wy(V.lat, V.z) + V.H / 2;
  const ll = (x, y) => ({lon: lonOf(wx(V.lon, V.z) + x - V.W / 2, V.z), lat: latOf(wy(V.lat, V.z) + y - V.H / 2, V.z)});

  M.ventInit = async function (day, place) {
    stop(); G = null; tiles = new Map();
    const host = document.getElementById("wm"); if (!host) return;
    const nearP = M.isNear(place, M.PERPIGNAN, 9);
    const c = nearP ? {lat: 42.68, lon: 2.80} : {lat: place.lat, lon: place.lon};   // à Perpignan : côte au bord droit
    V = {lat: c.lat, lon: c.lon, z: 10, W: 0, H: 0, home: {...c}, day, place, nearP};
    sizeView(); V.z = V.home.z = zFit(0.55);   // emprise de départ ≈ 0,55° de longitude (~45 km), comme le bulletin
    const sl = document.getElementById("wmh");
    sl.oninput = () => { setHour(+sl.value); if (anim && anim.play) togglePlay(); };
    document.getElementById("wmplay").onclick = togglePlay;
    document.getElementById("wmzi").onclick = () => zoomAt(V.W / 2, V.H / 2, V.z + 1);
    document.getElementById("wmzo").onclick = () => zoomAt(V.W / 2, V.H / 2, V.z - 1);
    document.getElementById("wmzc").onclick = () => { V.lat = V.home.lat; V.lon = V.home.lon; V.z = V.home.z; moved(); };
    document.getElementById("wmleg").innerHTML = [0, 10, 20, 30, 40, 50, 60, 75, 90].map(v => `<span><i style="background:rgb(${col(v)})"></i>${v}</span>`).join("") + "<span>km/h</span>";
    gestures(host);
    drawTiles();
    await loadGrid(true);
  };
  const zFit = degLon => Math.log2(V.W / (wx(V.lon + degLon / 2, 0) - wx(V.lon - degLon / 2, 0)));
  function sizeView() {
    const host = document.getElementById("wm"); V.W = host.clientWidth || 360;
    V.H = Math.round(Math.min(560, Math.max(300, V.W * 0.95))); host.style.height = V.H + "px";
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const id of ["wmf", "wmp"]) { const cv = document.getElementById(id); cv.width = V.W * dpr; cv.height = V.H * dpr; cv.style.width = V.W + "px"; cv.style.height = V.H + "px"; cv.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0); }
  }

  /* charge une grille 9 x 11 couvrant la vue (+5 % de marge de chaque côté) */
  async function loadGrid(first) {
    const a = ll(0, V.H), b = ll(V.W, 0), mLat = (b.lat - a.lat) * .05, mLon = (b.lon - a.lon) * .05;
    const r = x => +x.toFixed(3);
    const lats = [...Array(NI)].map((_, i) => r(a.lat - mLat + (b.lat - a.lat + 2 * mLat) * i / (NI - 1)));
    const lons = [...Array(NJ)].map((_, j) => r(a.lon - mLon + (b.lon - a.lon + 2 * mLon) * j / (NJ - 1)));
    const pts = lats.flatMap(x => lons.map(y => [x, y]));
    const fr = V.lat > 37 && V.lat < 56 && V.lon > -9 && V.lon < 13;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p => p[0]).join(",")}&longitude=${pts.map(p => p[1]).join(",")}` +
      `&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m&models=${fr ? "meteofrance_seamless" : "best_match"}&timezone=Europe%2FParis&start_date=${V.day}&end_date=${V.day}`;
    const id = ++fetchId, note = document.getElementById("wmnote"), ld = document.getElementById("wmload");
    ld.textContent = "Chargement du vent…"; ld.hidden = false;
    let d;
    try { d = M.asList(await M.getJSON(url, "meteo.c.vent." + lats[0] + "," + lons[0] + "," + lats[NI - 1] + "," + lons[NJ - 1] + "." + V.day, 60)); }
    catch (e) {
      if (id !== fetchId) return;
      if (first) { ld.hidden = true; note.innerHTML = `<span class="err">Carte du vent indisponible : ${esc(e.message)}</span>`; }
      else { ld.textContent = "Vent non rechargé : " + e.message; setTimeout(() => { if (id === fetchId) ld.hidden = true; }, 5000); }
      return;
    }
    if (id !== fetchId || !document.getElementById("wm")) return;   // une demande plus récente est partie entre-temps
    ld.hidden = true;
    if (d.length !== pts.length) { note.textContent = "Carte du vent : réponse incomplète."; return; }
    const get = (v, h) => lats.map((_, i) => lons.map((_, j) => d[i * NJ + j].hourly[v][h]));
    const H = [...Array(24)].map((_, h) => ({w: get("wind_speed_10m", h), g: get("wind_gusts_10m", h), dir: get("wind_direction_10m", h)}));
    let h0 = G ? G.h : (V.day === M.ymd(new Date()) ? Math.min(23, new Date().getHours()) : 15);
    if (H[h0].w[0][0] == null) h0 = H.findIndex(x => x.w[0][0] != null);
    if (h0 < 0) { note.textContent = "Aucun modèle de vent fin ne couvre ce jour."; return; }
    G = {lats, lons, H, h: h0};
    if (first) note.innerHTML = `Glisse pour te déplacer, pince (ou molette, ou double-tape) pour zoomer, ◎ pour revenir au lieu. Le vent est rechargé pour la zone affichée. Couleur = vent moyen. Traînées = sens du vent (elles vont là où il souffle) et vitesse. Étiquettes : <b>moyen / rafales</b> en km/h. Modèle : ${fr ? "AROME (Météo-France, maille 1,3 à 2,5 km), ARPEGE au-delà de 2 jours" : "meilleur modèle disponible"}. La carte lisse entre 11 x 9 points : plus tu zoomes, plus le détail est fin ; les effets très locaux (couloirs, caps) peuvent rester plus forts.`;
    document.getElementById("wmh").value = h0;
    setHour(h0);
    if (!anim) start();
  }

  /* fond de carte : tuiles du zoom entier le plus proche, mises à l'échelle */
  function drawTiles() {
    const tz = Math.max(5, Math.min(ZMAX, Math.round(V.z))), s = 2 ** (V.z - tz);
    const X0 = wx(V.lon, V.z) - V.W / 2, Y0 = wy(V.lat, V.z) - V.H / 2, T = 256 * s;
    const tx0 = Math.floor(X0 / T), ty0 = Math.floor(Y0 / T), tx1 = Math.floor((X0 + V.W) / T), ty1 = Math.floor((Y0 + V.H) / T);
    const box = document.getElementById("wmt"), keep = new Set();
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const k = tz + "/" + ty + "/" + tx; keep.add(k);
      let im = tiles.get(k);
      if (!im) { im = new Image(); im.alt = ""; im.draggable = false; im.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/${k}`; tiles.set(k, im); }
      if (im.parentNode !== box) box.appendChild(im);
      im.style.cssText = `left:${tx * T - X0}px;top:${ty * T - Y0}px;width:${T + .5}px;height:${T + .5}px`;
    }
    for (const [k, im] of tiles) if (!keep.has(k)) { im.remove(); if (!k.startsWith(tz + "/")) tiles.delete(k); }
  }

  /* vent interpolé (bilinéaire sur u, v) en un point écran ; null hors de la grille chargée */
  function field(x, y) {
    if (!G || !G.cur) return null;
    const {lats, lons, cur} = G, p = ll(x, y);
    const fi = (p.lat - lats[0]) / (lats[NI - 1] - lats[0]) * (NI - 1), fj = (p.lon - lons[0]) / (lons[NJ - 1] - lons[0]) * (NJ - 1);
    if (fi < 0 || fj < 0 || fi > NI - 1 || fj > NJ - 1) return null;
    const j = Math.min(NJ - 2, Math.floor(fj)), i = Math.min(NI - 2, Math.floor(fi)), a = fi - i, b = fj - j;
    const L = m => m[i][j] * (1 - a) * (1 - b) + m[i][j + 1] * (1 - a) * b + m[i + 1][j] * a * (1 - b) + m[i + 1][j + 1] * a * b;
    return {u: L(cur.u), v: L(cur.v), w: L(cur.w), g: L(cur.g)};
  }

  function setHour(h) {
    if (!G) return;
    G.h = h; const X = G.H[h];
    G.cur = {u: X.w.map((r, i) => r.map((w, j) => -(w || 0) * Math.sin(X.dir[i][j] * Math.PI / 180))),
             v: X.w.map((r, i) => r.map((w, j) => -(w || 0) * Math.cos(X.dir[i][j] * Math.PI / 180))),
             w: X.w.map(r => r.map(x => x || 0)), g: X.g.map(r => r.map(x => x || 0))};
    document.getElementById("wmhl").textContent = h + " h";
    paint();
  }
  /* champ coloré + étiquettes (recalculés à chaque déplacement) */
  function paint() {
    const f = document.getElementById("wmf").getContext("2d"), st = 6;
    f.clearRect(0, 0, V.W, V.H);
    if (G && G.cur) for (let y = 0; y < V.H; y += st) for (let x = 0; x < V.W; x += st) { const p = field(x + st / 2, y + st / 2); if (p) { f.fillStyle = `rgb(${col(p.w)})`; f.fillRect(x, y, st, st); } }
    const rep = V.nearP ? REP : [[V.place.n || "Lieu", V.place.lat, V.place.lon]].concat(REP), placed = [];
    document.getElementById("wml").innerHTML = rep.map(([n, la, lo]) => {
      const x = sx(lo), y = sy(la); if (x < 4 || y < 4 || x > V.W - 4 || y > V.H - 30) return "";
      const rt = x > V.W - 90, wd = Math.max(n.length * 6.5, 48) + 14, bx = [rt ? x - wd : x - 5, y - 6, rt ? x + 5 : x + wd, y + 30];
      if (bx[0] < 136 && bx[3] > V.H - 52) return "";   // pas sous les boutons de zoom (en bas à gauche)
      if (placed.some(q => bx[0] < q[2] && bx[2] > q[0] && bx[1] < q[3] && bx[3] > q[1])) return ""; placed.push(bx);
      const p = field(x, y);
      return `<div class="wmlab${rt ? " rt" : ""}" style="left:${x}px;top:${y}px"><i></i><span>${esc(n)}</span>${p ? `<b>${r0(p.w)}<em style="background:${gcol(p.g)}">${r0(p.g)}</em></b>` : ""}</div>`;
    }).join("");
    if (anim) anim.reset = true;
  }

  /* déplacement / zoom */
  function moved() {
    V.z = Math.max(ZMIN, Math.min(ZMAX + 1, V.z));
    if (!V.pend) { V.pend = true; requestAnimationFrame(() => { V.pend = false; drawTiles(); paint(); }); }
    clearTimeout(fetchT);
    fetchT = setTimeout(() => { if (needGrid()) loadGrid(false); }, 700);
  }
  /* nouvelle grille si la vue sort de la grille chargée, ou si on a nettement zoomé (pour gagner en finesse) */
  function needGrid() {
    if (!G) return true;
    const a = ll(0, V.H), b = ll(V.W, 0), gw = G.lons[NJ - 1] - G.lons[0];
    return a.lat < G.lats[0] || b.lat > G.lats[NI - 1] || a.lon < G.lons[0] || b.lon > G.lons[NJ - 1] || (b.lon - a.lon) < gw / 2.2;
  }
  function zoomAt(px, py, z) {
    z = Math.max(ZMIN, Math.min(ZMAX + 1, z)); const p = ll(px, py);
    V.z = z; V.lon = lonOf(wx(p.lon, z) - (px - V.W / 2), z); V.lat = latOf(wy(p.lat, z) - (py - V.H / 2), z); moved();
  }
  function panBy(dx, dy) { V.lon = lonOf(wx(V.lon, V.z) - dx, V.z); V.lat = latOf(wy(V.lat, V.z) - dy, V.z); moved(); }
  function gestures(el) {
    const P = new Map(); let last = null, tapT = 0;
    const pos = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const state = () => { const v = [...P.values()]; if (v.length === 1) return {x: v[0][0], y: v[0][1], d: 0};
      return {x: (v[0][0] + v[1][0]) / 2, y: (v[0][1] + v[1][1]) / 2, d: Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1])}; };
    el.addEventListener("pointerdown", e => { if (e.target.closest(".wmz")) return; el.setPointerCapture(e.pointerId); P.set(e.pointerId, pos(e)); last = state();
      if (P.size === 1) { const t = Date.now(); if (t - tapT < 300) { const [x, y] = pos(e); zoomAt(x, y, V.z + 1); } tapT = t; } });
    el.addEventListener("pointermove", e => { if (!P.has(e.pointerId)) return; P.set(e.pointerId, pos(e)); const s = state();
      if (last && P.size >= 2 && last.d && s.d) { panBy(s.x - last.x, s.y - last.y); zoomAt(s.x, s.y, V.z + Math.log2(s.d / last.d)); }
      else if (last) panBy(s.x - last.x, s.y - last.y);
      last = s; });
    const up = e => { P.delete(e.pointerId); last = P.size ? state() : null; };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", e => { e.preventDefault(); const [x, y] = pos(e); zoomAt(x, y, V.z - e.deltaY / 400); }, {passive: false});
  }

  function start() {
    const N = Math.round(V.W * V.H / 260), P = [];
    const born = p => { p.x = Math.random() * V.W; p.y = Math.random() * V.H; p.a = 0; p.life = 30 + Math.random() * 40; return p; };
    for (let k = 0; k < N; k++) { const p = born({}); p.a = Math.random() * p.life; P.push(p); }
    anim = {play: false, last: 0, raf: 0, reset: false};
    const ctx = document.getElementById("wmp").getContext("2d");
    const frame = (t) => {
      const host = document.getElementById("wm");
      if (!host || !host.isConnected) return stop();
      anim.raf = requestAnimationFrame(frame);
      if (document.hidden || host.offsetParent === null) return;
      if (anim.reset) { anim.reset = false; ctx.clearRect(0, 0, V.W, V.H); }
      if (anim.play && t - anim.last > 900) { anim.last = t; let h = G.h + 1; if (h > 20 || G.H[h].w[0][0] == null) h = 7; document.getElementById("wmh").value = h; setHour(h); }
      // vitesse à l'écran en px par SECONDE (indépendante de l'écran : un Mac 120 Hz n'accélère plus les traînées),
      // accentuée (puissance 1,5) : ≈ 12 px/s à 10 km/h, 60 px/s à 30 km/h, 180 px/s à 60 km/h
      const dt = Math.min(50, t - (anim.t || t)) / 1000; anim.t = t; if (!dt) return;
      const K = 0.38 * dt * Math.min(1.6, 2 ** ((V.z - V.home.z) / 3));
      ctx.globalCompositeOperation = "destination-in"; ctx.fillStyle = `rgba(0,0,0,${Math.pow(0.94, dt * 60)})`; ctx.fillRect(0, 0, V.W, V.H);
      ctx.globalCompositeOperation = "source-over";
      const paths = [new Path2D(), new Path2D(), new Path2D()];   // faible < 20, moyen < 45, fort : traits de plus en plus marqués
      for (const p of P) {
        const f = field(p.x, p.y); if (!f) { born(p); continue; }
        const sp = Math.hypot(f.u, f.v), eff = Math.max(sp, 3), m = eff * Math.sqrt(eff) / Math.max(sp, 1e-6);
        const nx = p.x + f.u * m * K, ny = p.y - f.v * m * K;
        const pa = paths[sp < 20 ? 0 : sp < 45 ? 1 : 2]; pa.moveTo(p.x, p.y); pa.lineTo(nx, ny); p.x = nx; p.y = ny; p.a += dt * 60;
        if (p.a > p.life || nx < 0 || ny < 0 || nx > V.W || ny > V.H) born(p);
      }
      [[.7, 1.1], [.85, 1.5], [.95, 2]].forEach(([al, lw], k) => { ctx.strokeStyle = `rgba(255,255,255,${al})`; ctx.lineWidth = lw; ctx.stroke(paths[k]); });
    };
    anim.raf = requestAnimationFrame(frame);
  }
  function stop() { if (anim) cancelAnimationFrame(anim.raf); anim = null; }
  function togglePlay() { if (!anim) return; anim.play = !anim.play; document.getElementById("wmplay").textContent = anim.play ? "❚❚ Pause" : "▶︎ Animer"; }
  M.ventRedraw = () => { const h = document.getElementById("wm"); if (V && h && h.clientWidth && h.clientWidth !== V.W) { sizeView(); drawTiles(); paint(); } };
})();
