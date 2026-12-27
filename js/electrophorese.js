/* ═══════════════════════════════════════════════════════════════
   LaboSaisie CPMI — electrophorese.js

   ✅ v13.171 — « Électrophorèse de la semaine » : liste hebdomadaire,
   imprimable, des patients ayant une électrophorèse de l'hémoglobine
   À FAIRE — c.-à-d. l'examen est coché dans le dossier ET le profil Hb
   n'est pas encore rendu.

   Un patient sort donc de la liste de deux façons :
     • on décoche l'électrophorèse dans son dossier (déjà faite ailleurs) ;
     • son profil Hb est saisi (électrophorèse rendue).

   Colonnes : N° dossier · Nom · Groupe · Électrophorèse (case vide, à
   remplir à la main). Tailles reprises du compte rendu (Segoe UI, tableau
   9 pt), impression noir & blanc via #print-render.

   Chargé en script classique (après session-pwa.js / supabase-db.js) — voir
   le commentaire d'index.html. Réutilise : _dbCache, _recDate, ensureFull,
   esc, formatAge, showLoading/hideLoading.
   ═══════════════════════════════════════════════════════════════ */

// Semaine affichée : une date QUELCONQUE dans la semaine voulue (null = courante).
let _electroRef = null;

// ✅ v13.210 — Profils d'électrophorèse (mêmes libellés que le formulaire de saisie).
const _ELEC_PROFILS = [
  'Profil AA (Normal)', 'Profil AS (Drépanocytose trait)', 'Profil SS (Drépanocytose homozygote)',
  'Profil AC (Trait HbC)', 'Profil SC (Drépanocytose SC)', 'Profil CC (HbC homozygote)',
  'β-Thalassémie mineure', 'β-Thalassémie majeure', 'Profil AF (Hb fœtale élevée)',
];

// ✅ v13.256 — « Envoyé au labo externe » : enregistré sur la base, commun à
//   tous les postes (il n'était mémorisé que sur l'appareil qui l'avait coché).
//   _elecEnvoyesBase = dernière lecture : { "<id>": { par, le } }.
let _elecEnvoyesBase = {};
// Ancien stockage local : repris une fois sur la base, puis effacé.
const _ELEC_ENVOYE_KEY = 'labosaisie_electro_envoye_v1' + LABO_SUFFIXE_SITE;
function _elecEstEnvoye(id) { return !!_elecEnvoyesBase[id]; }

async function _elecMarquer(ids, val) {
  const rep = await _rpcAvecDelai('marquer_electro_envoye', { p_token: TK(), p_ids: ids, p_envoye: !!val });
  if (rep && !rep.delai && !rep.error && rep.data === 'ok') return 'ok';
  return _serveurInjoignable(rep) ? 'injoignable' : 'refus';
}
async function _elecReprendreLocaux() {
  let loc = {};
  try { loc = JSON.parse(localStorage.getItem(_ELEC_ENVOYE_KEY) || '{}') || {}; } catch (e) {}
  const ids = Object.keys(loc).filter(k => loc[k]).map(Number).filter(Boolean);
  if (ids.length && await _elecMarquer(ids, true) !== 'ok') return;
  try { localStorage.removeItem(_ELEC_ENVOYE_KEY); } catch (e) {}
}
// Relit les marqueurs des dossiers affichés (réseau absent : dernière lecture gardée).
async function _elecChargerEnvoyes(ids) {
  try {
    await _elecReprendreLocaux();
    if (!ids.length) return;
    const rep = await _rpcAvecDelai('get_electro_envoyes', { p_token: TK(), p_ids: ids });
    const d = rep && rep.data;
    if (!rep.delai && !rep.error && d && typeof d === 'object' && !Array.isArray(d) && !d.erreur) _elecEnvoyesBase = d;
  } catch (e) {}
}
async function toggleElectroEnvoye(id, val, caseEl) {
  const avant = _elecEnvoyesBase[id];
  if (val) _elecEnvoyesBase[id] = avant || { par: (_currentUser && _currentUser.username) || '' };
  else delete _elecEnvoyesBase[id];
  let res = 'refus';
  try { res = await _elecMarquer([id], val); } catch (e) {}
  if (res === 'ok') return;
  // Non enregistré : on remet la case comme avant, pour ne pas faire croire le contraire.
  if (avant) _elecEnvoyesBase[id] = avant; else delete _elecEnvoyesBase[id];
  if (caseEl) caseEl.checked = !!avant;
  toast(res === 'injoignable' ? 'Serveur injoignable — « Envoyé » non enregistré, réessayez'
                              : '« Envoyé » non enregistré (refusé par le serveur)', 'err');
}

