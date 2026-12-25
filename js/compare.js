/* Onglet « Comparer » : les 5 modèles superposés pour une variable, l'écart, les ensembles et la tendance à 14 jours. */
(function () {
const {$, esc, r0, r1, med, q, mn, mx, sum, DIR, pill, gcol} = M;
const HOURLY = "temperature_2m,apparent_temperature,dew_point_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,pressure_msl,freezing_level_height,cape,lifted_index,visibility,uv_index,sunshine_duration,wind_speed_850hPa,wind_direction_850hPa,wind_speed_700hPa,wind_direction_700hPa,temperature_850hPa";
/* [clé, libellé, unité, décimales, options du graphique, aide] */
const VARS = [
  ["t", "Température", "°C", 1, {minSpan: 6}, "Une courbe par modèle. La bande grise = écart entre le plus froid et le plus chaud : plus elle est fine, plus la prévision est sûre."],
  ["a", "Ressenti", "°C", 1, {minSpan: 6}, "Température ressentie calculée par chaque modèle (vent, humidité, soleil)."],
  ["dew", "Point de rosée", "°C", 1, {minSpan: 6}, "Température à laquelle l'air sature. Quand la température le rejoint : brouillard, rosée, givre sous 0 °C. Plus il est haut en été, plus l'air est lourd et propice aux orages."],
  ["g", "Rafales", "km/h", 0, {min: 0, minSpan: 30, arrows: true}, "Pointes de vent. Au-dessus de 45 km/h à vélo, ça devient pénible ; 70 km/h, dangereux en crête."],
  ["w", "Vent moyen", "km/h", 0, {min: 0, minSpan: 20, arrows: true}, "Vent moyen sur 10 minutes, à 10 m du sol. Flèches = où va le vent."],
  ["w850", "Vent à 1 500 m", "km/h", 0, {min: 0, minSpan: 20, arrows: "d850"}, "Vent à 850 hPa, environ 1 500 m : celui des cols et des crêtes moyennes (Albères, Corbières)."],
  ["w700", "Vent à 3 000 m", "km/h", 0, {min: 0, minSpan: 20, arrows: "d700"}, "Vent à 700 hPa, environ 3 000 m : celui des hauts sommets (Canigou, Carlit, Puigmal)."],
  ["p", "Pluie", "mm", 1, {min: 0, minSpan: 2}, "Millimètres par heure. Si un seul modèle mouille, c'est un signal faible."],
  ["c", "Nuages", "%", 0, {min: 0, max: 100}, "Couverture totale du ciel."],
  ["nb", "Nuages bas", "%", 0, {min: 0, max: 100}, "Nuages sous 2 000 m environ : stratus, cumulus. Ce sont eux qui bouchent les sommets."],
  ["nm", "Nuages moyens", "%", 0, {min: 0, max: 100}, "Entre 2 000 et 6 000 m : altocumulus, altostratus. Un voile moyen qui s'épaissit annonce souvent la pluie."],
  ["nh", "Nuages hauts", "%", 0, {min: 0, max: 100}, "Au-dessus de 6 000 m : cirrus. Des cirrus qui envahissent le ciel précèdent souvent un front de 12 à 24 h."],
  ["pmsl", "Pression", "hPa", 0, {minSpan: 8}, "Pression ramenée au niveau de la mer. Une baisse de plus de 3 hPa en 3 h annonce souvent une dégradation ; c'est ce que mesure le baromètre de ta montre."],
  ["iso0", "Isotherme 0 °C", "m", 0, {min: 0, minSpan: 1000}, "Altitude où l'air passe sous 0 °C. Au-dessus : gel, neige si précipitations (la neige tient environ 300 m plus bas)."],
  ["cape", "Énergie orageuse (CAPE)", "J/kg", 0, {min: 0, minSpan: 400}, "Énergie disponible pour les nuages d'orage. Sous 300 : faible ; 300 à 1 000 : orages possibles si quelque chose déclenche ; au-delà de 1 000 : orages forts possibles."],
  ["li", "Indice de soulèvement", "", 1, {minSpan: 6}, "Négatif = air instable (orages possibles), d'autant plus que la valeur descend sous −3. Positif = air stable."],
  ["vis", "Visibilité", "km", 1, {min: 0, minSpan: 10, scale: .001}, "Visibilité horizontale. Sous 1 km : brouillard."],
  ["uv", "Indice UV", "", 1, {min: 0, minSpan: 4}, "3 à 5 : moyen ; 6 à 7 : élevé ; 8 et plus : très élevé (fréquent en montagne l'été)."],
  ["sun", "Ensoleillement", "min/h", 0, {min: 0, max: 60, scale: 1 / 60}, "Minutes de soleil dans l'heure."],
  ["t850", "Température à 1 500 m", "°C", 1, {minSpan: 6}, "Température à 850 hPa. Indique la masse d'air sans l'effet du sol : sous 0 °C en hiver = air froid, neige possible en plaine si elle descend vers −5 °C."]];
let D = null, cur = M.store.get("meteo.cmp.var", "t"), eVar = "t";

async function load(S) {
  const p = S.place;
  M.status("Chargement des modèles…");
  const base = `latitude=${p.lat}&longitude=${p.lon}&timezone=auto&start_date=${S.date}&end_date=${S.date}` + (p.alt != null ? "&elevation=" + p.alt : "");
  const u1 = `https://api.open-meteo.com/v1/forecast?${base}&hourly=${HOURLY}&models=${M.MODELS.map(m => m.id).join(",")}`;
  const u2 = `https://ensemble-api.open-meteo.com/v1/ensemble?${base}&hourly=temperature_2m,wind_gusts_10m,precipitation&models=icon_seamless,ecmwf_ifs025,gfs025`;
  const u3 = `https://ensemble-api.open-meteo.com/v1/ensemble?latitude=${p.lat}&longitude=${p.lon}&timezone=auto&forecast_days=15&hourly=temperature_2m,precipitation&models=ecmwf_ifs025`;
  const [a, b, c] = await Promise.allSettled([M.getJSON(u1, M.ckey("cf", p, S.date), 30), M.getJSON(u2, M.ckey("ce", p, S.date), 60), M.getJSON(u3, M.ckey("c14", p, M.ymd(new Date())), 180)]);
  const errs = [];
  D = {S: {...S}};
  if (a.status === "fulfilled") { D.pm = M.perModel(a.value, S.date); D.elev = a.value.elevation; } else errs.push("Modèles : " + a.reason.message);
  if (b.status === "fulfilled") D.ens = parseEns(b.value); else errs.push("Ensembles : " + b.reason.message);
  if (c.status === "fulfilled") D.trend = parseTrend(c.value); else errs.push("Tendance 14 jours : " + c.reason.message);
  render();
  $("status").innerHTML = errs.length ? '<span class="err">' + errs.map(esc).join("<br>") + "</span>" : "";
}
function parseEns(d) {
  const h = d.hourly, hrs = h.time.map(t => +t.slice(11, 13)), o = {hrs, n: 0, src: new Set()};
  for (const [v, k] of [["temperature_2m", "t"], ["wind_gusts_10m", "g"], ["precipitation", "p"]]) {
    const cols = Object.keys(h).filter(x => x.startsWith(v + "_") && h[x].some(y => y != null));
    if (k === "t") { o.n = cols.length; cols.forEach(c => o.src.add(c.replace(/.*_(icon|ecmwf|ncep).*/, "$1"))); }
    o[k] = hrs.map((_, i) => cols.map(c => h[c][i]).filter(y => y != null));
  }
  return o;
}
function parseTrend(d) {
  const h = d.hourly, days = [...new Set(h.time.map(t => t.slice(0, 10)))];
  const tc = Object.keys(h).filter(k => k.startsWith("temperature_2m")), pc = Object.keys(h).filter(k => k.startsWith("precipitation"));
  return days.map(day => { const idx = h.time.map((t, i) => t.startsWith(day) ? i : -1).filter(i => i >= 0); if (idx.length < 20) return null;
    const tmax = tc.map(c => mx(idx.map(i => h[c][i]))), tmin = tc.map(c => mn(idx.map(i => h[c][i]))), pl = pc.map(c => sum(idx.map(i => h[c][i])));
    return {day, tmax: [q(tmax, .1), q(tmax, .5), q(tmax, .9)], tmin: [q(tmin, .1), q(tmin, .5), q(tmin, .9)], pluie: q(pl, .5), proba: Math.round(100 * pl.filter(x => x >= .1).length / pl.length)};
  }).filter(Boolean);
}

function render() {
  const v = $("v-comparer"), pm = D.pm;
  let o = "";
  if (pm && Object.keys(pm.m).length) {
    o += `<div class="card" id="cSynth"></div>`;
    o += `<div class="card"><h2>Les modèles, variable par variable</h2><div class="chips" id="cVars">${VARS.map(x => `<button class="chip" type="button" data-k="${x[0]}" aria-pressed="${x[0] === cur}">${esc(x[1])}</button>`).join("")}</div>
      <p class="note" id="cHelp"></p><div class="legend" id="cLg"></div><svg class="ch" id="cc"></svg><div class="read" id="cr"></div></div>`;
  } else o += `<div class="card"><p>Pas de prévision déterministe disponible.</p></div>`;
  o += `<div class="card"><h2>Ensembles</h2><p class="note" id="eNote"></p><div class="chips" id="eTabs">${[["t", "Température"], ["g", "Rafales"], ["p", "Pluie"]].map(([k, t]) => `<button class="chip" type="button" data-k="${k}" aria-pressed="${k === eVar}">${t}</button>`).join("")}</div>
    <svg class="ch" id="ce"></svg><div class="read" id="cre"></div></div>`;
  o += `<div class="card"><h2>Tendance à 14 jours</h2><p class="note">ECMWF-ENS, 51 scénarios. Barre : 8 scénarios sur 10 entre ces valeurs ; trait : la médiane. Au-delà de 7 jours, regarde la tendance, pas le chiffre.</p><div id="c14"></div></div>`;
  o += `<div class="card"><details><summary>Comment lire cet onglet</summary>
    <p><b>Modèles déterministes</b> : chaque modèle calcule un seul scénario. AROME (Météo-France, maille 1,3 à 2,5 km) voit le relief et les orages locaux mais ne va qu'à J+2. ARPEGE (Météo-France) et ICON (DWD) vont à J+4 / J+7. ECMWF (centre européen) est souvent le plus fiable au-delà de J+3. GFS (américain) va à J+16, moins précis en Europe.</p>
    <p><b>Écart</b> : quand les modèles sont d'accord, la confiance est élevée. Quand ils divergent, la situation est incertaine : regarde le ciel sur place et garde une marge.</p>
    <p><b>Ensembles</b> : au lieu d'un modèle, 120 scénarios (ICON-EPS, ECMWF-ENS, GEFS). La probabilité de pluie = part des scénarios où il pleut.</p></details></div>`;
  v.innerHTML = o;
  if ($("cVars")) $("cVars").onclick = e => { const b = e.target.closest("button"); if (!b) return; cur = b.dataset.k; M.store.set("meteo.cmp.var", cur);
    $("cVars").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x.dataset.k === cur)); drawVar(); };
  $("eTabs").onclick = e => { const b = e.target.closest("button"); if (!b) return; eVar = b.dataset.k; $("eTabs").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x.dataset.k === eVar)); drawEns(); };
  if (pm && Object.keys(pm.m).length) synth();
  redraw(); trend();
}
function redraw() { if (!D) return; if (D.pm && $("cc")) drawVar(); drawEns(); }
const hrsOf = () => D.pm ? D.pm.hrs : D.ens ? D.ens.hrs : [];
const nowIdx = () => D.S.date === M.ymd(new Date()) ? hrsOf().indexOf(new Date().getHours()) : -1;
const defIdx = () => { const ni = nowIdx(); return ni >= 0 ? ni : Math.max(0, hrsOf().indexOf(15)); };

