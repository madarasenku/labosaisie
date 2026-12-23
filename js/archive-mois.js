/* ═══════════════════════════════════════════════════════════════
   LaboSaisie CPMI — archive-mois.js

   ✅ v13.268 — ARCHIVE DU MOIS : un fichier ZIP à LIRE, pas à restaurer.

   La sauvegarde (💾, sauvegarde.js) est un fichier technique qui ne sert
   qu'à remettre la base en état, en cas d'extrême nécessité. Pour un
   patient qui revient, une contestation, un contrôle, on veut au contraire
   des documents qu'on ouvre directement, sans l'application :

     0_Sommaire.html                 tous les dossiers du mois, recherche, liens
     1_Registre_du_mois.html         registre jour par jour (permanence / garde)
     2_Caisse_et_statistiques.html   clôtures, agents, examens, prescripteurs,
                                     ristournes, réductions, impayés, masqués
     3_Registre_et_caisse.xlsx       les mêmes chiffres, en tableur
     4_Rapport_activite.pdf          le rapport d'activité mensuel habituel
     Comptes-rendus/                 UN compte rendu par dossier, identique
                                     à l'impression (masqués compris)

   Le mois = les JOURNÉES DE SERVICE du mois (permanence + garde qui finit
   le lendemain à 8h), comme la clôture de caisse et le registre du jour.
   Les dossiers supprimés (corbeille) n'y sont pas.

   Les dossiers MASQUÉS n'arrivent dans l'application que si l'administrateur
   est entré par la seconde porte (coffre) : sinon le serveur ne les envoie
   pas, et l'archive le signale (LISEZ-MOI et écran).

   ✅ v13.269 — SUPPRIMER UN MOIS ARCHIVÉ pour libérer de la place sur le
   serveur. Tout se décide côté serveur (purger_mois) : on garde toujours les
   3 derniers mois complets ; il faut l'archive du mois (masqués compris,
   notée par noter_archive_mois) puis une sauvegarde faite après elle, et
   aucun dossier du mois modifié depuis. Une trace (n°, nom, date) garde les
   QR imprimés vérifiables. Annulable tant que les copies de nuit (15 jours)
   contiennent le mois.

   ✅ v13.276 — GARDER L'ARCHIVE SUR LE SERVEUR. Quand l'archive est faite,
   l'application envoie aussi, d'elle-même, le ZIP (par morceaux) et les CHIFFRES
   du mois (page « caisse et statistiques ») au serveur, pour l'administrateur
   seul et seconde porte ouverte. Rien n'est chargé à l'ouverture de l'écran :
   la liste ne porte que de petits résumés ; le ZIP ne se télécharge que sur
   clic, et les chiffres d'un mois supprimé s'ouvrent depuis les Statistiques.
   Une suppression de mois exige désormais ZIP et chiffres sur le serveur, et
   ne laisse plus que les 2 derniers mois complets dans l'application.

   Chargé en script classique (après sauvegarde.js, cloture-caisse.js et
   registre-jour.js, dont il réutilise les calculs) — voir index.html.
   ═══════════════════════════════════════════════════════════════ */

// ── ZIP, sans bibliothèque ────────────────────────────────────────
//   Format ZIP standard (lisible par Windows, Android, macOS). Compression
//   « deflate » du navigateur quand elle existe, sinon fichiers stockés tels
//   quels (toujours valide, simplement plus gros).
const _ZIP_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function _crc32(octets) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < octets.length; i++) c = _ZIP_CRC[(c ^ octets[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
async function _deflateBrut(octets) {
  if (typeof CompressionStream !== 'function') return null;
  try {
    const flux = new Blob([octets]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(flux).arrayBuffer());
  } catch (e) { return null; }
}

/** fichiers : [{ nom, contenu }] — contenu : texte, ArrayBuffer ou Uint8Array. */
async function creerZip(fichiers, date) {
  const enc = new TextEncoder();
  const d = date || new Date();
  const heure = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const jour = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const morceaux = [], central = [];
  let decalage = 0;
  for (const f of fichiers) {
    const nom = enc.encode(f.nom);
    const brut = typeof f.contenu === 'string' ? enc.encode(f.contenu) : new Uint8Array(f.contenu);
    const crc = _crc32(brut);
    const comp = await _deflateBrut(brut);
    const methode = (comp && comp.length < brut.length) ? 8 : 0;
    const donnees = methode === 8 ? comp : brut;
    // En-tête local. Drapeau 0x0800 : noms de fichiers en UTF-8.
    const loc = new DataView(new ArrayBuffer(30));
    loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true);
    loc.setUint16(8, methode, true); loc.setUint16(10, heure, true); loc.setUint16(12, jour, true);
    loc.setUint32(14, crc, true); loc.setUint32(18, donnees.length, true); loc.setUint32(22, brut.length, true);
    loc.setUint16(26, nom.length, true);
    morceaux.push(new Uint8Array(loc.buffer), nom, donnees);
    // Entrée du répertoire central.
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true); cen.setUint16(10, methode, true);
    cen.setUint16(12, heure, true); cen.setUint16(14, jour, true);
    cen.setUint32(16, crc, true); cen.setUint32(20, donnees.length, true); cen.setUint32(24, brut.length, true);
    cen.setUint16(28, nom.length, true);
    cen.setUint32(42, decalage, true);
    central.push(new Uint8Array(cen.buffer), nom);
    decalage += 30 + nom.length + donnees.length;
  }
  const tailleCentral = central.reduce((t, m) => t + m.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, fichiers.length, true); fin.setUint16(10, fichiers.length, true);
  fin.setUint32(12, tailleCentral, true); fin.setUint32(16, decalage, true);
  return new Blob([...morceaux, ...central, new Uint8Array(fin.buffer)], { type: 'application/zip' });
}

// ── Mois et dossiers ──────────────────────────────────────────────
/** Mois archivé par défaut : le mois PRÉCÉDENT (archive faite le 10). */
function moisArchiveParDefaut(maintenant) {
  const d = maintenant ? new Date(maintenant) : new Date();
  const m = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  return m.getFullYear() + '-' + String(m.getMonth() + 1).padStart(2, '0');
}
function _joursDuMois(mois) {
  const [a, m] = mois.split('-').map(Number);
  const n = new Date(a, m, 0).getDate();
  return Array.from({ length: n }, (_, i) => mois + '-' + String(i + 1).padStart(2, '0'));
}
function _libelleMois(mois) {
  const [a, m] = mois.split('-').map(Number);
  return MOIS_FR[m - 1] + ' ' + a;
}
function _jourServiceArchive(r) {
  return (typeof posteInfoDossier === 'function') ? posteInfoDossier(r).jour : _recDate(r);
}
/** Dossiers du mois (journées de service), masqués compris, corbeille exclue. */
function dossiersDuMois(mois) {
  return (_dbCache || [])
    .filter(r => !r.deletedAt && !r._hardDeleted && !r._pending
              && String(_jourServiceArchive(r) || '').slice(0, 7) === mois)
    .sort((a, b) => String(a.savedAt || '').localeCompare(String(b.savedAt || '')) || (a.id - b.id));
}

/** Charge le détail complet (le cache est « léger »), 6 dossiers à la fois.
 *  Renvoie les dossiers restés incomplets après une seconde tentative. */
async function _chargerDetailsArchive(recs, avance) {
  let fait = 0;
  const passe = async (liste) => {
    const file = liste.slice();
    const ouvrier = async () => {
      for (let r = file.shift(); r; r = file.shift()) {
        await ensureFull(r);
        if (avance) avance(++fait, recs.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, file.length) }, ouvrier));
    return liste.filter(r => r._light);
  };
  const reste = await passe(recs);
  if (!reste.length) return [];
  fait = recs.length - reste.length;
  return passe(reste);
}

