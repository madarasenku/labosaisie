/* ═══════════════════════════════════════════════════════════════
   LaboSaisie CPMI — cloture-caisse.js

   ✅ v13.84 — État de fin de journée, imprimable et signable.

   Ce que ce document engage : il est signé par le caissier et par le
   responsable, et il sert de pièce en cas de contrôle. Deux principes
   en découlent, et ils priment sur l'esthétique.

   1. La recette annoncée ne doit JAMAIS être plus grosse que ce qui est
      réellement dans le tiroir. Les dossiers verrouillés sont donc sortis
      du total et présentés à part : ils sont exclus de tous les calculs de
      l'application, les inclure ici ferait signer un chiffre introuvable
      ailleurs.
   2. Ce qui cloche se voit. Monnaie promise et non rendue, dossiers non
      encaissés du jour : ces deux lignes sont affichées même à zéro, parce
      qu'une rubrique qui n'apparaît que lorsqu'elle est mauvaise finit par
      être lue comme une accusation, et on cesse de l'imprimer.

   Chargé en script classique — voir le commentaire d'index.html.
   ═══════════════════════════════════════════════════════════════ */

/** Date du jour au format AAAA-MM-JJ, en HEURE D'ABIDJAN.
 *  ✅ v13.274 — Le laboratoire vit à l'heure d'Abidjan (UTC+0, sans heure d'été),
 *  quel que soit le fuseau de l'appareil : les champs UTC de l'instant SONT
 *  l'heure d'Abidjan. Avant, on lisait l'heure de l'appareil : un observateur à
 *  l'étranger (UTC+1 l'hiver en France) voyait des dossiers saisis à 16h11
 *  passer en « garde » (permanence 80 500 au lieu de 90 000), et la journée de
 *  service basculait à 07h00 ou 09h00 pour lui. */
function _jourLocal(d) {
  const x = d || new Date();
  const p = n => String(n).padStart(2, '0');
  return x.getUTCFullYear() + '-' + p(x.getUTCMonth() + 1) + '-' + p(x.getUTCDate());
}

function _fcfa(n) { return (Number(n) || 0).toLocaleString('fr-FR') + ' FCFA'; }

// ✅ Bilan mensuel des réductions accordées (tableau de bord ADMIN).
//   Agrège par auteur (remise_par) les remises des dossiers du mois choisi :
//   « Ce mois, X a accordé N réduction(s) » + total. Admin uniquement.
function renderReductionsMois() {
  const card = document.getElementById('reductions-card');
  const body = document.getElementById('reductions-mois-body');
  if (!card || !body) return;
  const estAdmin = (typeof isAdmin === 'function') && isAdmin();
  card.style.display = estAdmin ? '' : 'none';
  if (!estAdmin) return;

  const sel = document.getElementById('reductions-mois');
  const moisCourant = (typeof _jourLocal === 'function' ? _jourLocal() : new Date().toISOString().slice(0, 10)).slice(0, 7);
  if (sel && !sel.value) sel.value = moisCourant;
  const mois = (sel && sel.value) || moisCourant;

  const db = (typeof getDB === 'function') ? getDB() : [];
  const parAuteur = {};
  let totRemise = 0, totSupp = 0, nbR = 0, nbS = 0;
  db.forEach(r => {
    if (!r || r.deletedAt || r._hardDeleted) return;
    const p = r.patient || {};
    const adj = Number(p.remise_montant) || 0;   // signé : <0 réduction, >0 supplément
    if (adj === 0) return;
    const d = String(p.remise_le || p.date || (r.savedAt || '').slice(0, 10) || '');
    if (d.slice(0, 7) !== mois) return;
    // Attribution au DEMANDEUR (nom saisi) ; à défaut, l'agent connecté.
    const a = p.remise_demandee_par || p.remise_par || r.createdBy || '—';
    if (!parAuteur[a]) parAuteur[a] = { remise: 0, supp: 0, nbR: 0, nbS: 0 };
    if (adj < 0) { parAuteur[a].remise += -adj; parAuteur[a].nbR++; totRemise += -adj; nbR++; }
    else         { parAuteur[a].supp   +=  adj; parAuteur[a].nbS++; totSupp   +=  adj; nbS++; }
  });

  const lignes = Object.entries(parAuteur)
    .sort((a, b) => (b[1].remise + b[1].supp) - (a[1].remise + a[1].supp));
  if (!lignes.length) {
    body.innerHTML = '<p style="color:var(--text-muted);font-size:13px">Aucune réduction ni supplément ce mois.</p>';
    return;
  }
  const _e = (typeof esc === 'function') ? esc : (x => String(x == null ? '' : x));
  body.innerHTML =
    lignes.map(([nom, v]) => {
      const parts = [];
      if (v.nbR) parts.push('<span style="color:#b45309;font-weight:700">− ' + _fcfa(v.remise) + '</span> de réduction (' + v.nbR + ')');
      if (v.nbS) parts.push('<span style="color:#1d4ed8;font-weight:700">+ ' + _fcfa(v.supp) + '</span> de supplément (' + v.nbS + ')');
      return '<div style="padding:7px 2px;border-bottom:1px dotted var(--border);font-size:13.5px">'
        + 'Ce mois, <strong>' + _e(nom) + '</strong> : ' + parts.join(' · ') + '</div>';
    }).join('')
    + '<div style="display:flex;justify-content:space-between;gap:10px;margin-top:8px;font-weight:800;flex-wrap:wrap">'
    + '<span>Total : <span style="color:#b45309">− ' + _fcfa(totRemise) + '</span> réductions (' + nbR + ')'
    + ' · <span style="color:#1d4ed8">+ ' + _fcfa(totSupp) + '</span> suppléments (' + nbS + ')</span></div>';
}

