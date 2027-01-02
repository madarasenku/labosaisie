/* ═══════════════════════════════════════════════════════════════
   LaboSaisie CPMI — supabase-db.js
   Extrait de index.html (v13.70). Chargé en script classique, PAS en
   module ES : les gestionnaires inline du HTML (onclick="…") résolvent
   les fonctions dans la portée globale. L'ordre des balises <script>
   dans index.html doit être conservé.
   ═══════════════════════════════════════════════════════════════ */

// ✅ v13.259 — Lien d'un code QR (?share=…) : page de vérification PUBLIQUE.
//   Le patient, un médecin, quiconque scanne sans compte ne doit pas être
//   renvoyé vers la connexion du laboratoire ; l'application ne démarre pas
//   (seule la fiche de vérification, sans aucun résultat, s'affiche).
const MODE_VERIFICATION = /[?&]share=/.test(window.location.search);
(function checkAuth() {
  if (MODE_VERIFICATION) return;
  const SESSION_KEY_CHECK = 'labo_session_user';
  const raw = localStorage.getItem(SESSION_KEY_CHECK);
  if (!raw) { window.location.replace('login.html'); return; }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.expiresAt || Date.now() > parsed.expiresAt || !parsed.id || !parsed.token) {
      localStorage.removeItem(SESSION_KEY_CHECK);
      window.location.replace('login.html');
    }
  } catch(e) { window.location.replace('login.html'); }
})();

const SUPABASE_URL = 'https://uvxxbihlagfncraokqlg.supabase.co';
const SUPABASE_KEY = 'sb_publishable_RPgz6piVcNONZOOcLmOCQw_5YPxZTd6';

// ── URL publique de l'application (pour les QR codes de vérification) ──
// Remplacez par votre propre URL si vous hébergez l'app (GitHub Pages, Netlify…)
// Exemple : 'https://mon-labo.github.io/labosaisie'
const APP_PUBLIC_URL = (() => {
  const u = window.location;
  return u.origin + u.pathname.replace(/\/[^/]*$/, '') + '/index.html';
})();

// Initialisation robuste : vérifie que la librairie est chargée
let _sb = null;
function initSupabase() {
  if (!window.supabase || !window.supabase.createClient) {
    console.error('[LaboSaisie] Librairie Supabase non chargée (vérifiez votre connexion internet).');
    return false;
  }
  // ✅ v13.36 — Ces identifiants SONT ceux de production du CPMI (pas des placeholders).
  // L'ancien avertissement « configuration par défaut » était un faux positif → retiré.
  try {
    _sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    return true;
  } catch(e) {
    console.error('[LaboSaisie] Erreur création client Supabase:', e);
    return false;
  }
}
initSupabase();

// ✅ v13.246/248/249 — Enregistrement commun d'une configuration partagée
//   (tarifs, catalogue, valeurs de référence).
//   • Le poste est écrit d'abord, puis le serveur.
//   • Refus du serveur OU erreur du serveur (statut ≥ 400 : fonction absente,
//     session expirée, exception SQL…) → le poste revient exactement à l'état
//     d'avant, message rouge. Sinon ce poste facturerait un prix que les
//     autres n'ont pas (v13.75).
//   • Serveur injoignable (statut 0, passerelle 502/503/504, délai dépassé,
//     pas de client) → la valeur reste sur ce poste (cache hors-ligne),
//     message neutre explicite. La connexion suivante recharge la base.
//   ✅ v13.249 —
//   • File d'attente PAR DONNÉE : deux enregistrements des tarifs (prix, puis
//     ajout d'un examen…) ne se chevauchent plus. `valeur` peut être une
//     fonction : elle est calculée au moment où vient son tour, donc à partir
//     de l'état RÉEL (confirmé ou restauré), jamais d'un état non confirmé.
//   • Au bout de 20 s la requête est ANNULÉE (pas seulement ignorée) : aucune
//     réponse tardive ne peut plus arriver après coup, et la file avance.
//   • Le retour en arrière part de la MÉMOIRE du poste (et non du stockage
//     local, absent en navigation privée ou si la mémoire est pleine), et
//     n'efface jamais une écriture plus récente.
//   Toute écriture d'une configuration partagée passe par ici (remises à
//   zéro comprises) : rien ne l'écrit en dehors de la file.
//   Renvoie 'ok' | 'local' | 'refus'. `muet` : n'affiche que les refus.
let _DELAI_CONFIG_MS = 20000;            // let : réglable par les tests

/** Appel RPC borné dans le temps : au-delà du délai, la requête est annulée et
 *  { delai: true } est rendu. Les exceptions du client remontent à l'appelant. */
async function _rpcAvecDelai(rpc, params, ms = _DELAI_CONFIG_MS) {
  const ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
  let minuteur = null;
  try {
    let req = _sb.rpc(rpc, params);
    if (ctrl && req && typeof req.abortSignal === 'function') req = req.abortSignal(ctrl.signal);
    return await Promise.race([req, new Promise(res => {
      minuteur = setTimeout(() => { res({ delai: true }); if (ctrl) ctrl.abort(); }, ms);
    })]);
  } finally { clearTimeout(minuteur); }
}

/** Le serveur n'a pas pu répondre (≠ il a refusé). */
function _serveurInjoignable(rep) {
  if (!rep || rep.delai) return true;
  const st = rep.status;
  return !!rep.error && (!st || st === 502 || st === 503 || st === 504);
}

const _filesConfig = {};
function _enregistrerConfig(opts) {
  const tour = (_filesConfig[opts.cle] || Promise.resolve()).then(() => _enregistrerConfigMaintenant(opts));
  _filesConfig[opts.cle] = tour.catch(() => {});
  return tour;
}
async function _enregistrerConfigMaintenant({ cle, valeur, lireCache, setCache, rpc, params, libelles, apresLocal, muet }) {
  const v = (typeof valeur === 'function') ? valeur() : valeur;
  const avantMem = lireCache();
  let avantLocal = null;
  try { avantLocal = localStorage.getItem(cle); } catch (e) {}
  setCache(v);
  try { localStorage.setItem(cle, JSON.stringify(v)); } catch (e) {}
  if (apresLocal) { try { apresLocal(); } catch (e) {} }
  const local = (msg) => { if (!muet) toast(msg, ''); return 'local'; };
  if (typeof _sb === 'undefined' || !_sb) return local(libelles.horsLigne);
  let rep;
  try { rep = await _rpcAvecDelai(rpc, params(v)); }
  catch (e) { return local(libelles.horsLigne); }
  if (_serveurInjoignable(rep)) return local(libelles.injoignable);
  const { data, error, status } = rep;
  if (!error && data === 'ok') { if (!muet && libelles.ok) toast(libelles.ok, 'ok'); return 'ok'; }
  // Retour en arrière, sauf si la mémoire a été réécrite pendant l'envoi
  //   (rechargement depuis la base) : l'écriture la plus récente l'emporte.
  if (lireCache() === v) {
    setCache(avantMem);
    try { if (avantLocal === null) localStorage.removeItem(cle); else localStorage.setItem(cle, avantLocal); } catch (e) {}
  }
  const raison = error ? 'erreur du serveur (' + (error.message || status) + ')'
               : data === 'forbidden' ? 'modification non autorisée pour ce compte' : String(data);
  toast(libelles.refus + ' : ' + raison, 'err');
  return 'refus';
}

// ✅ v13.248 — Une action à la fois : le bouton qui l'a lancée (et ses
//   jumeaux) est désactivé jusqu'à la fin. Un double clic ne crée plus de
//   doublon et n'envoie plus deux requêtes.
//   Une demande arrivée pendant ce temps (bouton redessiné entre-temps,
//   confirmation donnée pendant l'envoi) est signalée, jamais ignorée en silence.
//   ✅ v13.249 — `cle` / `motif` : un verrou plus fin que le nom de l'action
//   (ex. un par examen supprimé), et les seuls boutons correspondants.
const _actionsEnCours = {};
async function _uneSeuleFois(nom, fn, { cle = nom, motif = nom + '(' } = {}) {
  if (_actionsEnCours[cle]) { toast('Enregistrement en cours, réessayez dans un instant', ''); return; }
  _actionsEnCours[cle] = true;
  const boutons = [...document.querySelectorAll('[onclick*="' + motif + '"]')];
  boutons.forEach(b => { b.disabled = true; });
  try { return await fn(); }
  finally { _actionsEnCours[cle] = false; boutons.forEach(b => { b.disabled = false; }); }
}

// Cache local pour affichage instantané ; toujours resynchronisé avec Supabase
let _dbCache = [];

// ✅ v13.31 — Corbeille : mode admin affichant les fiches supprimées (soft-delete)
let _filterCorbeille = false;

// ✅ v13.32 — Fiches verrouillées : section admin dédiée (les fiches 🔒 disparaissent
// de la vue normale pour tout le monde, y compris leur propriétaire).
let _filterVerrouillees = false;

// ✅ v13.128 — Jour d'un dossier verrouillé ? (pour la vue spectateur)
function _jourDeDossier(r) {
  // ✅ Journée de SERVICE (une garde = une journée), comme jour_dossier() côté base.
  if (typeof posteInfoDossier === 'function') {
    const j = posteInfoDossier(r).jour;
    if (j) return j;
  }
  return (r.patient && r.patient.date) || String(r.savedAt || r.created_at || r.createdAt || '').slice(0, 10);
}
function _jourDossierVerrouille(r) {
  return (typeof jourVerrouille === 'function') && jourVerrouille(_jourDeDossier(r));
}

// ✅ v13.204 — Auteurs dont les dossiers restent PRIVÉS vis-à-vis des SPECTATEURS
// (mais restent visibles des agents, du caissier et de l'admin). Figé : « nadia »
// et « admin ». L'admin peut rendre un dossier visible aux spectateurs en
// changeant son auteur (voir changerAuteurDossier). Comparaison insensible à la
// casse et aux espaces. Cette règle est AUSSI appliquée côté serveur
// (get_resultats_light) : le client ne fait que la refléter.
const _AUTEURS_CACHES_SPECTATEUR = ['nadia', 'admin'];
function _auteurCacheSpectateur(r) {
  return _AUTEURS_CACHES_SPECTATEUR.includes(String(r && r.createdBy || '').trim().toLowerCase());
}

function getDB() {
  // ✅ v13.33 — Corbeille : admin voit soft+hard deleted, agent voit ses soft-delete
  if (_filterCorbeille) {
    const uid = _currentUser?.username;
    if (isAdmin()) return _dbCache.filter(r => !!r.deletedAt || !!r._hardDeleted);
    return _dbCache.filter(r => !!r.deletedAt && !r._hardDeleted && r.deletedBy === uid);
  }
  // ✅ v13.213 — Vue « Masqués » : un dossier masqué sort de l'historique courant
  //   mais reste RETROUVABLE ici par TOUTE l'équipe (admin, caissier et tous les
  //   agents), pas seulement par celui qui l'a masqué. Seul le SPECTATEUR n'y a
  //   pas accès. Démasquer reste réservé à l'auteur du masquage et à l'admin.
  if (_filterVerrouillees) {
    if (isSpectateur()) return [];
    return _dbCache.filter(r => !r.deletedAt && !r._hardDeleted && !!r.restrictedBy);
  }
  // ✅ v13.91 — Les bilans prénatals internes redeviennent visibles de tous.
  // Les avoir masqués (v13.89) les sortait aussi de « À encaisser » : le
  // caissier ne pouvait plus encaisser la patiente. Un dossier qu'on ne voit
  // pas est un dossier qu'on ne peut pas traiter.
  //
  // ✅ v13.204 — Le SPECTATEUR voit IMMÉDIATEMENT le travail de l'équipe
  //   (dossiers non masqués, non supprimés), SAUF ceux créés par Nadia ou par
  //   l'admin. La clôture de journée ne gate plus sa vue : le flux est en temps
  //   réel. (Avant v13.204 : uniquement les journées verrouillées.)
  if (isSpectateur())
    return _dbCache.filter(r => !r.deletedAt && !r._hardDeleted && !r.restrictedBy && !_auteurCacheSpectateur(r));
  // Admin/Caissier : fiches actives (sans soft-delete ni hard-delete ni masquées)
  if (isAdmin() || isCaissier())
    return _dbCache.filter(r => !r.deletedAt && !r._hardDeleted && !r.restrictedBy);
  // ✅ Agent : voit le travail de l'ÉQUIPE sur les journées NON verrouillées
  //   (le serveur ne lui envoie que celles-là). Les calculs (Caisse/Stats)
  //   restent personnels : voir getCalcDB.
  // ✅ v13.213 — Un dossier masqué sort de l'historique courant pour TOUS les
  //   agents (y compris celui qui l'a masqué) : il n'apparaît plus que dans la
  //   vue « Masqués ». Avant, le masqueur le gardait dans sa liste normale.
  const uid = _currentUser?.username;
  if (!uid) return [];
  return _dbCache.filter(r => !r.deletedAt && !r._hardDeleted && !r.restrictedBy);
}

// ✅ v13.150 — Retrouve un dossier pour l'IMPRESSION / EXPORT, y compris s'il est
// MASQUÉ (getDB() l'exclut). Accessible à l'admin, au créateur et à celui qui l'a
// masqué. Permet d'imprimer/exporter un compte rendu depuis une fiche masquée.
function recordForOutput(id) {
  let r = getDB().find(x => x.id === id);
  if (r) return r;
  // ✅ v13.249 — règle unique, partagée avec la grille (ui-auth.js).
  return _dbCache.find(x => x.id === id && !x.deletedAt && !x._hardDeleted && x.restrictedBy
                            && peutOuvrirFicheMasquee(x)) || null;
}

/**
 * Un bilan prénatal INTERNE alimente le cahier jaune. Conservé comme
 * repère, mais il n'exclut plus rien : voir la note ci-dessous.
 */
function estCahierJaune(r) {
  return !!(r && typeof estBPN === 'function' && estBPN(r)
            && (r.patient?.medecin || '') !== 'EXTERNE');
}

// ✅ v13.32 — Fiches verrouillées toujours exclues des calculs (elles ont leur propre total
// dans la section admin « Fiches verrouillées »).
//
// ✅ v13.91 — Les bilans prénatals internes en avaient été exclus (v13.89),
// puis remis. Le motif du retour en arrière mérite d'être retenu : les
// masquer les faisait disparaître de « À encaisser », donc le caissier ne
// pouvait plus prendre les 10 000 FCFA de la patiente et le dossier restait
// impayé pour toujours, invisible même des listes d'impayés. Le cahier jaune
// suit ce qui est DÛ AU PERSONNEL ; il ne retire rien de la caisse.
function isExcludedFromCalc(r) {
  return !!(r && r.restrictedBy);
}

// ✅ v13.34 — Tableau de bord : synthèse du jour, affichée en haut de la Saisie
// ✅ v13.167 — Âge saisi en NOMBRE + UNITÉ (ans / mois / jours). À chaque
//   changement du nombre ou de l'unité, on rafraîchit les valeurs de référence
//   (le profil dépend de l'âge en années) et le montant, et on affiche un rappel
//   lisible sous le champ. Plus de date de naissance.
function onAgeInput() {
  const cnt = document.getElementById('p_age')?.value;
  const unit = document.getElementById('p_age_unit')?.value || 'ans';
  const lblEl = document.getElementById('p_age_label');
  if (lblEl) {
    lblEl.textContent = (cnt !== '' && cnt != null && !isNaN(parseFloat(cnt)))
      ? '→ ' + parseFloat(cnt) + ' ' + unit : '';
  }
  updateAllRefs(); updateMontantCurrent();
}
// Valeur d'âge à ENREGISTRER : nombre nu pour les années (« 26 », rétro-compatible),
// « 3 mois » / « 10 jours » pour les autres unités. '' si non saisi.
function ageSaisi() {
  const cnt = document.getElementById('p_age')?.value;
  if (cnt === '' || cnt == null || isNaN(parseFloat(cnt))) return '';
  const n = parseFloat(cnt);
  const unit = document.getElementById('p_age_unit')?.value || 'ans';
  return unit === 'ans' ? String(n) : n + ' ' + unit;
}

function renderDashboard() {
  const host = document.getElementById('dashboard-cards');
  if (!host) return;

  const today = new Date().toISOString().slice(0, 10);
  const calcDB = (typeof getCalcDB === 'function' ? getCalcDB() : _dbCache) || [];
  const dujour = calcDB.filter(r => (r.patient?.date || (r.savedAt || '').slice(0, 10)) === today);

  const nbJour     = dujour.length;
  const recetteJour = dujour.reduce((s, r) => s + (r.montant || 0), 0);
  const enAttente  = calcDB.filter(r => getStatut(r.id) === 'attente').length;

  // Service le plus fréquent aujourd'hui
  const svcCount = {};
  dujour.forEach(r => {
    const s = (r.patient?.service || '').trim();
    if (s) svcCount[s] = (svcCount[s] || 0) + 1;
  });
  const topSvc = Object.entries(svcCount).sort((a, b) => b[1] - a[1])[0];

  const card = (icon, label, value, color) =>
    '<div style="background:var(--surface,#fff);border:1px solid var(--border);border-left:4px solid ' + color + ';'
    + 'border-radius:12px;padding:12px 14px;box-shadow:0 1px 3px rgba(11,37,69,.06)">'
    + '<div style="font-size:11px;color:var(--text-muted);font-weight:600;text-transform:uppercase;letter-spacing:.3px;margin-bottom:4px">' + icon + ' ' + label + '</div>'
    + '<div style="font-size:20px;font-weight:800;color:' + color + '">' + value + '</div></div>';

  host.innerHTML =
      card('📋', 'Fiches du jour', nbJour, '#0096c7')
    + card('💰', 'Recette du jour', recetteJour.toLocaleString('fr-FR') + ' F', '#15803d')
    + card('⏳', 'En attente', enAttente, '#d97706')
    + card('🏥', 'Service phare', topSvc ? esc(topSvc[0]) + ' (' + topSvc[1] + ')' : '—', '#0b2545');

  // ✅ v13.43 — Alerte dossiers en attente depuis > 48 h
  renderAlerteAnciens(calcDB);
}

// ✅ v13.43 — Bannière d'alerte : dossiers non rendus depuis plus de 48 h.
// Aide l'équipe à ne pas oublier un patient dont le résultat traîne.
function renderAlerteAnciens(calcDB) {
  const host = document.getElementById('alerte-anciens');
  if (!host) return;
  const SEUIL_H = 48;
  const now = Date.now();
  const anciens = (calcDB || []).filter(r => {
    const st = getStatut(r.id);
    if (st === 'rendu') return false;
    const t = new Date(r.created_at || r.savedAt || 0).getTime();
    if (!t) return false;
    return (now - t) / 36e5 >= SEUIL_H;
  }).sort((a, b) => new Date(a.created_at || a.savedAt || 0) - new Date(b.created_at || b.savedAt || 0));

  if (!anciens.length) { host.style.display = 'none'; host.innerHTML = ''; return; }

  const apercu = anciens.slice(0, 3).map(r => {
    const p = r.patient || {};
    const t = new Date(r.created_at || r.savedAt || 0).getTime();
    const jours = Math.floor((now - t) / 864e5);
    const age = jours >= 1 ? jours + ' j' : Math.floor((now - t) / 36e5) + ' h';
    return '<button onclick="openDossierFromAlerte(' + r.id + ')" '
      + 'style="display:inline-flex;align-items:center;gap:6px;background:#fff;border:1px solid #fca5a5;'
      + 'border-radius:99px;padding:3px 11px;font-size:12px;font-weight:600;color:#991b1b;cursor:pointer;font-family:inherit">'
      + esc((p.nom || '—').toUpperCase()) + ' <span style="opacity:.7">· ' + esc(p.dossier || '') + ' · ' + age + '</span></button>';
  }).join('');
  const reste = anciens.length > 3 ? ' <span style="opacity:.8">+ ' + (anciens.length - 3) + ' autre(s)</span>' : '';

  host.style.display = 'block';
  host.innerHTML =
    '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">'
    + '<span style="font-weight:800;font-size:13.5px;color:#991b1b;white-space:nowrap">⏰ ' + anciens.length + ' dossier(s) en attente > 48 h</span>'
    + '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' + apercu + reste + '</div>'
    + '<button onclick="showView(\'historique\')" style="margin-left:auto;background:#991b1b;color:#fff;border:none;border-radius:8px;padding:5px 13px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;white-space:nowrap">Voir l\'historique</button>'
    + '</div>';
}

function openDossierFromAlerte(id) {
  showView('historique');
  setTimeout(() => { if (typeof showEditUnifie === 'function') showEditUnifie(id); }, 180);
}

function getCalcDB() {
  // Base de calcul : Caisse, Statistiques, Ristournes, rapport PDF.
  // Une seule règle décide de l'exclusion : isExcludedFromCalc.
  const vivante = r => !r.deletedAt && !r._hardDeleted && !isExcludedFromCalc(r);
  // ✅ v13.209 — Le spectateur partage le même total que l'admin (caisse/stats).
  //   Les dossiers nadia/admin restent cachés dans l'historique (getDB) mais comptent
  //   dans les calculs financiers pour cohérence du « point du mois ».
  if (isSpectateur()) return _dbCache.filter(vivante);
  // ✅ v13.248 — Le responsable tient la caisse de son équipe : il compte toutes
  //   les fiches reçues (le serveur ne lui envoie déjà que celles de son équipe).
  //   Sans cela, sa caisse, ses statistiques et ses ristournes ne comptaient
  //   que ses propres saisies.
  if (isAdmin() || isCaissier() || isResponsable()) return _dbCache.filter(vivante);
  const uid = _currentUser?.username;
  if (!uid) return [];
  return _dbCache.filter(r => vivante(r) && r.createdBy === uid);
}

