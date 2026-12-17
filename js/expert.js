/* Onglet « Expert » : ce que regardent les passionnés (Meteociel, Infoclimat, Keraunos, Estofex), recalculé ici.
   1. Émagramme (Skew-T) du lieu à l'heure choisie, avec la particule soulevée, la base des nuages et les indices.
   2. Coupe verticale sur 72 h : humidité par étage (couches nuageuses), isotherme 0 °C, vent en altitude.
   3. Indices orageux heure par heure (CAPE, CIN, LI, cisaillement, eau précipitable, K, TT) et synthèse par jour.
   4. Diagrammes d'ensemble 15 jours : T 850 hPa, géopotentiel 500 hPa, pression (ECMWF-ENS 51 + GEFS 31 scénarios).
   5. Carte d'altitude Europe : géopotentiel 500 hPa (lignes) + température 850 hPa (couleurs), ou pression au sol.
   Données Open-Meteo. Les seuils affichés sont des repères usuels de prévision, pas des règles. */
(function () {
const {$, esc, r0, r1, mn, mx, DIR} = M;
const LV = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200];
const MOD = [["ecmwf_ifs025", "ECMWF"], ["icon_seamless", "ICON"], ["gfs_seamless", "GFS"], ["meteofrance_seamless", "ARPEGE/AROME"]];
const SURF = "temperature_2m,dew_point_2m,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cape,lifted_index,convective_inhibition,freezing_level_height,boundary_layer_height,total_column_integrated_water_vapour";
const PV = ["temperature", "dew_point", "relative_humidity", "wind_speed", "wind_direction", "geopotential_height"];
let D = null, mod = M.store.get("meteo.xmod", "ecmwf_ifs025"), hIdx = null, synT = 0, synVar = "z500", SYN = null, ENS = null;

/* ---------- thermodynamique (formules de Bolton 1980 et adiabatique saturée intégrée) ---------- */
const Rd = 287.04, Cp = 1005.7, Lv = 2.501e6, EPS = 0.622, K0 = 273.15;
const es = T => 6.112 * Math.exp(17.67 * T / (T + 243.5));              // hPa, T en °C
const wmix = (T, p) => EPS * es(T) / (p - es(T));                          // kg/kg
const tv = (T, Td, p) => (T + K0) * (1 + 0.61 * wmix(Td, p)) - K0;          // température virtuelle °C
function lcl(T, Td, p) { const Tk = T + K0, Dk = Td + K0, Tl = 1 / (1 / (Dk - 56) + Math.log(Tk / Dk) / 800) + 56; return {T: Tl - K0, p: p * Math.pow(Tl / Tk, 3.5)}; }
function moistStep(T, p, p2) {                                              // dT/dp le long de l'adiabatique saturée
  const f = (T, p) => { const Tk = T + K0, r = wmix(T, p); return (Rd * Tk + Lv * r) / (Cp + Lv * Lv * r * EPS / (Rd * Tk * Tk)) / p; };
  const h = p2 - p, k1 = f(T, p), k2 = f(T + h / 2 * k1, p + h / 2), k3 = f(T + h / 2 * k2, p + h / 2), k4 = f(T + h * k3, p2);
  return T + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4);
}
/* courbe de la particule soulevée depuis (T, Td, p0) : adiabatique sèche jusqu'à la condensation, puis saturée */
function parcel(T, Td, p0, pTop = 200) {
  const L = lcl(T, Td, p0), out = [];
  for (let p = p0; p >= pTop; p -= 5) {
    if (p >= L.p) out.push([p, (T + K0) * Math.pow(p / p0, 0.2857) - K0]);
    else { let t = L.T, q = L.p; while (q - 5 > p) { t = moistStep(t, q, q - 5); q -= 5; } t = moistStep(t, q, p); out.push([p, t]); }
  }
  return {pts: out, L};
}
const tAt = (pts, p) => { for (let i = 1; i < pts.length; i++) if (pts[i][0] <= p) { const [p0, t0] = pts[i - 1], [p1, t1] = pts[i]; return t0 + (t1 - t0) * (Math.log(p / p0) / Math.log(p1 / p0)); } return null; };

/* profil d'une heure : niveaux au-dessus du sol seulement */
function profile(i) {
  const h = D.loc.hourly, ps = h.surface_pressure[i];
  const lev = LV.filter(p => p < ps - 2).map(p => ({p, T: h[`temperature_${p}hPa`][i], Td: h[`dew_point_${p}hPa`][i], rh: h[`relative_humidity_${p}hPa`][i],
    w: h[`wind_speed_${p}hPa`][i], d: h[`wind_direction_${p}hPa`][i], z: h[`geopotential_height_${p}hPa`][i]})).filter(l => l.T != null);
  const sfc = {p: ps, T: h.temperature_2m[i], Td: h.dew_point_2m[i], w: h.wind_speed_10m[i], d: h.wind_direction_10m[i], z: D.loc.elevation};
  return {sfc, lev, all: [sfc].concat(lev)};
}
const lvl = (P, p) => P.lev.find(l => l.p === p);
const zAtP = (P, p) => { const a = P.all; for (let k = 1; k < a.length; k++) if (a[k].p <= p) { const f = Math.log(p / a[k - 1].p) / Math.log(a[k].p / a[k - 1].p); return a[k - 1].z + (a[k].z - a[k - 1].z) * f; } return null; };
const uv = (w, d) => [-w * Math.sin(d * Math.PI / 180), -w * Math.cos(d * Math.PI / 180)];
function windAtZ(P, z) { const a = P.all.filter(l => l.w != null && l.z != null); for (let k = 1; k < a.length; k++) if (a[k].z >= z) { const f = (z - a[k - 1].z) / (a[k].z - a[k - 1].z), u0 = uv(a[k - 1].w, a[k - 1].d), u1 = uv(a[k].w, a[k].d); return [u0[0] + (u1[0] - u0[0]) * f, u0[1] + (u1[1] - u0[1]) * f]; } return null; }