function drawVar() {
  const pm = D.pm, def = VARS.find(x => x[0] === cur) || VARS[0], [k, lab, unit, dec, opt, help] = def, sc = opt.scale || 1;
  const ms = M.MODELS.filter(m => pm.m[m.k] && pm.m[m.k][k] && pm.m[m.k][k].some(v => v != null));
  $("cHelp").textContent = help;
  $("cLg").innerHTML = ms.map(m => `<span>${M.dot(m.c)}${m.k}</span>`).join("") + (ms.length < M.MODELS.length ? `<span class="muted">sans données : ${M.MODELS.filter(m => !ms.includes(m)).map(m => m.k).join(", ")}</span>` : "");
  if (!ms.length) { $("cc").innerHTML = ""; $("cr").textContent = "Aucun modèle ne fournit cette donnée ici."; return; }
  const ser = m => pm.m[m.k][k].map(v => v == null ? null : v * sc), col = pm.hrs.map((_, i) => ms.map(m => ser(m)[i]).filter(v => v != null));
  const f = dec ? r1 : r0;
  const dirKey = opt.arrows === true ? "dir" : opt.arrows;
  M.chart("cc", "cr", {hrs: pm.hrs, labels: true, min: opt.min, max: opt.max, minSpan: opt.minSpan, nowIdx: nowIdx(), defIdx: defIdx(),
    arrows: dirKey ? M.consDir(pm, dirKey) : null,
    series: ms.map(m => ({k: m.k, c: m.c, v: ser(m)})).concat(ms.length > 1 ? [{k: "médiane", c: "#0f1720", w: 3.2, v: col.map(med)}] : []),
    band: ms.length > 1 ? {lo: col.map(mn), hi: col.map(mx)} : null,
    read: i => `<span class="h">${pm.hrs[i]} h</span>` + ms.map(m => { const x = ser(m)[i]; return x == null ? "" : `<span>${M.dot(m.c)}${m.k} ${f(x)}</span>`; }).join("") +
      (col[i].length > 1 ? `<span><b>écart ${f(mx(col[i]) - mn(col[i]))} ${unit}</b></span>` : "")});
}
function drawEns() {
  const e = D.ens;
  if (!e || !e.n) { $("ce").innerHTML = ""; $("cre").textContent = "Ensembles indisponibles pour ce jour."; $("eNote").textContent = ""; return; }
  const names = {icon: "ICON-EPS", ecmwf: "ECMWF-ENS", ncep: "GEFS"}, cols = e[eVar];
  $("eNote").textContent = `${e.n} scénarios (${[...e.src].map(x => names[x] || x).join(", ")}). La bande foncée contient la moitié des scénarios, la claire 8 sur 10.`;
  if (eVar === "p") { const pp = cols.map(a => a.length ? a.filter(v => v >= .1).length / a.length * 100 : null);
    M.chart("ce", "cre", {hrs: e.hrs, min: 0, max: 100, nowIdx: nowIdx(), defIdx: defIdx(), bars: pp, barC: "#2f7fc1", series: [],
      read: i => `<span class="h">${e.hrs[i]} h</span><span>${r0(pp[i])} % des scénarios avec pluie (≥ 0,1 mm/h)</span><span>médiane ${r1(med(cols[i]))} mm, 9 sur 10 sous ${r1(q(cols[i], .9))} mm</span>`}); return; }
  const u = eVar === "t" ? "°C" : "km/h", f = eVar === "t" ? r1 : r0, P = p => cols.map(a => q(a, p));
  M.chart("ce", "cre", {hrs: e.hrs, min: eVar === "g" ? 0 : null, minSpan: eVar === "t" ? 6 : 30, nowIdx: nowIdx(), defIdx: defIdx(),
    bands: [{lo: P(.1), hi: P(.9), c: "#2f7fc1", op: .18}, {lo: P(.25), hi: P(.75), c: "#2f7fc1", op: .32}], series: [{c: "#0f1720", w: 2.6, v: P(.5)}],
    read: i => `<span class="h">${e.hrs[i]} h</span><span>médiane ${f(q(cols[i], .5))} ${u}</span><span>1 sur 2 entre ${f(q(cols[i], .25))} et ${f(q(cols[i], .75))}</span><span>8 sur 10 entre ${f(q(cols[i], .1))} et ${f(q(cols[i], .9))}</span>`});
}
function trend() {
  const el = $("c14"); if (!D.trend || !D.trend.length) { el.innerHTML = '<p class="muted">Tendance indisponible.</p>'; return; }
  const lo = mn(D.trend.map(d => d.tmin[0])), hi = mx(D.trend.map(d => d.tmax[2])), X = v => ((v - lo) / (hi - lo || 1) * 100).toFixed(1) + "%";
  el.innerHTML = `<div class="trend">` + D.trend.map(d => `<div class="trow"><span class="tday">${esc(new Date(d.day + "T12:00:00").toLocaleDateString("fr-FR", {weekday: "short", day: "numeric"}))}</span>
    <div class="tbar"><i class="tmin" style="left:${X(d.tmin[0])};width:calc(${X(d.tmin[2])} - ${X(d.tmin[0])})"></i><i class="tmax" style="left:${X(d.tmax[0])};width:calc(${X(d.tmax[2])} - ${X(d.tmax[0])})"></i>
    <b style="left:${X(d.tmin[1])}"></b><b style="left:${X(d.tmax[1])}"></b></div>
    <span class="tval">${r0(d.tmin[1])}° / ${r0(d.tmax[1])}°</span><span class="train" title="probabilité d'au moins 0,1 mm">${d.proba} %${d.pluie >= .5 ? " · " + r1(d.pluie) + " mm" : ""}</span></div>`).join("") +
    `</div><p class="note">Bleu : minimales ; orange : maximales. À droite : probabilité d'au moins 0,1 mm dans la journée et cumul médian.</p>`;
}
function synth() {
  const pm = D.pm, ms = Object.keys(pm.m), day = pm.hrs.map((_, i) => i).filter(i => pm.hrs[i] >= 7 && pm.hrs[i] <= 20);
  const per = k => ms.map(m => ({m, v: pm.m[m][k] || []}));
  const tmax = per("t").map(o => ({m: o.m, x: mx(day.map(i => o.v[i]))})), tmin = per("t").map(o => ({m: o.m, x: mn(o.v)}));
  const gmax = per("g").map(o => ({m: o.m, x: mx(day.map(i => o.v[i]))})), rain = per("p").map(o => ({m: o.m, x: sum(o.v)}));
  const capm = per("cape").map(o => ({m: o.m, x: mx(o.v)})).filter(o => o.x != null), iso = per("iso0").map(o => ({m: o.m, x: M.med(o.v)})).filter(o => o.x != null);
  const sp = a => { const v = a.map(o => o.x).filter(x => x != null); return v.length > 1 ? mx(v) - mn(v) : 0; }, md = a => med(a.map(o => o.x));
  const hiLo = (a, f = r1) => { const v = a.filter(o => o.x != null).sort((p, q) => p.x - q.x); return v.length > 1 ? `${v[0].m} ${f(v[0].x)} → ${v[v.length - 1].m} ${f(v[v.length - 1].x)}` : ""; };
  const sig = pm.hrs.map((_, i) => { const e = D.ens && D.ens.p[D.ens.hrs.indexOf(pm.hrs[i])]; return M.wet(pm.m, i, e && e.length ? Math.round(100 * e.filter(v => v >= .1).length / e.length) : null); });
  const wet = rain.filter(o => o.x >= 1).length, dry = rain.filter(o => o.x < .2).length, st = sp(tmax), sg = sp(gmax), split = wet > 0 && dry > 0;
  /* même règle que le bulletin : élevée si rafales ≤ 15 km/h et max ≤ 2 °C d'écart et accord sur la pluie */
  const lvl = sg <= 15 && st <= 2 && !split ? "h" : sg > 30 || st > 4 || (split && [2, 3].includes(wet)) ? "f" : "m";
  const why = [`écart de ${r1(st)} °C sur le max`, `${r0(sg)} km/h sur les rafales`, split ? `pluie : ${wet} modèle(s) mouille(nt), ${dry} sec(s)` : wet === ms.length ? "tous annoncent de la pluie" : wet ? "" : M.wetShort(sig) || "tous secs"].filter(Boolean);
  const T = [["Pluie ou bruine", (s => s ? s[0].toUpperCase() + s.slice(1) : "Aucun signal")(M.wetShort(sig)), M.wetPhrase(sig, pm.hrs)], ["Max (7-20 h)", r1(md(tmax)) + " °C", hiLo(tmax)], ["Min", r1(md(tmin)) + " °C", hiLo(tmin)], ["Rafales max", r0(md(gmax)) + " km/h", hiLo(gmax, r0)], ["Pluie (24 h)", M.mm(md(rain), Math.max(0, ...rain.map(o => o.x || 0))), `${wet}/${ms.length} modèles ≥ 1 mm`]];
  if (capm.length) T.push(["CAPE max", r0(md(capm)) + " J/kg", hiLo(capm, r0)]);
  if (iso.length) T.push(["Isotherme 0 °C", r0(Math.round(md(iso) / 50) * 50) + " m", "médiane de la journée"]);
  if (D.ens && D.ens.p.length) { const pp = D.ens.p.map(a => a.length ? a.filter(v => v >= .1).length / a.length : 0); T.push(["Proba pluie max", r0(mx(pp) * 100) + " %", `ensembles, ${D.ens.n} scénarios`]); }
  $("cSynth").innerHTML = `<h2>${esc(M.dayLabel(D.S.date))} <span class="conf ${lvl}">${{h: "Confiance élevée", m: "Confiance moyenne", f: "Confiance faible"}[lvl]}</span></h2>
    <p class="note">${ms.length} modèles : ${esc(why.join(", "))}.${D.elev != null ? " Altitude de calcul " + r0(D.elev) + " m." : ""}</p>
    <div class="tiles">${T.map(([k, v, s]) => `<div class="tile"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="s">${esc(s)}</div></div>`).join("")}</div><p class="note" id="cRuns"></p>`;
  const fmt = t => new Date(t).toLocaleTimeString("fr-FR", {hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris"});
  M.loadRuns().then(r => { const p = M.MODELS.filter(m => r[m.k]).map(m => `${m.k} run ${M.pad(new Date(r[m.k].init).getUTCHours())} UTC (dispo ${fmt(r[m.k].avail)})`);
    if (p.length && $("cRuns")) $("cRuns").textContent = "Derniers runs : " + p.join(" · ") + ", heures de Paris."; });
}

/* heures des derniers runs (fichiers meta.json d'Open-Meteo) */
let runsP = null;
M.loadRuns = () => runsP || (runsP = (async () => { const r = {};
  await Promise.all(M.MODELS.map(async m => { try { const d = await M.getJSON(`https://api.open-meteo.com/data/${m.meta}/static/meta.json`, "meteo.r." + m.meta, 20);
    r[m.k] = {init: d.last_run_initialisation_time * 1000, avail: d.last_run_availability_time * 1000}; } catch (e) {} }));
  return r; })());

M.tabs.comparer = {load, redraw};
})();