// Stub conservé pour compatibilité (anciens appels éventuels)
function toggleClesComptabilite() {}
function updateClesToggleUI() {
  const box = document.getElementById('caisse-cles-toggle');
  if (box) box.style.display = 'none';
}


// ── Loading overlay ──────────────────────────────────────────────────
function showLoading(msg) {
  const el = document.getElementById('loading-overlay');
  const lb = document.getElementById('loading-label');
  if (lb) lb.textContent = msg || 'Chargement…';
  if (el) el.classList.add('active');
  if (el && typeof savoirMontrer === 'function') { try { savoirMontrer(el); } catch (e) {} }   // ✅ v13.293 — fiche santé (js/savoir.js)
}
function hideLoading() {
  const el = document.getElementById('loading-overlay');
  if (el) el.classList.remove('active');
  if (el && typeof savoirCacher === 'function') { try { savoirCacher(el); } catch (e) {} }
}

// ✅ v13.275 — UN SEUL chargement à la fois. Au démarrage, plusieurs écrans
//   demandaient la liste en même temps (accueil, Historique, caisse…) et chacun
//   la téléchargeait en entier : 2 à 3 fois les 3,6 Mo de la liste, d'où un
//   chargement lent. Une lecture simple rejoint le chargement en cours ; une
//   lecture FORCÉE (après un enregistrement) attend la fin du chargement en cours
//   puis en relance un seul, partagé entre tous ceux qui l'ont demandé — elle
//   voit donc bien ce qui vient d'être écrit.
let _refreshEnCours = null, _refreshSuivant = null;
function refreshDB(force) {
  if (!force && _dbCache.length) return Promise.resolve(_dbCache);
  const lancer = f => {
    const p = _refreshDBUneFois(f).finally(() => {
      if (_refreshEnCours === p) _refreshEnCours = null;
      window.__listeChargee = true;       // ✅ v13.288 — première lecture terminée (js/voeux.js)
    });
    _refreshEnCours = p;
    return p;
  };
  if (!_refreshEnCours) return lancer(force);
  if (!force) return _refreshEnCours;
  if (!_refreshSuivant) {
    const apres = _refreshEnCours;
    _refreshSuivant = (async () => {
      try { await apres; } catch (e) { /* le suivant repart de zéro */ }
      _refreshSuivant = null;
      return lancer(true);
    })();
  }
  return _refreshSuivant;
}

async function _refreshDBUneFois(force) {
  // ✅ v13.68 — CHARGEMENT COMPLET, filtrage côté client.
  //
  //   Avant (v13.28 → v13.67), on ne demandait au serveur que la période
  //   affichée dans l'Historique (par défaut « ce mois »). Le cache ne
  //   contenait donc QUE le mois courant, alors que les Ristournes, les
  //   Statistiques et le rapport PDF ont chacun leur propre sélecteur de
  //   mois : choisir un mois passé ne déclenchait aucun rechargement et
  //   renvoyait « Aucune activité » alors que les fiches existaient bien.
  //
  //   On charge maintenant toutes les fiches en métadonnées légères
  //   (p_limit 20000, sans filtre de date) et chaque vue filtre son cache
  //   via filterByDateRange / le préfixe de mois. L'Historique reste
  //   correct : renderHistory() applique filterByDateRange sur les champs
  //   de date que setHistPeriode alimente.
  if (!force && _dbCache.length) return _dbCache;
  if (!navigator.onLine) return _dbCache;
  // ✅ v13.254 — Repère de synchronisation pris AVANT le chargement : ce qui
  //   change pendant le chargement sera rattrapé par synchroniserPostes().
  // ✅ v13.286 — Au démarrage, la liste a déjà été demandée (voir amorcerChargement).
  const amorce = force ? null : await _amorcePrendre();
  if (_syncDepuis === null) await _syncRepere();
  const repereAvant = _syncDepuis;
  let data, error;
  try {
    // ✅ v13.266 — Par pages : le serveur coupait à 1 000 dossiers (les plus récents).
    ({ data, error } = (amorce && await amorce.liste)
      || await rpcToutesLesLignes('get_resultats_light', { p_token: TK(), p_limit: 20000 }, TRI_JOUR_DESC));
  } catch (e) {
    if (isNetworkError(e)) return _dbCache;
    console.error('Erreur de chargement Supabase:', e);
    toast('Impossible de charger les données distantes', 'err');
    return _dbCache;
  }
  if (error) {
    console.error('Erreur de chargement Supabase:', error);
    toast('Impossible de charger les données distantes', 'err');
    return _dbCache;
  }
  const pendings = _dbCache.filter(r => r._pending); // conserver les fiches en attente
  const ancienCache = _dbCache;
  _dbCache = (data || []).map(row => ({
    id: row.id, type: row.type, patient: row.patient,
    resultats: row.resultats || {}, savedAt: row.created_at,
    createdBy: row.created_by, montant: row.montant || 0,
    prescripteur_id: row.prescripteur_id,
    est_bpn: row.est_bpn || false,
    restrictedBy: row.restricted_by || null, // présent si le RPC retourne la colonne
    _light: true,
  })).concat(pendings);
  // Une synchronisation appliquée PENDANT ce chargement vient d'être écrasée par
  // un instantané plus ancien : on revient au repère pris avant le chargement
  // pour que synchroniserPostes() la rejoue (sinon _syncVus la croirait appliquée).
  if (repereAvant !== null) {
    if (_syncDepuis !== null && _syncDepuis > repereAvant) _syncDepuis = repereAvant;
    _syncVus.forEach((maj, id) => { if (maj > repereAvant) _syncVus.delete(id); });
  }
  if (typeof buildPatientCache === 'function') buildPatientCache();
  if (typeof refreshMedecinDatalist === 'function') refreshMedecinDatalist();
  if (typeof updateHistoriqueBadge === 'function') updateHistoriqueBadge();

  // ✅ v13.30 — Merger les restrictions depuis un RPC dédié.
  // Nécessaire car get_resultats_light a été créé avant la colonne restricted_by
  // et ne la retourne pas forcément. On récupère les fiches restreintes séparément
  // et on met à jour le cache, ce qui rend getDB() fonctionnel pour tous les profils.
  // ✅ v13.270 — get_resultats_light ne dit NI le masquage NI la corbeille. Si
  //   leur lecture échouait, le cache venait d'être reconstruit à neuf : le
  //   commentaire « on garde la valeur courante » était faux, et les dossiers
  //   en corbeille repassaient actifs (comptés en caisse et en statistiques)
  //   sans un mot. On réessaie une fois, puis on reprend les valeurs connues
  //   avant le rechargement et on prévient.
  const lireEtat = async nom => {
    const deja = amorce && await amorce[nom];
    if (deja) return deja.data;
    for (let essai = 0; essai < 2; essai++) {
      try {
        const { data: lignes, error: err } = await rpcToutesLesLignes(nom, { p_token: TK() });
        if (!err && Array.isArray(lignes)) return lignes;
      } catch (e) { /* nouvel essai, puis valeurs connues */ }
    }
    return null;
  };
  const anciens = new Map((ancienCache || []).map(r => [r.id, r]));
  const reprendre = champs => _dbCache.forEach(r => {
    const a = anciens.get(r.id);
    if (!r._pending) champs.forEach(c => { r[c] = a ? (a[c] == null ? null : a[c]) : null; });
  });
  let etatIncertain = false;

  // ✅ v13.266 — Liste complète : tronquée, des fiches masquées auraient été
  //   affichées comme non masquées (et une erreur ne touche plus au cache).
  // ✅ v13.275 — Masquage, corbeille et journées verrouillées se lisent EN MÊME
  //   TEMPS (elles ne dépendent pas les unes des autres) : trois files d'attente
  //   en moins au démarrage. Les résultats sont appliqués dans le même ordre.
  const pClotures = (async () => {
    try { if (typeof chargerClotures === 'function') await chargerClotures(); } catch (e) {}
  })();
  const [rests, delRows] = await Promise.all([
    lireEtat('get_restriction_status'), lireEtat('get_deleted_status'),
  ]);
  if (rests) {
    const restrictMap = {};
    rests.forEach(x => { if (x.id) restrictMap[x.id] = x.restricted_by || null; });
    _dbCache.forEach(r => {
      // Si le RPC dédié retourne une info, elle prime sur la valeur éventuelle du cache
      if (restrictMap[r.id] !== undefined) r.restrictedBy = restrictMap[r.id];
      // Si l'id n'est pas dans la map → fiche non restreinte
      else if (!r._pending) r.restrictedBy = null;
    });
  } else { reprendre(['restrictedBy']); etatIncertain = true; }

  // ✅ v13.31 — Merger le statut soft-delete depuis get_deleted_status
  if (delRows) {
    const delMap = {};
    delRows.forEach(x => { if (x.id) delMap[x.id] = { deletedAt: x.deleted_at, deletedBy: x.deleted_by }; });
    _dbCache.forEach(r => {
      if (delMap[r.id]) { r.deletedAt = delMap[r.id].deletedAt; r.deletedBy = delMap[r.id].deletedBy; }
      else if (!r._pending) { r.deletedAt = null; r.deletedBy = null; }
    });
  } else { reprendre(['deletedAt', 'deletedBy']); etatIncertain = true; }
  if (etatIncertain) {
    toast('⚠️ Corbeille ou dossiers masqués non relus — les chiffres peuvent être faux pour les dossiers récents. Rechargez la page.', 'err');
  }

  // ✅ v13.128 — Rafraîchir la liste des journées verrouillées (le spectateur
  // ne voit que celles-ci ; les autres profils en ont besoin pour l'affichage).
  await pClotures;

  return _dbCache;
}

// ════════ ✅ v13.254 — SYNCHRONISATION ENTRE POSTES ════════
//   Avant : chaque poste chargeait la liste des dossiers UNE fois, au démarrage.
//   Un patient enregistré sur un autre poste n'apparaissait qu'après avoir
//   rechargé la page. Désormais, toutes les 30 s (et au retour sur l'onglet),
//   le poste demande au serveur ce qui a changé depuis sa dernière visite
//   (get_resultats_depuis) et ne recharge QUE ces dossiers (get_resultats_ids,
//   mêmes droits que la liste complète). Coût : une très petite requête quand
//   rien ne change. L'écran ouvert est rafraîchi, sauf pendant une saisie
//   (fenêtre ouverte, saisie en série, enregistrement en cours) : il le sera
//   juste après.
let _syncDepuis = null;                 // dernier numéro de modification connu
const _syncVus = new Map();             // id → numéro déjà appliqué
let _syncEnCours = false, _syncRerenduEnAttente = false, _syncTimer = null;
const _SYNC_INTERVALLE_MS = 30000;

// ✅ v13.286 — DÉMARRAGE PLUS RAPIDE : la liste des dossiers est demandée dès que
//   ce fichier est lu, pendant que le navigateur charge les ~35 fichiers suivants,
//   au lieu d'attendre qu'ils soient tous prêts. Mêmes appels, mêmes droits, dans
//   le même ordre que _refreshDBUneFois : le repère D'ABORD, puis la liste, le
//   masquage et la corbeille ensemble — tout changement survenu après le repère
//   est rattrapé par synchroniserPostes(). Ne sert qu'UNE fois, au tout premier
//   chargement ; au moindre doute (erreur, délai, autre jeton) on l'ignore et le
//   chargement normal a lieu.
let _amorce = null;
const _AMORCE_VALIDITE_MS = 30000;
function amorcerChargement() {
  try {
    if (MODE_VERIFICATION || !_sb || !navigator.onLine) return;
    const s = JSON.parse(localStorage.getItem('labo_session_user') || 'null');
    if (!s || !s.token || !(Date.now() < s.expiresAt)) return;
    const jeton = s.token;
    const lire = (nom, params, tri) => rpcToutesLesLignes(nom, Object.assign({ p_token: jeton }, params), tri)
      .then(x => (x && !x.error && Array.isArray(x.data)) ? x : null).catch(() => null);
    const repere = (async () => {
      const { data } = await _sb.rpc('get_resultats_depuis', { p_token: jeton, p_depuis: null });
      return (data && data.maj != null && !data.erreur) ? Number(data.maj) : null;
    })().catch(() => null);
    const apres = f => repere.then(m => m === null ? null : f());
    _amorce = {
      jeton, debut: Date.now(), repere,
      liste: apres(() => lire('get_resultats_light', { p_limit: 20000 }, TRI_JOUR_DESC)),
      get_restriction_status: apres(() => lire('get_restriction_status')),
      get_deleted_status: apres(() => lire('get_deleted_status')),
    };
  } catch (e) { _amorce = null; }
}

/** Le chargement lancé d'avance, s'il est utilisable ; null sinon. */
async function _amorcePrendre() {
  const a = _amorce;
  _amorce = null;
  if (!a || a.jeton !== TK() || Date.now() - a.debut > _AMORCE_VALIDITE_MS) return null;
  const maj = await a.repere;
  // Un repère déjà posé peut être plus récent que cette liste : on ne la prend pas.
  if (maj === null || _syncDepuis !== null) return null;
  _syncDepuis = maj;
  return a;
}

async function _syncRepere() {
  try {
    const { data } = await _sb.rpc('get_resultats_depuis', { p_token: TK(), p_depuis: null });
    if (data && data.maj != null && !data.erreur) _syncDepuis = Number(data.maj);
  } catch (e) { /* réessayé au prochain passage */ }
}

function _syncAppliquer(ids, d) {
  const lignes = new Map((d.lignes || []).map(row => [Number(row.id), row]));
  const restr = new Map((d.restreintes || []).map(x => [Number(x.id), x.restricted_by || null]));
  const supp = new Map((d.supprimees || []).map(x => [Number(x.id), x]));
  const moi = _currentUser?.username;
  let nouveaux = 0;
  ids.forEach(id => {
    // Modification locale en attente (file hors-ligne) : elle prime et sera
    // rejouée par flushSyncQueue ; ajouter la version serveur ferait un doublon.
    if (_dbCache.some(r => r.id === id && r._pending)) return;
    const idx = _dbCache.findIndex(r => r.id === id);
    const row = lignes.get(id);
    if (!row) { if (idx >= 0) _dbCache.splice(idx, 1); return; }      // plus visible pour ce compte
    const s = supp.get(id);
    const rec = {
      id: row.id, type: row.type, patient: row.patient,
      resultats: row.resultats || {}, savedAt: row.created_at,
      createdBy: row.created_by, montant: row.montant || 0,
      prescripteur_id: row.prescripteur_id, est_bpn: row.est_bpn || false,
      restrictedBy: restr.has(id) ? restr.get(id) : null,
      deletedAt: s ? s.deleted_at : null, deletedBy: s ? s.deleted_by : null,
      _light: true,                       // le détail sera rechargé à l'ouverture (ensureFull)
    };
    if (idx >= 0) _dbCache[idx] = rec;
    else { _dbCache.push(rec); if (!rec.deletedAt && rec.createdBy !== moi) nouveaux++; }
  });
  if (typeof buildPatientCache === 'function') buildPatientCache();
  if (typeof refreshMedecinDatalist === 'function') refreshMedecinDatalist();
  if (typeof updateHistoriqueBadge === 'function') updateHistoriqueBadge();
  return nouveaux;
}

// ✅ v13.255 — Règle UNIQUE « une saisie est en cours à l'écran » : fenêtre
//   ouverte, saisie en série, enregistrement en cours. Partagée par la
//   synchronisation (ne pas redessiner) et la mise à jour automatique (ne pas
//   recharger) : un nouveau type de fenêtre n'est à déclarer qu'ici.
function elementVisible(e) {
  return !!e && e.isConnected && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
}
function saisieEnCoursAEcran() {
  if (document.getElementById('loading-overlay')?.classList.contains('active')) return true;
  if (elementVisible(document.getElementById('grille-serie'))) return true;
  return [...document.querySelectorAll('.modal-backdrop,[id$="-modal"],[id$="-modal-bd"],[id^="modal-"]')].some(elementVisible);
}
function _syncPosteOccupe() { return saisieEnCoursAEcran(); }

function _syncRerendre(nouveaux) {
  if (_syncPosteOccupe()) { _syncRerenduEnAttente = true; return; }
  _syncRerenduEnAttente = false;
  const vis = id => { const e = document.getElementById(id); return !!e && e.style.display !== 'none' && e.getClientRects().length > 0; };
  try {
    if (vis('view-historique') && typeof renderHistory === 'function') renderHistory();
    else if ((vis('view-caisse') || vis('view-caisse-user')) && typeof renderCaisse === 'function') renderCaisse();
    else if (vis('view-accueil') && typeof renderAccueil === 'function') renderAccueil();
  } catch (e) { /* l'écran sera à jour au prochain affichage */ }
  if (nouveaux > 0) toast('↻ ' + nouveaux + (nouveaux > 1 ? ' nouveaux dossiers reçus' : ' nouveau dossier reçu') + ' d\'un autre poste', '');
}

async function synchroniserPostes() {
  // Pas pendant le rejeu de la file hors-ligne : ses insertions remplacent
  //   l'id temporaire après coup, la synchro les ajouterait en double.
  if (_syncEnCours || _syncing || !navigator.onLine || document.hidden) return;
  if (typeof _currentUser === 'undefined' || !_currentUser || !TK() || typeof _sb === 'undefined' || !_sb) return;
  if (_syncDepuis === null) { await _syncRepere(); return; }
  _syncEnCours = true;
  try {
    const { data, error } = await _sb.rpc('get_resultats_depuis', { p_token: TK(), p_depuis: _syncDepuis });
    if (error || !data || data.erreur || data.maj == null) return;
    if (data.complet) {                   // trop de changements : liste complète
      const avant = _dbCache;
      await refreshDB(true);
      if (_dbCache === avant) return;     // chargement échoué : repère inchangé, réessayé au prochain passage
      _syncDepuis = Number(data.maj); _syncVus.clear();
      _syncRerendre(0);
      return;
    }
    const aCharger = (Array.isArray(data.changements) ? data.changements : [])
      .map(c => [Number(c[0]), Number(c[1])])
      .filter(([id, maj]) => !(_syncVus.get(id) >= maj));
    if (aCharger.length) {
      const ids = aCharger.map(c => c[0]);
      const r2 = await _sb.rpc('get_resultats_ids', { p_token: TK(), p_ids: ids });
      if (r2.error || !r2.data || r2.data.erreur) return;       // réessayé au prochain passage
      const nouveaux = _syncAppliquer(ids, r2.data);
      aCharger.forEach(([id, maj]) => _syncVus.set(id, maj));
      _syncDepuis = Math.max(_syncDepuis, Number(data.maj));
      _syncRerendre(nouveaux);
      return;
    }
    _syncDepuis = Math.max(_syncDepuis, Number(data.maj));
    if (_syncRerenduEnAttente) _syncRerendre(0);
  } catch (e) { /* réseau : réessayé au prochain passage */ }
  finally { _syncEnCours = false; }
}

function demarrerSynchronisation() {
  if (_syncTimer) return;
  _syncTimer = setInterval(synchroniserPostes, _SYNC_INTERVALLE_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) synchroniserPostes(); });
  window.addEventListener('online', () => synchroniserPostes());
}

// ✅ v13.5 — Charge le détail complet d'UNE fiche à la demande (ouverture,
// édition, export, impression, fusion). Sans ça, resultats ne contient que
// les métadonnées « _… » et les valeurs d'analyses seraient absentes.
async function ensureFull(record) {
  if (!record || !record._light || record._pending) return record;
  if (!navigator.onLine) return record;
  try {
    const { data, error } = await _sb.rpc('get_resultat_full', { p_token: TK(), p_id: record.id });
    // ✅ v13.142 — CORRECTIF MAJEUR. get_resultat_full est déclarée
    // « RETURNS SETOF labo_resultats » : supabase renvoie donc un TABLEAU de
    // lignes. L'ancien code lisait data.resultats sur ce tableau — toujours
    // undefined — et écrasait record.resultats par {} tout en marquant la fiche
    // « complète ». Conséquence : le dossier perdait _examens_coches et ses
    // résultats EN MÉMOIRE. D'où « 0 patient enregistré · 1 erreur » en série,
    // une saisie simple qui n'enregistrait rien, et des impressions vides.
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) return record;          // ne JAMAIS vider en cas d'échec
    record.resultats = row.resultats || {};
    record._light = false;
    const idx = _dbCache.findIndex(r => r.id === record.id);
    if (idx >= 0) { _dbCache[idx].resultats = record.resultats; _dbCache[idx]._light = false; }
  } catch (e) { /* garder ce qu'on a en cas d'échec réseau */ }
  return record;
}