/* indices calculés depuis le profil + ceux fournis par le modèle */
function indices(i) {
  const P = profile(i), h = D.loc.hourly, o = {P};
  const l850 = lvl(P, 850), l700 = lvl(P, 700), l500 = lvl(P, 500);
  if (l850 && l700 && l500) {
    o.K = (l850.T - l500.T) + l850.Td - (l700.T - l700.Td);
    o.TT = l850.T + l850.Td - 2 * l500.T;
    const pc = parcel(l850.T, l850.Td, 850, 500); o.SI = l500.T - pc.pts[pc.pts.length - 1][1];
    o.LR = (l850.T - l500.T) / ((l500.z - l850.z) / 1000);
  }
  const pc = parcel(P.sfc.T, P.sfc.Td, P.sfc.p); o.pc = pc;
  const zl = zAtP(P, pc.L.p); o.base = zl != null ? zl - D.loc.elevation : null;
  const w0 = uv(P.sfc.w, P.sfc.d), w6 = windAtZ(P, D.loc.elevation + 6000), w1 = windAtZ(P, D.loc.elevation + 1000);
  o.sh6 = w6 ? Math.hypot(w6[0] - w0[0], w6[1] - w0[1]) : null; o.sh1 = w1 ? Math.hypot(w1[0] - w0[0], w1[1] - w0[1]) : null;
  o.cape = h.cape[i]; o.cin = h.convective_inhibition ? h.convective_inhibition[i] : null; o.li = h.lifted_index[i];
  o.pw = h.total_column_integrated_water_vapour ? h.total_column_integrated_water_vapour[i] : null;
  o.pbl = h.boundary_layer_height ? h.boundary_layer_height[i] : null; o.iso0 = h.freezing_level_height[i];
  return o;
}
/* couleurs de repère : vert = calme, jaune = à surveiller, orange = marqué, rouge = fort */
const LEV = ["#2e9e6a", "#e0b43a", "#f07a2e", "#d9473b"];
const grade = {
  cape: v => v == null ? -1 : v < 300 ? 0 : v < 1000 ? 1 : v < 2000 ? 2 : 3,
  cin: v => v == null ? -1 : v > -25 ? 2 : v > -100 ? 1 : 0,                   // faible inhibition = déclenchement facile
  li: v => v == null ? -1 : v > 0 ? 0 : v > -2 ? 1 : v > -5 ? 2 : 3,
  sh6: v => v == null ? -1 : v < 35 ? 0 : v < 55 ? 1 : v < 75 ? 2 : 3,          // km/h (20 m/s ≈ 72 km/h)
  pw: v => v == null ? -1 : v < 20 ? 0 : v < 30 ? 1 : v < 40 ? 2 : 3,
  K: v => v == null ? -1 : v < 20 ? 0 : v < 30 ? 1 : v < 35 ? 2 : 3,
  TT: v => v == null ? -1 : v < 44 ? 0 : v < 50 ? 1 : v < 55 ? 2 : 3,
  SI: v => v == null ? -1 : v > 3 ? 0 : v > 0 ? 1 : v > -3 ? 2 : 3,
};
const cell = (k, v, txt) => { const g = grade[k](v); return `<td${g >= 0 ? ` style="background:${LEV[g]}22;color:${g >= 2 ? LEV[g] : "inherit"};font-weight:${g >= 2 ? 700 : 400}"` : ""}>${v == null ? "–" : txt}</td>`; };

