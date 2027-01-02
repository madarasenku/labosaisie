/* ═══════════════════════════════════════════════════════════════
   LaboSaisie CPMI — historique.js
   Extrait de index.html (v13.70). Chargé en script classique, PAS en
   module ES : les gestionnaires inline du HTML (onclick="…") résolvent
   les fonctions dans la portée globale. L'ordre des balises <script>
   dans index.html doit être conservé.
   ═══════════════════════════════════════════════════════════════ */

let _sortCol = 'date';
// ✅ v13.203 — Sens du tri (source de vérité, partagée par le menu « Tri » et
// les en-têtes de colonnes cliquables). Le menu encode « colonne-sens »
// (ex. « nom-asc ») pour offrir l'ordre alphabétique A→Z / Z→A.
let _sortDir = 'desc';

// Clic sur un en-tête de colonne (Date / Patient / Montant).
function setSortCol(col) {
  if (_sortCol === col) { _sortDir = _sortDir === 'desc' ? 'asc' : 'desc'; }
  // Nom : premier clic en A→Z ; date/montant : du plus grand au plus petit.
  else { _sortCol = col; _sortDir = (col === 'nom') ? 'asc' : 'desc'; }
  _syncTriSelect();
  renderHistory();
}

// Reflète l'état du tri dans le menu déroulant (si une option correspond).
function _syncTriSelect() {
  const sel = document.getElementById('filter-sort');
  if (!sel) return;
  const want = _sortCol + '-' + _sortDir;
  if ([...sel.options].some(o => o.value === want)) sel.value = want;
}

// Menu « Tri » : pilote à la fois la colonne et le sens (dont l'alphabétique).
function appliquerTriHistorique() {
  const v = document.getElementById('filter-sort')?.value || 'date-desc';
  const i = v.lastIndexOf('-');
  _sortCol = i > 0 ? v.slice(0, i) : 'date';
  _sortDir = i > 0 ? v.slice(i + 1) : 'desc';
  renderHistory();
}

// ── v13.204 — ADMIN : changer l'auteur d'un dossier ─────────────────
// La visibilité des spectateurs dépend de l'AUTEUR (créateur) du dossier :
// tout est visible sauf les dossiers de « nadia » et « admin ». Réattribuer un
// dossier à un compte visible le rend donc visible des spectateurs (et
// inversement). Réservé à l'administrateur ; appliqué côté serveur.
let _auteurCibleId = null;
function changerAuteurDossier(id) {
  if (typeof blockIfSpectateur === 'function' && blockIfSpectateur()) return;
  if (!isAdmin()) { toast('Réservé à l\'administrateur', 'err'); return; }
  const r = _dbCache.find(x => x.id === id);
  if (!r) return;
  _auteurCibleId = id;
  // Candidats : auteurs déjà présents dans les dossiers, triés. L'admin choisit
  // un compte visible (pas Nadia/admin) pour rendre le dossier public.
  const caches = ['nadia', 'admin'];
  const auteurs = [...new Set(_dbCache.map(x => x.createdBy).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'fr'));
  const sel = document.getElementById('ca_author');
  if (sel) sel.innerHTML = auteurs.map(a => {
    const cache = caches.includes(String(a).trim().toLowerCase());
    return '<option value="' + esc(a) + '"' + (a === r.createdBy ? ' selected' : '') + '>'
         + esc(a) + (cache ? ' — caché des spectateurs' : ' — visible des spectateurs') + '</option>';
  }).join('');
  const info = document.getElementById('ca-info');
  if (info) info.innerHTML = 'Dossier : <strong>' + esc(r.patient?.nom || '?') + '</strong> ('
    + esc(r.patient?.dossier || '?') + ')<br>Auteur actuel : <strong>' + esc(r.createdBy || '?') + '</strong>';
  const err = document.getElementById('ca-error'); if (err) err.textContent = '';
  const modal = document.getElementById('change-author-modal');
  if (modal) modal.style.display = 'flex';
}
function fermerChangerAuteur() {
  const modal = document.getElementById('change-author-modal');
  if (modal) modal.style.display = 'none';
  _auteurCibleId = null;
}
async function submitChangerAuteur() {
  if (_auteurCibleId == null) return;
  const sel = document.getElementById('ca_author');
  const errEl = document.getElementById('ca-error');
  const nouvel = (sel && sel.value) || '';
  if (!nouvel) { if (errEl) errEl.textContent = 'Choisissez un auteur.'; return; }
  const btn = document.getElementById('ca-submit'); if (btn) btn.disabled = true;
  try {
    const { data, error } = await _sb.rpc('changer_auteur_dossier',
      { p_token: TK(), p_id: _auteurCibleId, p_nouvel_auteur: nouvel });
    if (error || (data && data.erreur)) {
      if (errEl) errEl.textContent = (data && data.erreur) || (error && error.message) || 'Échec du changement.';
      return;
    }
    const r = _dbCache.find(x => x.id === _auteurCibleId); if (r) r.createdBy = nouvel;
    fermerChangerAuteur();
    toast('Auteur changé → ' + nouvel, 'ok');
    if (typeof renderHistory === 'function') renderHistory();
  } catch (e) {
    if (errEl) errEl.textContent = 'Erreur : ' + (e.message || 'inconnue');
  } finally { if (btn) btn.disabled = false; }
}

// ── v13.208 — ADMIN : changer le PROPRIÉTAIRE en LOT (cases cochées) ─
// Même règle que le bouton par ligne (RPC changer_auteur_dossier), mais sur
// plusieurs dossiers d'un coup : réattribuer à un compte visible (≠ Nadia/admin)
// les rend visibles des spectateurs, et inversement.
function bulkChangerAuteur() {
  if (typeof blockIfSpectateur === 'function' && blockIfSpectateur()) return;
  if (!isAdmin()) { toast('Réservé à l\'administrateur', 'err'); return; }
  const ids = [..._selectedIds];
  if (!ids.length) return;
  const caches = ['nadia', 'admin'];
  const auteurs = [...new Set(_dbCache.map(x => x.createdBy).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'fr'));
  const sel = document.getElementById('ba_author');
  if (sel) sel.innerHTML = auteurs.map(a => {
    const cache = caches.includes(String(a).trim().toLowerCase());
    // YERIGUE présélectionné : c'est le compte « visible » de référence.
    return '<option value="' + esc(a) + '"' + (a === 'YERIGUE' ? ' selected' : '') + '>'
         + esc(a) + (cache ? ' — caché des spectateurs' : ' — visible des spectateurs') + '</option>';
  }).join('');
  const info = document.getElementById('ba-info');
  if (info) info.innerHTML = '<strong>' + ids.length + '</strong> dossier(s) sélectionné(s). '
    + 'Le nouvel auteur sera appliqué à tous.';
  const err = document.getElementById('ba-error'); if (err) err.textContent = '';
  const modal = document.getElementById('bulk-author-modal');
  if (modal) modal.style.display = 'flex';
}
function fermerBulkAuteur() {
  const m = document.getElementById('bulk-author-modal'); if (m) m.style.display = 'none';
}
async function submitBulkAuteur() {
  const sel = document.getElementById('ba_author');
  const errEl = document.getElementById('ba-error');
  const nouvel = (sel && sel.value) || '';
  if (!nouvel) { if (errEl) errEl.textContent = 'Choisissez un auteur.'; return; }
  const ids = [..._selectedIds];
  if (!ids.length) { fermerBulkAuteur(); return; }
  const btn = document.getElementById('ba-submit'); if (btn) btn.disabled = true;
  showLoading('Changement de propriétaire…');
  let ok = 0, err = 0, errMsg = '';
  for (const id of ids) {
    try {
      const { data, error } = await _sb.rpc('changer_auteur_dossier',
        { p_token: TK(), p_id: id, p_nouvel_auteur: nouvel });
      if (error || (data && data.erreur)) { err++; errMsg = (data && data.erreur) || (error && error.message) || ''; }
      else { const r = _dbCache.find(x => x.id === id); if (r) r.createdBy = nouvel; ok++; }
    } catch (e) { err++; errMsg = e.message || ''; }
  }
  hideLoading(); if (btn) btn.disabled = false;
  fermerBulkAuteur(); clearBulkSelection();
  toast(ok + ' dossier(s) → ' + nouvel + (err ? ' · ' + err + ' erreur(s)' + (errMsg ? ' (' + errMsg + ')' : '') : ''), err ? 'err' : 'ok');
  if (typeof renderHistory === 'function') renderHistory();
}

