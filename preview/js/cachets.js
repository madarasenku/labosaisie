/* ═══════════════════════════════════════════════════════════════
   LaboSaisie CPMI — cachets.js
   ✅ v13.282 — Cachets de l'administrateur sur les bulletins.
   Chargé en script classique (portée globale), comme les autres modules.

   • Quand le compte ADMINISTRATEUR imprime un compte rendu, l'application
     demande : avec ou sans cachet. Les autres comptes n'ont ni la question
     ni les images : le serveur ne les donne qu'à leur propriétaire
     (get_mes_cachets, table labo_cachets).
   • Les images ne sont JAMAIS dans le code (le dépôt est public) ni gardées
     sur l'appareil : elles vivent en mémoire, le temps de la session.
   ═══════════════════════════════════════════════════════════════ */

const CACHETS_NOMS = ['Cachet du laboratoire', 'Cachet du technicien'];
let _cachets = null;            // { jeton, images: [labo, technicien] } — null = pas encore lus

const _cachetValide = s => typeof s === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(s);

// Cachets du compte connecté. [] : aucun, ou serveur injoignable (on réessaiera).
async function chargerCachets() {
  if (!isAdmin() || !_sb || !TK()) return [];
  if (_cachets && _cachets.jeton === TK()) return _cachets.images;
  const rep = await _rpcAvecDelai('get_mes_cachets', { p_token: TK() });
  if (!rep || rep.delai || rep.error) return [];
  const images = CACHETS_NOMS.map((_, i) => (Array.isArray(rep.data) && _cachetValide(rep.data[i])) ? rep.data[i] : '');
  _cachets = { jeton: TK(), images };
  return images;
}

// ── Question avant l'impression ─────────────────────────────
//   Renvoie les images à poser ([] = sans cachet), ou null si l'on annule.
async function demanderCachet() {
  const images = (await chargerCachets()).filter(Boolean);
  if (!images.length) return [];
  return new Promise(rendre => {
    const vieux = document.getElementById('modal-cachet');
    if (vieux) vieux.remove();
    const m = document.createElement('div');
    m.id = 'modal-cachet'; m.className = 'modal-backdrop';
    m.innerHTML = '<div class="modal-box" style="max-width:380px;text-align:center">'
      + '<div class="modal-title" style="text-align:center">Imprimer avec le cachet ?</div>'
      + '<div style="display:flex;gap:10px;justify-content:center;align-items:center;background:#fff;border:1px solid var(--border);border-radius:10px;padding:10px;margin:0 0 16px">'
      + images.map(s => '<img src="' + s + '" alt="" style="max-width:46%;max-height:60px;object-fit:contain">').join('') + '</div>'
      + '<div style="display:flex;flex-direction:column;gap:10px">'
      + '<button class="btn btn-primary" data-choix="avec" style="padding:12px;justify-content:center">Avec cachet</button>'
      + '<button class="btn btn-outline" data-choix="sans" style="padding:12px;justify-content:center">Sans cachet</button>'
      + '<button class="btn btn-outline" data-choix="annuler" style="padding:8px;justify-content:center">Annuler l\'impression</button>'
      + '</div></div>';
    const finir = c => { m.remove(); rendre(c === 'avec' ? images : c === 'sans' ? [] : null); };
    m.addEventListener('click', e => {
      const b = e.target.closest('[data-choix]');
      if (b) finir(b.dataset.choix); else if (e.target === m) finir('annuler');
    });
    document.body.appendChild(m);
  });
}

// ── Pose des cachets au pied de chaque feuille ──────────────
//   Ils prennent la place de la ligne « TBM … » (le cachet la porte déjà) : le
//   pied garde sa hauteur, donc le nombre de feuilles ne change pas. Position et
//   inclinaison varient un peu d'un bulletin à l'autre, comme au tampon.
const CACHETS_STYLE = '<style>'
  + '.cr-foot.cr-tampon .cr-foot-c{flex:1.7}'
  + '.cr-tampon .cr-tech{display:none}'
  + '.cr-tampon .cr-sigbox{height:15.6mm;display:flex;align-items:center;justify-content:space-evenly}'
  + '.cr-tampon .cr-cachet{display:block;height:16.6mm;max-width:49%;object-fit:contain;flex:none;mix-blend-mode:multiply;'
  +   '-webkit-print-color-adjust:exact;print-color-adjust:exact}'
  + '</style>';
