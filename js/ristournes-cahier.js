/* ═══════════════════════════════════════════════════════════════
   LaboSaisie CPMI — ristournes-cahier.js
   ✅ v13.285 — Ristournes calculées sous le tableau du second cahier.
   ✅ v13.289 — Et sous le premier : dossiers hors BPN des prescripteurs DU
   CENTRE seulement (structure CPMI / Maternité). Même taux pour les deux.
   Chargé en script classique (portée globale), comme les autres modules.

   • Le TAUX et les règles vivent sur la base (labo_ristourne_regles), jamais
     ici : ce fichier est public. Le serveur calcule, l'écran affiche.
   • Rien ne s'inscrit tout seul : « Noter » ajoute le montant du prescripteur
     dans la colonne Sous traitance, au jour de chaque dossier. Un dossier noté
     ne l'est pas deux fois ; supprimer la ligne le rend de nouveau « à noter ».
   • Administrateur seulement (le serveur refuse les autres).
   ═══════════════════════════════════════════════════════════════ */

let _ristCahier = null, _ristOccupe = false;
const _RIST_RPC = {
  noir:  { lire: 'ristournes_cahier_noir',  noter: 'noter_ristournes' },
  jaune: { lire: 'ristournes_cahier_jaune', noter: 'noter_ristournes_jaune' },
};

async function afficherRistournesCahier() {
  const zone = document.getElementById('cahier-ristournes');
  if (!zone || !isAdmin()) return;
  const mois = _cahierMois, cahier = _cahierActif;
  const rep = await _rpcAvecDelai(_RIST_RPC[cahier].lire, { p_token: TK(), p_mois: mois });
  // La vue a pu changer pendant l'attente (autre mois, autre cahier).
  const z = document.getElementById('cahier-ristournes');
  if (!z || mois !== _cahierMois || cahier !== _cahierActif) return;
  const d = rep && !rep.delai && !rep.error ? rep.data : null;
  if (!d || d.erreur || !Array.isArray(d.lignes)) { _ristCahier = null; z.innerHTML = ''; return; }
  _ristCahier = d;
  z.innerHTML = _ristHtml(d, mois, cahier === 'jaune');
}

function _ristTaux(d, mois) {
  // Taux en vigueur à la fin du mois affiché.
  const r = (d.regles || []).filter(x => String(x.depuis).slice(0, 7) <= mois).pop();
  return r ? { taux: Number(r.taux), depuis: String(r.depuis).slice(0, 10) } : null;
}

function _ristHtml(d, mois, jaune) {
  const t = _ristTaux(d, mois);
  if (!t) return '';
  const jour = new Date(t.depuis + 'T12:00:00').toLocaleDateString('fr-FR');
  const reste = d.lignes.reduce((s, l) => s + Number(l.reste), 0), total = d.lignes.reduce((s, l) => s + Number(l.ristourne), 0);
  const td = 'padding:7px 8px;border-bottom:1px solid var(--border);', dr = td + 'text-align:right;white-space:nowrap;';
  const lignes = d.lignes.slice().sort((a, b) => (Number(b.reste) > 0) - (Number(a.reste) > 0) || String(a.nom).localeCompare(String(b.nom), 'fr')).map(l => {
    const i = d.lignes.indexOf(l), aNoter = Number(l.reste) > 0;
    return '<tr><td style="' + td + 'font-weight:600">' + esc(l.nom) + '</td>'
      + '<td style="' + dr + '">' + Number(l.nb) + '</td><td style="' + dr + '">' + _cjFcfa(l.base) + '</td>'
      + '<td style="' + dr + 'font-weight:700">' + _cjFcfa(l.ristourne) + '</td>'
      + '<td style="' + dr + '">' + (aNoter
        ? '<button class="btn btn-primary" style="padding:5px 12px;font-size:12px" onclick="noterRistourne(' + i + ')">Noter ' + _cjFcfa(l.reste) + '</button>'
        : '<span style="color:#15803d;font-weight:600">notée</span>') + '</td></tr>';
  }).join('');
  const notes = [];
  if (Number(d.bpn)) notes.push(Number(d.bpn) + ' bilan(s) prénatal(aux) sans ristourne');
  if (Number(d.sans_nom)) notes.push(Number(d.sans_nom) + ' dossier(s) sans nom de prescripteur');
  if (Number(d.hors_centre)) notes.push(Number(d.hors_centre) + ' dossier(s) sans prescripteur du centre, non compté(s)');
  return '<div style="margin-top:18px;border-top:2px solid var(--border);padding-top:14px">'
    + '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:8px">'
    + '<div style="flex:1;min-width:200px"><div style="font-weight:700;font-size:15px">Ristournes des prescripteurs' + (jaune ? ' du centre' : '') + '</div>'
    + '<div style="font-size:12px;color:var(--text-muted)">' + String(t.taux).replace('.', ',') + ' % du prix' + (jaune ? ', hors bilans prénatals' : '') + ', à partir du ' + jour + '</div></div>'
    + '<button class="btn btn-outline" style="padding:6px 12px;font-size:12px" onclick="changerTauxRistourne()">Changer le taux</button>'
    + (reste > 0 ? '<button class="btn btn-primary" style="padding:6px 12px;font-size:12px" onclick="noterRistourne(-1)">Tout noter (' + _cjFcfa(reste) + ')</button>' : '') + '</div>'
    + (d.lignes.length
      ? '<div class="table-wrap"><table style="width:100%;font-size:12.5px;border-collapse:collapse"><thead><tr>'
        + ['Prescripteur', 'Dossiers', 'Total', 'Ristourne', 'Sous traitance'].map((h, i) => '<th style="padding:7px 8px;text-align:' + (i ? 'right' : 'left') + '">' + h + '</th>').join('') + '</tr></thead><tbody>' + lignes + '</tbody>'
        + '<tfoot><tr style="font-weight:800"><td style="' + td + '">Total</td><td></td><td></td><td style="' + dr + '">' + _cjFcfa(total) + '</td><td></td></tr></tfoot></table></div>'
      : '<p style="font-size:12.5px;color:var(--text-muted);margin:6px 0">' + (jaune ? 'Aucun dossier hors BPN d\'un prescripteur du centre depuis cette date.' : 'Aucun dossier porté depuis cette date.') + '</p>')
    + '<div style="font-size:11.5px;color:var(--text-muted);margin-top:6px">Calculées sur les dossiers portés dans ce cahier. '
    + (notes.length ? notes.join(' · ') + '. ' : '') + '« Noter » les ajoute dans Sous traitance, au jour du dossier.</div></div>';
}

