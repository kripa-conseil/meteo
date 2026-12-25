/* Météo · noyau commun : réseau, statistiques, ciel, soleil, lieux.
   Toutes les fonctions sont rangées dans window.M pour être partagées entre les onglets. */
(function () {
const M = window.M = {};

M.MODELS = [
  {k: "AROME", id: "meteofrance_arome_france", meta: "meteofrance_arome_france_hd", c: "#0b5d63"},
  {k: "ARPEGE", id: "meteofrance_arpege_europe", meta: "meteofrance_arpege_europe", c: "#4fa3a8"},
  {k: "ICON", id: "icon_seamless", meta: "dwd_icon_eu", c: "#7a5cc2"},
  {k: "ECMWF", id: "ecmwf_ifs025", meta: "ecmwf_ifs025", c: "#e8553d"},
  {k: "GFS", id: "gfs_seamless", meta: "ncep_gfs013", c: "#8b939b"}];

M.PERPIGNAN = {n: "Perpignan", lat: 42.6976, lon: 2.8954, sub: "Pyrénées-Orientales"};
M.SAINT_NAZAIRE = {n: "Saint-Nazaire", lat: 47.2735, lon: -2.2138, sub: "Loire-Atlantique"};
M.SOMMETS = [
  {n: "Pic Néoulous", massif: "Albères", alt: 1256, lat: 42.482, lon: 2.947},
  {n: "Pic du Canigou", massif: "Canigou", alt: 2784, lat: 42.519, lon: 2.457},
  {n: "Pic Carlit", massif: "Carlit", alt: 2921, lat: 42.570, lon: 1.931},
  {n: "Puigmal", massif: "Cerdagne", alt: 2910, lat: 42.383, lon: 2.117}];
M.SPOTS = [
  {n: "Canet-en-Roussillon", zone: "Côte sableuse · Perpignan", lat: 42.70, lon: 3.05},
  {n: "Collioure", zone: "Côte Vermeille · Perpignan", lat: 42.53, lon: 3.10},
  {n: "Pornichet", zone: "Côte atlantique · Saint-Nazaire", lat: 47.24, lon: -2.36, marees: true}];
M.DEFAULT_FAVS = [M.PERPIGNAN, M.SAINT_NAZAIRE,
  {n: "Pic Néoulous", lat: 42.482, lon: 2.947, alt: 1256, sub: "Albères"},
  {n: "Canigou", lat: 42.519, lon: 2.457, alt: 2784, sub: "sommet"},
  {n: "Pic Carlit", lat: 42.570, lon: 1.931, alt: 2921, sub: "sommet"},
  {n: "Puigmal", lat: 42.383, lon: 2.117, alt: 2910, sub: "Cerdagne"}];

/* ---------- petits outils ---------- */
M.$ = id => document.getElementById(id);
M.esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
M.store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }};
M.pad = n => String(n).padStart(2, "0");
M.ymd = d => d.getFullYear() + "-" + M.pad(d.getMonth() + 1) + "-" + M.pad(d.getDate());
M.addDays = (s, k) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + k); return M.ymd(d); };
M.r1 = x => x == null || isNaN(x) ? "–" : (Math.round(x * 10) / 10).toLocaleString("fr-FR");
M.r0 = x => x == null || isNaN(x) ? "–" : Math.round(x).toLocaleString("fr-FR");
M.sg = x => (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x);
const clean = a => a.filter(v => v != null && !isNaN(v));
M.med = a => { a = clean(a).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
M.q = (a, p) => { a = clean(a).sort((x, y) => x - y); if (!a.length) return null; const i = (a.length - 1) * p, lo = Math.floor(i); return a[lo] + (a[Math.min(lo + 1, a.length - 1)] - a[lo]) * (i - lo); };
M.mn = a => { a = clean(a); return a.length ? Math.min(...a) : null; };
M.mx = a => { a = clean(a); return a.length ? Math.max(...a) : null; };
M.sum = a => clean(a).reduce((s, v) => s + v, 0);
M.circ = a => { a = clean(a); if (!a.length) return null; let x = 0, y = 0;
  a.forEach(d => { x += Math.cos(d * Math.PI / 180); y += Math.sin(d * Math.PI / 180); });
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; };
M.DIR = d => d == null ? "" : ["N", "NE", "E", "SE", "S", "SO", "O", "NO"][Math.round(d / 45) % 8];
M.dayLabel = s => { const d = new Date(s + "T12:00:00");
  return d.toLocaleDateString("fr-FR", {weekday: "long", day: "numeric", month: "long"}).replace(/^./, c => c.toUpperCase()); };
M.isNear = (a, b, km) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 111 * Math.cos(a.lat * Math.PI / 180)) < km;

