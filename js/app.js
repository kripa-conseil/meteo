/* Coquille de l'appli : lieu, date, favoris, onglets, lieu du jour. Chaque onglet s'enregistre dans M.tabs. */
(function () {
const {$, esc, store, r0, ymd} = M;
M.tabs = M.tabs || {};
const S = M.S = {place: store.get("meteo.place", M.PERPIGNAN), date: ymd(new Date()), tab: "aujourdhui", stamp: 0};
let favs = store.get("meteo.favs", null) || M.DEFAULT_FAVS.slice();
const TABS = [["aujourdhui", "Aujourd'hui"], ["comparer", "Comparer"], ["montagne", "Montagne"], ["expert", "Expert"], ["formation", "Formation"]];

/* ---------- radar seul, ouvert par le bouton « Radar à l'instant » du bulletin : #radar;lat;lon;nom ----------
   Affiché sans attendre les prévisions. Le lieu du lien n'est pas enregistré : le dernier lieu choisi dans l'appli reste en mémoire. */
function radarLink(h) {
  const [, la, lo, nom] = h.split(";"), lat = parseFloat(la), lon = parseFloat(lo);
  if (Math.abs(lat) <= 85 && Math.abs(lon) <= 180) {
    let n = "Lieu du bulletin"; try { n = decodeURIComponent(nom || "").slice(0, 60) || n; } catch (e) {}
    S.place = {n, lat, lon, sub: "lieu du bulletin"}; renderPlace();
  }
}
M.tabs.radar = {load(S) {
  /* une seule carte radar à la fois dans la page : on vide celle de l'onglet Aujourd'hui, rechargé au retour */
  $("v-aujourdhui").innerHTML = ""; delete seen.aujourdhui;
  $("v-radar").innerHTML = `<div class="card"><h2>Radar à l'instant</h2>${M.radarCard()}
    <p class="note">Mosaïque des radars européens via RainViewer, 2 dernières heures, une image toutes les 10 min. Le radar voit mal la bruine : sous un ciel bas, elle peut tomber sans apparaître ici.</p>
    <p class="links"><a class="btn alt" href="#aujourdhui">Voir le bulletin en direct</a></p></div>`;
  return M.radarInit(S.place);
}, redraw() { M.radarRedraw(); }};

/* ---------- onglets (adresse #aujourdhui, #comparer…) ---------- */
function route() {
  const h = location.hash.slice(1), radar = /^radar(;|$)/.test(h);
  if (radar) radarLink(h);
  else if ($("v-radar").innerHTML) { $("v-radar").innerHTML = ""; delete seen.radar; }
  S.tab = radar ? "radar" : TABS.some(t => t[0] === h) ? h : "aujourdhui";
  document.querySelectorAll("nav.tabs a").forEach(a => a.setAttribute("aria-current", a.dataset.t === S.tab ? "page" : "false"));
  document.querySelectorAll("section.view").forEach(v => v.hidden = v.id !== "v-" + S.tab);
  $("ctx").hidden = S.tab === "formation";
  $("secretHost").hidden = S.tab !== "aujourdhui";
  refresh();
}
$("tabs").innerHTML = TABS.map(([k, t]) => `<a href="#${k}" data-t="${k}">${t}</a>`).join("");
addEventListener("hashchange", route);

/* recharge l'onglet visible si le lieu ou la date ont changé depuis son dernier affichage */
const seen = {};
function refresh(force) {
  const t = M.tabs[S.tab]; if (!t) return;
  const key = S.place.lat + "," + S.place.lon + "," + S.date;
  if (!force && seen[S.tab] === key) return;
  seen[S.tab] = key;
  $("status").innerHTML = "";
  Promise.resolve(t.load(S)).catch(e => M.err(e));
}
M.refresh = refresh;
M.err = e => { $("status").innerHTML = '<span class="err">' + esc(e && e.message || e) + "</span>"; };
M.status = t => { $("status").textContent = t || ""; };

/* ---------- lieu ---------- */
const same = (a, b) => Math.abs(a.lat - b.lat) < .005 && Math.abs(a.lon - b.lon) < .005;
function renderPlace() {
  const p = S.place;
  $("pName").textContent = p.n;
  $("pMeta").textContent = [p.sub, p.lat.toFixed(3) + ", " + p.lon.toFixed(3), p.alt != null ? r0(p.alt) + " m" : null].filter(Boolean).join(" · ");
  $("favs").innerHTML = favs.map((f, i) => `<button class="chip" type="button" data-i="${i}" aria-pressed="${same(f, p)}">${esc(f.n)}${f.alt ? ` <small>${r0(f.alt)} m</small>` : ""}</button>`).join("");
  const on = favs.some(f => same(f, p)); $("star").textContent = on ? "★ Favori" : "☆ Favori"; $("star").setAttribute("aria-pressed", on);
  updMail();
}
function setPlace(p) { S.place = p; store.set("meteo.place", p); $("results").innerHTML = ""; $("q").value = ""; renderPlace(); refresh(); }
M.setPlace = setPlace;
$("favs").onclick = e => { const b = e.target.closest("button"); if (b) setPlace(favs[+b.dataset.i]); };
$("star").onclick = () => { const i = favs.findIndex(f => same(f, S.place)); if (i >= 0) favs.splice(i, 1); else favs.push(S.place); store.set("meteo.favs", favs); renderPlace(); };

let tq;
$("q").addEventListener("input", () => { clearTimeout(tq); const v = $("q").value.trim(); if (v.length < 2) { $("results").innerHTML = ""; return; } tq = setTimeout(() => search(v), 350); });
$("q").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); clearTimeout(tq); search($("q").value.trim()); } });
async function search(v) {
  try {
    const d = await M.getJSON("https://geocoding-api.open-meteo.com/v1/search?count=8&language=fr&name=" + encodeURIComponent(v));
    const r = d.results || [];
    $("results").innerHTML = r.length ? r.map((x, i) => `<li><button type="button" data-i="${i}">${esc(x.name)} <small>${esc([x.admin2 || x.admin1, x.country].filter(Boolean).join(", "))}${x.elevation != null ? " · " + r0(x.elevation) + " m" : ""}</small></button></li>`).join("")
      : '<li class="muted" style="padding:8px">Aucun lieu trouvé.</li>';
    $("results").onclick = e => { const b = e.target.closest("button"); if (!b) return; const x = r[+b.dataset.i];
      setPlace({n: x.name, lat: x.latitude, lon: x.longitude, sub: [x.admin2 || x.admin1, x.country_code !== "FR" ? x.country : null].filter(Boolean).join(", ")}); };
  } catch (e) { $("results").innerHTML = `<li class="err">${esc(e.message)}</li>`; }
}
$("geo").onclick = () => {
  if (!navigator.geolocation) { M.status("Position indisponible sur cet appareil."); return; }
  M.status("Recherche de ta position…");
  navigator.geolocation.getCurrentPosition(
    p => setPlace({n: "Ma position", lat: +p.coords.latitude.toFixed(4), lon: +p.coords.longitude.toFixed(4), sub: "GPS" + (p.coords.accuracy ? " ± " + r0(p.coords.accuracy) + " m" : "")}),
    () => M.err("Position refusée ou introuvable. Autorise la localisation pour ce site (Réglages > Safari > Position sur iPhone)."),
    {enableHighAccuracy: true, timeout: 15000, maximumAge: 300000});
};

