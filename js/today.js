/* Onglet « Aujourd'hui » : le bulletin du matin, recalculé en direct pour le lieu et le jour choisis.
   Mêmes règles que le bulletin e-mail (fetch.py + render_glass.py) : médiane des modèles, seuils provisoires. */
(function () {
const {$, esc, r0, r1, med, mn, mx, sum, circ, DIR, pill, icon, arrow, gcol} = M;
const H0 = 6, H1 = 22;
const VARS = "temperature_2m,relative_humidity_2m,dew_point_2m,precipitation,snowfall,weather_code,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,freezing_level_height";
const VARS_SOMMETS = "temperature_2m,precipitation,snowfall,snow_depth,weather_code,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,wind_gusts_10m,freezing_level_height";
const MODELS = () => M.MODELS.map(m => m.id).join(",");
const OK = "#2e9e6a", MID = "#f0b13a", BAD = "#d9473b", EAU = "#4f9be8", NIGHT = "#c9ced3";
let D = null;  // dernières données, pour redessiner sans recharger

const rainMax = m => Math.max(0, ...Object.values(m).map(o => sum((o.p || []).map(x => Math.max(x || 0, 0)))));
/* ---------- résumé d'une journée (médiane), pour encarts, tendances, spots ---------- */
function daySum(pm) {
  const n = pm.hrs.length; if (!n || !Object.keys(pm.m).length) return null;
  const t = M.cons(pm, "t"), g = M.cons(pm, "g"), w = M.cons(pm, "w"), p = M.cons(pm, "p"), dirs = M.consDir(pm);
  const nb = M.cons(pm, "nb"), nm = M.cons(pm, "nm"), nh = M.cons(pm, "nh"), ne = M.cons(pm, "neige");
  const codes = pm.hrs.map((_, i) => M.mode(Object.values(pm.m).map(o => o.code ? o.code[i] : null)));
  const wet = p.map((v, i) => [v || 0, i]).filter(x => x[0] >= .1), noon = Math.max(0, pm.hrs.indexOf(13));
  const i0 = wet.length ? wet.sort((a, b) => b[0] - a[0])[0][1] : noon;
  const sig = pm.hrs.map((_, i) => M.wet(pm.m, i));
  const [ic, lab] = M.wetSky(M.sky(nb[i0], nm[i0], nh[i0], p[i0], codes[i0], true, ne[i0]), sig[i0]);
  const gm = mx(g), im = g.indexOf(gm);
  return {eau: M.wetShort(sig), eauPhrase: M.wetPhrase(sig, pm.hrs), pluieMax: rainMax(pm.m), tmin: mn(t), tmax: mx(t), raf: gm, vent: mx(w), dir: dirs[im], pluie: sum(p), ciel: ic, label: lab};
}
function shortLabel(s) {
  const b = [];
  if (s.pluie >= .5) b.push(s.pluie >= 1 ? "pluie " + r0(s.pluie) + " mm" : "quelques gouttes");
  else if (s.eau) b.push(s.eau);
  if (s.raf >= 50) b.push("vent " + DIR(s.dir) + " " + r0(s.raf));
  if (!b.length) b.push(s.label.split(",")[0]);
  const t = b.join(", ").slice(0, 44); return t[0].toUpperCase() + t.slice(1);
}

/* ---------- chargement ---------- */
async function load(S) {
  const p = S.place, day = S.date, end = M.addDays(day, 3);
  const nearP = M.isNear(p, M.PERPIGNAN, 9);
  const pts = [p].concat(nearP ? [] : [M.PERPIGNAN], [M.SAINT_NAZAIRE], M.SPOTS);
  const iP = nearP ? 0 : 1, iSN = iP + 1, iSp = iSN + 1;
  M.status("Chargement du bulletin…");
  fillTextes(day);  /* encadré de la clé : affiché sans attendre les prévisions */
  const LL = a => "latitude=" + a.map(x => x.lat).join(",") + "&longitude=" + a.map(x => x.lon).join(",");
  const u = {
    main: `https://api.open-meteo.com/v1/forecast?${LL(pts)}&hourly=${VARS}&models=${MODELS()}&timezone=auto&start_date=${day}&end_date=${end}` + (p.alt != null ? "&elevation=" + pts.map((x, i) => i === 0 ? p.alt : "nan").join(",") : ""),
    som: `https://api.open-meteo.com/v1/forecast?${LL(M.SOMMETS)}&elevation=${M.SOMMETS.map(s => s.alt).join(",")}&hourly=${VARS_SOMMETS}&models=${MODELS()}&timezone=Europe%2FParis&start_date=${day}&end_date=${day}`,
    ens: `https://ensemble-api.open-meteo.com/v1/ensemble?latitude=${p.lat}&longitude=${p.lon}&hourly=precipitation&models=icon_seamless,ecmwf_ifs025,gfs025&timezone=auto&start_date=${day}&end_date=${day}`,
    mer: `https://marine-api.open-meteo.com/v1/marine?${LL(M.SPOTS)}&hourly=sea_surface_temperature,wave_height,wave_period,wave_direction&minutely_15=sea_level_height_msl&timezone=Europe%2FParis&start_date=${M.addDays(day, -1)}&end_date=${day}`,
    bil: `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&hourly=temperature_2m,wind_gusts_10m,precipitation,temperature_2m_previous_day1,wind_gusts_10m_previous_day1,precipitation_previous_day1&models=${MODELS()}&timezone=auto&start_date=${M.addDays(M.ymd(new Date()), -1)}&end_date=${M.addDays(M.ymd(new Date()), -1)}`};
  const key = t => M.ckey("j" + t, p, day);
  const R = await Promise.allSettled([M.getJSON(u.main, key("m"), 30), M.getJSON(u.som, M.ckey("js", M.SOMMETS[0], day), 60),
    M.getJSON(u.ens, key("e"), 60), M.getJSON(u.mer, M.ckey("jmer", M.SPOTS[0], day), 60), M.getJSON(u.bil, key("b"), 180)]);
  const [rm, rs, re, rmer, rb] = R;
  const errs = R.map((r, i) => r.status === "rejected" ? ["Prévisions", "Montagne", "Ensembles", "Mer", "Bilan"][i] + " : " + r.reason.message : null).filter(Boolean);
  const locs = rm.status === "fulfilled" ? M.asList(rm.value) : null;
  D = {S: {...S}, locs, iP, iSN, iSp, som: rs.status === "fulfilled" ? M.asList(rs.value) : null,
    ens: re.status === "fulfilled" ? re.value : null, mer: rmer.status === "fulfilled" ? M.asList(rmer.value) : null,
    bil: rb.status === "fulfilled" ? rb.value : null};
  render();
  $("status").innerHTML = errs.length ? '<span class="err">' + errs.map(esc).join("<br>") + "</span>" : "";
}

/* ---------- rendu ---------- */
function render() {
  const out = $("v-aujourdhui");
  if (!D || !D.locs) { out.innerHTML = '<div class="card"><p>Pas de prévision disponible pour l\'instant.</p></div>'; return; }
  const {S, locs} = D, day = S.date, loc = locs[0];
  const pm = M.perModel(loc, day, H0, H1), h = pm.hrs, n = h.length, ms = Object.keys(pm.m);
  if (!ms.length) { out.innerHTML = '<div class="card"><p>Aucun modèle ne couvre ce jour.</p></div>'; return; }
  const c = {t: M.cons(pm, "t"), w: M.cons(pm, "w"), g: M.cons(pm, "g"), p: M.cons(pm, "p"), dir: M.consDir(pm), hum: M.cons(pm, "hum"),
    nb: M.cons(pm, "nb"), nm: M.cons(pm, "nm"), nh: M.cons(pm, "nh"), ne: M.cons(pm, "neige"), dew: M.cons(pm, "dew"), pmsl: M.cons(pm, "pmsl")};
  c.ress = c.t.map((t, i) => M.windChill(t, c.w[i]));
  c.neb = h.map((_, i) => Math.round(100 * (1 - (1 - (c.nb[i] || 0) / 100) * (1 - (c.nm[i] || 0) / 100) * (1 - (c.nh[i] || 0) / 100))));
  const sun = M.sun(day, loc.latitude, loc.longitude, loc.utc_offset_seconds || 0);
  const isDay = hh => sun.lever != null && sun.lever <= hh + .5 && hh + .5 <= sun.coucher;
  const codes = h.map((_, i) => M.mode(ms.map(k => pm.m[k].code ? pm.m[k].code[i] : null)));
  c.ciel = h.map((hh, i) => M.sky(c.nb[i], c.nm[i], c.nh[i], c.p[i], codes[i], isDay(hh), c.ne[i]));
  c.cielAcc = h.map((_, i) => new Set(ms.map(k => { const o = pm.m[k]; return M.sky(o.nb && o.nb[i], o.nm && o.nm[i], o.nh && o.nh[i], o.p && o.p[i], o.code && o.code[i], true, o.neige && o.neige[i])[0]; })).size);
  c.proba = D.ens ? (() => { const eh = D.ens.hourly, cols = Object.keys(eh).filter(k => k.startsWith("precipitation"));
    return h.map(hh => { const i = eh.time.findIndex(t => +t.slice(11, 13) === hh); if (i < 0) return null; const v = cols.map(k => eh[k][i]).filter(x => x != null); return v.length ? Math.round(100 * v.filter(x => x >= .1).length / v.length) : null; }); })() : h.map(() => null);
  c.sig = h.map((_, i) => M.wet(pm.m, i, c.proba[i]));
  c.pMax = h.map((_, i) => Math.max(0, ...ms.map(k => pm.m[k].p && pm.m[k].p[i] || 0)));
  c.ciel = c.ciel.map((x, i) => M.wetSky(x, c.sig[i]));
  const tmin = mn(c.t), tmax = mx(c.t), rmin = mn(c.ress), hmin = h[c.t.indexOf(tmin)], hmax = h[c.t.indexOf(tmax)];
  const gmax = mx(c.g), imax = c.g.indexOf(gmax), i13 = Math.max(0, h.indexOf(13)), noon = c.ciel[i13];
  const conf = confiance(pm, c.sig), alerts = estimateAlerts(pm, c, h);
  const eau = (g, i) => g === "ok" && c.sig[i] ? "eau" : g;  /* vent et froid corrects, mais pluie ou bruine possible */
  const velo = h.map((hh, i) => sun.lever != null && hh >= sun.lever - .5 && hh <= sun.coucher - 1 ? eau(M.grade(c.g[i], c.p[i], c.ress[i], M.VELO), i) : "nuit");
  const marche = h.map((hh, i) => eau(M.grade(c.g[i], c.p[i], c.ress[i], M.MARCHE), i));
  const windows = kind => { const wins = []; let st = null;
    for (let i = 0; i <= n; i++) { const good = i < n && velo[i] === kind; if (good && st == null) st = h[i]; if (!good && st != null) { wins.push(`${st}–${h[i - 1] + 1} h`); st = null; } }
    return wins.slice(0, 2).join(" · "); };
  const winSec = windows("ok"), winEau = windows("eau"), bestV = winSec || winEau || "aucune";
  const sousV = winSec ? "sans pluie ni bruine annoncée, vent et ressenti dans les seuils" + (winEau ? `<br>+ ${winEau} si tu acceptes un risque d'eau` : "")
    : winEau ? "vent et ressenti corrects, mais <b>risque d'eau</b> : pas de créneau sec garanti" : "de jour, vent et ressenti dans les seuils";
  const sk = M.SKY_COLORS[noon[0].replace("_n", "")] || M.SKY_COLORS.clair;
  const now = new Date(), nowIdx = day === M.ymd(now) ? h.indexOf(now.getHours()) : -1;
  let o = "";

  /* --- en-tête : ciel du jour --- */
  o += `<div class="hero" style="background:linear-gradient(170deg,${sk[0]},${sk[1]} 60%,#139c96)">
    <div class="hero-row"><div><div class="hk">${esc(M.dayLabel(day))}</div><div class="hn">${esc(S.place.n)}</div>
    <div class="hl">${esc(c.sig[i13] ? noon[1].replace(/ \([^()]*\)$/, "") : noon[1])}</div><div class="hk">min ${r0(tmin)}° · max ${r0(tmax)}° · ressenti ${r0(rmin)}°</div></div>
    <div class="hr">${icon(noon[0], 64)}<div class="hbig">${r0(tmax)}°</div></div></div>`;
  /* alertes */
  const worst = Math.max(0, ...alerts.map(a => ({jaune: 1, orange: 2, rouge: 3})[a.niveau]));
  o += `<div class="glass alerts" style="border-color:${["rgba(255,255,255,.4)", "#f7d23e", "#f28c28", "#e5372b"][worst]}"><div class="gk">${icon("g_alerte", 20)} Alertes</div>
    <p class="gl">Vigilance Météo-France : <a href="https://vigilance.meteofrance.fr/fr" rel="noopener">voir la carte officielle</a></p>
    <div class="gk sep">Mon analyse des modèles</div>
    ${alerts.length ? alerts.map(a => `<div class="al"><i class="sq" style="background:${{jaune: "#f7d23e", orange: "#f28c28", rouge: "#e5372b"}[a.niveau]}"></i><div><b>${esc(a.titre)}</b> · ${esc(a.detail)}<div class="gs">${esc(a.modeles)} · ${esc(a.confiance)}</div></div></div>`).join("") : '<p class="gl">Rien à signaler.</p>'}
    <div class="gs">Mes alertes ne remplacent pas la vigilance officielle. Seuils provisoires, à calibrer ensemble.</div></div>`;
  /* résumé + confiance */
  o += `<div class="glass"><p class="sum" id="tSum">${esc(autoResume(c, h))}</p>
    <p class="sum" id="tEau">${icon("g_pluie", 18)} ${esc(M.wetPhrase(c.sig, h))}</p>
    <p class="gs" id="tConf"><span class="conf ${conf.niveau[0]}">Confiance ${esc(conf.niveau)}</span> ${esc(conf.raison)}</p><p class="gs" id="tFor"></p></div>`;
  /* bandeau toutes les 2 h */
  o += `<div class="glass strip">` + h.map((hh, i) => i % 2 ? "" : `<div><div class="gs">${hh} h</div>${icon(c.ciel[i][0], 30)}<b>${r0(c.t[i])}°</b>
    <div class="sw2">${arrow(c.dir[i], 12, "#fff")}${r0(c.w[i])}</div>${pill(c.g[i])}</div>`).join("") + `</div>
    <div class="gs pad">Vent en km/h : flèche = où va le vent, chiffre = vent moyen, pastille = rafales, du gris (faibles) au rouge (très fortes).</div>`;
  /* tuiles */
  o += `<div class="gtiles">
    <div class="glass t"><div class="gk">${icon("g_temp", 20)} Températures</div><div class="tb">${r0(tmin)}° / ${r0(tmax)}°</div><div class="gs">min à ${hmin} h · max à ${hmax} h<br>ressenti ${r0(rmin)}° · humidité ${r0(mn(c.hum))}–${r0(mx(c.hum))} %</div></div>
    <div class="glass t"><div class="gk">${icon("g_vent", 20)} Vent</div><div class="tb">${DIR(c.dir[imax])} ${r0(mx(c.w))}</div><div class="gs">km/h, rafales ${pill(gmax)} vers ${h[imax]} h</div></div>
    <div class="glass t"><div class="gk">${icon("g_pluie", 20)} Pluie</div><div class="tb">${M.mm(sum(c.p), rainMax(pm.m))}</div><div class="gs">cumul ${H0} h – ${H1} h<br>${esc(M.wetShort(c.sig) || "aucun signal de pluie")}${mx(c.proba) != null ? " · proba max " + mx(c.proba) + " %" : ""}</div></div>
    <div class="glass t"><div class="gk">${icon("g_velo", 20)} Fenêtre vélo</div><div class="tb" style="font-size:${bestV.length < 9 ? 28 : 20}px">${esc(bestV)}</div><div class="gs">${sousV}</div></div></div>`;
  /* soleil */
  const sc = []; for (let q = 0; q < 64; q++) { const t = 6 + q / 4 + .125;
    const col = sun.aube == null ? "#14203a" : t < sun.aube || t > sun.crepuscule ? "#14203a" : t < sun.lever || t > sun.coucher ? "#4a5fa0" : sun.doree.some(([a, b]) => a != null && b != null && a <= t && t <= b) ? "#ffc14d" : "rgba(255,255,255,.75)";
    sc.push(`<i style="background:${col}"></i>`); }
  o += `<div class="glass"><div class="gk">${icon("g_soleil", 20)} Soleil</div><div class="sunbar">${sc.join("")}</div><div class="sunax">${[6, 9, 12, 15, 18, 21].map(x => `<span>${x} h</span>`).join("")}</div>
    <div class="sungrid">${[["Aube", M.hm(sun.aube)], ["Lever", M.hm(sun.lever)], ["Midi", M.hm(sun.midi)], ["Coucher", M.hm(sun.coucher)], ["Crépuscule", M.hm(sun.crepuscule)],
      ["Durée", sun.duree != null ? M.hm(sun.duree) + (sun.delta != null ? ` (${M.sg(sun.delta)} min)` : "") : "—"]].map(([k, v]) => `<div><div class="gs">${k}</div><b>${v}</b></div>`).join("")}</div>
    <div class="gs">Heures dorées : ${M.hm(sun.doree[0][0])} – ${M.hm(sun.doree[0][1])} et ${M.hm(sun.doree[1][0])} – ${M.hm(sun.doree[1][1])}. Soleil à ${r0(sun.hauteur)}° à midi. Calcul local, sans le relief.</div></div>`;
  o += `</div>`; // fin hero

  /* radar animé (RainViewer) + liens Meteociel (images non republiables ici) */
  o += card("Radar de pluie, 2 dernières heures", "g_pluie", M.radarCard() + `<p class="note">Mosaïque des radars européens via RainViewer, une image toutes les 10 min. La version gratuite s'arrête au zoom régional : en zoomant plus, l'image s'agrandit sans gagner en détail. Plus fin et avec la neige et la foudre, chez Meteociel :</p>
    <p class="links"><a class="btn alt" href="https://www.meteociel.fr/observations-meteo/radar2.php?region=so&mode=1&freq=15" rel="noopener">Radar pluie et neige, sud-ouest</a>
    <a class="btn alt" href="https://www.meteociel.fr/observations-meteo/radar2.php?region=no&mode=1&freq=15" rel="noopener">Radar, nord-ouest (Saint-Nazaire)</a>
    <a class="btn alt" href="https://www.meteociel.fr/observations-meteo/foudre.php" rel="noopener">Impacts de foudre</a></p>`);
  /* courbes */
  o += card("Températures", "g_temp", `<svg class="ch" id="tc1"></svg><div class="read" id="tr1"></div>
    <p class="note">Trait épais : médiane des ${ms.length} modèles. Bande grise : écart entre modèles. Pointillés bleus : ressenti. Pointillés verts : point de rosée (brouillard ou givre possible quand la température le rejoint).</p>`);
  o += card("Vent", "g_vent", `<svg class="ch" id="tc2"></svg><div class="read" id="tr2"></div>
    <p class="note">Bleu : vent moyen. Points : rafales colorées selon leur force (${M.GUSTS.map(g => `<span style="color:${g[1]}">●</span> ${g[2]}`).join(" · ")}). Bande : écart des rafales entre modèles. Flèches : où va le vent.</p>`);
  /* heure par heure */
  o += card("Heure par heure", "g_soleil", `<div class="hh">` + h.map((hh, i) => `<div class="hhr${i === nowIdx ? " now" : ""}">
    <div class="hhh"><span class="hb">${hh} h</span> ${esc(c.ciel[i][1])}${c.cielAcc[i] >= 4 ? ' · <span class="warn">incertain</span>' : ""}</div>
    <div class="hhg">${icon(c.ciel[i][0], 40)}<div><b class="big">${r0(c.t[i])}°</b><span>${r0(c.ress[i])}° ress.</span></div>
    <div><b>${M.mm(c.p[i], c.pMax[i])}</b><span>${c.proba[i] != null ? c.proba[i] + " %" : "–"}</span></div>
    <div><b>${arrow(c.dir[i], 13)} ${DIR(c.dir[i])} ${r0(c.w[i])}</b><span style="color:${gcol(c.g[i])};font-weight:700">${r0(c.g[i])} km/h</span></div>
    <div><b>${c.neb[i]} %</b><span>nuages</span></div><div><b>${r0(c.hum[i])} %</b><span>humidité</span></div></div></div>`).join("") + `</div>
    <p class="note">Valeurs médianes des modèles ; probabilité de pluie = part des 122 scénarios d'ensemble à 0,1 mm/h ou plus. « 0–0,3 mm » : la médiane est sèche mais un modèle au moins mouille. « Bruine possible » est signalée même à 0 mm si l'air est saturé sous un ciel bas. Ciel : dégagé &lt; 10 % couvert, quelques nuages &lt; 1/3, éclaircies ≈ 1/2, très nuageux &gt; 2/3, couvert = jamais de soleil. « Incertain » : les modèles décrivent 4 ciels différents ou plus.</p>`);
  /* carte du vent animée (js/vent.js) */
  o += M.ventCard();
  o += M.windyCard();
  /* montagne */
  o += montagne(day);
  /* mer */
  o += mer(day);
  /* fenêtres */
  const band = (lab, arr) => `<div class="win"><span>${lab}</span><div>${arr.map(x => `<i style="background:${{ok: OK, eau: EAU, mid: MID, bad: BAD, nuit: NIGHT}[x]}"></i>`).join("")}</div></div>`;
  o += card("Fenêtres favorables", "g_velo", `<p id="tSeance" hidden></p>` + band("Vélo", velo) + band("Marche", marche) + `<div class="win ax"><span></span><div>${h.map(hh => `<em>${hh % 3 ? "" : hh}</em>`).join("")}</div></div>
    <p class="note"><span style="color:${OK}">●</span> favorable et sans pluie annoncée · <span style="color:${EAU}">●</span> favorable mais pluie ou bruine possible · <span style="color:${MID}">●</span> exposé · <span style="color:${BAD}">●</span> défavorable · <span style="color:${NIGHT}">●</span> nuit. Seuils provisoires vélo : rafales &lt; ${M.VELO.raf_ok} km/h, aucun signal de pluie, ressenti ≥ 0 °C ; marche : rafales &lt; ${M.MARCHE.raf_ok} km/h, aucun signal de pluie.</p>`);
  /* le pourquoi : rédigé chaque matin par Claude */
  o += card("Le pourquoi", null, `<div id="tWhy"></div><p class="muted" id="tWhyNo">L'explication de la situation et la notion du jour sont rédigées chaque matin dans l'e-mail de 6 h 30. Elles s'affichent ici dès que la clé des textes est créée et déverrouillée sur cet appareil (encadré plus haut).</p>
    <p class="note">Indice pour lire toi-même : pression au niveau de la mer ${r0(c.pmsl[0])} hPa à ${h[0]} h, ${r0(c.pmsl[n - 1])} hPa à ${h[n - 1]} h (${M.sg(Math.round((c.pmsl[n - 1] - c.pmsl[0]) || 0))} hPa). Une baisse de plus de 3 hPa en 3 h annonce souvent une dégradation.</p>`);
  /* écart entre modèles */
  const rows = ms.map(k => { const m = M.MODELS.find(x => x.k === k), mm = pm.m[k];
    return `<tr><td>${M.dot(m.c)}${k}</td><td>${r1(mx(mm.t))}°</td><td>${pill(mx(mm.g))} km/h</td><td>${M.mm(sum(mm.p), sum(mm.p))}</td></tr>`; }).join("");
  o += card("Écart entre les modèles", "g_temp", `<table class="tbl"><tr><th>Modèle</th><th>T. max</th><th>Rafale max</th><th>Pluie</th></tr>${rows}</table>
    <p class="note" id="tRuns"></p><h3>Ce qui pourrait changer</h3><div id="tChg">${autoChanger(pm).map(x => `<p>· ${esc(x)}</p>`).join("")}</div>
    <p class="note">Le détail heure par heure de chaque modèle est dans l'onglet <a href="#comparer">Comparer</a>.</p>`);
  /* encarts */
  o += `<div class="duo">` + [[D.iP, "Perpignan"], [D.iSN, "Saint-Nazaire"]].map(([i, nom]) => encart(locs[i], nom, day)).join("") + `</div>`;
  /* bilan */
  o += bilan();
  /* notion */
  o += card("La notion du jour", "g_soleil", `<div id="tNotion"></div><p class="muted" id="tNotNo">Rédigée chaque matin dans l'e-mail. Les notions déjà vues, les schémas et les quiz sont dans l'onglet <a href="#formation">Formation</a>.</p>`);
  o += `<p class="foot">Sources : Open-Meteo (Météo-France AROME/ARPEGE, DWD ICON, ECMWF IFS, NOAA GFS ; ensembles ICON-EPS, ECMWF-ENS, GEFS ; mer : modèles marins Open-Meteo). Établi : tous les modèles d'accord. Probable : la médiane. Hypothèse : signalée comme telle.</p>`;
  out.innerHTML = o;
  runsLine();
  fillTextes(day);
  D.c = c; D.h = h; D.pm = pm; D.nowIdx = nowIdx;
  drawCharts();
  M.ventInit(day, D.S.place);
  M.windyInit(D.S.place);
  M.radarInit(D.S.place);
}
/* textes rédigés chaque matin par Claude (chiffrés dans le dépôt) : remplacent les textes automatiques */
async function fillTextes(day) {
  const T = await M.textes(day), host = $("secretHost");
  M.secretCard(host, () => { fillTextes(day); });
  if (!T || !$("tSum")) return;
  const set = (id, txt) => { const e = $(id); if (e && txt) { e.textContent = txt; e.hidden = false; } };
  set("tSum", T.resume);
  if (T.confiance && T.confiance.niveau) { const n = T.confiance.niveau; $("tConf").innerHTML = `<span class="conf ${esc(n[0])}">Confiance ${esc(n)}</span> ${esc(T.confiance.raison || "")}`; }
  if (T.lieu && !M.isNear({lat: T.lieu.lat, lon: T.lieu.lon}, D.S.place, 9)) set("tFor", "Textes rédigés ce matin pour " + T.lieu.nom + " : les chiffres, eux, sont ceux de " + D.S.place.n + ".");
  set("tSeance", T.seance);
  set("tMont", T.montagne && (T.montagne.commentaire || T.montagne));
  set("tMer", T.mer && (T.mer.commentaire || T.mer));
  if (T.pourquoi) { $("tWhy").innerHTML = T.pourquoi.map(x => `<p>${esc(x)}</p>`).join(""); $("tWhyNo").hidden = true; }
  if (T.changer) $("tChg").innerHTML = T.changer.map(x => `<p>· ${esc(x)}</p>`).join("");
  if (T.notion && T.notion.titre) { $("tNotion").innerHTML = M.notionHTML(T.notion); $("tNotNo").hidden = true; }
}
function card(title, ic, body) { return `<div class="card"><h2>${ic ? icon(ic, 22) + " " : ""}${esc(title)}</h2>${body}</div>`; }
function runsLine() {
  const el = $("tRuns"); if (!el) return;
  const fmt = t => new Date(t).toLocaleTimeString("fr-FR", {hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris"});
  M.loadRuns().then(r => { const p = M.MODELS.filter(m => r[m.k]).map(m => `${m.k} run ${M.pad(new Date(r[m.k].init).getUTCHours())} UTC (dispo ${fmt(r[m.k].avail)})`);
    if (p.length && $("tRuns")) $("tRuns").textContent = "Derniers runs : " + p.join(" · ") + ", heures de Paris."; });
}
function drawCharts() {
  M.ventRedraw(); M.radarRedraw();
  if (!D || !D.c || !$("tc1")) return;
  const {c, h, pm, nowIdx} = D, ms = Object.keys(pm.m);
  const tc = h.map((_, i) => ms.map(k => pm.m[k].t[i]));
  const di = nowIdx >= 0 ? nowIdx : Math.max(0, h.indexOf(15));
  M.chart("tc1", "tr1", {hrs: h, minSpan: 6, nowIdx, defIdx: di, labels: true,
    band: {lo: tc.map(mn), hi: tc.map(mx)},
    series: [{k: "rosée", c: "#3aa17e", w: 1.6, dash: true, v: c.dew}, {k: "ressenti", c: "#2f7fc1", w: 1.8, dash: true, v: c.ress}, {k: "temp.", c: "#0f1720", w: 3.2, v: c.t}],
    read: i => `<span class="h">${h[i]} h</span><span>${r1(c.t[i])} °C</span><span>ressenti ${r1(c.ress[i])} °C</span><span>rosée ${r1(c.dew[i])} °C</span><span>écart modèles ${r1(mx(tc[i]) - mn(tc[i]))} °C</span>`});
  const gc = h.map((_, i) => ms.map(k => pm.m[k].g[i]));
  M.chart("tc2", "tr2", {hrs: h, min: 0, minSpan: 30, nowIdx, defIdx: di, labels: true, arrows: c.dir,
    band: {lo: gc.map(mn), hi: gc.map(mx)}, dots: {v: c.g, col: gcol},
    series: [{k: "vent", c: "#2f7fc1", w: 2.6, v: c.w}],
    read: i => `<span class="h">${h[i]} h</span><span>vent ${r0(c.w[i])} km/h du ${DIR(c.dir[i])}</span><span>rafales ${pill(c.g[i])}</span><span>modèles ${r0(mn(gc[i]))} à ${r0(mx(gc[i]))}</span>`});
}

/* ---------- confiance, alertes, textes automatiques (repris de fetch.py) ---------- */
function stats(pm, k, agg) { const o = {}; for (const m in pm.m) if (pm.m[m][k]) o[m] = agg(pm.m[m][k]); return o; }
function confiance(pm, sig) {
  const raf = stats(pm, "g", mx), t = stats(pm, "t", mx), pl = stats(pm, "p", sum), ks = Object.keys(raf);
  const sr = Math.round(mx(Object.values(raf)) - mn(Object.values(raf))), stt = mx(Object.values(t)) - mn(Object.values(t));
  const wet = Object.keys(pl).filter(k => pl[k] >= 1), split = wet.length > 0 && wet.length < ks.length;
  const niveau = sr <= 15 && stt <= 2 && !split ? "élevée" : sr > 30 || stt > 4 || (split && [2, 3].includes(wet.length)) ? "faible" : "moyenne";
  const hi = ks.reduce((a, b) => raf[a] >= raf[b] ? a : b), lo = ks.reduce((a, b) => raf[a] <= raf[b] ? a : b);
  const bits = [`écart de ${sr} km/h sur les rafales (${hi} ${r0(raf[hi])}, ${lo} ${r0(raf[lo])})`, `${r0(stt)}° sur le maximum`];
  bits.push(split ? `pluie prévue par ${wet.join(", ")} seulement` : wet.length ? "tous les modèles mouillent" : M.wetShort(sig) ? "moins de 1 mm partout, mais " + M.wetShort(sig) : "accord sur un temps sec");
  const s = bits.join(" ; "); return {niveau, raison: s[0].toUpperCase() + s.slice(1) + "."};
}
function estimateAlerts(pm, c, h) {
  const m = pm.m, ks = Object.keys(m), n = ks.length, out = [];
  const conf = k => k === n ? "établi" : k > n / 2 ? "probable" : "possible";
  const raf = mx(c.g), peaks = {}; ks.forEach(k => peaks[k] = mx(m[k].g));
  const levels = [["rouge", 90, "Vent violent"], ["orange", 70, "Vent fort"], ["jaune", 50, "Vent gênant à vélo"]];
  const lvl = levels.find(L => raf >= L[1]) || levels.find(L => mx(Object.values(peaks)) >= L[1]);
  if (lvl) { const [niveau, thr, titre] = lvl, k = ks.filter(x => peaks[x] >= thr).length;
    const span = h.filter((_, j) => c.g[j] >= thr), when = span.length > 1 ? `, de ${span[0]} h à ${span[span.length - 1] + 1} h` : span.length ? ` vers ${span[0]} h` : "";
    const higher = ks.filter(x => peaks[x] >= thr + 20), note = higher.length ? ` ; ${higher.join(", ")} va jusqu'à ${r0(mx(higher.map(x => peaks[x])))} km/h` : "";
    out.push({niveau, titre, detail: `rafales ${r0(raf)} km/h${when}${note}`, modeles: `${k} modèles sur ${n} au-dessus de ${thr} km/h`, confiance: conf(k)}); }
  const tot = sum(c.p), kp = ks.filter(x => sum(m[x].p) >= 10).length;
  if (kp) out.push({niveau: tot >= 30 ? "orange" : "jaune", titre: "Pluie abondante", detail: `${r0(tot)} mm sur la journée`, modeles: `${kp} modèles sur ${n}`, confiance: conf(kp)});
  const ko = ks.filter(x => (m[x].code || []).some(v => [95, 96, 99].includes(v))).length;
  if (ko) out.push({niveau: "orange", titre: "Orages", detail: "risque d'orage dans la journée", modeles: `${ko} modèles sur ${n}`, confiance: conf(ko)});
  const rm = mn(c.ress);
  if (rm <= -5) out.push({niveau: rm <= -10 ? "orange" : "jaune", titre: "Froid ressenti", detail: `ressenti jusqu'à ${r0(rm)} °C`, modeles: "médiane", confiance: "probable"});
  return out.sort((a, b) => ({jaune: 1, orange: 2, rouge: 3})[b.niveau] - ({jaune: 1, orange: 2, rouge: 3})[a.niveau]);
}
function autoResume(c, h) {
  const tot = sum(c.p), rain = tot >= 1 ? `pluie ${r0(tot)} mm` : tot >= .2 ? "quelques gouttes" : M.wetShort(c.sig) || "sec", g = mx(c.g), i = c.g.indexOf(g);
  return `${r0(mn(c.t))} à ${r0(mx(c.t))} °C, ${rain}, vent de ${DIR(c.dir[i])} en rafales jusqu'à ${r0(g)} km/h vers ${h[i]} h.`;
}
function autoChanger(pm) {
  const raf = stats(pm, "g", mx), ks = Object.keys(raf), hi = ks.reduce((a, b) => raf[a] >= raf[b] ? a : b), lo = ks.reduce((a, b) => raf[a] <= raf[b] ? a : b);
  const o = [`Rafales : ${hi} est le plus fort (${r0(raf[hi])} km/h), ${lo} le plus faible (${r0(raf[lo])} km/h).`];
  const pl = stats(pm, "p", sum); if (mx(Object.values(pl)) >= .05) o.push("Pluie : " + Object.entries(pl).map(([k, v]) => `${k} ${r1(v)} mm`).join(", ") + ".");
  return o;
}

/* ---------- montagne ---------- */
function montagne(day) {
  if (!D.som) return card("Montagne et neige", "neige_g", '<p class="muted">Données montagne indisponibles.</p>');
  const sm = M.SOMMETS.map((s, k) => {
    const pm = M.perModel(D.som[k], day, H0, H1); if (!Object.keys(pm.m).length) return null;
    const t = M.cons(pm, "t"), w = M.cons(pm, "w"), g = M.cons(pm, "g"), ne = M.cons(pm, "neige"), iso = M.cons(pm, "iso0").filter(x => x != null), sol = M.cons(pm, "sol").filter(x => x != null);
    const i7 = Math.max(0, pm.hrs.indexOf(13)), code = M.mode(Object.values(pm.m).map(o => o.code ? o.code[i7] : null)), gm = mx(g);
    return {...s, tmin: mn(t), tmax: mx(t), ress: mn(t.map((x, i) => M.windChill(x, w[i]))), vent: mx(w), raf: gm, dir: M.consDir(pm)[g.indexOf(gm)],
      neige: sum(ne), sol: sol.length ? M.med(sol) * 100 : null, iso0: iso.length ? Math.round(M.med(iso) / 50) * 50 : null, isoLo: mn(iso), isoHi: mx(iso),
      ciel: M.sky(M.cons(pm, "nb")[i7], M.cons(pm, "nm")[i7], M.cons(pm, "nh")[i7], M.cons(pm, "p")[i7], code, true, ne[i7])};
  }).filter(Boolean);
  if (!sm.length) return "";
  const worst = sm.reduce((a, b) => a.raf >= b.raf ? a : b), neige = sm.filter(p => p.neige > 0);
  const isos = sm.map(p => p.iso0).filter(x => x != null);
  let com = `Rafales jusqu'à ${r0(worst.raf)} km/h au ${worst.n}, ressenti ${r0(mn(sm.map(p => p.ress)))} °C au plus froid. `;
  com += neige.length ? "Neige fraîche : " + neige.map(p => `${p.massif} ${r0(p.neige)} cm`).join(", ") + ". " : "Pas de neige fraîche. ";
  if (isos.length) com += `Isotherme 0 °C entre ${r0(mn(isos))} et ${r0(mx(isos))} m.`;
  const tile = p => { const iso = p.iso0 == null ? "n.d." : p.iso0 >= p.alt ? `${r0(p.iso0)} m<small>sommet en dessous : dégel</small>` : `${r0(p.iso0)} m<small>sommet ${r0(p.alt - p.iso0)} m plus haut : gel</small>`;
    return `<div class="tile2"><div class="row2"><div><div class="kk">${esc(p.massif)}</div><b>${esc(p.n)}</b> <span class="muted">${r0(p.alt)} m</span></div>${icon(p.ciel[0], 40)}</div>
    <div class="tt"><b>${r0(p.tmin)}°</b> / <b>${r0(p.tmax)}°</b><small>min / max · ressenti ${r0(p.ress)}°</small></div>
    <table class="kv"><tr><td>Vent au sommet</td><td>${arrow(p.dir, 12)} ${DIR(p.dir)} ${r0(p.vent)} ${pill(p.raf)}</td></tr>
    <tr><td>Neige</td><td>${r0(p.neige)} cm fraîche${p.sol != null ? `<small>${r0(p.sol)} cm au sol</small>` : ""}</td></tr><tr><td>Point 0 °C</td><td>${iso}</td></tr></table></div>`; };
  const order = ["Albères", "Canigou", "Carlit", "Cerdagne"];
  /* profil : sommets d'ouest en est, à l'échelle, bande de l'isotherme 0 °C */
  const W = 600, Hh = 170, ymax = 3200, X = lon => 30 + (lon - 1.85) / (3.0 - 1.85) * (W - 60), Y = a => Hh - 20 - a / ymax * (Hh - 30);
  const pk = sm.slice().sort((a, b) => a.lon - b.lon);
  let prof = `<svg viewBox="0 0 ${W} ${Hh}" class="prof" role="img" aria-label="Profil des sommets et isotherme 0 °C">`;
  const ilo = mn(sm.map(p => p.isoLo)), ihi = mx(sm.map(p => p.isoHi));
  if (ilo != null) prof += `<rect x="0" y="${Y(Math.min(ihi, ymax))}" width="${W}" height="${Math.max(2, Y(ilo) - Y(Math.min(ihi, ymax)))}" fill="#5aa9e6" opacity=".25"/><text x="${W - 4}" y="${Y(Math.min(ihi, ymax)) - 4}" text-anchor="end" class="lab2">0 °C : ${r0(ilo)}–${r0(ihi)} m</text>`;
  prof += `<path d="M0,${Y(0)}` + pk.map(p => `L${X(p.lon) - 40},${Y(p.alt * .45)}L${X(p.lon)},${Y(p.alt)}L${X(p.lon) + 40},${Y(p.alt * .45)}`).join("") + `L${W},${Y(0)}Z" fill="#8a9aa9" opacity=".55"/>`;
  pk.forEach(p => prof += `<text x="${X(p.lon)}" y="${Y(p.alt) - 6}" text-anchor="middle" class="lab2">${esc(p.n.replace("Pic du ", "").replace("Pic ", ""))} ${r0(p.alt)} m</text>`);
  prof += `<line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="#c8d2db"/></svg>`;
  return card("Montagne et neige", "neige_g", `<p><b id="tMont">${esc(com)}</b></p><div class="grid4">${order.map(m => sm.find(p => p.massif === m)).filter(Boolean).map(tile).join("")}</div>${prof}
    <p class="note">Températures ramenées à l'altitude exacte du sommet. Vent en km/h, pastille = rafales. Neige fraîche : cumul prévu ${H0} h – ${H1} h. Point 0 °C : altitude où l'air passe sous 0 °C au-dessus du massif ; sous le sommet = gel au sommet. Le détail sur 3 jours sera dans l'onglet Montagne.</p>`);
}

/* ---------- mer ---------- */
function mer(day) {
  if (!D.mer) return card("Mer", "g_pluie", '<p class="muted">Données marines indisponibles.</p>');
  const etat = v => [[.1, "calme"], [.5, "belle"], [1.25, "peu agitée"], [2.5, "agitée"], [4, "forte"], [6, "très forte"]].find(x => v < x[0])?.[1] || "grosse";
  const wcol = t => [[12, "#3f6fe0"], [14, "#2f9be0"], [17, "#1fb3b8"], [20, "#2fbf7a"], [23, "#f2a33a"]].find(x => t < x[0])?.[1] || "#f0613f";
  const tiles = M.SPOTS.map((s, k) => {
    const mh = D.mer[k].hourly, tm = mh.time, i8 = tm.indexOf(day + "T08:00"), iy = tm.indexOf(M.addDays(day, -1) + "T08:00");
    const di = tm.map((t, i) => t.startsWith(day) ? i : -1).filter(i => i >= 0 && mh.wave_height[i] != null);
    const vmax = mx(di.map(i => mh.wave_height[i])), imx = di.find(i => mh.wave_height[i] === vmax);
    const eau = i8 >= 0 ? mh.sea_surface_temperature[i8] : null, eauv = iy >= 0 ? mh.sea_surface_temperature[iy] : null, dlt = eau != null && eauv != null ? Math.round((eau - eauv) * 10) / 10 : 0;
    const air = D.locs ? daySum(M.perModel(D.locs[D.iSp + k], day, H0, H1)) : null;
    let tide = `négligeable<small>Méditerranée : 20 à 30 cm d'écart</small>`;
    if (s.marees && D.mer[k].minutely_15) { const m15 = D.mer[k].minutely_15, z = m15.sea_level_height_msl, t = m15.time, ev = [];
      for (let i = 1; i < z.length - 1; i++) { if (z[i - 1] == null || z[i] == null || z[i + 1] == null || !t[i].startsWith(day)) continue;
        if (z[i] > z[i - 1] && z[i] >= z[i + 1]) ev.push(["Pleine mer", t[i].slice(11, 16), z[i]]); else if (z[i] < z[i - 1] && z[i] <= z[i + 1]) ev.push(["Basse mer", t[i].slice(11, 16), z[i]]); }
      const rng = ev.length ? mx(ev.map(e => e[2])) - mn(ev.map(e => e[2])) : null;
      tide = (rng != null ? `marnage ${r1(rng)} m` : "") + ev.map(e => `<small>${e[0]} ${+e[1].slice(0, 2)} h ${e[1].slice(3)} · ${r1(e[2])} m</small>`).join(""); }
    return `<div class="tile2 sea"><div class="kk">${esc(s.zone)}</div><b>${esc(s.n)}</b>
      <div class="tt"><i class="sq" style="background:${wcol(eau ?? 15)}"></i><b>${r1(eau)}°</b> eau<small>${Math.abs(dlt) >= .2 ? (dlt < 0 ? "▼ " : "▲ ") + r1(Math.abs(dlt)) + "° sur 24 h" : "stable sur 24 h"}</small></div>
      <table class="kv">${air ? `<tr><td>Air</td><td>${r0(air.tmin)}° / ${r0(air.tmax)}°</td></tr>` : ""}<tr><td>Marées</td><td>${tide}</td></tr>
      <tr><td>Vagues</td><td>${r1(vmax)} m · ${r0(imx != null ? mh.wave_period[imx] : null)} s<small>mer ${etat(vmax ?? 0)}</small></td></tr>
      ${air ? `<tr><td>Vent</td><td>${arrow(air.dir, 12)} ${DIR(air.dir)} ${r0(air.vent)} ${pill(air.raf)}</td></tr>` : ""}</table></div>`;
  }).join("");
  return card("Mer", "g_pluie", `<p><b id="tMer"></b></p><div class="grid3">${tiles}</div><p class="note">Eau : température de surface au large immédiat (le bord peut différer de 1 à 2 °C). Vagues : hauteur significative et période ; état de la mer selon l'échelle de Douglas. Marées : modèle Open-Meteo au pas de 15 min, hauteurs par rapport au niveau moyen, précision limitée près des côtes.</p>`);
}

/* ---------- encarts ---------- */
function encart(loc, nom, day) {
  if (!loc) return "";
  const s = daySum(M.perModel(loc, day, H0, H1)); if (!s) return "";
  const td = [1, 2, 3].map(k => { const d = M.addDays(day, k), x = daySum(M.perModel(loc, d, H0, H1)); if (!x) return "";
    return `<div class="td"><div class="kk">${esc(new Date(d + "T12:00:00").toLocaleDateString("fr-FR", {weekday: "short"}))}</div>${icon(x.ciel, 34)}<b>${r0(x.tmin)}° / ${r0(x.tmax)}°</b><small>${esc(shortLabel(x))}</small></div>`; }).join("");
  return `<div class="card enc"><div class="row2"><div><h2>${esc(nom)}</h2><div class="tb2">${r0(s.tmin)}° / ${r0(s.tmax)}°</div></div>${icon(s.ciel, 52)}</div>
    <p class="note">${esc(s.label.split(" (")[0])}. ${esc(s.eauPhrase)}</p><p>Vent ${DIR(s.dir)} ${r0(s.vent)}, rafales ${pill(s.raf)} km/h · pluie ${M.mm(s.pluie, s.pluieMax)}</p><div class="tds">${td}</div></div>`;
}

/* ---------- bilan de la veille ---------- */
function bilan() {
  if (!D.bil) return card("Bilan de la veille", "g_temp", '<p class="muted">Bilan indisponible (service saturé). Réessaie plus tard.</p>');
  const hh = D.bil.hourly, idx = hh.time.map((t, i) => +t.slice(11, 13) >= H0 && +t.slice(11, 13) <= H1 ? i : -1).filter(i => i >= 0);
  const S_ = k => hh[k] ? idx.map(i => hh[k][i]) : [];
  const am = M.MODELS[0].id;
  let ot = S_("temperature_2m_" + am), or = S_("wind_gusts_10m_" + am), op = S_("precipitation_" + am);
  if (!ot.length || ot.some(x => x == null)) { const all = v => idx.map((_, j) => M.med(M.MODELS.map(m => (hh[v + "_" + m.id] || [])[idx[j]]))); ot = all("temperature_2m"); or = all("wind_gusts_10m"); op = all("precipitation"); }
  const obs = {tmax: mx(ot), raf: mx(or), pluie: sum(op)}, prev = {};
  M.MODELS.forEach(m => { const t = S_("temperature_2m_previous_day1_" + m.id), r = S_("wind_gusts_10m_previous_day1_" + m.id), p = S_("precipitation_previous_day1_" + m.id);
    if (t.some(x => x != null) && r.some(x => x != null)) prev[m.k] = [mx(t), mx(r), sum(p)]; });
  const ks = Object.keys(prev); if (!ks.length || obs.tmax == null) return card("Bilan de la veille", "g_temp", '<p class="muted">Bilan indisponible pour ce lieu.</p>');
  const err = k => Math.abs(prev[k][1] - obs.raf) + 3 * Math.abs(prev[k][0] - obs.tmax);
  const best = ks.reduce((a, b) => err(a) <= err(b) ? a : b), worst = ks.reduce((a, b) => err(a) >= err(b) ? a : b);
  const y = M.addDays(M.ymd(new Date()), -1);
  const rows = ks.map(k => { const dr = Math.round(prev[k][1] - obs.raf), w = Math.min(Math.abs(dr) / 20, 1) * 100;
    return `<tr><td${k === best ? ' style="font-weight:700"' : ""}>${k}</td><td style="width:45%"><div class="bar"><i style="width:${w}%;background:${k === best ? OK : Math.abs(dr) < 10 ? MID : BAD}"></i></div></td><td>${M.sg(dr)} km/h · ${M.sg(Math.round((prev[k][0] - obs.tmax) * 10) / 10)}°</td></tr>`; }).join("");
  return card("Bilan de la veille", "g_temp", `<p>${esc(M.dayLabel(y))}, ${esc(D.S.place.n)} : « observé » ${r1(obs.tmax)}° max, rafales ${r0(obs.raf)} km/h, pluie ${r1(obs.pluie)} mm.</p>
    <table class="tbl">${rows}</table><p><b>${best}</b> le plus juste hier, <b>${worst}</b> le plus loin.</p>
    <p class="note">Barre : erreur sur les rafales. « Observé » = analyse AROME la plus récente (pas une station : stations Météo-France à brancher). Prévisions : runs de la veille (Open-Meteo, previous runs).</p>`);
}

M.tabs.aujourdhui = {load, redraw: drawCharts};
})();
