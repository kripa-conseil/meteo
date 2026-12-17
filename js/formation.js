/* Onglet « Formation » : à venir (notions, schémas, quiz, atlas des nuages, archive des notions du jour). */
(function () {
M.tabs.formation = {load() {
  M.$("v-formation").innerHTML = `<div class="card"><h2>Formation</h2><p>En construction : lire le ciel sans écran. Nuages et ce qu'ils annoncent, baromètre et altimètre de ta montre, signes précurseurs, météo de montagne (brises, orages, fœhn, isotherme 0 °C, demi-tour).</p>
  <p class="note">Chaque notion du jour du bulletin viendra s'archiver ici, avec ses schémas et un quiz.</p></div>`;
}};
})();
