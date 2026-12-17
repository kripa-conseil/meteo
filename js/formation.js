/* Onglet « Formation » : lire le ciel et sa montre, sans écran. Leçons courtes, quiz, archive des notions du jour. */
(function () {
const {$, esc} = M;
const ATLAS = g => "https://cloudatlas.wmo.int/fr/" + g + ".html";

/* ---------- notions du jour (texte rédigé par Claude, déchiffré) ---------- */
M.notionHTML = function (n) {
  const ills = n.illustrations || {};
  let h = `<h3>${esc(n.titre)}</h3>`;
  (n.texte || []).forEach((p, i) => {
    h += `<p>${esc(p)}</p>`;
    (ills[String(i)] || []).forEach(il => {
      if (il.img && /^data:image\/(png|jpeg|gif|webp);base64,/.test(il.img)) h += `<figure><img src="${il.img}" alt="${esc(il.legende)}" style="width:100%;border-radius:12px"><figcaption class="note">${esc(il.legende)}${il.credit ? " · " + esc(il.credit) : ""}</figcaption></figure>`;
      else if (il.source && /^https:\/\//.test(il.source)) h += `<p class="note">${esc(il.legende)} · <a href="${esc(il.source)}" rel="noopener">voir l'image de référence</a>${il.credit ? " · " + esc(il.credit) : ""}</p>`;
    });
  });
  if (n.exercice) h += `<div class="todo"><b>À faire :</b> ${esc(n.exercice)}</div>`;
  return h;
};

/* ---------- parcours ---------- */
const NUAGES = [
  ["Cirrus", "cirrus-ci", "Haut (au-dessus de 6 000 m)", "Filaments blancs, fins, comme des cheveux ou des virgules.", "Isolés : beau temps. S'ils envahissent le ciel depuis l'ouest et s'épaississent en voile, une perturbation arrive souvent dans les 12 à 24 h."],
  ["Cirrocumulus", "cirrocumulus-cc", "Haut", "Petits flocons blancs sans ombre, en rangs serrés : le « ciel pommelé ».", "Humidité en altitude. Seul, peu de conséquence ; mêlé à des cirrus qui s'étendent, il accompagne l'approche d'un front."],
  ["Cirrostratus", "cirrostratus-cs", "Haut", "Voile laiteux et transparent ; le soleil reste net et fait souvent un halo.", "Halo + voile qui s'épaissit : front chaud en approche, pluie possible dans les 12 à 24 h."],
  ["Altocumulus", "altocumulus-ac", "Moyen (2 000 à 6 000 m)", "Bancs de « moutons » blanc-gris, avec des parties ombrées.", "Le matin, en tourelles (castellanus) : air instable en altitude, orages possibles l'après-midi. En lentilles lisses (lenticulaires) : vent fort en altitude."],
  ["Altostratus", "altostratus-as", "Moyen", "Voile gris ou bleuté ; le soleil paraît comme derrière du verre dépoli, sans halo.", "Suit souvent le cirrostratus : la pluie approche, souvent dans les heures qui viennent."],
  ["Nimbostratus", "nimbostratus-ns", "Bas à moyen, très épais", "Couche grise sombre, sans forme, qui cache complètement le soleil.", "Pluie ou neige continue, durable. C'est le cœur de la perturbation."],
  ["Stratocumulus", "stratocumulus-sc", "Bas (sous 2 000 m)", "Gros rouleaux ou galets gris, avec des trous de ciel bleu.", "Temps gris mais souvent sec, parfois de la bruine. Peut boucher les crêtes."],
  ["Stratus", "stratus-st", "Très bas", "Couche grise uniforme, comme un brouillard décollé du sol.", "Bruine, plafond bas. Vu d'en haut : la mer de nuages, souvent sous un beau soleil en montagne."],
  ["Cumulus", "cumulus-cu", "Bas, base plate", "Nuages en chou-fleur, blancs, base plate et nette.", "Petits et aplatis : beau temps. Qui grossissent vite en fin de matinée (congestus) : averses ou orage possibles dans l'après-midi."],
  ["Cumulonimbus", "cumulonimbus-cb", "Du bas jusqu'à 10 000 m et plus", "Tour énorme, sommet en enclume ou effiloché, base très sombre.", "Orage : éclairs, grêle, rafales violentes, chute de température. En montagne, quitter les crêtes immédiatement."]];
const LECONS = [
  {id: "barometre", t: "Le baromètre de ta Fenix", p: [
    "Ta montre mesure la pression de l'air. Une valeur seule ne dit presque rien ; c'est la tendance sur 3 heures qui compte.",
    "Repères : baisse de plus de 3 hPa en 3 h = dégradation probable ; plus de 6 hPa en 3 h = vent fort probable. Hausse régulière = amélioration.",
    "Pression et altitude sont liées : près du sol, 1 hPa correspond à environ 8 m. Si tu restes au même endroit (refuge, bivouac) et que l'altitude affichée monte de 40 m dans la nuit, c'est que la pression a baissé d'environ 5 hPa : le temps se dégrade.",
    "En marche, la montre attribue les variations de pression à l'altitude (mode « Auto ») ; à l'arrêt, au temps. Recale l'altitude à chaque point coté connu (sommet, col, panneau) : l'écart que tu corriges est une information météo.",
    "Le réglage exact (mode du capteur, alerte de tempête) se trouve dans les réglages des capteurs de la montre : vérifie l'intitulé sur ta Fenix 7X."]},
  {id: "precurseurs", t: "Les signes qui annoncent un changement", p: [
    "Le ciel se couvre par le haut : cirrus, puis voile avec halo, puis voile gris épais. C'est la signature d'un front chaud, souvent 12 à 24 h avant la pluie.",
    "Le vent tourne au sud ou au sud-ouest et forcit : une perturbation approche (cas fréquent en France). Le vent passe au nord-ouest et le ciel se dégage par l'ouest : le front est passé, place aux averses de traîne.",
    "Pas de rosée le matin après une nuit claire annoncée : des nuages ou du vent se sont installés pendant la nuit, souvent signe de changement.",
    "Traînées d'avion qui persistent et s'étalent : l'air est humide en altitude, souvent avant une dégradation. Traînées qui disparaissent vite : air sec, temps stable.",
    "Visibilité exceptionnelle : air lavé, fréquent juste derrière un front froid. Brume qui s'épaissit : air humide et stable."]},
  {id: "montagne", t: "Météo de montagne : orages, brises, fœhn", p: [
    "Cycle de l'orage d'été : petits cumulus vers 10 h, ils bourgeonnent vers midi, cumulonimbus l'après-midi. Règle pratique : partir tôt, être hors des crêtes avant le début d'après-midi quand l'instabilité est annoncée (CAPE élevée, tourelles le matin).",
    "Distance d'un orage : compte les secondes entre l'éclair et le tonnerre, divise par 3 : c'est la distance en km. Moins de 30 secondes (10 km) : tu es à portée de la foudre, mets-toi à l'abri ; attends 30 min après le dernier tonnerre.",
    "Brises : le jour, l'air chauffé monte le long des pentes et remonte les vallées ; la nuit, l'air froid redescend. Une brise montante qui ne s'établit pas un jour de beau temps est inhabituelle : un flux général l'écrase.",
    "Fœhn : l'air qui descend un versant se réchauffe d'environ 1 °C par 100 m. Côté au vent, nuages accrochés en « mur » sur les crêtes ; côté sous le vent, temps sec, doux et venté. Dans les Pyrénées-Orientales, par flux de sud, le mur se forme sur les Albères et le Canigou.",
    "Isotherme 0 °C : altitude où l'air passe sous 0 °C. La neige tient en général environ 300 m plus bas. Après une nuit claire, le regel durcit la neige le matin ; elle ramollit dans la journée.",
    "Vent en crête : 50 km/h déséquilibre, 70 km/h devient dangereux sur une arête. Le vent à 3 000 m de l'onglet Comparer est le bon indicateur pour les hauts sommets."]}];
const QUIZ = [
  ["Le ciel se couvre de cirrus qui s'épaississent en voile avec un halo autour du soleil. Que se passe-t-il le plus probablement ?", ["Un orage dans l'heure", "Une perturbation arrive dans les 12 à 24 h", "Le beau temps s'installe"], 1, "C'est la séquence classique du front chaud : cirrus, cirrostratus (halo), puis altostratus et pluie."],
  ["Au bivouac, l'altitude affichée par ta montre est passée de 1 850 m à 1 900 m pendant la nuit, sans que tu bouges. Que s'est-il passé ?", ["La pression a baissé d'environ 6 hPa : dégradation probable", "La pression a monté : beau temps", "La montre s'est déréglée, rien à en tirer"], 0, "50 m d'écart ≈ 6 hPa de baisse (1 hPa ≈ 8 m). C'est une baisse marquée."],
  ["10 h du matin, des altocumulus en tourelles sont déjà visibles. Ton plan : une crête de 13 h à 16 h.", ["Je garde le plan", "J'avance l'horaire ou je change d'itinéraire", "J'attends de voir s'il pleut"], 1, "Les castellanus du matin signalent de l'instabilité en altitude : orages probables l'après-midi."],
  ["Éclair, puis tonnerre 12 secondes après. À quelle distance est l'orage ?", ["12 km", "4 km", "36 km"], 1, "12 ÷ 3 = 4 km : bien à portée de la foudre. Abri immédiat."],
  ["Des nuages lisses en forme de lentille restent immobiles au-dessus du Canigou. Ils indiquent…", ["Un air très stable et calme", "Un vent fort en altitude", "De la pluie imminente"], 1, "Les lenticulaires se forment dans les ondes créées par un vent fort qui franchit le relief."],
  ["Que mesure l'isotherme 0 °C ?", ["L'altitude où l'air passe sous 0 °C", "La température au sommet", "La limite de la forêt"], 0, "La neige tient en général environ 300 m sous cette altitude."],
  ["Le vent passe du sud-ouest au nord-ouest et le ciel se dégage par l'ouest. Que suit-il en général ?", ["Une nouvelle perturbation dans l'heure", "Un temps de traîne : éclaircies et averses", "Un épisode de fœhn"], 1, "Le front froid est passé ; l'air froid derrière donne éclaircies et averses."],
  ["Les 5 modèles donnent entre 12 et 13 °C de maximum, mais 15 à 45 km/h de rafales. Ta confiance sur le vent ?", ["Élevée", "Moyenne à faible", "Les modèles sont d'accord"], 1, "30 km/h d'écart sur les rafales : le vent est incertain, même si la température est sûre."],
  ["Côté sous le vent d'une chaîne, par vent fort, l'air est sec, doux et venté. C'est…", ["Une brise de vallée", "Un effet de fœhn", "Une inversion"], 1, "L'air qui descend se réchauffe d'environ 1 °C par 100 m et s'assèche."],
  ["Pas de rosée ce matin alors qu'une nuit claire était annoncée. Indice de…", ["Nuages ou vent dans la nuit : changement possible", "Beau temps durable", "Rien, la rosée est aléatoire"], 0, "La rosée se forme par nuit claire et calme ; son absence trahit des nuages ou du vent."]];

let st = M.store.get("meteo.quiz", {}), qi = 0;
async function load() {
  const v = $("v-formation");
  v.innerHTML = `<div class="card"><h2>Formation : lire le ciel sans écran</h2><p class="note">Une notion par jour arrive avec le bulletin ; ici, le socle à revoir, l'archive et un quiz. Les liens mènent à l'Atlas international des nuages de l'OMM (photos de référence).</p>
    <div class="chips"><button class="chip" type="button" data-go="f-nuages">Les 10 nuages</button><button class="chip" type="button" data-go="f-barometre">Baromètre</button><button class="chip" type="button" data-go="f-precurseurs">Signes précurseurs</button><button class="chip" type="button" data-go="f-montagne">Montagne</button><button class="chip" type="button" data-go="f-quiz">Quiz</button><button class="chip" type="button" data-go="f-archive">Notions du jour</button></div></div>
  <div class="card" id="f-nuages"><h2>Les 10 genres de nuages</h2><p class="note">Du plus haut au plus bas. Un seul nuage dit peu ; c'est la succession dans le temps qui annonce un changement.</p>
    ${NUAGES.map(([n, g, et, asp, ann]) => `<details class="lesson"><summary>${esc(n)} <span class="muted">· ${esc(et)}</span></summary><p><b>Aspect :</b> ${esc(asp)}</p><p><b>Ce qu'il annonce :</b> ${esc(ann)}</p><p><a href="${ATLAS(g)}" rel="noopener">Photos de référence (Atlas OMM)</a></p></details>`).join("")}
    <p class="note">À voir aussi : <a href="${ATLAS("altocumulus-castellanus")}" rel="noopener">altocumulus castellanus</a> (tourelles du matin), <a href="${ATLAS("altocumulus-lenticularis")}" rel="noopener">altocumulus lenticulaires</a>, <a href="${ATLAS("cumulus-congestus")}" rel="noopener">cumulus congestus</a>.</p></div>
  ${LECONS.map(l => `<div class="card" id="f-${l.id}"><h2>${esc(l.t)}</h2>${l.p.map(x => `<p>${esc(x)}</p>`).join("")}</div>`).join("")}
  <div class="card" id="f-quiz"><h2>Quiz</h2><div id="qz"></div></div>
  <div class="card" id="f-archive"><h2>Notions du jour</h2><div id="arch"><p class="muted">Chargement…</p></div></div>
  <div class="card"><h2>Tes photos de nuages</h2><p>Envoie une photo dans la conversation avec Claude, avec le lieu, l'heure et la direction : je t'aide à identifier le nuage et à dire ce qu'il annonçait, puis on compare avec ce qui s'est passé.</p></div>`;
  v.querySelector(".chips").onclick = e => { const b = e.target.closest("[data-go]"); if (b) $(b.dataset.go).scrollIntoView({behavior: "smooth", block: "start"}); };
  quiz(); archive();
}
function quiz() {
  const el = $("qz"), [q, ch, ok, why] = QUIZ[qi], done = Object.keys(st).length, good = Object.values(st).filter(Boolean).length;
  el.innerHTML = `<p class="note">Question ${qi + 1} / ${QUIZ.length} · ${good} bonne(s) réponse(s) sur ${done} déjà tentée(s)</p><p><b>${esc(q)}</b></p>
    <div class="qa">${ch.map((c, i) => `<button class="btn alt" type="button" data-i="${i}">${esc(c)}</button>`).join("")}</div><p id="qwhy"></p>
    <div class="row"><button class="chip" type="button" id="qprev">← Précédente</button><button class="chip" type="button" id="qnext">Suivante →</button></div>`;
  el.querySelector(".qa").onclick = e => { const b = e.target.closest("button"); if (!b) return; const i = +b.dataset.i;
    st[qi] = i === ok; M.store.set("meteo.quiz", st);
    el.querySelectorAll(".qa button").forEach((x, j) => { x.disabled = true; if (j === ok) x.style.background = "#9be3bf"; else if (j === i) x.style.background = "#ff9d8f"; });
    $("qwhy").innerHTML = (i === ok ? "<b>Juste.</b> " : "<b>Pas tout à fait.</b> ") + esc(why); };
  $("qprev").onclick = () => { qi = (qi + QUIZ.length - 1) % QUIZ.length; quiz(); };
  $("qnext").onclick = () => { qi = (qi + 1) % QUIZ.length; quiz(); };
}
async function archive() {
  const el = $("arch"), idx = await M.textesIndex(), cle = await M.cle();
  if (!cle || !idx.length) { el.innerHTML = '<p class="muted">Les notions du jour s\'archiveront ici dès que le bulletin les déposera (clé à créer depuis l\'onglet Aujourd\'hui).</p>'; return; }
  const days = idx.slice().sort().reverse().slice(0, 30), parts = [];
  for (const d of days) { const T = await M.decryptDay(d); if (!T) { parts.push(null); continue; }
    if (T.notion && T.notion.titre) parts.push(`<details class="lesson"><summary>${esc(M.dayLabel(d))} · ${esc(T.notion.titre)}</summary>${M.notionHTML(T.notion)}</details>`); }
  el.innerHTML = parts.some(p => p === null) && !parts.some(Boolean) ? '<p class="muted">Déverrouille la clé depuis l\'onglet Aujourd\'hui pour lire l\'archive.</p>' : parts.filter(Boolean).join("") || '<p class="muted">Pas encore de notion archivée.</p>';
}
M.tabs.formation = {load};
})();