/* ✅ Poste de travail (laboratoire ouvert 24h/24), déduit de l'heure
   d'ENREGISTREMENT locale du dossier :
     • Permanence = 08h00 → 16h30
     • Garde      = 16h30 → 08h00 le lendemain (nuit incluse, passage de minuit)
   Côte d'Ivoire = UTC+0 sans heure d'été : l'heure locale est fiable.
   Helper commun, réutilisé par le registre du jour, la clôture, la caisse
   (v13.271), l'accueil et les cahiers jaune/noire : tous rattachent le dossier
   à sa JOURNÉE DE SERVICE.

   ✅ Une GARDE compte pour UNE journée : celle où elle commence. Un dossier
   enregistré à 02h00 le 13 appartient à la « Garde du 12 au 13 ». */
const POSTE_PERM_DEBUT_MIN = 8 * 60;        // 08h00
const POSTE_PERM_FIN_MIN   = 16 * 60 + 30;  // 16h30 = début de la garde
function _minutesDuJour(ts) {
  const d = new Date(ts);
  return isNaN(d.getTime()) ? null : d.getUTCHours() * 60 + d.getUTCMinutes();   // heure d'Abidjan
}
function posteDepuisHeure(ts) {
  if (!ts) return 'Garde';
  const m = _minutesDuJour(ts);
  if (m === null) return 'Garde';
  return (m >= POSTE_PERM_DEBUT_MIN && m < POSTE_PERM_FIN_MIN) ? 'Permanence' : 'Garde';
}
/** Décale une date AAAA-MM-JJ de n jours (calcul en UTC : indépendant du fuseau de l'appareil). */
function _jourPlus(jour, n) {
  const [a, m, j] = String(jour).split('-').map(Number);
  return _jourLocal(new Date(Date.UTC(a, m - 1, j + n)));
}
/** Journée de SERVICE en cours : avant 08h00, on est encore dans la garde de la veille. */
function _jourServiceCourant() {
  const n = new Date();
  return n.getUTCHours() * 60 + n.getUTCMinutes() < POSTE_PERM_DEBUT_MIN ? _jourPlus(_jourLocal(n), -1) : _jourLocal(n);
}
/** Poste + journée de service d'un dossier.
 *    { poste, jour, fin } — pour une garde, `jour` = jour où elle commence et
 *    `fin` = lendemain ; pour une permanence, fin = jour. */
function posteInfoDossier(r) {
  const ts = r && (r.savedAt || r.created_at || r.createdAt);
  const poste = posteDepuisHeure(ts);
  let jour = (typeof _recDate === 'function' ? _recDate(r) : '') || '';
  if (!jour) return { poste, jour: '', fin: '' };
  // Garde de nuit, APRÈS minuit et avant 08h00 : rattachée à la garde commencée la veille.
  // ✅ v13.271 — Seulement si le dossier porte la date du jour d'enregistrement.
  //   Daté de la veille (formulaire ouvert avant minuit, ancien dossier saisi la
  //   nuit), il garde sa date : avant, il reculait d'un jour de trop (un dossier
  //   enregistré le 03 à 00:01 et daté du 02 tombait au 01). Même règle que
  //   jour_dossier côté serveur.
  const m = ts ? _minutesDuJour(ts) : null;
  if (poste === 'Garde' && m !== null && m < POSTE_PERM_DEBUT_MIN && jour === _jourLocal(new Date(ts))) jour = _jourPlus(jour, -1);
  return { poste, jour, fin: poste === 'Garde' ? _jourPlus(jour, 1) : jour };
}
/** Journée de service d'un dossier (AAAA-MM-JJ) — celle du registre et de la clôture. */
function jourServiceDossier(r) { return posteInfoDossier(r).jour; }
/** ✅ v13.271 — Filtre par JOURNÉE DE SERVICE (8 h → 8 h), comme le registre et la
 *  clôture. La caisse filtrait par date calendaire : les dossiers de la nuit
 *  (00 h → 8 h) comptaient le lendemain, d'où un point du jour différent du
 *  registre. */