// ✅ v13.266 — Supabase coupe TOUTE réponse à 1 000 lignes (réglage du serveur).
//   get_resultats renvoyait donc les 1 000 premières fiches sans rien signaler :
//   depuis le 21/09, l'Historique ne chargeait que les 1 000 dossiers les plus
//   récents (juillet et début août absents des stats, ristournes, recherches) ;
//   la sauvegarde du 19/10 ne contenait que 1 000 fiches sur 1 928 ; la
//   restauration croyait absentes celles qu'elle ne voyait pas. On lit par pages
//   triées par id (ordre stable d'une page à l'autre) et on contrôle le total
//   annoncé par le serveur : une lecture incomplète est une ERREUR, jamais un
//   résultat partiel silencieux. `tri` : ordre final voulu (celui du serveur).
const RPC_PAGE = 1000;
const TRI_CREATION = (a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || (a.id - b.id);
const _jourLigne = r => String((r.patient && r.patient.date) || String(r.created_at || '').slice(0, 10));
const TRI_JOUR_DESC = (a, b) => _jourLigne(b).localeCompare(_jourLigne(a))
  || String(b.created_at || '').localeCompare(String(a.created_at || ''));
async function rpcToutesLesLignes(nom, params, tri) {
  const lignes = [], vus = new Set();
  let total = null;
  for (let debut = 0; ; debut += RPC_PAGE) {
    let req = _sb.rpc(nom, params, { count: 'exact' });
    const paginable = req && typeof req.range === 'function';
    if (paginable) req = req.order('id', { ascending: true }).range(debut, debut + RPC_PAGE - 1);
    const { data, error, count } = await req;
    if (error) return { data: null, error };
    if (!Array.isArray(data)) return { data: null, error: { message: 'réponse inattendue' } };
    if (typeof count === 'number') total = count;
    let nouvelles = 0;
    for (const l of data) { const k = l && l.id != null ? String(l.id) : null; if (k === null || !vus.has(k)) { if (k !== null) vus.add(k); lignes.push(l); nouvelles++; } }
    if (!paginable || data.length < RPC_PAGE || (total != null && lignes.length >= total)) break;
    if (!nouvelles) return { data: null, error: { message: 'pagination refusée par le serveur' } };
  }
  if (total != null && lignes.length !== total) {
    return { data: null, error: { message: 'lecture incomplète (' + lignes.length + ' fiches sur ' + total + ')' } };
  }
  if (tri) lignes.sort(tri);
  return { data: lignes, error: null };
}

// ✅ v13.5 — Charge le détail complet de TOUTES les fiches (export global).
async function refreshDBFull() {
  if (!navigator.onLine) return _dbCache;
  try {
    const { data, error } = await rpcToutesLesLignes('get_resultats', { p_token: TK() }, TRI_CREATION);
    if (error || !data) return _dbCache;
    const pendings = _dbCache.filter(r => r._pending);
    _dbCache = data.map(row => ({
      id: row.id, type: row.type, patient: row.patient,
      resultats: row.resultats || {}, savedAt: row.created_at,
      createdBy: row.created_by, montant: row.montant || 0,
      prescripteur_id: row.prescripteur_id, est_bpn: row.est_bpn || false,
      restrictedBy: row.restricted_by || null, // ✅ v13.30
      _light: false,
    })).concat(pendings);
    if (typeof buildPatientCache === 'function') buildPatientCache();
    if (typeof refreshMedecinDatalist === 'function') refreshMedecinDatalist(); // ✅ v13.28 F2
    if (typeof updateHistoriqueBadge === 'function') updateHistoriqueBadge();    // ✅ v13.28 F10
  } catch (e) { /* garder le cache */ }
  return _dbCache;
}

// ══════════════════════════════════════════════════════════════
// ✅ v13.4 — FILE D'ATTENTE HORS-LIGNE (best-effort)
// Capture les écritures échouées pour cause réseau et les rejoue au
// retour de la connexion. Ne stocke PAS le jeton (reconstruit à la
// synchro). Ne vise pas une base offline-first complète : c'est un
// filet de sécurité contre la perte de saisies sur le terrain.
// ⚠ Le numéro de dossier attribué hors-ligne provient du calcul local
//   (cache) et est conservé tel quel à la synchro ; en cas de saisies
//   simultanées sur plusieurs postes hors-ligne, vérifiez l'unicité.
// ══════════════════════════════════════════════════════════════
const SYNC_QUEUE_KEY = 'labo_sync_queue';
let _syncing = false;

function loadSyncQueue() {
  try { return JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || '[]'); }
  catch(e) { return []; }
}
function saveSyncQueue(q) {
  try { localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(q)); } catch(e){}
  updateSyncBanner();
}
function queueLength() { return loadSyncQueue().length; }

function isNetworkError(e) {
  if (!navigator.onLine) return true;
  const m = (e && (e.message || e.msg || '')) + '';
  return m.includes('Failed to fetch') || m.includes('NetworkError')
      || m.includes('network') || m.includes('fetch');
}

function updateSyncBanner() {
  const bar = document.getElementById('sync-banner');
  if (!bar) return;
  const q = loadSyncQueue();
  const n = q.length;
  // ✅ v13.270 — Un élément refusé par le serveur est désormais dit et listé
  //   (« Voir ») au lieu de rester « en attente » sans explication.
  const refuses = q.filter(x => x.echec).length;
  const voir = document.getElementById('sync-banner-voir');
  if (voir) voir.style.display = refuses ? '' : 'none';
  if (n > 0) {
    bar.style.display = 'block';
    const lbl = document.getElementById('sync-banner-label');
    if (lbl) lbl.textContent = '⏳ ' + n + ' enregistrement' + (n>1?'s':'') + ' en attente de synchronisation'
      + (refuses ? ' · ⚠ ' + refuses + ' refusé' + (refuses>1?'s':'') + ' par le serveur' : '');
  } else {
    bar.style.display = 'none';
  }
}

// Enfile un insert et renvoie une fiche « en attente » (id temporaire)
function enqueueInsert(record, est_bpn) {
  const tempId = 'tmp_' + Date.now() + '_' + Math.random().toString(36).slice(2,7);
  const q = loadSyncQueue();
  q.push({ qid: tempId, op: 'insert', tempId, record, est_bpn, queuedAt: new Date().toISOString() });
  saveSyncQueue(q);
  const pending = { id: tempId, type: record.type, patient: record.patient,
    resultats: record.resultats, savedAt: new Date().toISOString(),
    createdBy: (_currentUser?.username || ''), montant: record.montant || 0,
    prescripteur_id: record.prescripteur_id || null, est_bpn, _pending: true };
  _dbCache.push(pending);
  toast('📴 Hors ligne — enregistré localement, synchronisation au retour du réseau', 'ok');
  return pending;
}

// Enfile une mise à jour. Si l'id cible est encore temporaire (fiche créée
// hors-ligne non synchronisée), on met simplement à jour la charge en file.
function enqueueUpdate(id, record, est_bpn) {
  const q = loadSyncQueue();
  if (String(id).startsWith('tmp_')) {
    const it = q.find(x => x.op === 'insert' && x.tempId === id);
    if (it) { it.record = record; it.est_bpn = est_bpn; saveSyncQueue(q); }
  } else {
    q.push({ qid: 'upd_' + id + '_' + Date.now(), op: 'update', id, record, est_bpn, queuedAt: new Date().toISOString() });
    saveSyncQueue(q);
  }
  const idx = _dbCache.findIndex(r => r.id === id);
  const upd = { id, type: 'Dossier', patient: record.patient, resultats: record.resultats,
    savedAt: new Date().toISOString(), createdBy: (_currentUser?.username || ''),
    montant: record.montant || 0, prescripteur_id: record.prescripteur_id || null, est_bpn, _pending: true };
  if (idx >= 0) _dbCache[idx] = { ..._dbCache[idx], ...upd }; else _dbCache.push(upd);
  toast('📴 Hors ligne — modification enregistrée localement', 'ok');
  return upd;
}

function removeFromQueue(qid) {
  saveSyncQueue(loadSyncQueue().filter(x => x.qid !== qid));
}

// ✅ v13.33 — Enfile une action simple (toggle_restriction / soft_delete_dossier)
// portant sur une fiche déjà en base. Ces RPC ne prennent qu'un id.
function enqueueAction(rpc, id) {
  const q = loadSyncQueue();
  // Si l'action porte sur une fiche encore temporaire (créée hors ligne),
  // elle sera rejouée après l'insert — on la met en file avec l'id temporaire,
  // flushSyncQueue résoudra l'id réel au moment du rejeu.
  q.push({ qid: rpc + '_' + id + '_' + Date.now(), op: 'action', rpc, id, queuedAt: new Date().toISOString() });
  saveSyncQueue(q);
  updateSyncBanner();
}

// ✅ v13.270 — Une fiche créée hors ligne reçoit son vrai n° à la synchro : les
//   actions mises en file sur son n° temporaire (masquer, corbeille) le
//   reprennent. Avant, elles étaient jetées sans rien dire — le dossier
//   arrivait sur le serveur visible et actif.
function _reporterIdSynchro(items, tempId, newId) {
  const q = loadSyncQueue();
  let change = false;
  for (const x of q) if (x.op !== 'insert' && x.id === tempId) { x.id = newId; change = true; }
  if (change) saveSyncQueue(q);
  for (const x of items) if (x.op !== 'insert' && x.id === tempId) x.id = newId;
}

const _ACTIONS_SYNCHRO = { soft_delete_dossier: ['ok'], toggle_restriction: ['restricted', 'unrestricted'] };

function _libelleSynchro(item) {
  const r = item.record || (_dbCache || []).find(x => x.id === item.id) || {};
  const nom = (r.patient && r.patient.nom) || ('dossier ' + item.id);
  const quoi = item.op === 'insert' ? 'création' : item.op === 'update' ? 'modification'
    : item.rpc === 'soft_delete_dossier' ? 'mise en corbeille' : item.rpc === 'toggle_restriction' ? 'masquage' : item.rpc;
  return nom + ' (' + quoi + ')';
}

function _motifSynchro(e) {
  const m = String((e && (e.message || e.code)) || '');
  if (typeof _MOTIFS_REFUS !== 'undefined' && m in _MOTIFS_REFUS) return _MOTIFS_REFUS[m];
  return typeof motifRefusServeur === 'function' ? motifRefusServeur(e) : m;
}

// Rejoue la file. Reconstruit les paramètres avec le jeton courant.
async function flushSyncQueue(silent) {
  if (_syncing || !navigator.onLine || !TK()) return;
  const q = loadSyncQueue();
  if (!q.length) return;
  _syncing = true;
  let ok = 0;
  // ✅ v13.270 — Un refus du serveur n'arrête plus toute la file (avant :
  //   console.error puis arrêt, sans un mot à l'écran). L'élément refusé reste
  //   sur ce poste, marqué et signalé ; seuls ceux du MÊME dossier attendent
  //   derrière lui pour garder l'ordre des modifications.
  const refus = [];
  const bloques = new Set();
  try {
  for (const item of q) {
    const cle = String(item.op === 'insert' ? item.tempId : item.id);
    if (bloques.has(cle)) continue;
    try {
      if (item.op === 'insert') {
        const { data, error } = await _sb.rpc('insert_resultat', {
          p_token: TK(), p_type: item.record.type, p_patient: item.record.patient,
          p_resultats: item.record.resultats, p_montant: item.record.montant || 0,
          p_prescripteur_id: item.record.prescripteur_id || null, p_est_bpn: item.est_bpn });
        if (error) throw error;
        // ✅ v13.28 — insert_resultat retourne jsonb {id, dossier}
        const newId = data?.id || (Array.isArray(data) ? data[0]?.id : null);
        if (newId == null) throw new Error('réponse du serveur sans numéro de fiche');
        const patientSync = _appliquerNumeroServeur(item.record.patient, Array.isArray(data) ? data[0] : data);
        const saved = { id: newId, type: item.record.type, patient: patientSync,
          resultats: item.record.resultats, savedAt: new Date().toISOString(),
          createdBy: item.record.createdBy || '', montant: item.record.montant || 0,
          prescripteur_id: item.record.prescripteur_id, est_bpn: item.est_bpn };
        // Masquage / corbeille faits hors ligne : on les garde jusqu'à leur rejeu.
        const tmp = _dbCache.find(r => r.id === item.tempId);
        if (tmp && tmp.restrictedBy) saved.restrictedBy = tmp.restrictedBy;
        if (tmp && tmp.deletedAt) { saved.deletedAt = tmp.deletedAt; saved.deletedBy = tmp.deletedBy; }
        _dbCache = _dbCache.filter(r => r.id !== newId);   // déjà reçue par la synchro entre postes
        const idx = _dbCache.findIndex(r => r.id === item.tempId);
        if (idx >= 0) _dbCache[idx] = saved; else _dbCache.push(saved);
        _reporterIdSynchro(q, item.tempId, newId);
        removeFromQueue(item.qid); ok++;
      } else if (item.op === 'action') {
        // ✅ v13.33 — Rejeu d'une action différée (masquer / corbeille)
        const realId = item.id;
        if (String(realId).startsWith('tmp_')) {
          // Fiche créée hors ligne pas encore enregistrée : l'action l'attend.
          if (loadSyncQueue().some(x => x.op === 'insert' && x.tempId === realId)) continue;
          // Fiche retirée de la file avant d'être envoyée : action sans objet.
          removeFromQueue(item.qid); continue;
        }
        const { data, error } = await _sb.rpc(item.rpc, { p_token: TK(), p_id: realId });
        if (error) throw error;
        // ✅ v13.270 — Ces RPC refusent par un code texte, sans erreur.
        const attendus = _ACTIONS_SYNCHRO[item.rpc];
        if (attendus && !attendus.includes(data)) throw { message: String(data), code: data };
        removeFromQueue(item.qid); ok++;
      } else if (item.op === 'update') {
        const { data, error } = await _sb.rpc('update_resultat', {
          p_token: TK(), p_id: item.id, p_patient: item.record.patient,
          p_resultats: item.record.resultats, p_montant: item.record.montant || 0,
          p_prescripteur_id: item.record.prescripteur_id || null, p_est_bpn: item.est_bpn });
        if (error) throw error;
        const idx = _dbCache.findIndex(r => r.id === item.id);
        if (idx >= 0) _dbCache[idx] = { id: data.id, type: data.type, patient: data.patient,
          resultats: data.resultats, savedAt: data.created_at, createdBy: data.created_by,
          montant: data.montant || 0, prescripteur_id: data.prescripteur_id, est_bpn: data.est_bpn };
        removeFromQueue(item.qid); ok++;
      }
    } catch (e) {
      if (isNetworkError(e)) break;               // toujours hors-ligne → on s'arrête
      console.error('Synchro : refus du serveur, élément conservé :', e, item);
      bloques.add(cle);
      const motif = _motifSynchro(e);
      _noterEchecSynchro(item.qid, motif);
      refus.push(_libelleSynchro(item) + ' : ' + motif);
    }
  }
  } finally { _syncing = false; }
  updateSyncBanner();
  if (refus.length) {
    toast('⚠️ Refusé par le serveur, gardé sur ce poste — ' + refus[0]
      + (refus.length > 1 ? ' (et ' + (refus.length - 1) + ' autre' + (refus.length > 2 ? 's' : '') + ')' : ''), 'err');
  }
  if (ok > 0) {
    if (!silent && !refus.length) toast('✅ ' + ok + ' enregistrement' + (ok>1?'s':'') + ' synchronisé' + (ok>1?'s':''), 'ok');
    if (typeof renderHistory === 'function') renderHistory(true);
  }
}

function _noterEchecSynchro(qid, motif) {
  const q = loadSyncQueue();
  const it = q.find(x => x.qid === qid);
  if (!it) return;
  if (motif) { it.echec = motif; it.echecLe = new Date().toISOString(); } else { delete it.echec; delete it.echecLe; }
  saveSyncQueue(q);
}

// ✅ v13.270 — Liste des éléments refusés, avec de quoi en sortir : réessayer,
//   ou retirer l'élément après en avoir téléchargé une copie (rien ne se perd).
function voirFileSynchro() {
  const refuses = loadSyncQueue().filter(x => x.echec);
  document.getElementById('sync-file-bd')?.remove();
  const bd = document.createElement('div');
  bd.id = 'sync-file-bd';
  bd.className = 'modal-backdrop';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  bd.innerHTML = '<div class="modal-box" style="max-width:520px">'
    + '<div class="modal-title">⚠ Refusé par le serveur</div>'
    + '<p style="font-size:13px;color:var(--text-muted,#64748b);margin:0 0 12px">Ces enregistrements sont gardés sur ce poste. '
    + 'Corrigez la cause (reconnexion, journée déverrouillée…) puis « Réessayer », ou retirez-les : une copie est téléchargée d\'abord.</p>'
    + (refuses.length ? refuses.map(x => '<div style="border:1px solid var(--border,#e2e8f0);border-radius:8px;padding:8px 10px;margin-bottom:8px">'
        + '<div style="font-weight:700;font-size:13px">' + esc(_libelleSynchro(x)) + '</div>'
        + '<div style="font-size:12px;color:#b91c1c;margin:2px 0 6px">' + esc(x.echec) + '</div>'
        + '<button class="btn btn-danger" style="padding:4px 10px;font-size:12px" data-qid="' + esc(x.qid) + '">Retirer de la file</button>'
        + '</div>').join('') : '<p style="font-size:13px">Aucun élément refusé.</p>')
    + '<div class="modal-actions"><button class="btn" id="sync-file-fermer">Fermer</button>'
    + '<button class="btn btn-primary" id="sync-file-reessayer">Réessayer</button></div></div>';
  document.body.appendChild(bd);
  bd.addEventListener('click', e => { if (e.target === bd) bd.remove(); });
  bd.querySelector('#sync-file-fermer').onclick = () => bd.remove();
  bd.querySelector('#sync-file-reessayer').onclick = async () => { bd.remove(); await flushSyncQueue(); };
  bd.querySelectorAll('button[data-qid]').forEach(b => b.onclick = () => retirerDeLaFile(b.getAttribute('data-qid')));
}