/* ---------- dates ---------- */
function renderDays() {
  const t = new Date(); let h = "";
  for (let i = 0; i < 10; i++) {
    const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + i), k = ymd(d);
    const lab = i === 0 ? "Aujourd'hui" : i === 1 ? "Demain" : d.toLocaleDateString("fr-FR", {weekday: "short", day: "numeric"});
    h += `<button class="chip" type="button" data-d="${k}" aria-pressed="${k === S.date}">${esc(lab)}${i >= 3 ? ' <small>' + (i >= 5 ? "ECMWF, GFS" : "sans AROME") + "</small>" : ""}</button>`;
  }
  $("days").innerHTML = h;
}
$("days").onclick = e => { const b = e.target.closest("button"); if (b) { S.date = b.dataset.d; renderDays(); refresh(); } };

/* ---------- lieu du jour : prépare l'e-mail « [meteo-lieu] » lu par le bulletin du matin ---------- */
$("today").onclick = () => { $("ldj").hidden = !$("ldj").hidden; updMail(); };
$("mail").value = store.get("meteo.mail", "");
$("mail").addEventListener("input", () => { store.set("meteo.mail", $("mail").value.trim()); updMail(); });
function updMail() {
  const p = S.place, m = $("mail").value.trim(), body = `${p.n};${p.lat.toFixed(4)};${p.lon.toFixed(4)}`;
  $("ldjTxt").textContent = "Contenu : « " + body + " »";
  $("send").href = m ? `mailto:${encodeURIComponent(m).replace("%40", "@")}?subject=${encodeURIComponent("[meteo-lieu]")}&body=${encodeURIComponent(body)}` : "#";
  $("send").classList.toggle("off", !m);
}
$("send").addEventListener("click", e => { if (!$("mail").value.trim()) { e.preventDefault(); $("mail").focus(); } });
$("reload").onclick = () => { M.pruneCache(); refresh(true); };

/* ---------- erreurs inattendues : affichées plutôt que silencieuses ---------- */
addEventListener("error", e => M.err("Erreur de la page : " + (e.message || "inconnue")));
addEventListener("unhandledrejection", e => M.err(e.reason && e.reason.message || e.reason));

/* ---------- redessin des graphiques quand la largeur change ---------- */
let rt, lastW = 0;
const ro = new ResizeObserver(() => { const w = document.querySelector("main").clientWidth; if (Math.abs(w - lastW) < 8) return; lastW = w;
  clearTimeout(rt); rt = setTimeout(() => { const t = M.tabs[S.tab]; if (t && t.redraw) t.redraw(); }, 150); });
ro.observe(document.querySelector("main"));

renderPlace(); renderDays();
M.start = route;
})();