// Sélection pour l'impression : par défaut TOUT est coché ; on mémorise les
// lignes DÉcochées (en mémoire, le temps de la session de la liste).
let _elecHorsImpression = new Set();
function toggleElectroImprimer(id, val) {
  if (val) _elecHorsImpression.delete(id); else _elecHorsImpression.add(String(id));
}

function _elecP(n) { return String(n).padStart(2, '0'); }
function _elecJourLocal(d) { return d.getFullYear() + '-' + _elecP(d.getMonth() + 1) + '-' + _elecP(d.getDate()); }

// Lundi 00:00 de la semaine contenant d (semaine lundi→dimanche).
function _elecLundi(d) {
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  const j = x.getDay();                    // dimanche = 0
  x.setDate(x.getDate() - (j === 0 ? 6 : j - 1));
  return x;
}
function _elecBornes(ref) {
  const lundi = _elecLundi(ref || new Date());
  const dim = new Date(lundi); dim.setDate(lundi.getDate() + 6);
  return { lundi, dim, du: _elecJourLocal(lundi), au: _elecJourLocal(dim) };
}
function _elecLibelleSemaine(b) {
  const opts = { day: 'numeric', month: 'long' };
  const d1 = b.lundi.toLocaleDateString('fr-FR', opts);
  const d2 = b.dim.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  return 'Semaine du lundi ' + d1 + ' au dimanche ' + d2;
}

// Électrophorèse de l'hémoglobine cochée dans le dossier ?
function _elecCochee(res) {
  const c = (res && res._examens_coches) || {};
  return Object.values(c).some(arr => [].concat(arr || []).some(l => /lectrophor/i.test(String(l))));
}
// Profil Hb déjà rendu ? (résultat de l'électrophorèse)
function _elecProfilRendu(res) {
  return !!(res && res['Hématologie'] && String(res['Hématologie']['Profil Hb'] || '').trim());
}
// Groupe sanguin lisible (« O Rh+ ») ou '' si non renseigné.
function _elecGroupe(res) {
  const g = (res && res['Groupe sanguin']) || {};
  const abo = String(g['Groupe ABO'] || '').trim();
  if (!abo) return '';
  const rh = String(g['Rhésus'] || '').trim();
  return abo + (rh === 'Positif' ? ' Rh+' : rh === 'Négatif' ? ' Rh−' : '');
}

// Dossiers À FAIRE de la semaine (charge le détail complet des candidats).
async function _elecDossiers(ref) {
  const b = _elecBornes(ref);
  const toutes = (typeof _dbCache !== 'undefined' ? _dbCache : []) || [];
  // Pré-filtre sur le cache léger : semaine + (électro cochée OU bilan prénatal).
  // ✅ On INCLUT les fiches masquées (restreintes) : une électrophorèse à faire
  //   reste à faire même si la fiche est masquée. On les repère par un 🔒.
  const candidats = toutes.filter(r =>
    !r.deletedAt && !r._hardDeleted
    && _recDate(r) >= b.du && _recDate(r) <= b.au
    && (_elecCochee(r.resultats) || r.est_bpn));
  if (typeof ensureFull === 'function') {
    try { await Promise.all(candidats.map(r => ensureFull(r))); } catch (e) { /* réseau : garder l'existant */ }
  }
  // Filtre définitif : électro réellement cochée ET profil Hb non rendu.
  return candidats
    .filter(r => _elecCochee(r.resultats) && !_elecProfilRendu(r.resultats))
    .sort((a, b2) => String(a.savedAt || '').localeCompare(String(b2.savedAt || '')));
}

function _elecLigne(r) {
  const p = r.patient || {};
  return {
    id: r.id,
    dossier: p.dossier || p.ancien_dossier || '—',
    nom: p.nom || '—',
    groupe: _elecGroupe(r.resultats),
    masque: !!r.restrictedBy,
  };
}

// ✅ v13.210 — Enregistre le profil d'électrophorèse (« Profil Hb ») directement
//   depuis la liste. Il est écrit dans le dossier (Hématologie → Profil Hb), ce
//   qui remplit la case correspondante dans l'application ; le patient sort alors
//   de la liste « à faire » (profil rendu).
async function enregistrerElectroResultat(id) {
  const rec = (typeof _dbCache !== 'undefined' ? _dbCache : []).find(r => r.id === id);
  if (!rec) { toast('Dossier introuvable', 'err'); return; }
  const sel = document.getElementById('elec-prof-' + id);
  const val = sel ? sel.value : '';
  if (!val) { toast('Choisissez un profil', 'err'); return; }
  showLoading('Enregistrement de l\'électrophorèse…');
  try { if (typeof ensureFull === 'function') await ensureFull(rec); } catch (e) {}
  if (rec._light) { hideLoading(); toast('Impossible hors-ligne — réessayez connecté', 'err'); return; }
  // ✅ v13.255 — Copie : le cache n'est modifié qu'une fois le serveur d'accord
  //   (updateRecordRemote le remplace alors). Un refus (journée verrouillée…) ne
  //   laisse plus un faux profil dans le dossier ni dans la liste.
  const res = rec.resultats || {};
  const copie = Object.assign({}, rec, { resultats: Object.assign({}, res, {
    'Hématologie': Object.assign({}, res['Hématologie'] || {}, { 'Profil Hb': val }) }) });
  const updated = await updateRecordRemote(id, copie, { onlyResultats: true });
  hideLoading();
  if (updated) {
    // C'est fait : on retire le marqueur « envoyé » (sans bruit si le réseau manque).
    delete _elecEnvoyesBase[id];
    _elecMarquer([id], false).catch(() => {});
    toast('Électrophorèse enregistrée ✓ (' + val + ')', 'ok');
    renderElectro();
  }
}