function filtrerParJourService(db, from, to) {
  if (!from && !to) return db;
  return (db || []).filter(r => {
    const j = jourServiceDossier(r);
    return !!j && (!from || j >= from) && (!to || j <= to);
  });
}
/** Plage d'une période de caisse : « Aujourd'hui » = journée de service en cours
 *  (avant 8 h, c'est encore la garde de la veille). */
function plagePeriodeService(periode, decalage) {
  if (periode === 'jour') { const j = _jourPlus(_jourServiceCourant(), decalage || 0); return { from: j, to: j }; }
  return calcPlagePeriode(periode, decalage);
}
function posteDossier(r) { return posteDepuisHeure(r && (r.savedAt || r.created_at || r.createdAt)); }
// Pastille HTML courte pour un poste (réutilisée par registre & cahiers).
function posteBadge(p) {
  const perm = p === 'Permanence';
  return '<span style="display:inline-block;font-size:10px;font-weight:700;padding:1px 7px;border-radius:999px;'
    + (perm ? 'background:#fef3c7;color:#92400e' : 'background:#e0e7ff;color:#3730a3') + '">'
    + (perm ? '☀️ Permanence' : '🌙 Garde') + '</span>';
}

// ✅ v13.127 — Journées verrouillées (gel des sommes du jour).
let _cloturesVerr = new Set();
function jourVerrouille(jour) { return _cloturesVerr.has(jour); }
async function chargerClotures() {
  try {
    if (typeof _sb === 'undefined' || !_sb || typeof TK !== 'function' || !TK()) return;
    const { data, error } = await _sb.rpc('list_clotures', { p_token: TK() });
    if (!error && Array.isArray(data)) _cloturesVerr = new Set(data.map(x => x.jour));
  } catch (e) { /* réseau : garder l'état connu */ }
}
async function verrouillerJournee() {
  const champ = document.getElementById('cloture-date');
  const jour = (champ && champ.value) || _jourServiceCourant();
  if (typeof tientLaCaisse === 'function' && !tientLaCaisse()) { toast('Verrouillage réservé à la caisse', 'err'); return; }
  const c = calculerCloture(jour);
  if (typeof showConfirmModal === 'function' && !await showConfirmModal({
    icon: '🔒', title: 'Verrouiller la journée ?',
    message: 'La journée du <strong>' + esc(jour) + '</strong> (permanence + garde jusqu\'au ' + esc(_jourPlus(jour, 1)) + ' à 8h, ' + _fcfa(c.total) + ') sera <strong>gelée sur le plan financier</strong> : plus aucun encaissement, changement de montant ni suppression sur ces dossiers.<br><br>La <strong>saisie des résultats reste possible</strong> — un examen envoyé au labo externe peut être complété et le compte rendu réimprimé après le verrouillage. Seul l\'administrateur pourra rouvrir la journée.',
    confirmText: '🔒 Verrouiller', cancelText: 'Annuler'
  })) return;
  showLoading('Verrouillage…');
  const { data, error } = await _sb.rpc('verrouiller_journee', { p_token: TK(), p_jour: jour });
  hideLoading();
  if (data === 'journee_en_cours') { toast('⏳ La garde n\'est pas terminée : la journée du ' + jour + ' ne peut être verrouillée qu\'à partir du ' + _jourPlus(jour, 1) + ' à 8h', 'err'); return; }
  if (error || data !== 'ok') { toast('Échec : ' + (error?.message || data || '?'), 'err'); return; }
  await chargerClotures();
  toast('🔒 Journée du ' + jour + ' verrouillée', 'ok');
  renderCloture();
}
// ✅ v13.128 — Verrouiller toutes les journées jusqu'à la date choisie (incluse).
async function verrouillerJusqua() {
  const champ = document.getElementById('cloture-date');
  const jour = (champ && champ.value) || _jourServiceCourant();
  if (typeof tientLaCaisse === 'function' && !tientLaCaisse()) { toast('Verrouillage réservé à la caisse', 'err'); return; }
  if (typeof showConfirmModal === 'function' && !await showConfirmModal({
    icon: '🔒', title: 'Tout verrouiller jusqu\'à cette date ?',
    message: 'Toutes les journées <strong>jusqu\'au ' + esc(jour) + ' inclus</strong> seront gelées : plus aucune modification possible sur ces dossiers.<br>'
      + '<em>Une journée comprend sa garde (jusqu\'au lendemain 8h) : elle ne peut être verrouillée qu\'une fois la garde terminée.</em>',
    confirmText: '🔒 Tout verrouiller', cancelText: 'Annuler'
  })) return;
  showLoading('Verrouillage en cours…');
  const { data, error } = await _sb.rpc('verrouiller_jusqua', { p_token: TK(), p_jour: jour });
  hideLoading();
  if (data && data.erreur === 'journee_en_cours') { toast('⏳ La garde n\'est pas terminée : verrouillage possible jusqu\'au ' + _jourPlus(_jourServiceCourant(), -1) + ' seulement (la journée du ' + jour + ' finit le ' + _jourPlus(jour, 1) + ' à 8h)', 'err'); return; }
  if (error || !data || data.erreur) { toast('Échec : ' + (error?.message || data?.erreur || '?'), 'err'); return; }
  await chargerClotures();
  toast('🔒 ' + (data.verrouillees || 0) + ' journée(s) verrouillée(s) jusqu\'au ' + jour, 'ok');
  renderCloture();
}

