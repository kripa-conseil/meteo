/* Textes du matin chiffrés.
   - La clé se crée UNE fois dans l'appli, sur ton appareil : une paire RSA ; la partie privée est chiffrée par ton mot de passe
     (PBKDF2 600 000 tours + AES-GCM). Le fichier cle.json ne contient donc rien de lisible sans ce mot de passe.
   - Chaque matin, la tâche chiffre les textes avec la partie publique (elle n'a jamais besoin du mot de passe) et dépose textes/AAAA-MM-JJ.json.
   - Ici, ton mot de passe déverrouille la clé privée, gardée ensuite sur l'appareil sous une forme non exportable (IndexedDB). */
(function () {
const {$, esc} = M, enc = new TextEncoder(), dec = new TextDecoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const ITER = 600000;
const RSA = {name: "RSA-OAEP", hash: "SHA-256"};

/* --- petit coffre IndexedDB pour la clé déverrouillée (non exportable) --- */
function idb(mode, fn) { return new Promise((res, rej) => { const r = indexedDB.open("meteo", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("k"); r.onerror = () => rej(r.error);
  r.onsuccess = () => { const tx = r.result.transaction("k", mode), st = tx.objectStore("k"), q = fn(st); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }; }); }
const saveKey = k => idb("readwrite", s => s.put(k, "priv")).catch(() => {});
const loadKey = () => idb("readonly", s => s.get("priv")).catch(() => null);
const forgetKey = () => idb("readwrite", s => s.delete("priv")).catch(() => {});

async function pwKey(pw, salt) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256"}, base, {name: "AES-GCM", length: 256}, false, ["encrypt", "decrypt"]);
}
async function createKey(pw) {
  const kp = await crypto.subtle.generateKey({...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1])}, true, ["encrypt", "decrypt"]);
  const pub = await crypto.subtle.exportKey("spki", kp.publicKey), priv = await crypto.subtle.exportKey("pkcs8", kp.privateKey);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const wrapped = await crypto.subtle.encrypt({name: "AES-GCM", iv}, await pwKey(pw, salt), priv);
  return {v: 1, alg: "RSA-OAEP-3072-SHA256 + AES-256-GCM ; clé privée chiffrée par PBKDF2-SHA256", iter: ITER, pub: b64(pub), salt: b64(salt), iv: b64(iv), priv: b64(wrapped), cree: new Date().toISOString().slice(0, 10)};
}
async function unlock(cle, pw) {
  const raw = await crypto.subtle.decrypt({name: "AES-GCM", iv: unb64(cle.iv)}, await pwKey(pw, unb64(cle.salt)), unb64(cle.priv));
  return crypto.subtle.importKey("pkcs8", raw, RSA, false, ["decrypt"]);
}
async function decryptFile(f, priv) {
  const k = await crypto.subtle.decrypt(RSA, priv, unb64(f.key));
  const aes = await crypto.subtle.importKey("raw", k, "AES-GCM", false, ["decrypt"]);
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({name: "AES-GCM", iv: unb64(f.iv)}, aes, unb64(f.data))));
}

/* --- fichiers du dépôt (même site) --- */
async function getRepo(path) { try { const r = await fetch(path + "?t=" + Math.floor(Date.now() / 300000), {cache: "no-store"}); return r.ok ? r.json() : null; } catch (e) { return null; } }
let cleP = null;
M.cle = () => cleP || (cleP = getRepo("cle.json").then(c => c || M.store.get("meteo.cle", null)));

/* textes d'un jour, ou null (pas de clé, pas déverrouillé, pas de fichier) ; état dans M.secretState */
M.textes = async function (day) {
  const cle = await M.cle(); if (!cle) { M.secretState = "sans-cle"; return null; }
  const priv = await loadKey(); if (!priv) { M.secretState = "verrouille"; return null; }
  const f = await getRepo("textes/" + day + ".json"); if (!f) { M.secretState = "pas-de-texte"; return null; }
  try { M.secretState = "ok"; return await decryptFile(f, priv); } catch (e) { M.secretState = "erreur"; return null; }
};
M.textesIndex = async () => (await getRepo("textes/index.json")) || [];
M.decryptDay = async day => { const priv = await loadKey(); if (!priv) return null; const f = await getRepo("textes/" + day + ".json"); if (!f) return null; try { return await decryptFile(f, priv); } catch (e) { return null; } };