function decalerElectro(n) {
  const b = _elecBornes(_electroRef);
  const ref = new Date(b.lundi); ref.setDate(ref.getDate() + 7 * n);
  _electroRef = ref;
  renderElectro();
}
function retourElectroSemaine() { _electroRef = null; renderElectro(); }

/** Aperçu à l'écran (carte de l'Historique). */
async function renderElectro() {
  const zone = document.getElementById('electro-apercu');
  const lbl = document.getElementById('electro-week-label');
  if (!zone) return;
  const b = _elecBornes(_electroRef);
  if (lbl) lbl.textContent = _elecLibelleSemaine(b);

  zone.innerHTML = '<p style="font-size:13px;color:var(--text-muted);padding:8px">Chargement…</p>';
  const recs = await _elecDossiers(_electroRef);
  await _elecChargerEnvoyes(recs.map(r => r.id));
  // La semaine a pu changer pendant le chargement (clic rapide).
  const b2 = _elecBornes(_electroRef);
  if (b2.du !== b.du) return;

  const lignes = recs.map(_elecLigne);
  if (!lignes.length) {
    zone.innerHTML = '<p style="font-size:13px;color:var(--text-muted);padding:8px">Aucune électrophorèse à faire cette semaine.</p>';
    return;
  }
  const opt = sel => '<option value="">— Profil —</option>'
    + _ELEC_PROFILS.map(p => '<option value="' + esc(p) + '">' + esc(p) + '</option>').join('');
  const corps = lignes.map(l => {
    const envoye = _elecEstEnvoye(l.id);
    const imprimer = !_elecHorsImpression.has(String(l.id));
    return '<tr>'
      // Envoyé au labo externe
      + '<td style="text-align:center"><input type="checkbox" ' + (envoye ? 'checked' : '')
        + ' onchange="toggleElectroEnvoye(' + l.id + ',this.checked,this)" title="Marquer comme envoyé au labo externe (commun à tous les postes)" '
        + 'style="width:16px;height:16px;cursor:pointer"></td>'
      + '<td style="font-family:monospace;white-space:nowrap">' + esc(l.dossier) + '</td>'
      + '<td><strong>' + esc(l.nom) + '</strong>'
        + (l.masque ? ' <span title="Fiche masquée" style="font-size:11px">🔒</span>' : '')
        + (envoye ? ' <span style="font-size:10px;font-weight:700;color:#6d28d9;background:#ede9fe;border-radius:4px;padding:1px 5px">✈ envoyé</span>' : '') + '</td>'
      + '<td style="text-align:center">' + (l.groupe ? esc(l.groupe) : '<span style="color:var(--text-muted)">—</span>') + '</td>'
      // Saisie du résultat → remplit la case du dossier
      + '<td style="white-space:nowrap">'
        + '<select id="elec-prof-' + l.id + '" style="font-size:12px;padding:3px 6px;max-width:210px">' + opt() + '</select> '
        + '<button class="btn btn-success" style="padding:3px 9px;font-size:11px" '
          + 'onclick="enregistrerElectroResultat(' + l.id + ')" title="Enregistrer le résultat dans le dossier">✓ Enregistrer</button>'
      + '</td>'
      // Sélection pour l'impression
      + '<td style="text-align:center"><input type="checkbox" ' + (imprimer ? 'checked' : '')
        + ' onchange="toggleElectroImprimer(' + l.id + ',this.checked)" title="Inclure dans l\'impression" '
        + 'style="width:16px;height:16px;cursor:pointer"></td>'
      + '</tr>';
  }).join('');
  zone.innerHTML =
    '<div style="font-size:12.5px;color:var(--text-muted);margin-bottom:8px"><strong style="color:var(--text-label);font-size:15px">'
    + lignes.length + '</strong> électrophorèse(s) à faire · '
    + 'cochez « Envoyé » pour le labo externe, saisissez le profil pour remplir le dossier, '
    + 'décochez « Imprimer » pour exclure une ligne.</div>'
    + '<div class="table-wrap"><table class="result-table" style="width:100%;font-size:12.5px">'
    + '<thead><tr><th style="text-align:center">Envoyé</th><th>N° dossier</th><th>Nom</th>'
    + '<th style="text-align:center">Groupe</th><th>Résultat (profil)</th>'
    + '<th style="text-align:center">Imprimer</th></tr></thead>'
    + '<tbody>' + corps + '</tbody></table></div>';
}

