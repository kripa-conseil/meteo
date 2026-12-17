/* Graphique SVG simple, dessiné à la largeur réelle de son conteneur.
   cfg : hrs, series [{k,c,v,w,dash}], band {lo,hi}, bands [{lo,hi,c,op}], bars, barC, dots {v,col}, arrows,
         min, max, minSpan, labels, nowIdx, defIdx, h, unit, read(i) -> HTML de la ligne de lecture */
(function () {
const {esc, r0, r1, mn, mx} = M;
function niceStep(r) { const p = Math.pow(10, Math.floor(Math.log10(r || 1))), f = r / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }
M.chart = function (svg, readEl, cfg) {
  if (typeof svg === "string") svg = M.$(svg);
  if (typeof readEl === "string") readEl = M.$(readEl);
  const W = svg.clientWidth || svg.parentNode.clientWidth || 340, H = cfg.h || 210, L = 34, R = cfg.labels ? 64 : 12, T = cfg.arrows ? 22 : 10, B = 24;
  const hrs = cfg.hrs || [], n = hrs.length;
  if (n < 2) { svg.setAttribute("viewBox", `0 0 ${W} 40`); svg.setAttribute("height", 40); svg.innerHTML = '<text x="4" y="24">Pas de données</text>'; if (readEl) readEl.innerHTML = ""; return; }
  let vals = [];
  (cfg.series || []).forEach(s => vals.push(...s.v));
  if (cfg.band) vals.push(...cfg.band.lo, ...cfg.band.hi);
  (cfg.bands || []).forEach(b => vals.push(...b.lo, ...b.hi));
  if (cfg.bars) vals.push(...cfg.bars);
  if (cfg.dots) vals.push(...cfg.dots.v);
  vals = vals.filter(v => v != null && !isNaN(v));
  let y0 = cfg.min != null ? cfg.min : Math.floor(mn(vals) ?? 0), y1 = Math.ceil(mx(vals) ?? 1);
  if (cfg.max != null) y1 = Math.max(cfg.max, y1);
  if (cfg.minSpan && y1 - y0 < cfg.minSpan) { if (cfg.min == null) { const c = (y0 + y1) / 2; y0 = Math.floor(c - cfg.minSpan / 2); } y1 = y0 + cfg.minSpan; }
  if (y1 === y0) y1 = y0 + 1;
  const X = i => L + (W - L - R) * (i / (n - 1)), Y = v => T + (H - T - B) * (1 - (v - y0) / (y1 - y0));
  let s = "";
  const step = niceStep((y1 - y0) / 4);
  for (let v = Math.ceil(y0 / step) * step; v <= y1 + 1e-9; v += step)
    s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e8eef3"/><text x="${L - 5}" y="${Y(v) + 4}" text-anchor="end">${step < 1 ? r1(v) : r0(v)}</text>`;
  const every = n > 30 ? 6 : 3;
  hrs.forEach((hh, i) => { const lab = typeof hh === "number" ? (hh % every === 0 ? hh + " h" : "") : hh; if (lab) s += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${esc(lab)}</text>`; });
  if (cfg.nowIdx != null && cfg.nowIdx >= 0) s += `<line x1="${X(cfg.nowIdx)}" x2="${X(cfg.nowIdx)}" y1="${T}" y2="${H - B}" stroke="#f6b73c" stroke-width="2" stroke-dasharray="3 3"/>`;
  const area = (lo, hi, fill, op) => {
    const pts = []; lo.forEach((v, i) => { if (v != null && hi[i] != null) pts.push(i); });
    if (!pts.length) return "";
    return `<path d="M${pts.map(i => X(i) + "," + Y(hi[i])).join("L")}L${pts.slice().reverse().map(i => X(i) + "," + Y(lo[i])).join("L")}Z" fill="${fill}" opacity="${op}"/>`;
  };
  (cfg.bands || []).forEach(b => s += area(b.lo, b.hi, b.c, b.op));
  if (cfg.band) s += area(cfg.band.lo, cfg.band.hi, "#9aa7b2", .22);
  if (cfg.bars) { const bw = Math.max(2, (W - L - R) / n * .7);
    cfg.bars.forEach((v, i) => { if (v) s += `<rect x="${X(i) - bw / 2}" y="${Y(v)}" width="${bw}" height="${Math.max(0, Y(y0) - Y(v))}" rx="2" fill="${typeof cfg.barC === "function" ? cfg.barC(v, i) : cfg.barC || "#4b9fd6"}" opacity=".6"/>`; }); }
  const ends = [];
  (cfg.series || []).forEach(se => {
    let d = "", pen = false;
    se.v.forEach((v, i) => { if (v == null || isNaN(v)) { pen = false; return; } d += (pen ? "L" : "M") + X(i).toFixed(1) + "," + Y(v).toFixed(1); pen = true; });
    s += `<path d="${d}" fill="none" stroke="${se.c}" stroke-width="${se.w || 2}" stroke-linejoin="round" stroke-linecap="round"${se.dash ? ' stroke-dasharray="5 4"' : ""}/>`;
    let li = -1; se.v.forEach((v, i) => { if (v != null) li = i; });
    if (li >= 0 && cfg.labels && se.k) ends.push({y: Y(se.v[li]), x: X(li), t: se.k, c: se.c});
  });
  if (cfg.dots) cfg.dots.v.forEach((v, i) => { if (v != null) s += `<circle cx="${X(i)}" cy="${Y(v)}" r="3.6" fill="${cfg.dots.col(v)}" stroke="#fff" stroke-width="1"/>`; });
  ends.sort((a, b) => a.y - b.y); for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
  ends.forEach(e => s += `<text class="lab" x="${e.x + 5}" y="${e.y + 4}" style="fill:${e.c}">${esc(e.t)}</text>`);
  if (cfg.arrows) { const st = n > 30 ? 6 : 2;
    cfg.arrows.forEach((a, i) => { if (a == null || i % st) return;
      s += `<g transform="translate(${X(i)},${T - 11}) rotate(${(a + 180) % 360})"><path d="M0,6L0,-6M-3.5,-2.5L0,-6L3.5,-2.5" stroke="#33414e" stroke-width="1.6" fill="none" stroke-linecap="round"/></g>`; }); }
  const cid = svg.id + "x";
  s += `<line id="${cid}" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="#0f1720" stroke-width="1" opacity="0"/>`;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("height", H); svg.innerHTML = s;
  const show = i => { const ln = M.$(cid); if (!ln) return; ln.setAttribute("x1", X(i)); ln.setAttribute("x2", X(i)); ln.setAttribute("opacity", ".5"); if (readEl && cfg.read) readEl.innerHTML = cfg.read(i); };
  const pick = ev => { const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * (W / r.width); show(Math.max(0, Math.min(n - 1, Math.round((px - L) / (W - L - R) * (n - 1))))); };
  svg.onpointermove = pick; svg.onpointerdown = pick;
  show(Math.max(0, Math.min(n - 1, cfg.defIdx ?? 0)));
};
M.dot = c => `<i class="sw" style="background:${c}"></i>`;
})();