/* --- carte d'état / réglage, insérée par les onglets --- */
M.secretCard = function (host, onReady) {
  const st = M.secretState;
  if (st === "ok") { host.innerHTML = ""; return; }
  if (st === "pas-de-texte") { host.innerHTML = `<div class="card"><p class="note">Pas encore de textes rédigés pour ce jour : ils arrivent avec le bulletin de 6 h 30, pour le lieu du jour.</p></div>`; return; }
  if (st === "verrouille" || st === "erreur") {
    host.innerHTML = `<div class="card"><h2>🔒 Textes du matin</h2><p class="note">Saisis ton mot de passe une fois sur cet appareil pour lire le pourquoi, la séance et la notion du jour.</p>
      <form id="unl" class="row nowrap"><input type="password" id="pw1" autocomplete="current-password" placeholder="mot de passe" aria-label="Mot de passe"><button class="btn" type="submit">Déverrouiller</button></form><p class="note" id="unlMsg"></p></div>`;
    $("unl").onsubmit = async e => { e.preventDefault(); $("unlMsg").textContent = "Vérification…";
      try { const k = await unlock(await M.cle(), $("pw1").value); await saveKey(k); $("pw1").value = ""; $("unlMsg").textContent = "Déverrouillé."; onReady && onReady(); }
      catch (err) { $("unlMsg").textContent = "Mot de passe incorrect."; } };
    return;
  }
  /* pas encore de clé : création */
  host.innerHTML = `<div class="card"><h2>🔒 Créer la clé des textes du matin</h2>
    <p>Choisis un mot de passe que tu retiendras (une phrase de 4 ou 5 mots, c'est l'idéal). Il ne quitte jamais cet appareil : ni moi ni GitHub ne le verrons. Si tu l'oublies, on recrée une clé ; seuls les textes passés seront perdus.</p>
    <form id="mk"><div class="row nowrap"><input type="password" id="pwa" autocomplete="new-password" placeholder="mot de passe" aria-label="Mot de passe"></div>
    <div class="row nowrap" style="margin-top:8px"><input type="password" id="pwb" autocomplete="new-password" placeholder="encore une fois" aria-label="Confirmer le mot de passe"><button class="btn" type="submit">Créer</button></div></form>
    <p class="note" id="mkMsg"></p><div id="mkOut" hidden><p><b>Dernière étape :</b> copie ce bloc et colle-le-moi dans la conversation. Il ne contient pas ton mot de passe et ne permet pas de lire les textes sans lui.</p>
    <textarea id="mkTxt" readonly rows="5" style="width:100%;font:12px/1.3 ui-monospace,monospace"></textarea><button class="btn" type="button" id="mkCopy">Copier</button></div></div>`;
  $("mk").onsubmit = async e => { e.preventDefault(); const a = $("pwa").value, b = $("pwb").value;
    if (a.length < 10) { $("mkMsg").textContent = "Au moins 10 caractères, s'il te plaît."; return; }
    if (a !== b) { $("mkMsg").textContent = "Les deux saisies diffèrent."; return; }
    $("mkMsg").textContent = "Création de la clé (quelques secondes)…";
    try { const cle = await createKey(a); M.store.set("meteo.cle", cle); cleP = Promise.resolve(cle); await saveKey(await unlock(cle, a));
      $("pwa").value = $("pwb").value = ""; $("mkMsg").textContent = "Clé créée et déverrouillée sur cet appareil.";
      $("mkTxt").value = JSON.stringify(cle); $("mkOut").hidden = false; }
    catch (err) { $("mkMsg").textContent = "Échec : " + err.message; } };
  host.addEventListener("click", async e => { if (e.target.id !== "mkCopy") return; try { await navigator.clipboard.writeText($("mkTxt").value); e.target.textContent = "Copié"; } catch (er) { $("mkTxt").select(); } });
};
M.forgetKey = forgetKey;
})();
