/* Onglet « Montagne » : les 4 sommets sur 3 jours. Vent au sommet et à 3 000 m, isotherme 0 °C, neige, risque d'orage,
   et un créneau « crête » par jour (rafales < 50 km/h, aucune pluie ni neige dans aucun modèle, énergie orageuse faible). Médiane des modèles disponibles. */
(function () {
const {$, esc, r0, r1, mn, mx, sum, DIR, pill, icon, arrow} = M;
const VARS = "temperature_2m,precipitation,snowfall,snow_depth,weather_code,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,wind_gusts_10m,freezing_level_height,cape,wind_speed_700hPa,wind_direction_700hPa";
const COLS = {"Albères": "#2f9e6a", "Canigou": "#e8553d", "Carlit": "#2f7fc1", "Cerdagne": "#7a5cc2"};
let D = null;

async function load(S) {
  const day = S.date, end = M.addDays(day, 2), SM = M.SOMMETS;
  M.status("Chargement des sommets…");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${SM.map(s => s.lat).join(",")}&longitude=${SM.map(s => s.lon).join(",")}&elevation=${SM.map(s => s.alt).join(",")}&hourly=${VARS}&models=${M.MODELS.map(m => m.id).join(",")}&timezone=Europe%2FParis&start_date=${day}&end_date=${end}`;
  try { D = {S: {...S}, locs: M.asList(await M.getJSON(url, M.ckey("mt", SM[0], day), 60)), days: [day, M.addDays(day, 1), end]}; M.status(""); }
  catch (e) { D = null; M.err(e); $("v-montagne").innerHTML = ""; return; }
  render();
}
function series(k, key) {  /* 72 h d'une variable (médiane des modèles) pour le sommet k */
  const out = []; D.days.forEach(d => { const pm = M.perModel(D.locs[k], d); out.push(...(key === "dir" || key === "d700" ? M.consDir(pm, key) : M.cons(pm, key))); }); return out;
}
function render() {
  const v = $("v-montagne"), SM = M.SOMMETS, order = ["Albères", "Canigou", "Carlit", "Cerdagne"];
  let o = `<div class="card"><h2>${icon("neige_g", 22)} Montagne : 3 jours aux sommets</h2><p class="note">Températures et vent ramenés à l'altitude exacte de chaque sommet. Créneau crête (vert) : rafales sous 50 km/h, pas de pluie ni de neige dans aucun modèle, énergie orageuse sous 300 J/kg. Seuils de départ, à ajuster avec ton expérience.</p></div>`;
  order.forEach(massif => {
    const k = SM.findIndex(s => s.massif === massif), s = SM[k];
    o += `<div class="card"><h2>${esc(s.n)} <span class="muted">${r0(s.alt)} m · ${esc(massif)}</span></h2><div class="grid3">`;
    D.days.forEach(d => {
      const pm = M.perModel(D.locs[k], d); if (!Object.keys(pm.m).length) { o += `<div class="tile2"><b>${esc(M.dayLabel(d))}</b><p class="muted">Pas de données.</p></div>`; return; }
      const h = pm.hrs, t = M.cons(pm, "t"), w = M.cons(pm, "w"), g = M.cons(pm, "g"), p = M.cons(pm, "p"), ne = M.cons(pm, "neige"), iso = M.cons(pm, "iso0"), cape = M.cons(pm, "cape"), w7 = M.cons(pm, "w700"), dir = M.consDir(pm);
      const day = h.map((_, i) => i).filter(i => h[i] >= 7 && h[i] <= 19);
      const i13 = Math.max(0, h.indexOf(13)), code = M.mode(Object.values(pm.m).map(x => x.code ? x.code[i13] : null));
      const sig = h.map((_, i) => M.wet(pm.m, i));  /* sans humidité : au sommet, dans le nuage, l'air est toujours saturé */
      const ciel = M.wetSky(M.sky(M.cons(pm, "nb")[i13], M.cons(pm, "nm")[i13], M.cons(pm, "nh")[i13], p[i13], code, true, ne[i13]), sig[i13]);
      const gm = mx(day.map(i => g[i])), im = day.find(i => g[i] === gm), capm = mx(day.map(i => cape[i]));
      const orage = Object.values(pm.m).some(x => (x.code || []).some(c => [95, 96, 99].includes(c)));
      const ok = day.map(i => (g[i] ?? 99) < 50 && !sig[i] && (cape[i] ?? 0) < 300 ? "ok" : (g[i] ?? 99) < 70 && (p[i] ?? 0) < 1 ? "mid" : "bad");
      const wins = []; let st = null;
      day.forEach((i, j) => { const good = ok[j] === "ok"; if (good && st == null) st = h[i]; if ((!good || j === day.length - 1) && st != null) { wins.push(`${st}–${(good ? h[i] : h[day[j - 1]]) + 1} h`); st = null; } });
      const isoLo = mn(iso), isoHi = mx(iso), wcol = {ok: "#2e9e6a", mid: "#f0b13a", bad: "#d9473b"};
      o += `<div class="tile2"><div class="row2"><div><div class="kk">${esc(new Date(d + "T12:00:00").toLocaleDateString("fr-FR", {weekday: "long", day: "numeric"}))}</div><b>${esc(ciel[1])}</b></div>${icon(ciel[0], 40)}</div>
        <div class="tt"><b>${r0(mn(t))}°</b> / <b>${r0(mx(t))}°</b><small>ressenti mini ${r0(mn(t.map((x, i) => M.windChill(x, w[i]))))}°</small></div>
        <table class="kv"><tr><td>Vent au sommet</td><td>${arrow(dir[im], 12)} ${DIR(dir[im])} ${r0(mx(day.map(i => w[i])))} ${pill(gm)}</td></tr>
        ${mx(day.map(i => w7[i])) == null ? "" : `<tr><td>Vent à 3 000 m</td><td>${r0(mx(day.map(i => w7[i])))} km/h</td></tr>`}
        <tr><td>Point 0 °C</td><td>${isoLo == null ? "n.d." : `${r0(Math.round(isoLo / 50) * 50)}–${r0(Math.round(isoHi / 50) * 50)} m`}<small>${isoHi != null && isoHi < s.alt ? "gel toute la journée au sommet" : isoLo != null && isoLo > s.alt ? "dégel au sommet" : "gel au sommet une partie du jour"}</small></td></tr>
        <tr><td>Neige / pluie</td><td>${r0(sum(ne))} cm · ${M.mm(sum(p), Math.max(0, ...Object.values(pm.m).map(x => sum((x.p || []).map(v => Math.max(v || 0, 0))))))}<small>${esc(M.wetPhrase(day.map(i => sig[i]), day.map(i => h[i])))}</small></td></tr>
        <tr><td>Orages</td><td>${orage ? '<span class="warn">annoncés par un modèle au moins</span>' : capm >= 1000 ? '<span class="warn">énergie forte</span>' : capm >= 300 ? "possibles si déclenchement" : "peu probables"}${capm == null ? "" : `<small>CAPE max ${r0(capm)} J/kg</small>`}</td></tr></table>
        <div class="win" style="grid-template-columns:44px minmax(0,1fr)"><span>Crête</span><div>${ok.map(x => `<i style="background:${wcol[x]}"></i>`).join("")}</div></div>
        <div class="win ax" style="grid-template-columns:44px minmax(0,1fr)"><span></span><div>${day.map(i => `<em>${h[i] % 3 ? "" : h[i]}</em>`).join("")}</div></div>
        <p class="note">Créneau : ${wins.join(" · ") || "aucun"}</p></div>`;
    });
    o += `</div></div>`;
  });
  o += `<div class="card"><h2>Rafales aux sommets, 3 jours</h2><svg class="ch" id="mc1"></svg><div class="read" id="mr1"></div><p class="note">50 km/h : déséquilibre en crête ; 70 km/h : dangereux sur une arête.</p></div>
    <div class="card"><h2>Isotherme 0 °C, 3 jours</h2><svg class="ch" id="mc2"></svg><div class="read" id="mr2"></div><p class="note">Altitude où l'air passe sous 0 °C au-dessus de chaque massif. Quand la courbe passe sous l'altitude d'un sommet, il gèle au sommet ; la neige tient en général environ 300 m sous la courbe.</p></div>`;
  v.innerHTML = o;
  redraw();
}
function redraw() {
  if (!D || !$("mc1")) return;
  const SM = M.SOMMETS, n = series(0, "g").length, labs = [], hrs = [];
  D.days.forEach(d => { for (let hh = 0; hh < 24; hh++) { hrs.push(hh); labs.push(hh === 0 ? new Date(d + "T12:00:00").toLocaleDateString("fr-FR", {weekday: "short"}) : hh === 12 ? "12 h" : ""); } });
  const lab = labs.slice(0, n), full = i => `${new Date(D.days[Math.floor(i / 24)] + "T12:00:00").toLocaleDateString("fr-FR", {weekday: "short"})} ${hrs[i]} h`;
  const now = new Date(), ni = D.S.date === M.ymd(now) ? now.getHours() : 15;
  const S1 = SM.map((s, k) => ({k: s.massif, c: COLS[s.massif], v: series(k, "g")}));
  M.chart("mc1", "mr1", {hrs: lab, labels: true, min: 0, minSpan: 60, defIdx: ni, series: S1,
    read: i => `<span class="h">${full(i)}</span>` + S1.map(x => `<span>${M.dot(x.c)}${x.k} ${pill(x.v[i])}</span>`).join("")});
  const S2 = SM.map((s, k) => ({k: s.massif, c: COLS[s.massif], v: series(k, "iso0")}));
  const tops = SM.map(s => ({c: COLS[s.massif], w: 1, dash: true, v: lab.map(() => s.alt)}));
  M.chart("mc2", "mr2", {hrs: lab, labels: true, min: 0, minSpan: 1500, defIdx: ni, series: tops.concat(S2),
    read: i => `<span class="h">${full(i)}</span>` + S2.map((x, k) => `<span>${M.dot(x.c)}${x.k} ${r0(x.v[i])} m ${x.v[i] != null && x.v[i] < SM[k].alt ? "(gel au sommet)" : ""}</span>`).join("")});
}
M.tabs.montagne = {load, redraw};
})();