/* ---------- chargement ---------- */
async function load(S) {
  const day = S.date, end = M.addDays(day, 2), p = S.place;
  hIdx = null;
  $("v-expert").innerHTML = shell();
  bind();
  M.status("Chargement du profil vertical…");
  const vars = SURF + "," + PV.flatMap(v => LV.map(l => `${v}_${l}hPa`)).join(",");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&hourly=${vars}&models=${mod}&timezone=Europe%2FParis&start_date=${day}&end_date=${end}`;
  try { const loc = await M.getJSON(url, M.ckey("x." + mod, p, day), 60); D = {loc, S: {...S}, day}; M.status(""); }
  catch (e) { M.err("Profil vertical : " + e.message); D = null; }
  if (D) render();
  loadEns(S);
}
function shell() {
  return `<div class="card"><h2>${M.icon("g_temp", 22)} Analyse experte</h2>
    <p class="note">Les outils des passionnés (Meteociel, Infoclimat, Keraunos, Estofex), recalculés pour ton lieu. Chaque bloc a sa notice « Comment lire ». Commence par l'émagramme : c'est la radiographie de l'atmosphère au-dessus de toi.</p>
    <div class="chips" id="xMod">${MOD.map(([k, t]) => `<button class="chip" type="button" data-k="${k}" aria-pressed="${k === mod}">${t}</button>`).join("")}</div>
    <p class="note">Modèle utilisé pour l'émagramme, la coupe et les indices. ARPEGE/AROME : très fin sur 2 jours, mais pas tous les indices.</p></div>
  <div class="card"><h2>Émagramme (Skew-T)</h2><div class="xrow"><input type="range" id="xH" min="0" max="71" value="0"><b id="xHl"></b></div>
    <div class="skw"><svg id="xSkew"></svg></div><div id="xIdx" class="xidx"></div>
    <details class="how"><summary>Comment lire l'émagramme</summary>
      <p>Axe vertical : la pression (en bas le sol, en haut ~12 km). Les lignes de température sont <b>penchées vers la droite</b> (d'où « skew-T ») pour que le profil tienne sur la page.</p>
      <p><b style="color:#d9473b">Courbe rouge</b> : température de l'air. <b style="color:#2f7fc1">Courbe bleue</b> : point de rosée. Là où les deux se touchent, l'air est saturé : <b>nuage</b>. Là où elles s'écartent : air sec.</p>
      <p><b>Pointillés noirs</b> : une bulle d'air soulevée depuis le sol. Elle refroidit vite (air sec) jusqu'à la <b>base des nuages</b> (trait vert), puis moins vite. Si elle devient plus chaude que l'air autour (zone orange), elle monte toute seule : c'est l'énergie des averses et orages (CAPE). Zone bleue : le « couvercle » qui l'en empêche (CIN).</p>
      <p>À droite : le vent à chaque étage (flèche = où il va, chiffre en km/h). Un vent qui tourne et forcit avec l'altitude organise les orages.</p>
      <p>Source des formules : Bolton (1980) pour la condensation, adiabatique saturée intégrée pas à pas. Tracé de référence : le « Skew-T log-P » des services météo (NWS, Météo-France).</p></details></div>
  <div class="card"><h2>Coupe verticale, 72 h</h2><div class="skw"><svg id="xCut"></svg></div>
    <details class="how"><summary>Comment lire la coupe</summary>
      <p>Le temps défile de gauche à droite, l'altitude monte de bas en haut. Le <b>gris</b> montre l'air proche de la saturation (humidité ≥ 80 %, puis 90 % et 100 % de plus en plus foncé) : ce sont les couches de nuages. Un gris qui touche le sol = brouillard, bruine ou pluie probable.</p>
      <p><b style="color:#2f7fc1">Ligne bleue</b> : isotherme 0 °C (au-dessus il gèle). Flèches : vent à 850, 700, 500 et 300 hPa (≈ 1,5 / 3 / 5,5 / 9 km). C'est l'équivalent des « coupes » des sites passionnés, pour suivre l'arrivée d'une perturbation : les nuages descendent du haut (cirrus, puis altostratus) avant la pluie.</p></details></div>
  <div class="card"><h2>Indices orageux</h2><div id="xTab" class="xtab"></div>
    <details class="how"><summary>Comment lire les indices</summary>
      <p><b>CAPE</b> (J/kg) : énergie disponible pour les courants ascendants. &lt; 300 faible, 300-1000 modérée, 1000-2000 forte, &gt; 2000 très forte.</p>
      <p><b>CIN</b> (J/kg) : le couvercle. Proche de 0 : l'orage se déclenche facilement ; sous -100 : il faut un fort forçage (relief, front). Le relief des Pyrénées sert souvent de déclencheur.</p>
      <p><b>LI</b> (lifted index, °C) : négatif = instable ; sous -5 très instable. <b>K</b> : &gt; 30 orages probables (masse d'air humide). <b>TT</b> (Total Totals) : &gt; 50 orages possibles, &gt; 55 forts. <b>SI</b> (Showalter) : négatif = instable au-dessus de 1 500 m.</p>
      <p><b>Cisaillement 0-6 km</b> (km/h) : différence de vent entre le sol et 6 km. &gt; 55 km/h : orages organisés (multicellules) ; &gt; 75 km/h (≈ 40 nœuds) : supercellules possibles si l'énergie est là.</p>
      <p><b>Eau précipitable</b> (mm) : toute la vapeur de la colonne si elle tombait. &gt; 30 mm en Méditerranée : pluies intenses possibles (épisodes cévenols/méditerranéens).</p>
      <p>Repères usuels tirés de la prévision des orages (NWS, Estofex, guide Keraunos). Aucun indice seul ne suffit : il faut énergie + humidité + déclencheur, et le cisaillement pour la violence.</p></details></div>
  <div class="card"><h2>Diagrammes d'ensemble, 15 jours</h2><div class="chips" id="xEns">${[["t850", "T 850 hPa"], ["z500", "Géopotentiel 500"], ["msl", "Pression"]].map(([k, t], j) => `<button class="chip" type="button" data-k="${k}" aria-pressed="${j === 0}">${t}</button>`).join("")}</div>
    <svg class="ch" id="xEc"></svg><div class="read" id="xEr"></div><p class="note" id="xEn">Chargement des 82 scénarios…</p>
    <details class="how"><summary>Comment lire les diagrammes</summary>
      <p>Chaque fil gris est un scénario (51 ECMWF + 31 GFS), lancé avec un état de départ légèrement différent. Trait épais : la moyenne. <b>Fils serrés = prévision fiable ; fils éparpillés = incertitude</b>. C'est le célèbre « spaghetti » de Meteociel.</p>
      <p><b>T 850 hPa</b> (≈ 1 500 m) : la température de la masse d'air sans les effets du sol. Repères hiver : &lt; 0 °C neige possible à basse altitude en plaine du nord, &lt; -5 °C froid marqué. <b>Géopotentiel 500</b> (dam) : haut = anticyclone et beau temps, bas = goutte froide ou creux (instabilité) ; 552 dam ≈ limite air froid / doux. <b>Pression</b> au niveau de la mer : &lt; 1005 hPa dépression, &gt; 1025 anticyclone.</p></details></div>
  <div class="card"><h2>Carte d'altitude, Europe</h2><div class="chips" id="xSynV">${[["z500", "Géopotentiel 500 + T 850"], ["msl", "Pression au sol"]].map(([k, t]) => `<button class="chip" type="button" data-k="${k}" aria-pressed="${k === synVar}">${t}</button>`).join("")}</div>
    <div class="syn" id="xSyn"><div class="wmt" id="xSynT"></div><canvas id="xSynC"></canvas><button class="btn" id="xSynGo" type="button">Afficher la carte (≈ 190 appels du quota)</button></div>
    <div class="xrow"><input type="range" id="xSynH" min="0" max="20" value="0" disabled><b id="xSynL"></b></div>
    <div class="wmleg" id="xSynLeg"></div>
    <details class="how"><summary>Comment lire la carte</summary>
      <p>La carte « reine » des passionnés. <b>Lignes</b> : géopotentiel 500 hPa (altitude de la surface 500 hPa, en décamètres, vers 5 500 m). Le vent d'altitude suit ces lignes, d'ouest en est le plus souvent ; plus elles sont serrées, plus il est fort (courant-jet). Un <b>creux</b> (lignes en U vers le sud) ou une <b>goutte froide</b> (cercle fermé bas) annonce de l'instabilité à son avant ; une <b>dorsale</b> (lignes en ∩) = beau temps.</p>
      <p><b>Couleurs</b> : température à 850 hPa (≈ 1 500 m), bleu froid, orange chaud. On y voit les advections : air froid qui descend, air chaud qui remonte.</p>
      <p><b>Pression au sol</b> : les isobares (tous les 4 hPa). Vent presque parallèle aux isobares, dépression à gauche dans le sens du vent. Isobares serrées sur le golfe du Lion = tramontane forte.</p>
      <p>Modèle ECMWF IFS (0,25°), toutes les 6 h sur 5 jours, sur une grille de 2,5° : les détails fins (fronts) n'y sont pas.</p></details></div>`;
}
function bind() {
  $("xMod").onclick = e => { const b = e.target.closest("button"); if (!b) return; mod = b.dataset.k; M.store.set("meteo.xmod", mod); load(M.S); };
  $("xH").oninput = () => { hIdx = +$("xH").value; drawSkew(); };
  $("xEns").onclick = e => { const b = e.target.closest("button"); if (!b) return; $("xEns").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); ENS && (ENS.v = b.dataset.k); drawEns(); };
  $("xSynV").onclick = e => { const b = e.target.closest("button"); if (!b) return; synVar = b.dataset.k; $("xSynV").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); drawSyn(); };
  $("xSynGo").onclick = loadSyn;
  $("xSynH").oninput = () => { synT = +$("xSynH").value; drawSyn(); };
}
function render() {
  const t = D.loc.hourly.time, now = new Date(), today = M.ymd(now);
  if (hIdx == null) hIdx = D.day === today ? Math.min(t.length - 1, now.getHours()) : Math.max(0, t.findIndex(x => x.endsWith("15:00")));
  $("xH").max = t.length - 1; $("xH").value = hIdx;
  drawSkew(); drawCut(); drawTab();
}
const lab = s => new Date(s).toLocaleDateString("fr-FR", {weekday: "short"}) + " " + +s.slice(11, 13) + " h";

