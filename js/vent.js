/* Carte du vent animée (façon Windfinder), calculée dans ton navigateur.
   Données : grille 9 x 11 points AROME (Météo-France, repli ARPEGE au-delà de 2 jours) via Open-Meteo, toutes les heures du jour.
   Fond : relief ombré Esri. Couleur = vent moyen. Traînées = sens et vitesse du vent. Étiquettes = moyen / rafales. */
(function () {
  const {esc, r0, gcol} = M;
  const Z = 0.5, NI = 9, NJ = 11;      // emprise ~40 x 45 km (cadrage validé dans le bulletin)
  const STOPS = [[0, "#5b4fc4"], [10, "#3f7fd8"], [20, "#2fb5b0"], [30, "#58c95a"], [40, "#d8d83e"], [50, "#f2a23a"],
                 [60, "#e8603a"], [75, "#c8304a"], [90, "#a0287a"], [110, "#6a1f8a"]].map(([v, c]) => [v, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
  const col = v => { v = Math.max(0, Math.min(110, v)); let k = 0; while (k < STOPS.length - 2 && v > STOPS[k + 1][0]) k++;
    const [a, b] = [STOPS[k], STOPS[k + 1]], f = (v - a[0]) / (b[0] - a[0]); return [1, 2, 3].map(i => Math.round(a[i] + (b[i] - a[i]) * f)); };
  const REP_PERPI = [["Perpignan", 42.70, 2.90], ["Canigou", 42.52, 2.46], ["Leucate", 42.91, 3.03], ["Argelès", 42.55, 3.02],
    ["Prades", 42.62, 2.42], ["Céret", 42.49, 2.75], ["Thuir", 42.63, 2.76], ["Rivesaltes", 42.77, 2.87], ["Port-Vendres", 42.52, 3.11],
    ["Estagel", 42.77, 2.70], ["Le Perthus", 42.46, 2.86], ["Canet", 42.70, 3.03]];
  let G = null, anim = null;

  M.ventCard = () => `<div class="card"><h2>${M.icon("g_vent", 22)} Carte du vent</h2>
    <div class="wm" id="wm"><div class="wmt" id="wmt"></div><canvas id="wmf"></canvas><canvas id="wmp"></canvas><div class="wml" id="wml"></div>
      <div class="wmc">Relief © Esri</div></div>
    <div class="wmbar"><button class="chip" id="wmplay" type="button">▶︎ Animer</button><input type="range" id="wmh" min="0" max="23" value="15"><b id="wmhl">15 h</b></div>
    <div class="wmleg" id="wmleg"></div>
    <p class="note" id="wmnote">Chargement de la carte…</p></div>`;

  /* projection Web Mercator, en pixels monde au zoom z */
  const wx = (lon, z) => (lon + 180) / 360 * 256 * 2 ** z;
  const wy = (lat, z) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z; };

  M.ventInit = async function (day, place) {
    stop();
    const host = document.getElementById("wm"); if (!host) return;
    const nearP = M.isNear(place, M.PERPIGNAN, 9);
    const c = nearP ? {lat: 42.68, lon: 2.80} : place;          // à Perpignan : côte au bord droit, mer visible
    const lats = [...Array(NI)].map((_, i) => +(c.lat + (-0.36 + 0.09 * i) * Z).toFixed(3));
    const lons = [...Array(NJ)].map((_, j) => +(c.lon + (-0.55 + 0.11 * j) * Z).toFixed(3));
    const pts = lats.flatMap(a => lons.map(b => [a, b]));
    const fr = c.lat > 37 && c.lat < 56 && c.lon > -9 && c.lon < 13;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p => p[0]).join(",")}&longitude=${pts.map(p => p[1]).join(",")}` +
      `&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m&models=${fr ? "meteofrance_seamless" : "best_match"}&timezone=Europe%2FParis&start_date=${day}&end_date=${day}`;
    const note = document.getElementById("wmnote");
    let d;
    try { d = M.asList(await M.getJSON(url, M.ckey("vent", c, day), 60)); }
    catch (e) { note.innerHTML = `<span class="err">Carte du vent indisponible : ${esc(e.message)}</span>`; return; }
    if (d.length !== pts.length) { note.textContent = "Carte du vent : réponse incomplète."; return; }
    const get = (v, h) => lats.map((_, i) => lons.map((_, j) => d[i * NJ + j].hourly[v][h]));
    const H = [...Array(24)].map((_, h) => ({w: get("wind_speed_10m", h), g: get("wind_gusts_10m", h), dir: get("wind_direction_10m", h)}));
    const now = new Date(), today = M.ymd(now);
    let h0 = day === today ? Math.min(23, now.getHours()) : 15;
    if (H[h0].w[0][0] == null) h0 = H.findIndex(x => x.w[0][0] != null);
    if (h0 < 0) { note.textContent = "Aucun modèle de vent fin ne couvre ce jour."; return; }
    const rep = (nearP ? REP_PERPI : [[place.n || "Lieu", place.lat, place.lon]])
      .filter(r => r[1] >= lats[0] && r[1] <= lats[NI - 1] && r[2] >= lons[0] && r[2] <= lons[NJ - 1]);
    G = {lats, lons, H, h: h0, rep, day};
    note.innerHTML = `Couleur = vent moyen. Traînées = sens du vent (elles vont là où il souffle) et vitesse. Étiquettes : <b>moyen / rafales</b> en km/h, rafales colorées comme dans le reste de l'appli. Modèle : ${fr ? "AROME (Météo-France, maille 1,3 à 2,5 km), ARPEGE au-delà" : "meilleur modèle disponible"} ; la carte lisse sur ~5 km, les effets très locaux (couloirs, caps) peuvent être plus forts.`;
    const sl = document.getElementById("wmh"); sl.value = h0;
    sl.oninput = () => { setHour(+sl.value); if (anim && anim.play) togglePlay(); };
    document.getElementById("wmplay").onclick = togglePlay;
    document.getElementById("wmleg").innerHTML = [0, 10, 20, 30, 40, 50, 60, 75, 90].map(v => `<span><i style="background:rgb(${col(v)})"></i>${v}</span>`).join("") + "<span>km/h</span>";
    layout(); start();
  };

  function layout() {
    const host = document.getElementById("wm"); if (!host || !G) return;
    const W = host.clientWidth; if (!W) return;
    const {lats, lons} = G;
    let z = 12, s; for (; z > 5; z--) { s = W / (wx(lons[NJ - 1], z) - wx(lons[0], z)); if (s >= 0.6) break; }
    const x0 = wx(lons[0], z), y0 = wy(lats[NI - 1], z), Hh = Math.round((wy(lats[0], z) - y0) * s);
    host.style.height = Hh + "px";
    G.W = W; G.Hh = Hh; G.px = lon => (wx(lon, z) - x0) * s; G.py = lat => (wy(lat, z) - y0) * s;
    // tuiles du relief (simples images : pas besoin de CORS)
    const t = document.getElementById("wmt"), tx0 = Math.floor(x0 / 256), ty0 = Math.floor(y0 / 256),
      tx1 = Math.floor((x0 + W / s) / 256), ty1 = Math.floor((y0 + Hh / s) / 256); let o = "";
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++)
      o += `<img alt="" src="https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/${z}/${ty}/${tx}" style="left:${(tx * 256 - x0) * s}px;top:${(ty * 256 - y0) * s}px;width:${256 * s + .5}px;height:${256 * s + .5}px">`;
    t.innerHTML = o;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const id of ["wmf", "wmp"]) { const cv = document.getElementById(id); cv.width = W * dpr; cv.height = Hh * dpr; cv.style.width = W + "px"; cv.style.height = Hh + "px"; cv.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0); }
    setHour(G.h);
  }

  /* vent interpolé (bilinéaire sur u, v) en un point écran */
  function field(x, y) {
    const {lats, lons, cur} = G;
    const fj = x / G.W * (NJ - 1), fi = (1 - y / G.Hh) * (NI - 1);   // approximation linéaire : suffisante sur 40 km
    const j = Math.max(0, Math.min(NJ - 2, Math.floor(fj))), i = Math.max(0, Math.min(NI - 2, Math.floor(fi)));
    const a = Math.max(0, Math.min(1, fi - i)), b = Math.max(0, Math.min(1, fj - j));
    const L = (m) => m[i][j] * (1 - a) * (1 - b) + m[i][j + 1] * (1 - a) * b + m[i + 1][j] * a * (1 - b) + m[i + 1][j + 1] * a * b;
    return {u: L(cur.u), v: L(cur.v), w: L(cur.w), g: L(cur.g)};
  }

  function setHour(h) {
    if (!G || !G.W) return;
    G.h = h; const X = G.H[h];
    const u = X.w.map((r, i) => r.map((w, j) => -(w || 0) * Math.sin(X.dir[i][j] * Math.PI / 180)));
    const v = X.w.map((r, i) => r.map((w, j) => -(w || 0) * Math.cos(X.dir[i][j] * Math.PI / 180)));
    G.cur = {u, v, w: X.w.map(r => r.map(x => x || 0)), g: X.g.map(r => r.map(x => x || 0))};
    document.getElementById("wmhl").textContent = h + " h";
    // champ coloré (cases de 6 px)
    const f = document.getElementById("wmf").getContext("2d"), st = 6;
    f.clearRect(0, 0, G.W, G.Hh);
    for (let y = 0; y < G.Hh; y += st) for (let x = 0; x < G.W; x += st) { f.fillStyle = `rgb(${col(field(x + st / 2, y + st / 2).w)})`; f.fillRect(x, y, st, st); }
    // étiquettes
    document.getElementById("wml").innerHTML = G.rep.map(([n, la, lo]) => {
      const x = G.px(lo), y = G.py(la), p = field(x, y);
      return `<div class="wmlab${x > G.W - 90 ? " rt" : ""}" style="left:${x}px;top:${y}px"><i></i><span>${esc(n)}</span><b>${r0(p.w)}<em style="background:${gcol(p.g)}">${r0(p.g)}</em></b></div>`;
    }).join("");
    document.getElementById("wmp").getContext("2d").clearRect(0, 0, G.W, G.Hh);
  }

  function start() {
    const N = Math.round(G.W * G.Hh / 260), P = [];
    const born = p => { p.x = Math.random() * G.W; p.y = Math.random() * G.Hh; p.a = 0; p.life = 30 + Math.random() * 40; return p; };
    for (let k = 0; k < N; k++) { const p = born({}); p.a = Math.random() * p.life; P.push(p); }
    const K = 0.045 * G.W / 400;                 // px par image et par km/h
    anim = {play: false, last: 0, raf: 0};
    const ctx = document.getElementById("wmp").getContext("2d");
    const frame = (t) => {
      const host = document.getElementById("wm");
      if (!host || !host.isConnected) return stop();
      anim.raf = requestAnimationFrame(frame);
      if (document.hidden || host.offsetParent === null) return;
      if (anim.play && t - anim.last > 900) { anim.last = t; let h = G.h + 1; if (h > 20 || G.H[h].w[0][0] == null) h = 7; document.getElementById("wmh").value = h; setHour(h); }
      ctx.globalCompositeOperation = "destination-in"; ctx.fillStyle = "rgba(0,0,0,.9)"; ctx.fillRect(0, 0, G.W, G.Hh);
      ctx.globalCompositeOperation = "source-over"; ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1.2; ctx.beginPath();
      for (const p of P) {
        const f = field(p.x, p.y), sp = Math.hypot(f.u, f.v), m = Math.max(sp, 6) / Math.max(sp, 1e-6);  // vitesse visuelle mini : on lit le sens même par vent calme
        const nx = p.x + f.u * m * K, ny = p.y - f.v * m * K;
        ctx.moveTo(p.x, p.y); ctx.lineTo(nx, ny); p.x = nx; p.y = ny; p.a++;
        if (p.a > p.life || nx < 0 || ny < 0 || nx > G.W || ny > G.Hh) born(p);
      }
      ctx.stroke();
    };
    anim.raf = requestAnimationFrame(frame);
  }
  function stop() { if (anim) cancelAnimationFrame(anim.raf); anim = null; }
  function togglePlay() { if (!anim) return; anim.play = !anim.play; document.getElementById("wmplay").textContent = anim.play ? "❚❚ Pause" : "▶︎ Animer"; }
  M.ventRedraw = () => { if (G && document.getElementById("wm") && document.getElementById("wm").clientWidth !== G.W) layout(); };
})();
