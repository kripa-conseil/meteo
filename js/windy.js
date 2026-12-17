/* Carte Windy intégrée (widget officiel embed.windy.com, autorisé pour un usage non commercial, source affichée).
   Couches et modèle au choix ; centrée sur le lieu. Chargée seulement quand la carte arrive à l'écran. */
(function () {
  const {esc} = M;
  const LAY = [["wind", "Vent"], ["gust", "Rafales"], ["rain", "Pluie"], ["clouds", "Nuages"], ["temp", "Température"], ["pressure", "Pression"], ["cape", "Orages (CAPE)"], ["snowcover", "Neige"]];
  const PRD = [["ecmwf", "ECMWF"], ["icon", "ICON"], ["gfs", "GFS"], ["arome", "AROME"]];
  let lay = M.store.get("meteo.wlay", "wind"), prd = M.store.get("meteo.wprd", "ecmwf"), zoom = M.store.get("meteo.wzoom2", 8);
  M.windyCard = () => `<div class="card"><h2>${M.icon("g_vent", 22)} Windy</h2>
    <div class="chips" id="wyL">${LAY.map(([k, t]) => `<button class="chip" type="button" data-k="${k}" aria-pressed="${k === lay}">${t}</button>`).join("")}</div>
    <div class="chips" id="wyP">${PRD.map(([k, t]) => `<button class="chip" type="button" data-k="${k}" aria-pressed="${k === prd}">${t}</button>`).join("")}
</div>
    <div class="chips" id="wyZ">${[[10, "Ville"], [8, "Région"], [6, "Sud de la France"], [5, "France"]].map(([z, t]) => `<button class="chip" type="button" data-z="${z}" aria-pressed="${z === zoom}">${t}</button>`).join("")}</div>
    <div class="wy" id="wy"><p class="muted">La carte Windy se charge quand tu arrives ici.</p></div>
    <p class="note">Carte de <a href="https://www.windy.com/" target="_blank" rel="noopener">Windy.com</a>, intégrée telle quelle (usage personnel). Le curseur du bas fait défiler les heures ; touche la carte pour la prévision d'un point. AROME ne couvre que la France, sur 2 jours.</p></div>`;
  function url(p) {
    return `https://embed.windy.com/embed.html?type=map&location=coordinates&metricRain=mm&metricTemp=%C2%B0C&metricWind=km%2Fh&zoom=${zoom}&overlay=${lay}&product=${prd}&level=surface` +
      `&lat=${p.lat.toFixed(3)}&lon=${p.lon.toFixed(3)}&detailLat=${p.lat.toFixed(3)}&detailLon=${p.lon.toFixed(3)}&marker=true&message=true&pressure=${lay === "pressure" ? "true" : ""}`;
  }
  M.windyInit = function (place) {
    const box = document.getElementById("wy"); if (!box) return;
    const show = () => { box.innerHTML = `<iframe title="Carte Windy" src="${esc(url(place))}" loading="lazy" allowfullscreen></iframe>`; };
    const pick = (id, set) => document.getElementById(id).onclick = e => { const b = e.target.closest("button[data-k]"); if (!b) return;
      set(b.dataset.k); document.getElementById(id).querySelectorAll("button[data-k]").forEach(x => x.setAttribute("aria-pressed", x === b)); show(); };
    pick("wyL", k => { lay = k; M.store.set("meteo.wlay", k); });
    pick("wyP", k => { prd = k; M.store.set("meteo.wprd", k); });
    document.getElementById("wyZ").onclick = e => { const b = e.target.closest("button[data-z]"); if (!b) return; zoom = +b.dataset.z; M.store.set("meteo.wzoom2", zoom);
      document.getElementById("wyZ").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); show(); };
    if ("IntersectionObserver" in window) { const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { io.disconnect(); show(); } }, {rootMargin: "300px"}); io.observe(box); }
    else show();
  };
})();
