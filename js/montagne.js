/* Onglet « Montagne » : à venir (sommets sur 3 jours, vent en crête, isotherme 0 °C, orages de l'après-midi). */
(function () {
M.tabs.montagne = {load() {
  M.$("v-montagne").innerHTML = `<div class="card"><h2>Montagne</h2><p>En construction : les 4 sommets (Albères, Canigou, Carlit, Cerdagne) sur 3 jours, vent en crête à 1 500 et 3 000 m, isotherme 0 °C heure par heure, risque d'orage de l'après-midi.</p>
  <p class="note">En attendant : la carte « Montagne et neige » de l'onglet <a href="#aujourdhui">Aujourd'hui</a>, et les variables « Vent à 3 000 m », « Isotherme 0 °C » et « Énergie orageuse » de l'onglet <a href="#comparer">Comparer</a> (choisis un sommet dans tes favoris).</p></div>`;
}};
})();