/* ---------- 1. émagramme ---------- */
function drawSkew() {
  if (!D) return;
  const svg = $("xSkew"), W = svg.clientWidth || svg.parentNode.clientWidth || 340, H = Math.round(Math.min(560, Math.max(380, W * 1.05)));
  const I = indices(hIdx), P = I.P, L = 44, R = 56, T = 10, B = 24, pB = 1050, pT = 200;
  $("xHl").textContent = lab(D.loc.hourly.time[hIdx]);
  const Y = p => H - B - (H - T - B) * Math.log(pB / p) / Math.log(pB / pT);
  const X = (t, p) => L + (W - L - R) * (t + 40) / 80 + 0.9 * (Y(pB) - Y(p));   // isothermes penchées d'environ 45°
  let s = `<defs><clipPath id="xcl"><rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}"/></clipPath></defs><g clip-path="url(#xcl)">`;
  for (let t = -100; t <= 50; t += 10) s += `<line x1="${X(t, pB)}" y1="${Y(pB)}" x2="${X(t, pT)}" y2="${Y(pT)}" stroke="${t === 0 ? "#7fb2e5" : "#e3e9ee"}" stroke-width="${t === 0 ? 1.4 : 1}"/>`;
  for (let th = -30; th <= 150; th += 10) { let d = ""; for (let p = pB; p >= pT; p -= 25) { const t = (th + K0) * Math.pow(p / 1000, 0.2857) - K0; d += (d ? "L" : "M") + X(t, p) + "," + Y(p); } s += `<path d="${d}" fill="none" stroke="#f1dccb" stroke-dasharray="2 3"/>`; }
  for (let t0 = -10; t0 <= 30; t0 += 5) { let t = t0, d = `M${X(t, 1000)},${Y(1000)}`; for (let p = 1000; p > pT; p -= 10) { t = moistStep(t, p, p - 10); d += `L${X(t, p - 10)},${Y(p - 10)}`; } s += `<path d="${d}" fill="none" stroke="#d6ead9" stroke-dasharray="4 3"/>`; }
  // zones CAPE (orange) et CIN (bleu) entre particule et environnement
  const env = P.all.map(l => [l.p, tv(l.T, l.Td, l.p)]), pc = I.pc.pts.map(([p, t]) => [p, t]);
  let pos = "", neg = "", started = false;
  for (const [p, tp] of pc) { const te = tAt(env, p); if (te == null) continue;
    const tpv = p > I.pc.L.p ? tv(tp, P.sfc.Td, p) : tv(tp, tp, p);
    if (tpv > te) { started = true; pos += `<line x1="${X(te, p)}" x2="${X(tpv, p)}" y1="${Y(p)}" y2="${Y(p)}" stroke="#f4a259" stroke-width="2.4" opacity=".55"/>`; }
    else if (!started) neg += `<line x1="${X(tpv, p)}" x2="${X(te, p)}" y1="${Y(p)}" y2="${Y(p)}" stroke="#7fb2e5" stroke-width="2.4" opacity=".4"/>`; }
  s += neg + pos;
  const line = (k, c, w) => `<path d="${P.all.map((l, j) => (j ? "L" : "M") + X(l[k], l.p) + "," + Y(l.p)).join("")}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/>`;
  s += line("Td", "#2f7fc1", 2.6) + line("T", "#d9473b", 2.6);
  s += `<path d="${pc.map(([p, t], j) => (j ? "L" : "M") + X(t, p) + "," + Y(p)).join("")}" fill="none" stroke="#1d2731" stroke-width="1.4" stroke-dasharray="5 4"/>`;
  s += `<line x1="${L}" x2="${W - R}" y1="${Y(I.pc.L.p)}" y2="${Y(I.pc.L.p)}" stroke="#2e9e6a" stroke-width="1.6"/></g>`;
  // axes : pression + altitude approximative ; vent à droite
  [1000, 850, 700, 500, 400, 300, 250, 200].forEach(p => { const z = zAtP(P, p); s += `<text x="${L - 4}" y="${Y(p)}" text-anchor="end">${p}</text>${z != null ? `<text x="${L - 4}" y="${Y(p) + 11}" text-anchor="end" fill="#8795a1" font-size="9">${r1(z / 1000)} km</text>` : ""}`;
    const l = lvl(P, p); if (l && l.w != null) s += `<g transform="translate(${W - R + 16},${Y(p)}) rotate(${(l.d + 180) % 360})"><path d="M0,7 L0,-7 M-4,-2 L0,-7 L4,-2" stroke="${M.gcol(l.w)}" stroke-width="2" fill="none"/></g><text x="${W - R + 28}" y="${Y(p) + 4}">${r0(l.w)}</text>`; });
  for (let t = -40; t <= 40; t += 10) { const x = X(t, pB); if (x > L && x < W - R) s += `<text x="${x}" y="${H - 6}" text-anchor="middle">${t}°</text>`; }
  s += `<text x="${L + 4}" y="${Y(I.pc.L.p) - 4}" fill="#2e9e6a">base ≈ ${I.base != null ? r0(Math.max(0, I.base) / 50) * 50 + " m" : "?"}</text>`;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("height", H); svg.innerHTML = s;
  const g = (k, v, txt, nm, help) => { const gg = grade[k] ? grade[k](v) : -1; return `<div><span>${nm}</span><b style="color:${gg >= 2 ? LEV[gg] : "inherit"}">${v == null ? "–" : txt}</b><small>${help}</small></div>`; };
  $("xIdx").innerHTML = [
    g("cape", I.cape, r0(I.cape) + " J/kg", "CAPE", "énergie des orages"), g("cin", I.cin, r0(I.cin) + " J/kg", "CIN", "couvercle"),
    g("li", I.li, r1(I.li), "LI", "négatif = instable"), g("K", I.K, r0(I.K), "Indice K", "> 30 orages probables"),
    g("TT", I.TT, r0(I.TT), "Total Totals", "> 50 orages possibles"), g("SI", I.SI, r1(I.SI), "Showalter", "négatif = instable"),
    g("sh6", I.sh6, r0(I.sh6) + " km/h", "Cisaillement 0-6 km", "> 55 orages organisés"), g("pw", I.pw, r0(I.pw) + " mm", "Eau précipitable", "> 30 pluies fortes"),
    `<div><span>Base des nuages</span><b>${I.base != null ? r0(Math.max(0, I.base) / 50) * 50 + " m" : "–"}</b><small>bulle soulevée du sol</small></div>`,
    `<div><span>Gradient 850-500</span><b>${I.LR != null ? r1(I.LR) + " °C/km" : "–"}</b><small>> 7 : air très instable</small></div>`,
    `<div><span>Isotherme 0 °C</span><b>${I.iso0 != null ? r0(I.iso0 / 50) * 50 + " m" : "–"}</b><small>altitude du gel</small></div>`,
    `<div><span>Couche de mélange</span><b>${I.pbl != null ? r0(I.pbl / 50) * 50 + " m" : "–"}</b><small>brassage depuis le sol</small></div>`].join("");
}