/** Construit la fiche imprimable (A4, tailles du compte rendu) et imprime. */
async function imprimerElectro() {
  const b = _elecBornes(_electroRef);
  showLoading('Préparation de la liste…');
  const recs = await _elecDossiers(_electroRef);
  await _elecChargerEnvoyes(recs.map(r => r.id));
  hideLoading();
  // ✅ v13.210 — On n'imprime que les lignes cochées « Imprimer ».
  const lignes = recs.map(_elecLigne).filter(l => !_elecHorsImpression.has(String(l.id)));

  const corps = lignes.length
    ? lignes.map(l =>
        '<tr><td class="el-no">' + esc(l.dossier) + '</td>'
        + '<td class="el-nom">' + esc(l.nom) + (_elecEstEnvoye(l.id) ? ' (envoyé)' : '') + '</td>'
        + '<td class="el-grp">' + esc(l.groupe) + '</td>'
        + '<td class="el-el"></td></tr>').join('')
    : '<tr><td colspan="4" style="text-align:center;font-style:italic">Aucune électrophorèse sélectionnée.</td></tr>';

  const html =
    '<style>'
    + '@page{size:A4;margin:12mm 10mm;}'
    + '#print-render::after,#print-render::before,body::after,body::before{content:none!important;display:none!important;}'
    + "#print-render{font-family:'Segoe UI',Arial,sans-serif;color:#000;background:#fff;}"
    + '.el-h1{font-size:13.5pt;font-weight:800;text-align:center;letter-spacing:.3px;margin:0;}'
    + '.el-h2{font-size:7pt;color:#333;text-align:center;margin:1px 0 0;}'
    + '.el-title{font-size:11pt;font-weight:800;text-align:center;letter-spacing:.4px;margin-top:8px;padding-bottom:5px;border-bottom:1.3pt solid #111;}'
    + '.el-band{border:1px solid #444;background:#eee;font-weight:700;font-size:10pt;padding:4px 10px;margin:12px 0 6px;}'
    + '.el-t{width:100%;border-collapse:collapse;font-size:9pt;}'
    + '.el-t th,.el-t td{border:1px solid #999;padding:5px 8px;}'
    + '.el-t th{background:#eee;font-weight:700;text-align:left;font-size:9pt;}'
    + '.el-t tbody td{height:40px;vertical-align:middle;}'
    + '.el-t tr{page-break-inside:avoid;}'
    + '.el-no{width:18%;white-space:nowrap;}.el-nom{width:40%;font-weight:600;}'
    + '.el-grp{width:14%;text-align:center;font-weight:700;white-space:nowrap;}.el-el{width:28%;}'
    + '.el-foot{margin-top:16px;padding-top:4px;border-top:1.4px solid #333;display:flex;gap:14px;}'
    + '.el-foot>div{flex:1;}.el-sig-lab{font-size:8pt;font-weight:700;}.el-sigbox{border:1px solid #666;height:12mm;margin-top:2px;}'
    + '</style>'
    + '<div class="el-h1">CPMI DE GRAND-BASSAM</div>'
    + '<div class="el-h2">Centre de Protection Mère et Infantile · Laboratoire d\'analyses médicales · Grand-Bassam, Côte d\'Ivoire</div>'
    + '<div class="el-title">ÉLECTROPHORÈSE</div>'
    + '<div class="el-band">' + esc(_elecLibelleSemaine(b)) + ' · ' + lignes.length + ' à faire</div>'
    + '<table class="el-t"><thead><tr>'
    + '<th class="el-no">N° dossier</th><th class="el-nom">Nom</th><th class="el-grp">Groupe</th><th class="el-el">Électrophorèse</th>'
    + '</tr></thead><tbody>' + corps + '</tbody></table>'
    + '<div class="el-foot">'
    + '<div><div class="el-sig-lab">Le technicien</div><div class="el-sigbox"></div></div>'
    + '<div><div class="el-sig-lab">Visa du responsable</div><div class="el-sigbox"></div></div>'
    + '</div>';

  let printDiv = document.getElementById('print-render');
  if (!printDiv) { printDiv = document.createElement('div'); printDiv.id = 'print-render'; document.body.appendChild(printDiv); }
  printDiv.innerHTML = html;
  cadrerImpression(printDiv);   // sans l'adresse du site dans les marges
  window.print();
}