function clearSearchFilters() {
  ['search-input','filter-date-from','filter-date-to'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  ['filter-type','filter-agent','filter-statut','filter-service'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  const fs = document.getElementById('filter-sort'); if (fs) fs.value = 'date-desc';
  _sortCol = 'date';
  _sortDir = 'desc';
  _filterMasquees    = false; // kept for compatibility
  _filterVerrouillees = false; // ✅ v13.32
  // ✅ v13.202 — « Réinitialiser » revient à la vue du JOUR (défaut journalier),
  // au lieu du mois avec le bouton « Tout » allumé. La période est commune aux
  // trois vues : appliquerPeriodePartout aligne aussi Statistiques et Caisse et
  // rallume le bon bouton (« Aujourd'hui »).
  _histToutParRecherche = false;
  appliquerPeriodePartout('jour', 0);
  renderHistory(true);
}

// ── Raccourcis de période pour l'Historique (même logique que Statistiques) ──
let _histPeriode = 'jour'; // 'jour'|'semaine'|'mois'|'tout'|'custom' — par défaut : aujourd'hui
// ✅ v13.202 — Vrai quand une recherche texte a fait basculer la vue sur « Tout »
// (pour balayer tout l'historique). En vidant la recherche, on défait cette
// bascule et on revient à la vue du jour ; un choix manuel de période l'annule.
let _histToutParRecherche = false;

// Replie/déplie le panneau des filtres avancés (type, statut, tri, navigation
// dans le temps, dates précises, agent, service). Masqué par défaut pour ne pas
// surcharger : la barre principale montre juste la recherche + la période rapide.
function toggleFiltresAvances() {
  const panel = document.getElementById('hist-filtres-avances');
  const chev  = document.getElementById('filtres-avances-chevron');
  const btn   = document.getElementById('btn-filtres-avances');
  if (!panel) return;
  // ✅ v13.250 — L'état se lit sur l'affichage RÉEL : l'ancien test prenait
  //   le panneau ouvert (style vide) pour fermé, et le second clic le
  //   rouvrait au lieu de le replier.
  const open = getComputedStyle(panel).display === 'none';
  panel.style.display = open ? '' : 'none';
  if (chev) chev.textContent = open ? '▴' : '▾';
  if (btn) btn.classList.toggle('active', open);
}

// ✅ v13.253 — Listes de travail de l'Historique (« Électrophorèses à faire »,
//   « TDR paludisme ») : une seule à la fois, choisie dans le menu déroulant
//   « 📋 Listes » en haut de l'écran ; rien ne s'affiche ni ne se charge sans choix.
let _histListe = '';
function _listesPermises() {
  const admin = (typeof isAdmin === 'function') && isAdmin();
  const resp = (typeof isResponsable === 'function') && isResponsable();
  return { electro: admin, tdr: admin || resp };
}
function choisirListeHistorique(v) {
  _histListe = _listesPermises()[v] ? v : '';
  const sel = document.getElementById('hist-liste-choix');
  if (sel) sel.value = _histListe;
  const ec = document.getElementById('electro-card'), tc = document.getElementById('tdr-card');
  if (ec) ec.style.display = _histListe === 'electro' ? '' : 'none';
  if (tc) tc.style.display = _histListe === 'tdr' ? '' : 'none';
  if (_histListe === 'electro' && typeof renderElectro === 'function') renderElectro();
  if (_histListe === 'tdr' && typeof renderTdr === 'function') renderTdr();
}
// À l'ouverture de l'Historique : menu selon le profil, liste choisie rechargée.
function majListesHistorique() {
  const ok = _listesPermises();
  const sel = document.getElementById('hist-liste-choix');
  if (sel) {
    [...sel.options].forEach(o => { if (o.value) { o.hidden = !ok[o.value]; o.disabled = !ok[o.value]; } });
    sel.style.display = (ok.electro || ok.tdr) ? '' : 'none';
  }
  choisirListeHistorique(_histListe);
}

// ✅ v13.250 — HEURES D'ENREGISTREMENT et de LIVRAISON du résultat, sous la date.
//   • Enregistrement : création du dossier (heure du serveur).
//   • Livraison : premier passage à « Terminé » (patient.rendu_at, posé par le
//     serveur et figé : une correction ultérieure ne le déplace pas), avec le
//     délai écoulé depuis l'enregistrement.
//   Un jour différent de celui de la ligne au-dessus est précisé, pour ne pas tromper.
function _jourLocal(t) {   // ✅ v13.274 — heure d'Abidjan (la version de cloture-caisse.js, chargée après, fait foi)
  return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0') + '-' + String(t.getUTCDate()).padStart(2, '0');
}
function _instant(v) { const t = v ? new Date(v) : null; return (t && !isNaN(t.getTime())) ? t : null; }
function _hm(t) { return String(t.getUTCHours()).padStart(2, '0') + ':' + String(t.getUTCMinutes()).padStart(2, '0'); }   // heure d'Abidjan
function _quand(t, jourRef) {
  const jour = _jourLocal(t);
  return (jourRef && jour !== jourRef) ? 'le ' + jour.split('-').reverse().join('/') + ' à ' + _hm(t) : _hm(t);
}
function _duree(ms) {
  const min = Math.round(ms / 60000);
  if (min < 60) return min + ' min';
  const h = Math.floor(min / 60), m = min % 60;
  if (h < 48) return h + ' h ' + String(m).padStart(2, '0');
  return Math.floor(h / 24) + ' j ' + (h % 24) + ' h';
}
function heureEnregistrement(r) {
  const t = _instant(r && r.savedAt);
  return t ? _quand(t, (r.patient && r.patient.date) || '') : '';
}
function heureLivraison(r) {
  const p = (r && r.patient) || {};
  const t = p.statut === 'rendu' ? _instant(p.rendu_at) : null;
  if (!t) return '';
  const cree = _instant(r.savedAt);
  const ecart = cree ? t - cree : -1;
  return _quand(t, cree ? _jourLocal(cree) : (p.date || '')) + (ecart >= 0 ? ' · ' + _duree(ecart) : '');
}
function celluleDateHeure(r) {
  const style = 'font-size:10.5px;color:var(--text-muted);margin-top:1px;white-space:nowrap';
  const e = heureEnregistrement(r), l = heureLivraison(r);
  return esc((r.patient && r.patient.date) || '—')
    + (e ? '<div class="hist-heure" title="Heure d\'enregistrement du dossier" style="' + style + '">🕒 Enreg. ' + esc(e) + '</div>' : '')
    + (l ? '<div class="hist-heure-rendu" title="Livraison du résultat (passage à « Terminé ») et délai depuis l\'enregistrement" style="' + style + ';color:#15803d">✅ Rendu ' + esc(l) + '</div>' : '');
}
function _cleDateHeure(r) {
  const p = r.patient || {};
  return (p.date || String(r.savedAt || '').slice(0, 10)) + ' ' + (r.savedAt || '');
}

// ✅ v13.72 — NAVIGATION DANS LE TEMPS
//   Décalage par rapport à la période courante : 0 = aujourd'hui / cette
//   semaine / ce mois, -1 = la précédente, +1 = la suivante. Auparavant,
//   consulter juillet depuis août imposait de saisir deux dates à la main.
let _histDecalage = 0;

/** Plage active de l'Historique (déléguée au module partagé). */
function getHistRange() { return calcPlagePeriode(_histPeriode, _histDecalage); }

function majNavPeriode() { majBandeauPeriode('hist', _histPeriode, _histDecalage); }

/** Flèches ◀ ▶ : recule ou avance d'une période entière. */
function decalerPeriode(pas) {
  if (!['jour','semaine','mois'].includes(_histPeriode)) return;
  if (_histDecalage + pas > 0) return;     // pas de futur
  _histDecalage += pas;
  setHistPeriode(_histPeriode, true);
}

/** Retour direct à la période en cours. */
function retourPeriodeCourante() {
  _histDecalage = 0;
  setHistPeriode(_histPeriode, true);
}

/** Saut direct à un mois précis via les listes déroulantes. */
function allerAuMois() {
  const d = decalageDepuisSelecteurs('hist');
  if (d === null) { majNavPeriode(); return; }
  _histPeriode = 'mois';
  _histDecalage = d;
  setHistPeriode('mois', true);
}

function setHistPeriode(periode, garderDecalage) {
  // ✅ v13.202 — Un choix manuel de période annule la bascule auto « Tout »
  // déclenchée par la recherche : vider la recherche ensuite ne le défera pas.
  _histToutParRecherche = false;
  // ✅ v13.108 — La période est désormais commune aux trois vues. Le cas
  // « custom » relit les champs de dates de l'Historique (ce sont EUX qui
  // déclenchent cet appel via leur onchange) : sans cette relecture, la
  // période « custom » les effacerait en boucle.
  if (periode === 'custom') {
    const from = document.getElementById('filter-date-from')?.value || '';
    const to   = document.getElementById('filter-date-to')?.value   || '';
    appliquerPeriodePartout('custom', 0, from, to);
  } else {
    const dec = garderDecalage ? _histDecalage : 0;
    appliquerPeriodePartout(periode, dec);
  }
  // ✅ v13.68 — le cache contient toutes les fiches : filtrage client instantané,
  // plus aucun aller-retour serveur au changement de période.
  renderHistory();
}

// Calcule la plage [from, to] pour un raccourci donné (réutilise la même
// logique que les Statistiques pour que "Aujourd'hui" ait toujours le même
// sens partout dans l'application : depuis 00h00 du jour en cours)
function appliquerFiltreCustom() {
  const from = document.getElementById('filter-date-from')?.value || '';
  const to   = document.getElementById('filter-date-to')?.value   || '';
  if (!from && !to) { toast('Saisissez au moins une date', 'err'); return; }
  // ✅ v13.108 — La plage libre vaut, elle aussi, pour les trois vues.
  appliquerPeriodePartout('custom', 0, from, to);
  renderHistory();
}

function computeHistDateRange(periode) {
  const now = new Date();
  const today = now.toISOString().slice(0,10);
  if (periode === 'jour') return { from: today, to: today };
  if (periode === 'semaine') {
    const d = new Date(now);
    const jour = d.getDay();
    const decalage = jour === 0 ? 6 : jour - 1;
    d.setDate(d.getDate() - decalage);
    return { from: d.toISOString().slice(0,10), to: today };
  }
  if (periode === 'mois') {
    const from = now.getFullYear() + '-' + String(now.getMonth()+1).padStart(2,'0') + '-01';
    return { from, to: today };
  }
  return { from: null, to: null }; // 'tout'
}

// ── Surbrillance des termes recherchés ───────────────────────────────
function highlight(str, q) {
  if (!q || !str) return esc(str || '');
  const safe = esc(str);
  const safeQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return safe.replace(new RegExp('(' + esc(safeQ) + ')', 'gi'),
    '<mark style="background:#fde68a;color:#78350f;border-radius:2px;padding:0 1px">$1</mark>');
}

// Debounce pour la recherche texte (évite appels Supabase à chaque frappe)
let _histDebounce = null;
function renderHistoryDebounced() {
  clearTimeout(_histDebounce);
  const q = (document.getElementById('search-input')?.value || '').trim();
  // Si une recherche texte est active, on charge TOUT l'historique
  // pour ne pas manquer des fiches hors de la période affichée
  if (q && _histPeriode !== 'tout') {
    _histDebounce = setTimeout(() => {
      _histToutParRecherche = true; // ✅ v13.202 — bascule AUTO, à défaire en vidant la recherche
      _histPeriode = 'tout';
      ['jour','semaine','mois','tout'].forEach(p => {
        const btn = document.getElementById('hist-btn-' + p);
        if (btn) btn.classList.toggle('active', p === 'tout');
      });
      document.getElementById('filter-date-from').value = '';
      document.getElementById('filter-date-to').value   = '';
      _dbCache = [];
      showLoading();
      refreshDB(true).then(() => { hideLoading(); renderHistory(); });
    }, 400);
  } else if (!q && _histToutParRecherche) {
    // ✅ v13.202 — Recherche vidée : on ne reste pas bloqué sur « Tout ». On
    // revient à la vue du jour (défaut journalier) ; appliquerPeriodePartout
    // réaligne les trois vues et rallume le bouton « Aujourd'hui ».
    _histToutParRecherche = false;
    _histDebounce = setTimeout(() => { appliquerPeriodePartout('jour', 0); renderHistory(); }, 220);
  } else {
    _histDebounce = setTimeout(renderHistory, 220);
  }
}

async function renderHistory(forceRefresh) {
  const b = document.getElementById('history-body');
  if (!b) return;
  b.innerHTML = '<tr><td colspan="10"><div class="empty-state"><span style="font-size:20px">⏳</span><br>Chargement…</div></td></tr>';
  // Rafraîchir depuis Supabase uniquement si demandé ou cache vide
  if (forceRefresh || !getDB().length) await refreshDB();
  const db = getDB();

  // ✅ v13.32 — Mettre à jour les boutons admin
  updateVerrouilleeBtn();
  updateCorbeilleBtn();

  const agentSel = document.getElementById('filter-agent');
  const currentAgent = agentSel ? agentSel.value : '';
  const agents = [...new Set(db.map(r => r.createdBy).filter(Boolean))].sort();
  if (agentSel) agentSel.innerHTML = '<option value="">Tous les agents</option>' +
    agents.map(a => '<option value="' + esc(a) + '"' + (a === currentAgent ? ' selected' : '') + '>' + esc(a) + '</option>').join('');

  const q         = (document.getElementById('search-input')?.value   || '').toLowerCase();
  const ft        =  document.getElementById('filter-type')?.value    || '';
  const fa        =  document.getElementById('filter-agent')?.value   || '';
  const fst       =  document.getElementById('filter-statut')?.value  || '';
  const fsv       =  document.getElementById('filter-service')?.value || '';
  const dateFrom  =  document.getElementById('filter-date-from')?.value || '';
  const dateTo    =  document.getElementById('filter-date-to')?.value   || '';
  const sortDir   =  _sortDir;   // ✅ v13.203 — source de vérité (menu « Tri » + en-têtes)

  // ✅ v13.34 — Peupler la liste des services à partir des fiches présentes
  const svcSel = document.getElementById('filter-service');
  if (svcSel) {
    const services = [...new Set(db.map(r => (r.patient?.service || '').trim()).filter(Boolean))].sort();
    const currentSvc = svcSel.value;
    svcSel.innerHTML = '<option value="">Tous les services</option>' +
      services.map(s => '<option value="' + esc(s) + '"' + (s === currentSvc ? ' selected' : '') + '>' + esc(s) + '</option>').join('');
  }

  // Filtrage normal par période (getDB() gère déjà l'exclusion des fiches verrouillées/supprimées)
  let filtered = filterByDateRange(db, dateFrom, dateTo);
  filtered = filtered.filter(r => {
    if (ft) {
      const types = isDossierRecord(r) ? (r.resultats?._types || []) : [r.type];
      if (!types.includes(ft)) return false;
    }
    if (fa && r.createdBy !== fa) return false;
    if (fst && getStatut(r.id) !== fst) return false;       // ✅ v13.34 filtre statut
    if (fsv && (r.patient?.service || '').trim() !== fsv) return false; // ✅ v13.34 filtre service
    if (q) {
      // ✅ v13.83 — `ancien_dossier` est inclus : le numéro d'un dossier
      // verrouillé est libéré au bout de deux semaines, mais un patient peut
      // revenir avec son vieux reçu. La recherche doit encore le retrouver.
      // ✅ v13.85 — Les types détaillés sont indexés EN PLUS de l'affichage :
      // un dossier prénatal s'affiche « BPN », mais chercher
      // « Immuno-Sérologie » doit continuer de le trouver. Raccourcir
      // l'affichage ne doit pas rétrécir la recherche.
      const txt = [r.patient?.nom, r.patient?.dossier, r.patient?.ancien_dossier,
                   r.patient?.medecin, r.patient?.service, r.createdBy,
                   getDisplayType(r),
                   (typeof getRecordTypes === 'function' ? getRecordTypes(r).join(' ') : '')
                  ].filter(Boolean).join(' ').toLowerCase();
      if (!txt.includes(q)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    let va, vb;
    if (_sortCol === 'nom')     { va=(a.patient.nom||'').toLowerCase(); vb=(b.patient.nom||'').toLowerCase(); }
    else if (_sortCol==='montant') { va=a.montant||0; vb=b.montant||0; }
    // ✅ v13.250 — à date égale, l'ordre suit l'heure d'enregistrement.
    else { va=_cleDateHeure(a); vb=_cleDateHeure(b); }
    if (va < vb) return sortDir === 'asc' ? -1 : 1;
    if (va > vb) return sortDir === 'asc' ?  1 : -1;
    return 0;
  });

  // ✅ v13.183 — Poste Pro « File du jour » : compteurs par statut sur les
  // dossiers filtrés (réutilise getStatut, aucune nouvelle règle).
  try {
    // ✅ v13.224 — Statut « En cours » unique (fusion Rien saisi + En cours).
    let nAtt = 0, nUrg = 0, nRen = 0;
    filtered.forEach(r => {
      const s = getStatut(r.id);
      if (s === 'rendu') nRen++;
      else if (s === 'urgent') nUrg++;
      else nAtt++;              // 'attente' (= En cours) + tout statut inconnu
    });
    const setK = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setK('hist-kpi-attente', nAtt);
    setK('hist-kpi-urgent', nUrg);
    setK('hist-kpi-rendu', nRen);   setK('hist-kpi-total', filtered.length);
  } catch (e) {}
  try { majCartesResume(); } catch (e) {}

  const sortDateEl    = document.getElementById('sort-date');
  const sortNomEl     = document.getElementById('sort-nom');
  const sortMontantEl = document.getElementById('sort-montant');
  if (sortDateEl)    sortDateEl.textContent    = _sortCol==='date'    ? (sortDir==='asc'?'↑':'↓') : '';
  if (sortNomEl)     sortNomEl.textContent     = _sortCol==='nom'     ? (sortDir==='asc'?'↑':'↓') : '';
  if (sortMontantEl) sortMontantEl.textContent = _sortCol==='montant' ? (sortDir==='asc'?'↑':'↓') : '';

  // ✅ v13.33 — Total propre à la vue active :
  // • Mode normal/corbeille : somme des fiches visibles (filtered)
  // • Mode masquées : somme des fiches masquées uniquement (exclues du calcul global)
  const totalMontant = filtered.reduce((s, r) => s + (r.montant || 0), 0);
  const countEl = document.getElementById('search-count');
  const totalBar = document.getElementById('search-total-bar');
  const countBar = document.getElementById('search-count-bar');
  if (countEl) {
    if (_filterCorbeille) {
      const corbWho = isAdmin() ? 'dans la corbeille (tous utilisateurs)' : 'supprimée' + (filtered.length>1?'s':'') + ' par vous';
      countEl.textContent = '🗑️ ' + filtered.length + ' fiche' + (filtered.length>1?'s':'') + ' ' + corbWho;
    } else if (_filterVerrouillees) {
      // ✅ v13.213 — Vue commune : le compte est le total des masqués de l'équipe.
      countEl.textContent = '🔒 ' + filtered.length + ' fiche' + (filtered.length>1?'s':'') + ' masquée' + (filtered.length>1?'s':'') + ' au total';
    } else {
      const isFull = filtered.length === db.length;
      countEl.textContent = isFull
        ? db.length + ' fiche' + (db.length>1?'s':'') + ' au total'
        : filtered.length + ' résultat' + (filtered.length>1?'s':'') + ' sur ' + db.length + ' fiche' + (db.length>1?'s':'');
    }
  }
  if (countBar) {
    countBar.style.background = _filterCorbeille
      ? 'linear-gradient(to right,#fff5f5,#fef2f2)'
      : _filterVerrouillees
        ? 'linear-gradient(to right,#fefce8,#fef9c3)'
        : 'linear-gradient(to right,var(--accent-light),#f0f9ff)';
    countBar.style.borderColor = _filterCorbeille ? '#f87171' : _filterVerrouillees ? '#fbbf24' : 'var(--border)';
  }
  if (totalBar) {
    if (totalMontant > 0) {
      // ✅ v13.33 — Couleur du total selon le mode actif
      totalBar.style.color = _filterCorbeille
        ? '#b91c1c'   // rouge : montant "perdu" dans la corbeille
        : _filterVerrouillees
          ? '#92400e'   // ambré : montant masqué, hors calcul global
          : '#15803d';  // vert : total normal
      totalBar.textContent = (_filterVerrouillees ? '🔒 ' : '💰 ')
        + totalMontant.toLocaleString('fr-FR') + ' FCFA'
        + (_filterVerrouillees ? ' (masqué)' : '');
    } else {
      totalBar.textContent = '';
    }
  }

  // ✅ v13.231 — Resynchroniser la barre d'actions groupées avec le rôle courant
  // à chaque rendu. Sinon, en atterrissant directement sur l'historique (nouveau
  // défaut de l'agent), les boutons réservés (ex. caisse noire) gardaient l'état
  // par défaut du HTML au lieu d'être masqués selon le rôle.
  if (typeof updateBulkToolbar === 'function') updateBulkToolbar();
  if (typeof majBoutonASaisir === 'function') majBoutonASaisir();

  if (!filtered.length) {
    const hasFilters = (document.getElementById('search-input')?.value||'').trim()
      || document.getElementById('filter-type')?.value
      || document.getElementById('filter-agent')?.value
      || document.getElementById('filter-date-from')?.value
      || _histPeriode !== 'tout';
    b.innerHTML = '<tr><td colspan="10"><div class="empty-state">'
      + '<div style="font-size:32px;margin-bottom:8px">' + (hasFilters ? '🔍' : '📂') + '</div>'
      + '<div>' + (hasFilters
          ? 'Aucune fiche ne correspond à ces filtres — <a href="#" onclick="clearSearchFilters();return false" style="color:var(--cpmi-mid)">Réinitialiser</a>'
          : 'Aucune saisie enregistrée pour le moment')
      + '</div></div></td></tr>';
    return;
  }

  // ✅ v13.82 — Suppression ouverte à tous : chacun peut envoyer n'importe quel
  // dossier à la corbeille, plus seulement les siens. Réversible (corbeille +
  // instantanés nocturnes) et tracée nominativement au journal d'audit.
  // Le spectateur reste en lecture seule, et la suppression DÉFINITIVE reste
  // réservée à l'administrateur depuis la corbeille.
  const softDeleteBtn = (r) => {
    if (_filterCorbeille) return ''; // handled separately in corbeille row
    if (typeof isSpectateur === 'function' && isSpectateur()) return '';
    return '<button class="btn btn-danger" style="padding:4px 8px;font-size:11px;margin-left:3px;opacity:.85" '
      + 'title="Supprimer (envoyé dans la corbeille)" aria-label="Supprimer, envoyer dans la corbeille" onclick="softDeleteDossier(' + r.id + ')">🗑️</button>';
  };
  const deleteBtn = (id, rid) => {
    const dupl = '<button class="btn" style="padding:4px 8px;font-size:11px;margin-left:3px;background:#f0f9ff;color:#0369a1;border:1px solid #bae6fd" title="Dupliquer — pré-remplir le formulaire" aria-label="Dupliquer cette fiche" onclick="dupliquerFiche(' + (rid||id) + ')">⧉</button>';
    const del = isAdmin() ? '<button class="btn btn-danger" style="padding:4px 8px;font-size:11px;margin-left:3px" title="Supprimer définitivement" aria-label="Supprimer définitivement" onclick="deleteRecord(' + id + ')">🗑</button>' : '';
    return dupl + del;
  };

  // ✅ v13.82 — Le verrouillage est désormais RÉSERVÉ À L'ADMINISTRATEUR.
  // Motif tiré des données : un dossier masqué disparaît aussi de l'écran
  // « À encaisser », donc le caissier ne peut pas l'encaisser. 106 dossiers,
  // 607 500 FCFA, étaient devenus invisibles exactement de cette façon.
  const lockBtn = (r) => {
    if (_filterVerrouillees || _filterCorbeille) return ''; // géré par les rows spéciaux
    if (typeof isSpectateur === 'function' && isSpectateur()) return '';
    // ✅ v13.231 — Écran agent minimal : pas de cadenas « masquer » sur les lignes.
    if (_currentUser && _currentUser.role === 'agent') return '';
    // ✅ v13.116 — L'admin masque n'importe quelle fiche ; un agent peut masquer
    // (et démasquer) SES propres fiches. Un agent ne voit pas le bouton sur la
    // fiche d'un autre, ni sur une fiche masquée par l'administrateur.
    // ✅ v13.245 — Le responsable masque/démasque les fiches de son équipe.
    //   Règle commune : peutMasquerFiche (ui-auth.js).
    if (!peutMasquerFiche(r)) return '';
    const locked = !!r.restrictedBy;
    const style = locked
      ? 'background:#fef3c7;color:#92400e;border:1px solid #fbbf24'
      : 'background:#f8fafc;color:#94a3b8;border:1px solid #e2e8f0';
    const title = locked ? 'Lever la restriction (démasquer)' : 'Masquer aux autres profils';
    return '<button class="btn" id="lock-btn-' + r.id + '" '
      + 'style="padding:4px 8px;font-size:11px;margin-left:3px;' + style + '" '
      + 'title="' + title + '" '
      + 'aria-label="' + title + '" '
      + 'onclick="toggleRestriction(' + r.id + ')">' + (locked ? '🔒' : '🔓') + '</button>';
  };

  // ✅ v13.83 — Un dossier verrouillé rend son numéro au bout de deux
  // semaines, pour qu'il puisse être réattribué. La fiche n'a donc plus de
  // numéro : on affiche l'ancien plutôt qu'une case vide, sinon la ligne a
  // l'air corrompue. Le numéro reste cherchable dans la barre de recherche.
  const celluleNumDossier = (r, fmt) => r.patient.dossier
    ? '<strong>' + fmt(r.patient.dossier) + '</strong>'
    : '<span style="color:#92400e" title="Num\u00e9ro lib\u00e9r\u00e9, r\u00e9attribuable \u00e0 un nouveau patient">'
      + '<strong>\u2014</strong> <span style="font-size:10.5px">(ex. '
      + fmt(r.patient.ancien_dossier || '?') + ')</span></span>';

  const hl = q ? (s => highlight(s, q)) : esc;

  b.innerHTML = filtered.map(r => {
    // ✅ v13.32/213 — Vue « Masqués » : afficher qui a masqué. Démasquer est
    //   réservé à l'AUTEUR du masquage et à l'ADMIN ; les autres agents voient
    //   le dossier (il n'est pas perdu) mais ne peuvent pas le démasquer.
    if (_filterVerrouillees) {
      const lockedBy  = r.restrictedBy || '?';
      const montantStr2 = r.montant ? r.montant.toLocaleString('fr-FR') + ' F' : '—';
      // ✅ v13.245 — Le responsable démasque aussi les fiches de son équipe.
      const _uidM = _currentUser && _currentUser.username;
      const peutDemasquer = isAdmin() || r.restrictedBy === _uidM
        || (isResponsable() && peutMasquerFiche(r));
      return '<tr style="background:#fffbeb;border-left:3px solid #fbbf24">'
        // ✅ v13.90 — La case était désactivée : l'admin ne pouvait donc rien
        // faire en masse sur les fiches verrouillées, alors que c'est
        // justement là qu'il en a besoin (déverrouiller un lot, encaisser,
        // supprimer). Le verrouillage sert à masquer aux autres profils, pas
        // à priver l'administrateur de ses outils.
        + '<td style="text-align:center;padding:4px"><input type="checkbox" class="bulk-chk" data-id="' + r.id + '" '
          + (_selectedIds.has(r.id) ? 'checked' : '') + ' onchange="toggleRowSelect(' + r.id + ',this.checked)"'
          + ' style="width:16px;height:16px;cursor:pointer;accent-color:var(--accent)"></td>'
        + '<td data-label="Date">' + celluleDateHeure(r) + '</td>'
        + '<td data-label="N° Dossier">' + celluleNumDossier(r, esc) + '</td>'
        + '<td data-label="Patient">' + esc(r.patient.nom)
            + '<div style="font-size:10px;color:#d97706;margin-top:2px">Verrouillé par <strong>' + esc(lockedBy) + '</strong></div>'
          + '</td>'
        + '<td data-label="Âge">' + esc(r.patient.age || '—') + '</td>'
        + '<td data-label="Sexe">' + esc(r.patient.sexe || '—') + '</td>'
        + '<td data-label="Service">' + esc(r.patient.service || '—') + '</td>'
        + '<td data-label="Type">' + getRecordTypes(r).map(t => '<span class="badge-type" style="margin:1px 2px;display:inline-block">'+t+'</span>').join('') + '</td>'
        + '<td data-label="Saisi par">' + esc(r.createdBy || '—') + '</td>'
        + '<td data-label="Montant" style="font-weight:700;color:#92400e;white-space:nowrap">' + montantStr2 + '</td>'
        + '<td data-label="Statut">—</td>'
        + '<td data-label="Actions">'
          + (peutDemasquer
              ? '<button class="btn" style="padding:4px 9px;font-size:11px;background:#fef3c7;color:#92400e;border:1px solid #fbbf24;margin-right:4px" '
                + 'title="Démasquer ce dossier" onclick="toggleRestriction(' + r.id + ')">🔓 Démasquer</button>'
              : '<span style="font-size:11px;color:var(--text-muted);font-style:italic">Masqué par ' + esc(lockedBy) + '</span>')
          + (isAdmin()
              ? '<button class="btn" style="padding:4px 8px;font-size:11px;background:#e0f2fe;color:#0369a1;border:1px solid #7dd3fc" '
                + 'onclick="showEditPatientModal(' + r.id + ')" title="Modifier patient">👤</button>'
              : '')
        + '</td></tr>';
    }

    // ✅ v13.31 — En mode Corbeille, remplacer toutes les actions par restaurer + supprimer définitivement
    if (_filterCorbeille) {
      // ✅ v13.33 — Fiche hard-deleted : trace permanente en lecture seule
      if (r._hardDeleted) {
        const hdDate = r.deletedAt ? new Date(r.deletedAt).toLocaleDateString('fr-FR') : '?';
        const hdBy   = r.deletedBy || r.createdBy || '?';
        return '<tr style="opacity:.45;background:#f1f5f9;text-decoration:line-through">'
          + '<td style="text-align:center;padding:4px"><input type="checkbox" disabled style="width:16px;height:16px;opacity:.2"></td>'
          + '<td data-label="Date">' + celluleDateHeure(r) + '</td>'
          + '<td data-label="N° Dossier">' + celluleNumDossier(r, esc) + '</td>'
          + '<td data-label="Patient">' + esc(r.patient.nom)
              + '<div style="font-size:10px;color:#64748b;margin-top:2px;text-decoration:none">Supprimé déf. le ' + hdDate + ' · par <strong>' + esc(hdBy) + '</strong></div>'
            + '</td>'
          + '<td data-label="Âge">' + esc(r.patient.age || '—') + '</td>'
          + '<td data-label="Sexe">' + esc(r.patient.sexe || '—') + '</td>'
          + '<td data-label="Service">' + esc(r.patient.service || '—') + '</td>'
          + '<td data-label="Type">' + getRecordTypes(r).map(t => '<span class="badge-type" style="margin:1px 2px;display:inline-block;opacity:.5">'+t+'</span>').join('') + '</td>'
          + '<td data-label="Saisi par">' + esc(r.createdBy || '—') + '</td>'
          + '<td data-label="Montant" style="color:#94a3b8">' + (r.montant ? r.montant.toLocaleString('fr-FR') + ' F' : '—') + '</td>'
          + '<td data-label="Statut"><span style="font-size:10px;background:#e2e8f0;color:#475569;border-radius:4px;padding:2px 6px;font-weight:600;text-decoration:none">Supprimée déf.</span></td>'
          + '<td data-label="Actions"><span style="font-size:11px;color:#94a3b8;font-style:italic">—</span></td></tr>';
      }
      const deletedDate = r.deletedAt ? new Date(r.deletedAt).toLocaleDateString('fr-FR') : '?';
      const deletedBy   = r.deletedBy || '?';
      return '<tr style="opacity:.85;background:#fff5f5">'
        + '<td style="text-align:center;padding:4px"><input type="checkbox" disabled style="width:16px;height:16px;opacity:.3"></td>'
        + '<td data-label="Date">' + celluleDateHeure(r) + '</td>'
        + '<td data-label="N° Dossier">' + celluleNumDossier(r, esc) + '</td>'
        + '<td data-label="Patient">' + esc(r.patient.nom)
            + '<div style="font-size:10px;color:#dc2626;margin-top:2px">Supprimé le ' + deletedDate + ' par <strong>' + esc(deletedBy) + '</strong></div>'
          + '</td>'
        + '<td data-label="Âge">' + esc(r.patient.age || '—') + '</td>'
        + '<td data-label="Sexe">' + esc(r.patient.sexe || '—') + '</td>'
        + '<td data-label="Service">' + esc(r.patient.service || '—') + '</td>'
        + '<td data-label="Type">' + getRecordTypes(r).map(t => '<span class="badge-type" style="margin:1px 2px;display:inline-block">'+t+'</span>').join('') + '</td>'
        + '<td data-label="Saisi par">' + esc(r.createdBy || '—') + '</td>'
        + '<td data-label="Montant" style="font-weight:700;color:#94a3b8">' + (r.montant ? r.montant.toLocaleString('fr-FR') + ' F' : '—') + '</td>'
        + '<td data-label="Statut">—</td>'
        // ✅ v13.92 — Le bouton Restaurer apparaît aussi pour celui qui a
        // supprimé, pendant 24 h. Passé ce délai, ou sur la suppression d'un
        // collègue, il faut toujours l'administrateur.
        + '<td data-label="Actions">'
          + (peutRestaurer(r)
            ? '<button class="btn" style="padding:4px 9px;font-size:11px;background:#dcfce7;color:#166534;border:1px solid #86efac;margin-right:4px" '
                + 'title="Restaurer ce dossier" onclick="restoreDossier(' + r.id + ')">↩️ Restaurer</button>'
            : '')
          + (isAdmin()
            ? '<button class="btn btn-danger" style="padding:4px 9px;font-size:11px" '
                + 'title="Supprimer définitivement (irréversible)" onclick="deleteRecord(' + r.id + ')">🗑 Supprimer</button>'
            : (peutRestaurer(r) ? ''
               : '<span style="font-size:11px;color:#dc2626;font-style:italic">Contactez l\'admin pour restaurer</span>'))
        + '</td></tr>';
    }
    const dossierMulti = '';
    const montantStr = r.montant ? r.montant.toLocaleString('fr-FR') + ' F' : '—';
    // ✅ v13.36 — SÉCURITÉ (XSS) : ne plus injecter le JSON du dossier (nom/note
    // patients) dans l'attribut HTML. On passe seulement l'id (numérique) et
    // showPreview() retrouve le dossier dans le cache. Empêche un nom de patient
    // du type '"><img src=x onerror=...> d'exécuter du code dans l'historique.
    return '<tr id="row-' + r.id + '" class="hist-row-' + getStatut(r.id).replace(/\s+/g, '-') + '"'
      + ' onmousemove="showPreview(event,' + r.id + ')" onmouseleave="hidePreview()">'
      + '<td style="text-align:center;padding:4px;vertical-align:middle"><input type="checkbox" class="bulk-chk" data-id="' + r.id + '" '
        + (_selectedIds.has(r.id) ? 'checked' : '') + ' onchange="toggleRowSelect(' + r.id + ',this.checked)"'
        + ' style="width:16px;height:16px;cursor:pointer;accent-color:var(--accent)"></td>'
      + '<td data-label="Date">' + celluleDateHeure(r) + '</td>'
      + '<td data-label="N° Dossier">' + celluleNumDossier(r, hl)
        + (r._pending ? ' <span title="En attente de synchronisation" style="font-size:10px;background:#fde68a;color:#92400e;border-radius:4px;padding:1px 5px;font-weight:700">⏳ à synchroniser</span>' : '')
      + '</td>'
      // ✅ v13.261 — ⓘ : l'aperçu du dossier au toucher (le survol n'existe pas sur téléphone).
      + '<td data-label="Patient"><button type="button" class="hist-info" title="Aperçu du dossier" aria-label="Aperçu du dossier"'
          + ' onclick="ouvrirApercuDossier(event,' + r.id + ')">i</button>' + hl(r.patient.nom)
          + (hasCriticalValues(r) ? '<span class="badge-critique" title="Valeur critique détectée">🔴 CRITIQUE</span>' : '')
          + (r.patient.medecin ? '<div style="font-size:10.5px;color:var(--text-muted);margin-top:1px">' + hl(r.patient.medecin) + '</div>' : '')
          + (r.patient.note ? '<div style="font-size:10.5px;color:#7c3aed;margin-top:2px;font-style:italic" title="Note interne">📝 ' + esc(r.patient.note) + '</div>' : '')
        + '</td>'
      + '<td data-label="Âge">' + esc(r.patient.age || '—') + '</td>'
      + '<td data-label="Sexe">' + esc(r.patient.sexe || '—') + '</td>'
      + '<td data-label="Service">' + hl(r.patient.service || '—') + '</td>'
      + '<td data-label="Type">' + getRecordTypes(r).map(t => {
          const cls = t==='Hématologie'?'badge-hema':t==='Biochimie'?'badge-bio':
            t==='Bactériologie'?'badge-bacterio':t==='Immuno-Sérologie'?'badge-sero':
            t==='Parasitologie'?'badge-parasito':t==='Groupe sanguin'?'badge-gs':
            t==='Bilan prénatal'?'badge-bpn':'';
          return '<span class="badge-type '+cls+'" style="margin:1px 2px;display:inline-block">'+t+'</span>';
        }).join('') + '</td>'
      + '<td data-label="Saisi par">' + hl(r.createdBy || '—') + '</td>'
      + '<td data-label="Montant" style="font-weight:700;color:var(--accent);white-space:nowrap">' + montantStr + '</td>'
      // ✅ v13.225 — Un SEUL badge de statut (le manuel, cliquable, qui pilote
      //   filtres/compteurs/actions et passe en « Rendu » automatiquement). Le
      //   badge auto d'avancement faisait doublon (deux « En cours »).
      + '<td data-label="Statut">' + statutBadge(r.id) + ' ' + paiementBadge(r.id) + '</td>'
      + '<td data-label="Actions">'
        // ✅ v13.33 — Caissier : lecture seule (export/impression uniquement, pas de modification)
        // ✅ v13.37 — Spectateur : idem, lecture seule stricte
        + ((isCaissier() || isSpectateur()) ? ''
            : lockBtn(r)
              + (() => {
                  const uid = _currentUser?.username;
                  const canEdit = isAdmin() || r.createdBy === uid;
                  // ✅ v13.34 — Bouton unifié
                  return canEdit
                    ? '<button class="btn btn-action-secondary" style="padding:4px 8px;font-size:11px;margin-left:3px;background:#ede9fe;color:#5b21b6;border:1px solid #c4b5fd" onclick="showEditUnifie(' + r.id + ')" title="Modifier" aria-label="Modifier">✏️ Modifier</button>'
                    : '';
                })()
              // ✅ v13.204 — ADMIN : changer l'auteur d'un dossier. Réattribuer à un
              //   compte visible (pas Nadia/admin) le rend visible des spectateurs.
              + (isAdmin()
                  ? '<button class="btn btn-action-secondary" style="padding:4px 8px;font-size:11px;margin-left:3px;background:#e0f2fe;color:#075985;border:1px solid #7dd3fc" onclick="changerAuteurDossier(' + r.id + ')" title="Changer l\'auteur (visibilité spectateurs)" aria-label="Changer l\'auteur">👤 Auteur</button>'
                  : '')
          )
        // ✅ v13.158 — Sortie du compte rendu via le rendu HTML (printRecord) :
        // modèle validé en nuances de gris, sans signature imprimée (apposée à la
        // main à la sortie des résultats), seuls les résultats anormaux surlignés.
        // Depuis la fenêtre d'impression, « Enregistrer au format PDF » donne le
        // PDF. exportPDF/exportRecord restent définis pour un usage éventuel.
        + '<button class="btn btn-success" style="padding:4px 8px;font-size:11px;margin-left:3px" onclick="printRecord(' + r.id + ')" title="Imprimer le compte rendu">🖨 Imprimer</button>'
        + ((isCaissier() || isSpectateur()) ? ''
            : dossierMulti
              + (isAdmin() && isDossierRecord(r) && getRecordTypes(r).length > 0
                  ? getRecordTypes(r).map(t =>
                      '<button class="btn btn-danger" style="padding:3px 7px;font-size:10px;margin-left:2px;opacity:.75" title="Supprimer ' + t + '" onclick="deleteAnalyseFromDossier(' + r.id + ',\'' + t.replace(/'/g,"\\'") + '\')">✕ ' + t.substring(0,4) + '</button>'
                    ).join('')
                  : '')
          )
        // ✅ v13.82 — La corbeille sort du bloc réservé aux agents et à l'admin :
        // « chacun peut supprimer » inclut le caissier, qui en était privé au
        // même titre que la duplication. Seul le spectateur en reste exclu, et
        // c'est softDeleteBtn qui le décide — un seul endroit qui tranche.
        + softDeleteBtn(r)
        + '<button class=\'btn btn-action-menu\' style=\'display:none;padding:4px 10px;font-size:15px;margin-left:3px;line-height:1\' onclick=\'toggleActionMenu(this)\' title=\'Actions\' aria-label=\'Actions\'>⋯</button>'
      + '</td></tr>';
  }).join('');
  if (typeof updateHistoriqueBadge === 'function') updateHistoriqueBadge(); // ✅ v13.28 F10

  // ✅ v13.33 — Animation d'entrée décalée sur les rangées
  b.querySelectorAll('tr').forEach((tr, i) => {
    tr.classList.add('hist-row-anim');
    tr.style.animationDelay = Math.min(i * 28, 280) + 'ms';
    tr.addEventListener('animationend', () => {
      tr.classList.remove('hist-row-anim');
      tr.style.animationDelay = '';
    }, { once: true });
  });
}


async function deleteAnalyseFromDossier(recordId, type) {
  if (!isAdmin()) { toast('Action réservée aux administrateurs', 'err'); return; }
  const record = getDB().find(r => r.id === recordId);
  if (!record || !isDossierRecord(record)) { toast('Dossier introuvable', 'err'); return; }
  await ensureFull(record); // ✅ v13.5 — détail complet avant de recomposer le dossier
  // ✅ v13.90 — Le garde-fou exigeait aussi qu'une entrée de résultats existe
  // pour CHAQUE type déclaré. Il confondait deux choses : « le détail n'a pas
  // été chargé » et « les résultats ne sont pas encore saisis ». Or une
  // analyse cochée mais non remplie est le cas NORMAL — et précisément celui
  // où l'on veut la retirer, quand elle a été cochée par erreur. Résultat :
  // 633 des 658 dossiers multi-analyses refusaient la suppression, en
  // accusant le réseau. Seul `_light` dit si le chargement a échoué.
  if (record._light) {
    toast('⚠ Détail du dossier non chargé (réseau ?). Réessayez.', 'err'); return;
  }
  const types = getRecordTypes(record);
  if (types.length <= 1) {
    if (!await showConfirmModal({
      icon: '🗑️', title: 'Supprimer le dossier ?',
      message: 'C\'est la dernière analyse de ce dossier. Le dossier entier sera supprimé.',
      confirmText: 'Supprimer', cancelText: 'Annuler', confirmClass: 'btn-danger'
    })) return;
    const ok = await deleteRecordRemote(recordId);
    if (ok) { renderHistory(); toast('Dossier supprimé'); }
    return;
  }
  if (!await showConfirmModal({
    icon: '🗑️', title: 'Supprimer cette analyse ?',
    message: 'Supprimer « ' + type + ' » du dossier ? Les autres analyses seront conservées.',
    confirmText: 'Supprimer', cancelText: 'Annuler', confirmClass: 'btn-danger'
  })) return;
  // ✅ v12 — retrancher le montant de l'analyse supprimée :
  // 1) montant mémorisé à la saisie (_montants) si disponible ;
  // 2) sinon (anciens dossiers) : répartition proportionnelle du total facturé
  //    selon les tarifs actuels, de sorte que la somme reste cohérente avec le
  //    montant réellement facturé (plutôt qu'une ré-estimation brute).
  let montantAnalyse;
  if (record.resultats?._montants && record.resultats._montants[type] != null) {
    montantAnalyse = record.resultats._montants[type];
  } else {
    const allTypes = getRecordTypes(record);
    const estimations = {};
    let sommeEst = 0;
    allTypes.forEach(t => { const e = calculateMontant(t, getRecordResultats(record, t)) || 0; estimations[t] = e; sommeEst += e; });
    const total = record.montant || 0;
    montantAnalyse = (sommeEst > 0)
      ? Math.round(total * (estimations[type] || 0) / sommeEst)  // part proportionnelle
      : Math.round(total / Math.max(1, allTypes.length));        // sinon part égale
  }
  const newMontant = Math.max(0, (record.montant || 0) - (montantAnalyse || 0));
  const newRes = { ...record.resultats };
  delete newRes[type];
  newRes._types = (newRes._types || []).filter(t => t !== type);
  if (newRes._examens_coches) delete newRes._examens_coches[type];
  if (newRes._montants) delete newRes._montants[type];
  const saved = await updateRecordRemote(recordId, {
    patient: record.patient, type: 'Dossier', resultats: newRes,
    montant: newMontant, prescripteur_id: record.prescripteur_id,
  });
  if (saved) { renderHistory(); toast('"' + type + '" supprimé du dossier ✓', 'ok'); }
}

async function deleteRecord(id) {
  if (blockIfSpectateur()) return;
  if (!await showConfirmModal({
    icon: '🗑️', title: 'Supprimer cette fiche ?',
    message: 'Cette action est irréversible.',
    confirmText: 'Supprimer', cancelText: 'Annuler', confirmClass: 'btn-danger'
  })) return;
  const ok = await deleteRecordRemote(id);
  if (ok) {
    renderHistory();
    toast('Fiche supprimée');
  }
}

// ============================================================
// ✅ v13.30 — ACTIONS EN MASSE (sélection par cases à cocher)
// ============================================================

function toggleRowSelect(id, checked) {
  if (checked) _selectedIds.add(id); else _selectedIds.delete(id);
  updateBulkToolbar();
}

function toggleSelectAll(checked) {
  // Sélectionner/décocher uniquement les lignes actuellement visibles
  document.querySelectorAll('.bulk-chk').forEach(chk => {
    const id = Number(chk.dataset.id);
    chk.checked = checked;
    if (checked) _selectedIds.add(id); else _selectedIds.delete(id);
  });
  updateBulkToolbar();
}

// ✅ v13.261 — La barre de sélection flotte en bas de l'écran et recouvrait les
// derniers patients de la liste, impossibles à faire remonter au-dessus. Tant
// qu'elle est affichée, une cale de même hauteur en fin d'Historique permet de
// faire défiler la liste jusqu'au bout au-dessus d'elle.
function _espaceSousBulk() {
  const toolbar = document.getElementById('bulk-toolbar');
  if (!toolbar || !toolbar.parentElement) return;
  let cale = document.getElementById('bulk-cale');
  if (!cale) {
    cale = document.createElement('div');
    cale.id = 'bulk-cale';
    cale.setAttribute('aria-hidden', 'true');
    toolbar.parentElement.appendChild(cale);
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => _espaceSousBulk()).observe(toolbar);
    window.addEventListener('resize', () => _espaceSousBulk());
  }
  const visible = toolbar.style.display !== 'none' && toolbar.offsetHeight > 0;
  // Hauteur recouverte depuis le bas de l'écran (barre + son décalage), plus une marge.
  const couvre = visible ? (parseFloat(getComputedStyle(toolbar).bottom) || 0) + toolbar.offsetHeight + 12 : 0;
  cale.style.height = couvre + 'px';
}

function updateBulkToolbar() {
  const toolbar = document.getElementById('bulk-toolbar');
  const countEl = document.getElementById('bulk-count');
  const delBtn  = document.getElementById('bulk-delete-btn');
  const selectAll = document.getElementById('select-all-chk');
  const n = _selectedIds.size;
  if (toolbar) toolbar.style.display = n > 0 ? 'flex' : 'none';
  _espaceSousBulk();
  if (countEl) countEl.textContent = n + ' fiche' + (n > 1 ? 's' : '') + ' sélectionnée' + (n > 1 ? 's' : '');
  // ✅ v13.122 — Suppression en groupe ouverte à tous (hors spectateur), comme la
  // suppression ligne par ligne : en vue normale c'est une mise en corbeille
  // (réversible, tracée) ; la suppression DÉFINITIVE reste réservée à l'admin,
  // et seulement depuis la corbeille.
  if (delBtn) {
    const spect = (typeof isSpectateur === 'function' && isSpectateur());
    delBtn.style.display = (spect || (_filterCorbeille && !isAdmin())) ? 'none' : '';
    delBtn.innerHTML = _filterCorbeille ? '🗑 Supprimer définitivement' : '🗑 Supprimer';
  }
  // ✅ v13.231 — Agent : barre d'actions minimale. On garde Statut (En cours /
  // Terminé), « 💰 Encaisser » et « 🗑 Supprimer ». On masque pour l'agent le
  // verrouillage/masquage et la réception seule (fonctions avancées).
  const estAgent = (typeof _currentUser !== 'undefined') && _currentUser && _currentUser.role === 'agent';
  const peutMasquer = !(typeof isSpectateur === 'function' && isSpectateur()) && !estAgent;
  // ✅ v13.125 — Réception seule : boutons visibles hors spectateur et hors corbeille.
  ['bulk-recept-on', 'bulk-recept-off'].forEach(idBtn => {
    const b = document.getElementById(idBtn);
    if (b) b.style.display = (peutMasquer && !_filterCorbeille) ? '' : 'none';
  });
  ['bulk-lock-btn', 'bulk-unlock-btn'].forEach(idBtn => {
    const b = document.getElementById(idBtn);
    if (b) b.style.display = peutMasquer ? '' : 'none';
  });
  // ✅ v13.228 — Annuler un paiement : admin ou caissier uniquement (les agents
  //   encaissent mais n'annulent pas). Hors corbeille.
  const annulBtn = document.getElementById('bulk-annuler-btn');
  if (annulBtn) {
    const peutAnn = (typeof peutAnnulerPaiement === 'function') && peutAnnulerPaiement();
    annulBtn.style.display = (peutAnn && !_filterCorbeille) ? '' : 'none';
  }
  // ✅ v13.201 — Cahier jaune : admin ou caissier, hors corbeille.
  const cahierBtn = document.getElementById('bulk-cahier-btn');
  if (cahierBtn) {
    const peutCahier = isAdmin() || (typeof isCaissier === 'function' && isCaissier());
    cahierBtn.style.display = (peutCahier && !_filterCorbeille) ? '' : 'none';
  }
  // ✅ v13.211 — Caisse noire : nadia OU administrateur, hors corbeille.
  const cahierNoirBtn = document.getElementById('bulk-cahier-noir-btn');
  if (cahierNoirBtn) cahierNoirBtn.style.display = (accesCaisseNoire() && !_filterCorbeille) ? '' : 'none';
  // ✅ v13.208 — Changer le propriétaire en lot : ADMIN, hors corbeille.
  // ✅ v13.235 — Impression groupée : hors corbeille.
  ['bulk-print-btn', 'bulk-env-btn'].forEach(idBtn => {        // ✅ v13.259 — + enveloppes
    const b = document.getElementById(idBtn);
    if (b) b.style.display = _filterCorbeille ? 'none' : '';
  });
  const auteurBtn = document.getElementById('bulk-auteur-btn');
  if (auteurBtn) auteurBtn.style.display = (isAdmin() && !_filterCorbeille) ? '' : 'none';
  // État de la case "tout sélectionner"
  if (selectAll) {
    const total = document.querySelectorAll('.bulk-chk').length;
    selectAll.indeterminate = n > 0 && n < total;
    selectAll.checked = total > 0 && n === total;
  }
}

function clearBulkSelection() {
  _selectedIds.clear();
  document.querySelectorAll('.bulk-chk').forEach(chk => chk.checked = false);
  const sel = document.getElementById('select-all-chk');
  if (sel) { sel.checked = false; sel.indeterminate = false; }
  updateBulkToolbar();
}

// ✅ v13.33 — Fiches masquées : visible pour tout utilisateur
//   Admin → toutes les fiches masquées de tous les agents
//   Agent → uniquement ses propres fiches masquées
function updateMasqueesBtn() {
  const btn   = document.getElementById('btn-masquees');
  const badge = document.getElementById('masquees-badge');
  if (!btn) return;
  // ✅ v13.213 — La vue « Masqués » est commune à l'équipe : tout non-spectateur
  //   (admin, caissier, agents) voit le nombre total de dossiers masqués et peut
  //   y accéder. Le spectateur, lui, n'a jamais accès aux masqués.
  const spect = (typeof isSpectateur === 'function') && isSpectateur();
  const count = spect ? 0
    : _dbCache.filter(r => !r.deletedAt && !!r.restrictedBy).length;
  // ✅ v13.105 — Aucun indice en session ordinaire. Le cadenas de la v13.104
  // disait à qui regardait l'écran qu'il existait quelque chose derrière ;
  // c'est précisément ce que la seconde porte évite.
  if (badge) badge.textContent = count;
  btn.style.display   = count > 0 ? 'flex' : 'none';
  btn.style.opacity   = _filterVerrouillees ? '1' : '0.75';
  btn.style.boxShadow = _filterVerrouillees ? '0 0 0 2px #d97706' : 'none';
}
// Alias conservé pour les appels existants dans la base de code
function updateVerrouilleeBtn() { updateMasqueesBtn(); }

function toggleMasquees() {
  _filterVerrouillees = !_filterVerrouillees;
  if (_filterVerrouillees) { _filterCorbeille = false; updateCorbeilleBtn(); }
  // ✅ v13.90 — Vider la sélection en changeant de vue : depuis que les
  // fiches verrouillées sont cochables, une sélection oubliée agirait sur
  // des lignes devenues invisibles. Une action de masse ne doit porter que
  // sur ce que l'on a sous les yeux.
  if (typeof clearBulkSelection === 'function') clearBulkSelection();
  updateMasqueesBtn();
  renderHistory();
}
// Alias conservé
function toggleVerrouillee() { toggleMasquees(); }
function toggleVerrouillees() { toggleMasquees(); }

// ✅ v13.31 — Corbeille admin
function updateCorbeilleBtn() {
  const btn   = document.getElementById('btn-corbeille');
  const badge = document.getElementById('corbeille-badge');
  if (!btn) return;
  // ✅ v13.33 — Visible pour tous : admin voit soft+hard, agent voit ses suppressions
  const uid = _currentUser?.username;
  const count = isAdmin()
    ? _dbCache.filter(r => !!r.deletedAt || !!r._hardDeleted).length
    : _dbCache.filter(r => !!r.deletedAt && !r._hardDeleted && r.deletedBy === uid).length;
  if (badge) badge.textContent = count;
  btn.style.display   = count > 0 ? 'flex' : 'none';
  btn.style.opacity   = _filterCorbeille ? '1' : '0.75';
  btn.style.boxShadow = _filterCorbeille ? '0 0 0 2px #f87171' : 'none';
}

function toggleCorbeille() {
  _filterCorbeille = !_filterCorbeille;
  if (_filterCorbeille) { _filterVerrouillees = false; updateVerrouilleeBtn(); }
  if (typeof clearBulkSelection === 'function') clearBulkSelection();
  updateCorbeilleBtn();
  renderHistory();
}

async function softDeleteDossier(id) {
  if (blockIfSpectateur()) return;
  const record = _dbCache.find(r => r.id === id);
  if (!record) { toast('Dossier introuvable', 'err'); return; }
  const uid = _currentUser?.username;
  // ✅ v13.82 — Chacun peut désormais supprimer n'importe quel dossier, plus
  // seulement les siens. Le geste reste réversible (corbeille + instantanés
  // nocturnes) et il est tracé nominativement au journal d'audit : ouvrir la
  // suppression sans la tracer l'aurait rendue irresponsable.
  if (!await showConfirmModal({
    icon: '🗑️',
    title: 'Supprimer ce dossier ?',
    message: (record.createdBy && record.createdBy !== uid
        ? 'Ce dossier a été saisi par <strong>' + esc(record.createdBy) + '</strong>. '
        : '')
      + 'Il sera placé dans la corbeille et l\'administrateur pourra le restaurer '
      + 'à tout moment. Votre nom sera enregistré dans le journal d\'audit.',
    confirmText: 'Supprimer',
    cancelText: 'Annuler',
    confirmClass: 'btn-danger'
  })) return;

  // ✅ v13.33 — Hors ligne : enfiler l'action, masquer localement
  if (!navigator.onLine || String(id).startsWith('tmp_')) {
    record.deletedAt = new Date().toISOString();
    record.deletedBy = uid;
    enqueueAction('soft_delete_dossier', id);
    updateCorbeilleBtn();
    if (typeof updateHistoriqueBadge === 'function') updateHistoriqueBadge();
    renderHistory();
    toast('📴 Hors ligne — dossier placé en corbeille localement', 'ok');
    return;
  }

  const { data, error } = await _sb.rpc('soft_delete_dossier', { p_token: TK(), p_id: id });
  if (error || data !== 'ok') {
    if (typeof estJourVerrouille === 'function' && estJourVerrouille(error)) { toast('🔒 Journée verrouillée — suppression impossible', 'err'); return; }
    toast('Erreur : ' + (error?.message || data || 'inconnue'), 'err');
    return;
  }
  // Mise à jour optimiste du cache
  record.deletedAt = new Date().toISOString();
  record.deletedBy = uid;

  updateCorbeilleBtn();
  if (typeof updateHistoriqueBadge === 'function') updateHistoriqueBadge();
  renderHistory();
  toast('Dossier déplacé dans la corbeille 🗑️', 'ok');
}

/** ✅ v13.92 — Chacun peut ressortir CE QU'IL A LUI-MÊME mis à la corbeille,
 *  pendant 24 h. Depuis que la suppression est ouverte à tous, une erreur
 *  obligeait à déranger l'administrateur ; une fenêtre courte suffit à
 *  réparer sa propre bêtise sans permettre de défaire le ménage d'autrui. */
function peutRestaurer(r) {
  if (isAdmin()) return true;
  if (!r || !r.deletedAt) return false;
  if (r.deletedBy !== _currentUser?.username) return false;
  return (Date.now() - new Date(r.deletedAt).getTime()) < 24 * 3600 * 1000;
}

async function restoreDossier(id) {
  if (blockIfSpectateur()) return;
  const record = _dbCache.find(r => r.id === id);
  if (!record) { toast('Dossier introuvable', 'err'); return; }
  if (!peutRestaurer(record)) {
    toast(record.deletedBy === _currentUser?.username
      ? 'Passé 24 h, seul l\'administrateur peut restaurer'
      : 'Vous ne pouvez restaurer que vos propres suppressions', 'err');
    return;
  }

  if (!await showConfirmModal({
    icon: '↩️',
    title: 'Restaurer ce dossier ?',
    message: 'Le dossier de ' + (record.patient?.nom || '?') + ' sera restauré et redeviendra visible.',
    confirmText: 'Restaurer',
    cancelText: 'Annuler'
  })) return;

  const { data, error } = await _sb.rpc('restore_dossier', { p_token: TK(), p_id: id });
  if (error || data !== 'ok') {
    // Le serveur reste juge : l'écran peut se tromper de quelques secondes
    // sur le délai, lui non.
    toast(data === 'delai_depasse'
      ? 'Passé 24 h, seul l\'administrateur peut restaurer'
      : 'Erreur : ' + (error?.message || data || 'inconnue'), 'err');
    return;
  }
  record.deletedAt = null;
  record.deletedBy = null;

  updateCorbeilleBtn();
  if (typeof updateHistoriqueBadge === 'function') updateHistoriqueBadge();
  renderHistory();
  toast('Dossier restauré ✓', 'ok');
}

// ✅ v13.31 — Modal d'édition rapide des informations patient
// Accessible au propriétaire de la fiche et à l'admin.
function showEditPatientModal(id) {
  const record = _dbCache.find(r => r.id === id);
  if (!record) { toast('Dossier introuvable', 'err'); return; }
  const uid = _currentUser?.username;
  if (!isAdmin() && record.createdBy !== uid) { toast('Action non autorisée', 'err'); return; }

  const old = document.getElementById('edit-patient-modal-bd');
  if (old) old.remove();

  const p = record.patient || {};

  const sexeOptions = ['', 'M', 'F'].map(v =>
    '<option value="' + v + '"' + (p.sexe === v ? ' selected' : '') + '>'
    + (v === '' ? '— Choisir —' : v === 'M' ? 'Masculin' : 'Féminin') + '</option>'
  ).join('');

  const bd = document.createElement('div');
  bd.id = 'edit-patient-modal-bd';
  bd.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px';
  bd.innerHTML = `
    <div style="background:#fff;border-radius:14px;box-shadow:0 8px 40px rgba(0,0,0,.22);width:100%;max-width:500px;max-height:90vh;overflow-y:auto;padding:28px 28px 20px">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:20px">
        <span style="font-size:24px">👤</span>
        <div>
          <div style="font-size:15px;font-weight:700;color:#1e293b">Modifier les informations patient</div>
          <div style="font-size:12px;color:#64748b">N° ${esc(p.dossier || '?')} · ${esc((p.nom || '').toUpperCase())}</div>
        </div>
        <button onclick="document.getElementById('edit-patient-modal-bd').remove()"
          style="margin-left:auto;background:none;border:none;font-size:20px;cursor:pointer;color:#94a3b8;line-height:1">✕</button>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div style="grid-column:1/-1">
          <label style="font-size:11.5px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Nom complet <span style="color:#e11d48">*</span></label>
          <input id="ep_nom" type="text" value="${esc((p.nom || '').toUpperCase())}"
            oninput="forcerMajuscule(this)"
            style="width:100%;border:1.5px solid #cbd5e1;border-radius:8px;padding:8px 11px;font-size:13px;box-sizing:border-box;text-transform:uppercase">
        </div>
        <div>
          <label style="font-size:11.5px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Date de la visite</label>
          <input id="ep_date" type="date" value="${esc(p.date || '')}"
            style="width:100%;border:1.5px solid #cbd5e1;border-radius:8px;padding:8px 11px;font-size:13px;box-sizing:border-box">
        </div>
        <div>
          <label style="font-size:11.5px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Âge</label>
          <input id="ep_age" type="text" placeholder="ex. 34 ou 3 mois" value="${esc(p.age || '')}"
            style="width:100%;border:1.5px solid #cbd5e1;border-radius:8px;padding:8px 11px;font-size:13px;box-sizing:border-box">
        </div>
        <div>
          <label style="font-size:11.5px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Sexe</label>
          <select id="ep_sexe" style="width:100%;border:1.5px solid #cbd5e1;border-radius:8px;padding:8px 11px;font-size:13px;box-sizing:border-box">
            ${sexeOptions}
          </select>
        </div>
        <div style="grid-column:1/-1">
          <label style="font-size:11.5px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Médecin prescripteur</label>
          <div style="display:flex;gap:6px">
          <input id="ep_medecin" type="text" value="${esc((p.medecin || '').toUpperCase())}"
            oninput="forcerMajuscule(this)"
            style="flex:1;min-width:0;border:1.5px solid #cbd5e1;border-radius:8px;padding:8px 11px;font-size:13px;box-sizing:border-box;text-transform:uppercase">
          <button type="button" class="btn btn-outline" onclick="rechercherPrescripteurModif()" style="padding:8px 12px;font-size:12.5px">Chercher</button>
          </div>
        </div>
        <div>
          <label style="font-size:11.5px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Service</label>
          <input id="ep_service" type="text" value="${esc(p.service || '')}"
            style="width:100%;border:1.5px solid #cbd5e1;border-radius:8px;padding:8px 11px;font-size:13px;box-sizing:border-box">
        </div>
        <div>
          <label style="font-size:11.5px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Clinique / Hôpital</label>
          <input id="ep_clinique" type="text" value="${esc(p.clinique || '')}"
            style="width:100%;border:1.5px solid #cbd5e1;border-radius:8px;padding:8px 11px;font-size:13px;box-sizing:border-box">
        </div>
        <div>
          <label style="font-size:11.5px;font-weight:700;color:#475569;display:block;margin-bottom:4px">Téléphone</label>
          <input id="ep_telephone" type="tel" value="${esc(p.telephone || '')}"
            style="width:100%;border:1.5px solid #cbd5e1;border-radius:8px;padding:8px 11px;font-size:13px;box-sizing:border-box">
        </div>
      </div>

      <div id="ep_err" style="display:none;margin-top:12px;padding:8px 12px;background:#fef2f2;border:1px solid #fca5a5;border-radius:8px;font-size:12.5px;color:#b91c1c"></div>

      <div style="display:flex;gap:10px;margin-top:20px;justify-content:flex-end">
        <button onclick="document.getElementById('edit-patient-modal-bd').remove()"
          style="padding:9px 20px;border:1.5px solid #cbd5e1;border-radius:8px;background:#f8fafc;color:#475569;font-size:13px;font-weight:600;cursor:pointer">
          Annuler
        </button>
        <button onclick="savePatientEdit(${id})"
          style="padding:9px 22px;border:none;border-radius:8px;background:linear-gradient(135deg,#5b21b6,#7c3aed);color:#fff;font-size:13px;font-weight:700;cursor:pointer;display:flex;align-items:center;gap:7px">
          💾 Enregistrer
        </button>
      </div>
    </div>`;

  document.body.appendChild(bd);
  bd.addEventListener('click', e => { if (e.target === bd) bd.remove(); });
  document.getElementById('ep_nom').focus();
}

async function savePatientEdit(id) {
  const record = _dbCache.find(r => r.id === id);
  if (!record) { toast('Dossier introuvable', 'err'); return; }

  const nom = (document.getElementById('ep_nom')?.value || '').trim().toUpperCase();
  if (!nom) {
    const errEl = document.getElementById('ep_err');
    if (errEl) { errEl.textContent = 'Le nom du patient est obligatoire.'; errEl.style.display = 'block'; }
    document.getElementById('ep_nom')?.focus();
    return;
  }

  const updatedPatient = {
    ...record.patient,
    nom,
    date:      document.getElementById('ep_date')?.value      || record.patient?.date      || '',
    age:       document.getElementById('ep_age')?.value       || record.patient?.age       || '',
    sexe:      document.getElementById('ep_sexe')?.value      || record.patient?.sexe      || '',
    medecin:   (document.getElementById('ep_medecin')?.value  || '').trim().toUpperCase(),
    service:   (document.getElementById('ep_service')?.value  || '').trim(),
    clinique:  (document.getElementById('ep_clinique')?.value || '').trim(),
    telephone: (document.getElementById('ep_telephone')?.value|| '').trim(),
  };

  // ✅ v13.291 — « Venu de lui-même » : gardé tant que le nom reste EXTERNE.
  const seul = updatedPatient.medecin === 'EXTERNE' && (record.patient?.venu_seul || document.getElementById('ep_medecin')?.dataset.seul === '1');
  if (seul) updatedPatient.venu_seul = true; else delete updatedPatient.venu_seul;

  // Griser le bouton d'enregistrement pendant la sauvegarde
  const saveBtn = document.querySelector('#edit-patient-modal-bd button[onclick*="savePatientEdit"]');
  if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '⏳ Enregistrement…'; }

  try {
    // ✅ v13.34 — Modifier infos patient : ne touche QUE le patient, prix inchangé
    const updated = await updateRecordRemote(id, {
      type:           record.type,
      patient:        updatedPatient,
      resultats:      record.resultats,
      montant:        record.montant,
      prescripteur_id: prescripteurPourNom(updatedPatient.medecin, record),   // ✅ v13.283 — suit le nom
    }, { onlyPatient: true });

    if (!updated) throw new Error('La mise à jour a échoué.');

    // Rafraîchir le cache local (updateRecordRemote le fait déjà, on re-patch pour être sûr)
    const idx = _dbCache.findIndex(r => r.id === id);
    if (idx >= 0) _dbCache[idx].patient = updatedPatient;

    document.getElementById('edit-patient-modal-bd')?.remove();
    buildPatientCache();
    renderHistory();
    toast('Informations patient mises à jour ✓', 'ok');
  } catch (e) {
    const errEl = document.getElementById('ep_err');
    if (errEl) { errEl.textContent = 'Erreur : ' + (e.message || e); errEl.style.display = 'block'; }
    if (saveBtn) { saveBtn.disabled = false; saveBtn.innerHTML = '💾 Enregistrer'; }
  }
}

async function bulkSetStatut(statut) {
  if (blockIfSpectateur()) return;
  const ids = [..._selectedIds];
  if (!ids.length) return;
  const labels = { attente: 'En cours', rendu: 'Terminé', urgent: 'Urgent' };
  if (!await showConfirmModal({
    icon: '📋',
    title: 'Changer le statut ?',
    message: 'Marquer ' + ids.length + ' fiche(s) comme « ' + (labels[statut] || statut) + ' » ?',
    confirmText: 'Confirmer', cancelText: 'Annuler'
  })) return;
  // ✅ v13.81 — Un seul aller-retour pour tout le lot. L'ancienne boucle
  // envoyait DEUX appels par fiche (celui-ci, puis un second déclenché par
  // setStatut), attendus l'un après l'autre : 483 fiches faisaient 966
  // requêtes séquentielles et 483 réaffichages complets de l'historique.
  showLoading('Mise à jour du statut…');
  try {
    const { data, error } = await _sb.rpc('set_statut_lot',
      { p_token: TK(), p_ids: ids, p_statut: statut });
    hideLoading();
    if (error || !data || data.erreur) {
      toast('Échec : ' + (error?.message || data?.erreur || 'réponse inattendue'), 'err');
      return;
    }
    // Le cache local ne suit que ce que le serveur a réellement accepté :
    // un agent ne peut changer que ses propres fiches, et afficher un
    // changement que la base a refusé serait pire que ne rien afficher.
    if (data.refusees > 0) await refreshDB(true);
    else ids.forEach(id => setStatutLocal(id, statut));

    clearBulkSelection();
    if (typeof updateHistoriqueBadge === 'function') updateHistoriqueBadge();
    renderHistory();
    toast(data.modifiees + ' fiche(s) mises à jour'
      + (data.refusees ? ' · ' + data.refusees + ' refusée(s)' : ''),
      data.refusees ? 'err' : 'ok');
  } catch (e) {
    hideLoading();
    toast('Échec : ' + (e.message || e), 'err');
  }
}

// ✅ v13.201 — Report MANUEL au cahier jaune depuis l'historique (sélection par
// cases, comme le masquage). Le report AUTOMATIQUE (trigger BPN) est retiré :
// l'admin/caissier choisit les dossiers à porter, et l'app les CLASSE :
//   • BPN (prénatal) + prescripteur du centre → colonne SFPMI
//   • BPN (prénatal) + prescripteur externe    → colonne SFHG
//   • ni l'un ni l'autre                        → colonne EXTERNE
// Le montant porté est le montant EXACT du dossier ; un dossier déjà porté n'est
// pas dupliqué (déduplication par resultat_id côté serveur).
function _cahierLibellePour(r) {
  const bpn = (typeof estDossierBPN === 'function') && estDossierBPN(r);
  if (!bpn) return 'EXTERNE';
  const externe = (typeof _prescExterne === 'function') && _prescExterne(r);
  return externe ? 'SFHG' : 'SFPMI';
}

async function bulkCahierJaune() {
  if (blockIfSpectateur()) return;
  const autorise = isAdmin() || (typeof isCaissier === 'function' && isCaissier());
  if (!autorise) { toast('Réservé à la caisse / l\'administrateur', 'err'); return; }
  const ids = [..._selectedIds];
  if (!ids.length) return;
  const plan = ids.map(id => _dbCache.find(x => x.id === id)).filter(Boolean)
    .map(r => ({ r, libelle: _cahierLibellePour(r), montant: Number(r.montant) || 0 }));
  const aPorter = plan.filter(p => p.montant > 0);
  const sansMontant = plan.length - aPorter.length;
  if (!aPorter.length) { toast('Aucun dossier avec un montant à porter', 'err'); return; }
  const parCol = {};
  aPorter.forEach(p => { parCol[p.libelle] = (parCol[p.libelle] || 0) + 1; });
  const recap = ['SFPMI', 'SFHG', 'EXTERNE'].filter(k => parCol[k])
    .map(k => parCol[k] + ' → ' + k).join(' · ');
  if (!await showConfirmModal({
    icon: '📒',
    title: 'Porter ' + aPorter.length + ' dossier(s) au cahier jaune ?',
    message: 'Classement automatique : ' + recap
      + (sansMontant ? '<br>' + sansMontant + ' sans montant — ignoré(s).' : '')
      + '<br>Montant = montant exact du dossier. Un dossier déjà porté n\'est pas dupliqué.',
    confirmText: 'Porter au cahier', cancelText: 'Annuler'
  })) return;
  showLoading('Report au cahier jaune…');
  let ok = 0, deja = 0, err = 0, errMsg = '';
  for (const p of aPorter) {
    const r = p.r;
    const jour = (r.patient && r.patient.date) || String(r.savedAt || '').slice(0, 10);
    const expl = (r.patient && r.patient.nom ? r.patient.nom : '?')
      + ' (' + (r.patient && r.patient.dossier ? r.patient.dossier : '?') + ')';
    const { data, error } = await _sb.rpc('porter_au_cahier', {
      p_token: TK(), p_resultat_id: r.id, p_libelle_colonne: p.libelle,
      p_montant: p.montant, p_jour: jour, p_explication: expl });
    if (error || (data && data.erreur)) { err++; errMsg = (data && data.erreur) || (error && error.message) || ''; }
    else if (data && data.deja) deja++;
    else ok++;
  }
  hideLoading();
  clearBulkSelection();
  toast(ok + ' porté(s) au cahier jaune'
    + (deja ? ' · ' + deja + ' déjà présent(s)' : '')
    + (err ? ' · ' + err + ' erreur(s)' + (errMsg ? ' (' + errMsg + ')' : '') : ''),
    err ? 'err' : 'ok');
}

// ── v13.205 — Porter au CAHIER NOIR (admin) : colonne au choix ──────
// Contrairement au jaune (classement BPN automatique), l'admin choisit UNE
// colonne du cahier noir ; chaque dossier coché y est porté pour son montant
// exact (dédup par dossier côté serveur).
let _cnReportPlan = null;
async function bulkCahierNoir() {
  if (blockIfSpectateur()) return;
  if (!accesCaisseNoire()) { toast('🔒 Caisse noire — réservée à nadia et à l\'administrateur', 'err'); return; }
  const ids = [..._selectedIds];
  if (!ids.length) return;
  const plan = ids.map(id => _dbCache.find(x => x.id === id)).filter(Boolean)
    .map(r => ({ r, montant: Number(r.montant) || 0 }));
  const aPorter = plan.filter(p => p.montant > 0);
  const sansMontant = plan.length - aPorter.length;
  if (!aPorter.length) { toast('Aucun dossier avec un montant à porter', 'err'); return; }
  showLoading('Caisse noire…');
  const mois = new Date().toISOString().slice(0, 7);
  const { data, error } = await _sb.rpc('get_cahier_noir', { p_token: TK(), p_mois: mois });
  hideLoading();
  if (error || !data || data.erreur) {
    toast('Caisse noire indisponible' + (data && data.erreur ? ' (' + data.erreur + ')' : ''), 'err'); return;
  }
  const cols = (data.colonnes || []).filter(c => !c.archivee);
  if (!cols.length) { toast('Crée d\'abord une colonne dans la caisse noire', 'err'); return; }
  _cnReportPlan = { aPorter, sansMontant };
  const sel = document.getElementById('cn-report-colonne');
  if (sel) sel.innerHTML = cols.map(c => '<option value="' + esc(c.libelle) + '">' + esc(c.libelle) + '</option>').join('');
  const info = document.getElementById('cn-report-info');
  if (info) info.innerHTML = aPorter.length + ' dossier(s) à porter'
    + (sansMontant ? ' · ' + sansMontant + ' sans montant ignoré(s)' : '')
    + '.<br>Montant = montant exact du dossier ; un dossier déjà porté n\'est pas dupliqué.';
  const err2 = document.getElementById('cn-report-error'); if (err2) err2.textContent = '';
  const modal = document.getElementById('cahier-noir-report-modal');
  if (modal) modal.style.display = 'flex';
}
function fermerReportNoir() {
  const m = document.getElementById('cahier-noir-report-modal'); if (m) m.style.display = 'none';
  _cnReportPlan = null;
}
async function submitReportNoir() {
  if (!_cnReportPlan) return;
  const libelle = document.getElementById('cn-report-colonne')?.value || '';
  const errEl = document.getElementById('cn-report-error');
  if (!libelle) { if (errEl) errEl.textContent = 'Choisissez une colonne.'; return; }
  const btn = document.getElementById('cn-report-submit'); if (btn) btn.disabled = true;
  showLoading('Report à la caisse noire…');
  let ok = 0, deja = 0, err = 0, errMsg = '';
  for (const p of _cnReportPlan.aPorter) {
    const r = p.r;
    const jour = (r.patient && r.patient.date) || String(r.savedAt || '').slice(0, 10);
    const expl = (r.patient && r.patient.nom ? r.patient.nom : '?')
      + ' (' + (r.patient && r.patient.dossier ? r.patient.dossier : '?') + ')';
    const { data, error } = await _sb.rpc('porter_au_cahier_noir', {
      p_token: TK(), p_resultat_id: r.id, p_libelle_colonne: libelle,
      p_montant: p.montant, p_jour: jour, p_explication: expl });
    if (error || (data && data.erreur)) { err++; errMsg = (data && data.erreur) || (error && error.message) || ''; }
    else if (data && data.deja) deja++;
    else ok++;
  }
  hideLoading(); if (btn) btn.disabled = false;
  fermerReportNoir(); clearBulkSelection();
  toast(ok + ' porté(s) à la caisse noire'
    + (deja ? ' · ' + deja + ' déjà présent(s)' : '')
    + (err ? ' · ' + err + ' erreur(s)' + (errMsg ? ' (' + errMsg + ')' : '') : ''),
    err ? 'err' : 'ok');
}

async function bulkLock() {
  if (blockIfSpectateur()) return;
  const ids = [..._selectedIds];
  if (!ids.length) return;
  // ✅ v13.116 — Un agent ne masque QUE ses propres fiches ; l'admin masque tout.
  let ignoreesAutrui = 0;
  const eligible = ids.filter(id => {
    const r = _dbCache.find(x => x.id === id);
    if (!r || r.restrictedBy) return false;
    // ✅ v13.246 — Règle commune à tous les rôles : peutMasquerFiche (ui-auth.js).
    if (!peutMasquerFiche(r)) { ignoreesAutrui++; return false; }
    return true;
  });
  if (!eligible.length) {
    toast(ignoreesAutrui ? 'Vous ne pouvez masquer que vos propres fiches' : 'Aucune fiche éligible au masquage', 'err');
    return;
  }
  if (!await showConfirmModal({
    icon: '🔒',
    title: 'Masquer ' + eligible.length + ' fiche(s) ?',
    message: 'Ces fiches n\'apparaîtront plus dans l\'historique ni les calculs des autres profils.',
    confirmText: 'Masquer', cancelText: 'Annuler'
  })) return;
  showLoading('Verrouillage…');
  let ok = 0, err = 0;
  for (const id of eligible) {
    const { data, error } = await _sb.rpc('toggle_restriction', { p_token: TK(), p_id: id });
    if (!error && data === 'restricted') {
      const r = _dbCache.find(x => x.id === id);
      if (r) r.restrictedBy = _currentUser?.username;
      ok++;
    } else err++;
  }
  hideLoading();
  clearBulkSelection();
  renderHistory();
  toast(ok + ' fiche(s) masquée(s)'
    + (ignoreesAutrui ? ' · ' + ignoreesAutrui + ' ignorée(s) (autre agent)' : '')
    + (err ? ' · ' + err + ' erreur(s)' : ''), err ? 'err' : 'ok');
}

async function bulkUnlock() {
  if (blockIfSpectateur()) return;
  const ids = [..._selectedIds];
  if (!ids.length) return;
  // ✅ v13.116 — Un agent ne lève QUE ses propres restrictions ; l'admin lève tout.
  let ignoreesAutrui = 0;
  const eligible = ids.filter(id => {
    const r = _dbCache.find(x => x.id === id);
    if (!r || !r.restrictedBy) return false;
    // ✅ v13.246 — Règle commune à tous les rôles : peutMasquerFiche (ui-auth.js).
    if (!peutMasquerFiche(r)) { ignoreesAutrui++; return false; }
    return true;
  });
  if (!eligible.length) {
    toast(ignoreesAutrui ? 'Vous ne pouvez démasquer que vos propres fiches' : 'Aucune fiche masquée dans la sélection', 'err');
    return;
  }
  if (!await showConfirmModal({
    icon: '🔓',
    title: 'Lever la restriction ?',
    message: eligible.length + ' fiche(s) redeviendront visibles pour tous les profils.',
    confirmText: 'Lever', cancelText: 'Annuler'
  })) return;
  showLoading('Déverrouillage…');
  let ok = 0, err = 0;
  for (const id of eligible) {
    const { data, error } = await _sb.rpc('toggle_restriction', { p_token: TK(), p_id: id });
    if (!error && data === 'unrestricted') {
      const r = _dbCache.find(x => x.id === id);
      if (r) r.restrictedBy = null;
      ok++;
    } else err++;
  }
  hideLoading();
  clearBulkSelection();
  renderHistory();
  toast(ok + ' fiche(s) démasquée(s)'
    + (ignoreesAutrui ? ' · ' + ignoreesAutrui + ' ignorée(s) (autre agent)' : '')
    + (err ? ' · ' + err + ' erreur(s)' : ''), err ? 'err' : 'ok');
}

async function bulkDelete() {
  if (blockIfSpectateur()) return;
  const ids = [..._selectedIds];
  if (!ids.length) return;

  // ✅ v13.122 — En vue CORBEILLE : suppression DÉFINITIVE (admin uniquement).
  if (_filterCorbeille) {
    if (!isAdmin()) { toast('Suppression définitive réservée à l\'administrateur', 'err'); return; }
    if (!await showConfirmModal({
      icon: '⚠️', title: 'Supprimer définitivement ?',
      message: ids.length + ' fiche(s) seront supprimée(s) de façon irréversible.',
      confirmText: 'Supprimer définitivement', cancelText: 'Annuler', confirmClass: 'btn-danger'
    })) return;
    showLoading('Suppression définitive…');
    let ok = 0, err = 0;
    for (const id of ids) { const s = await deleteRecordRemote(id); if (s) ok++; else err++; }
    hideLoading(); clearBulkSelection(); await refreshDB(true); renderHistory();
    toast(ok + ' fiche(s) supprimée(s) définitivement' + (err ? ' · ' + err + ' erreur(s)' : ''), err ? 'err' : 'ok');
    return;
  }

  // ── Vue normale : mise en CORBEILLE (réversible), ouverte à tous ──
  const uid = _currentUser?.username;
  if (!await showConfirmModal({
    icon: '🗑️', title: 'Supprimer ' + ids.length + ' fiche(s) ?',
    message: 'Elles seront placées dans la corbeille (l\'administrateur peut les restaurer). '
      + 'Votre nom est enregistré dans le journal d\'audit.',
    confirmText: 'Supprimer', cancelText: 'Annuler', confirmClass: 'btn-danger'
  })) return;
  showLoading('Mise en corbeille…');
  let ok = 0, err = 0;
  for (const id of ids) {
    try {
      if (!navigator.onLine || String(id).startsWith('tmp_')) {
        const rec = _dbCache.find(r => r.id === id);
        if (rec) { rec.deletedAt = new Date().toISOString(); rec.deletedBy = uid; }
        enqueueAction('soft_delete_dossier', id); ok++;
        continue;
      }
      const { data, error } = await _sb.rpc('soft_delete_dossier', { p_token: TK(), p_id: id });
      if (!error && data === 'ok') {
        const rec = _dbCache.find(r => r.id === id);
        if (rec) { rec.deletedAt = new Date().toISOString(); rec.deletedBy = uid; }
        ok++;
      } else err++;
    } catch (e) { err++; }
  }
  hideLoading();
  clearBulkSelection();
  await refreshDB(true);
  if (typeof updateCorbeilleBtn === 'function') updateCorbeilleBtn();
  if (typeof updateHistoriqueBadge === 'function') updateHistoriqueBadge();
  renderHistory();
  toast(ok + ' fiche(s) mise(s) en corbeille' + (err ? ' · ' + err + ' erreur(s)' : ''), err ? 'err' : 'ok');
}

// ✅ v13.42 — Encaissement groupé : marque tous les dossiers sélectionnés
//   comme payés au montant exact demandé (montant reçu = montant, pas de
//   monnaie). Chaque dossier est persisté dans Supabase individuellement.
// ✅ v13.125 — Marquer/retirer « réception seule » (exclusion de la saisie en
// série) sur les dossiers sélectionnés.
async function bulkReceptionSeule(value) {
  if (blockIfSpectateur()) return;
  const ids = [..._selectedIds];
  if (!ids.length) return;
  showLoading(value ? 'Exclusion de la série…' : 'Réintégration…');
  try {
    const { data, error } = await _sb.rpc('set_reception_seule', { p_token: TK(), p_ids: ids, p_value: !!value });
    hideLoading();
    if (error || (data && data.erreur)) {
      toast('Échec : ' + (error?.message || data?.erreur || 'inconnue'), 'err');
      return;
    }
    const n = (data && data.modifies) || 0;
    // Mise à jour optimiste du cache pour un effet immédiat côté grille.
    ids.forEach(id => {
      const r = _dbCache.find(x => x.id === id);
      if (r) { r.resultats = r.resultats || {}; r.resultats._reception_seule = !!value; }
    });
    clearBulkSelection();
    await refreshDB(true);
    renderHistory();
    toast((value ? '📥 ' : '↩ ') + n + ' dossier(s) ' + (value ? 'exclu(s) de la saisie en série' : 'remis en saisie en série'), 'ok');
  } catch (e) {
    hideLoading();
    toast('Erreur : ' + (e.message || e), 'err');
  }
}

async function bulkEncaisser() {
  if (blockIfSpectateur()) return;
  // ✅ v13.122 — Encaissement réservé à la caisse (admin/caissier), ou aux agents
  // s'il n'existe aucun caissier.
  if (typeof peutEncaisser === 'function' && !peutEncaisser()) {
    toast('Encaissement réservé à la caisse', 'err'); return;
  }
  const ids = [..._selectedIds];
  if (!ids.length) return;

  const eligible = ids.filter(id => !isDossierPaye(id));
  if (!eligible.length) {
    toast('Tous les dossiers sélectionnés sont déjà payés', 'err');
    return;
  }
  const total = eligible.reduce((s, id) => {
    const r = (_dbCache || []).find(x => x.id === id);
    return s + (Number(r?.montant) || 0);
  }, 0);
  const dejaPayes = ids.length - eligible.length;

  if (!await showConfirmModal({
    icon: '💰',
    title: 'Encaissement groupé',
    message: 'Encaisser <strong>' + eligible.length + ' dossier(s)</strong> pour un total de <strong>'
      + total.toLocaleString('fr-FR') + ' FCFA</strong> ?<br>'
      + 'Chaque dossier sera marqué payé à son montant exact (pas de monnaie à rendre).'
      + (dejaPayes ? '<br><em>' + dejaPayes + ' dossier(s) déjà payé(s) seront ignorés.</em>' : ''),
    confirmText: '💰 Encaisser ' + total.toLocaleString('fr-FR') + ' F',
    cancelText: 'Annuler'
  })) return;

  // ✅ v13.81 — Encaissement en un seul appel, dans une transaction. La
  // boucle précédente envoyait un aller-retour par dossier : si le réseau
  // lâchait au milieu, la caisse se retrouvait à moitié encaissée sans que
  // personne ne sache où. Maintenant c'est tout ou rien.
  showLoading('Encaissement groupé…');
  let ok = 0, err = 0;
  try {
    const { data, error } = await _sb.rpc('encaisser_lot', { p_token: TK(), p_ids: eligible });
    hideLoading();
    if (error || !data || data.erreur) {
      if (typeof estJourVerrouille === 'function' && estJourVerrouille(error)) { toast('🔒 Journée verrouillée — encaissement impossible', 'err'); return; }
      toast('Encaissement échoué : ' + (error?.message || data?.erreur || '?'), 'err');
      return;
    }
    ok  = data.encaissees || 0;
    // « ignorées » = déjà payées côté serveur. Ce n'est pas une erreur, mais
    // il faut le dire : sinon l'écart entre le nombre annoncé et le nombre
    // encaissé passe pour une perte.
    err = data.ignorees || 0;
    // Le serveur fait foi sur les montants encaissés : on recharge plutôt
    // que de recopier localement un état qu'on croit correct.
    await refreshDB(true);
  } catch (e) {
    hideLoading();
    toast('Encaissement échoué : ' + (e.message || e), 'err');
    return;
  }
  clearBulkSelection();
  updateBandeauPaiement();
  if (typeof renderCaisse === 'function') renderCaisse();
  renderHistory();
  toast('💰 ' + ok + ' dossier(s) encaissé(s) — ' + total.toLocaleString('fr-FR') + ' FCFA'
    + (err ? ' · ' + err + ' déjà payé(s), ignoré(s)' : ''), 'ok');
}

// ✅ v13.42 — Annulation groupée de paiement
async function bulkAnnulerPaiement() {
  if (blockIfSpectateur()) return;
  // ✅ v13.228 — Annulation réservée à l'admin / caissier (pas les agents).
  if (typeof peutAnnulerPaiement === 'function' && !peutAnnulerPaiement()) {
    toast('Annulation d\'un paiement réservée à l\'administrateur ou au caissier', 'err'); return;
  }
  const ids = [..._selectedIds];
  if (!ids.length) return;

  const eligible = ids.filter(id => isDossierPaye(id));
  if (!eligible.length) {
    toast('Aucun dossier payé dans la sélection', 'err');
    return;
  }
  if (!await showConfirmModal({
    icon: '↩️',
    title: 'Annuler les paiements ?',
    message: eligible.length + ' dossier(s) repasseront en « non payé ». Cette action est visible en caisse.',
    confirmText: 'Annuler les paiements', cancelText: 'Retour', confirmClass: 'btn-danger'
  })) return;

  showLoading('Annulation des paiements…');
  const p = getPaiements();
  let ok = 0, err = 0, motif = '';
  for (const id of eligible) {
    // ✅ v13.270 — Le cache local n'est changé qu'APRÈS l'accord du serveur :
    //   un refus (code texte, sans erreur) était compté comme réussi et le
    //   dossier affiché « non payé » alors qu'il restait payé en base.
    try {
      const r = (_dbCache || []).find(x => x.id === id);
      const nouveau = { ...((r && r.patient) || {}), paiement_status: 'non_paye', paiement_infos: {} };
      if (_sb && TK() && r) {
        const { data, error } = await _sb.rpc('update_dossier_patient', {
          p_token: TK(), p_id: id, p_patient: nouveau
        });
        if (error || data !== 'ok') { err++; motif = motifRefusServeur(error || data); continue; }
      }
      if (r) r.patient = nouveau;
      p[id] = 'non_paye';
      ok++;
    } catch (e) { err++; motif = 'connexion perdue'; }
  }
  localStorage.setItem(PAIEMENT_KEY, JSON.stringify(p));
  hideLoading();
  clearBulkSelection();
  updateBandeauPaiement();
  if (typeof renderCaisse === 'function') renderCaisse();
  renderHistory();
  toast('↩ ' + ok + ' paiement(s) annulé(s)' + (err ? ' · ' + err + ' non annulé(s) : ' + motif : ''), err ? 'err' : 'ok');
}

// ✅ v13.33 — clearHistory retiré de l'interface ; stub conservé
//   pour éviter les ReferenceError si un onglet ouvert avant la mise à
//   jour tentait d'appeler la fonction.
// ✅ v13.34 — Bouton modifier unifié : une modale, 3 actions
function showEditUnifie(id) {
  if (blockIfSpectateur()) return;
  const record = getDB().find(r => r.id === id);
  if (!record) { toast('Fiche introuvable', 'err'); return; }
  const p = record.patient || {};
  const types = getRecordTypes(record);
  const nom = esc(p.nom || '—');
  const dossier = esc(p.dossier || '—');

  const old = document.getElementById('edit-unifie-modal');
  if (old) old.remove();

  const bd = document.createElement('div');
  bd.id = 'edit-unifie-modal';
  bd.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:3000;display:flex;align-items:center;justify-content:center;padding:20px';

  // ✅ v13.113 — UN SEUL bouton « Compléter les résultats » : ouvre TOUTES les
  //   analyses cochées sur une seule page (editRecord sans type → fillAllResults).
  //   Avant, un dossier multi-analyses affichait un bouton PAR analyse (avec type
  //   forcé), ce qui rouvrait une seule analyse à la fois — d'où « tous les champs
  //   ne viennent pas sur la même page ».
  const _libAnalyses = (types.length ? types.join('  ·  ') : 'Analyse');
  // ✅ MODIFIER UN RÉSULTAT = TOUJOURS via la SAISIE EN SÉRIE (« série uniquement »).
  //   On ouvre la grille centrée sur ce dossier (déjà saisis activés) au lieu de la
  //   page un-patient qui plantait. Repli sur fillAllResults seulement si la série
  //   est indisponible (fichier non chargé).
  const _openFn = (typeof ouvrirGrilleDossier === 'function')
    ? `ouvrirGrilleDossier(${id})`
    : ((typeof fillAllResults === 'function') ? `fillAllResults(${id})` : `editRecord(${id})`);
  const typesChoix = `<button class="btn" onclick="document.getElementById('edit-unifie-modal').remove();${_openFn}"
        style="width:100%;padding:11px 14px;text-align:left;margin-bottom:6px;background:var(--surface-1);border:1px solid var(--border);border-radius:8px;font-size:13px;cursor:pointer">
        🧫 Saisir / modifier les résultats — <strong>${esc(_libAnalyses)}</strong></button>`;

  bd.innerHTML = `
    <div style="background:var(--surface-2);border-radius:16px;padding:24px 26px;width:100%;max-width:420px;box-shadow:0 20px 60px rgba(0,0,0,.25)">
      <div style="font-size:15px;font-weight:700;color:var(--text-primary);margin-bottom:3px">✏️ Modifier le dossier</div>
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:18px">${dossier} · ${nom}</div>
      ${typesChoix}
      <button class="btn" onclick="document.getElementById('edit-unifie-modal').remove();editFicheIdentif(${id})"
        style="width:100%;padding:11px 14px;text-align:left;margin-bottom:6px;background:var(--surface-1);border:1px solid var(--border);border-radius:8px;font-size:13px;cursor:pointer">
        🗂 Modifier les examens &amp; informations patient</button>
      <button class="btn" onclick="document.getElementById('edit-unifie-modal').remove();showNoteModal(${id})"
        style="width:100%;padding:11px 14px;text-align:left;margin-bottom:14px;background:var(--surface-1);border:1px solid var(--border);border-radius:8px;font-size:13px;cursor:pointer">
        📝 Note interne</button>
      <button class="btn btn-outline" onclick="document.getElementById('edit-unifie-modal').remove()"
        style="width:100%;padding:7px">Annuler</button>
    </div>`;

  document.body.appendChild(bd);
  bd.addEventListener('click', e => { if (e.target === bd) bd.remove(); });
}

// ✅ v13.34 — Enregistrer et passer à l'onglet SUIVANT dans les examens cochés
// Ex : Biochimie → Immuno-Sérologie → Parasitologie selon ce qui est coché
const TAB_ORDER = ['hema','bio','bacterio','sero','parasito','gs','bpn'];
const TAB_TO_TYPE = {
  hema:'Hématologie', bio:'Biochimie', bacterio:'Bactériologie',
  sero:'Immuno-Sérologie', parasito:'Parasitologie', gs:'Groupe sanguin', bpn:'Bilan prénatal'
};

async function saveThenNext(type) {
  await saveRecord(type);
  // Trouver l'onglet courant
  const typeToTab = {
    'Hématologie':'hema','Biochimie':'bio','Bactériologie':'bacterio',
    'Immuno-Sérologie':'sero','Parasitologie':'parasito','Groupe sanguin':'gs','Bilan prénatal':'bpn'
  };
  const currentTab = typeToTab[type] || 'hema';
  const currentIdx = TAB_ORDER.indexOf(currentTab);

  // Chercher le prochain onglet qui a au moins un examen coché
  let nextTab = null;
  for (let i = currentIdx + 1; i < TAB_ORDER.length; i++) {
    const tabId = TAB_ORDER[i];
    const tabEl = document.getElementById('tab-' + tabId);
    if (!tabEl) continue;
    // Vérifier si au moins un examen de cet onglet est coché
    const cat = getCatalogueComplet().filter(ex => ex.tab === tabId);
    const hasChecked = cat.some(ex => document.getElementById(ex.id)?.checked);
    if (hasChecked) { nextTab = tabId; break; }
  }

  if (nextTab) {
    setTimeout(() => {
      switchTab(nextTab);
      toast('➡ Passez à ' + (TAB_TO_TYPE[nextTab] || nextTab), 'ok');
    }, 150);
  } else {
    // Plus d'onglet suivant — réinitialiser pour le prochain patient
    setTimeout(() => {
      const nomEl = document.getElementById('p_nom');
      if (nomEl) { nomEl.value = ''; nomEl.focus(); }
      const ageEl = document.getElementById('p_age'); if (ageEl) ageEl.value = '';
      const unitEl = document.getElementById('p_age_unit'); if (unitEl) unitEl.value = 'ans';
      const lblEl = document.getElementById('p_age_label');
      if (lblEl) lblEl.textContent = '';
      regenDossier();
      switchTab(TAB_ORDER[0]);
      toast('✅ Tous les examens enregistrés — patient suivant', 'ok');
    }, 150);
  }
}


// ✅ v13.35 — Enregistrer tous les onglets cochés en séquence automatique
async function saveAllTabs() {
  // ✅ v13.112 — En édition d'un dossier (mode « remplir tout sur une page »),
  // déléguer à l'enregistrement atomique : une boucle sur _saveRecordImpl
  // remettrait _editingRecordId à null dès la 1ʳᵉ analyse et créerait des doublons.
  if ((typeof _fillAllMode !== 'undefined' && _fillAllMode) ||
      (typeof _editingRecordId !== 'undefined' && _editingRecordId)) {
    return saveRecordAll();
  }
  const tabsACochecher = TAB_ORDER.filter(tabId => {
    const cat = getCatalogueComplet().filter(ex => ex.tab === tabId);
    return cat.some(ex => document.getElementById(ex.id)?.checked);
  });

  if (!tabsACochecher.length) {
    toast('⚠ Aucun examen coché', 'err'); return;
  }

  const btns = document.querySelectorAll('button[onclick^="saveThenNext"], button[onclick^="saveRecord"], #btn-save-all');
  btns.forEach(b => b.disabled = true);

  try {
    for (const tabId of tabsACochecher) {
      const type = TAB_TO_TYPE[tabId];
      if (!type) continue;
      switchTab(tabId);
      await new Promise(r => setTimeout(r, 80));
      await _saveRecordImpl(type);
      await new Promise(r => setTimeout(r, 120));
    }
    toast('✅ ' + tabsACochecher.length + ' analyse(s) enregistrée(s)', 'ok');
    setTimeout(() => {
      regenDossier();
      switchTab(TAB_ORDER[0]);
    }, 200);
  } catch(e) {
    toast('Erreur : ' + (e.message || e), 'err');
  } finally {
    btns.forEach(b => b.disabled = false);
  }
}
// ✅ v13.33 — Navigation sous-onglets admin
function adminShowMain(id, btn) {
  document.querySelectorAll('#view-comptes .admin-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.admin-tab-main').forEach(t => t.classList.remove('active'));
  const sec = document.getElementById(id);
  if (sec) sec.classList.add('active');
  if (btn) btn.classList.add('active');
}
function adminShowSub(id, btn) {
  if (!btn) return;
  const parentSection = btn.closest('.admin-section');
  if (!parentSection) return;
  parentSection.querySelectorAll('.admin-sub-section').forEach(s => s.classList.remove('active'));
  parentSection.querySelectorAll('.admin-tab-sub').forEach(t => t.classList.remove('active'));
  const sub = document.getElementById(id);
  if (sub) sub.classList.add('active');
  btn.classList.add('active');
  // ✅ v13.37 — Charger le journal des connexions à l'ouverture de l'onglet
  if (id === 'ac-connexions' && typeof renderConnexions === 'function') renderConnexions();
  if (id === 'ac-anomalies' && typeof renderAnomalies === 'function') renderAnomalies();   // ✅ v13.251
  // ✅ v13.79 — Les instantanés ne sont chargés qu'à l'ouverture de l'onglet :
  // inutile d'interroger le serveur à chaque connexion pour un écran rarement
  // visité, mais indispensable de rafraîchir la liste quand on l'ouvre.
  if (id === 'ac-sauvegarde') {
    if (typeof majBandeauSauvegarde === 'function') majBandeauSauvegarde();
    if (typeof chargerInstantanes   === 'function') chargerInstantanes();
    if (typeof majPanneauCoffre     === 'function') majPanneauCoffre();
    if (typeof preparerCarteArchive === 'function') preparerCarteArchive();
  }
}

// ✅ v13.33 — Afficher/masquer un champ mot de passe
function togglePwdVisibility(inputId, btn) {
  const el = document.getElementById(inputId);
  if (!el) return;
  const show = el.type === 'password';
  el.type = show ? 'text' : 'password';
  btn.textContent = show ? '🙈' : '👁';
  btn.setAttribute('aria-label', show ? 'Masquer le mot de passe' : 'Afficher le mot de passe');
}

// ✅ v13.34 — Sauvegarde complète (JSON) de toutes les fiches
// ✅ v13.34 — Dupliquer une fiche : pré-remplit le formulaire avec le patient
// et les examens cochés de la fiche source. Les valeurs restent vides.
// ✅ v13.34 — Note interne sur une fiche (agents + admin, invisible sur les impressions)
function showNoteModal(id) {
  const record = _dbCache.find(r => r.id === id);
  if (!record) { toast('Dossier introuvable', 'err'); return; }
  const uid = _currentUser?.username;
  const canEdit = isAdmin() || record.createdBy === uid;
  const note = record.patient?.note || '';

  const old = document.getElementById('note-modal-bd');
  if (old) old.remove();

  const bd = document.createElement('div');
  bd.id = 'note-modal-bd';
  bd.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:3000;display:flex;align-items:center;justify-content:center;padding:20px';
  bd.innerHTML = `
    <div style="background:var(--surface-2,#fff);border-radius:16px;padding:26px 28px;width:100%;max-width:440px;box-shadow:0 20px 60px rgba(0,0,0,.25)">
      <div style="font-size:15px;font-weight:700;color:var(--text-primary,#0f172a);margin-bottom:4px">📝 Note interne</div>
      <div style="font-size:12px;color:var(--text-muted,#94a3b8);margin-bottom:14px">
        Dossier <strong>${esc(record.patient?.dossier || '—')}</strong> · ${esc(record.patient?.nom || '—')}<br>
        Visible uniquement par les agents et l'admin — n'apparaît pas sur les impressions.
      </div>
      <textarea id="note-modal-textarea" rows="4"
        style="width:100%;box-sizing:border-box;padding:10px;border:1px solid var(--border,#e2e8f0);border-radius:8px;font-size:13px;resize:vertical;font-family:inherit"
        placeholder="Anomalie de prélèvement, contexte clinique, instruction médicale…"
        ${!canEdit ? 'readonly' : ''}>${esc(note)}</textarea>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
        <button class="btn btn-outline" onclick="document.getElementById('note-modal-bd').remove()" style="padding:7px 16px">Fermer</button>
        ${canEdit ? '<button class="btn btn-primary" onclick="saveNote(' + id + ')" style="padding:7px 16px">💾 Enregistrer</button>' : ''}
      </div>
    </div>`;
  document.body.appendChild(bd);
  bd.addEventListener('click', e => { if (e.target === bd) bd.remove(); });
  setTimeout(() => document.getElementById('note-modal-textarea')?.focus(), 50);
}

async function saveNote(id) {
  const record = _dbCache.find(r => r.id === id);
  if (!record) { toast('Dossier introuvable', 'err'); return; }
  const note = (document.getElementById('note-modal-textarea')?.value || '').trim();

  // Mise à jour optimiste
  if (!record.patient) record.patient = {};
  record.patient.note = note;

  // Hors ligne : persister dans le cache uniquement (la note sera synchro au prochain update_resultat)
  if (!navigator.onLine || String(id).startsWith('tmp_')) {
    document.getElementById('note-modal-bd')?.remove();
    renderHistory();
    toast('📴 Note enregistrée localement', 'ok');
    return;
  }

  // En ligne : RPC dédiée
  try {
    const { data, error } = await _sb.rpc('update_note_dossier', {
      p_token: TK(), p_id: id, p_note: note
    });
    if (error) throw error;
    if (data === 'unauthorized') { toast('Session expirée — reconnectez-vous', 'err'); return; }
    if (data === 'forbidden')    { toast('Action non autorisée', 'err'); return; }
    if (data === 'not_found')    { toast('Fiche introuvable', 'err'); return; }
    document.getElementById('note-modal-bd')?.remove();
    renderHistory();
    toast(note ? '📝 Note enregistrée' : '📝 Note effacée', 'ok');
  } catch (e) {
    console.error('saveNote:', e);
    toast("Erreur lors de l'enregistrement : " + (e.message || e), 'err');
  }
}




// ✅ v13.232 — Bouton « 📥 Résultats à saisir » : visible pour ceux qui saisissent des
// résultats (ni caissier, ni spectateur) ; la pastille indique combien de dossiers
// attendent un résultat (BPN, électrophorèse, sous-traités), toutes dates.
// Cartes résumé de l'Historique : journée de SERVICE en cours
//   (permanence 8h–16h30 + garde 16h30 → lendemain 8h), indépendamment des
//   filtres de la liste. Dossiers supprimés exclus.
function majCartesResume() {
  const el = id => document.getElementById(id);
  if (!el('hist-res-jour')) return;
  const jour = typeof _jourServiceCourant === 'function' ? _jourServiceCourant() : '';
  const infos = r => (typeof posteInfoDossier === 'function') ? posteInfoDossier(r) : { poste: '', jour: '' };
  const estPaye = r => (typeof getPaiementStatus === 'function' && getPaiementStatus(r.id) === 'paye')
                    || (r.patient && r.patient.paiement_status === 'paye');
  const duJour = getDB().filter(r => !r.deletedAt && !r._hardDeleted && infos(r).jour === jour);
  const nGarde = duJour.filter(r => infos(r).poste === 'Garde').length;
  const payes = duJour.filter(estPaye), impayes = duJour.filter(r => !estPaye(r));
  const somme = l => l.reduce((t, r) => t + (Number(r.montant) || 0), 0);
  const F = n => n.toLocaleString('fr-FR') + ' F';
  const pl = (n, mot) => n + ' ' + mot + (n > 1 ? 's' : '');
  el('hist-res-jour').textContent = duJour.length;
  el('hist-res-jour-sub').textContent = (duJour.length - nGarde) + ' en permanence · ' + nGarde + ' en garde';
  el('hist-res-paye').textContent = F(somme(payes));
  el('hist-res-paye-sub').textContent = pl(payes.length, 'dossier') + ' payé' + (payes.length > 1 ? 's' : '');
  el('hist-res-impaye').textContent = F(somme(impayes));
  el('hist-res-impaye-sub').textContent = impayes.length ? pl(impayes.length, 'dossier') + ' en attente' : 'tout est encaissé';
  let n = '—';
  const peut = !(typeof isCaissier === 'function' && isCaissier()) && typeof grilleCompteASaisir === 'function';
  if (peut) { try { n = grilleCompteASaisir(); } catch (e) {} }
  el('hist-res-attendus').textContent = n;
  const total = somme(duJour), prog = el('hist-res-prog');
  if (prog) prog.style.width = (total ? Math.round(100 * somme(payes) / total) : 0) + '%';
  const carte = el('hist-res-carte');
  if (carte) carte.classList.toggle('en-attente', typeof n === 'number' && n > 0);
}

function majBoutonASaisir() {
  const btn = document.getElementById('btn-a-saisir');
  if (!btn) return;
  const peut = !(typeof isSpectateur === 'function' && isSpectateur())
            && !(typeof isCaissier === 'function' && isCaissier())
            && typeof grilleCompteASaisir === 'function';
  btn.style.display = peut ? '' : 'none';
  if (!peut) return;
  let n = 0; try { n = grilleCompteASaisir(); } catch (e) {}
  // Cultures / selles déjà saisies hors série : vérifiées en arrière-plan (le badge se recalcule).
  if (typeof grilleVerifierFiches === 'function') { try { grilleVerifierFiches(); } catch (e) {} }
  const b = document.getElementById('a-saisir-badge');
  if (b) { b.textContent = n; b.style.display = n > 0 ? '' : 'none'; }
}

// ✅ v13.235 — Impression GROUPÉE depuis l'Historique : comptes rendus des dossiers
//   cochés, un par page, dans l'ordre d'arrivée des patients.
async function bulkImprimer() {
  const ids = [..._selectedIds];
  if (!ids.length) return;
  if (typeof imprimerDossiersEnLot !== 'function') { toast('Impression indisponible', 'err'); return; }
  const trouver = id => (typeof recordForOutput === 'function' ? recordForOutput(id) : null)
                     || getDB().find(x => x.id === id);
  const ordre = ids.map(trouver).filter(Boolean)
    .sort((a, b) => String(a.savedAt || '').localeCompare(String(b.savedAt || '')))
    .map(r => r.id);
  await imprimerDossiersEnLot(ordre, trouver);
}

// ✅ v13.259 — Enveloppes DL des dossiers cochés (même ordre que l'impression groupée).
async function bulkEnveloppes() {
  const ids = [..._selectedIds];
  if (!ids.length) return;
  if (typeof ouvrirEnveloppes !== 'function') { toast('Impression indisponible', 'err'); return; }
  const trouver = id => (typeof recordForOutput === 'function' ? recordForOutput(id) : null)
                     || getDB().find(x => x.id === id);
  const ordre = ids.map(trouver).filter(Boolean)
    .sort((a, b) => String(a.savedAt || '').localeCompare(String(b.savedAt || '')))
    .map(r => r.id);
  ouvrirEnveloppes(ordre, trouver);              // ✅ v13.260 — réglage du sens avant impression
}
