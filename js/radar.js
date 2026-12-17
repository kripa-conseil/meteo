/* Radar de pluie animé : mosaïque RainViewer (gratuit pour un usage personnel, crédit obligatoire), 2 dernières heures par pas de 10 min.
   Limite de l'offre gratuite : zoom 7 maximum (~1 km par pixel) ; au-delà, l'image est agrandie. Fond : relief Esri. */
(function () {
  const {esc} = M;
  let R = null, V = null, play = null, fr = 0;
  M.radarCard = () => `<div class="rd" id="rd"><div class="wmt" id="rdT"></div><div id="rdR"></div><div class="wml" id="rdM"></div>
      <div class="wmz"><button type="button" id="rdZi" aria-label="Zoomer">+</button><button type="button" id="rdZo" aria-label="Dézoomer">−</button></div>
      <div class="wmload" id="rdL">Chargement du radar…</div><div class="wmc">Radar <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a> · relief © Esri</div></div>
    <div class="wmbar"><button class="chip" id="rdP" type="button">❚❚ Pause</button><input type="range" id="rdS" min="0" max="12" value="12"><b id="rdH"></b></div>
    <div class="wmleg"><span><i style="background:#88ddee"></i>faible</span><span><i style="background:#0099cc"></i>modérée</span><span><i style="background:#ffee00"></i>forte</span><span><i style="background:#ff4400"></i>très forte</span><span><i style="background:#c10000"></i>orage, grêle</span></div>`;
  const wx = (lon, z) => (lon + 180) / 360 * 256 * 2 ** z, wy = (lat, z) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z; };
  function tiles(box, z, tz, url, op) {
    const W = V.W, H = V.H, sc = 2 ** (z - tz), T = 256 * sc, x0 = wx(V.lon, z) - W / 2, y0 = wy(V.lat, z) - H / 2;
    let o = ""; for (let ty = Math.floor(y0 / T); ty <= Math.floor((y0 + H) / T); ty++) for (let tx = Math.floor(x0 / T); tx <= Math.floor((x0 + W) / T); tx++)
      o += `<img alt="" draggable="false" src="${esc(url(tz, tx, ty))}" style="left:${tx * T - x0}px;top:${ty * T - y0}px;width:${T + .5}px;height:${T + .5}px${op ? ";opacity:" + op : ""}">`;
    box.innerHTML = o;
  }
  function draw() {
    const host = document.getElementById("rd"); if (!host || !V) return;
    V.W = host.clientWidth || 340; V.H = Math.round(Math.min(480, Math.max(280, V.W * .8))); host.style.height = V.H + "px";
    tiles(document.getElementById("rdT"), V.z, Math.max(3, Math.min(12, Math.round(V.z))), (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/${z}/${y}/${x}`);
    const x = V.W / 2, y = V.H / 2;
    document.getElementById("rdM").innerHTML = `<div class="wmlab" style="left:${x}px;top:${y}px"><i></i><span>${esc(V.place.n || "")}</span></div>`;
    if (!R) return;
    const box = document.getElementById("rdR"); box.innerHTML = "";
    R.frames.forEach((f, k) => { const d = document.createElement("div"); d.className = "rdf"; d.style.visibility = k === fr ? "visible" : "hidden";
      tiles(d, V.z, Math.min(7, Math.round(V.z)), (z, tx, ty) => `${R.host}${f.path}/256/${z}/${tx}/${ty}/2/1_1.png`); box.appendChild(d); });
    show(fr);
  }
  function show(k) {
    fr = k; const box = document.getElementById("rdR"); if (!box || !R) return;
    [...box.children].forEach((d, j) => d.style.visibility = j === k ? "visible" : "hidden");
    const t = new Date(R.frames[k].time * 1000), ago = Math.round((Date.now() - t) / 60000);
    document.getElementById("rdH").textContent = t.toLocaleTimeString("fr-FR", {hour: "2-digit", minute: "2-digit"}) + (k === R.frames.length - 1 ? ` (il y a ${ago} min)` : "");
    document.getElementById("rdS").value = k;
  }
  function loop(on) {
    clearInterval(play); play = null;
    if (on) play = setInterval(() => { if (!document.getElementById("rd")) return loop(false); show(fr >= R.frames.length - 1 ? 0 : fr + 1); }, 600);
    const b = document.getElementById("rdP"); if (b) b.textContent = on ? "❚❚ Pause" : "▶︎ Animer";
  }
  M.radarInit = async function (place) {
    loop(false); R = null;
    if (!document.getElementById("rd")) return;
    V = {lat: place.lat, lon: place.lon, z: M.store.get("meteo.rdz", 7), place, W: 0, H: 0};
    draw();
    document.getElementById("rdZi").onclick = () => { V.z = Math.min(10, V.z + 1); M.store.set("meteo.rdz", V.z); draw(); };
    document.getElementById("rdZo").onclick = () => { V.z = Math.max(4, V.z - 1); M.store.set("meteo.rdz", V.z); draw(); };
    document.getElementById("rdP").onclick = () => loop(!play);
    document.getElementById("rdS").oninput = e => { loop(false); show(+e.target.value); };
    try {
      const r = await fetch("https://api.rainviewer.com/public/weather-maps.json", {cache: "no-store"}); if (!r.ok) throw new Error("RainViewer a répondu " + r.status);
      const d = await r.json(); R = {host: d.host, frames: d.radar.past.concat(d.radar.nowcast || [])};
      if (!R.frames.length) throw new Error("aucune image");
      document.getElementById("rdL").hidden = true;
      document.getElementById("rdS").max = R.frames.length - 1; fr = R.frames.length - 1;
      draw(); loop(true);
    } catch (e) { const l = document.getElementById("rdL"); if (l) l.textContent = "Radar indisponible : " + e.message; }
  };
  M.radarRedraw = () => { const h = document.getElementById("rd"); if (V && h && h.clientWidth !== V.W) draw(); };
})();