async function deverrouillerJournee() {
  // ✅ v13.245 — Le responsable déverrouille aussi (deverrouiller_journee l'autorise).
  if (!isAdmin() && !isResponsable()) { toast('Déverrouillage réservé à la direction', 'err'); return; }
  const champ = document.getElementById('cloture-date');
  const jour = (champ && champ.value) || _jourServiceCourant();
  if (typeof showConfirmModal === 'function' && !await showConfirmModal({
    icon: '🔓', title: 'Déverrouiller la journée ?',
    message: 'La journée du <strong>' + esc(jour) + '</strong> redeviendra modifiable.',
    confirmText: 'Déverrouiller', cancelText: 'Annuler'
  })) return;
  showLoading('Déverrouillage…');
  const { data, error } = await _sb.rpc('deverrouiller_journee', { p_token: TK(), p_jour: jour });
  hideLoading();
  if (error || data !== 'ok') { toast('Échec : ' + (error?.message || data || '?'), 'err'); return; }
  await chargerClotures();
  toast('🔓 Journée du ' + jour + ' déverrouillée', 'ok');
  renderCloture();
}

/**
 * Calcule l'état de caisse d'une journée. Fonction pure : elle ne touche
 * ni au DOM ni au réseau, uniquement au cache déjà chargé. C'est ce qui
 * la rend vérifiable.
 */