// i : rang du prescripteur ; -1 : tous ceux qui restent à noter.
async function noterRistourne(i) {
  if (_ristOccupe || !_ristCahier) return;
  const cibles = i < 0 ? _ristCahier.lignes.filter(l => Number(l.reste) > 0) : [_ristCahier.lignes[i]].filter(Boolean);
  if (!cibles.length) return;
  const somme = cibles.reduce((s, l) => s + Number(l.reste), 0), mois = _cahierMois, noter = _RIST_RPC[_cahierActif].noter;
  if (!await showConfirmModal({ icon: '', title: 'Noter ' + _cjFcfa(somme) + ' F dans Sous traitance ?',
    message: i < 0 ? cibles.length + ' prescripteur(s), une ligne par jour et par prescripteur.' : esc(cibles[0].nom) + ', ' + Number(cibles[0].reste_nb) + ' dossier(s).',
    confirmText: 'Noter', cancelText: 'Annuler' })) return;
  _ristOccupe = true; showLoading('Ristournes…');
  let ok = 0, refus = 0;
  try {
    for (const l of cibles) {
      const rep = await _rpcAvecDelai(noter, { p_token: TK(), p_mois: mois, p_cle: l.cle });
      if (rep && !rep.delai && !rep.error && rep.data && rep.data.ok) ok += Number(rep.data.montant); else refus++;
    }
  } finally { _ristOccupe = false; hideLoading(); }
  toast(refus ? refus + ' ristourne(s) non notée(s), ' + _cjFcfa(ok) + ' F notés : réessayez' : '✅ ' + _cjFcfa(ok) + ' F notés dans Sous traitance', refus ? 'err' : 'ok');
  await chargerCahierJaune();
}

async function changerTauxRistourne() {
  const saisi = prompt('Nouveau taux de ristourne, en % (pour les deux cahiers, dossiers à partir d\'aujourd\'hui) :');
  if (saisi == null) return;
  const taux = parseFloat(String(saisi).replace(',', '.'));
  if (!isFinite(taux) || taux < 0 || taux > 100) { toast('Taux invalide : un nombre entre 0 et 100', 'err'); return; }
  const rep = await _rpcAvecDelai('definir_taux_ristourne', { p_token: TK(), p_taux: taux, p_depuis: new Date().toISOString().slice(0, 10) });
  if (!rep || rep.delai || rep.error || rep.data !== 'ok') { toast('Taux non enregistré', 'err'); return; }
  toast('✅ Taux de ' + String(taux).replace('.', ',') + ' % à partir d\'aujourd\'hui', 'ok');
  afficherRistournesCahier();
}