function poserCachets(html, images) {
  if (!images || !images.length) return html;
  const div = document.createElement('div');
  div.innerHTML = html;
  const hasard = a => Math.round((Math.random() * 2 - 1) * a * 10) / 10;
  const pose = images.map(s => '<img class="cr-cachet" alt="" src="' + s + '" style="transform:translate('
    + hasard(1) + 'mm,' + hasard(.7) + 'mm) rotate(' + hasard(3) + 'deg);opacity:' + (0.88 + Math.random() * .1).toFixed(2) + '">').join('');
  div.querySelectorAll('.cr-foot').forEach(p => {
    const boite = p.querySelector('.cr-sigbox');
    if (!boite) return;
    p.classList.add('cr-tampon');
    boite.innerHTML = pose;
  });
  return CACHETS_STYLE + div.innerHTML;
}

// ── Réglage : Administration › Comptes › Mes cachets ────────
async function afficherMesCachets() {
  const carte = document.getElementById('cachets-card');
  if (!carte) return;
  carte.style.display = isAdmin() ? '' : 'none';
  const zone = document.getElementById('cachets-liste');
  if (!isAdmin() || !zone) return;
  const images = await chargerCachets();
  zone.innerHTML = CACHETS_NOMS.map((nom, i) =>
    '<div style="flex:1;min-width:220px;border:1px solid var(--border);border-radius:10px;padding:12px;text-align:center">'
    + '<div style="font-weight:600;font-size:13px;margin-bottom:8px">' + nom + '</div>'
    + '<div style="height:84px;display:flex;align-items:center;justify-content:center;background:#fff;border-radius:8px;margin-bottom:10px">'
    + (images[i] ? '<img src="' + images[i] + '" alt="" style="max-width:100%;max-height:80px">' : '<span style="font-size:12px;color:#64748b">aucun cachet</span>') + '</div>'
    + '<input type="file" accept="image/*" id="cachet-fichier-' + i + '" style="display:none" onchange="choisirCachet(' + i + ',this)">'
    + '<button class="btn btn-primary" style="padding:8px 14px" onclick="document.getElementById(\'cachet-fichier-' + i + '\').click()">' + (images[i] ? 'Changer' : 'Choisir l\'image') + '</button>'
    + (images[i] ? ' <button class="btn btn-outline" style="padding:8px 14px" onclick="retirerCachet(' + i + ')">Retirer</button>' : '')
    + '</div>').join('');
}

// Réduit l'image (760 px de large au plus) et la convertit en PNG.
function _imageEnCachet(fichier) {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(fichier), img = new Image();
    img.onload = () => {
      const k = Math.min(1, 760 / img.naturalWidth), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('image illisible')); };
    img.src = url;
  });
}
async function _enregistrerCachets(images) {
  const rep = await _rpcAvecDelai('set_mes_cachets', { p_token: TK(), p_cachets: images });
  if (!rep || rep.delai || rep.error || rep.data !== 'ok') {
    toast(rep && rep.data === 'trop_lourd' ? 'Image trop lourde : recadrez-la autour du cachet' : 'Cachet non enregistré', 'err');
    return false;
  }
  _cachets = { jeton: TK(), images };
  return true;
}
async function _changerCachet(i, image, message) {
  // Relire d'abord : sans l'autre cachet, l'enregistrement l'effacerait.
  await chargerCachets();
  if (!_cachets || _cachets.jeton !== TK()) { toast('Serveur injoignable : réessayez', 'err'); return; }
  const images = _cachets.images.slice(); images[i] = image;
  if (await _enregistrerCachets(images)) toast(message, 'ok');
  afficherMesCachets();
}
async function choisirCachet(i, champ) {
  const f = champ.files && champ.files[0];
  if (!f) return;
  let image;
  try { image = await _imageEnCachet(f); } catch (e) { toast('Image illisible : choisissez une photo ou un PNG', 'err'); return; }
  await _changerCachet(i, image, '✅ ' + CACHETS_NOMS[i] + ' enregistré');
}
async function retirerCachet(i) {
  if (!confirm('Retirer le ' + CACHETS_NOMS[i].toLowerCase() + ' ?')) return;
  await _changerCachet(i, '', CACHETS_NOMS[i] + ' retiré');
}