function calculerCloture(jour) {
  const toutes = (typeof _dbCache !== 'undefined' ? _dbCache : []) || [];
  // ✅ La clôture suit la GARDE : une journée de service = la permanence du jour
  //   (8h00 → 16h30) + la garde qui commence à 16h30 et finit à 8h00 le lendemain.
  //   Un dossier de 02h00 le 13 est donc dans la clôture du 12.
  const jourDe = (typeof posteInfoDossier === 'function') ? (r => posteInfoDossier(r).jour) : _recDate;
  const duJour = toutes.filter(r =>
    !r.deletedAt && !r._hardDeleted && jourDe(r) === jour);

  // Un dossier verrouillé est exclu de tous les calculs de l'application.
  // On le sort donc de la recette, mais on le compte à part : de l'argent
  // qui disparaît sans ligne d'explication, c'est exactement le problème
  // qu'on cherche à ne plus reproduire.
  // ✅ v13.91 — Un bilan prénatal interne compte dans la recette comme
  // n'importe quel dossier : la patiente paie bien 10 000 FCFA au guichet.
  // Le cahier jaune suit ce qui est DÛ AU PERSONNEL, il ne retire rien de
  // la caisse. Les avoir sortis de la recette (v13.86) les faisait aussi
  // disparaître de « À encaisser », donc plus personne ne pouvait encaisser.
  const cahierJaune = duJour.filter(r => typeof estCahierJaune === 'function'
                                      && estCahierJaune(r));
  const verrouilles = duJour.filter(r => !!r.restrictedBy);
  const visibles    = duJour.filter(r => !r.restrictedBy);

  const payes    = visibles.filter(r => r.patient?.paiement_status === 'paye');
  const impayes  = visibles.filter(r => r.patient?.paiement_status !== 'paye');

  const somme = liste => liste.reduce((t, r) => t + (Number(r.montant) || 0), 0);

  // Par agent : c'est la ligne qui engage la responsabilité de chacun.
  const parAgent = {};
  payes.forEach(r => {
    const a = r.patient?.paiement_infos?.agent || r.createdBy || '—';
    if (!parAgent[a]) parAgent[a] = { nb: 0, total: 0, regularisations: 0 };
    parAgent[a].nb++;
    parAgent[a].total += Number(r.montant) || 0;
    if (r.patient?.paiement_infos?.regularisation) parAgent[a].regularisations++;
  });

  const parType = {};
  payes.forEach(r => {
    // ✅ v13.85 — Un forfait prénatal compte pour UNE prestation « BPN », pas
    // pour les cinq catégories qu'il coche : sinon la répartition annonce
    // cinq analyses vendues là où le laboratoire en a facturé une.
    const types = (typeof estBPN === 'function' && estBPN(r))
      ? ['BPN']
      : ((typeof getRecordTypes === 'function' ? getRecordTypes(r) : null)
         || [r.type].filter(Boolean));
    const liste = types.length ? types : ['—'];
    // Le montant d'un dossier couvre plusieurs analyses : on l'attribue au
    // dossier entier sur sa première ligne plutôt que de le répartir au
    // hasard entre les types, ce qui produirait des sous-totaux inventés.
    liste.forEach((t, i) => {
      if (!parType[t]) parType[t] = { nb: 0, total: 0 };
      parType[t].nb++;
      if (i === 0) parType[t].total += Number(r.montant) || 0;
    });
  });

  // ✅ v13.85 — Le détail nominatif : c'est lui qui permet de pointer la
  // clôture ligne à ligne contre le cahier de caisse. Trié par heure de
  // saisie, dans l'ordre où les patients se sont présentés.
  const detail = payes
    .slice()
    .sort((a, b) => String(a.savedAt || '').localeCompare(String(b.savedAt || '')))
    .map(r => ({
      dossier: r.patient?.dossier || r.patient?.ancien_dossier || '—',
      nom: r.patient?.nom || '—',
      age: r.patient?.age !== undefined && r.patient?.age !== '' ? String(r.patient.age) : '—',
      prescripteur: r.patient?.medecin || '—',
      // getDisplayType renvoie « BPN » pour un forfait prénatal plutôt que
      // les cinq catégories qu'il coche : c'est la prestation vendue.
      examens: (typeof getDisplayType === 'function' ? getDisplayType(r) : (r.type || '—')),
      montant: Number(r.montant) || 0,
      regularisation: !!r.patient?.paiement_infos?.regularisation,
    }));

  const monnaieDues = visibles
    .map(r => ({ r, du: (typeof monnaieDue === 'function' ? monnaieDue(r.id) : 0) }))
    .filter(x => x.du > 0);

  // ✅ Répartition par poste (permanence / garde) — purement additive :
  // la somme des deux postes = c.total, aucun total existant n'est modifié.
  const parPoste = { Permanence: { nb: 0, total: 0 }, Garde: { nb: 0, total: 0 } };
  payes.forEach(r => {
    const p = posteDossier(r);
    parPoste[p].nb++;
    parPoste[p].total += Number(r.montant) || 0;
  });

  return {
    jour,
    dossiers: payes.length,
    total: somme(payes),
    parAgent, parType, parPoste, detail,
    impayes: impayes.map(r => ({ id: r.id, dossier: r.patient?.dossier || '—',
                                 nom: r.patient?.nom || '—', montant: Number(r.montant) || 0 })),
    totalImpaye: somme(impayes),
    verrouilles: verrouilles.length,
    totalVerrouille: somme(verrouilles),
    // Informatif : ces dossiers SONT dans la recette, mais leur produit est
    // dû au personnel. L'admin doit pouvoir rapprocher les deux registres.
    cahierJaune: cahierJaune.length,
    totalCahierJaune: somme(cahierJaune.filter(r => r.patient?.paiement_status === 'paye')),
    monnaieDue: monnaieDues.map(x => ({ dossier: x.r.patient?.dossier || '—',
                                        nom: x.r.patient?.nom || '—', montant: x.du })),
    totalMonnaieDue: monnaieDues.reduce((t, x) => t + x.du, 0),
    // Une régularisation n'est pas de l'argent entré dans le tiroir
    // aujourd'hui : le caissier ne doit pas avoir à le justifier.
    totalRegularise: somme(payes.filter(r => r.patient?.paiement_infos?.regularisation)),
  };
}