/* ---------- 2. coupe verticale ---------- */
function drawCut() {
  const svg = $("xCut"), W = svg.clientWidth || 340, H = 300, L = 40, R = 10, T = 10, B = 24, h = D.loc.hourly, n = h.time.length;
  const LVc = LV.filter(p => p >= 300), pB = 1000, pT = 300;
  const X = i => L + (W - L - R) * i / (n - 1), Y = p => H - B - (H - T - B) * Math.log(pB / p) / Math.log(pB / pT);
  let s = "";
  const cw = (W - L - R) / (n - 1);
  for (let i = 0; i < n; i++) for (let k = 0; k < LVc.length; k++) {
    const p = LVc[k], rh = h[`relative_humidity_${p}hPa`][i]; if (rh == null || rh < 80) continue;
    const pa = k ? Math.sqrt(p * LVc[k - 1]) : pB, pb = k < LVc.length - 1 ? Math.sqrt(p * LVc[k + 1]) : pT;
    s += `<rect x="${X(i) - cw / 2}" y="${Y(pb)}" width="${cw + .6}" height="${Y(pa) - Y(pb)}" fill="${rh >= 99 ? "#5d6b78" : rh >= 90 ? "#8d9aa6" : "#c3ccd4"}"/>`;
  }
  // isotherme 0 °C : où la température passe sous 0 en montant
  let d = "";
  for (let i = 0; i < n; i++) { let pz = null;
    for (let k = 1; k < LVc.length; k++) { const a = h[`temperature_${LVc[k - 1]}hPa`][i], b = h[`temperature_${LVc[k]}hPa`][i]; if (a != null && b != null && a >= 0 && b < 0) { pz = LVc[k - 1] * Math.pow(LVc[k] / LVc[k - 1], a / (a - b)); break; } }
    if (pz == null) { const a = h[`temperature_${LVc[0]}hPa`][i]; if (a != null && a < 0) pz = pB; }
    if (pz != null) d += (d && !d.endsWith("|") ? "L" : "M") + X(i) + "," + Y(pz); else d += "|"; }
  s += `<path d="${d.replace(/\|/g, "")}" fill="none" stroke="#2f7fc1" stroke-width="2.2"/>`;
  const ast = Math.max(3, Math.ceil(16 / cw));   // une flèche tous les ~16 px
  [850, 700, 500, 300].forEach(p => { for (let i = 0; i < n; i += ast) { const w = h[`wind_speed_${p}hPa`][i], dd = h[`wind_direction_${p}hPa`][i]; if (w == null) continue;
    s += `<g transform="translate(${X(i)},${Y(p)}) rotate(${(dd + 180) % 360})"><path d="M0,6 L0,-6 M-3,-2 L0,-6 L3,-2" stroke="${M.gcol(w)}" stroke-width="1.8" fill="none"/></g>`; } });
  [1000, 850, 700, 500, 300].forEach(p => s += `<text x="${L - 4}" y="${Y(p) + 4}" text-anchor="end">${p}</text><line x1="${L}" x2="${W - R}" y1="${Y(p)}" y2="${Y(p)}" stroke="#eef2f5"/>`);
  h.time.forEach((t, i) => { const hh = +t.slice(11, 13); if (hh === 0) s += `<line x1="${X(i)}" x2="${X(i)}" y1="${T}" y2="${H - B}" stroke="#cfd8df"/><text x="${X(i) + 3}" y="${H - 6}">${new Date(t).toLocaleDateString("fr-FR", {weekday: "short"})}</text>`; else if (hh === 12) s += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle" fill="#8795a1">12 h</text>`; });
  s += `<line x1="${X(hIdx)}" x2="${X(hIdx)}" y1="${T}" y2="${H - B}" stroke="#f6b73c" stroke-width="2" stroke-dasharray="3 3"/>`;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("height", H); svg.innerHTML = s;
}

/* ---------- 3. tableau des indices ---------- */
function drawTab() {
  const h = D.loc.hourly, rows = [], days = {};
  for (let i = 0; i < h.time.length; i += 3) {
    const I = indices(i); rows.push([h.time[i], I]);
    const d = h.time[i].slice(0, 10); (days[d] = days[d] || []).push(I);
  }
  const syn = Object.entries(days).map(([d, a]) => {
    const cape = mx(a.map(x => x.cape)), li = mn(a.map(x => x.li)), sh = mx(a.map(x => x.sh6)), pw = mx(a.map(x => x.pw)), k = mx(a.map(x => x.K));
    const lvl = (cape ?? 0) >= 1000 && (li ?? 9) <= -3 ? 3 : (cape ?? 0) >= 500 || (li ?? 9) <= -2 || (k ?? 0) >= 30 ? 2 : (cape ?? 0) >= 150 || (li ?? 9) < 0 ? 1 : 0;
    const t = ["Pas d'orage attendu", "Averses ou orage isolé possibles", "Orages possibles", "Orages probables, parfois forts"][lvl];
    const plus = [sh != null && sh >= 55 && lvl >= 2 ? "cisaillement marqué : orages organisés" : "", pw != null && pw >= 30 ? "air très humide : pluies intenses possibles" : ""].filter(Boolean).join(" ; ");
    return `<div class="xsyn"><b>${esc(new Date(d + "T12:00").toLocaleDateString("fr-FR", {weekday: "long", day: "numeric"}))}</b> <span style="color:${LEV[lvl]};font-weight:700">${t}</span>${plus ? `<small>${esc(plus)}</small>` : ""}</div>`;
  }).join("");
  $("xTab").innerHTML = syn + `<div class="xscroll"><table><tr><th>Heure</th><th>CAPE</th><th>CIN</th><th>LI</th><th>K</th><th>TT</th><th>Cis. 0-6</th><th>Eau préc.</th><th>Base</th></tr>` +
    rows.map(([t, I]) => `<tr><td>${esc(lab(t))}</td>${cell("cape", I.cape, r0(I.cape))}${cell("cin", I.cin, r0(I.cin))}${cell("li", I.li, r1(I.li))}${cell("K", I.K, r0(I.K))}${cell("TT", I.TT, r0(I.TT))}${cell("sh6", I.sh6, r0(I.sh6))}${cell("pw", I.pw, r0(I.pw))}<td>${I.base != null ? r0(Math.max(0, I.base) / 50) * 50 : "–"}</td></tr>`).join("") + `</table></div>
    <p class="note">Synthèse : règle simple de l'appli (CAPE, LI, K), à confronter au ciel. « – » : indice non fourni par ce modèle.</p>`;
}

/* ---------- 4. diagrammes d'ensemble ---------- */
async function loadEns(S) {
  const p = S.place;
  const url = `https://ensemble-api.open-meteo.com/v1/ensemble?latitude=${p.lat}&longitude=${p.lon}&hourly=temperature_850hPa,geopotential_height_500hPa,pressure_msl&models=ecmwf_ifs025,gfs025&forecast_days=15&timezone=Europe%2FParis`;
  try { const d = await M.getJSON(url, M.ckey("xens", p, M.ymd(new Date())), 180); ENS = {d, v: ENS ? ENS.v : "t850"}; drawEns(); }
  catch (e) { $("xEn").innerHTML = `<span class="err">Ensembles indisponibles : ${esc(e.message)}</span>`; }
}
function drawEns() {
  if (!ENS) return;
  const h = ENS.d.hourly, key = {t850: "temperature_850hPa", z500: "geopotential_height_500hPa", msl: "pressure_msl"}[ENS.v], div = ENS.v === "z500" ? 10 : 1;
  const idx = h.time.map((t, i) => i).filter(i => +h.time[i].slice(11, 13) % 6 === 0);
  const mem = Object.keys(h).filter(k => k.startsWith(key + "_"));
  const ser = mem.map(k => idx.map(i => h[k][i] == null ? null : h[k][i] / div));
  const mean = idx.map((_, j) => { const v = ser.map(s => s[j]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
  const q = (j, f) => { const v = ser.map(s => s[j]).filter(x => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor(f * (v.length - 1))] : null; };
  const lo = idx.map((_, j) => q(j, .1)), hi = idx.map((_, j) => q(j, .9));
  const hrs = idx.map(i => +h.time[i].slice(11, 13) === 0 ? new Date(h.time[i]).toLocaleDateString("fr-FR", {day: "numeric"}) : "");
  const unit = {t850: "°C", z500: " dam", msl: " hPa"}[ENS.v];
  M.chart("xEc", "xEr", {hrs, h: 260, series: ser.map(v => ({v, c: "rgba(90,105,120,.28)", w: .8})).concat([{v: mean, c: "#e8553d", w: 2.6}]), bands: [{lo, hi, c: "#9aa7b2", op: .18}],
    minSpan: ENS.v === "t850" ? 10 : 20, defIdx: 0,
    read: j => `<b>${esc(new Date(h.time[idx[j]]).toLocaleDateString("fr-FR", {weekday: "short", day: "numeric"}))} ${+h.time[idx[j]].slice(11, 13)} h</b> · moyenne ${r1(mean[j])}${unit} · 80 % des scénarios entre ${r1(lo[j])} et ${r1(hi[j])}${unit}`});
  const sp = j => hi[j] != null ? hi[j] - lo[j] : null, s3 = sp(12), s7 = sp(28);
  $("xEn").textContent = `${ser.length} scénarios. Dispersion (écart entre les 10 % plus bas et 10 % plus hauts) : ${r1(s3)}${unit} à J+3, ${r1(s7)}${unit} à J+7. Au-delà de J+7, lis une tendance, pas une valeur.`;
}

/* ---------- 5. carte d'altitude ---------- */
const SLAT = [...Array(11)].map((_, i) => 35 + 2.5 * i), SLON = [...Array(17)].map((_, j) => -20 + 2.5 * j);
async function loadSyn() {
  const btn = $("xSynGo"); btn.textContent = "Chargement…"; btn.disabled = true;
  const pts = SLAT.flatMap(a => SLON.map(b => [a, b]));
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p => p[0]).join(",")}&longitude=${pts.map(p => p[1]).join(",")}&hourly=geopotential_height_500hPa,temperature_850hPa,pressure_msl&models=ecmwf_ifs025&forecast_days=6&timezone=Europe%2FParis&cell_selection=nearest`;
  try { const d = M.asList(await M.getJSON(url, "meteo.c.syn." + M.ymd(new Date()) + "." + Math.floor(new Date().getHours() / 6), 180));
    const t = d[0].hourly.time, steps = t.map((x, i) => i).filter(i => +t[i].slice(11, 13) % 6 === 0).slice(0, 21);
    const now = Date.now(); synT = Math.max(0, steps.findIndex(i => new Date(t[i]).getTime() >= now - 3 * 3600e3));
    SYN = {d, t, steps}; btn.remove(); $("xSynH").disabled = false; $("xSynH").max = steps.length - 1; $("xSynH").value = synT; drawSyn(); }
  catch (e) { btn.disabled = false; btn.textContent = "Réessayer"; M.err("Carte d'altitude : " + e.message); }
}
const wx = (lon, z) => (lon + 180) / 360 * 256 * 2 ** z, wy = (lat, z) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z; };
const TCOL = [[-30, "#3b2a8c"], [-20, "#3f5fd0"], [-10, "#4aa3e0"], [-4, "#8fd3e8"], [0, "#d8f0d0"], [4, "#f3ee9a"], [8, "#f6c46a"], [12, "#f08a3c"], [16, "#d9473b"], [24, "#8e1f3a"]]
  .map(([v, c]) => [v, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
const tcol = v => { v = Math.max(-30, Math.min(24, v)); let k = 0; while (k < TCOL.length - 2 && v > TCOL[k + 1][0]) k++; const [a, b] = [TCOL[k], TCOL[k + 1]], f = (v - a[0]) / (b[0] - a[0]); return [1, 2, 3].map(i => Math.round(a[i] + (b[i] - a[i]) * f)); };
function drawSyn() {
  const box = $("xSyn"); if (!box) return;
  const W = box.clientWidth || 340, z0 = Math.log2(W / (wx(SLON[16], 0) - wx(SLON[0], 0))), x0 = wx(SLON[0], z0), y0 = wy(SLAT[10], z0), H = Math.round(wy(SLAT[0], z0) - y0);
  box.style.height = H + "px";
  const tz = Math.max(2, Math.min(6, Math.round(z0))), sc = 2 ** (z0 - tz), T = 256 * sc;
  let o = ""; for (let ty = Math.floor(y0 / T); ty <= Math.floor((y0 + H) / T); ty++) for (let tx = Math.floor(x0 / T); tx <= Math.floor((x0 + W) / T); tx++)
    o += `<img alt="" src="https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/${tz}/${ty}/${tx}" style="left:${tx * T - x0}px;top:${ty * T - y0}px;width:${T + .5}px;height:${T + .5}px">`;
  $("xSynT").innerHTML = o;
  const cv = $("xSynC"), dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px";
  const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  if (!SYN) { $("xSynLeg").innerHTML = ""; return; }
  const ti = SYN.steps[synT], d = SYN.d, NI = 11, NJ = 17;
  $("xSynL").textContent = new Date(SYN.t[ti]).toLocaleDateString("fr-FR", {weekday: "short", day: "numeric"}) + " " + +SYN.t[ti].slice(11, 13) + " h";
  const G = k => SLAT.map((_, i) => SLON.map((_, j) => d[i * NJ + j].hourly[k][ti]));
  const px = j => wx(SLON[0] + 2.5 * j, z0) - x0, py = i => wy(SLAT[0] + 2.5 * i, z0) - y0;   // i, j fractionnaires
  const inv = (x, y) => { const lon = (x + x0) / (256 * 2 ** z0) * 360 - 180, lat = Math.atan(Math.sinh(Math.PI - 2 * Math.PI * (y + y0) / (256 * 2 ** z0))) * 180 / Math.PI; return [(lat - 35) / 2.5, (lon + 20) / 2.5]; };
  const bil = (g, fi, fj) => { const i = Math.max(0, Math.min(NI - 2, Math.floor(fi))), j = Math.max(0, Math.min(NJ - 2, Math.floor(fj))), a = fi - i, b = fj - j;
    const v = [g[i][j], g[i][j + 1], g[i + 1][j], g[i + 1][j + 1]]; if (v.some(x => x == null)) return null; return v[0] * (1 - a) * (1 - b) + v[1] * (1 - a) * b + v[2] * a * (1 - b) + v[3] * a * b; };
  const Z = G("geopotential_height_500hPa").map(r => r.map(v => v == null ? null : v / 10)), T8 = G("temperature_850hPa"), PM = G("pressure_msl");
  if (synVar === "z500") { const st = 6; c.globalAlpha = .55;
    for (let y = 0; y < H; y += st) for (let x = 0; x < W; x += st) { const [fi, fj] = inv(x + st / 2, y + st / 2), v = bil(T8, fi, fj); if (v != null) { c.fillStyle = `rgb(${tcol(v)})`; c.fillRect(x, y, st, st); } }
    c.globalAlpha = 1; }
  // isolignes : grille sur-échantillonnée x4 puis carrés marchants
  const F = synVar === "z500" ? Z : PM, step = synVar === "z500" ? 4 : 4, U = 4, ni = (NI - 1) * U + 1, nj = (NJ - 1) * U + 1;
  const g2 = [...Array(ni)].map((_, a) => [...Array(nj)].map((_, b) => bil(F, a / U, b / U)));
  const vals = g2.flat().filter(v => v != null), lo = Math.ceil(mn(vals) / step) * step, hi = mx(vals);
  c.lineJoin = "round";
  for (let lv = lo; lv <= hi; lv += step) {
    const bold = synVar === "z500" ? lv % 24 === 0 || lv === 552 : lv % 20 === 0;
    c.strokeStyle = synVar === "z500" ? (lv === 552 ? "#111" : "#1d2731") : "#fff"; c.lineWidth = bold ? 2 : 1.1; c.beginPath();
    let labP = null;
    for (let a = 0; a < ni - 1; a++) for (let b = 0; b < nj - 1; b++) {
      const v = [g2[a][b], g2[a][b + 1], g2[a + 1][b + 1], g2[a + 1][b]]; if (v.some(x => x == null)) continue;
      const P = [[a, b], [a, b + 1], [a + 1, b + 1], [a + 1, b]], cut = [];
      for (let e = 0; e < 4; e++) { const v1 = v[e], v2 = v[(e + 1) % 4]; if ((v1 < lv) !== (v2 < lv)) { const f = (lv - v1) / (v2 - v1), p1 = P[e], p2 = P[(e + 1) % 4]; cut.push([p1[0] + (p2[0] - p1[0]) * f, p1[1] + (p2[1] - p1[1]) * f]); } }
      for (let k = 0; k + 1 < cut.length; k += 2) { const [i1, j1] = cut[k], [i2, j2] = cut[k + 1];
        const X1 = px(j1 / U), Y1 = py(i1 / U), X2 = px(j2 / U), Y2 = py(i2 / U); c.moveTo(X1, Y1); c.lineTo(X2, Y2);
        if (!labP && X1 > 30 && X1 < W - 30 && Y1 > 14 && Y1 < H - 10 && (a + b) % 7 === 0) labP = [X1, Y1]; }
    }
    c.stroke();
    if (labP && bold) { c.font = "bold 11px system-ui,sans-serif"; c.fillStyle = synVar === "z500" ? "#1d2731" : "#fff"; c.strokeStyle = synVar === "z500" ? "rgba(255,255,255,.85)" : "rgba(0,0,0,.6)"; c.lineWidth = 3; c.strokeText(lv, labP[0] + 3, labP[1] - 3); c.fillText(lv, labP[0] + 3, labP[1] - 3); }
  }
  if (synVar === "msl") { c.fillStyle = "rgba(20,40,60,.25)"; c.fillRect(0, 0, W, H);   // assombrit le fond pour lire les isobares blanches
    // centres d'action : minima / maxima locaux
    c.font = "bold 16px system-ui,sans-serif";
    for (let i = 1; i < NI - 1; i++) for (let j = 1; j < NJ - 1; j++) { const v = PM[i][j]; if (v == null) continue; const nb = [PM[i - 1][j], PM[i + 1][j], PM[i][j - 1], PM[i][j + 1], PM[i - 1][j - 1], PM[i + 1][j + 1], PM[i - 1][j + 1], PM[i + 1][j - 1]];
      if (nb.every(x => x != null && x > v) && v < 1012) { c.fillStyle = "#ffb3b3"; c.fillText("D", px(j) - 6, py(i) + 6); }
      if (nb.every(x => x != null && x < v) && v > 1018) { c.fillStyle = "#b3d4ff"; c.fillText("A", px(j) - 6, py(i) + 6); } } }
  // repère du lieu
  const p = M.S.place, X = wx(p.lon, z0) - x0, Yp = wy(p.lat, z0) - y0;
  c.fillStyle = "#fff"; c.strokeStyle = "#111"; c.lineWidth = 2; c.beginPath(); c.arc(X, Yp, 4.5, 0, 7); c.fill(); c.stroke();
  $("xSynLeg").innerHTML = synVar === "z500" ? [-20, -10, -4, 0, 4, 8, 12, 16].map(v => `<span><i style="background:rgb(${tcol(v)})"></i>${v}</span>`).join("") + "<span>°C à 850 hPa · lignes : géopotentiel 500 hPa (dam), 552 en gras</span>"
    : "<span>Isobares tous les 4 hPa · D dépression · A anticyclone</span>";
}

M.tabs.expert = {load, redraw: () => { if (D) { drawSkew(); drawCut(); } drawEns(); if (SYN) drawSyn(); }};
})();