/* rafales : gris < 30, orange clair < 50, orange < 70, rouge < 90, rouge sombre au-delà (comme le bulletin) */
M.GUSTS = [[30, "#7a8794", "faibles"], [50, "#f2a33a", "sensibles"], [70, "#f07a2e", "fortes"], [90, "#e5372b", "très fortes"], [999, "#a3124f", "violentes"]];
M.gcol = v => (M.GUSTS.find(g => (v ?? 0) < g[0]) || M.GUSTS[4])[1];
M.pill = v => `<b class="pill" style="background:${M.gcol(v)}">${M.r0(v)}</b>`;
/* flèche SVG : le vent VIENT de d ; la flèche montre où il VA */
M.arrow = (d, size = 14, col = "currentColor") => d == null ? "" :
  `<svg class="arw" width="${size}" height="${size}" viewBox="-8 -8 16 16" aria-hidden="true"><g transform="rotate(${(d + 180) % 360})"><path d="M0,-6.5L0,6M-3.6,-2.6L0,-6.5L3.6,-2.6" stroke="${col}" stroke-width="1.9" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;
M.icon = (k, size = 40) => `<img class="ico" src="icons/${M.esc(k)}.png" width="${size}" height="${size}" alt="">`;

/* indice de refroidissement éolien (Environnement Canada), fondu jusqu'à 16 °C, comme le bulletin */
M.windChill = (t, v) => {
  if (t == null || v == null || v < 4.8) return t;
  const k = Math.pow(v, 0.16), wc = 13.12 + 0.6215 * t - 11.37 * k + 0.3965 * t * k, w = Math.min(Math.max((t - 10) / 6, 0), 1);
  return Math.min(t, wc * (1 - w) + t * w);
};

/* type de ciel, même règle que le bulletin (render.sky) : étages bas/moyen/haut, soleil seulement si < 2/3 couvert */
M.sky = (lo, mi, hi, pluie, code, day, neige) => {
  lo = lo || 0; mi = mi || 0; hi = hi || 0; pluie = pluie || 0; neige = neige || 0; code = code || 0;
  const n = day ? "" : "_n", liquide = neige > 0 ? pluie - neige / 0.7 : pluie, mele = neige > 0 && liquide >= 0.2;
  if (code === 96 || code === 99) return ["grele", "Orage avec grêle"];
  if (code === 95) return ["orage", "Orage"];
  if ([56, 57, 66, 67].includes(code)) return ["verglas", ([56, 57].includes(code) ? "Bruine verglaçante" : "Pluie verglaçante") + " : risque de verglas"];
  if (code === 85 || code === 86) return ["averses_neige" + n, "Averses de neige"];
  if ([71, 73, 75, 77].includes(code)) return mele ? ["pluie_neige", "Pluie et neige mêlées"] : ["neige", "Neige" + (code === 71 ? " faible" : code === 75 ? " forte" : "")];
  if (code === 45 || code === 48) return ["brouillard", "Brouillard" + (code === 48 ? " givrant" : "")];
  if (mele) return ["pluie_neige", "Pluie et neige mêlées"];
  if ([51, 53, 55].includes(code)) return ["bruine", "Bruine"];
  if (pluie >= 0.1 || (code >= 61 && code <= 65) || [80, 81, 82].includes(code)) {
    if ([80, 81, 82].includes(code)) return ["averses" + n, "Averses" + (code === 82 ? " fortes" : "")];
    return pluie < 1 ? ["pluie_faible", "Pluie faible"] : ["pluie", "Pluie" + (pluie >= 4 ? " forte" : "")];
  }
  const tot = 100 * (1 - (1 - lo / 100) * (1 - mi / 100) * (1 - hi / 100));
  const layer = [[lo, "cumulus"], [mi, "altocumulus"], [hi, "cirrus"]].sort((a, b) => b[0] - a[0])[0][1];
  if (tot < 10) return ["clair" + n, day ? "Ensoleillé" : "Nuit claire"];
  if (hi >= 40 && lo < 15 && mi < 15) return ["voile" + n, (day ? "Soleil voilé" : "Nuit voilée") + " par des cirrus"];
  if (tot < 35) return ["peu" + n, (day ? "Dégagé" : "Nuit claire") + ", quelques " + layer];
  if (tot < 65) return ["eclaircies" + n, "Éclaircies et passages de " + layer];
  if (tot < 90) return ["tres", "Très nuageux" + (lo >= 50 ? ", nuages bas" : "")];
  return ["couvert", "Couvert" + (lo >= 70 ? " (nuages bas, gris)" : "")];
};
M.SKY_COLORS = {
  clair: ["#1557a8", "#2f8ad8"], peu: ["#1b5fae", "#3a92d9"], voile: ["#3a6aa3", "#6497c8"], eclaircies: ["#2f5f95", "#5b8cbf"],
  tres: ["#46596f", "#6c8299"], couvert: ["#3e4b5b", "#5e6e80"], brouillard: ["#6b7682", "#929da8"], pluie_faible: ["#34465b", "#526a82"],
  pluie: ["#25344a", "#3c5068"], averses: ["#2b4a6e", "#4b7099"], orage: ["#1e2433", "#3a4256"], neige: ["#5d7591", "#8aa1ba"],
  bruine: ["#3c4e63", "#5a7189"], verglas: ["#2a3a50", "#45607e"], pluie_neige: ["#46586e", "#6d8299"], averses_neige: ["#3d6188", "#6a8fb5"], grele: ["#1e2433", "#3a4256"]};

/* ---------- la moindre pluie possible est dite : même règle que bulletin/pluie.py (modifier les deux ensemble) ----------
   Une heure n'est sèche que si rien n'annonce d'eau : 1. un modèle au moins donne >= 0,01 mm ou un code de pluie ;
   2. sinon, ciel bas (médiane nuages bas >= 70 %) et un modèle avec nuages bas >= 90 % et humidité >= 95 % (le crachin échappe aux cumuls) ;
   3. sinon, au moins 5 % des scénarios d'ensemble à 0,1 mm/h ou plus. « probable » = médiane >= 0,1 mm/h. */
const FORCE = ["bruine", "bruine verglaçante", "flocons", "averses", "pluie"], NEIGE = [71, 73, 75, 77, 85, 86], AVERSE = [80, 81, 82, 95, 96, 99];
const DEJA = ["bruine", "pluie_faible", "pluie", "averses", "orage", "grele", "neige", "verglas", "pluie_neige", "averses_neige"];
const plur = m => m === "averses" || m === "flocons" ? "s" : "", fort = a => a.reduce((x, y) => FORCE.indexOf(y) > FORCE.indexOf(x) ? y : x);
M.wet = (mods, i, proba) => {
  const at = (k, v) => mods[k][v] && mods[k][v][i] != null ? mods[k][v][i] : null;
  const ks = Object.keys(mods).filter(k => at(k, "p") != null || at(k, "code") != null);  /* un modèle sans donnée à cette heure ne compte pas comme sec */
  const p = k => Math.max(at(k, "p") || 0, 0), code = k => at(k, "code") || 0;
  const qui = ks.filter(k => p(k) >= .01 || (code(k) >= 51 && code(k) <= 67) || NEIGE.includes(code(k)) || AVERSE.includes(code(k)));
  const mt = M.med(ks.map(k => at(k, "t"))), gel = mt != null && mt <= 0, pmax = Math.max(0, ...ks.map(p));
  if (qui.length) {
    const ne = qui.filter(k => (at(k, "neige") || 0) > 0 || NEIGE.includes(code(k))).length;
    const mot = ne * 2 > qui.length || (mt != null && mt <= -2) ? "flocons" : qui.some(k => AVERSE.includes(code(k))) ? "averses" : pmax < .3 ? (gel ? "bruine verglaçante" : "bruine") : "pluie";
    return {niveau: M.med(ks.map(p)) >= .1 ? "probable" : "possible", mot, source: "modeles", qui, detail: `${qui.length} modèle${qui.length > 1 ? "s" : ""} sur ${ks.length}`};
  }
  const nb = M.med(ks.map(k => at(k, "nb"))), sat = ks.filter(k => (at(k, "nb") || 0) >= 90 && (at(k, "hum") || 0) >= 95);
  if (nb != null && nb >= 70 && sat.length) return {niveau: "possible", mot: gel ? "bruine verglaçante" : "bruine", source: "sature", qui: sat, detail: "air saturé, ciel bas"};
  if (proba != null && proba >= 5) return {niveau: "possible", mot: gel ? "flocons" : "pluie", source: "scenarios", qui: [], proba, detail: `${proba} % des scénarios`};
  return null;
};
M.wetSky = (ciel, s) => {
  if (!s || DEJA.includes(ciel[0].replace("_n", ""))) return ciel;
  return [(ciel[0] === "couvert" || ciel[0] === "tres") && s.mot === "bruine" ? "bruine" : ciel[0], `${ciel[1]}, ${s.mot} ${s.niveau}${plur(s.mot)} (${s.detail})`];
};
M.wetPhrase = (sig, hrs) => {
  const out = [], cov = new Set();
  for (const niv of ["probable", "possible"]) { let run = [];
    for (let i = 0; i < sig.length + 2; i++) { const s = sig[i];
      if (s && s.niveau === niv && !cov.has(i)) run.push(i);
      else if (run.length && i - run[run.length - 1] >= 2) { const a = run[0], b = run[run.length - 1];
        out.push([niv, fort(run.map(j => sig[j].mot)), hrs[a], hrs[b] + 1]);
        if (niv === "probable") for (let j = a; j <= b; j++) cov.add(j);
        run = []; } } }
  if (!out.length) return "Sec : aucun signal de pluie ni de bruine.";
  const par = {}; out.sort((x, y) => x[2] - y[2]).forEach(([n, m, a, b]) => (par[`${m} ${n}${plur(m)}`] ||= []).push(`${a}–${b} h`));
  const bits = Object.entries(par).map(([k, v]) => k + " " + (v.length > 1 ? v.slice(0, -1).join(", ") + " et " + v[v.length - 1] : v[0]));
  const on = sig.filter(Boolean), qui = [...new Set(on.filter(s => s.source === "modeles").flatMap(s => s.qui))].sort(), why = [];
  if (qui.length) why.push("vu par " + qui.join(", ") + (qui.length === 1 ? " seul" : ""));
  if (on.some(s => s.source === "sature")) why.push("air saturé sous un ciel bas");
  const pc = on.filter(s => s.source === "scenarios").map(s => s.proba); if (pc.length) why.push(`jusqu'à ${Math.max(...pc)} % des scénarios d'ensemble`);
  const t = `${bits.join(" ; ")} (${why.join(" ; ")}).`; return t[0].toUpperCase() + t.slice(1);
};
M.wetShort = sig => {
  const s = sig.filter(Boolean); if (!s.length) return null;
  const niveau = s.some(x => x.niveau === "probable") ? "probable" : "possible", mot = fort(s.filter(x => x.niveau === niveau).map(x => x.mot));
  return `${mot} ${niveau}${plur(mot)}`;
};
/* médiane si elle mouille, sinon l'étendue : un modèle isolé ne disparaît pas */
M.mm = (md, hi) => { md = md || 0; hi = hi || 0; return md >= .05 ? M.r1(md) + " mm" : hi >= .05 ? `0–${M.r1(hi)} mm` : hi >= .01 ? "< 0,1 mm" : "0 mm"; };

/* fenêtres favorables : seuils PROVISOIRES du bulletin */
M.VELO = {raf_ok: 45, raf_mid: 65, pluie_ok: 0.2, pluie_mid: 1.0, ress_ok: 0};
M.MARCHE = {raf_ok: 60, raf_mid: 80, pluie_ok: 0.2, pluie_mid: 1.0, ress_ok: -99};
M.grade = (raf, pluie, ress, s) => raf < s.raf_ok && pluie < s.pluie_ok && ress >= s.ress_ok ? "ok" : raf < s.raf_mid && pluie < s.pluie_mid ? "mid" : "bad";

/* ---------- soleil (algorithme NOAA, calcul local, ~1 min) ---------- */
function elev(ms, lat, lon) {
  const jd = ms / 86400000 + 2440587.5, t = (jd - 2451545) / 36525, R = Math.PI / 180;
  const l0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360, m = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t), mr = m * R;
  const c = Math.sin(mr) * (1.914602 - t * (0.004817 + 0.000014 * t)) + Math.sin(2 * mr) * (0.019993 - 0.000101 * t) + Math.sin(3 * mr) * 0.000289;
  const lam = l0 + c - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * t) * R);
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = (eps0 + 0.00256 * Math.cos((125.04 - 1934.136 * t) * R)) * R;
  const decl = Math.asin(Math.sin(eps) * Math.sin(lam * R)), y = Math.tan(eps / 2) ** 2, l0r = l0 * R;
  const eqt = 4 / R * (y * Math.sin(2 * l0r) - 2 * e * Math.sin(mr) + 4 * e * y * Math.sin(mr) * Math.cos(2 * l0r) - 0.5 * y * y * Math.sin(4 * l0r) - 1.25 * e * e * Math.sin(2 * mr));
  const d = new Date(ms), minutes = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
  const ha = ((minutes + eqt + 4 * lon) / 4 - 180) * R, la = lat * R;
  return Math.asin(Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(ha)) / R;
}
function phases(day, lat, lon, off) {
  const t0 = Date.parse(day + "T00:00:00Z") - off * 1000, el = [];
  for (let i = 0; i <= 1440; i++) el.push(elev(t0 + i * 60000, lat, lon));
  const cross = (th, up) => { for (let i = 1; i < el.length; i++) if (up ? el[i - 1] < th && th <= el[i] : el[i - 1] >= th && th > el[i]) return i / 60; return null; };
  let im = 0; el.forEach((v, i) => { if (v > el[im]) im = i; });
  return {aube: cross(-6, true), lever: cross(-0.833, true), midi: im / 60, hauteur: el[im], coucher: cross(-0.833, false), crepuscule: cross(-6, false),
    doree: [[cross(-4, true), cross(6, true)], [cross(6, false), cross(-4, false)]]};
}
M.hm = h => h == null ? "—" : `${Math.floor(h)} h ${M.pad(Math.round((h % 1) * 60) % 60)}`;
M.sun = (day, lat, lon, off) => {
  const p = phases(day, lat, lon, off), v = phases(M.addDays(day, -1), lat, lon, off);
  const dur = p.lever != null && p.coucher != null ? p.coucher - p.lever : null, dv = v.lever != null && v.coucher != null ? v.coucher - v.lever : null;
  return {...p, duree: dur, delta: dur != null && dv != null ? Math.round((dur - dv) * 60) : null};
};

/* ---------- réseau Open-Meteo (appelé depuis ton appareil, avec ton quota) ---------- */
M.calls = {ok: 0, refus: 0};
M.getJSON = async function (url, key, ttlMin) {
  if (key) { const c = M.store.get(key, null); if (c && Date.now() - c.t < ttlMin * 60000) return c.d; }
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 25000); let r;
  try { r = await fetch(url, {signal: ac.signal}); }
  catch (e) { throw new Error(e.name === "AbortError" ? "Open-Meteo ne répond pas (25 s). Vérifie ta connexion." : "Open-Meteo injoignable (" + e.message + ")."); }
  finally { clearTimeout(tm); }
  if (r.status === 429) { M.calls.refus++; throw new Error("Quota Open-Meteo atteint pour aujourd'hui sur ta connexion. Réessaie plus tard ou sur un autre réseau."); }
  if (!r.ok) { let why = ""; try { why = (await r.json()).reason || ""; } catch (e) {} throw new Error("Open-Meteo a répondu " + r.status + (why ? " : " + why : ".")); }
  const d = await r.json(); M.calls.ok++;
  if (key) { try { localStorage.setItem(key, JSON.stringify({t: Date.now(), d})); } catch (e) { M.pruneCache(); } }
  return d;
};
M.pruneCache = () => { try { Object.keys(localStorage).filter(k => k.startsWith("meteo.c.")).forEach(k => localStorage.removeItem(k)); } catch (e) {} };
M.ckey = (tag, p, date) => "meteo.c." + tag + "." + p.lat.toFixed(3) + "," + p.lon.toFixed(3) + "." + date;
M.asList = d => Array.isArray(d) ? d : [d];

/* une série horaire par modèle, sur les heures [h0..h1] d'un jour donné */
M.perModel = function (loc, day, h0 = 0, h1 = 23) {
  const h = loc.hourly, idx = [];
  h.time.forEach((t, i) => { if (t.startsWith(day)) { const hh = +t.slice(11, 13); if (hh >= h0 && hh <= h1) idx.push(i); } });
  const out = {hrs: idx.map(i => +h.time[i].slice(11, 13)), m: {}};
  const MAP = {temperature_2m: "t", apparent_temperature: "a", relative_humidity_2m: "hum", dew_point_2m: "dew", precipitation: "p", snowfall: "neige",
    snow_depth: "sol", weather_code: "code", cloud_cover: "c", cloud_cover_low: "nb", cloud_cover_mid: "nm", cloud_cover_high: "nh",
    wind_speed_10m: "w", wind_direction_10m: "dir", wind_gusts_10m: "g", freezing_level_height: "iso0", pressure_msl: "pmsl",
    cape: "cape", lifted_index: "li", visibility: "vis", uv_index: "uv", sunshine_duration: "sun",
    wind_speed_850hPa: "w850", wind_direction_850hPa: "d850", wind_speed_700hPa: "w700", wind_direction_700hPa: "d700",
    temperature_850hPa: "t850", temperature_700hPa: "t700"};
  for (const m of M.MODELS) {
    const t = h["temperature_2m_" + m.id]; if (!t || !idx.some(i => t[i] != null)) continue;
    const o = {};
    for (const [v, k] of Object.entries(MAP)) { const s = h[v + "_" + m.id]; if (s) o[k] = idx.map(i => s[i]); }
    out.m[m.k] = o;
  }
  return out;
};
/* médiane heure par heure d'une variable, tous modèles */
M.cons = (pm, k) => pm.hrs.map((_, i) => M.med(Object.values(pm.m).map(o => o[k] ? o[k][i] : null)));
M.consDir = (pm, k = "dir") => pm.hrs.map((_, i) => M.circ(Object.values(pm.m).map(o => o[k] ? o[k][i] : null)));
M.mode = a => { const c = {}; clean(a).forEach(v => c[v] = (c[v] || 0) + 1); let b = null; for (const k in c) if (b == null || c[k] > c[b]) b = k; return b == null ? 0 : +b; };
})();