/** Affiche l'aperçu à l'écran, avant impression. */
function renderCloture() {
  const zone = document.getElementById('cloture-apercu');
  const champ = document.getElementById('cloture-date');
  if (!zone) return;
  if (champ && !champ.value) champ.value = _jourServiceCourant();
  const jour = (champ && champ.value) || _jourServiceCourant();

  const c = calculerCloture(jour);
  const lignesAgent = Object.entries(c.parAgent)
    .sort((a, b) => b[1].total - a[1].total)
    .map(([nom, v]) => '<tr><td>' + esc(nom) + '</td><td style="text-align:right">' + v.nb
      + '</td><td style="text-align:right"><strong>' + _fcfa(v.total) + '</strong></td></tr>')
    .join('') || '<tr><td colspan="3" style="color:var(--text-muted)">Aucun encaissement</td></tr>';

  const alerte = (titre, n, montant, couleur) =>
    '<div style="margin-top:6px;color:' + (n ? couleur : '#15803d') + ';font-weight:' + (n ? 700 : 600) + '">'
    + (n ? '⚠ ' : '✓ ') + titre + ' : ' + n + (montant != null ? ' — ' + _fcfa(montant) : '') + '</div>';

  zone.innerHTML =
    '<div style="font-size:13px;line-height:1.6">'
    + '<div style="font-size:20px;font-weight:800;color:var(--cpmi-dark,#0b2545)">'
    + _fcfa(c.total) + '</div>'
    + '<div style="color:var(--text-muted);margin-bottom:10px">'
    + c.dossiers + ' dossier(s) encaissé(s) pour la journée du '
    + new Date(jour + 'T12:00:00').toLocaleDateString('fr-FR',
        { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    + '<div style="font-size:11.5px">☀️ permanence 8h00–16h30 + 🌙 garde 16h30 → 8h00 le '
    + new Date(_jourPlus(jour, 1) + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
    + '</div></div>'
    // ✅ v13.127 — Verrouillage de la journée (gel des sommes).
    + (function () {
        const verr = jourVerrouille(jour);
        const peut = (typeof tientLaCaisse === 'function' && tientLaCaisse());
        let action = '';
        if (verr) {
          action = (isAdmin() || isResponsable())
            ? '<button class="btn btn-outline" style="font-size:12px;padding:4px 12px" onclick="deverrouillerJournee()">🔓 Déverrouiller</button>'
            : '<span style="font-size:11.5px;color:#92400e">déverrouillage réservé à la direction</span>';
        } else if (peut) {
          action = '<button class="btn" style="font-size:12px;padding:4px 12px;background:#92400e;color:#fff" onclick="verrouillerJournee()">🔒 Verrouiller cette journée</button>';
        }
        // Verrouillage en masse jusqu'à la date choisie (visible pour ceux qui encaissent).
        if (peut) {
          action += '<button class="btn btn-outline" style="font-size:12px;padding:4px 12px" onclick="verrouillerJusqua()">🔒 Tout verrouiller jusqu\'à cette date</button>';
        }
        return '<div style="margin:6px 0 12px;padding:8px 11px;border-radius:8px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;'
          + (verr ? 'background:#fef3c7;border:1px solid #fbbf24' : 'background:#f0fdf4;border:1px solid #bbf7d0') + '">'
          + '<span style="font-weight:700;font-size:12.5px;color:' + (verr ? '#92400e' : '#166534') + '">'
          + (verr ? '🔒 Journée verrouillée — sommes gelées' : '🔓 Journée ouverte') + '</span>' + action + '</div>';
      })()
    + '<table style="width:100%;font-size:12.5px;border-collapse:collapse">'
    + '<thead><tr><th style="text-align:left">Agent</th><th style="text-align:right">Dossiers</th>'
    + '<th style="text-align:right">Encaissé</th></tr></thead><tbody>' + lignesAgent + '</tbody></table>'
    // ✅ Recette par poste (permanence / garde) — le total global reste inchangé.
    + (function () {
        const pp = c.parPoste || { Permanence: { nb: 0, total: 0 }, Garde: { nb: 0, total: 0 } };
        const carte = (nom, v, bg, col) =>
          '<div style="flex:1;min-width:130px;background:' + bg + ';border-radius:8px;padding:7px 11px">'
          + '<div style="font-size:11px;font-weight:700;color:' + col + '">' + nom + '</div>'
          + '<div style="font-weight:800;font-size:14px;color:' + col + '">' + _fcfa(v.total) + '</div>'
          + '<div style="font-size:10.5px;color:' + col + ';opacity:.8">' + v.nb + ' dossier(s)</div></div>';
        return '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">'
          + carte('☀️ Permanence · 8h–16h30', pp.Permanence, '#fef9ed', '#92400e')
          + carte('🌙 Garde · 16h30–8h', pp.Garde, '#eef0fb', '#3730a3')
          + '</div>';
      })()
    + alerte('Monnaie promise non rendue', c.monnaieDue.length, c.totalMonnaieDue, '#b45309')
    + alerte('Dossiers non encaissés', c.impayes.length, c.totalImpaye, '#b91c1c')
    // ✅ v13.89 — Ces deux lignes ne s'affichent QUE pour l'administrateur :
    // pour le reste du personnel, ces dossiers n'existent pas. L'admin doit
    // pouvoir expliquer un écart, les autres n'ont pas à en connaître.
    + (isAdmin() && c.cahierJaune
        ? '<div style="margin-top:6px;color:#92400e">📒 ' + c.cahierJaune
          + ' BPN interne(s), ' + _fcfa(c.totalCahierJaune)
          + ' — comptés dans la recette, et reportés au cahier jaune</div>'
        : '')
    + (isAdmin() && c.verrouilles
        ? '<div style="margin-top:6px;color:#92400e">🔒 ' + c.verrouilles
          + ' dossier(s) verrouillé(s), ' + _fcfa(c.totalVerrouille)
          + ' — hors recette, exclus des calculs de l\'application</div>'
        : '')
    + (c.totalRegularise
        ? '<div style="margin-top:6px;color:var(--text-muted)">Dont ' + _fcfa(c.totalRegularise)
          + ' de régularisation (encaissement rétroactif, pas une entrée du jour)</div>'
        : '')
    + '</div>';
}

/** Construit le document de clôture et lance l'impression. */
function imprimerCloture() {
  const champ = document.getElementById('cloture-date');
  const jour = (champ && champ.value) || _jourServiceCourant();
  const c = calculerCloture(jour);
  const now = new Date();
  const jourLong = new Date(jour + 'T12:00:00').toLocaleDateString('fr-FR',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const rangs = (obj, cols) => Object.entries(obj)
    .sort((a, b) => b[1].total - a[1].total)
    .map(([k, v]) => '<tr><td>' + escHTML(k) + '</td><td style="text-align:right">' + v.nb
      + '</td>' + (cols ? '<td style="text-align:right">' + _fcfa(v.total) + '</td>' : '') + '</tr>')
    .join('') || '<tr><td colspan="3" style="font-style:italic">Aucun</td></tr>';

  const bloc = (titre, corps) =>
    '<div style="margin-top:14px"><div style="font-weight:800;font-size:11pt;'
    + 'border-bottom:1.5px solid #1e3a8a;padding-bottom:3px;margin-bottom:6px">'
    + titre + '</div>' + corps + '</div>';

  const listeSimple = (arr, vide) => arr.length
    ? '<table style="width:100%;font-size:10pt;border-collapse:collapse">'
      + arr.map(x => '<tr><td>' + escHTML(x.dossier) + '</td><td>' + escHTML(x.nom)
        + '</td><td style="text-align:right">' + _fcfa(x.montant) + '</td></tr>').join('')
      + '</table>'
    : '<div style="font-style:italic;color:#444">' + vide + '</div>';

  const html =
    '<div class="print-header-bar"></div>'
    + '<div style="text-align:center;padding:10px 0 4px">'
    + '<div style="font-size:17pt;font-weight:900">CPMI DE GRAND-BASSAM</div>'
    + '<div style="font-size:10pt;color:#444">Laboratoire d\'analyses médicales</div>'
    + '<div style="font-size:14pt;font-weight:800;margin-top:8px;letter-spacing:.5px">'
    + 'CLÔTURE DE CAISSE</div>'
    + '<div style="font-size:11pt;margin-top:2px">Journée du ' + jourLong + '</div>'
    + '<div style="font-size:9.5pt;color:#555">permanence 8h00–16h30 + garde 16h30 → 8h00 le '
    + new Date(_jourPlus(jour, 1) + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
    + '</div></div>'
    + '<div class="print-header-bar bottom"></div>'

    + '<div style="margin-top:16px;text-align:center;border:2px solid #1e3a8a;padding:10px">'
    + '<div style="font-size:9.5pt;letter-spacing:1px;color:#444">RECETTE DU JOUR</div>'
    + '<div style="font-size:22pt;font-weight:900">' + _fcfa(c.total) + '</div>'
    + '<div style="font-size:10pt;color:#444">' + c.dossiers + ' dossier(s) encaissé(s)</div>'
    + (c.totalRegularise
        ? '<div style="font-size:9pt;color:#444;margin-top:4px;font-style:italic">dont '
          + _fcfa(c.totalRegularise) + ' de régularisation rétroactive — non encaissé ce jour</div>'
        : '')
    + '</div>'

    + bloc('Répartition par agent',
        '<table style="width:100%;font-size:10.5pt;border-collapse:collapse">'
        + '<thead><tr><th style="text-align:left">Agent</th><th style="text-align:right">Dossiers</th>'
        + '<th style="text-align:right">Montant</th></tr></thead><tbody>'
        + rangs(c.parAgent, true) + '</tbody></table>')

    // ✅ Répartition par poste (labo 24h/24) — somme = recette du jour.
    + bloc('Répartition par poste',
        '<table style="width:100%;font-size:10.5pt;border-collapse:collapse">'
        + '<thead><tr><th style="text-align:left">Poste</th><th style="text-align:right">Dossiers</th>'
        + '<th style="text-align:right">Montant</th></tr></thead><tbody>'
        + '<tr><td>☀️ Permanence (8h–16h30)</td><td style="text-align:right">' + c.parPoste.Permanence.nb
        + '</td><td style="text-align:right">' + _fcfa(c.parPoste.Permanence.total) + '</td></tr>'
        + '<tr><td>🌙 Garde (16h30–8h, nuit incluse)</td><td style="text-align:right">' + c.parPoste.Garde.nb
        + '</td><td style="text-align:right">' + _fcfa(c.parPoste.Garde.total) + '</td></tr>'
        + '</tbody><tfoot><tr style="border-top:1.5px solid #000;font-weight:800">'
        + '<td>TOTAL</td><td style="text-align:right">' + c.dossiers
        + '</td><td style="text-align:right">' + _fcfa(c.total) + '</td></tr></tfoot></table>')

    // ✅ v13.85 — Détail nominatif : c'est ce qui permet de pointer la
    // clôture ligne à ligne contre le cahier de caisse. Sans lui, le
    // document n'est qu'un total qu'on ne peut ni vérifier ni contester.
    + bloc('Détail des encaissements',
        '<table style="width:100%;font-size:9.5pt;border-collapse:collapse">'
        + '<thead><tr style="border-bottom:1px solid #000">'
        + '<th style="text-align:left">N°</th><th style="text-align:left">Patient</th>'
        + '<th style="text-align:center">Âge</th><th style="text-align:left">Prescripteur</th>'
        + '<th style="text-align:left">Examens</th><th style="text-align:right">Payé</th>'
        + '</tr></thead><tbody>'
        + (c.detail.length
            ? c.detail.map(d =>
                '<tr style="border-bottom:1px solid #e5e5e5">'
                + '<td>' + escHTML(d.dossier) + '</td>'
                + '<td>' + escHTML(d.nom) + '</td>'
                + '<td style="text-align:center">' + escHTML(d.age) + '</td>'
                + '<td>' + escHTML(d.prescripteur) + '</td>'
                + '<td>' + escHTML(d.examens)
                + (d.regularisation ? ' <em style="font-size:8pt">(régul.)</em>' : '') + '</td>'
                + '<td style="text-align:right">' + _fcfa(d.montant) + '</td></tr>').join('')
            : '<tr><td colspan="6" style="font-style:italic">Aucun encaissement ce jour.</td></tr>')
        + '</tbody><tfoot><tr style="border-top:2px solid #000;font-weight:800">'
        + '<td colspan="5">TOTAL</td><td style="text-align:right">' + _fcfa(c.total) + '</td>'
        + '</tr></tfoot></table>')

    + bloc('Répartition par analyse',
        '<table style="width:100%;font-size:10.5pt;border-collapse:collapse">'
        + '<thead><tr><th style="text-align:left">Analyse</th><th style="text-align:right">Nombre</th>'
        + '<th style="text-align:right">Montant dossier</th></tr></thead><tbody>'
        + rangs(c.parType, true) + '</tbody></table>')

    // Ces deux rubriques s'impriment même vides : une rubrique qui
    // n'apparaît que lorsqu'elle est mauvaise finit par être lue comme une
    // accusation, et on cesse de l'imprimer.
    + bloc('Monnaie promise et non rendue',
        listeSimple(c.monnaieDue, 'Aucune monnaie en attente — tout a été rendu.')
        + (c.totalMonnaieDue ? '<div style="text-align:right;font-weight:800;margin-top:4px">Total dû : '
            + _fcfa(c.totalMonnaieDue) + '</div>' : ''))

    + bloc('Dossiers non encaissés',
        listeSimple(c.impayes, 'Aucun — tous les dossiers du jour ont été encaissés.')
        + (c.totalImpaye ? '<div style="text-align:right;font-weight:800;margin-top:4px">Total : '
            + _fcfa(c.totalImpaye) + '</div>' : ''))

    // ✅ v13.89 — Les rubriques « hors recette » ne s'impriment plus : le
    // laboratoire veut un document qui ne parle QUE de la recette. Les
    // montants restent calculés et consultables à l'écran par l'admin,
    // mais ils ne figurent plus sur la pièce signée.

    + '<div style="margin-top:26px;display:flex;gap:30px">'
    + ['Le caissier', 'Le responsable'].map(r =>
        '<div style="flex:1"><div style="font-size:10pt;font-weight:700">' + r + '</div>'
        + '<div style="font-size:8.5pt;color:#666">Nom et signature</div>'
        + '<div style="border-bottom:1px solid #000;height:46px"></div></div>').join('')
    + '</div>'

    + '<div style="margin-top:18px;font-size:8pt;color:#555;text-align:center;'
    + 'border-top:1px solid #ccc;padding-top:6px">'
    + 'Édité le ' + now.toLocaleDateString('fr-FR', { timeZone: 'Africa/Abidjan' }) + ' à '
    + now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' })
    + ' par ' + escHTML(_currentUser?.username || '?')
    + ' · Document interne du laboratoire CPMI Grand-Bassam</div>';

  let printDiv = document.getElementById('print-render');
  if (!printDiv) {
    printDiv = document.createElement('div');
    printDiv.id = 'print-render';
    document.body.appendChild(printDiv);
  }
  printDiv.innerHTML = html;
  cadrerImpression(printDiv);   // sans l'adresse du site dans les marges
  window.print();
}