async function retirerDeLaFile(qid) {
  const it = loadSyncQueue().find(x => x.qid === qid);
  if (!it) return;
  if (!await showConfirmModal({ icon: '🗑', title: 'Retirer de la file ?',
    message: _libelleSynchro(it) + ' ne sera pas envoyé au serveur. Une copie est téléchargée sur ce poste.',
    confirmText: 'Télécharger et retirer', cancelText: 'Garder', confirmClass: 'btn-danger' })) return;
  try {
    const blob = new Blob([JSON.stringify(it, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'LaboSaisie-non-synchronise-' + String(qid).replace(/[^\w-]/g, '_') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) { toast('Copie impossible — élément gardé', 'err'); return; }
  removeFromQueue(qid);
  // Une fiche jamais créée emporte les actions qui l'attendaient (masquer, corbeille).
  if (it.op === 'insert') {
    saveSyncQueue(loadSyncQueue().filter(x => x.op === 'insert' || x.id !== it.tempId));
    _dbCache = _dbCache.filter(r => r.id !== it.tempId);
  }
  if (it.op === 'update') { const r = _dbCache.find(x => x.id === it.id); if (r) delete r._pending; }
  toast('Élément retiré de la file — copie téléchargée', 'ok');
  if (typeof renderHistory === 'function') renderHistory();
  if (loadSyncQueue().some(x => x.echec)) voirFileSynchro(); else document.getElementById('sync-file-bd')?.remove();
}

// ✅ v13.236 — Le serveur garantit l'unicité du n° de dossier : s'il était déjà
//   pris (typiquement un dossier saisi HORS-LIGNE, numéroté localement), il en
//   attribue un autre. On reporte ce numéro dans la fiche et on prévient l'agent,
//   pour qu'il corrige le papier remis au patient.
function _appliquerNumeroServeur(patient, data) {
  const attribue = data && data.dossier;
  if (!patient || !attribue || attribue === patient.dossier) return patient;
  const avant = patient.dossier;
  const p = Object.assign({}, patient, { dossier: attribue });
  if (avant) p.dossier_initial = avant;
  try {
    toast('⚠️ Le n° ' + (avant || '?') + ' était déjà pris : ' + (p.nom || 'ce dossier')
      + ' reçoit le n° ' + attribue + '. Corrigez le papier si besoin.', 'err');
  } catch (e) {}
  try {
    const champ = document.getElementById('p_dossier');
    if (champ && avant && champ.value === avant) champ.value = attribue;
  } catch (e) {}
  return p;
}

async function insertRecordRemote(record) {
  // ✅ v13 — insertion via RPC sécurisée par jeton
  const est_bpn = estDossierBPN(record);
  if (!navigator.onLine) return enqueueInsert(record, est_bpn); // ✅ v13.4 — hors-ligne connu
  try {
    const { data, error } = await _sb.rpc('insert_resultat', {
      p_token: TK(),
      p_type: record.type,
      p_patient: record.patient,
      p_resultats: record.resultats,
      p_montant: record.montant || 0,
      p_prescripteur_id: record.prescripteur_id || null,
      p_est_bpn: est_bpn,
    });
    if (error) throw error;
    // ✅ v13.28 — insert_resultat retourne jsonb {id, dossier}
    const newId = data?.id || (Array.isArray(data) ? data[0]?.id : null);
    const patient = _appliquerNumeroServeur(record.patient, Array.isArray(data) ? data[0] : data);
    if (patient !== record.patient) record.patient = patient;
    const saved = { id: newId, type: record.type, patient,
      resultats: record.resultats, savedAt: new Date().toISOString(),
      createdBy: record.createdBy || '', montant: record.montant || 0,
      prescripteur_id: record.prescripteur_id, est_bpn: est_bpn };
    const dejaLa = _dbCache.findIndex(r => r.id === newId);   // déjà reçue par la synchro entre postes
    if (dejaLa >= 0) _dbCache[dejaLa] = saved; else _dbCache.push(saved);
    return saved;
  } catch (e) {
    if (isNetworkError(e)) return enqueueInsert(record, est_bpn); // ✅ v13.4 — bascule en file
    if (estJourVerrouille(e)) { toast('🔒 Journée verrouillée — enregistrement impossible', 'err'); return null; }
    console.error('Erreur insertion Supabase:', e);
    toast("Échec de l'enregistrement distant", 'err');
    return null;
  }
}

// ✅ v13.127 — Détecte l'erreur du garde-fou « journée verrouillée » (trigger DB).
function estJourVerrouille(e) {
  const m = (e && (e.message || e.error_description || e.details)) || (typeof e === 'string' ? e : '');
  return /journee_verrouillee/i.test(String(m));
}

// Met à jour une fiche existante (édition depuis l'historique)
// ✅ v13.144 — Le forfait prénatal est désormais un EXAMEN du catalogue
// (« Bilan prénatal complet (forfait) », onglet Hématologie) et non plus un
// type d'analyse : le test historique sur type/_types renvoyait donc false pour
// TOUS les bilans prénatals (74 dossiers en base, aucun marqué). On reconnaît
// le forfait à son libellé parmi les examens cochés.
function estDossierBPN(record) {
  if (!record) return false;
  if (record.type === 'Bilan prénatal') return true;
  const res = record.resultats || {};
  if ((res._types || []).includes('Bilan prénatal')) return true;
  const coches = res._examens_coches || {};
  const labels = Array.isArray(coches) ? coches
    : Object.values(coches).reduce((a, v) => a.concat(v || []), []);
  return labels.some(l => /pr[ée]natal/i.test(String(l)));
}

async function updateRecordRemote(id, record, opts = {}) {
  // ✅ v13.34 — opts.onlyPatient : ne met à jour que les infos patient (pas résultats ni montant)
  // opts.onlyResultats : ne met à jour que les résultats (montant gelé au cache)
  const est_bpn = estDossierBPN(record);
  if (!navigator.onLine || String(id).startsWith('tmp_')) return enqueueUpdate(id, record, est_bpn);

  // Construire le payload selon ce qu'on modifie
  const payload = { p_token: TK(), p_id: id, p_est_bpn: est_bpn };
  if (!opts.onlyResultats) {
    payload.p_patient = record.patient;
    payload.p_prescripteur_id = record.prescripteur_id || null;
  }
  if (!opts.onlyPatient) {
    payload.p_resultats = record.resultats;
    // ✅ v13.146 — CORRECTION DES RÉSULTATS SUR JOURNÉE VERROUILLÉE.
    // En mode « résultats seuls » on n'envoie PLUS de montant : le RPC fait
    // coalesce(NULL, montant) = montant inchangé, donc le garde-fou « argent »
    // du trigger ne peut plus se déclencher et la correction passe toujours.
    if (!opts.onlyResultats) {
      payload.p_montant = record.montant || 0;
    }
  } else {
    // onlyPatient : garder montant et résultats existants
    const cachedRecord = _dbCache.find(r => r.id === id);
    payload.p_resultats = cachedRecord?.resultats || record.resultats;
    payload.p_montant   = cachedRecord?.montant   || record.montant || 0;
  }

  try {
    const { data, error } = await _sb.rpc('update_resultat', payload);
    if (error) throw error;
    // ✅ v13.90 — Le RPC renvoie la ligne mise à jour. S'il renvoie autre
    // chose (droit refusé, ancienne version de la fonction), on recopiait
    // `undefined` dans le cache : la fiche perdait son patient et TOUT
    // l'Historique cessait de s'afficher. Mieux vaut échouer franchement.
    if (!data || typeof data !== 'object' || data.id === undefined) {
      throw new Error('Réponse inattendue du serveur : ' + JSON.stringify(data));
    }
    const idx = _dbCache.findIndex(r => r.id === id);
    const updated = { id: data.id, type: data.type, patient: data.patient, resultats: data.resultats, savedAt: data.created_at, createdBy: data.created_by, montant: data.montant || 0, prescripteur_id: data.prescripteur_id, est_bpn: data.est_bpn };
    if (idx >= 0) _dbCache[idx] = updated; else _dbCache.push(updated);
    return updated;
  } catch (e) {
    if (isNetworkError(e)) return enqueueUpdate(id, record, est_bpn); // ✅ v13.4
    if (estJourVerrouille(e)) { toast('🔒 Journée verrouillée — modification impossible', 'err'); return null; }
    console.error('Erreur mise à jour Supabase:', e);
    toast('Échec de la mise à jour', 'err');
    return null;
  }
}

async function deleteRecordRemote(id) {
  if (!_currentUser) { toast('Session expirée, reconnectez-vous', 'err'); return false; }
  // ✅ v13.4 — fiche créée hors-ligne non encore synchronisée : retirer de la file
  if (String(id).startsWith('tmp_')) {
    saveSyncQueue(loadSyncQueue().filter(x => x.tempId !== id));
    _dbCache = _dbCache.filter(r => r.id !== id);
    return true;
  }
  const { data, error } = await _sb.rpc('delete_resultat_admin', { p_token: TK(), p_resultat_id: id });
  if (error) {
    console.error('Erreur suppression Supabase:', error);
    toast('Échec de la suppression distante', 'err');
    return false;
  }
  // ✅ v13.230 — La RPC delete_resultat_admin renvoie du TEXTE ('ok' / 'forbidden'),
  //   pas un booléen. L'ancien test `data !== true` faisait passer TOUTE
  //   suppression définitive pour un échec (« Seul un administrateur peut
  //   supprimer ») — l'admin ne pouvait donc jamais vider la corbeille. On
  //   accepte 'ok' (et true, par compat) ; 'forbidden' = droit refusé.
  if (data !== true && data !== 'ok') {
    toast(data === 'forbidden'
      ? 'Suppression définitive réservée à l\'administrateur'
      : 'Échec de la suppression', 'err');
    return false;
  }
  // ✅ v13.33 — Trace permanente : la fiche reste dans le cache admin
  // marquée _hardDeleted, visible en corbeille admin, aucune action possible.
  const hdRec = _dbCache.find(r => r.id === id);
  if (hdRec) {
    hdRec._hardDeleted = true;
    if (!hdRec.deletedAt) hdRec.deletedAt = new Date().toISOString();
  } else {
    _dbCache = _dbCache.filter(r => r.id !== id);
  }
  return true;
}

async function clearAllRemote() {
  if (!_currentUser) { toast('Session expirée, reconnectez-vous', 'err'); return false; }
  const { data, error } = await _sb.rpc('clear_resultats_admin', { p_token: TK() });
  if (error) {
    console.error('Erreur vidage Supabase:', error);
    toast('Échec du vidage distant', 'err');
    return false;
  }
  if (data !== true) {
    toast('Seul un administrateur peut vider l\'historique', 'err');
    return false;
  }
  _dbCache = [];
  return true;
}

// ✅ v12 — Échappement HTML : à appliquer à TOUTE donnée issue de la base
// avant insertion dans innerHTML (protection XSS stocké).
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g,
    c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ✅ v13.50 — Force la saisie en MAJUSCULES en conservant la position du curseur
function forcerMajuscule(el) {
  if (!el) return;
  const start = el.selectionStart, end = el.selectionEnd;
  const up = el.value.toUpperCase();
  if (up !== el.value) {
    el.value = up;
    try { el.setSelectionRange(start, end); } catch (e) {}
  }
}

function formatDossier(n) {
  // ✅ v13.30 — utiliser la date saisie dans le formulaire (résultats passés)
  // plutôt que la date système, afin que le suffixe -MMYY corresponde au mois du patient
  const dateVal = document.getElementById('p_date')?.value;
  const ref = (dateVal && dateVal.length === 10) ? new Date(dateVal + 'T00:00:00') : new Date();
  const mm = String(ref.getMonth() + 1).padStart(2, '0');
  const yy = String(ref.getFullYear()).slice(-2);
  return String(n).padStart(4, '0') + '-' + mm + yy;
}

// Génère le prochain numéro de dossier en se basant UNIQUEMENT sur
// l'historique réel (Supabase) pour le mois en cours : on cherche le
// PREMIER numéro manquant dans la séquence (1, 2, 3...), en comblant
// les trous. Aucune mémoire locale (localStorage) n'est utilisée : le
// calcul est refait à chaque fois depuis les données réelles, pour que
// le numéro proposé soit toujours juste, même après suppression d'une
// fiche ou changement de poste/navigateur.
async function getNextDossierNum() {
  // ✅ v13.30 — calculer le suffixe depuis p_date (résultats passés/futurs) et non la date système
  const dateVal = document.getElementById('p_date')?.value;
  const ref = (dateVal && dateVal.length === 10) ? new Date(dateVal + 'T00:00:00') : new Date();
  const mm = String(ref.getMonth() + 1).padStart(2, '0');
  const yy = String(ref.getFullYear()).slice(-2);
  const suffix = '-' + mm + yy;

  // ── Essayer la RPC atomique Supabase en priorité (évite les doublons) ──
  try {
    // ✅ v13.80 — le compteur exige désormais un jeton : sans lui, n'importe
    // qui pouvait mesurer l'activité du laboratoire. Un poste resté sur une
    // ancienne version reçoit une erreur et bascule sur le calcul local
    // juste en dessous : la saisie n'est jamais bloquée.
    const { data, error } = await _sb.rpc('get_next_dossier_num',
      { p_month_year: mm + yy, p_token: TK() });
    if (!error && data && typeof data === 'number') {
      return data; // ✅ v12 — retourner le NOMBRE (formatDossier ajoute le suffixe)
    }
  } catch(e) { /* fallback client-side si RPC non disponible */ }

  // ── Fallback : calcul local (base déjà chargée) ──
  await refreshDB();
  // ✅ v13.30 — Utiliser le cache COMPLET (_dbCache), pas getDB() : les numéros de
  //   dossier doivent rester uniques même face aux fiches verrouillées par d'autres
  //   profils (invisibles via getDB) — sinon risque de collision de numéro.
  const db = _dbCache;

  // Construire l'ensemble des numéros déjà utilisés ce mois-ci dans l'historique
  const numerosExistants = new Set();
  db.forEach(r => {
    const dossier = r.patient && r.patient.dossier;
    if (dossier && dossier.endsWith(suffix)) {
      const num = parseInt(dossier.split('-')[0]);
      if (!isNaN(num)) numerosExistants.add(num);
    }
  });

  // Chercher le premier numéro manquant à partir de 1 (comble les trous)
  let n = 1;
  while (numerosExistants.has(n)) {
    n++;
  }
  return n;
}

async function regenDossier() {
  const dossierEl = document.getElementById('p_dossier');
  if (dossierEl) dossierEl.value = '…';
  const n = await getNextDossierNum();
  if (dossierEl) dossierEl.value = formatDossier(n);
}

async function newPatient() {
  if (!await showConfirmModal({
    icon: '🆕', title: 'Nouveau patient ?',
    message: 'Les informations en cours seront effacées. Les fiches déjà enregistrées ne sont pas supprimées.',
    confirmText: 'Confirmer', cancelText: 'Annuler'
  })) return;
  await resetFicheIdentif();
}

// ✅ v13.37 — Réinitialisation de la fiche d'accueil SANS confirmation. Réutilisée
// par newPatient() (après confirmation) et par l'enregistrement d'un nouveau
// patient depuis la Caisse (caisseNouveauPatient).
async function resetFicheIdentif() {
  // Repartir sur une session propre : mode filtré réactivé, plus en mode édition
  _showAllExams = false;
  _editingRecordId = null;
  _editingFicheId  = null; // ✅ v13.29
  _locksDisabled = false;
  _shareTokenCurrent = null; // Nouveau patient → nouveau token de partage
  // ✅ Nouvelle fiche → aucune réduction par défaut.
  { const rt = document.getElementById('remise-type'); if (rt) rt.value = 'aucune';
    const rv = document.getElementById('remise-valeur'); if (rv) rv.value = '0';
    const rd = document.getElementById('remise-demandeur'); if (rd) rd.value = ''; }
  // ✅ v13.114 — Sortir du mode « tout sur une page » (nouvelle saisie) et
  // restaurer l'affichage normal par onglets + les boutons par onglet.
  if (typeof _fillAllMode !== 'undefined') _fillAllMode = false;
  document.body.classList.remove('fill-all-mode');
  document.querySelectorAll('button[onclick^="saveThenNext"]').forEach(b => b.style.display = '');
  // Ré-afficher les lignes masquées par hideUncheckedExamRows() (fill-all).
  document.querySelectorAll('#zone-saisie tr, #zone-saisie .abg-row').forEach(row => { row.style.display = ''; });
  // ✅ v13.117 — Cacher le bouton « Enregistrer + Imprimer » hors vue empilée.
  { const pb = document.getElementById('btn-save-print'); if (pb) pb.style.display = 'none'; }

  const banner = document.getElementById('edit-mode-banner');
  if (banner) banner.style.display = 'none';
  const ficheBanner = document.getElementById('fiche-edit-banner');
  if (ficheBanner) ficheBanner.style.display = 'none';
  const dossEl = document.getElementById('p_dossier');
  if (dossEl) dossEl.style.outline = '';
  const btnSaveF = document.querySelector('button[onclick="enregistrerFicheIdentif()"]');
  if (btnSaveF) btnSaveF.innerHTML = '💾 Enregistrer sans saisie';
  // Effacer les infos patient
  ['p_nom','p_medecin','p_clinique','p_telephone'].forEach(id => { const el = document.getElementById(id); if(el) el.value = ''; });
  ['p_age'].forEach(id => { const el = document.getElementById(id); if(el) el.value = ''; });
  ['p_sexe','p_service'].forEach(id => { const el = document.getElementById(id); if(el) el.selectedIndex = 0; });
  // ✅ v13.29 — re-synchroniser p_medecin depuis le prescripteur encore sélectionné
  // (évite que le médecin reste vide pour les patients consécutifs du même prescripteur)
  if (typeof onPrescripteurChange === 'function') onPrescripteurChange();
  // ✅ v13.30 — NE PAS écraser la date : si l'utilisateur saisit des résultats passés,
  // la date reste inchangée pour tous les patients consécutifs de la même session.
  // Si le champ est vide (premier lancement), on met la date du jour comme fallback.
  if (!document.getElementById('p_date').value) {
    document.getElementById('p_date').value = new Date().toISOString().slice(0,10);
  }
  // Effacer tous les panneaux de résultats
  ['hema','bio','bacterio','sero','parasito'].forEach(name => resetPanel(name));
  // Générer un nouveau numéro de dossier (vérifié contre l'historique réel)
  await regenDossier();
  // Remettre les prix de référence (les prix modifiés manuellement sont effacés)
  rechargeFichePrix();
  // Décocher tous les examens (catalogue + custom)
  getCatalogueComplet().forEach(ex => {
    const chk = document.getElementById(ex.id);
    if (chk) chk.checked = false;
  });
  // ✅ v13.125 — Réinitialiser la case « réception seule » pour le patient suivant.
  { const rs = document.getElementById('chk-reception-seule'); if (rs) rs.checked = false; }
  calcFicheTotal();
  // Revenir à la fiche d'identification si on est en zone saisie
  const zoneSaisie = document.getElementById('zone-saisie');
  const ficheIdentif = document.getElementById('fiche-identification');
  if (zoneSaisie) zoneSaisie.style.display = 'none';
  if (ficheIdentif) ficheIdentif.style.display = '';
  toast('Nouveau patient prêt ✓', 'ok');
}

// ✅ v13.37 — Enregistrement d'un nouveau patient depuis la CAISSE.
// Le caissier ouvre la fiche d'accueil (patient + examens + montant) et clique
// « Enregistrer sans saisie ». Les résultats ne sont PAS liés ici (le bouton
// « Démarrer la saisie » est masqué pour le caissier).
let _caisseNewPatientMode = false;
async function caisseNouveauPatient() {
  if (isSpectateur()) { blockIfSpectateur(); return; }
  if (!isAdmin() && !isCaissier()) return;
  _caisseNewPatientMode = true;         // autorise l'accès temporaire à la fiche
  showView('saisie');
  await resetFicheIdentif();
  // Afficher la fiche d'accueil, masquer la zone de saisie des résultats
  const zone = document.getElementById('zone-saisie');
  const fiche = document.getElementById('fiche-identification');
  if (zone) zone.style.display = 'none';
  if (fiche) fiche.style.display = '';
  // Caissier : masquer « Démarrer la saisie des résultats » (facture uniquement)
  const btnDemarrer = document.querySelector('button[onclick="demarrerSaisie()"]');
  if (btnDemarrer) btnDemarrer.style.display = isCaissier() ? 'none' : '';
  window.scrollTo({ top: 0, behavior: 'smooth' });
  toast('👤 Nouveau patient — remplissez la fiche puis « Enregistrer »', 'ok');
}

// Déduit le texte d'interprétation (pour les exports PDF/Excel/impression)
// à partir de la classe de coloration appliquée sur la case Valeur (NFS),
// puisque ces tableaux n'ont plus de colonne Interprétation visible à l'écran.
function getValColorInterp(id) {
  const el = document.getElementById('v_' + id);
  if (!el) return '';
  if (el.classList.contains('val-hi')) return 'Élevé';
  if (el.classList.contains('val-lo')) return 'Bas';
  return el.value ? 'Normal' : '';
}

function collectResults(type) {
  const data = {};
  if (type === 'Hématologie') {
    // NFS — paramètres principaux
    [...HEMA_PARAMS].forEach(p => {
      const valeur = document.getElementById('v_'+p.id)?.value || '';
      data[p.name] = {
        valeur, unite: getUnit(p.id, p.unit),
        interp: getValColorInterp(p.id),
        absolu: '',
      };
    });
    // FL — stocker la valeur absolue (G/L) comme valeur principale, % en metadata
    // ✅ v13.26 : export = valeur absolue × 1000 en /µL
    HEMA_FL.forEach(p => {
      const pct    = document.getElementById('v_'+p.id)?.value || '';
      const absEl  = document.getElementById('abs_'+p.id);
      const absVal = absEl ? parseFloat(absEl.textContent) : NaN;
      const valUL  = !isNaN(absVal) ? Math.round(absVal * 1000) : '';
      data[p.name] = {
        valeur: valUL !== '' ? String(valUL) : pct,
        unite:  valUL !== '' ? '/µL' : '%',
        pct,
        interp: getValColorInterp(p.id),
        absolu: '',
      };
    });
    // Électrophorèse Hb
    EPHB_FRACTIONS.forEach(p => {
      const v = document.getElementById(p.id)?.value || '';
      if (v) data[p.name] = { valeur: v, unite: '%', interp: '' };   // profil seul interprété
    });
    data['Profil Hb'] = document.getElementById('ephb_profil')?.value || '';
    data['Commentaire Hb'] = document.getElementById('ephb_commentaire')?.value || '';
    // GE / Parasitologie — ✅ collectés UNIQUEMENT si la GE ou le TDR est coché.
    //   Sinon, un « Négatif » laissé dans le champ par le patient précédent (ou
    //   par la saisie en série) se retrouvait enregistré sur des dossiers qui
    //   n'avaient pas demandé la goutte épaisse — notamment des bilans prénatals.
    if (document.getElementById('ex_ge')?.checked || document.getElementById('ex_tdr')?.checked) {
      data['GE - Résultat'] = document.getElementById('ge_result')?.value || '';
      data['GE - Espèce'] = document.getElementById('ge_espece')?.value || '';
      data['GE - Parasitémie (%)'] = document.getElementById('ge_para')?.value || '';
      data['GE - Densité parasitaire (/µL)'] = document.getElementById('ge_densite')?.value || '';
      data['GE - Stade'] = document.getElementById('ge_stade')?.value || '';
      data['GE - TDR'] = document.getElementById('ge_tdr')?.value || '';
      data['GE - Observation'] = document.getElementById('ge_obs')?.value || '';
    }
    // ✅ v13.36 — CORRECTIF CONTAMINATION INTER-PATIENTS : CRP / Widal / GS vivent
    // sur le panneau Sérologie et n'étaient jamais vidés après un enregistrement
    // Hématologie. On ne les collecte donc QUE si l'examen correspondant est
    // effectivement coché (sinon on héritait des valeurs du patient précédent).
    // Ils restent aussi collectés sous 'Immuno-Sérologie'.
    if (document.getElementById('ex_gs')?.checked) {
      data['GS - ABO'] = document.getElementById('gs_abo_hema')?.value || '';
      data['GS - Rhésus'] = document.getElementById('gs_rh_hema')?.value || '';
      data['GS - RAI'] = document.getElementById('gs_rai_hema')?.value || '';
      data['GS - Phénotype'] = document.getElementById('gs_phenotype_hema')?.value || '';
    }
    if (document.getElementById('ex_crp')?.checked) {
      data['CRP - Valeur'] = document.getElementById('crp_valeur')?.value || '';
      data['CRP - Interprétation'] = document.getElementById('crp_interp')?.textContent || '';
    }
    if (document.getElementById('ex_widal')?.checked) {
      WIDAL_ANTIGENES.forEach(ag => {
        data['Widal - ' + ag.name] = {
          titre: document.getElementById('widal_'+ag.id)?.value || '',
          cinetique: document.getElementById('widal_cin_'+ag.id)?.value || '',
          interp: document.getElementById('widal_i_'+ag.id)?.textContent || '',
        };
      });
      data['Widal - Conclusion'] = document.getElementById('widal-conclusion')?.textContent || '';
    }

  } else if (type === 'Biochimie') {
    [...BIO_GLUCIDES,...BIO_REIN,...BIO_FOIE,...BIO_LIPIDES,...BIO_IONO,...BIO_FER,...BIO_CARD,...BIO_HORM,...BIO_COAG,...BIO_AUTRE].forEach(p => {
      data[p.name] = { valeur: document.getElementById('v_'+p.id)?.value || '', unite: getUnit(p.id, p.unit), interp: document.getElementById('i_'+p.id)?.textContent || '' };
    });
  } else if (type === 'Bactériologie') {
    // Infos générales
    data['Type de prélèvement'] = document.getElementById('bac_type')?.value || '';
    data['Site / Précision'] = document.getElementById('bac_site')?.value || '';
    data['Date de prélèvement'] = document.getElementById('bac_datetime')?.value || '';
    // Macroscopie
    data['Aspect'] = document.getElementById('bac_aspect')?.value || '';
    data['Couleur'] = document.getElementById('bac_couleur')?.value || '';
    data['Odeur'] = document.getElementById('bac_odeur')?.value || '';
    data['pH'] = document.getElementById('bac_ph')?.value || '';
    // État frais
    data['Leucocytes (/mm³)'] = document.getElementById('ef_leuco')?.value || '';
    data['Hématies (/mm³)'] = document.getElementById('ef_hematies')?.value || '';
    data['Cellules épithéliales'] = document.getElementById('ef_epitheliales')?.value || '';
    data['Cylindres'] = document.getElementById('ef_cylindres')?.value || '';
    data['Cristaux'] = document.getElementById('ef_cristaux')?.value || '';
    data['Bactéries (état frais)'] = document.getElementById('ef_bacteries')?.value || '';
    data['Levures'] = document.getElementById('ef_levures')?.value || '';
    data['Parasites'] = document.getElementById('ef_parasites')?.value || '';
    data['Spermatozoïdes'] = document.getElementById('ef_sperma')?.value || '';
    // Gram
    data['Coloration de Gram'] = document.getElementById('bac_gram')?.value || '';
    data['Gram - Abondance'] = document.getElementById('bac_gram_abond')?.value || '';
    data['Gram - Commentaire'] = document.getElementById('bac_gram_comment')?.value || '';
    // Culture
    data['Culture'] = document.getElementById('bac_culture')?.value || '';
    data['Numération bactérienne'] = document.getElementById('bac_numeration')?.value || '';
    data['Germe identifié'] = document.getElementById('bac_germe')?.value || '';
    data['2ème germe'] = document.getElementById('bac_germe2')?.value || '';
    data['Milieux de culture'] = document.getElementById('bac_milieux')?.value || '';
    data['Observations'] = document.getElementById('bac_obs')?.value || '';
    data['Mode: ABG/AFG'] = _abgMode;
    data['Commentaire antibiogramme'] = document.getElementById('bac_abg_comment')?.value || '';
    // Antibiogramme / Antifongigramme
    const grid = _abgMode === 'abg' ? ABG_ANTIBIOS : AFG_ANTIFONGIQUES;
    const prefix = _abgMode === 'abg' ? 'abg_' : 'afg_';
    const keyPrefix = _abgMode === 'abg' ? 'ABG_' : 'AFG_';
    grid.forEach(ab => {
      const id = prefix + ab.replace(/[^a-z]/gi,'_');
      const sel = document.querySelector('#' + id + ' select');
      data[keyPrefix + ab] = sel ? sel.value : 'nd';
    });
  } else if (type === 'Immuno-Sérologie') {
    SERO_TESTS.forEach(t => {
      // ✅ v13.102 — champs unifiés (sr_/sv_/so_) + mode qual/quant choisi à la
      // saisie. La valeur chiffrée n'est conservée qu'en mode quantitatif.
      const mode = document.getElementById('smode_'+t.id)?.value
                   || (t.type === 'quant' ? 'quant' : 'qual');
      data[t.name] = {
        mode,
        resultat: document.getElementById('sr_'+t.id)?.value || '',
        valeur:   mode === 'quant' ? (document.getElementById('sv_'+t.id)?.value || '') : '',
        unite:    getUnit('sero_'+t.id, t.unit||''),
        obs:      document.getElementById('so_'+t.id)?.value || '',
      };
    });
    data['Observations'] = document.getElementById('sero_obs')?.value || '';
    // ✅ v13.24 — CRP, Widal et GS/Rh maintenant sur l'onglet Sérologie
    data['CRP - Valeur'] = document.getElementById('crp_valeur')?.value || '';
    data['CRP - Interprétation'] = document.getElementById('crp_interp')?.textContent || '';
    if (typeof WIDAL_ANTIGENES !== 'undefined') {
      WIDAL_ANTIGENES.forEach(ag => {
        const titre = document.getElementById('widal_'+ag.id)?.value || '';
        const cin   = document.getElementById('widal_cin_'+ag.id)?.value || '';
        const interp = document.getElementById('widal_i_'+ag.id)?.textContent || '';
        data['Widal - '+ag.name] = { titre, cinetique: cin, interp };
      });
      data['Widal - Conclusion'] = document.getElementById('widal-conclusion')?.textContent || '';
    }
    data['Groupe ABO'] = document.getElementById('gs_abo_hema')?.value || '';
    data['Rhésus']     = document.getElementById('gs_rh_hema')?.value  || '';
    data['Commentaire GS'] = '';
  } else if (type === 'Parasitologie') {
    data["Type d'examen"] = document.getElementById('para_type').value;
    data['Résultat global'] = document.getElementById('para_resultat').value;
    data['Coloration'] = document.getElementById('para_coloration').value;
    data['Espèce plasmodiale'] = document.getElementById('para_espece').value;
    data['Parasitémie (%)'] = document.getElementById('para_parasitemie').value;
    data['Densité parasitaire /µL'] = document.getElementById('para_densite').value;
    data['Stade parasitaire'] = document.getElementById('para_stade').value;
    data['Indice érythrocytaire'] = document.getElementById('para_indice').value;
    data['TDR paludisme'] = document.getElementById('para_tdr').value;
    PARA_EPS.forEach(pa => {
      const sel = document.getElementById('pe_' + pa.replace(/[^a-z]/gi,'_'));
      data[pa] = sel ? sel.value : '';
    });
    data['Observations'] = document.getElementById('para_obs').value;
  } else if (type === 'Groupe sanguin') {
    data['Groupe ABO'] = document.getElementById('gs_abo')?.value || '';
    data['Rhésus']     = document.getElementById('gs_rh')?.value  || '';
    data['Commentaire GS'] = document.getElementById('gs_obs')?.value || '';
  }
  return data;
}


// ── Autocomplete patient depuis l'historique ─────────────────────────
let _patientCache = [];   // { nom, age, sexe, medecin, service, clinique }

function buildPatientCache() {
  const db = getDB();
  const seen = new Set();
  _patientCache = [];
  // Tri anti-chronologique : on garde la visite la plus récente pour chaque profil distinct
  const sorted = [...db].sort((a,b) => new Date(b.created_at||0) - new Date(a.created_at||0));
  sorted.forEach(r => {
    const p = r.patient;
    if (!p?.nom) return;
    const nom = (p.nom||'').toUpperCase().trim();
    // Clé composite : nom + âge + sexe + médecin
    // → deux homonymes avec des données différentes donnent deux entrées distinctes
    // → deux homonymes VRAIMENT identiques donnent une seule entrée (correct)
    const key = [nom, String(p.age||''), (p.sexe||'').toUpperCase(), (p.medecin||'').toUpperCase().trim()].join('|');
    if (!seen.has(key)) {
      seen.add(key);
      _patientCache.push({ ...p, nom, _lastVisit: r.created_at });
    }
  });
  _patientCache.sort((a,b) => a.nom.localeCompare(b.nom));
}

function onPatientNameInput() {
  const val = (document.getElementById('p_nom')?.value || '').toUpperCase().trim();
  const dl  = document.getElementById('patient-suggestions');
  if (!dl) return;
  if (!val || val.length < 2) { dl.style.display = 'none'; dl.innerHTML = ''; return; }

  const matches = _patientCache.filter(p => p.nom.includes(val)).slice(0, 10);
  if (!matches.length) { dl.style.display = 'none'; dl.innerHTML = ''; return; }

  dl.innerHTML = '';
  matches.forEach(p => {
    const item = document.createElement('div');
    item.style.cssText = 'padding:9px 13px;cursor:pointer;border-bottom:1px solid #f1f5f9;transition:background .1s';

    // Nombre de profils distincts avec ce même nom (pour décider si on affiche les détails)
    const sameNameCount = _patientCache.filter(x => x.nom === p.nom).length;

    const parts = [];
    if (p.age)    parts.push(formatAge(p.age));
    if (p.sexe)   parts.push(p.sexe === 'M' ? 'Homme' : 'Femme');
    if (p.medecin) parts.push('Dr ' + p.medecin);
    // Si plusieurs profils portent ce nom → afficher la date de la dernière visite pour distinguer
    if (sameNameCount > 1 && p._lastVisit) {
      const d = new Date(p._lastVisit);
      parts.push('dernière visite : ' + d.toLocaleDateString('fr-FR', {day:'2-digit',month:'2-digit',year:'numeric'}));
    }
    const subtitle = parts.join(' · ');

    item.innerHTML =
      '<div style="font-weight:600;color:#1e293b;font-size:13px">' + p.nom + '</div>' +
      (subtitle ? '<div style="font-size:11px;color:#64748b;margin-top:2px">' + subtitle + '</div>' : '');

    item.addEventListener('mouseover', () => { item.style.background = '#f0f9ff'; });
    item.addEventListener('mouseout',  () => { item.style.background = ''; });
    item.addEventListener('mousedown', e => {
      e.preventDefault(); // évite que onblur ferme le dropdown avant le click
      document.getElementById('p_nom').value = p.nom;
      _fillPatient(p);
      dl.style.display = 'none';
      dl.innerHTML = '';
    });
    dl.appendChild(item);
  });

  // Auto-sélection silencieuse si un seul profil correspond exactement au nom tapé
  const exactMatches = _patientCache.filter(p => p.nom === val);
  if (exactMatches.length === 1) {
    // Pré-remplir discrètement sans fermer le dropdown (l'utilisateur n'a pas encore confirmé)
  }

  dl.style.display = 'block';
}

function closePatientDropdown() {
  const dl = document.getElementById('patient-suggestions');
  if (dl) { dl.style.display = 'none'; dl.innerHTML = ''; }
}

function onPatientNameKey(e) {
  const dl = document.getElementById('patient-suggestions');
  if (!dl || dl.style.display === 'none') return;
  const items = [...dl.children];
  const activeIdx = items.findIndex(i => i.dataset.active === '1');

  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    let next = e.key === 'ArrowDown'
      ? (activeIdx < 0 ? 0 : Math.min(activeIdx + 1, items.length - 1))
      : (activeIdx < 0 ? items.length - 1 : Math.max(activeIdx - 1, 0));
    items.forEach((it, i) => {
      it.style.background = i === next ? '#f0f9ff' : '';
      it.dataset.active = i === next ? '1' : '';
    });
  } else if (e.key === 'Enter' && activeIdx >= 0) {
    e.preventDefault();
    items[activeIdx].dispatchEvent(new MouseEvent('mousedown', {bubbles:true}));
  } else if (e.key === 'Escape') {
    closePatientDropdown();
  }
}

// Remplit le formulaire patient depuis un objet de _patientCache
function _fillPatient(p) {
  const setV = (id, v) => { const el = document.getElementById(id); if (el && v != null && String(v) !== '') el.value = v; };
  setV('p_age',      p.age);
  setV('p_sexe',     p.sexe);
  setV('p_poids',    p.poids);
  setV('p_medecin',  p.medecin);
  setV('p_service',  p.service);
  setV('p_clinique', p.clinique);
  if (p.sexe || p.age) updateAllRefs();
  if (typeof recalcDFG === 'function') recalcDFG();
  toast('Patient reconnu — informations pré-remplies ✓', 'ok');
}


// Met à jour le bandeau patient + indicateur d'analyses déjà sauvegardées
async function refreshRappelPatient() {
  const p = getPatient();
  const rappelNom  = document.getElementById('rappel-nom');
  const rappelDoss = document.getElementById('rappel-dossier');
  if (rappelNom)  rappelNom.textContent  = (p.nom||'').toUpperCase();
  if (rappelDoss) rappelDoss.textContent = 'N° ' + (p.dossier||'');

  // Afficher les analyses déjà enregistrées pour ce dossier
  const db = getDB();
  const existing = db.find(rr => isDossierRecord(rr) && rr.patient?.dossier === p.dossier);
  const savedEl = document.getElementById('rappel-saved-analyses');
  if (savedEl) {
    const types = existing ? getRecordTypes(existing) : [];
    savedEl.innerHTML = types.length
      ? '✓ ' + types.map(t => '<span style="display:inline-block;background:#dcfce7;color:#166534;border-radius:10px;padding:1px 7px;font-size:10px;font-weight:700;margin:0 2px">' + t.substring(0,4) + '</span>').join('') + ' enregistrés'
      : '';
  }
}

// ✅ v13 — Garde anti double-soumission : un double-clic (fréquent sur mobile
// ou connexion lente) pouvait créer deux dossiers pour le même patient.
let _saving = false;
async function saveRecord(type) {
  if (_saving) return;
  _saving = true;
  const btns = document.querySelectorAll('button[onclick^="saveRecord"]');
  btns.forEach(b => b.disabled = true);
  try {
    await _saveRecordImpl(type);
  } finally {
    _saving = false;
    btns.forEach(b => b.disabled = false);
  }
}

// ✅ v13.173 — Doublon potentiel pour le garde-fou anti-doublon de numéro :
//   un dossier NON supprimé, du même patient (nom normalisé) et de la même date
//   de prélèvement. Renvoie le dossier trouvé, ou null (fonction pure, testable).
function trouverDoublonDossier(db, patient) {
  const nom = String(patient?.nom || '').trim().toUpperCase();
  const date = patient?.date || '';
  if (!nom || !date) return null;
  return (db || []).find(rr =>
    isDossierRecord(rr) && !rr.deletedAt && !rr._hardDeleted
    && String(rr.patient?.nom || '').trim().toUpperCase() === nom
    && (rr.patient?.date || '') === date
  ) || null;
}

async function _saveRecordImpl(type) {
  const p = getPatient();
  if (!validatePatient(p)) return;
  // ✅ v13.35 — Bloquer la saisie si dossier non payé
  if (_editingRecordId && !isDossierPaye(_editingRecordId)) {
    // ✅ v13.103 — La saisie est libre depuis la v13.98 ; c'est l'ENREGISTREMENT
    // qui exige le paiement. Le message d'avant parlait encore de la saisie et
    // laissait croire à un blocage qui n'existe plus.
    toast('🔒 Paiement requis avant d\'enregistrer ce dossier', 'err');
    showView('caisse');
    return;
  }
  toast('Enregistrement en cours…');
  showLoading('Enregistrement…');

  const TYPE_TO_TAB = {
    'Hématologie': 'hema', 'Biochimie': 'bio', 'Bactériologie': 'bacterio',
    'Immuno-Sérologie': 'sero', 'Parasitologie': 'parasito',
    'Groupe sanguin': 'gs', // BPN supprimé v13.21
  };
  const tabKey = TYPE_TO_TAB[type] || 'hema';

  // Collecter les résultats de cette analyse
  ensureInterpFresh(type); // ✅ v13.7 — garantir des interprétations à jour avant collecte
  const typeResultats = collectResults(type);

  // ✅ v13.28 F4 — marquage des valeurs critiques (persisté dans patient.has_critical)
  try { if (checkValeursCritiques(typeResultats).length) p.has_critical = true; } catch (e) {}

  // Montant pour cette analyse
  let montant = 0;
  try {
    const montantEl = document.getElementById('montant-preview');
    const parTab = JSON.parse(montantEl?.dataset?.montantParTab || '{}');
    montant = parTab[tabKey] || 0;
    // ✅ v13.34 — Ne pas recalculer le montant depuis les champs remplis
    // (les examens non remplis feraient baisser le prix).
    // On utilise le montant affiché dans montant-preview, figé à la coche.
    if (!montant) {
      const previewEl = document.getElementById('montant-preview');
      const montantAffiche = parseInt((previewEl?.dataset?.montant || '0').replace(/\D/g,''), 10);
      montant = montantAffiche || calcFicheTotal() || calculateMontant(type, typeResultats);
    }
  } catch(e) {
    const previewEl = document.getElementById('montant-preview');
    montant = parseInt((previewEl?.dataset?.montant || '0').replace(/\D/g,''), 10)
              || calculateMontant(type, typeResultats);
  }

  // Examens cochés pour ce tab
  const examensCochesTab = getCatalogueComplet()
    .filter(ex => ex.tab === tabKey && document.getElementById(ex.id)?.checked)
    .map(ex => ex.label);
  // ✅ v13.12 — mémoriser le PRIX EXACT saisi sur la fiche pour chaque examen
  // coché (le reçu doit afficher ces prix-là, pas un recalcul des tarifs).
  const examensPrixTab = {};
  getCatalogueComplet()
    .filter(ex => ex.tab === tabKey && document.getElementById(ex.id)?.checked)
    .forEach(ex => {
      const pxEl = document.getElementById('px_' + ex.id);
      examensPrixTab[ex.label] = pxEl ? (parseInt(pxEl.value || '0') || 0) : (ex.prix || 0);
    });

  // ✅ v13.35 — Collecter TOUS les onglets avec des coches (même sans résultats saisis)
  // pour que l'historique affiche tous les types demandés dès l'enregistrement.
  const TAB_TO_TYPE_MAP = {
    hema:'Hématologie', bio:'Biochimie', bacterio:'Bactériologie',
    sero:'Immuno-Sérologie', parasito:'Parasitologie', gs:'Groupe sanguin'
  };
  const autresTabsCoches = {}; // { type: { coches: [...], prix: {...}, montant: N } }
  const montantParTab = JSON.parse(document.getElementById('montant-preview')?.dataset?.montantParTab || '{}');
  TAB_ORDER.forEach(tid => {
    if (tid === tabKey) return; // déjà traité
    const otherType = TAB_TO_TYPE_MAP[tid];
    if (!otherType) return;
    const coches = getCatalogueComplet()
      .filter(ex => ex.tab === tid && document.getElementById(ex.id)?.checked);
    if (!coches.length) return;
    const prix = {};
    coches.forEach(ex => {
      const pxEl = document.getElementById('px_' + ex.id);
      prix[ex.label] = pxEl ? (parseInt(pxEl.value || '0') || 0) : (ex.prix || 0);
    });
    autresTabsCoches[otherType] = {
      coches: coches.map(ex => ex.label),
      prix,
      montant: montantParTab[tid] || 0,
    };
  });

  const prescripteurId = document.getElementById('p_prescripteur_id')?.value || null;
  let dossier = p.dossier;

  // ── Mode édition d'une fiche existante ─────────────────────
  if (_editingRecordId) {
    const existing = getDB().find(rr => rr.id === _editingRecordId);
    if (!existing) { toast('Fiche introuvable', 'err'); return; }
    // ✅ v13.15 — NE PLUS forcer le type : on enregistre l'analyse de l'onglet
    // réellement sauvegardé (le bouton cliqué). Cela permet, en édition,
    // d'AJOUTER une nouvelle analyse (ex. Bactério) au dossier sans écraser
    // ni ranger les données sous le mauvais type.

    let newRes, newMontant;
    if (isDossierRecord(existing)) {
      const estNouveauType = !(existing.resultats?._types || []).includes(type);
      // Mise à jour / ajout d'une analyse dans le dossier
      newRes = { ...existing.resultats, [type]: typeResultats };
      if (!newRes._types) newRes._types = [];
      if (!newRes._types.includes(type)) newRes._types.push(type);
      if (examensCochesTab.length) {
        if (!newRes._examens_coches) newRes._examens_coches = {};
        newRes._examens_coches[type] = examensCochesTab;
        if (!newRes._examens_prix) newRes._examens_prix = { ...(existing.resultats?._examens_prix || {}) };
        newRes._examens_prix[type] = examensPrixTab;
      }
      // ✅ v13.28 — total correct : on met à jour le montant du type courant
      // dans _montants, puis on recalcule le TOTAL comme la somme de tous les
      // types. Robuste : pas d'accumulation ni de dérive.
      if (!newRes._montants) newRes._montants = { ...(existing.resultats?._montants || {}) };
      newRes._montants[type] = montant;
      newMontant = Object.values(newRes._montants).reduce((s, m) => s + (Number(m) || 0), 0);
    } else {
      // Ancien format : mise à jour directe
      newRes = typeResultats;
      if (examensCochesTab.length) { newRes['_examens_coches'] = examensCochesTab; newRes['_examens_prix'] = examensPrixTab; }
      newMontant = montant;
    }

    // ✅ Ajustement : le contrôle est pré-rempli en édition. On réinscrit
    //    l'ajustement signé (+ auteur) et le montant du dossier devient le NET
    //    (brut + ajustement), borné ≥ 0. Sans ça, l'enregistrement des résultats
    //    recalculerait le brut et effacerait l'ajustement accordé à la facture.
    if (typeof _appliquerRemisePatient === 'function') {
      const _aj = _appliquerRemisePatient(p, newMontant);
      newMontant = Math.max(0, newMontant + _aj);
    } else if (p && Number(p.remise_montant)) {
      newMontant = Math.max(0, newMontant + Number(p.remise_montant));
    }

    // ✅ v13.34 — Modifier résultats : ne touche QUE les résultats, montant gelé
    const saved = await updateRecordRemote(_editingRecordId, {
      patient: p, type: isDossierRecord(existing) ? 'Dossier' : type,
      resultats: newRes, montant: newMontant,
      prescripteur_id: prescripteurId || existing.prescripteur_id || null,
    }, { onlyResultats: true });
    if (saved) {
      hideLoading();
      _editingRecordId = null;
      _editingType     = null;
      // ✅ v13.34 — Restaurer updateMontantCurrent après édition
      if (window._updateMontantCurrent_orig) {
        window.updateMontantCurrent = window._updateMontantCurrent_orig;
        window._updateMontantCurrent_orig = null;
      }
      const montantEl = document.getElementById('montant-preview');
      if (montantEl) delete montantEl.dataset.montantGele;
      const banner = document.getElementById('edit-mode-banner');
      if (banner) banner.style.display = 'none';
      // ✅ v13.34 — Tout mettre à jour après modification
      renderHistory(true);
      if (typeof updateHistoriqueBadge === 'function') updateHistoriqueBadge();
      if (typeof renderDashboard === 'function') renderDashboard();
      if (typeof updateCorbeilleBtn === 'function') updateCorbeilleBtn();
      if (typeof updateMasqueesBtn === 'function') updateMasqueesBtn();
      // Revenir à l'historique pour voir la fiche modifiée
      showView('historique');
      toast(type + ' mis à jour ✓', 'ok');
    }
    return;
  }

  // ── Mode création : chercher un dossier existant pour ce patient ──
  // On rafraîchit d'abord pour être sûr d'avoir les données les plus récentes
  if (!getDB().length) await refreshDB();

  let existingDossier = getDB().find(rr =>
    isDossierRecord(rr) && rr.patient?.dossier === dossier
  );

  // ✅ v13.173 — GARDE-FOU ANTI-DOUBLON DE NUMÉRO.
  //   Après un enregistrement, le formulaire régénère le N° de dossier
  //   (regenDossier). Corriger le patient qu'on vient de saisir sans repasser par
  //   « Modifier » créait alors un 2ᵉ dossier au N° suivant (doublon qu'il fallait
  //   supprimer à la main). Si aucun dossier ne correspond au N° affiché mais
  //   qu'un dossier NON supprimé existe déjà pour le même patient le même jour, on
  //   propose de METTRE À JOUR ce dossier (en conservant SON numéro) au lieu d'en
  //   créer un nouveau.
  if (!existingDossier) {
    const doublon = trouverDoublonDossier(getDB(), p);
    if (doublon) {
      hideLoading();
      const majExistant = await showConfirmModal({
        icon: '📄',
        title: 'Dossier déjà existant',
        message: 'Un dossier existe déjà pour <b>' + esc(p.nom) + '</b> le '
          + esc(p.date) + ' (N° <b>' + esc(doublon.patient?.dossier || '?') + '</b>).<br><br>'
          + 'Mettre à jour ce dossier (recommandé) ou créer un nouveau dossier ?',
        confirmText: 'Mettre à jour le N° ' + esc(doublon.patient?.dossier || ''),
        cancelText: 'Créer un nouveau dossier',
      });
      showLoading('Enregistrement…');
      if (majExistant) {
        existingDossier = doublon;
        // Conserver le numéro D'ORIGINE du dossier mis à jour (ne pas y écrire le
        // N° régénéré affiché dans le formulaire).
        dossier = doublon.patient?.dossier || dossier;
        p.dossier = dossier;
        const champDoss = document.getElementById('p_dossier');
        if (champDoss) champDoss.value = dossier;
      }
    }
  }

  if (existingDossier) {
    // ✅ v13.5 — CHARGER LE DÉTAIL COMPLET avant de fusionner (sinon les autres
    // analyses du dossier, absentes du chargement allégé, seraient écrasées).
    await ensureFull(existingDossier);
    // Garde-fou anti-perte de données : chaque analyse annoncée par _types
    // doit être présente en détail ; sinon on refuse d'écrire.
    const declaredTypes = existingDossier.resultats?._types || [];
    const manquant = declaredTypes.find(t => !existingDossier.resultats[t]);
    if (existingDossier._light || manquant) {
      hideLoading();
      toast('⚠ Détail du dossier non chargé (réseau ?). Réessayez pour éviter toute perte.', 'err');
      return;
    }
    // ── Fusionner dans le dossier existant ─────────────────────
    const newRes = { ...existingDossier.resultats, [type]: typeResultats };
    if (!newRes._types) newRes._types = [];
    if (!newRes._types.includes(type)) newRes._types.push(type);
    if (examensCochesTab.length) {
      if (!newRes._examens_coches) newRes._examens_coches = {};
      newRes._examens_coches[type] = examensCochesTab;
      if (!newRes._examens_prix) newRes._examens_prix = { ...(existingDossier.resultats?._examens_prix || {}) };
      newRes._examens_prix[type] = examensPrixTab;
    }
    if (!newRes._montants) newRes._montants = {}; // ✅ v12 — mémorise le montant par analyse
    newRes._montants[type] = montant;
    // ✅ v13.35 — Intégrer les autres onglets cochés sans résultats
    Object.entries(autresTabsCoches).forEach(([otherType, data]) => {
      if (!newRes._types.includes(otherType)) newRes._types.push(otherType);
      if (!newRes[otherType]) newRes[otherType] = {};
      if (!newRes._examens_coches) newRes._examens_coches = {};
      newRes._examens_coches[otherType] = data.coches;
      if (!newRes._examens_prix) newRes._examens_prix = {};
      newRes._examens_prix[otherType] = data.prix;
      newRes._montants[otherType] = data.montant;
    });
    // ✅ v13.28 — Recalculer le TOTAL depuis _montants (somme de tous les types)
    // au lieu d'additionner à l'ancien total : évite l'accumulation si on
    // ré-enregistre le même type plusieurs fois.
    let newMontant = Object.values(newRes._montants).reduce((s, m) => s + (Number(m) || 0), 0);
    // ✅ Ajustement : net = brut + ajustement signé (contrôle pré-rempli en édition).
    if (typeof _appliquerRemisePatient === 'function') {
      const _aj = _appliquerRemisePatient(p, newMontant);
      newMontant = Math.max(0, newMontant + _aj);
    } else if (p && Number(p.remise_montant)) {
      newMontant = Math.max(0, newMontant + Number(p.remise_montant));
    }

    const saved = await updateRecordRemote(existingDossier.id, {
      patient: p, type: 'Dossier',
      resultats: newRes, montant: newMontant,
      prescripteur_id: prescripteurId || existingDossier.prescripteur_id || null,
    });
    if (saved) {
      const allTypes = newRes._types.join(' · ');
      hideLoading();
      resetPanelAfterSave(tabKey);
      regenDossier(); // ✅ v13.33 — nouveau N° sans toucher à la date ni aux coches
      refreshRappelPatient();
      toast('✓ ' + type + ' ajouté au dossier N°' + dossier + ' — Total : ' + newMontant.toLocaleString('fr-FR') + ' FCFA', 'ok');
    }

  } else {
    // ── Créer un nouveau dossier ────────────────────────────────
    const newRes = { [type]: typeResultats, _types: [type], _montants: { [type]: montant } }; // ✅ v12
    if (examensCochesTab.length) { newRes._examens_coches = { [type]: examensCochesTab }; newRes._examens_prix = { [type]: examensPrixTab }; }
    // ✅ v13.35 — Intégrer les autres onglets cochés sans résultats
    Object.entries(autresTabsCoches).forEach(([otherType, data]) => {
      if (!newRes._types.includes(otherType)) newRes._types.push(otherType);
      if (!newRes[otherType]) newRes[otherType] = {}; // résultats vides
      if (!newRes._examens_coches) newRes._examens_coches = {};
      newRes._examens_coches[otherType] = data.coches;
      if (!newRes._examens_prix) newRes._examens_prix = {};
      newRes._examens_prix[otherType] = data.prix;
      newRes._montants[otherType] = data.montant;
    });

    // ✅ Montant = total du dossier (somme de tous les types) + ajustement, net ≥ 0.
    let montantDossier = Object.values(newRes._montants).reduce((s, m) => s + (Number(m) || 0), 0);
    if (typeof _appliquerRemisePatient === 'function') {
      const _aj = _appliquerRemisePatient(p, montantDossier);
      montantDossier = Math.max(0, montantDossier + _aj);
    } else if (p && Number(p.remise_montant)) {
      montantDossier = Math.max(0, montantDossier + Number(p.remise_montant));
    }
    const saved = await insertRecordRemote({
      patient: p, type: 'Dossier',
      resultats: newRes, montant: montantDossier,
      prescripteur_id: prescripteurId || null,
    });
    if (saved) {
      hideLoading();
      resetPanelAfterSave(tabKey);
      regenDossier(); // ✅ v13.33 — nouveau N° sans toucher à la date ni aux coches
      refreshRappelPatient();
      toast('✓ Dossier N°' + dossier + ' créé — ' + type + ' — ' + montant.toLocaleString('fr-FR') + ' FCFA', 'ok');
    }
  }
}

// ✅ v13.33/v13.34 — Après enregistrement : vider les valeurs de résultats + nom + âge.
// En mode ÉDITION : ne rien faire (les champs doivent rester pour correction éventuelle).
function resetPanelAfterSave(tabKey) {
  // ✅ v13.34 — Ne pas réinitialiser en mode édition
  if (_editingRecordId) return;

  // Vider nom et âge uniquement (pas la date, le sexe, le service…)
  const nomEl = document.getElementById('p_nom');
  const ageEl = document.getElementById('p_age');
  const unitEl2 = document.getElementById('p_age_unit');
  const lblEl2 = document.getElementById('p_age_label');
  if (nomEl) nomEl.value = '';
  if (ageEl) ageEl.value = '';
  if (unitEl2) unitEl2.value = 'ans';
  if (lblEl2) lblEl2.textContent = '';

  const panel = document.getElementById('panel-' + tabKey);
  if (!panel) return;
  // Vider uniquement les champs de valeurs (v_* et sv_*), pas les px_*
  panel.querySelectorAll('input[id^="v_"], input[id^="sv_"]').forEach(i => i.value = '');
  // ✅ v13.258 — Carte DFG aussi : sinon elle gardait le patient précédent.
  panel.querySelectorAll('input[id^="dfg_"]').forEach(i => i.value = '');
  // Remettre les select internes au panel (interprétations, profils…)
  panel.querySelectorAll('select').forEach(s => s.selectedIndex = 0);
  // Remettre les cellules d'interprétation à l'état neutre
  panel.querySelectorAll('.interp').forEach(sp => { sp.className = 'interp interp-?'; sp.textContent = '—'; });
  panel.querySelectorAll('.abg-row').forEach(r => r.className = 'abg-row nd');
  if (typeof renderDashboard === 'function') renderDashboard(); // ✅ v13.34 — MAJ compteurs
}


// ============================================================
// ÉDITION D'UNE FICHE DEPUIS L'HISTORIQUE
// ============================================================

let _editingRecordId = null;
let _fillAllMode = false; // ✅ v13.112 — édition « remplir tout sur une page »
let _editingType     = null; // type de l'analyse en cours d'édition
let _editingFicheId  = null; // ✅ v13.29 — id du dossier en cours de modification fiche d'accueil
let _selectedIds     = new Set(); // ✅ v13.30 — IDs sélectionnés pour actions en masse
let _filterMasquees  = false;     // ✅ v13.30 — filtre "Mes fiches masquées" actif

// ✅ v13.1 — Recalcule les interprétations d'un panneau en redéclenchant les
// gestionnaires oninput. Corrige le cas « édition → ré-enregistrement » où les
// valeurs rechargées n'avaient pas rafraîchi les interp lues via textContent.
function ensureInterpFresh(type) {
  const MAP = {
    'Hématologie':'hema','Biochimie':'bio','Bactériologie':'bacterio',
    'Immuno-Sérologie':'sero','Parasitologie':'parasito','Groupe sanguin':'gs','Bilan prénatal':'bpn'
  };
  const panel = document.getElementById('panel-' + (MAP[type] || ''));
  if (!panel) return;
  // ✅ v13.258 — JAMAIS les cases de la carte DFG : ce sont des relais qui
  //   RECOPIENT leur valeur dans le dossier (dfgFromCard). Les « réveiller » ici
  //   remplaçait, juste avant la collecte, la créatinine (et l'âge) saisis par
  //   ceux restés dans la carte — ceux d'un patient précédent (saisie en série,
  //   dossiers enchaînés) ou l'ancienne valeur d'une créatinine corrigée.
  panel.querySelectorAll('input:not([id^="dfg_"]), select:not([id^="dfg_"])').forEach(el => {
    try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch(e){}
  });
}

// ✅ v13.210 — VERROU D'ENCAISSEMENT (anti-substitution).
//   Une fois la fiche encaissée (et donc imprimée/remise), ses résultats et ses
//   informations patient ne doivent plus pouvoir être modifiés : sinon un agent
//   pourrait remplacer un résultat déjà payé par celui d'un autre. Le verrou
//   s'applique à tous SAUF l'administrateur, qui reste seul habilité à corriger
//   une fiche encaissée (erreur réelle, résultat externe revenu après coup).
function dossierEncaisseVerrou(record) {
  if (typeof isAdmin === 'function' && isAdmin()) return false;
  const paye = (record && record.patient && record.patient.paiement_status === 'paye')
            || (typeof getPaiementStatus === 'function' && record && getPaiementStatus(record.id) === 'paye');
  return !!paye;
}
// ✅ v13.237 — VERROU D'ENCAISSEMENT « argent + identité » : sur une fiche payée,
//   un non-admin peut SAISIR LES RÉSULTATS (BPN, sous-traités, électrophorèses
//   revenus après paiement) mais ne touche plus à l'identité du patient, au
//   prescripteur, aux examens facturés (cases, prix) ni à l'ajustement. Seul
//   l'administrateur est exempté (dossierEncaisseVerrou renvoie false pour lui).
//   Le serveur applique la même règle (update_resultat garde patient, montant,
//   prescripteur et examens facturés d'une fiche payée pour les non-admins).
function appliquerVerrouEncaissement(record) {
  const actif = dossierEncaisseVerrou(record);
  const idFields = ['p_nom', 'p_dossier', 'p_date', 'p_age', 'p_sexe', 'p_medecin',
                    'p_service', 'p_clinique', 'p_prescripteur_id', 'p_poids'];
  const deverrou = el => {
    el.disabled = false; el.classList.remove('champ-verrouille-enc');
    el.style.removeProperty('background'); el.style.removeProperty('cursor');
    if (el.title === 'Fiche encaissée — champ verrouillé') el.title = '';
    delete el.dataset.encLock;
  };
  // Toujours repartir d'un état propre (champs ET boutons, dans toute la page).
  document.querySelectorAll('.champ-verrouille-enc').forEach(deverrou);
  const vieilleNote = document.getElementById('enc-lock-note'); if (vieilleNote) vieilleNote.remove();
  if (!actif) return;

  const verrou = el => {
    el.disabled = true; el.classList.add('champ-verrouille-enc'); el.dataset.encLock = '1';
    el.style.background = '#f1f5f9'; el.style.cursor = 'not-allowed';
    if (!el.title) el.title = 'Fiche encaissée — champ verrouillé';
  };
  // Identité patient.
  idFields.forEach(id => { const e = document.getElementById(id); if (e) verrou(e); });
  // L'ARGENT : fiche d'identification (examens cochés, prix, ajustement) et, par
  // sécurité, toute case/prix d'examen du catalogue où qu'elle soit affichée.
  document.querySelectorAll('#fiche-identification input, #fiche-identification select, #fiche-identification textarea')
    .forEach(el => { if (el.type !== 'hidden') verrou(el); });
  if (typeof getCatalogueComplet === 'function') {
    getCatalogueComplet().forEach(ex => [ex.id, 'px_' + ex.id].forEach(i => {
      const e = document.getElementById(i); if (e) verrou(e);
    }));
  }
  // Les champs de RÉSULTATS de la zone de saisie restent saisissables.
  // Mention explicite dans le bandeau d'édition.
  const banner = document.getElementById('edit-mode-banner');
  if (banner && !document.getElementById('enc-lock-note')) {
    const n = document.createElement('div');
    n.id = 'enc-lock-note';
    n.style.cssText = 'background:#ecfccb;border:1.5px solid #65a30d;color:#3f6212;padding:8px 14px;'
      + 'border-radius:var(--radius);margin-bottom:14px;font-size:12.5px;font-weight:600';
    n.textContent = '🔒 Fiche encaissée : identité du patient, examens facturés et montant verrouillés '
      + '(administrateur uniquement). Vous pouvez saisir et compléter les résultats.';
    banner.parentNode.insertBefore(n, banner.nextSibling);
  }
}

async function editRecord(id, typeOverride) {
  if (isCaissier() || isSpectateur()) { toast('Accès lecture seule — modification impossible', 'err'); return; }
  // ✅ TOUT PAR LA SÉRIE : la saisie « directe » (formulaire d'un patient)
  //   n'existe plus ; les résultats se saisissent et se corrigent dans la série.
  if (typeof ouvrirGrilleDossier === 'function') return ouvrirGrilleDossier(id);
  let record = getDB().find(x => x.id === id);
  if (!record) {
    await refreshDB();
    record = getDB().find(x => x.id === id);
  }
  if (!record) { toast('Fiche introuvable', 'err'); return; }

  // ✅ v13.112 — Dossier (une ou plusieurs analyses) : on remplit TOUT sur une
  // seule page (toutes les sections cochées empilées) et l'enregistrement route
  // chaque résultat vers sa bonne analyse. Fini le choix « quelle analyse ? »
  // et l'onglet unique qui cachait CRP quand on éditait l'Hématologie.
  if (isDossierRecord(record) && !typeOverride) {
    return fillAllResults(id);
  }

  const type      = typeOverride || record.type || 'Hématologie';
  await ensureFull(record); // ✅ v13.5 — détail complet avant édition
  const res       = getRecordResultats(record, type);
  const fakeRecord = { ...record, type, resultats: res };

  _editingRecordId = id;
  _editingType     = type;
  // Conserver le token existant du dossier (évite de générer un nouveau token à l'édition)
  _shareTokenCurrent = record.patient?.share_token || null;

  showView('saisie');
  await new Promise(res => setTimeout(res, 50));

  // Remplir le formulaire patient
  const p = record.patient || {};
  const setVal = (eid, val) => { const el = document.getElementById(eid); if (el) el.value = val || ''; };
  setVal('p_dossier', p.dossier); setVal('p_date', p.date); setVal('p_nom', p.nom);
  setVal('p_age', p.age);         setVal('p_sexe', p.sexe); setVal('p_medecin', p.medecin);
  setVal('p_service', p.service); setVal('p_clinique', p.clinique);
  marquerVenuSeul(p.venu_seul);
  if (p.sexe || p.age) updateAllRefs();
  const prescEl = document.getElementById('p_prescripteur_id');
  if (prescEl && record.prescripteur_id) prescEl.value = record.prescripteur_id;

  const TYPE_TO_TAB = {
    'Hématologie':'hema','Biochimie':'bio','Bactériologie':'bacterio',
    'Immuno-Sérologie':'sero','Parasitologie':'parasito','Groupe sanguin':'gs',// BPN supprimé v13.21
  };
  const tabKey = TYPE_TO_TAB[type] || 'hema';
  // ✅ v13.34 — Ne pas forcer _showAllExams = true en mode édition résultats
  // applyExamLocks affiche les lignes cochées et masque les autres

  document.getElementById('fiche-identification').style.display = 'none';
  document.getElementById('zone-saisie').style.display = '';
  switchTab(tabKey);
  await new Promise(res => setTimeout(res, 100));

  loadResultsIntoForm(type, res);
  ensureInterpFresh(type); // ✅ v13.1 — recalcule les interp depuis les valeurs rechargées

  // ✅ v13.34 — Geler le montant original de la fiche pendant l'édition
  // (évite que la restauration des cases cochées recalcule un nouveau prix)
  const montantOriginal = record.montant || 0;
  const montantEl = document.getElementById('montant-preview');
  if (montantEl) {
    montantEl.dataset.montantGele = montantOriginal;
    montantEl.textContent = montantOriginal.toLocaleString('fr-FR') + ' F';
  }
  // Surcharger updateMontantCurrent temporairement pour ne pas toucher au montant
  window._updateMontantCurrent_orig = window.updateMontantCurrent;
  window.updateMontantCurrent = function() {
    if (_editingRecordId) return; // gelé en mode édition
    window._updateMontantCurrent_orig && window._updateMontantCurrent_orig();
  };
  // ✅ v13.14 — En édition, on restaure les examens PAYÉS dans la fiche : leurs
  // champs sont éditables, les autres restent 🔒 (il faut les cocher pour saisir).
  if (typeof restoreFicheFromRecord === 'function' && restoreFicheFromRecord(record)) {
    _locksDisabled = false;
    if (typeof applyExamLocks === 'function') applyExamLocks();
  } else {
    // Ancien dossier sans information de paiement → on laisse tout éditable.
    _locksDisabled = true;
    if (typeof unlockAllFields === 'function') unlockAllFields();
  }
  markRequiredSections();

  // Bandeau édition
  let banner = document.getElementById('edit-mode-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'edit-mode-banner';
    banner.style.cssText = 'background:#fef3c7;border:1.5px solid #d97706;color:#92400e;padding:10px 16px;border-radius:var(--radius);margin-bottom:14px;font-size:13px;font-weight:600;display:flex;align-items:center;gap:10px';
    document.getElementById('rappel-patient')?.parentNode?.insertBefore(banner, document.getElementById('rappel-patient'));
  }
  const allTypes = getRecordTypes(record);
  banner.innerHTML = '✏️ Modification — ' + esc(type) + ' · Dossier N°' + esc(p.dossier||'') + ' · ' + esc(p.nom||'')
    + (allTypes.length > 1 ? ' <span style="font-size:11px;font-weight:400;opacity:.7">(dossier : ' + esc(allTypes.join(', ')) + ')</span>' : '')
    + ' <button onclick="cancelEdit()" style="margin-left:auto;background:none;border:1px solid #92400e;color:#92400e;padding:3px 10px;border-radius:6px;cursor:pointer;font-size:12px;font-weight:600">Annuler</button>';
  banner.style.display = 'flex';

  const rappelNom  = document.getElementById('rappel-nom');
  const rappelDoss = document.getElementById('rappel-dossier');
  if (rappelNom)  rappelNom.textContent  = (p.nom||'').toUpperCase();
  if (rappelDoss) rappelDoss.textContent = 'N° ' + (p.dossier || '');

  // ✅ Pré-remplir la réduction depuis le dossier (édition).
  if (typeof _prefillReduction === 'function') { _prefillReduction(record.patient || {}); if (typeof calcFicheTotal === 'function') calcFicheTotal(); }

  // ✅ v13.210 (option B) — verrou fin si la fiche est encaissée.
  appliquerVerrouEncaissement(record);

  window.scrollTo({ top: 0, behavior: 'smooth' });
  toast('Fiche chargée pour modification (' + type + ')', 'ok');
}

// ✅ v13.112 — Ouvrir une fiche à compléter avec TOUTES les analyses cochées
// empilées sur une seule page. Un unique bouton d'enregistrement route chaque
// résultat vers sa bonne analyse (voir saveRecordAll).
async function fillAllResults(id) {
  if (isCaissier() || isSpectateur()) { toast('Accès lecture seule — modification impossible', 'err'); return; }
  // ✅ TOUT PAR LA SÉRIE (voir editRecord).
  if (typeof ouvrirGrilleDossier === 'function') return ouvrirGrilleDossier(id);
  let record = getDB().find(x => x.id === id);
  if (!record) { await refreshDB(); record = getDB().find(x => x.id === id); }
  if (!record) { toast('Fiche introuvable', 'err'); return; }
  await ensureFull(record);

  const types = getRecordTypes(record);
  _editingRecordId   = id;
  _editingType       = null;
  _fillAllMode       = true;
  _shareTokenCurrent = record.patient?.share_token || null;

  showView('saisie');
  await new Promise(r => setTimeout(r, 50));

  // Patient
  const p = record.patient || {};
  const setVal = (eid, val) => { const el = document.getElementById(eid); if (el) el.value = val || ''; };
  setVal('p_dossier', p.dossier); setVal('p_date', p.date); setVal('p_nom', p.nom);
  setVal('p_age', p.age); setVal('p_sexe', p.sexe); setVal('p_medecin', p.medecin);
  setVal('p_service', p.service); setVal('p_clinique', p.clinique);
  marquerVenuSeul(p.venu_seul);
  setVal('p_poids', p.poids != null ? p.poids : '');
  if (p.sexe || p.age) updateAllRefs();
  const prescEl = document.getElementById('p_prescripteur_id');
  if (prescEl && record.prescripteur_id) prescEl.value = record.prescripteur_id;

  document.getElementById('fiche-identification').style.display = 'none';
  document.getElementById('zone-saisie').style.display = '';
  document.body.classList.add('fill-all-mode');

  // Construire tous les panneaux, puis charger les résultats de chaque analyse
  TAB_ORDER.forEach(t => { try { ensurePanelBuilt(t); } catch (e) {} });
  await new Promise(r => setTimeout(r, 100));
  types.forEach(t => { const rr = getRecordResultats(record, t); if (rr) loadResultsIntoForm(t, rr); });
  types.forEach(t => { try { ensureInterpFresh(t); } catch (e) {} });
  // ✅ v13.196 — Créatinine et poids maintenant chargés : recalculer le DFG.
  if (typeof recalcDFG === 'function') recalcDFG();

  // Montant gelé (comme en édition simple)
  const montantOriginal = record.montant || 0;
  const montantEl = document.getElementById('montant-preview');
  if (montantEl) {
    montantEl.dataset.montantGele = montantOriginal;
    montantEl.textContent = montantOriginal.toLocaleString('fr-FR') + ' F';
  }
  window._updateMontantCurrent_orig = window.updateMontantCurrent;
  window.updateMontantCurrent = function () {
    if (_editingRecordId) return;
    window._updateMontantCurrent_orig && window._updateMontantCurrent_orig();
  };

  // Restaurer les cases cochées de TOUTES les analyses + appliquer les verrous
  _locksDisabled = false;
  const _cochesRestaurees = (typeof restoreFicheFromRecord === 'function')
    ? restoreFicheFromRecord(record) : false;
  // ✅ v13.135 — Dossier sans info d'examens cochés (ancien format ou corrompu par
  // une saisie série d'une version antérieure) : mode RÉCUPÉRATION. On déverrouille
  // tout, on reconstruit les cases depuis les résultats déjà présents, et on révèle
  // TOUS les panneaux pour que l'utilisateur puisse compléter/corriger puis
  // ré-enregistrer (ce qui reconstruit « _examens_coches »).
  const _modeRecuperation = !_cochesRestaurees;
  if (_modeRecuperation) {
    _locksDisabled = true;
    if (typeof reconstruireCochesDepuisForm === 'function') reconstruireCochesDepuisForm();
  }
  if (typeof applyExamLocks === 'function') applyExamLocks();

  // Révéler les panneaux : par défaut ceux qui ont au moins un examen coché ;
  // en mode récupération, TOUS (pour permettre de ré-ajouter un examen perdu).
  TAB_ORDER.forEach(tid => {
    const panel = document.getElementById('panel-' + tid);
    if (!panel) return;
    if (_modeRecuperation) { panel.classList.add('active'); return; }
    const anyChecked = getCatalogueComplet().filter(ex => ex.tab === tid)
      .some(ex => document.getElementById(ex.id)?.checked);
    panel.classList.toggle('active', anyChecked);
  });

  if (typeof markRequiredSections === 'function') markRequiredSections();
  // ✅ v13.114 — Masquer aussi les lignes des examens non cochés dans les cartes
  // partagées (cohérent avec la nouvelle saisie « tout sur une page »).
  // ✅ v13.135 — En mode récupération, on laisse TOUTES les lignes visibles pour
  // que l'utilisateur puisse ré-ajouter un examen dont l'info avait été perdue.
  if (!_modeRecuperation && typeof hideUncheckedExamRows === 'function') hideUncheckedExamRows();

  // Boutons : masquer les « Enregistrer » par onglet, montrer le bouton unique
  document.querySelectorAll('button[onclick^="saveThenNext"]').forEach(b => b.style.display = 'none');
  const btnAll = document.getElementById('btn-save-all');
  if (btnAll) { btnAll.style.display = 'inline-flex'; btnAll.innerHTML = '💾 Enregistrer les résultats'; }

  // Bandeau
  let banner = document.getElementById('edit-mode-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'edit-mode-banner';
    banner.style.cssText = 'background:#fef3c7;border:1.5px solid #d97706;color:#92400e;padding:10px 16px;border-radius:var(--radius);margin-bottom:14px;font-size:13px;font-weight:600;display:flex;align-items:center;gap:10px';
    document.getElementById('rappel-patient')?.parentNode?.insertBefore(banner, document.getElementById('rappel-patient'));
  }
  banner.innerHTML = '✏️ Compléter les résultats — Dossier N°' + esc(p.dossier || '') + ' · ' + esc(p.nom || '')
    + ' <span style="font-size:11px;font-weight:400;opacity:.7">(' + esc(types.join(', ')) + ')</span>'
    + ' <button onclick="cancelEdit()" style="margin-left:auto;background:none;border:1px solid #92400e;color:#92400e;padding:3px 10px;border-radius:6px;cursor:pointer;font-size:12px;font-weight:600">Annuler</button>';
  banner.style.display = 'flex';

  const rappelNom = document.getElementById('rappel-nom');
  const rappelDoss = document.getElementById('rappel-dossier');
  if (rappelNom)  rappelNom.textContent  = (p.nom || '').toUpperCase();
  if (rappelDoss) rappelDoss.textContent = 'N° ' + (p.dossier || '');

  // ✅ Pré-remplir la réduction depuis le dossier (édition).
  if (typeof _prefillReduction === 'function') { _prefillReduction(record.patient || {}); if (typeof calcFicheTotal === 'function') calcFicheTotal(); }

  // ✅ v13.210 (option B) — verrou fin si la fiche est encaissée.
  appliquerVerrouEncaissement(record);

  window.scrollTo({ top: 0, behavior: 'smooth' });
  toast('Fiche chargée — remplissez tous les examens puis « Enregistrer les résultats »', 'ok');
}

// ✅ v13.112 — Enregistrement atomique de TOUTES les analyses en un seul appel.
// Route chaque résultat vers sa bonne analyse ; ne réinitialise pas
// _editingRecordId en cours de route (contrairement à une boucle sur
// _saveRecordImpl, qui créerait des doublons dès la 2ᵉ analyse).
async function saveRecordAll() {
  const p = getPatient();
  if (!validatePatient(p)) return;
  // ✅ v13.114 — Nouvelle saisie « tout sur une page » (aucun dossier existant) :
  // création atomique d'un seul dossier avec TOUTES les analyses cochées.
  if (!_editingRecordId) { return saveRecordAllFresh(); }
  // ✅ v13.141 — CORRECTIF « les valeurs s'évaporent ».
  // Le statut de paiement était lu depuis un cache local (localStorage), donc
  // PROPRE À CHAQUE POSTE : la caisse encaissait sur son ordinateur, le poste de
  // saisie continuait de voir « non payé », refusait l'enregistrement et
  // basculait vers la caisse — les résultats tapés étaient perdus.
  // Désormais : on revérifie auprès du SERVEUR avant de bloquer, et surtout on
  // ne quitte JAMAIS la vue de saisie (les valeurs restent à l'écran).
  if (_editingRecordId && !isDossierPaye(_editingRecordId)) {
    try { await refreshDB(true); } catch (e) {}
  }
  if (_editingRecordId && !isDossierPaye(_editingRecordId)) {
    // ✅ v13.251 — Refus consigné au journal des anomalies (fenêtre, pas un message rouge).
    if (typeof signalerAnomalie === 'function') signalerAnomalie('Paiement requis : enregistrement des résultats refusé (dossier non encaissé)');
    let allerCaisse = false;
    if (typeof showConfirmModal === 'function') {
      allerCaisse = await showConfirmModal({
        icon: '🔒', title: 'Paiement requis',
        message: 'Ce dossier n\'est pas encore encaissé, l\'enregistrement est donc refusé.'
          + '<br><br><strong>Vos résultats saisis sont conservés à l\'écran.</strong> '
          + 'Encaissez le dossier, puis revenez ici et cliquez de nouveau sur « Enregistrer ».',
        confirmText: 'Aller à la caisse', cancelText: 'Rester sur la saisie'
      });
    } else {
      toast('🔒 Paiement requis — vos saisies sont conservées', 'err');
    }
    if (allerCaisse) showView('caisse');
    return;
  }
  // ✅ v13.284 — Âge / sexe manquants : demandés ici, et les normes recalculées.
  if (!await assurerAgeSexeResultats(getDB().find(rr => rr.id === _editingRecordId), p)) return;
  showLoading('Enregistrement…');
  try {
    const existing = getDB().find(rr => rr.id === _editingRecordId);
    if (!existing) { hideLoading(); toast('Fiche introuvable', 'err'); return; }

    const TT = { hema:'Hématologie', bio:'Biochimie', bacterio:'Bactériologie',
                 sero:'Immuno-Sérologie', parasito:'Parasitologie', gs:'Groupe sanguin' };
    const base = existing.resultats || {};
    const newRes = { ...base };
    newRes._types          = Array.isArray(base._types) ? [...base._types] : [];
    newRes._examens_coches = { ...(base._examens_coches || {}) };
    newRes._examens_prix   = { ...(base._examens_prix   || {}) };
    newRes._montants       = { ...(base._montants       || {}) };
    const montantParTab = JSON.parse(document.getElementById('montant-preview')?.dataset?.montantParTab || '{}');
    let anyCritical = false;

    TAB_ORDER.forEach(tid => {
      const type = TT[tid];
      if (!type) return;
      const coches = getCatalogueComplet().filter(ex => ex.tab === tid && document.getElementById(ex.id)?.checked);
      if (!coches.length) return;                  // analyse non demandée → on n'y touche pas
      try { ensureInterpFresh(type); } catch (e) {}
      const tr = collectResults(type);
      try { if (checkValeursCritiques(tr).length) anyCritical = true; } catch (e) {}
      newRes[type] = tr;
      if (!newRes._types.includes(type)) newRes._types.push(type);
      newRes._examens_coches[type] = coches.map(ex => ex.label);
      const prix = {};
      coches.forEach(ex => { const px = document.getElementById('px_' + ex.id); prix[ex.label] = px ? (parseInt(px.value || '0') || 0) : (ex.prix || 0); });
      newRes._examens_prix[type] = prix;
      if (newRes._montants[type] == null) newRes._montants[type] = montantParTab[tid] || 0;
    });

    newRes._facture_seule = false;                 // des résultats ont été saisis
    if (anyCritical) p.has_critical = true;
    // Montant gelé : on conserve le total facturé du dossier
    const newMontant = existing.montant || Object.values(newRes._montants).reduce((s, m) => s + (Number(m) || 0), 0);

    const saved = await updateRecordRemote(_editingRecordId, {
      patient: p, type: 'Dossier', resultats: newRes, montant: newMontant,
      prescripteur_id: (document.getElementById('p_prescripteur_id')?.value) || existing.prescripteur_id || null,
    }, { onlyResultats: true });

    if (saved) {
      const _idSauve = _editingRecordId;
      _editingRecordId = null; _editingType = null; _fillAllMode = false;
      if (window._updateMontantCurrent_orig) { window.updateMontantCurrent = window._updateMontantCurrent_orig; window._updateMontantCurrent_orig = null; }
      document.body.classList.remove('fill-all-mode');
      document.querySelectorAll('button[onclick^="saveThenNext"]').forEach(b => b.style.display = '');
      hideLoading();
      toast('✅ Résultats enregistrés', 'ok');
      // ✅ v13.212 — Statut de saisie AUTOMATIQUE : si tous les examens demandés
      //   sont remplis, le dossier passe « rendu » (Terminé) sans action manuelle.
      await _autoStatutApresSave(_idSauve);
      await refreshDB(true);
      // ✅ v13.141 — Paillasse supprimée : on revient simplement à l'historique.
      showView('historique');
    } else {
      hideLoading();
    }
  } catch (e) {
    hideLoading();
    toast('Erreur : ' + (e.message || e), 'err');
  }
}

// ✅ v13.114 — Enregistrement atomique d'une NOUVELLE saisie « tout sur une page ».
// Crée UN seul dossier contenant toutes les analyses cochées + leurs résultats,
// en un unique insert. Évite l'ancien parcours saveAllTabs → boucle de
// _saveRecordImpl, qui régénérait le numéro de dossier entre chaque analyse et
// pouvait éclater un même patient en plusieurs dossiers.
async function saveRecordAllFresh() {
  const p = getPatient();
  if (!validatePatient(p)) return;

  const TT = { hema:'Hématologie', bio:'Biochimie', bacterio:'Bactériologie',
               sero:'Immuno-Sérologie', parasito:'Parasitologie', gs:'Groupe sanguin' };

  // Vérifier qu'au moins un examen est coché.
  const tabsCoches = TAB_ORDER.filter(tid => TT[tid] &&
    getCatalogueComplet().some(ex => ex.tab === tid && document.getElementById(ex.id)?.checked));
  if (!tabsCoches.length) { toast('⚠ Aucun examen coché', 'err'); return; }
  if (!await assurerAgeSexe(p)) return;   // ✅ v13.284

  showLoading('Enregistrement…');
  try {
    // Anti-doublon : fermer la fenêtre entre l'aperçu du numéro et l'écriture.
    let cacheComplet;
    try { cacheComplet = await refreshDB(true); }
    catch (e) { cacheComplet = (typeof getDB === 'function' ? getDB() : []); }
    const dup = (cacheComplet || []).find(rr =>
      rr.patient?.dossier === p.dossier && !rr.deletedAt && !rr._hardDeleted);
    if (dup) {
      hideLoading();
      const ok = await showConfirmModal({
        icon: '⚠️', title: 'Numéro de dossier déjà utilisé',
        message: 'Le dossier N° ' + esc(p.dossier || '') + ' existe déjà (' + esc(dup.patient?.nom || '') + '). Générer un nouveau numéro et enregistrer ? (Annuler pour vérifier d\'abord.)',
        confirmText: 'Nouveau numéro + enregistrer', cancelText: 'Annuler'
      });
      if (!ok) return;
      await regenDossier();
      p.dossier = getPatient().dossier;
      showLoading('Enregistrement…');
    }

    const montantParTab = JSON.parse(document.getElementById('montant-preview')?.dataset?.montantParTab || '{}');
    const newRes = { _types: [], _montants: {}, _examens_coches: {}, _examens_prix: {}, _facture_seule: false };
    let anyCritical = false;

    TAB_ORDER.forEach(tid => {
      const type = TT[tid];
      if (!type) return;
      const coches = getCatalogueComplet().filter(ex => ex.tab === tid && document.getElementById(ex.id)?.checked);
      if (!coches.length) return;                    // analyse non demandée
      try { ensureInterpFresh(type); } catch (e) {}
      const tr = collectResults(type);
      try { if (checkValeursCritiques(tr).length) anyCritical = true; } catch (e) {}
      newRes[type] = tr;
      newRes._types.push(type);
      newRes._examens_coches[type] = coches.map(ex => ex.label);
      const prix = {};
      coches.forEach(ex => { const px = document.getElementById('px_' + ex.id); prix[ex.label] = px ? (parseInt(px.value || '0') || 0) : (ex.prix || 0); });
      newRes._examens_prix[type] = prix;
      newRes._montants[type] = montantParTab[tid] || Object.values(prix).reduce((s, v) => s + (Number(v) || 0), 0);
    });

    if (anyCritical) p.has_critical = true;
    const montant = Object.values(newRes._montants).reduce((s, m) => s + (Number(m) || 0), 0);
    const prescripteurId = document.getElementById('p_prescripteur_id')?.value || null;

    const saved = await insertRecordRemote({
      patient: p, type: 'Dossier', resultats: newRes, montant,
      prescripteur_id: prescripteurId || null,
    });

    if (saved) {
      _fillAllMode = false;
      _editingRecordId = null; _editingType = null;
      document.body.classList.remove('fill-all-mode');
      document.querySelectorAll('button[onclick^="saveThenNext"]').forEach(b => b.style.display = '');
      hideLoading();
      toast('✅ Dossier N°' + (p.dossier || '') + ' enregistré — ' + montant.toLocaleString('fr-FR') + ' FCFA', 'ok');
      // ✅ v13.212 — Statut de saisie AUTOMATIQUE (voir fillAllResults).
      if (saved.id != null) await _autoStatutApresSave(saved.id);
      await refreshDB(true);
      // ✅ v13.117 — « Enregistrer + Imprimer » : imprimer le dossier tout juste créé.
      if (window._printAfterSave && saved && saved.id != null) {
        window._printAfterSave = false;
        try { if (typeof printRecord === 'function') await printRecord(saved.id); } catch (e) {}
      }
      window._printAfterSave = false;
      // ✅ v13.141 — Paillasse supprimée : on repart sur une fiche vierge.
      if (typeof resetFicheIdentif === 'function') await resetFicheIdentif();
    } else {
      hideLoading();
    }
  } catch (e) {
    hideLoading();
    toast('Erreur : ' + (e.message || e), 'err');
  }
}

// Modal de sélection du type à modifier pour les dossiers multi-analyses
function showEditTypeModal(id, types) {
  let modal = document.getElementById('edit-type-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'edit-type-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:500;display:flex;align-items:center;justify-content:center';
    document.body.appendChild(modal);
  }
  modal.innerHTML = `
    <div style="background:#fff;border-radius:var(--radius-lg);padding:28px;max-width:420px;width:90%;box-shadow:var(--shadow-lg)">
      <div style="font-size:16px;font-weight:800;color:var(--cpmi-deep);margin-bottom:6px">Quel examen modifier ?</div>
      <p style="font-size:13px;color:var(--text-muted);margin-bottom:18px">Ce dossier contient plusieurs analyses. Choisissez celle à modifier :</p>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${types.map(t => `
          <button class="btn btn-outline" style="justify-content:flex-start;font-size:13px"
            onclick="document.getElementById('edit-type-modal').remove(); editRecord(${id},'${t}')">
            ${t}
          </button>`).join('')}
      </div>
      <button class="btn btn-outline" style="margin-top:14px;width:100%;justify-content:center;color:var(--text-muted)"
        onclick="document.getElementById('edit-type-modal').remove()">Annuler</button>
    </div>`;
  modal.style.display = 'flex';
}


function cancelEdit() {
  _editingRecordId = null;
  // ✅ v13.112 — sortir du mode « remplir tout sur une page »
  _fillAllMode = false;
  document.body.classList.remove('fill-all-mode');
  document.querySelectorAll('button[onclick^="saveThenNext"]').forEach(b => b.style.display = '');
  // ✅ v13.114 — Ré-afficher les lignes masquées par hideUncheckedExamRows().
  document.querySelectorAll('#zone-saisie tr, #zone-saisie .abg-row').forEach(row => { row.style.display = ''; });
  { const pb = document.getElementById('btn-save-print'); if (pb) pb.style.display = 'none'; }
  // ✅ v13.34 — Restaurer updateMontantCurrent si gelé
  if (window._updateMontantCurrent_orig) {
    window.updateMontantCurrent = window._updateMontantCurrent_orig;
    window._updateMontantCurrent_orig = null;
  }
  const montantEl = document.getElementById('montant-preview');
  if (montantEl) delete montantEl.dataset.montantGele;
  const banner = document.getElementById('edit-mode-banner');
  if (banner) banner.style.display = 'none';
  newPatient();
  if (typeof applyExamLocks === 'function') applyExamLocks();
}

// ✅ v13.29 — Modifier la fiche d'accueil (patient + examens) sans changer le numéro de dossier
async function editFicheIdentif(id) {
  if (isCaissier() || isSpectateur()) { toast('Accès lecture seule — modification impossible', 'err'); return; }
  let record = getDB().find(x => x.id === id);
  if (!record) {
    showLoading('Chargement…');
    await refreshDB();
    hideLoading();
    record = getDB().find(x => x.id === id);
  }
  if (!record) { toast('Fiche introuvable', 'err'); return; }

  await ensureFull(record); // charge le dossier complet si nécessaire

  _editingFicheId     = id;
  _editingRecordId    = null; // s'assurer qu'on n'est pas en mode résultats
  _shareTokenCurrent  = record.patient?.share_token || null;

  showView('saisie');
  await new Promise(r => setTimeout(r, 60));

  // Afficher la fiche d'identification, masquer la zone de saisie de résultats
  document.getElementById('fiche-identification').style.display = '';
  document.getElementById('zone-saisie').style.display = 'none';

  // Remplir les champs patient
  const p = record.patient || {};
  ['dossier','date','nom','age','sexe','medecin','service','clinique'].forEach(k => {
    const el = document.getElementById('p_' + k);
    if (el) el.value = p[k] || '';
  });
  marquerVenuSeul(p.venu_seul);              // ✅ v13.291 — avant onPrescripteurChange

  // Téléphone — fiche saisie + modale édition
  const telSaisie = document.getElementById('p_telephone');
  if (telSaisie && p.telephone) telSaisie.value = p.telephone;
  const telEdit = document.getElementById('ep_telephone');
  if (telEdit && p.telephone) telEdit.value = p.telephone;

  // Prescripteur
  const prescEl = document.getElementById('p_prescripteur_id');
  if (prescEl && record.prescripteur_id) {
    prescEl.value = record.prescripteur_id;
    if (typeof onPrescripteurChange === 'function') onPrescripteurChange();
  }

  // Mettre à jour les références (âge/sexe)
  if (typeof updateAllRefs === 'function') updateAllRefs();

  // Restaurer les examens cochés et leurs prix depuis le dossier existant
  if (typeof restoreFicheFromRecord === 'function') restoreFicheFromRecord(record);

  // ✅ v13.34 — En mode editFicheIdentif, le prix est recalculable librement
  // (l'utilisateur peut cocher/décocher des examens)
  // Restaurer updateMontantCurrent si gelé par un mode édition précédent
  if (window._updateMontantCurrent_orig) {
    window.updateMontantCurrent = window._updateMontantCurrent_orig;
    window._updateMontantCurrent_orig = null;
  }
  // ✅ Pré-remplir la réduction depuis le dossier (édition de la fiche).
  if (typeof _prefillReduction === 'function') _prefillReduction(record.patient || {});
  if (typeof calcFicheTotal === 'function') calcFicheTotal();

  // Bandeau d'édition sur la fiche d'accueil
  let banner = document.getElementById('fiche-edit-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'fiche-edit-banner';
    banner.style.cssText = [
      'background:#f0fdf4','border:2px solid #16a34a','color:#166534',
      'padding:10px 16px','border-radius:var(--radius)','margin:10px 0 14px',
      'font-size:13px','font-weight:600','display:flex','align-items:center','gap:10px'
    ].join(';');
    // Insérer juste sous le titre de la card
    const titleEl = document.getElementById('fiche-identif-title');
    if (titleEl) titleEl.insertAdjacentElement('afterend', banner);
    else document.getElementById('fiche-identification').prepend(banner);
  }
  banner.innerHTML = '🗂 Modification fiche d\'accueil — <strong>N° ' + esc(p.dossier || '') + '</strong>'
    + ' &nbsp;·&nbsp; ' + esc((p.nom || '').toUpperCase())
    + ' <button onclick="cancelEditFiche()" style="margin-left:auto;background:none;border:1.5px solid #16a34a;color:#166534;padding:3px 12px;border-radius:6px;cursor:pointer;font-size:12px;font-weight:700">✕ Annuler</button>';
  banner.style.display = 'flex';

  // Adapter le bouton "Enregistrer sans saisie"
  const btnSave = document.querySelector('button[onclick="enregistrerFicheIdentif()"]');
  if (btnSave) btnSave.innerHTML = '💾 Mettre à jour la fiche';

  // Verrouiller le champ numéro de dossier (lecture seule, déjà readonly)
  const dossEl = document.getElementById('p_dossier');
  if (dossEl) dossEl.style.outline = '2px solid #16a34a';

  window.scrollTo({ top: 0, behavior: 'smooth' });
  toast('🗂 Fiche chargée — modifiez et cliquez "Mettre à jour"', 'ok');
}

function cancelEditFiche() {
  _editingFicheId = null;
  const banner = document.getElementById('fiche-edit-banner');
  if (banner) banner.style.display = 'none';
  const dossEl = document.getElementById('p_dossier');
  if (dossEl) dossEl.style.outline = '';
  const btnSave = document.querySelector('button[onclick="enregistrerFicheIdentif()"]');
  if (btnSave) btnSave.innerHTML = '💾 Enregistrer sans saisie';
  newPatient();
}

// ✅ v13.30 — Met à jour le bouton de verrouillage sans re-render complet
function _updateLockBtn(id, record) {
  const btn = document.getElementById('lock-btn-' + id);
  if (!btn) return;
  const locked = !!record.restrictedBy;
  btn.style.cssText = 'padding:4px 8px;font-size:11px;margin-left:3px;' + (locked
    ? 'background:#fef3c7;color:#92400e;border:1px solid #fbbf24'
    : 'background:#f8fafc;color:#94a3b8;border:1px solid #e2e8f0');
  btn.title = (isAdmin() && locked && record.restrictedBy)
    ? 'Restreint par ' + record.restrictedBy
    : (locked ? 'Fiche masquée (cliquer pour lever la restriction)' : 'Masquer aux autres profils');
  btn.textContent = locked ? '🔒' : '🔓';
}

// ✅ v13.30 — Restriction de visibilité par profil (optimiste + modal custom)
async function toggleRestriction(id) {
  const record = _dbCache.find(r => r.id === id);
  if (!record) { toast('Fiche introuvable', 'err'); return; }

  // ✅ v13.116/245 — Règle commune : voir peutMasquerFiche (ui-auth.js).
  if (!peutMasquerFiche(record)) {
    if (isResponsable()) toast('Cette fiche ne peut pas être modifiée depuis votre compte', 'err');
    else if (record.createdBy !== _currentUser?.username) toast('Vous ne pouvez masquer que vos propres fiches', 'err');
    else toast('Fiche masquée par l\'administrateur', 'err');
    return;
  }

  const isRestricted = !!record.restrictedBy;
  const confirmed = await showConfirmModal({
    icon: isRestricted ? '🔓' : '🔒',
    title: isRestricted ? 'Lever la restriction ?' : 'Masquer cette fiche ?',
    message: isRestricted
      ? 'Cette fiche redeviendra visible pour tous les profils.'
      : 'Elle n\'apparaîtra plus dans l\'historique ni dans les calculs des autres profils.',
    confirmText: isRestricted ? 'Lever' : 'Masquer',
    cancelText: 'Annuler'
  });
  if (!confirmed) return;

  // ✅ Mise à jour optimiste — effet immédiat sans attendre la DB
  const prevRestricted = record.restrictedBy;
  record.restrictedBy = isRestricted ? null : (_currentUser?.username || '');
  _updateLockBtn(id, record);

  // ✅ v13.33 — Hors ligne : enfiler l'action, la garder localement
  if (!navigator.onLine || String(id).startsWith('tmp_')) {
    enqueueAction('toggle_restriction', id);
    renderHistory();
    toast('📴 Hors ligne — ' + (isRestricted ? 'restriction levée' : 'fiche masquée') + ' localement', 'ok');
    return;
  }

  // Appel RPC en arrière-plan
  const { data, error } = await _sb.rpc('toggle_restriction', { p_token: TK(), p_id: id });

  if (error || (data !== 'restricted' && data !== 'unrestricted')) {
    // Annuler la mise à jour optimiste
    record.restrictedBy = prevRestricted;
    _updateLockBtn(id, record);
    if (data === 'unauthorized') { toast('Session expirée — reconnectez-vous', 'err'); return; }
    if (data === 'forbidden')    { toast('Action non autorisée', 'err'); return; }
    if (data === 'not_found')    { toast('Fiche introuvable en base', 'err'); return; }
    toast(error ? 'Erreur : ' + error.message : 'Réponse inattendue : ' + data, 'err');
    return;
  }

  if (data === 'restricted') {
    record.restrictedBy = _currentUser?.username;
    toast('🔒 Fiche masquée — les autres profils ne la verront plus', 'ok');
  } else {
    record.restrictedBy = null;
    toast('🔓 Restriction levée — fiche à nouveau visible par tous', 'ok');
  }
  _updateLockBtn(id, record);
  // ✅ v13.30 — Re-render : la fiche masquée reste visible mais grisée,
  //   et le total en bas est recalculé sans elle. Met aussi à jour le bouton "Mes fiches masquées".
  await renderHistory();
}

// Recharge les résultats sauvegardés dans les champs du formulaire (mode édition)
function loadResultsIntoForm(type, res) {
  const setVal = (id, val) => { const el = document.getElementById(id); if (el && val !== undefined && val !== '') el.value = val; };
  const setSel = (id, val) => { const el = document.getElementById(id); if (el && val) el.value = val; };

  if (type === 'Hématologie') {
    // NFS params normaux
    [...HEMA_PARAMS].forEach(p => {
      const v = res[p.name];
      if (v && v.valeur) setVal('v_' + p.id, v.valeur);
    });
    // FL : le champ de saisie attend le % — on recharge pct s'il existe, sinon valeur
    HEMA_FL.forEach(p => {
      const v = res[p.name];
      if (!v) return;
      const val = v.pct !== undefined && v.pct !== '' ? v.pct : v.valeur;
      if (val) setVal('v_' + p.id, val);
    });
    calcConstantes(); calcFLAbsolues();
    ['Hb A','Hb A2','Hb F','Hb S','Hb C','Hb D','Hb E'].forEach(n => {
      const v = res[n]; if (v && v.valeur) {
        const id = n.toLowerCase().replace(/\s+/g,'_').replace('hb_','ephb_');
        setVal(id, v.valeur);
      }
    });
    setSel('ephb_profil', res['Profil Hb']);
    setVal('ephb_commentaire', res['Commentaire Hb']);
    setSel('ge_result', res['GE - Résultat']);
    setSel('ge_espece', res['GE - Espèce']);
    setVal('ge_para', res['GE - Parasitémie (%)']);
    setVal('ge_densite', res['GE - Densité parasitaire (/µL)']);
    setSel('ge_stade', res['GE - Stade']);
    setSel('ge_tdr', res['GE - TDR']);
    setVal('ge_obs', res['GE - Observation']);
    setSel('gs_abo_hema', res['GS - ABO'] || res['Groupe ABO']);
    setSel('gs_rh_hema',  res['GS - Rhésus'] || res['Rhésus']);
    setSel('crp_valeur', res['CRP - Valeur']);
    if (res['CRP - Valeur']) interpretCRP();
    WIDAL_ANTIGENES.forEach(ag => {
      const w = res['Widal - ' + ag.name];
      if (w) {
        setSel('widal_' + ag.id, w.titre);
        setSel('widal_cin_' + ag.id, w.cinetique);
      }
    });
    if (Object.keys(res).some(k => k.startsWith('Widal'))) interpretWidal();
  }
  else if (type === 'Biochimie') {
    [...BIO_GLUCIDES,...BIO_REIN,...BIO_FOIE,...BIO_LIPIDES,...BIO_IONO,...BIO_FER,...BIO_CARD,...BIO_HORM,...BIO_COAG,...BIO_AUTRE].forEach(p => {
      const v = res[p.name];
      if (v && v.valeur) setVal('v_' + p.id, v.valeur);
    });
    if (typeof calcLDL === 'function') calcLDL();
  }
  else if (type === 'Bactériologie') {
    setSel('bac_type', res['Type de prélèvement']);
    setVal('bac_site', res['Site / Précision']);
    setSel('bac_aspect', res['Aspect']);
    setSel('bac_couleur', res['Couleur']);
    setSel('bac_odeur', res['Odeur']);
    setSel('bac_ph', res['pH']);
    setVal('ef_leuco', res['Leucocytes (/mm³)']);
    setVal('ef_hematies', res['Hématies (/mm³)']);
    setSel('ef_epitheliales', res['Cellules épithéliales']);
    setSel('ef_cylindres', res['Cylindres']);
    setSel('ef_cristaux', res['Cristaux']);
    setSel('ef_bacteries', res['Bactéries (état frais)']);
    setSel('ef_levures', res['Levures']);
    setVal('ef_parasites', res['Parasites']);
    setSel('ef_sperma', res['Spermatozoïdes']);
    setSel('bac_gram', res['Coloration de Gram']);
    setSel('bac_gram_abond', res['Gram - Abondance']);
    setVal('bac_gram_comment', res['Gram - Commentaire']);
    setSel('bac_culture', res['Culture']);
    setSel('bac_numeration', res['Numération bactérienne']);
    setVal('bac_germe', res['Germe identifié']);
    setVal('bac_germe2', res['2ème germe']);
    setVal('bac_milieux', res['Milieux de culture']);
    setVal('bac_obs', res['Observations']);
    setVal('bac_abg_comment', res['Commentaire antibiogramme']);
    const isAfg = res['Mode: ABG/AFG'] === 'afg';
    if (isAfg) setAbgMode('afg');
    const abList = isAfg ? AFG_ANTIFONGIQUES : ABG_ANTIBIOS;
    const abPfx  = isAfg ? 'afg_' : 'abg_';
    const abKey  = isAfg ? 'AFG_' : 'ABG_';
    abList.forEach(ab => {
      const v = res[abKey + ab];
      const sel = document.querySelector('#' + abPfx + ab.replace(/[^a-z]/gi,'_') + ' select');
      if (sel && v) { sel.value = v; updateAbgColor(sel, ab); }
    });
  }
  else if (type === 'Immuno-Sérologie' && typeof SERO_TESTS !== 'undefined') {
    SERO_TESTS.forEach(t => {
      const v = res[t.name];
      if (!v) return;
      // ✅ v13.102 — restaurer le mode qual/quant (dossiers anciens : déduit
      // du type par défaut), puis les champs unifiés.
      const mode = v.mode || (t.type === 'quant' ? 'quant' : 'qual');
      setSel('smode_'+t.id, mode);
      if (typeof toggleSeroMode === 'function') toggleSeroMode(t.id);
      setSel('sr_'+t.id, v.resultat);
      setVal('sv_'+t.id, v.valeur);
      setVal('so_'+t.id, v.obs);
    });
    // ✅ v13.135 — CRP, Widal et Groupe/Rh sont stockés SOUS « Immuno-Sérologie »
    // par collectResults (onglet Sérologie) mais n'étaient PAS rechargés ici : une
    // fiche CRP rouverte pour édition revenait vide. On les restaure désormais.
    setSel('crp_valeur', res['CRP - Valeur']);
    if (res['CRP - Valeur'] && typeof interpretCRP === 'function') interpretCRP();
    if (typeof WIDAL_ANTIGENES !== 'undefined') {
      WIDAL_ANTIGENES.forEach(ag => {
        const w = res['Widal - ' + ag.name];
        if (w) { setSel('widal_' + ag.id, w.titre); setSel('widal_cin_' + ag.id, w.cinetique); }
      });
      if (Object.keys(res).some(k => k.startsWith('Widal')) && typeof interpretWidal === 'function') interpretWidal();
    }
    setSel('gs_abo_hema', res['Groupe ABO']);
    setSel('gs_rh_hema',  res['Rhésus']);
  }
  else if (type === 'Groupe sanguin') {
    setSel('gs_abo', res['Groupe ABO']);
    setSel('gs_rh',  res['Rhésus']);
    setVal('gs_obs', res['Commentaire GS']);
  }
  else if (type === 'Parasitologie') {
    // ✅ v13.36 — CORRECTIF : les anciens ids eps_* n'existaient pas → l'édition
    // n'affichait rien et le ré-enregistrement effaçait les données. On restaure
    // désormais les vrais champs para_*/pe_* (miroir de collectResults).
    setSel('para_type',        res["Type d'examen"]);
    setSel('para_resultat',    res['Résultat global']);
    setSel('para_coloration',  res['Coloration']);
    setSel('para_espece',      res['Espèce plasmodiale']);
    setVal('para_parasitemie', res['Parasitémie (%)']);
    setVal('para_densite',     res['Densité parasitaire /µL']);
    setSel('para_stade',       res['Stade parasitaire']);
    setVal('para_indice',      res['Indice érythrocytaire']);
    setSel('para_tdr',         res['TDR paludisme']);
    if (typeof PARA_EPS !== 'undefined') {
      PARA_EPS.forEach(pa => {
        const id = 'pe_' + pa.replace(/[^a-z]/gi,'_');
        if (res[pa] !== undefined) setSel(id, res[pa]);
      });
    }
    setVal('para_obs', res['Observations']);
  }
  else if (type === 'Bilan prénatal') {
    // ✅ v12.4 — restaurer les examens inclus cochés
    if (Array.isArray(res['_bpn_inclus'])) {
      buildBpnCompo();
      BPN_EXAMENS.forEach(e => {
        const cb = document.getElementById(e.id);
        if (cb) cb.checked = res['_bpn_inclus'].includes(e.label);
      });
    }
    BPN_NFS.forEach(p => { const v=res[p.name]; if (v&&v.valeur) setVal('v_'+p.id, v.valeur); });
    BPN_FL.forEach(p => { const v=res[p.name]; if (v&&v.valeur) setVal('v_'+p.id, v.valeur); });
    if (typeof calcConstantesBPN === 'function') calcConstantesBPN();
    if (typeof calcBpnFLAbsolues === 'function') calcBpnFLAbsolues();
    // Biochimie BPN (clone bpn2_)
    [...BIO_GLUCIDES,...BIO_REIN,...BIO_FOIE,...BIO_LIPIDES,...BIO_IONO,...BIO_FER,...BIO_CARD,...BIO_HORM,...BIO_COAG,...BIO_AUTRE].forEach(p => {
      const v = res['BIO_'+p.name];
      if (v && v.valeur) setVal('bpn2_v_'+p.id, v.valeur);
    });
    // Bactério BPN (clone bpn3_) — restauration complète
    setSel('bpn3_bac_type',         res['BAC - Type']);
    setVal('bpn3_bac_site',         res['BAC - Site']);
    setSel('bpn3_bac_aspect',       res['BAC - Aspect']);
    setSel('bpn3_bac_couleur',      res['BAC - Couleur']);
    setSel('bpn3_bac_odeur',        res['BAC - Odeur']);
    setSel('bpn3_bac_ph',           res['BAC - pH']);
    setVal('bpn3_ef_leuco',         res['BAC - Leucocytes']);
    setVal('bpn3_ef_hematies',      res['BAC - Hématies']);
    setSel('bpn3_ef_bacteries',     res['BAC - Bactéries']);
    setSel('bpn3_ef_epitheliales',  res['BAC - Épithéliales']);
    setSel('bpn3_ef_levures',       res['BAC - Levures']);
    setVal('bpn3_ef_parasites',     res['BAC - Parasites']);
    setSel('bpn3_bac_gram',         res['BAC - Gram']);
    setVal('bpn3_bac_gram_comment', res['BAC - Gram comment']);
    setSel('bpn3_bac_culture',      res['BAC - Culture']);
    setSel('bpn3_bac_numeration',   res['BAC - Numération']);
    setVal('bpn3_bac_germe',        res['BAC - Germe']);
    setVal('bpn3_bac_germe2',       res['BAC - Germe 2']);
    setVal('bpn3_bac_obs',          res['BAC - Obs']);
    setVal('bpn3_bac_abg_comment',  res['BAC - ABG comment']);
    ABG_ANTIBIOS.forEach(ab => {
      const v = res['BAC_ABG_'+ab];
      const sel = document.querySelector('#bpn3_abg_' + ab.replace(/[^a-z]/gi,'_') + ' select');
      if (sel && v) { sel.value = v; }
    });
  }
}

// ============================================================
// HISTORY
// ============================================================



// ✅ v13.286 — Dernière ligne du fichier : tout ce dont elle a besoin est défini.
amorcerChargement();