// ── Pages autonomes ───────────────────────────────────────────────
function _nomFichierSur(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'sans-nom';
}
function _pageAutonome(titre, corps, style) {
  return '<!doctype html>\n<html lang="fr"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<meta name="robots" content="noindex, nofollow">'
    + '<title>' + esc(titre) + '</title>' + (style || '') + '</head><body>' + corps + '</body></html>';
}
function _horodatageLisible(d) {
  return d.toLocaleDateString('fr-FR', { timeZone: 'Africa/Abidjan' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' });
}
/** « 10h15 » ; pour une garde après minuit, la date réelle : « 02h10 le 04/09 ». */
function _heureDe(ts, jourService) {
  const d = new Date(ts);
  if (isNaN(d)) return '';
  // ✅ v13.274 — Heure d'Abidjan (champs UTC), pas celle de l'appareil.
  const h = String(d.getUTCHours()).padStart(2, '0') + 'h' + String(d.getUTCMinutes()).padStart(2, '0');
  return (jourService && _jourLocal(d) !== jourService)
    ? h + ' le ' + String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') : h;
}

// Compte rendu : à l'écran, une feuille lisible ; à l'impression, EXACTEMENT
// la mise en page de l'application (pied fixe en bas de chaque feuille).
const _STYLE_CR_ARCHIVE = '<style>'
  + '#print-render{font-size:12.5pt}'
  + '.arch-note{font:13px/1.4 system-ui,sans-serif;color:#334155;max-width:190mm;margin:0 auto 10px}'
  + '@media screen{body{background:#e2e8f0;margin:0;padding:12px}'
  +   '#print-render{background:#fff;max-width:190mm;margin:0 auto;padding:10mm;box-shadow:0 1px 6px rgba(0,0,0,.2)}'
  +   '.cr-foot-fixed{display:none}.cr-doc>tfoot .cr-foot{visibility:visible}}'
  + '@media print{.arch-note{display:none}body{margin:0;background:#fff}'
  +   '*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}}'
  + '</style>';

async function _compteRenduArchive(r, mois, masque) {
  // Copie : la référence éventuellement générée pour l'impression ne doit pas
  // modifier le dossier en mémoire.
  const copie = { ...r, patient: { ...(r.patient || {}) } };
  const pr = (typeof prepareRecordForPrint === 'function' ? prepareRecordForPrint(copie) : null) || copie;
  const corps = await buildRecordPrintHTML(pr);
  const p = r.patient || {};
  const note = '<div class="arch-note">Archive du mois de ' + esc(_libelleMois(mois))
    + (masque ? ' · <strong>dossier masqué</strong>' : '')
    + ' · pour imprimer ou enregistrer en PDF : menu du navigateur › Imprimer.</div>';
  return _pageAutonome('Compte rendu ' + (p.dossier || '') + ' — ' + (p.nom || ''),
    note + '<div id="print-render">' + corps + '</div>', _STYLE_CR_ARCHIVE);
}

// Style commun du sommaire, du registre et de la caisse (A4, noir et blanc).
const _STYLE_DOC_ARCHIVE = '<style>'
  + 'body{font:10pt/1.35 "Segoe UI",Arial,sans-serif;color:#000;background:#fff;margin:0;padding:14px}'
  + 'h1{font-size:15pt;text-align:center;margin:0}h2{font-size:12pt;margin:18px 0 6px;border-bottom:1.5px solid #333;padding-bottom:2px}'
  + 'h3{font-size:10.5pt;margin:12px 0 4px}'
  + '.sous{text-align:center;color:#444;margin:2px 0}.titre{text-align:center;font-size:13pt;font-weight:800;margin:8px 0 2px;letter-spacing:.4px}'
  + 'table{width:100%;border-collapse:collapse;margin:4px 0 8px}th,td{border:1px solid #999;padding:3px 6px;vertical-align:top}'
  + 'th{background:#eee;text-align:left}td.n,th.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}'
  + 'tr.masque td{background:#e5e5e5}tr.total td{font-weight:800;background:#f3f3f3}'
  + '.cle{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.cle div{border:1px solid #999;padding:6px 10px;min-width:150px}'
  + '.cle b{display:block;font-size:13pt}.muet{color:#555;font-size:9pt}.badge{font-size:8pt;font-weight:700;border:1px solid #555;padding:0 4px}'
  + '.saut{break-before:page;page-break-before:always}'
  + '.defile{overflow-x:auto}table.reg{table-layout:fixed;min-width:760px}'
  + '@media screen and (max-width:640px){body{padding:8px}.col-opt{display:none}.cle div{min-width:120px}}'
  + '@media print{body{padding:0}*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}'
  +   '.ecran{display:none}h2,h3{break-after:avoid}tr{break-inside:avoid}}'
  + '@page{size:A4 landscape;margin:10mm}'
  + '</style>';

function _enteteDoc(titre, mois, maintenant) {
  return '<h1>' + esc(CENTRE) + '</h1><div class="sous">Laboratoire d\'analyses médicales</div>'
    + '<div class="titre">' + esc(titre) + ' — ' + esc(_libelleMois(mois).toUpperCase()) + '</div>'
    + '<div class="sous muet">Archive éditée le ' + esc(_horodatageLisible(maintenant))
    + ' par ' + esc((_currentUser && _currentUser.username) || '?') + '</div>';
}
const _f = n => (Number(n) || 0).toLocaleString('fr-FR');
const _F = n => _f(n) + ' F';

// ── Lignes de registre (une par dossier) ──────────────────────────
function _ligneArchive(r, fichier) {
  const l = (typeof _regLigne === 'function') ? _regLigne(r) : {};
  const p = r.patient || {};
  const pi = p.paiement_infos || {};
  const jour = _jourServiceArchive(r);
  return Object.assign(l, {
    id: r.id, jour, heure: _heureDe(r.savedAt, jour), sexe: p.sexe || '', age: p.age != null ? String(p.age) : '',
    service: p.service || '', clinique: p.clinique || '',
    typeAffiche: (typeof getDisplayType === 'function' ? getDisplayType(r) : (r.type || '')),
    paye: p.paiement_status === 'paye',
    encaissePar: pi.agent || '', encaisseLe: pi.date ? _horodatageLisible(new Date(pi.date)) : '',
    regularisation: !!pi.regularisation,
    remise: Number(p.remise_montant) || 0, remiseDemandeePar: p.remise_demandee_par || '', remisePar: p.remise_par || '',
    masque: !!r.restrictedBy, masquePar: r.restrictedBy || '',
    auteur: r.createdBy || '', verrouille: (typeof jourVerrouille === 'function') && jourVerrouille(jour),
    fichier,
  });
}

// ── Sommaire ──────────────────────────────────────────────────────
function _sommaireHTML(mois, lignes, info, maintenant) {
  const corps = lignes.map(l =>
    '<tr' + (l.masque ? ' class="masque"' : '') + '>'
    + '<td>' + esc(l.jour) + ' ' + esc(l.heure) + '</td>'
    + '<td style="white-space:nowrap">' + esc(l.dossier) + '</td>'
    + '<td><a href="' + esc(l.fichier) + '"><strong>' + esc(l.nom) + '</strong></a>'
    + (l.meta ? ' <span class="muet">' + esc(l.meta) + '</span>' : '')
    + (l.masque ? ' <span class="badge">MASQUÉ</span>' : '') + '</td>'
    + '<td class="col-opt">' + esc(l.examens) + '</td>'
    + '<td class="n col-opt">' + _f(l.montant) + '</td>'
    + '<td>' + (l.paye ? 'payé' : '<strong>non payé</strong>') + '</td>'
    + '<td class="col-opt">' + (l.rendu ? 'rendu' : 'en attente') + '</td></tr>').join('');
  const recherche = '<div class="ecran" style="margin:10px 0"><input id="q" type="search" '
    + 'placeholder="Rechercher un nom ou un numéro de dossier…" style="width:100%;max-width:520px;font-size:15px;padding:8px;box-sizing:border-box">'
    + ' <span id="nb" class="muet"></span></div>';
  // Après le tableau : le script doit trouver ses lignes.
  const script = '<script>(function(){var q=document.getElementById("q"),nb=document.getElementById("nb"),'
    + 'rs=[].slice.call(document.querySelectorAll("#liste tbody tr"));function f(){var t=q.value.trim().toLowerCase(),n=0;'
    + 'rs.forEach(function(r){var ok=!t||r.textContent.toLowerCase().indexOf(t)>=0;r.style.display=ok?"":"none";if(ok)n++});'
    + 'nb.textContent=n+" dossier(s)"}q.addEventListener("input",f);f()})();<\/script>';
  return _pageAutonome('Sommaire — ' + _libelleMois(mois),
    _enteteDoc('ARCHIVE DU MOIS — SOMMAIRE', mois, maintenant)
    + '<div class="cle"><div>Dossiers<b>' + lignes.length + '</b></div>'
    + '<div>Résultats rendus<b>' + lignes.filter(l => l.rendu).length + '</b></div>'
    + '<div>Dossiers masqués<b>' + lignes.filter(l => l.masque).length + '</b>'
    + (info.masquesInclus ? '' : '<span class="muet">non inclus : session ordinaire</span>') + '</div></div>'
    + '<p class="muet">Cliquez sur un nom pour ouvrir son compte rendu (dossier « Comptes-rendus »). '
    + 'Le registre, la caisse et les statistiques sont dans les autres fichiers de l\'archive.</p>'
    + recherche
    + '<table id="liste"><thead><tr><th>Journée / heure</th><th>N° dossier</th><th>Patient</th><th class="col-opt">Examens</th>'
    + '<th class="n col-opt">Montant</th><th>Paiement</th><th class="col-opt">Résultat</th></tr></thead><tbody>' + corps + '</tbody></table>'
    + script,
    _STYLE_DOC_ARCHIVE.replace('A4 landscape', 'A4'));
}

// ── Registre du mois ──────────────────────────────────────────────
function _registreHTML(mois, lignes, maintenant) {
  const parJour = new Map();
  lignes.forEach(l => { if (!parJour.has(l.jour)) parJour.set(l.jour, []); parJour.get(l.jour).push(l); });
  const tableau = ls => '<div class="defile"><table class="reg"><colgroup><col style="width:10%"><col style="width:19%">'
    + '<col style="width:12%"><col style="width:12%"><col style="width:33%"><col style="width:6%"><col style="width:8%"></colgroup>'
    + '<thead><tr><th>N°</th><th>Patient</th><th>Prescripteur</th><th>Examens</th>'
    + '<th>Résultat</th><th class="n">Prix</th><th>Paiement</th></tr></thead><tbody>'
    + (ls.length ? ls.map(l =>
        '<tr' + (l.masque ? ' class="masque"' : '') + '>'
        + '<td style="white-space:nowrap">' + esc(l.dossier) + '<div class="muet">' + esc(l.heure) + '</div></td>'
        + '<td><strong>' + esc(l.nom) + '</strong>' + (l.externe ? ' <span class="badge">EXTERNE</span>' : '')
        + (l.masque ? ' <span class="badge">MASQUÉ</span>' : '')
        + (l.meta ? '<div class="muet">' + esc(l.meta) + '</div>' : '') + '</td>'
        + '<td>' + esc(l.presc) + '</td><td>' + esc(l.examens) + '</td>'
        + '<td>' + (l.rendu ? esc(l.synthese) : '<em>en attente</em>') + '</td>'
        + '<td class="n">' + _f(l.montant) + '</td>'
        + '<td>' + (l.paye ? 'payé' + (l.encaissePar ? '<div class="muet">' + esc(l.encaissePar) + '</div>' : '') : '<strong>non payé</strong>')
        + '</td></tr>').join('')
      : '<tr><td colspan="7" style="text-align:center;font-style:italic">Aucun dossier.</td></tr>')
    + '</tbody></table></div>';
  let corps = '';
  _joursDuMois(mois).forEach(jour => {
    const ls = parJour.get(jour) || [];
    if (!ls.length) return;
    const perm = ls.filter(l => l.poste === 'Permanence'), garde = ls.filter(l => l.poste !== 'Permanence');
    const recette = ls.filter(l => l.paye && !l.masque).reduce((t, l) => t + l.montant, 0);
    corps += '<h2>' + esc(_regJourLong(jour, true)) + (ls[0].verrouille ? ' <span class="badge">JOURNÉE VERROUILLÉE</span>' : '') + '</h2>'
      + '<div class="muet">' + ls.length + ' dossier(s) · ' + ls.filter(l => l.rendu).length + ' résultat(s) rendu(s) · encaissé : '
      + _F(recette) + '</div>'
      + (perm.length ? '<h3>☀️ ' + esc(_regLibellePoste('Permanence', jour, false)) + ' (8h00 – 16h30)</h3>' + tableau(perm) : '')
      + (garde.length ? '<h3>🌙 ' + esc(_regLibellePoste('Garde', jour, false)) + ' (16h30 – 8h00)</h3>' + tableau(garde) : '');
  });
  if (!corps) corps = '<p style="text-align:center;font-style:italic">Aucun dossier ce mois.</p>';
  const masques = lignes.filter(l => l.masque).length;
  return _pageAutonome('Registre — ' + _libelleMois(mois),
    _enteteDoc('REGISTRE DU MOIS', mois, maintenant)
    + '<div class="cle"><div>Dossiers<b>' + lignes.length + '</b></div>'
    + '<div>Résultats rendus<b>' + lignes.filter(l => l.rendu).length + '</b></div>'
    + '<div>Payés<b>' + lignes.filter(l => l.paye).length + '</b></div>'
    + '<div>Non payés<b>' + lignes.filter(l => !l.paye).length + '</b></div>'
    + '<div>Masqués<b>' + masques + '</b><span class="muet">lignes grisées, hors recette</span></div></div>'
    + corps, _STYLE_DOC_ARCHIVE);
}

// ── Caisse du mois (mêmes règles que la clôture de caisse) ────────
function calculerCaisseMois(mois) {
  const jours = _joursDuMois(mois).map(j => ({ jour: j, c: calculerCloture(j),
    verrouille: (typeof jourVerrouille === 'function') && jourVerrouille(j) }));
  const T = { recette: 0, dossiers: 0, regularise: 0, impayes: [], totalImpaye: 0, monnaieDue: [], totalMonnaieDue: 0,
              masques: 0, totalMasque: 0, bpnInternes: 0, totalBpnInternes: 0,
              parAgent: {}, parType: {}, parPoste: { Permanence: { nb: 0, total: 0 }, Garde: { nb: 0, total: 0 } } };
  const cumuler = (dest, src, champs) => Object.entries(src || {}).forEach(([k, v]) => {
    if (!dest[k]) dest[k] = {}; champs.forEach(c => { dest[k][c] = (dest[k][c] || 0) + (v[c] || 0); });
  });
  jours.forEach(({ jour, c }) => {
    T.recette += c.total; T.dossiers += c.dossiers; T.regularise += c.totalRegularise;
    c.impayes.forEach(x => T.impayes.push({ jour, ...x })); T.totalImpaye += c.totalImpaye;
    c.monnaieDue.forEach(x => T.monnaieDue.push({ jour, ...x })); T.totalMonnaieDue += c.totalMonnaieDue;
    T.masques += c.verrouilles; T.totalMasque += c.totalVerrouille;
    T.bpnInternes += c.cahierJaune; T.totalBpnInternes += c.totalCahierJaune;
    cumuler(T.parAgent, c.parAgent, ['nb', 'total', 'regularisations']);
    cumuler(T.parType, c.parType, ['nb', 'total']);
    cumuler(T.parPoste, c.parPoste, ['nb', 'total']);
  });
  return { jours, T };
}

/** Réductions / suppléments du mois — même règle que la carte « Réductions du mois ». */
function _reductionsMois(mois) {
  return (_dbCache || []).filter(r => {
    if (!r || r.deletedAt || r._hardDeleted || r.restrictedBy) return false;
    const p = r.patient || {};
    if (!(Number(p.remise_montant) || 0)) return false;
    return String(p.remise_le || p.date || (r.savedAt || '').slice(0, 10) || '').slice(0, 7) === mois;
  }).map(r => {
    const p = r.patient || {};
    return { jour: p.remise_le || p.date || '', dossier: p.dossier || '—', nom: p.nom || '—',
             montant: Number(p.remise_montant) || 0, demandeePar: p.remise_demandee_par || '',
             saisiePar: p.remise_par || r.createdBy || '' };
  }).sort((a, b) => String(a.jour).localeCompare(String(b.jour)));
}

/** Prescripteurs et ristournes du mois — même calcul que l'écran Statistiques. */
function _ristournesMois(mois) {
  const jours = _joursDuMois(mois);
  const db = (typeof filterByDateRange === 'function')
    ? filterByDateRange(getCalcDB(), jours[0], jours[jours.length - 1])
    : getCalcDB().filter(r => String(_recDate(r)).slice(0, 7) === mois);
  const presc = (typeof _prescripteurs !== 'undefined' && Array.isArray(_prescripteurs)) ? _prescripteurs : [];
  const estBpnR = r => r.est_bpn
    || (typeof getRecordTypes === 'function' && getRecordTypes(r).includes('Bilan prénatal'))
    || Object.values((r.resultats && r.resultats._examens_coches) || {}).flat().includes('Bilan prénatal complet (forfait)');
  return presc.map(p => {
    const fiches = db.filter(r => Number(r.prescripteur_id) === Number(p.id));
    const bpn = fiches.filter(estBpnR), extra = fiches.filter(r => !estBpnR(r));
    const montantExtra = extra.reduce((s, r) => s + (Number(r.montant) || 0), 0);
    return { nom: p.nom || '—', structure: p.structure || '', taux: Number(p.taux_ristourne) || 0,
             bpn: bpn.length, extra: extra.length, montantExtra,
             montantTotal: fiches.reduce((s, r) => s + (Number(r.montant) || 0), 0),
             ristourne: Math.round(montantExtra * (Number(p.taux_ristourne) || 0) / 100) };
  }).filter(x => x.bpn + x.extra > 0).sort((a, b) => b.montantTotal - a.montantTotal);
}

function _caisseHTML(mois, caisse, lignes, reductions, ristournes, maintenant) {
  const { jours, T } = caisse;
  const tri = obj => Object.entries(obj).sort((a, b) => (b[1].total - a[1].total) || (b[1].nb - a[1].nb));
  const tableSimple = (entetes, rangs) => '<table><thead><tr>' + entetes.map(e => '<th' + (e[1] ? ' class="n"' : '') + '>' + e[0] + '</th>').join('')
    + '</tr></thead><tbody>' + (rangs.length ? rangs.join('') : '<tr><td colspan="' + entetes.length + '" style="font-style:italic">Aucun</td></tr>') + '</tbody></table>';
  const totRemise = reductions.filter(x => x.montant < 0).reduce((t, x) => t - x.montant, 0);
  const totSupp = reductions.filter(x => x.montant > 0).reduce((t, x) => t + x.montant, 0);
  const totRistournes = ristournes.reduce((t, x) => t + x.ristourne, 0);
  const joursVerr = jours.filter(j => j.verrouille).length;
  const parService = {};
  lignes.forEach(l => { const s = l.service || 'Non précisé'; parService[s] = (parService[s] || 0) + 1; });

  const html =
    _enteteDoc('CAISSE ET STATISTIQUES', mois, maintenant)
    + '<div style="margin:12px 0;text-align:center;border:2px solid #333;padding:8px">'
    + '<div class="muet" style="letter-spacing:1px">RECETTE DU MOIS</div>'
    + '<div style="font-size:20pt;font-weight:900">' + _f(T.recette) + ' FCFA</div>'
    + '<div class="muet">' + T.dossiers + ' dossier(s) encaissé(s)'
    + (T.regularise ? ' · dont ' + _F(T.regularise) + ' de régularisation (encaissement rétroactif)' : '') + '</div></div>'
    + '<div class="cle">'
    + '<div>Dossiers du mois<b>' + lignes.length + '</b></div>'
    + '<div>Non encaissés<b>' + T.impayes.length + '</b>' + _F(T.totalImpaye) + '</div>'
    + '<div>Monnaie non rendue<b>' + T.monnaieDue.length + '</b>' + _F(T.totalMonnaieDue) + '</div>'
    + '<div>Masqués (hors recette)<b>' + T.masques + '</b>' + _F(T.totalMasque) + '</div>'
    + '<div>Réductions<b>− ' + _F(totRemise) + '</b>' + reductions.filter(x => x.montant < 0).length + ' dossier(s)</div>'
    + '<div>Suppléments<b>+ ' + _F(totSupp) + '</b>' + reductions.filter(x => x.montant > 0).length + ' dossier(s)</div>'
    + '<div>Ristournes dues<b>' + _F(totRistournes) + '</b></div>'
    + '<div>BPN internes<b>' + T.bpnInternes + '</b>' + _F(T.totalBpnInternes) + ' (cahier jaune)</div>'
    + '<div>Journées verrouillées<b>' + joursVerr + ' / ' + jours.length + '</b></div>'
    + '</div>'
    + '<p class="muet">Mêmes règles que la clôture de caisse : une journée = permanence (8h00–16h30) + garde '
    + '(16h30 → 8h00 le lendemain) ; les dossiers masqués et supprimés sont hors recette ; une régularisation '
    + 'n\'est pas une entrée d\'argent du jour. Ristournes et prescripteurs : mêmes calculs que l\'écran Statistiques '
    + '(date de prélèvement).</p>'

    + '<h2>1. Clôture jour par jour</h2><p class="muet">Journées sans aucun dossier non listées.</p>'
    + tableSimple([['Journée'], ['Verrouillée'], ['Encaissés', 1], ['☀️ Permanence', 1], ['🌙 Garde', 1], ['Recette', 1],
                   ['Non encaissés', 1], ['Masqués', 1]],
      jours.filter(j => j.c.dossiers || j.c.impayes.length || j.c.verrouilles).map(({ jour, c, verrouille }) =>
        '<tr><td>' + esc(_regJourLong(jour, false)) + '</td><td>' + (verrouille ? 'oui' : '<strong>non</strong>') + '</td>'
        + '<td class="n">' + c.dossiers + '</td><td class="n">' + _f(c.parPoste.Permanence.total) + '</td>'
        + '<td class="n">' + _f(c.parPoste.Garde.total) + '</td><td class="n"><strong>' + _f(c.total) + '</strong></td>'
        + '<td class="n">' + (c.impayes.length ? c.impayes.length + ' · ' + _f(c.totalImpaye) : '0') + '</td>'
        + '<td class="n">' + (c.verrouilles ? c.verrouilles + ' · ' + _f(c.totalVerrouille) : '0') + '</td></tr>')
      .concat(['<tr class="total"><td colspan="2">TOTAL DU MOIS</td><td class="n">' + T.dossiers + '</td>'
        + '<td class="n">' + _f(T.parPoste.Permanence.total) + '</td><td class="n">' + _f(T.parPoste.Garde.total) + '</td>'
        + '<td class="n">' + _f(T.recette) + '</td><td class="n">' + T.impayes.length + ' · ' + _f(T.totalImpaye) + '</td>'
        + '<td class="n">' + T.masques + ' · ' + _f(T.totalMasque) + '</td></tr>']))

    + '<h2>2. Encaissements par agent</h2>'
    + tableSimple([['Agent'], ['Dossiers', 1], ['Encaissé', 1], ['Régularisations', 1]],
      tri(T.parAgent).map(([k, v]) => '<tr><td>' + esc(k) + '</td><td class="n">' + v.nb + '</td><td class="n">'
        + _F(v.total) + '</td><td class="n">' + (v.regularisations || 0) + '</td></tr>'))

    + '<h2>3. Par prestation (dossiers encaissés)</h2>'
    + tableSimple([['Prestation'], ['Nombre', 1], ['Montant', 1]],
      tri(T.parType).map(([k, v]) => '<tr><td>' + esc(k) + '</td><td class="n">' + v.nb + '</td><td class="n">' + _F(v.total) + '</td></tr>'))
    + '<p class="muet">Le montant d\'un dossier à plusieurs analyses est compté sur sa première prestation (comme à la clôture).</p>'

    + '<h2>4. Prescripteurs et ristournes</h2>'
    + tableSimple([['Prescripteur'], ['Structure'], ['BPN', 1], ['Autres dossiers', 1], ['Montant hors BPN', 1], ['Taux', 1],
                   ['Ristourne due', 1], ['Montant total', 1]],
      ristournes.map(x => '<tr><td>' + esc(x.nom) + '</td><td>' + esc(x.structure) + '</td><td class="n">' + x.bpn + '</td>'
        + '<td class="n">' + x.extra + '</td><td class="n">' + _F(x.montantExtra) + '</td><td class="n">' + x.taux + ' %</td>'
        + '<td class="n"><strong>' + _F(x.ristourne) + '</strong></td><td class="n">' + _F(x.montantTotal) + '</td></tr>')
      .concat(ristournes.length ? ['<tr class="total"><td colspan="6">TOTAL RISTOURNES DUES</td><td class="n">'
        + _F(totRistournes) + '</td><td></td></tr>'] : []))

    + '<h2>5. Réductions et suppléments accordés</h2>'
    + tableSimple([['Date'], ['N° dossier'], ['Patient'], ['Montant', 1], ['Demandé par'], ['Saisi par']],
      reductions.map(x => '<tr><td>' + esc(x.jour) + '</td><td>' + esc(x.dossier) + '</td><td>' + esc(x.nom) + '</td>'
        + '<td class="n">' + (x.montant < 0 ? '− ' + _F(-x.montant) : '+ ' + _F(x.montant)) + '</td>'
        + '<td>' + esc(x.demandeePar) + '</td><td>' + esc(x.saisiePar) + '</td></tr>'))

    + '<h2>6. Dossiers non encaissés</h2>'
    + tableSimple([['Journée'], ['N° dossier'], ['Patient'], ['Montant', 1]],
      T.impayes.map(x => '<tr><td>' + esc(x.jour) + '</td><td>' + esc(x.dossier) + '</td><td>' + esc(x.nom)
        + '</td><td class="n">' + _F(x.montant) + '</td></tr>'))

    + '<h2>7. Monnaie promise non rendue</h2>'
    + tableSimple([['Journée'], ['N° dossier'], ['Patient'], ['Montant', 1]],
      T.monnaieDue.map(x => '<tr><td>' + esc(x.jour) + '</td><td>' + esc(x.dossier) + '</td><td>' + esc(x.nom)
        + '</td><td class="n">' + _F(x.montant) + '</td></tr>'))

    + '<h2>8. Dossiers masqués (hors recette)</h2>'
    + tableSimple([['Journée'], ['N° dossier'], ['Patient'], ['Examens'], ['Montant', 1], ['Paiement'], ['Masqué par']],
      lignes.filter(l => l.masque).map(l => '<tr><td>' + esc(l.jour) + '</td><td>' + esc(l.dossier) + '</td><td>' + esc(l.nom)
        + '</td><td>' + esc(l.examens) + '</td><td class="n">' + _F(l.montant) + '</td><td>' + (l.paye ? 'payé' : 'non payé')
        + '</td><td>' + esc(l.masquePar) + '</td></tr>'))

    + '<h2>9. Activité</h2>'
    + tableSimple([['Service'], ['Dossiers', 1]],
      Object.entries(parService).sort((a, b) => b[1] - a[1]).map(([s, n]) => '<tr><td>' + esc(s) + '</td><td class="n">' + n + '</td></tr>'))
    + '<p class="muet">' + lignes.filter(l => l.rendu).length + ' résultat(s) rendu(s) sur ' + lignes.length + ' dossier(s) ; '
    + lignes.filter(l => l.externe).length + ' dossier(s) de prescripteurs externes.</p>';
  return _pageAutonome('Caisse — ' + _libelleMois(mois), html, _STYLE_DOC_ARCHIVE);
}

// ── Tableur (mêmes chiffres) ──────────────────────────────────────
async function _classeurArchive(mois, caisse, lignes, reductions, ristournes) {
  if (typeof ExcelJS === 'undefined') return null;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'LaboSaisie'; wb.title = 'Registre et caisse — ' + _libelleMois(mois);
  const feuille = (nom, colonnes, rangs) => {
    const ws = wb.addWorksheet(nom, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = colonnes.map(([header, key, width]) => ({ header, key, width: width || 14 }));
    rangs.forEach(r => ws.addRow(r));
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEEEEE' } };
    if (rangs.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: colonnes.length } };
    return ws;
  };
  feuille('Registre', [
    ['Journée', 'jour', 11], ['Heure', 'heure', 7], ['Poste', 'poste', 11], ['N° dossier', 'dossier', 12],
    ['Patient', 'nom', 28], ['Sexe', 'sexe', 6], ['Âge', 'age', 8], ['Service', 'service', 14],
    ['Prescripteur', 'presc', 22], ['Externe', 'externe', 8], ['Examens', 'examens', 30], ['Résultats', 'synthese', 70],
    ['Montant', 'montant', 10], ['Paiement', 'paiement', 10], ['Encaissé par', 'encaissePar', 12],
    ['Encaissé le', 'encaisseLe', 17], ['Régularisation', 'regul', 8], ['Réduction / supplément', 'remise', 12],
    ['Masqué', 'masque', 8], ['Masqué par', 'masquePar', 12], ['Saisi par', 'auteur', 12],
    ['Journée verrouillée', 'verr', 10], ['Compte rendu', 'fichier', 40],
  ], lignes.map(l => ({ ...l, externe: l.externe ? 'oui' : '', paiement: l.paye ? 'payé' : 'non payé',
                        regul: l.regularisation ? 'oui' : '', remise: l.remise || '', masque: l.masque ? 'oui' : '',
                        verr: l.verrouille ? 'oui' : '', synthese: l.rendu ? l.synthese : 'en attente' })));
  const { jours, T } = caisse;
  feuille('Clôtures par jour', [
    ['Journée', 'jour', 11], ['Verrouillée', 'verr', 10], ['Encaissés', 'dossiers', 10], ['Permanence', 'perm', 12],
    ['Garde', 'garde', 12], ['Recette', 'total', 12], ['Régularisations', 'regul', 13], ['Non encaissés', 'nbImp', 12],
    ['Montant non encaissé', 'imp', 14], ['Masqués', 'nbMasq', 9], ['Montant masqué', 'masq', 13],
    ['Monnaie non rendue', 'monnaie', 13], ['BPN internes', 'bpn', 11],
  ], jours.map(({ jour, c, verrouille }) => ({ jour, verr: verrouille ? 'oui' : 'non', dossiers: c.dossiers,
    perm: c.parPoste.Permanence.total, garde: c.parPoste.Garde.total, total: c.total, regul: c.totalRegularise,
    nbImp: c.impayes.length, imp: c.totalImpaye, nbMasq: c.verrouilles, masq: c.totalVerrouille,
    monnaie: c.totalMonnaieDue, bpn: c.cahierJaune }))
    .concat([{ jour: 'TOTAL', dossiers: T.dossiers, perm: T.parPoste.Permanence.total, garde: T.parPoste.Garde.total,
               total: T.recette, regul: T.regularise, nbImp: T.impayes.length, imp: T.totalImpaye, nbMasq: T.masques,
               masq: T.totalMasque, monnaie: T.totalMonnaieDue, bpn: T.bpnInternes }]));
  feuille('Par agent', [['Agent', 'k', 18], ['Dossiers', 'nb', 10], ['Encaissé', 'total', 12], ['Régularisations', 'regularisations', 14]],
    Object.entries(T.parAgent).map(([k, v]) => ({ k, ...v })));
  feuille('Par prestation', [['Prestation', 'k', 24], ['Nombre', 'nb', 10], ['Montant', 'total', 12]],
    Object.entries(T.parType).map(([k, v]) => ({ k, ...v })));
  feuille('Prescripteurs et ristournes', [['Prescripteur', 'nom', 26], ['Structure', 'structure', 20], ['BPN', 'bpn', 7],
    ['Autres dossiers', 'extra', 12], ['Montant hors BPN', 'montantExtra', 14], ['Taux %', 'taux', 8],
    ['Ristourne due', 'ristourne', 13], ['Montant total', 'montantTotal', 13]], ristournes);
  feuille('Réductions', [['Date', 'jour', 11], ['N° dossier', 'dossier', 12], ['Patient', 'nom', 28], ['Montant', 'montant', 11],
    ['Demandé par', 'demandeePar', 16], ['Saisi par', 'saisiePar', 12]], reductions);
  feuille('Non encaissés', [['Journée', 'jour', 11], ['N° dossier', 'dossier', 12], ['Patient', 'nom', 28], ['Montant', 'montant', 11]],
    T.impayes);
  feuille('Monnaie non rendue', [['Journée', 'jour', 11], ['N° dossier', 'dossier', 12], ['Patient', 'nom', 28], ['Montant', 'montant', 11]],
    T.monnaieDue);
  return wb.xlsx.writeBuffer();
}

function _lisezMoi(mois, info, maintenant) {
  const L = [
    'ARCHIVE DU MOIS — ' + _libelleMois(mois).toUpperCase(),
    CENTRE + ' — LaboSaisie',
    'Éditée le ' + _horodatageLisible(maintenant) + ' par ' + ((_currentUser && _currentUser.username) || '?'),
    '',
    'Cette archive se LIT : aucune application n\'est nécessaire pour l\'ouvrir.',
    'Ce n\'est PAS une sauvegarde à restaurer : la restauration utilise le fichier',
    '« labosaisie-sauvegarde-….json » (bouton 💾 Sauvegarder maintenant).',
    '',
    'CONTENU',
    '  0_Sommaire.html                 tous les dossiers du mois, avec recherche',
    '  1_Registre_du_mois.html         registre jour par jour (permanence / garde)',
    '  2_Caisse_et_statistiques.html   clôtures, agents, prestations, prescripteurs,',
    '                                  ristournes, réductions, impayés, masqués',
    '  3_Registre_et_caisse.xlsx       les mêmes chiffres, en tableur' + (info.excel ? '' : ' (NON GÉNÉRÉ : tableur indisponible)'),
    '  4_Rapport_activite.pdf          rapport d\'activité mensuel' + (info.rapport ? '' : ' (NON GÉNÉRÉ : PDF indisponible)'),
    '  Comptes-rendus/                 un compte rendu par dossier (' + info.nbComptesRendus + ' fichiers)',
    '',
    'CHIFFRES',
    '  Dossiers du mois : ' + info.nbDossiers,
    '  Dossiers masqués : ' + info.nbMasques
      + (info.masquesInclus ? '' : '  — ATTENTION : session ordinaire, les dossiers masqués'
         + ' ne sont PAS dans cette archive. Reconnectez-vous avec le second mot de passe pour les inclure.'),
    '  Recette encaissée : ' + _f(info.recette) + ' FCFA',
    '',
    'OUVRIR UN COMPTE RENDU',
    '  Ouvrez 0_Sommaire.html et cliquez sur le nom du patient, ou ouvrez',
    '  directement le fichier dans le dossier Comptes-rendus (nom = journée, n° de',
    '  dossier, nom du patient). Pour l\'imprimer ou en faire un PDF : menu du',
    '  navigateur › Imprimer. La mise en page est celle de l\'application.',
    '',
    'Le mois couvre les journées de service du 1er au dernier jour : la garde du',
    'dernier jour (jusqu\'à 8h le lendemain) en fait partie, comme pour la clôture.',
    'Les dossiers supprimés (corbeille) n\'y figurent pas.',
    '',
    'Données médicales nominatives : conservez ce fichier en lieu sûr.',
  ];
  return L.join('\r\n') + '\r\n';
}

/** Petit résumé du mois (quelques chiffres), pour la liste des archives et le bandeau des Statistiques. */
function _resumeChiffres(mois, caisse, reductions, ristournes, info) {
  const T = caisse.T;
  const neg = reductions.filter(x => x.montant < 0), pos = reductions.filter(x => x.montant > 0);
  const somme = (l, k) => l.reduce((s, x) => s + (Number(x[k]) || 0), 0);
  return {
    mois, dossiers: info.nbDossiers, masques: info.nbMasques,
    recette: T.recette, regularise: T.regularise,
    impayes: T.impayes.length, totalImpaye: T.totalImpaye,
    monnaieDue: T.totalMonnaieDue,
    totalMasque: T.totalMasque,
    bpnInternes: T.bpnInternes, totalBpnInternes: T.totalBpnInternes,
    nbReductions: neg.length, reductions: -somme(neg, 'montant'),
    nbSupplements: pos.length, supplements: somme(pos, 'montant'),
    ristournes: somme(ristournes, 'ristourne'),
    permanence: T.parPoste.Permanence, garde: T.parPoste.Garde,
  };
}

// ── Chiffres par portée (v13.278) ─────────────────────────────────
//   Les chiffres d'un mois supprimé ne se montrent pas à tout le monde :
//     • administrateur par la seconde porte : tout (page complète, le visible, chaque compte) ;
//     • administrateur sans la seconde porte et observateur : le VISIBLE seulement
//       (ni dossiers masqués, ni comptes cachés au responsable) ;
//     • agents, caissier, responsable : RIEN — comme pour une journée verrouillée.
//   Le serveur ne renvoie que la part permise à chacun ; ici on prépare les parts.
/** Comptes cachés au responsable (même règle que le serveur : nadia, admin, hors_responsable, rôle admin). */
async function _comptesHorsResp() {
  const cache = new Set(['nadia', 'admin']);
  try {
    const { data, error } = await _sb.rpc('list_users_admin', { p_token: TK() });
    if (!error && Array.isArray(data)) data.forEach(u => { if (u && (u.hors_responsable || u.role === 'admin')) cache.add(String(u.username || '').toLowerCase()); });
  } catch (e) { /* repli : nadia et admin */ }
  return cache;
}
const _montantPartOf = x => Number(x) || 0;
function _chiffresVides() {
  return { dossiers: 0, net: 0, nbPayes: 0, encaisse: 0, impayes: { nb: 0, total: 0 }, bpn: { nb: 0, total: 0 },
           reductions: { nb: 0, total: 0 }, supplements: { nb: 0, total: 0 }, monnaieDue: 0,
           parPoste: { Permanence: { nb: 0, total: 0 }, Garde: { nb: 0, total: 0 } }, parType: {}, parJour: {}, examens: {} };
}
/** Tous les chiffres d'un ensemble de dossiers (calculés ici, jamais relus depuis l'écran). */
function _chiffresDe(recs) {
  const F = _chiffresVides();
  recs.forEach(r => {
    const p = r.patient || {};
    const net = _montantPartOf(r.montant);
    const paye = p.paiement_status === 'paye';
    F.dossiers++; F.net += net;
    if (r.est_bpn) { F.bpn.nb++; F.bpn.total += net; }
    else if (paye) { F.nbPayes++; F.encaisse += net; }
    else { F.impayes.nb++; F.impayes.total += net; }
    const rem = _montantPartOf(p.remise_montant);
    if (rem < 0) { F.reductions.nb++; F.reductions.total -= rem; }
    else if (rem > 0) { F.supplements.nb++; F.supplements.total += rem; }
    const info = p.paiement_infos || {};
    if (_montantPartOf(info.monnaie) > 0 && info.monnaie_remise === false) F.monnaieDue += _montantPartOf(info.monnaie);
    const poste = (typeof posteDossier === 'function') ? posteDossier(r) : '';
    if (F.parPoste[poste]) { F.parPoste[poste].nb++; F.parPoste[poste].total += net; }
    (typeof getRecordTypes === 'function' ? getRecordTypes(r) : []).forEach(t => {
      (F.parType[t] = F.parType[t] || { nb: 0 }).nb++;
    });
    const j = _jourServiceArchive(r);
    const J = F.parJour[j] = F.parJour[j] || { nb: 0, net: 0, encaisse: 0 };
    J.nb++; J.net += net; if (!r.est_bpn && paye) J.encaisse += net;
    Object.values((r.resultats && r.resultats._examens_coches) || {}).flat().forEach(l => {
      const k = String(l); F.examens[k] = (F.examens[k] || 0) + 1;
    });
  });
  return F;
}
/** { visible, comptes:{ compte → chiffres + encaissements faits par ce compte } } */
function _chiffresParPortee(recs, horsResp) {
  const nom = u => String(u || '?').toLowerCase();
  const visibles = recs.filter(r => !r.restrictedBy && !horsResp.has(nom(r.createdBy)));
  const parCompte = {};
  recs.forEach(r => { (parCompte[nom(r.createdBy)] = parCompte[nom(r.createdBy)] || []).push(r); });
  const comptes = {};
  Object.entries(parCompte).forEach(([u, l]) => { comptes[u] = _chiffresDe(l); });
  // Encaissements faits par chaque compte (sur n'importe quel dossier du mois).
  recs.forEach(r => {
    const p = r.patient || {}, info = p.paiement_infos || {};
    if (p.paiement_status !== 'paye' || !info.agent || r.est_bpn) return;
    const u = nom(info.agent);
    const C = comptes[u] = comptes[u] || _chiffresVides();
    const E = C.encaissePar = C.encaissePar || { nb: 0, total: 0 };
    E.nb++; E.total += _montantPartOf(r.montant);
  });
  return { version: 1, visible: _chiffresDe(visibles), comptes };
}
/** Un bloc de chiffres en HTML (tableaux simples, lisibles sur téléphone). */
function _blocChiffresHTML(F, titre) {
  if (!F) return '<p style="color:var(--text-muted)">Aucun chiffre pour ce mois (archive faite avant la séparation par rôle : la refaire).</p>';
  const L = (a, b) => '<tr><td>' + esc(a) + '</td><td style="text-align:right;font-weight:700">' + b + '</td></tr>';
  const T = (titreT, lignes) => '<h4 style="margin:14px 0 4px">' + esc(titreT) + '</h4><table style="width:100%;border-collapse:collapse;font-size:12.5px"><tbody>' + lignes + '</tbody></table>';
  const parJour = Object.entries(F.parJour || {}).sort((a, b) => a[0].localeCompare(b[0]))
    .map(([j, x]) => '<tr><td>' + esc(j.split('-').reverse().join('/')) + '</td><td style="text-align:right">' + x.nb + '</td><td style="text-align:right">' + _f(x.net) + '</td><td style="text-align:right">' + _f(x.encaisse) + '</td></tr>').join('');
  const examens = Object.entries(F.examens || {}).sort((a, b) => b[1] - a[1]).slice(0, 25)
    .map(([k, n]) => L(k, n)).join('');
  const types = Object.entries(F.parType || {}).map(([k, x]) => L(k, x.nb)).join('');
  return '<div>' + (titre ? '<h3 style="margin:0 0 6px">' + esc(titre) + '</h3>' : '')
    + T('Résumé', L('Dossiers', F.dossiers) + L('Montant des dossiers', _F(F.net))
        + L('Encaissé (' + F.nbPayes + ' dossiers payés)', _F(F.encaisse))
        + L('Non encaissés (' + F.impayes.nb + ')', _F(F.impayes.total))
        + L('Bilans prénatals (' + F.bpn.nb + ')', _F(F.bpn.total))
        + L('Réductions (' + F.reductions.nb + ')', _F(F.reductions.total))
        + L('Suppléments (' + F.supplements.nb + ')', _F(F.supplements.total))
        + L('Monnaie non rendue', _F(F.monnaieDue))
        + (F.encaissePar ? L('Encaissements faits par ce compte (' + F.encaissePar.nb + ')', _F(F.encaissePar.total)) : ''))
    + T('Permanence / garde', L('Permanence (' + F.parPoste.Permanence.nb + ')', _F(F.parPoste.Permanence.total)) + L('Garde (' + F.parPoste.Garde.nb + ')', _F(F.parPoste.Garde.total)))
    + (types ? T('Analyses', types) : '')
    + (parJour ? '<h4 style="margin:14px 0 4px">Jour par jour</h4><table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr><th style="text-align:left">Jour</th><th style="text-align:right">Dossiers</th><th style="text-align:right">Montant</th><th style="text-align:right">Encaissé</th></tr></thead><tbody>' + parJour + '</tbody></table>' : '')
    + (examens ? T('Examens les plus demandés', examens) : '') + '</div>';
}

// ── Construction complète ─────────────────────────────────────────
/**
 * Construit l'archive du mois et renvoie { blob, nom, info }.
 * `avance(message)` reçoit l'avancement (affiché à l'écran).
 */
async function construireArchiveMois(mois, avance) {
  const dire = m => { if (avance) avance(m); };
  const maintenant = new Date();
  dire('Mise à jour des dossiers…');
  if (typeof refreshDB === 'function') await refreshDB(true);
  if (typeof chargerClotures === 'function') { try { await chargerClotures(); } catch (e) {} }
  if (typeof loadPrescripteurs === 'function') { try { await loadPrescripteurs(); } catch (e) {} }

  const recs = dossiersDuMois(mois);
  const echecs = await _chargerDetailsArchive(recs, (n, t) => dire('Lecture des résultats… ' + n + ' / ' + t));
  if (echecs.length) {
    throw new Error(echecs.length + ' dossier(s) n\'ont pas pu être lus en entier (connexion ?). '
      + 'Archive annulée pour ne pas produire de comptes rendus incomplets : réessayez.');
  }

  const coffre = (typeof etatCoffre === 'function') ? await etatCoffre() : null;
  const info = {
    mois, nbDossiers: recs.length, nbMasques: recs.filter(r => r.restrictedBy).length,
    // Masqués présents si aucun second mot de passe n'existe, ou si l'on est entré par lui.
    masquesInclus: !coffre || !coffre.configure || !!coffre.ouvert,
  };

  const dossierRacine = 'Archive_' + mois + '_' + _nomFichierSur(_libelleMois(mois)) + '/';
  const fichiers = [];
  const lignes = [];
  const pris = new Set();
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    const p = r.patient || {};
    let base = 'Comptes-rendus/' + _jourServiceArchive(r) + '_' + _nomFichierSur(p.dossier || p.ancien_dossier || ('id' + r.id))
      + '_' + _nomFichierSur(p.nom) + (r.restrictedBy ? '_MASQUE' : '');
    if (pris.has(base)) base += '_' + r.id;
    pris.add(base);
    const chemin = base + '.html';
    if (i % 10 === 0) dire('Comptes rendus… ' + (i + 1) + ' / ' + recs.length);
    fichiers.push({ nom: dossierRacine + chemin, contenu: await _compteRenduArchive(r, mois, !!r.restrictedBy) });
    lignes.push(_ligneArchive(r, chemin));
  }
  info.nbComptesRendus = recs.length;

  dire('Registre et caisse…');
  const caisse = calculerCaisseMois(mois);
  info.recette = caisse.T.recette;
  const reductions = _reductionsMois(mois);
  const ristournes = _ristournesMois(mois);
  const pageCaisse = _caisseHTML(mois, caisse, lignes, reductions, ristournes, maintenant);
  // ✅ v13.276 — Les chiffres du mois, gardés sur le serveur avec le ZIP : on les
  //   ouvre quand on va dans un mois supprimé de l'application.
  const horsResp = await _comptesHorsResp();
  info.chiffres = { resume: _resumeChiffres(mois, caisse, reductions, ristournes, info), page: pageCaisse,
                    portee: _chiffresParPortee(recs, horsResp) };
  const debut = [
    { nom: dossierRacine + '0_Sommaire.html', contenu: _sommaireHTML(mois, lignes, info, maintenant) },
    { nom: dossierRacine + '1_Registre_du_mois.html', contenu: _registreHTML(mois, lignes, maintenant) },
    { nom: dossierRacine + '2_Caisse_et_statistiques.html', contenu: pageCaisse },
  ];
  let excel = null;
  try { excel = await _classeurArchive(mois, caisse, lignes, reductions, ristournes); } catch (e) { console.error('archive excel', e); }
  info.excel = !!excel;
  if (excel) debut.push({ nom: dossierRacine + '3_Registre_et_caisse.xlsx', contenu: excel });
  let rapport = null;
  try {
    if (typeof construireRapportMensuel === 'function' && window.jspdf && window.jspdf.jsPDF) {
      const [a, m] = mois.split('-').map(Number);
      rapport = (await construireRapportMensuel(m, a)).output('arraybuffer');
    }
  } catch (e) { console.error('archive rapport', e); }
  info.rapport = !!rapport;
  if (rapport) debut.push({ nom: dossierRacine + '4_Rapport_activite.pdf', contenu: rapport });
  debut.unshift({ nom: dossierRacine + 'LISEZ-MOI.txt', contenu: _lisezMoi(mois, info, maintenant) });

  dire('Compression…');
  const blob = await creerZip(debut.concat(fichiers), maintenant);
  return { blob, nom: 'LaboSaisie_Archive_' + mois + '_' + _nomFichierSur(MOIS_FR[Number(mois.slice(5)) - 1]) + '.zip', info };
}

// ── Écran ─────────────────────────────────────────────────────────
function preparerCarteArchive() {
  const champ = document.getElementById('archive-mois');
  if (champ && !champ.value) champ.value = moisArchiveParDefaut();
  chargerEtatSuppression();
  chargerArchivesServeur(true);       // résumés seulement : relus à chaque ouverture de l'écran
}

async function telechargerArchiveMois(moisArg) {
  if (!isAdmin()) { toast('Archive réservée aux administrateurs', 'err'); return; }
  if (!navigator.onLine) { toast('Archive impossible hors-ligne', 'err'); return; }
  const champ = document.getElementById('archive-mois');
  const mois = (typeof moisArg === 'string' && /^\d{4}-\d{2}$/.test(moisArg)) ? moisArg
    : ((champ && champ.value) || moisArchiveParDefaut());
  const etat = document.getElementById('archive-etat');
  const btn = document.getElementById('btn-archive');
  if (btn) btn.disabled = true;
  try {
    showLoading('Préparation de l\'archive de ' + _libelleMois(mois) + '…');
    const { blob, nom, info } = await construireArchiveMois(mois, m => showLoading('Archive de ' + _libelleMois(mois) + ' — ' + m));
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = nom;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    // ✅ v13.269 — Le serveur retient l'archive : condition pour supprimer le mois.
    // ✅ v13.270 — Un refus n'est plus avalé : l'archive est bonne, mais la
    //   suppression du mois resterait bloquée (« archive absente ») sans raison.
    let motifNote = null;
    try {
      const res = await _sb.rpc('noter_archive_mois', { p_token: TK(), p_mois: mois,
        p_nb_dossiers: info.nbDossiers, p_masques_inclus: !!info.masquesInclus });
      if (!res || res.error || res.data !== 'ok') motifNote = motifRefusServeur(res && res.error ? res.error : res && res.data);
    } catch (e) { motifNote = 'connexion perdue'; }
    // ✅ v13.276 — Le ZIP et les chiffres du mois restent aussi sur le serveur.
    let motifServeur = null;
    if (info.masquesInclus) {
      const env = await envoyerArchiveServeur(mois, blob, nom, info.chiffres, m => showLoading('Archive de ' + _libelleMois(mois) + ' — ' + m));
      if (!env.ok) motifServeur = env.motif;
    } else {
      motifServeur = 'session ordinaire : entrez par la seconde porte';
    }
    if (typeof chargerEtatSuppression === 'function') chargerEtatSuppression();
    if (typeof chargerArchivesServeur === 'function') chargerArchivesServeur(true);
    const taille = (blob.size / 1048576).toFixed(1).replace('.', ',') + ' Mo';
    const avert = (info.masquesInclus ? '' : ' — ⚠ dossiers masqués non inclus (session ordinaire)')
      + (motifNote ? ' — ⚠ archive non notée sur le serveur (' + motifNote + ') : la suppression du mois restera impossible' : '')
      + (motifServeur ? ' — ⚠ archive NON gardée sur le serveur (' + motifServeur + ') : la suppression du mois restera impossible' : '');
    if (etat) {
      etat.innerHTML = '<span style="color:#15803d;font-weight:700">✓ ' + esc(nom) + '</span> · '
        + info.nbDossiers + ' dossier(s), ' + taille
        + (avert ? '<span style="color:#b45309;font-weight:700">' + esc(avert) + '</span>' : '');
    }
    toast('📦 Archive de ' + _libelleMois(mois) + ' téléchargée' + (motifServeur ? '' : ' et gardée sur le serveur') + ' (' + info.nbDossiers + ' dossiers)' + avert, (info.masquesInclus && !motifNote && !motifServeur) ? 'ok' : 'err');
  } catch (e) {
    console.error('archive du mois :', e);
    if (etat) etat.innerHTML = '<span style="color:#b91c1c;font-weight:700">✗ ' + esc(e.message || String(e)) + '</span>';
    toast('Archive impossible : ' + (e.message || e), 'err');
  } finally {
    hideLoading();
    if (btn) btn.disabled = false;
  }
}

// ── Supprimer un mois archivé (v13.269) ───────────────────────────
const _MOTIFS_SUPPRESSION = {
  trop_recent: 'à garder : les 2 derniers mois restent dans l\'application',
  archive_absente: 'faire d\'abord l\'archive de ce mois',
  archive_sans_masques: 'archive faite sans les dossiers masqués : la refaire après être entré par la seconde porte',
  archive_perimee: 'modifié depuis l\'archive : refaire l\'archive',
  sauvegarde_requise: 'faire une sauvegarde 💾 après l\'archive',
  coffre_requis: 'se connecter avec le second mot de passe',
  vide: 'aucun dossier',
  mois_invalide: 'mois invalide',
  confirmation: 'confirmation incorrecte',
  forbidden: 'réservé à l\'administrateur',
  invalid_token: 'session expirée : reconnectez-vous',
  non_supprime: 'ce mois n\'est pas supprimé',
  instantane_absent: 'plus de copie de nuit de ce mois : annulation impossible',
  archive_serveur_absente: 'envoyer d\'abord l\'archive sur le serveur (refaire l\'archive)',
  chiffres_absents: 'chiffres du mois absents du serveur : refaire l\'archive',
  parties_invalides: 'morceau d\'archive invalide',
  partie_zero_absente: 'envoi interrompu : recommencer l\'archive',
  trop_gros: 'morceau d\'archive trop gros',
  donnees_vides: 'morceau d\'archive vide',
  chiffres_invalides: 'chiffres du mois invalides',
  absente: 'archive absente du serveur',
  incomplete: 'archive incomplète sur le serveur',
};
const _motifSuppression = c => _MOTIFS_SUPPRESSION[c] || String(c || 'refusé');
let _etatSuppression = null;

// ── Archives gardées sur le serveur (v13.276) ─────────────────────
//   Le ZIP part par morceaux de 512 Ko (texte base64) : une requête ordinaire,
//   reprise jusqu'à 3 fois en cas de coupure ; un REFUS du serveur n'est pas
//   rejoué. Rien n'est lu ici : ni à l'ouverture de l'écran, ni au démarrage.
const _PARTIE_OCTETS = 524288;
function _octetsEnBase64(u8) {
  let t = '';
  for (let i = 0; i < u8.length; i += 0x8000) t += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(t);
}
function _base64EnOctets(b64) {
  const t = atob(b64), u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return u;
}
async function _appelServeur(nom, params) {
  let rep = null;
  for (let essai = 0; essai < 3; essai++) {
    try { rep = await _sb.rpc(nom, params); } catch (e) { rep = { data: null, error: e }; }
    if (rep && !rep.error) break;            // réponse (acceptée OU refusée) : on ne rejoue pas
  }
  return rep || { data: null, error: { message: 'aucune réponse' } };
}
const _motifEnvoi = rep => {
  if (!rep) return 'aucune réponse du serveur';
  if (rep.error) {
    if (rep.error.code === 'PGRST202' || /envoyer_archive_serveur|enregistrer_chiffres_mois/.test(rep.error.message || ''))
      return 'fonction du serveur pas encore installée (script SQL v13.276)';
    return motifRefusServeur(rep.error);
  }
  return _MOTIFS_SUPPRESSION[rep.data] || motifRefusServeur(rep.data);
};

/** Envoie le ZIP (par morceaux) puis les chiffres du mois. { ok } ou { ok:false, motif }. */
async function envoyerArchiveServeur(mois, blob, nom, chiffres, avance) {
  try {
    const octets = new Uint8Array(await blob.arrayBuffer());
    const nb = Math.max(1, Math.ceil(octets.length / _PARTIE_OCTETS));
    for (let i = 0; i < nb; i++) {
      if (avance) avance('envoi sur le serveur… ' + (i + 1) + ' / ' + nb);
      const rep = await _appelServeur('envoyer_archive_serveur', {
        p_token: TK(), p_mois: mois, p_partie: i, p_nb_parties: nb, p_nom: nom, p_taille: octets.length,
        p_donnees: _octetsEnBase64(octets.subarray(i * _PARTIE_OCTETS, (i + 1) * _PARTIE_OCTETS)),
      });
      if (!rep || rep.error || rep.data !== 'ok') return { ok: false, motif: _motifEnvoi(rep) };
    }
    if (chiffres) {
      if (avance) avance('envoi des chiffres du mois…');
      const rep = await _appelServeur('enregistrer_chiffres_mois', {
        p_token: TK(), p_mois: mois, p_resume: chiffres.resume, p_page: chiffres.page, p_portee: chiffres.portee });
      if (!rep || rep.error || rep.data !== 'ok') return { ok: false, motif: _motifEnvoi(rep) };
      _moisAvecChiffres = null;            // la liste des mois à chiffres est à relire
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, motif: (e && e.message) || 'connexion perdue' };
  }
}

let _archivesServeur = null;          // résumés seulement : jamais le contenu
async function chargerArchivesServeur(forcer) {
  const zone = document.getElementById('archives-serveur-zone');
  if (!zone || typeof isAdmin !== 'function' || !isAdmin()) return;
  if (_archivesServeur && !forcer) { _dessinerArchivesServeur(); return; }
  zone.innerHTML = '<span style="color:var(--text-muted)">Chargement…</span>';
  let data = null, error = null;
  try { ({ data, error } = await _sb.rpc('liste_archives_serveur', { p_token: TK() })); } catch (e) { error = e; }
  if (error || !Array.isArray(data)) {
    const absente = error && (error.code === 'PGRST202' || /liste_archives_serveur/.test(error.message || ''));
    zone.innerHTML = '<span style="color:#92400e">' + (absente
      ? 'Fonction du serveur pas encore installée (script SQL v13.276).'
      : 'Liste indisponible : ' + esc((data && data.erreur) ? _motifSuppression(data.erreur) : ((error && error.message) || 'réponse inattendue'))) + '</span>';
    return;
  }
  _archivesServeur = data;
  _dessinerArchivesServeur();
}
function _dessinerArchivesServeur() {
  const zone = document.getElementById('archives-serveur-zone');
  if (!zone) return;
  const liste = _archivesServeur || [];
  if (!liste.length) { zone.innerHTML = '<div style="color:var(--text-muted)">Aucune archive gardée sur le serveur pour l\'instant.</div>'; return; }
  const date = d => d ? new Date(d).toLocaleDateString('fr-FR') : '';
  zone.innerHTML = liste.map(a => {
    const r = a.resume || {};
    const mo = (a.taille / 1048576).toFixed(1).replace('.', ',') + ' Mo';
    return '<div style="display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;padding:8px 2px;border-bottom:1px dotted var(--border)">'
      + '<div style="flex:1;min-width:190px"><strong>' + esc(_libelleMois(a.mois)) + '</strong> · ' + esc(mo)
      + (a.complete ? '' : ' <span style="color:#b91c1c;font-weight:700">incomplète</span>')
      + '<div style="font-size:11.5px;color:var(--text-muted)">envoyée le ' + esc(date(a.envoye_le)) + (a.envoye_par ? ' par ' + esc(a.envoye_par) : '') + '</div>'
      + (a.a_chiffres ? '<div style="font-size:12px;margin-top:2px">' + (r.dossiers != null ? r.dossiers + ' dossier(s) · ' : '')
          + 'recette ' + esc(_F(r.recette)) + '</div>' : '<div style="font-size:12px;color:#92400e">chiffres absents</div>')
      + '</div>'
      + (a.a_chiffres ? '<button class="btn btn-outline" style="font-size:12px;padding:6px 12px" onclick="voirChiffresMois(\'' + a.mois + '\')">📊 Chiffres</button>' : '')
      + (a.complete ? '<button class="btn btn-outline" style="font-size:12px;padding:6px 12px" onclick="telechargerArchiveServeur(\'' + a.mois + '\')">⬇️ Télécharger le ZIP</button>' : '')
      + '</div>';
  }).join('');
}

/** Télécharge le ZIP gardé sur le serveur — seulement sur clic. */
async function telechargerArchiveServeur(mois) {
  if (!isAdmin()) { toast('Réservé à l\'administrateur', 'err'); return; }
  if (!navigator.onLine) { toast('Hors-ligne', 'err'); return; }
  showLoading('Lecture de l\'archive de ' + _libelleMois(mois) + '…');
  try {
    const morceaux = []; let nb = 1, nom = 'LaboSaisie_Archive_' + mois + '.zip';
    for (let i = 0; i < nb; i++) {
      const rep = await _appelServeur('lire_archive_serveur', { p_token: TK(), p_mois: mois, p_partie: i });
      if (rep.error || !rep.data || rep.data.erreur || typeof rep.data.donnees !== 'string') {
        toast('Archive illisible : ' + _motifEnvoi(rep.error ? rep : { data: rep.data && rep.data.erreur }), 'err'); return;
      }
      nb = rep.data.nb_parties; nom = rep.data.nom || nom;
      morceaux.push(_base64EnOctets(rep.data.donnees));
      showLoading('Lecture de l\'archive de ' + _libelleMois(mois) + '… ' + (i + 1) + ' / ' + nb);
    }
    const blob = new Blob(morceaux, { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = nom;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('⬇️ Archive de ' + _libelleMois(mois) + ' téléchargée', 'ok');
  } catch (e) {
    toast('Archive illisible : ' + (e.message || e), 'err');
  } finally { hideLoading(); }
}

/** Fenêtre des chiffres d'un mois supprimé de l'application.
 *  Le serveur ne renvoie que la part permise : tout (seconde porte), le visible
 *  (observateur) ou les chiffres du compte connecté (tous les autres). */
async function voirChiffresMois(mois) {
  showLoading('Chiffres de ' + _libelleMois(mois) + '…');
  let rep;
  try { rep = await _appelServeur('get_chiffres_mois', { p_token: TK(), p_mois: mois }); } finally { hideLoading(); }
  if (rep.error || !rep.data || rep.data.erreur) {
    toast('Chiffres indisponibles : ' + _motifEnvoi(rep.error ? rep : { data: rep.data && rep.data.erreur }), 'err'); return;
  }
  const d = rep.data;
  const old = document.getElementById('chiffres-mois-backdrop');
  if (old) old.remove();
  const bd = document.createElement('div');
  bd.id = 'chiffres-mois-backdrop';
  bd.className = 'modal-backdrop';
  bd.style.display = 'flex';
  const portee = d.portee === 'tout' ? 'Tout (seconde porte)' : 'Le visible';
  bd.innerHTML = '<div class="modal-box" style="max-width:980px;width:96vw;height:90vh;display:flex;flex-direction:column;padding:12px">'
    + '<div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;flex-wrap:wrap"><div class="modal-title" style="margin:0;flex:1">📊 Chiffres de '
    + esc(_libelleMois(mois)) + ' <span style="font-size:12px;font-weight:600;color:var(--text-muted)">— ' + esc(portee) + '</span></div>'
    + (d.portee === 'tout' ? '<select id="chiffres-mois-vue" aria-label="Vue" style="width:auto;min-width:170px"></select>' : '')
    + '<button class="btn btn-outline" id="chiffres-mois-fermer">Fermer</button></div>'
    + '<div id="chiffres-mois-contenu" style="flex:1;overflow:auto;border:1px solid var(--border);border-radius:8px;background:#fff;padding:10px"></div></div>';
  document.body.appendChild(bd);
  const zone = document.getElementById('chiffres-mois-contenu');
  const montrer = vue => {
    if (vue === 'tout') {
      zone.style.padding = '0';
      zone.innerHTML = '<iframe id="chiffres-mois-cadre" sandbox title="Chiffres du mois" style="border:0;width:100%;height:100%;background:#fff"></iframe>';
      document.getElementById('chiffres-mois-cadre').srcdoc = d.page || '';
      return;
    }
    zone.style.padding = '10px';
    if (vue === 'visible') zone.innerHTML = _blocChiffresHTML(d.visible, 'Le visible (ce que voit l\'observateur)');
    else if (vue.indexOf('compte:') === 0) zone.innerHTML = _blocChiffresHTML((d.comptes || {})[vue.slice(7)], 'Compte « ' + vue.slice(7) + ' »');
  };
  if (d.portee === 'tout') {
    const sel = document.getElementById('chiffres-mois-vue');
    const comptes = Object.entries(d.comptes || {}).sort((a, b) => ((b[1] && b[1].dossiers) || 0) - ((a[1] && a[1].dossiers) || 0));
    sel.innerHTML = '<option value="tout">Tout — caisse et statistiques</option><option value="visible">Le visible (observateur)</option>'
      + comptes.map(([u, F]) => '<option value="compte:' + esc(u) + '">Compte ' + esc(u) + ' (' + ((F && F.dossiers) || 0) + ' dossiers)</option>').join('');
    sel.addEventListener('change', () => montrer(sel.value));
    montrer('tout');
  } else {
    zone.innerHTML = _blocChiffresHTML(d.visible, 'Le visible');
  }
  const fin = () => bd.remove();
  document.getElementById('chiffres-mois-fermer').addEventListener('click', fin);
  bd.addEventListener('click', e => { if (e.target === bd) fin(); });
}

// ── Bandeau des Statistiques pour un mois supprimé (v13.276) ──────
let _moisAvecChiffres = null;         // Set des mois dont les chiffres sont sur le serveur
let _moisAvecChiffresEnCours = null;
async function _chargerMoisAvecChiffres() {
  if (_moisAvecChiffres) return _moisAvecChiffres;
  if (!_moisAvecChiffresEnCours) {
    _moisAvecChiffresEnCours = (async () => {
      try {
        const { data, error } = await _sb.rpc('liste_chiffres_mois', { p_token: TK() });
        _moisAvecChiffres = new Set(!error && Array.isArray(data) ? data.map(x => x.mois) : []);
      } catch (e) { _moisAvecChiffres = new Set(); }
      finally { _moisAvecChiffresEnCours = null; }
      return _moisAvecChiffres;
    })();
  }
  return _moisAvecChiffresEnCours;
}
/** Bandeau « mois supprimé de l'application : chiffres gardés » au-dessus des Statistiques. */
async function majBandeauMoisArchive() {
  const zone = document.getElementById('bandeau-mois-archive');
  if (!zone) return;
  const vider = () => { zone.innerHTML = ''; };
  try {
    // Agents, caissier, responsable : rien (comme pour une journée verrouillée). Le serveur le refuse aussi.
    if (typeof getStatsDateRange !== 'function' || typeof isAdmin !== 'function' || !(isAdmin() || (typeof isSpectateur === 'function' && isSpectateur()))) return vider();
    const { from, to } = getStatsDateRange();
    if (!from || !to || String(from).slice(0, 7) !== String(to).slice(0, 7)) return vider();
    const mois = String(from).slice(0, 7);
    if (dossiersDuMois(mois).length) return vider();          // encore dans l'application
    const dispo = await _chargerMoisAvecChiffres();
    const encore = getStatsDateRange();                         // la période a pu changer pendant l'attente
    if (!dispo.has(mois) || String(encore.from).slice(0, 7) !== mois) return vider();
    zone.innerHTML = '<div class="card" style="margin-bottom:16px;border-left:4px solid #1d4ed8;display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap">'
      + '<div style="flex:1;min-width:220px"><strong>' + esc(_libelleMois(mois)) + ' n\'est plus dans l\'application.</strong>'
      + '<div style="font-size:12.5px;color:var(--text-muted)">Ses dossiers sont archivés ; les chiffres du mois sont gardés sur le serveur.</div></div>'
      + '<button class="btn btn-primary" onclick="voirChiffresMois(\'' + mois + '\')">📊 Voir les chiffres du mois</button></div>';
  } catch (e) { vider(); }
}


/** Tableau des mois en base : archive, sauvegarde, et suppression possible. */
async function chargerEtatSuppression() {
  const zone = document.getElementById('suppression-mois-zone');
  if (!zone || typeof isAdmin !== 'function' || !isAdmin()) return;
  zone.innerHTML = '<span style="color:var(--text-muted)">Chargement…</span>';
  let data = null, error = null;
  try { ({ data, error } = await _sb.rpc('etat_suppression_mois', { p_token: TK() })); } catch (e) { error = e; }
  if (error || !data || data.erreur) {
    const absente = error && (error.code === 'PGRST202' || /etat_suppression_mois/.test(error.message || ''));
    zone.innerHTML = '<span style="color:#92400e">' + (absente
      ? 'Fonction du serveur pas encore installée (script SQL v13.269).'
      : 'État indisponible : ' + esc((data && data.erreur) ? _motifSuppression(data.erreur) : ((error && error.message) || 'réponse inattendue')))
      + '</span>';
    return;
  }
  _etatSuppression = data;
  const date = d => d ? new Date(d).toLocaleDateString('fr-FR') : '';
  // Une ligne par mois (lisible sur téléphone : pas de tableau à 5 colonnes).
  const lignes = (data.mois || []).filter(m => m.dossiers || m.corbeille).map(m => {
    const pret = m.controle === 'ok';
    const archive = m.archive_le
      ? 'archive du ' + date(m.archive_le) + ' (' + m.archive_nb + ' dossier(s)' + (m.archive_masques ? '' : ', <strong>sans masqués</strong>') + ')'
      : 'pas d\'archive';
    return '<div style="display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;padding:8px 2px;border-bottom:1px dotted var(--border)">'
      + '<div style="flex:1;min-width:190px"><strong>' + esc(_libelleMois(m.mois)) + '</strong> · ' + m.dossiers + ' dossier(s)'
      + (m.corbeille ? ' <span style="color:var(--text-muted)">+' + m.corbeille + ' en corbeille</span>' : '')
      + '<div style="font-size:11.5px;color:var(--text-muted)">' + archive + '</div>'
      + '<div style="font-size:12px;margin-top:2px">' + (pret ? '<span style="color:#15803d;font-weight:700">✓ peut être supprimé</span>'
                       : '<span style="color:#92400e">' + esc(_motifSuppression(m.controle)) + '</span>') + '</div></div>'
      + (pret ? '<button class="btn" style="background:#b91c1c;color:#fff;font-size:12px;padding:6px 12px" '
                + 'onclick="supprimerMoisArchive(\'' + m.mois + '\')">🗑️ Supprimer…</button>' : '')
      + '</div>';
  }).join('');
  const purges = (data.purges || []).map(p =>
    '<li><strong>' + esc(_libelleMois(p.mois)) + '</strong> — ' + p.dossiers + ' dossier(s) supprimé(s) le '
    + esc(date(p.purge_le)) + (p.purge_par ? ' par ' + esc(p.purge_par) : '')
    + (p.annulable
        ? ' <button class="btn btn-outline" style="font-size:12px;padding:3px 10px" onclick="annulerSuppressionMois(\'' + p.mois + '\')">↩️ Annuler la suppression</button>'
        : ' <span style="color:var(--text-muted)">(définitif : plus de copie de nuit)</span>')
    + '</li>').join('');
  zone.innerHTML =
    (lignes || '<div style="color:var(--text-muted)">Aucun dossier en base.</div>')
    + '<div style="font-size:12px;color:var(--text-muted);margin-top:6px">Dernière sauvegarde : '
    + (data.derniere_sauvegarde ? esc(date(data.derniere_sauvegarde)) : 'jamais')
    + (data.coffre_ouvert ? '' : ' · <span style="color:#b45309">session ordinaire : entrez par la seconde porte pour pouvoir supprimer</span>')
    + '</div>'
    + (purges ? '<div style="margin-top:10px;font-size:12.5px"><strong>Mois déjà supprimés de la base</strong><ul style="margin:4px 0 0 18px;padding:0">' + purges + '</ul></div>' : '');
}

/** Confirmation tapée : on ne supprime pas des centaines de dossiers sur un simple clic. */
function _confirmerSuppressionMois(mois, m) {
  return new Promise(resolve => {
    const old = document.getElementById('suppr-mois-backdrop');
    if (old) old.remove();
    const bd = document.createElement('div');
    bd.id = 'suppr-mois-backdrop';
    bd.className = 'modal-backdrop';
    bd.style.display = 'flex';
    bd.innerHTML = '<div class="modal-box" style="max-width:420px">'
      + '<div class="modal-title">🗑️ Supprimer ' + esc(_libelleMois(mois)) + ' de la base ?</div>'
      + '<p style="font-size:13px;line-height:1.5;margin:0 0 10px">Les <strong>' + ((m && m.dossiers) || 0) + ' dossier(s)</strong>'
      + ((m && m.corbeille) ? ' (et ' + m.corbeille + ' en corbeille)' : '') + ' de ce mois quittent l\'application : '
      + 'on ne les retrouve plus que dans l\'<strong>archive</strong> et la <strong>sauvegarde</strong>. '
      + 'Les QR de leurs comptes rendus confirmeront encore qu\'ils sont authentiques. '
      + 'Annulable pendant 15 jours.</p>'
      + '<label class="modal-label" for="suppr-mois-saisie">Tapez <strong>SUPPRIMER</strong> pour confirmer</label>'
      + '<input class="modal-input" id="suppr-mois-saisie" autocomplete="off" autocapitalize="characters">'
      + '<div class="modal-actions"><button class="btn btn-outline" id="suppr-mois-annuler">Annuler</button>'
      + '<button class="btn" id="suppr-mois-ok" disabled style="background:#b91c1c;color:#fff">Supprimer définitivement</button></div></div>';
    document.body.appendChild(bd);
    const champ = document.getElementById('suppr-mois-saisie');
    const ok = document.getElementById('suppr-mois-ok');
    const fin = v => { bd.remove(); resolve(v); };
    champ.addEventListener('input', () => { ok.disabled = champ.value.trim().toUpperCase() !== 'SUPPRIMER'; });
    ok.addEventListener('click', () => fin(champ.value.trim().toUpperCase() === 'SUPPRIMER'));
    document.getElementById('suppr-mois-annuler').addEventListener('click', () => fin(false));
    bd.addEventListener('click', e => { if (e.target === bd) fin(false); });
    setTimeout(() => champ.focus(), 50);
  });
}

async function _apresChangementMois() {
  if (typeof refreshDB === 'function') await refreshDB(true);
  if (typeof renderHistory === 'function') { try { renderHistory(); } catch (e) {} }
  await chargerEtatSuppression();
}

async function supprimerMoisArchive(mois) {
  if (!isAdmin()) { toast('Réservé à l\'administrateur', 'err'); return; }
  const m = ((_etatSuppression && _etatSuppression.mois) || []).find(x => x.mois === mois);
  if (!await _confirmerSuppressionMois(mois, m)) return;
  showLoading('Suppression de ' + _libelleMois(mois) + '…');
  try {
    const { data, error } = await _sb.rpc('purger_mois', { p_token: TK(), p_mois: mois, p_confirmation: 'SUPPRIMER ' + mois });
    if (error || !data || data.erreur) {
      toast('Suppression refusée : ' + _motifSuppression((data && data.erreur) || (error && error.message)), 'err');
    } else {
      toast('🗑️ ' + _libelleMois(mois) + ' : ' + data.supprimes + ' dossier(s) supprimé(s) de la base', 'ok');
    }
  } catch (e) {
    toast('Suppression impossible : ' + (e.message || e), 'err');
  } finally {
    hideLoading();
    await _apresChangementMois();
  }
}

async function annulerSuppressionMois(mois) {
  if (!isAdmin()) { toast('Réservé à l\'administrateur', 'err'); return; }
  const ok = await showConfirmModal({
    icon: '↩️', title: 'Remettre ' + _libelleMois(mois) + ' en base ?',
    message: 'Les dossiers de ce mois sont remis depuis la plus récente copie de nuit qui les contient. '
           + 'Pour les supprimer de nouveau, il faudra refaire l\'archive.',
    confirmText: 'Remettre en base',
  });
  if (!ok) return;
  showLoading('Remise en base de ' + _libelleMois(mois) + '…');
  try {
    const { data, error } = await _sb.rpc('annuler_purge_mois', { p_token: TK(), p_mois: mois });
    if (error || !data || data.erreur) {
      toast('Annulation refusée : ' + _motifSuppression((data && data.erreur) || (error && error.message)), 'err');
    } else {
      toast('↩️ ' + _libelleMois(mois) + ' : ' + data.restaures + ' dossier(s) remis en base', 'ok');
    }
  } catch (e) {
    toast('Annulation impossible : ' + (e.message || e), 'err');
  } finally {
    hideLoading();
    await _apresChangementMois();
  }
}

/** Mois de service d'une ligne brute de sauvegarde (même règle que jour_dossier côté serveur). */
function moisServiceLigne(f) {
  const p = (f && f.patient) || {};
  const ts = f && (f.created_at || f.savedAt);
  const d = ts ? new Date(ts) : null;
  let jour = p.date || (d && !isNaN(d) ? _jourLocal(d) : '');
  if (!/^\d{4}-\d{2}-\d{2}/.test(jour)) return '';
  jour = jour.slice(0, 10);
  // ✅ v13.271 — Recul d'un jour seulement si le dossier porte la date du jour
  //   d'enregistrement (même règle que posteInfoDossier et jour_dossier).
  if (d && !isNaN(d) && d.getUTCHours() < 8 && jour === _jourLocal(d)) jour = _jourPlus(jour, -1);   // heure d'Abidjan
  return jour.slice(0, 7);
}
