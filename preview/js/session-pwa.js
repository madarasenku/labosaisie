/* ═══════════════════════════════════════════════════════════════
   LaboSaisie CPMI — session-pwa.js
   Extrait de index.html (v13.70). Chargé en script classique, PAS en
   module ES : les gestionnaires inline du HTML (onclick="…") résolvent
   les fonctions dans la portée globale. L'ordre des balises <script>
   dans index.html doit être conservé.
   ═══════════════════════════════════════════════════════════════ */

const IDLE_TIMEOUT_MS = 4 * 60 * 60 * 1000; // 4 heures
let _lastActivity = Date.now();
['click','keydown','mousemove','touchstart'].forEach(evt =>
  document.addEventListener(evt, () => { _lastActivity = Date.now(); }, { passive: true })
);
setInterval(() => {
  if (_currentUser && Date.now() - _lastActivity > IDLE_TIMEOUT_MS) {
    toast('Session expirée par inactivité — reconnexion requise', 'err');
    setTimeout(() => {
      clearSession();
      // ✅ v13.34+ — Redirection login.html
      window.location.replace('login.html?expired=1');
      // Fallback (ne devrait pas être atteint)
      document.getElementById('login-error' /* supprimé */ + '').textContent = 'Session expirée — veuillez vous reconnecter.';
    }, 2000);
  }
}, 60_000); // vérifier chaque minute


// ── Raccourcis clavier globaux ────────────────────────────────────────
document.addEventListener('keydown', e => {
  // Ctrl+S / Cmd+S — Sauvegarder l'analyse de l'onglet actif
  if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
    e.preventDefault();
    const saisieVisible = document.getElementById('view-saisie')?.style.display !== 'none';
    if (!saisieVisible) return;
    const activeTab = document.querySelector('.tab.active'); // ✅ v13.34 — bonne classe
    if (!activeTab) return;
    const tabId = (activeTab.id || '').replace('tab-', '');
    const TYPE_MAP = {
      hema:'Hématologie', bio:'Biochimie', bacterio:'Bactériologie',
      sero:'Immuno-Sérologie', parasito:'Parasitologie', gs:'Groupe sanguin', bpn:'Bilan prénatal',
    };
    const type = TYPE_MAP[tabId];
    if (type) saveRecord(type);
    return;
  }
  // Ctrl+N / Cmd+N — Nouveau patient
  if ((e.ctrlKey || e.metaKey) && (e.key === 'n' || e.key === 'N')) {
    const saisieVisible = document.getElementById('view-saisie')?.style.display !== 'none';
    if (saisieVisible && typeof newPatient === 'function') {
      e.preventDefault();
      newPatient();
    }
    return;
  }
  // Ctrl+P / Cmd+P — bloquer l'impression brute depuis la saisie
  if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P')) {
    const saisieVisible = document.getElementById('view-saisie')?.style.display !== 'none';
    if (saisieVisible) {
      e.preventDefault();
      toast("Enregistrez d'abord la fiche avant d'imprimer", 'ok');
    }
    return;
  }
  // Escape — Fermer tout modal ouvert
  if (e.key === 'Escape') {
    ['edit-type-modal'].forEach(id => document.getElementById(id)?.remove());
    ['add-examen-modal','presc-modal','user-modal','first-login-modal',
     'edit-patient-modal-bd','confirm-modal-backdrop'].forEach(id => {
      const m = document.getElementById(id);
      if (m && m.style.display !== 'none') m.style.display = 'none';
    });
  }
});

// ✅ v13.34 — Progressive Web App : installation + cache offline
(function setupPWA() {
  // Icône SVG (data URI) réutilisée pour toutes les tailles
  const ICON = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxOTIgMTkyIj48cmVjdCB3aWR0aD0iMTkyIiBoZWlnaHQ9IjE5MiIgcng9IjM4IiBmaWxsPSIjMWE0NDgwIi8+PHBhdGggZD0iTTk2IDU0Yy0xNiAwLTMwIDEyLjYtMzAgMzEuNSAwIDE0LjQgOC43IDI3IDIxIDMzLjl2MTAuMmMtMTMuNSAzLTI0IDEwLjgtMjguMiAyMWg3NC40Yy00LjItMTAuMi0xNS0xOC0yOC44LTIxdi0xMC4yYzEyLjMtNi45IDIxLTE5LjUgMjEtMzMuOUMxMjYgNjYuNiAxMTIgNTQgOTYgNTR6IiBmaWxsPSIjZmZmIi8+PGNpcmNsZSBjeD0iOTYiIGN5PSI0MiIgcj0iMTAiIGZpbGw9IiNmZmYiLz48ZyBmaWxsPSIjZmJiZjI0Ij48cmVjdCB4PSIxMzgiIHk9IjEyMCIgd2lkdGg9IjkuNiIgaGVpZ2h0PSIzMyIgcng9IjMuNiIvPjxyZWN0IHg9IjEyNCIgeT0iMTMzIiB3aWR0aD0iMzMiIGhlaWdodD0iOS42IiByeD0iMy42Ii8+PC9nPjwvc3ZnPg==';
  // Construire le manifest dynamiquement et l'attacher via Blob URL
  try {
    // Manifest servi via blob: → les URLs relatives ('.') ne peuvent pas être
    // résolues (base blob invalide). On calcule des URLs ABSOLUES depuis la page.
    const _baseUrl = new URL('.', location.href).href;
    const manifest = {
      name: 'CPMI — Laboratoire Grand-Bassam',
      short_name: 'CPMI Labo',
      description: "Laboratoire d'analyses médicales du Centre de Protection Mère et Infantile.",
      start_url: _baseUrl,
      scope: _baseUrl,
      display: 'standalone',
      orientation: 'any',
      background_color: '#0b2545',
      theme_color: '#0b2545',
      lang: 'fr',
      icons: [
        { src: ICON, sizes: '192x192', type: 'image/svg+xml', purpose: 'any maskable' },
        { src: ICON, sizes: '512x512', type: 'image/svg+xml', purpose: 'any maskable' }
      ]
    };
    const blob = new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' });
    const link = document.getElementById('pwa-manifest');
    if (link) link.href = URL.createObjectURL(blob);
  } catch (e) { console.warn('[PWA] manifest:', e); }

  // Bouton « Installer l'application » — apparaît quand le navigateur le propose
  let _deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    _deferredPrompt = e;
    const btn = document.getElementById('btn-install-pwa');
    if (btn) btn.style.display = 'inline-flex';
  });
  window.installPWA = async function () {
    if (!_deferredPrompt) {
      toast("Utilisez le menu du navigateur → « Ajouter à l'écran d'accueil »", 'ok');
      return;
    }
    _deferredPrompt.prompt();
    const { outcome } = await _deferredPrompt.userChoice;
    _deferredPrompt = null;
    const btn = document.getElementById('btn-install-pwa');
    if (btn) btn.style.display = 'none';
    if (outcome === 'accepted') toast('✅ Application installée', 'ok');
  };
  window.addEventListener('appinstalled', () => {
    const btn = document.getElementById('btn-install-pwa');
    if (btn) btn.style.display = 'none';
  });

  // ✅ v13.34+ — Service worker externe sw.js (meilleure compatibilité hébergeurs)
  // ✅ v13.67 — Détection de mise à jour pour les onglets restés ouverts.
  //    Le SW est en network-first : une page RECHARGÉE reçoit toujours la
  //    dernière version. Mais un poste qui laisse l'app ouverte toute la
  //    journée garde en mémoire le JS du démarrage. On surveille donc le
  //    déploiement et on propose un rechargement explicite.
  // ✅ v13.254 — MISE À JOUR AUTOMATIQUE, sans jamais perdre une saisie.
  //    Dès qu'une nouvelle version est détectée, l'application se recharge
  //    d'elle-même au premier moment SÛR : personne n'a touché le poste depuis
  //    2 minutes, aucun champ texte n'a le curseur, aucune fenêtre n'est
  //    ouverte, on n'est ni sur « Nouvelle saisie » (saisie en série comprise)
  //    ni sur « Comptes » (formulaires), rien n'est en cours d'enregistrement.
  //    Le dernier écran est rouvert après le rechargement (restaurerDerniereVue).
  //    « Recharger maintenant » reste possible ; « ✕ » reporte de 30 minutes.

  let _updateBannerShown = false;
  const _MAJ_INACTIVITE_MS = 2 * 60 * 1000;
  let _derniereActivite = Date.now();
  ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart'].forEach(t =>
    window.addEventListener(t, () => { _derniereActivite = Date.now(); }, { capture: true, passive: true }));
  let _majEnAttente = false, _majReporteeJusqua = 0, _majTimer = null;
  window._rechargerPage = window._rechargerPage || (() => location.reload());
  const _visible = e => !!e && e.isConnected && e.getClientRects().length > 0
    && getComputedStyle(e).visibility !== 'hidden';
  function _posteLibre() {
    if (Date.now() - _derniereActivite < _MAJ_INACTIVITE_MS) return false;
    const a = document.activeElement;
    if (a && (a.tagName === 'TEXTAREA'
        || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file)$/i.test(a.type)))) return false;
    if (['view-saisie', 'view-comptes'].some(id => _visible(document.getElementById(id)))) return false;
    // ✅ v13.255 — Fenêtres, saisie en série, enregistrement : règle partagée (supabase-db.js).
    if (typeof saisieEnCoursAEcran === 'function' && saisieEnCoursAEcran()) return false;
    // ✅ v13.292 — Des résultats tapés en série attendent dans leur onglet.
    if (typeof _grilleModifiee !== 'undefined' && _grilleModifiee) return false;
    return true;
  }
  function _tenterMajAuto() {
    if (!_majEnAttente || Date.now() < _majReporteeJusqua || !_posteLibre()) return false;
    clearInterval(_majTimer); _majTimer = null;
    window._rechargerPage();
    return true;
  }

  function showUpdateBanner() {
    _majEnAttente = true;
    if (!_majTimer) _majTimer = setInterval(_tenterMajAuto, 15000);
    if (_updateBannerShown || !document.body) return;
    _updateBannerShown = true;

    const bar = document.createElement('div');
    bar.id = 'update-banner';
    bar.setAttribute('role', 'status');
    bar.style.cssText =
      'position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:99999;' +
      'display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:12px;' +
      'background:#1e293b;color:#f1f5f9;font-size:14px;font-weight:500;' +
      'box-shadow:0 8px 28px rgba(0,0,0,.35);max-width:92vw';

    const txt = document.createElement('span');
    txt.textContent = '🔄 Nouvelle version — mise à jour automatique dès que le poste est libre';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Recharger maintenant';
    btn.style.cssText =
      'cursor:pointer;border:0;border-radius:8px;padding:7px 14px;' +
      'background:#38bdf8;color:#0f172a;font-weight:700;font-size:14px';

    // Rechargement immédiat à la demande : on prévient pour une saisie en cours.
    btn.addEventListener('click', async () => {
      if (typeof showConfirmModal === 'function') {
        const ok = await showConfirmModal({
          icon: '🔄',
          title: 'Recharger l’application',
          message: 'Toute saisie en cours non enregistrée sera perdue. Continuer ?',
          confirmText: 'Recharger'
        });
        if (!ok) return;
      }
      window._rechargerPage();
    });

    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '✕';
    close.setAttribute('aria-label', 'Plus tard');
    close.title = 'Reporter la mise à jour automatique de 30 minutes';
    close.style.cssText =
      'cursor:pointer;border:0;background:transparent;color:#94a3b8;font-size:16px;line-height:1';
    close.addEventListener('click', () => {
      bar.remove();
      _updateBannerShown = false; // réapparaîtra à la prochaine vérification
      _majReporteeJusqua = Date.now() + 30 * 60 * 1000;
    });

    bar.append(txt, btn, close);
    document.body.appendChild(bar);
  }

  // Signature du déploiement : requête HEAD (aucun corps transféré, donc
  // négligeable en data) et non interceptée par le SW, qui ignore les
  // requêtes non-GET. Ne dépend d'aucun numéro de version à maintenir.
  let _deploySig = null;

  async function checkForUpdate() {
    if (!navigator.onLine) return;
    let sig = null;
    try {
      const res = await fetch('./index.html', { method: 'HEAD', cache: 'no-store' });
      if (!res.ok) return;
      sig = res.headers.get('etag') || res.headers.get('last-modified');
    } catch (_) {
      return; // hors-ligne ou réseau instable : on réessaiera
    }
    if (!sig) return;                       // hébergeur sans ETag → on s'appuie sur le SW
    if (_deploySig === null) { _deploySig = sig; return; }  // référence au démarrage
    if (sig !== _deploySig) showUpdateBanner();
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').then(reg => {
      // Signal complémentaire : nouveau sw.js détecté par le navigateur.
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          // 'installed' + contrôleur déjà actif = mise à jour, pas 1re installation.
          // ✅ v13.254 — …du MÊME service worker : un poste qui passe du site au
          //   lien de test (ou l'inverse) installe un autre sw.js alors que celui
          //   de l'autre site contrôle encore la page — ce n'est pas une mise à jour.
          const ctl = navigator.serviceWorker.controller;
          if (nw.state === 'installed' && ctl && ctl.scriptURL === nw.scriptURL) {
            showUpdateBanner();
          }
        });
      });

      const poll = () => { reg.update().catch(() => {}); checkForUpdate(); };
      document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
      window.addEventListener('online', poll);
      setInterval(poll, 10 * 60 * 1000);   // ✅ v13.254 — vérification toutes les 10 min
      checkForUpdate();                     // établit la référence au démarrage
    }).catch(err => console.warn('[PWA] SW:', err.message));
  }
  // Points d'accès pour les tests (aucun effet en usage normal).
  window.__majAuto = { signaler: showUpdateBanner, posteLibre: _posteLibre, tenter: _tenterMajAuto,
                       activite: (t) => { _derniereActivite = t; }, enAttente: () => _majEnAttente };
})();

document.addEventListener('DOMContentLoaded', () => {
  document.addEventListener('keydown', (e) => {
    if ((e.key === ',' || e.code === 'NumpadDecimal' && e.key === ',')) {
      const el = e.target;
      if (el && el.tagName === 'INPUT' &&
          (el.type === 'number' || (el.getAttribute('inputmode') === 'decimal'))) {
        e.preventDefault();
        if (el.type === 'number') {
          if (!el.value.includes('.')) el.value = el.value + '.';
        } else {
          const s = el.selectionStart ?? el.value.length;
          const en = el.selectionEnd ?? el.value.length;
          el.value = el.value.slice(0, s) + '.' + el.value.slice(en);
          el.selectionStart = el.selectionEnd = s + 1;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  });

  // ✅ v13.4 — Bannière hors-ligne + synchronisation de la file au retour réseau
  const offBar = document.getElementById('offline-banner');
  const syncOffline = () => {
    if (offBar) offBar.style.display = navigator.onLine ? 'none' : 'block';
    if (navigator.onLine) flushSyncQueue(); // rejouer la file dès le retour
  };
  window.addEventListener('online', syncOffline);
  window.addEventListener('offline', syncOffline);
  syncOffline();
  updateSyncBanner();

  // ✅ v13.259 — Page de vérification d'un code QR : ni application, ni connexion.
  if (typeof MODE_VERIFICATION !== 'undefined' && MODE_VERIFICATION) return;
  if (hasValidSession()) {
    enterApp();
  } else {
    // ✅ v13.34+ — Pas de session → login.html (normalement géré par checkAuth() en haut)
    window.location.replace('login.html');
  }
});

// ════════════════════════════════════════════════════════════════
// AMÉLIORATIONS v13.28
// ════════════════════════════════════════════════════════════════

// ── Mode sombre ──
function toggleDarkMode() {
  // ✅ v13.33 — Transition douce des couleurs lors du changement de thème
  document.documentElement.classList.add('theme-transitioning');
  setTimeout(() => document.documentElement.classList.remove('theme-transitioning'), 400);

  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'light' : 'dark');
  document.getElementById('btn-dark-mode').textContent = isDark ? '🌙' : '☀️';
  localStorage.setItem('labosaisie_theme', isDark ? 'light' : 'dark');
}
function initTheme() {
  const saved = localStorage.getItem('labosaisie_theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  const btn = document.getElementById('btn-dark-mode');
  if (btn) btn.textContent = saved === 'dark' ? '☀️' : '🌙';
}

// ── Statuts dossier (localStorage) ──
// ── Statuts dossier — stockés en base (patient.statut) + localStorage offline ──
// SQL requis (à exécuter une fois dans Supabase SQL Editor) :
// drop function if exists public.set_dossier_statut(text,bigint,text) cascade;
// create function public.set_dossier_statut(p_token text, p_id bigint, p_statut text)
// returns text language plpgsql security definer set search_path = public as $$
// declare v_uid bigint;
// begin
//   v_uid := public.uid_from_token(p_token);
//   if v_uid is null then return 'unauthorized'; end if;
//   if p_statut not in ('attente','rendu','urgent') then return 'invalid_statut'; end if;
//   update public.labo_resultats
//     set patient = patient || jsonb_build_object('statut', p_statut)
//   where id = p_id;
//   perform public.log_action(v_uid, 'set_statut', p_id, jsonb_build_object('statut', p_statut));
//   return 'ok';
// end; $$;
// grant execute on function public.set_dossier_statut(text,bigint,text) to anon;

const STATUTS_KEY = 'labosaisie_statuts';
function getStatuts() { try { return JSON.parse(localStorage.getItem(STATUTS_KEY)||'{}'); } catch { return {}; } }

// Lit le statut depuis le cache DB (prioritaire) ou localStorage (fallback hors-ligne)
function getStatut(id) {
  const r = (_dbCache || []).find(r => r.id === id);
  let s = (r?.patient?.statut) || getStatuts()[id] || 'attente';
  // ✅ v13.224 — Statuts « Rien saisi » et « En cours » fusionnés en un seul
  //   (« En cours »). Les anciens dossiers marqués « en cours » retombent sur
  //   la valeur canonique 'attente' (seule valeur acceptée côté serveur avec
  //   'rendu'/'urgent'), sans réécriture en base.
  if (s === 'en cours') s = 'attente';
  return s;
}

/**
 * ✅ v13.81 — Écriture LOCALE seule : cache + localStorage, aucun appel
 * serveur, aucun réaffichage. Extraite de setStatut pour les actions
 * groupées, qui persistent tout le lot en une fois : l'ancienne version
 * envoyait un second appel par fiche (mesuré : 966 appels pour 483 fiches)
 * et redessinait tout l'historique à chaque itération.
 */
// ✅ v13.250 — Reflet local de l'heure de livraison (le serveur fait foi au
//   rechargement) : posée au premier passage à « Terminé », effacée sinon.
function _patientAvecStatut(p, statut) {
  const q = { ...(p || {}), statut };
  if (statut === 'rendu') { if ((p || {}).statut !== 'rendu' && !q.rendu_at) q.rendu_at = new Date().toISOString(); }
  else delete q.rendu_at;
  return q;
}
function setStatutLocal(id, statut) {
  const r = (_dbCache || []).find(r => r.id === id);
  if (r) r.patient = _patientAvecStatut(r.patient, statut);
  const s = getStatuts(); s[id] = statut; localStorage.setItem(STATUTS_KEY, JSON.stringify(s));
  if (statut === 'rendu' && r && typeof notifyResultatPret === 'function') notifyResultatPret(r);
  return r;
}

// ✅ v13.270 — Les RPC d'écriture REFUSENT par un code texte, sans erreur
//   (« unauthorized », « forbidden »…). Ne regarder que `error` faisait passer
//   un refus pour un succès : l'écran disait « Payé » ou « Terminé » alors que
//   le serveur n'avait rien écrit. Libellé lisible d'un refus ou d'une erreur.
const _MOTIFS_REFUS = {
  unauthorized: 'session expirée — reconnectez-vous',
  invalid_token: 'session expirée — reconnectez-vous',
  forbidden: 'action non autorisée pour votre compte',
  not_found: 'dossier introuvable sur le serveur',
  invalid_statut: 'statut inconnu du serveur',
  forbidden_annulation: 'annulation réservée à l\'administrateur ou au caissier',
  forbidden_paiement: 'encaissement non autorisé pour votre compte',
  forbidden_encaisse: 'dossier déjà encaissé — seul l\'administrateur peut le modifier',
};
function motifRefusServeur(codeOuErreur) {
  if (codeOuErreur && typeof codeOuErreur === 'object') {
    if (typeof estJourVerrouille === 'function' && estJourVerrouille(codeOuErreur)) return 'journée verrouillée';
    return 'erreur serveur (' + (codeOuErreur.message || 'inconnue') + ')';
  }
  if (codeOuErreur == null || codeOuErreur === '') return 'aucune réponse du serveur';
  return _MOTIFS_REFUS[codeOuErreur] || ('réponse inattendue du serveur : ' + codeOuErreur);
}

// Écrit le statut d'UNE fiche : mise à jour optimiste + persistance async
function setStatut(id, statut) {
  const r0 = (_dbCache || []).find(x => x.id === id);
  const patientAvant = r0 ? r0.patient : undefined;
  const localAvant = getStatuts()[id];
  const r = setStatutLocal(id, statut);
  const envoye = r ? r.patient : undefined;
  // Persistance en base (async, ne bloque pas l'UI)
  if (typeof _sb !== 'undefined' && _sb && TK()) {
    Promise.resolve(_sb.rpc('set_dossier_statut', {p_token: TK(), p_id: id, p_statut: statut}))
      .then(res => (res && !res.error && res.data === 'ok') ? null : motifRefusServeur(res && res.error ? res.error : res && res.data))
      .catch(e => 'connexion perdue (' + ((e && e.message) || e) + ')')
      .then(motif => {
        if (!motif) return;
        // ✅ v13.270 — Refusé : on remet l'état d'avant (sauf si la fiche a
        //   changé entre-temps) au lieu de laisser croire au changement.
        if (r && r.patient === envoye) r.patient = patientAvant;
        const s = getStatuts();
        if (localAvant === undefined) delete s[id]; else s[id] = localAvant;
        localStorage.setItem(STATUTS_KEY, JSON.stringify(s));
        toast('⚠️ Statut non enregistré : ' + motif, 'err');
        if (typeof updateHistoriqueBadge === 'function') updateHistoriqueBadge();
        renderHistory();
      });
  }
  if (typeof updateHistoriqueBadge === 'function') updateHistoriqueBadge();
  renderHistory();
}

// ════════════════════════════════════════════════════════
// ✅ v13.35 — GESTION PAIEMENT CAISSE
// Séparé du statut dossier (rendu/attente/urgent)
// paiement_status : 'non_paye' | 'paye'
// ════════════════════════════════════════════════════════
const PAIEMENT_KEY = 'labosaisie_paiements_v1';

function getPaiements() {
  try { return JSON.parse(localStorage.getItem(PAIEMENT_KEY) || '{}'); } catch { return {}; }
}

function getPaiementStatus(id) {
  // Priorité : cache DB → localStorage
  const r = (_dbCache || []).find(r => r.id === id);
  if (r?.patient?.paiement_status) return r.patient.paiement_status;
  return getPaiements()[id] || 'non_paye';
}

// Renvoie une promesse : true si le serveur a ACCEPTÉ (ou s'il n'y a pas de
// serveur), false sinon — l'appelant n'annonce le succès qu'après.
function setPaiementStatus(id, status, infos) {
  // infos = { montant_demande, montant_recu, monnaie_rendue, agent }
  const r = (_dbCache || []).find(r => r.id === id);
  const patientAvant = r ? r.patient : undefined;
  const localAvant = getPaiements()[id];
  if (r) r.patient = { ...(r.patient || {}), paiement_status: status, paiement_infos: infos || {} };
  const envoye = r ? r.patient : undefined;
  const p = getPaiements();
  p[id] = status;
  localStorage.setItem(PAIEMENT_KEY, JSON.stringify(p));
  const rafraichir = () => {
    updateBandeauPaiement();
    if (typeof renderCaisse === 'function') renderCaisse();
    if (typeof renderHistory === 'function') renderHistory();
  };
  let issue = Promise.resolve(true);
  // Persister dans Supabase via p_patient update
  if (_sb && TK() && r) {
    // ✅ v13.127 — Journée verrouillée : le serveur refuse ; on annule l'effet
    // optimiste local et on prévient, au lieu de laisser croire à un paiement.
    // ✅ v13.141 — Toute AUTRE erreur était avalée : le paiement restait
    // « payé » dans le cache local de CE poste mais absent du serveur. Les
    // autres postes voyaient « non payé » et refusaient d'enregistrer les
    // résultats (valeurs perdues). On prévient désormais explicitement.
    // ✅ v13.270 — Le serveur refuse aussi par un CODE (session expirée, droit
    //   manquant, dossier déjà encaissé…) sans erreur : c'était lu comme un
    //   succès. Seul « ok » vaut accord. En cas d'échec on remet l'état
    //   EXACT d'avant (une annulation refusée laisse le dossier payé ; une
    //   monnaie remise refusée laisse la monnaie « à rendre »).
    issue = Promise.resolve(_sb.rpc('update_dossier_patient', {
      p_token: TK(), p_id: id, p_patient: envoye
    })).then(res => {
      if (res && !res.error && res.data === 'ok') return null;
      if (res && res.error && typeof estJourVerrouille === 'function' && estJourVerrouille(res.error)) return 'verrou';
      return motifRefusServeur(res && res.error ? res.error : res && res.data);
    }, e => 'connexion perdue (' + ((e && e.message) || e) + ')').then(motif => {
      if (!motif) return true;
      if (r.patient === envoye) r.patient = patientAvant;
      const prev = getPaiements();
      if (localAvant === undefined) delete prev[id]; else prev[id] = localAvant;
      localStorage.setItem(PAIEMENT_KEY, JSON.stringify(prev));
      toast(motif === 'verrou' ? '🔒 Journée verrouillée — encaissement impossible'
        : '⚠️ Non enregistré : ' + motif + ' — le dossier est resté comme avant', 'err');
      rafraichir();
      return false;
    });
  }
  rafraichir();
  return issue;
}

function isDossierPaye(id) {
  return getPaiementStatus(id) === 'paye';
}

// ✅ v13.94 — Un résultat non payé ne sort pas du laboratoire.
// La v13.35 empêchait déjà de SAISIR un résultat non encaissé ; rien
// n'empêchait de l'imprimer ou de l'exporter. Le garde est ici, en un seul
// endroit, et non recopié dans chaque bouton : c'est la seule façon de ne
// pas en oublier un au prochain point d'entrée.
// L'administrateur reste libre — c'est lui qui accorde les gratuités et qui
// doit pouvoir sortir un duplicata en cas de litige.
function sortieAutorisee(id) {
  if (typeof isAdmin === 'function' && isAdmin()) return true;
  if (typeof isDossierPaye !== 'function') return true;   // module absent : on ne bloque pas
  if (isDossierPaye(id)) return true;
  toast('🔒 Dossier non encaissé — impression et export bloqués', 'err');
  return false;
}


// Met à jour le bandeau rouge en vue saisie selon le dossier en cours
function updateBandeauPaiement() {
  const bandeau = document.getElementById('bandeau-paiement');
  if (!bandeau) return;
  // Récupérer l'ID du dossier en cours d'édition
  const id = _editingRecordId || null;
  if (!id) { bandeau.classList.remove('visible'); return; }
  const paye = isDossierPaye(id);
  bandeau.classList.toggle('visible', !paye);
  // ✅ v13.36 — Le verrouillage des CHAMPS est délégué à applyExamLocks (source
  // unique de vérité : combine « examen coché » ET « dossier payé »). Ici on ne
  // gère plus que le bandeau rouge et les boutons d'enregistrement. Avant, cette
  // fonction ré-activait TOUS les champs quand payé, écrasant le verrou « examen
  // non coché » posé par applyExamLocks.
  if (typeof applyExamLocks === 'function') applyExamLocks();
  const saisieZone = document.getElementById('view-saisie');
  if (!saisieZone) return;
  saisieZone.querySelectorAll('button[onclick^="saveThenNext"], button[onclick*="saveRecord"], #btn-save-all').forEach(btn => {
    btn.disabled = !paye;
    btn.title = paye ? '' : 'Paiement requis avant la saisie';
  });
}

// ── Modal de paiement ──────────────────────────────────
function ouvrirModalPaiement(id, montantDemande) {
  if (blockIfSpectateur()) return;
  const existing = document.getElementById('modal-paiement');
  if (existing) existing.remove();

  const r = (_dbCache || []).find(r => r.id === id);
  const nom = r?.patient?.nom || 'Patient';
  const demand = montantDemande || r?.montant || 0;

  const modal = document.createElement('div');
  modal.id = 'modal-paiement';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:3000;display:flex;align-items:center;justify-content:center;padding:20px';
  modal.innerHTML = `
    <div style="background:var(--surface);border-radius:16px;padding:28px 24px;max-width:380px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,.3)">
      <div style="font-size:16px;font-weight:800;color:var(--cpmi-deep);margin-bottom:4px">💰 Encaissement</div>
      <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:18px">${esc(nom)} — Dossier #${id}</div>

      <div style="display:flex;flex-direction:column;gap:14px">
        <div>
          <label style="font-size:12px;font-weight:700;color:var(--text-label);display:block;margin-bottom:4px">Montant demandé (FCFA)</label>
          <input type="number" id="pm-demande" value="${demand}" min="0" step="100"
            style="font-size:18px;font-weight:800;color:var(--cpmi-deep);text-align:right"
            oninput="calcMonnaie()">
        </div>
        <div>
          <label style="font-size:12px;font-weight:700;color:var(--text-label);display:block;margin-bottom:4px">Montant reçu (FCFA)</label>
          <!-- ✅ v13.37 — pré-rempli avec le prix normal, modifiable si le patient donne plus -->
          <input type="number" id="pm-recu" value="${demand}" min="0" step="100"
            placeholder="Saisir le montant donné par le patient"
            style="font-size:18px;font-weight:800;text-align:right"
            oninput="calcMonnaie()">
        </div>
        <div id="pm-monnaie-wrap" style="background:var(--success-light);border-radius:10px;padding:12px 16px;display:none">
          <div style="font-size:11px;font-weight:700;color:var(--success);text-transform:uppercase;letter-spacing:.5px">Monnaie à rendre</div>
          <div id="pm-monnaie" style="font-size:26px;font-weight:800;color:var(--success)">0 FCFA</div>
          <!-- ✅ v13.36 — Suivi de la remise de la monnaie -->
          <label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px;font-weight:600;color:var(--text-primary);cursor:pointer">
            <input type="checkbox" id="pm-monnaie-remise" checked style="width:17px;height:17px;cursor:pointer;accent-color:var(--success)">
            Monnaie remise au patient maintenant
          </label>
          <div style="font-size:11px;color:#b45309;margin-top:4px">Décochez si le patient repart sans sa monnaie (il reviendra la chercher).</div>
        </div>
        <div id="pm-insuffisant" style="background:var(--danger-light);border-radius:10px;padding:10px 14px;display:none;color:var(--danger);font-size:13px;font-weight:700">
          ⚠ Montant insuffisant
        </div>
      </div>

      <div style="display:flex;gap:10px;margin-top:22px">
        <button class="btn btn-outline" onclick="fermerModalPaiement()" style="flex:1">Annuler</button>
        <button class="btn btn-primary" id="pm-btn-valider" onclick="validerPaiement(${id})" style="flex:2" disabled>✅ Valider le paiement</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  // ✅ v13.37 — Champ pré-rempli avec le prix : on calcule la monnaie (0 par
  // défaut → bouton actif) et on sélectionne le texte pour le modifier vite.
  const recuEl = document.getElementById('pm-recu');
  if (recuEl) { recuEl.focus(); recuEl.select(); }
  if (typeof calcMonnaie === 'function') calcMonnaie();
}

function fermerModalPaiement() {
  const m = document.getElementById('modal-paiement');
  if (m) m.remove();
}

function calcMonnaie() {
  const demande = parseFloat(document.getElementById('pm-demande')?.value || 0);
  const recu    = parseFloat(document.getElementById('pm-recu')?.value || 0);
  const monnaieWrap = document.getElementById('pm-monnaie-wrap');
  const monnaieEl   = document.getElementById('pm-monnaie');
  const insuffEl    = document.getElementById('pm-insuffisant');
  const btnValider  = document.getElementById('pm-btn-valider');

  // ✅ Un dossier GRATUIT (réduction 100 % → montant 0) est encaissable : reçu = 0
  //   est VALIDE quand le montant demandé est 0. On ne bloque que si le champ est
  //   vide / non numérique (NaN) — pas sur la valeur 0 elle-même.
  if (isNaN(recu)) {
    monnaieWrap.style.display = 'none';
    insuffEl.style.display = 'none';
    if (btnValider) btnValider.disabled = true;
    return;
  }
  const monnaie = recu - demande;
  if (monnaie < 0) {
    monnaieWrap.style.display = 'none';
    insuffEl.style.display = 'block';
    if (btnValider) btnValider.disabled = true;
  } else {
    monnaieWrap.style.display = 'block';
    insuffEl.style.display = 'none';
    if (monnaieEl) monnaieEl.textContent = monnaie.toLocaleString('fr-FR') + ' FCFA';
    if (btnValider) btnValider.disabled = false;
  }
}

function validerPaiement(id) {
  const demande = parseFloat(document.getElementById('pm-demande')?.value || 0);
  const recu    = parseFloat(document.getElementById('pm-recu')?.value || 0);
  const monnaie = recu - demande;
  if (monnaie < 0) return;

  // ✅ v13.36 — Suivi de la remise de la monnaie. Si le patient repart sans sa
  // monnaie (case décochée), le dossier apparaît dans « Monnaie à rendre ».
  const remiseChk = document.getElementById('pm-monnaie-remise');
  const monnaieRemise = monnaie <= 0 ? true : (remiseChk ? remiseChk.checked : true);
  const infos = {
    montant_demande: demande,
    montant_recu: recu,
    monnaie: monnaie,               // montant de la monnaie
    monnaie_rendue: monnaie,        // conservé pour compatibilité (montant)
    monnaie_remise: monnaieRemise,  // la monnaie a-t-elle été physiquement remise ?
    monnaie_remise_le: (monnaie > 0 && monnaieRemise) ? new Date().toISOString() : null,
    monnaie_remise_par: (monnaie > 0 && monnaieRemise) ? (_currentUser?.username || '?') : null,
    agent: _currentUser?.username || '?',
    date: new Date().toISOString()
  };
  const enCours = setPaiementStatus(id, 'paye', infos);
  fermerModalPaiement();
  // Mettre à jour le montant du dossier si différent
  const r = (_dbCache || []).find(r => r.id === id);
  if (r && demande && demande !== r.montant) {
    r.montant = demande;
  }
  // ✅ v13.270 — « Paiement enregistré » seulement une fois le serveur d'accord.
  return enCours.then(ok => {
    if (!ok) return false;
    if (monnaie > 0 && !monnaieRemise) {
      toast('✅ Paiement enregistré — ⚠ Monnaie de ' + monnaie.toLocaleString('fr-FR') + ' FCFA À RENDRE', 'ok');
    } else {
      toast('✅ Paiement enregistré — ' + demande.toLocaleString('fr-FR') + ' FCFA', 'ok');
    }
    return true;
  });
}

function annulerPaiement(id) {
  if (blockIfSpectateur()) return;
  // ✅ v13.228 — Annulation réservée à l'admin / caissier (pas les agents).
  if (typeof peutAnnulerPaiement === 'function' && !peutAnnulerPaiement()) {
    toast('Annulation d\'un paiement réservée à l\'administrateur ou au caissier', 'err'); return;
  }
  if (!confirm('Annuler le paiement de ce dossier ?')) return;
  return setPaiementStatus(id, 'non_paye', {}).then(ok => { if (ok) toast('Paiement annulé', 'err'); return ok; });
}

// ✅ v13.36 — Suivi de la monnaie à rendre
// Retourne le montant de monnaie DUE (non remise) pour un dossier, sinon 0.
// Un dossier n'est « à rendre » que si la case a été explicitement décochée
// (monnaie_remise === false) → les anciens paiements ne sont jamais signalés.
function monnaieDue(id) {
  const r = (_dbCache || []).find(x => x.id === id);
  const info = r?.patient?.paiement_infos || {};
  const montant = Number(info.monnaie != null ? info.monnaie : info.monnaie_rendue) || 0;
  return (montant > 0 && info.monnaie_remise === false) ? montant : 0;
}

async function marquerMonnaieRemise(id) {
  if (blockIfSpectateur()) return;
  const r = (_dbCache || []).find(x => x.id === id);
  if (!r) { toast('Dossier introuvable', 'err'); return; }
  const nom = r.patient?.nom || 'ce patient';
  const due = monnaieDue(id);
  if (!await showConfirmModal({
    icon: '💵', title: 'Monnaie remise ?',
    message: 'Confirmer que la monnaie de ' + due.toLocaleString('fr-FR') + ' FCFA a bien été remise à ' + nom + ' ?',
    confirmText: 'Oui, remise', cancelText: 'Annuler'
  })) return;
  const infos = {
    ...(r.patient?.paiement_infos || {}),
    monnaie_remise: true,
    monnaie_remise_le: new Date().toISOString(),
    monnaie_remise_par: _currentUser?.username || '?'
  };
  // conserve le statut payé, met à jour les infos
  if (await setPaiementStatus(id, 'paye', infos)) toast('✅ Monnaie de ' + due.toLocaleString('fr-FR') + ' FCFA remise à ' + nom, 'ok');
}

// Liste des dossiers dont la monnaie n'a pas encore été remise
function renderCaisseMonnaie() {
  const card  = document.getElementById('caisse-monnaie-card');
  const body  = document.getElementById('caisse-monnaie-body');
  const count = document.getElementById('caisse-monnaie-count');
  if (!card || !body) return;

  const db = getDB() || [];
  const dus = db
    .filter(r => monnaieDue(r.id) > 0)
    .sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0));

  if (!dus.length) { card.style.display = 'none'; return; }
  card.style.display = '';

  const totalDu = dus.reduce((s, r) => s + monnaieDue(r.id), 0);
  if (count) count.textContent = dus.length + ' patient(s) · ' + totalDu.toLocaleString('fr-FR') + ' FCFA';

  const rows = dus.map(r => {
    const p   = r.patient || {};
    const nom = esc(p.nom || '—');
    const dos = esc(p.dossier || r.id);
    const due = monnaieDue(r.id).toLocaleString('fr-FR');
    const info = p.paiement_infos || {};
    const quand = info.date ? new Date(info.date).toLocaleDateString('fr-FR') : '—';
    return `<tr>
      <td style="font-weight:700">${nom}</td>
      <td style="font-size:12px;color:var(--text-muted)">${dos}</td>
      <td style="font-size:12px;color:var(--text-muted)">${quand}</td>
      <td style="font-weight:900;color:#b45309;text-align:right">${due} FCFA</td>
      <td style="text-align:center">
        ${isSpectateur()
          ? '<span style="color:var(--text-muted);font-size:12px">🔒</span>'
          : `<button class="btn btn-primary" style="padding:4px 12px;font-size:12px;background:#16a34a" onclick="marquerMonnaieRemise(${r.id})">✅ Remise</button>`}
      </td>
    </tr>`;
  }).join('');

  body.innerHTML = `
    <div class="table-wrap">
      <table class="result-table" style="width:100%">
        <thead><tr>
          <th>Patient</th><th>N° dossier</th><th>Payé le</th>
          <th style="text-align:right">Monnaie due</th><th style="text-align:center">Action</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

// ✅ v13.35 — Rendre la liste des dossiers à encaisser
function renderCaisseAEncaisser() {
  const body  = document.getElementById('caisse-a-encaisser-body');
  const count = document.getElementById('caisse-encaisser-count');
  if (!body) return;

  const db = getDB() || [];
  // Dossiers non payés, triés du plus récent au plus ancien
  const nonPayes = db
    .filter(r => getPaiementStatus(r.id) === 'non_paye')
    .sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0));

  if (count) count.textContent = nonPayes.length ? nonPayes.length + ' dossier(s) en attente' : '';

  if (!nonPayes.length) {
    body.innerHTML = '<p style="font-size:13px;color:var(--success);text-align:center;padding:16px">✅ Tous les dossiers sont encaissés</p>';
    return;
  }

  const rows = nonPayes.map(r => {
    const p    = r.patient || {};
    const nom  = esc(p.nom || '—');
    const dos  = esc(p.dossier || r.id);
    const date = r.savedAt ? new Date(r.savedAt).toLocaleDateString('fr-FR') : '—';
    const mont = (r.montant || 0).toLocaleString('fr-FR');
    const type = esc(getRecordTypes(r).join(', ') || r.type || '—');
    return `<tr>
      <td style="font-weight:700">${nom}</td>
      <td style="font-size:12px;color:var(--text-muted)">${dos}</td>
      <td style="font-size:12px">${type}</td>
      <td style="font-size:12px;color:var(--text-muted)">${date}</td>
      <td style="font-weight:700;color:var(--cpmi-deep);text-align:right">${mont} FCFA</td>
      <td style="text-align:center">
        ${isSpectateur()
          ? '<span style="color:var(--text-muted);font-size:12px">🔒 lecture seule</span>'
          : `<button class="btn btn-primary" style="padding:4px 12px;font-size:12px" onclick="ouvrirModalPaiement(${r.id}, ${r.montant || 0})">💰 Encaisser</button>`}
      </td>
    </tr>`;
  }).join('');

  body.innerHTML = `
    <div class="table-wrap">
      <table class="result-table" style="width:100%">
        <thead><tr>
          <th>Patient</th><th>N° dossier</th><th>Analyse</th><th>Date</th>
          <th style="text-align:right">Montant</th><th style="text-align:center">Action</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}



async function cycleStatut(id) {
  if (blockIfSpectateur()) return;
  const order = ['attente','rendu','urgent'];
  const cur = order.indexOf(getStatut(id));
  const next = order[(cur < 0 ? 0 : cur + 1) % order.length];
  // ✅ v13.243 — Un clic sur « En cours » ne doit pas finir un dossier incomplet
  //   sans le dire : on nomme les examens qui manquent et on demande.
  if (next === 'rendu' && typeof grilleExamsRestants === 'function') {
    const r = (typeof _dbCache !== 'undefined' ? _dbCache : []).find(x => x.id === id);
    let manquants = [];
    try { manquants = r ? grilleExamsRestants(r).map(k => (GRILLE_EXAMS[k] && GRILLE_EXAMS[k].label) || k) : []; } catch (e) {}
    if (manquants.length && typeof showConfirmModal === 'function') {
      const ok = await showConfirmModal({
        icon: '⚠️', title: 'Dossier incomplet',
        message: 'Pas encore saisi : ' + manquants.join(', ') + '. Marquer quand même « Terminé » ?',
        confirmText: 'Marquer Terminé', cancelText: 'Laisser en cours',
      });
      if (!ok) return;
    }
  }
  setStatut(id, next);
}

function paiementBadge(id) {
  const s = getPaiementStatus(id);
  // ✅ v13.36 — Pastille « monnaie à rendre » si le patient n'a pas repris sa monnaie
  const due = (typeof monnaieDue === 'function') ? monnaieDue(id) : 0;
  const monnaieTag = due > 0
    ? ' <span title="Cliquer pour marquer la monnaie comme remise" style="background:#ffedd5;color:#9a3412;border:1px solid #fdba74;padding:2px 7px;border-radius:20px;font-size:10px;font-weight:700;cursor:pointer" onclick="event.stopPropagation();marquerMonnaieRemise(' + id + ')">💵 Monnaie à rendre : ' + due.toLocaleString('fr-FR') + '</span>'
    : '';
  if (s === 'paye') return '<span style="background:#dcfce7;color:#166534;border:1px solid #86efac;padding:2px 7px;border-radius:20px;font-size:10px;font-weight:700">💵 Payé</span>' + monnaieTag;
  return '<span style="background:#fef9c3;color:#854d0e;border:1px solid #fde047;padding:2px 7px;border-radius:20px;font-size:10px;font-weight:700;cursor:pointer" onclick="event.stopPropagation();ouvrirModalPaiement(' + id + ')">💳 Non payé</span>' + monnaieTag;
}
// ✅ v13.226 — UNE SEULE pastille, qui dit l'AVANCEMENT réel du dossier :
//   ⚪ À faire (rien saisi) · 🟡 En cours (saisie entamée) · 🟢 Terminé (rendu)
//   · 🔴 Urgent (marqueur manuel prioritaire). « Terminé » = dossier rendu
//   (passé automatiquement à l'enregistrement d'un dossier complet, ou marqué
//   à la main). Clic = À faire → Terminé → Urgent (cycle du statut manuel).
function statutBadge(id) {
  const r = (typeof _dbCache !== 'undefined' ? _dbCache : []).find(x => x.id === id);
  const s = getStatut(id);                 // statut manuel : attente / rendu / urgent
  let key, label;
  if (s === 'urgent')      { key = 'urgent'; label = '🔴 Urgent'; }
  else if (s === 'rendu')  { key = 'rendu';  label = '🟢 Terminé'; }
  else {
    // 'attente' : on déduit l'avancement des résultats réellement présents.
    const av = (typeof saisieStatutAuto === 'function') ? saisieStatutAuto(r) : 'pas_commence';
    if (av === 'en_cours') { key = 'encours'; label = '🟡 En cours'; }
    else                   { key = 'afaire';  label = '⚪ À faire'; }
  }
  const cls = { urgent:'badge-urgent', rendu:'badge-rendu', encours:'badge-encours', afaire:'badge-afaire' };
  return `<span class="${cls[key]}" onclick="event.stopPropagation();cycleStatut(${id})" title="Avancement — cliquer pour changer (À faire / Terminé / Urgent)">${label}</span>`;
}

// ✅ v13.210 — Statut de SAISIE, déduit AUTOMATIQUEMENT de l'état du dossier
//   (indépendant du marqueur manuel). Trois états lisibles pour la liste des
//   patients : pas commencé (résultats non saisis), en cours (saisie entamée,
//   pas encore rendue), terminé (résultat disponible / rendu).
function saisieStatutAuto(r) {
  if (!r) return 'pas_commence';
  if (getStatut(r.id) === 'rendu') return 'termine';
  const res = r.resultats || {};
  // _facture_seule / _reception_seule : la fiche existe mais aucun résultat saisi.
  if (res._reception_seule || res._facture_seule) return 'pas_commence';
  return 'en_cours';
}
// ✅ v13.212 — Après un enregistrement, met le dossier « rendu » (Terminé)
//   AUTOMATIQUEMENT si tous les examens demandés sont remplis (complétude lue
//   sur le formulaire encore à l'écran). Évite d'avoir à marquer « rendu » à la
//   main : le statut de saisie devient réellement automatique.
async function _autoStatutApresSave(id) {
  if (id == null) return;
  let complete = false;
  try { const c = (typeof _completionActive === 'function') ? _completionActive() : null; complete = !!(c && c.complete); } catch (e) {}
  if (!complete) return;
  try {
    if (typeof _sb !== 'undefined' && _sb && typeof TK === 'function' && TK()) {
      // ✅ v13.270 — Un refus (code texte) laissait croire « Terminé » sur ce
      //   poste jusqu'au rechargement. Les résultats, eux, sont bien enregistrés.
      let motif = null;
      try {
        const res = await _sb.rpc('set_dossier_statut', { p_token: TK(), p_id: id, p_statut: 'rendu' });
        if (!res || res.error || res.data !== 'ok') motif = motifRefusServeur(res && res.error ? res.error : res && res.data);
      } catch (e) { motif = 'connexion perdue'; }
      if (motif) { toast('Résultats enregistrés, mais dossier non marqué « Terminé » : ' + motif, 'err'); return; }
    }
    // Reflet immédiat dans le cache (le refreshDB appelant le confirmera).
    const r = (typeof _dbCache !== 'undefined' ? _dbCache : []).find(x => x.id === id);
    if (r) r.patient = _patientAvecStatut(r.patient, 'rendu');
    try { const s = getStatuts(); s[id] = 'rendu'; localStorage.setItem(STATUTS_KEY, JSON.stringify(s)); } catch (e) {}
  } catch (e) {}
}

function saisieStatutBadge(r) {
  const conf = {
    pas_commence: ['⚪ Aucun résultat', '#f1f5f9', '#475569', '#cbd5e1'],
    en_cours:     ['🟡 En cours',     '#fef9c3', '#854d0e', '#fde047'],
    termine:      ['🟢 Terminé',      '#dcfce7', '#166534', '#86efac'],
  }[saisieStatutAuto(r)];
  return '<span title="Avancement de la saisie" style="background:' + conf[1] + ';color:' + conf[2]
    + ';border:1px solid ' + conf[3] + ';padding:2px 7px;border-radius:20px;font-size:10px;'
    + 'font-weight:700;white-space:nowrap">' + conf[0] + '</span>';
}

// ── Aperçu rapide au survol ──
// ✅ v13.261 — Sur téléphone, toucher une ligne déclenchait l'aperçu de survol
// (souris émulée) qui restait affiché par-dessus la liste. Le survol est donc
// réservé à la souris ; partout, le bouton ⓘ devant le nom du patient ouvre le
// même aperçu, épinglé sous le bouton (✕, Échap, toucher ailleurs ou défiler
// pour le fermer).
let _previewTimer = null;
let _apercuEpingle = null;                       // id du dossier épinglé par ⓘ
let _apercuOuvertA = 0;
let _dernierToucher = 0;
document.addEventListener('touchstart', () => { _dernierToucher = Date.now(); }, { capture: true, passive: true });
function _survolSouris() {
  if (Date.now() - _dernierToucher < 1500) return false;          // souris émulée après un toucher
  return !(window.matchMedia && window.matchMedia('(hover: none)').matches);
}
function _dossierApercu(recordOrId) {
  // ✅ v13.36 — Accepte un id (nouveau, sûr) ou un objet (compat). L'id est
  // résolu depuis le cache : aucune donnée patient n'est injectée dans le HTML.
  return (typeof recordOrId === 'object' && recordOrId)
    ? recordOrId
    : getDB().find(x => x.id === recordOrId);
}
function _apercuHtml(record) {
  const p = record.patient||{};
  const types = getRecordTypes(record).join(', ');
  const examens = Object.values(record.resultats?._examens_coches||{}).flat().slice(0,5);
  return `
      <div style="font-weight:800;color:var(--cpmi-deep);margin-bottom:6px">${escHTML((p.nom||'').toUpperCase())}</div>
      <div style="color:var(--text-muted);font-size:11px;margin-bottom:4px">📁 ${escHTML(p.dossier||'—')} · ${escHTML(p.date||'—')}</div>
      <div style="font-size:11px;margin-bottom:4px">🔬 ${escHTML(types)}</div>
      ${examens.length?`<div style="font-size:11px;color:var(--text-muted)">${examens.map(e=>escHTML(e)).join('<br>')}</div>`:''}
      <div style="margin-top:6px;font-weight:700;color:var(--success)">${(record.montant||0).toLocaleString('fr-FR')} FCFA</div>`;
}
function showPreview(e, recordOrId) {
  clearTimeout(_previewTimer);
  if (_apercuEpingle !== null || !_survolSouris()) return;
  const record = _dossierApercu(recordOrId);
  if (!record) return;
  _previewTimer = setTimeout(() => {
    const div = document.getElementById('record-preview');
    if (!div) return;
    div.innerHTML = _apercuHtml(record);
    div.style.left = Math.min(e.clientX+12, window.innerWidth-300)+'px';
    div.style.top  = Math.min(e.clientY+12, window.innerHeight-200)+'px';
    div.classList.add('visible');
  }, 400);
}
function hidePreview() {
  clearTimeout(_previewTimer);
  if (_apercuEpingle !== null) return;           // l'aperçu épinglé survit à la sortie de la ligne
  const div = document.getElementById('record-preview');
  if (div) div.classList.remove('visible');
}

/** Bouton ⓘ : ouvre (ou referme) l'aperçu du dossier sous le bouton. */
function ouvrirApercuDossier(e, id) {
  if (e) { e.stopPropagation(); e.preventDefault(); }
  if (_apercuEpingle === id) { fermerApercuDossier(); return; }
  const record = _dossierApercu(id);
  const div = document.getElementById('record-preview');
  if (!record || !div) return;
  clearTimeout(_previewTimer);
  _apercuEpingle = id;
  _apercuOuvertA = Date.now();
  div.innerHTML = '<button type="button" class="apercu-fermer" aria-label="Fermer" onclick="fermerApercuDossier()">✕</button>'
    + _apercuHtml(record);
  div.classList.add('visible', 'epingle');
  const btn = e && e.currentTarget && e.currentTarget.getBoundingClientRect ? e.currentTarget : null;
  const b = btn ? btn.getBoundingClientRect() : { left: 12, top: 80, bottom: 80 };
  const w = div.offsetWidth, h = div.offsetHeight;
  const left = Math.max(8, Math.min(b.left, window.innerWidth - w - 8));
  let top = b.bottom + 6;
  if (top + h > window.innerHeight - 8) top = Math.max(8, b.top - h - 6);      // pas la place dessous : au-dessus
  div.style.left = left + 'px';
  div.style.top = top + 'px';
}
function fermerApercuDossier() {
  if (_apercuEpingle === null) return;
  _apercuEpingle = null;
  const div = document.getElementById('record-preview');
  if (div) div.classList.remove('visible', 'epingle');
}
document.addEventListener('click', e => {
  if (_apercuEpingle === null) return;
  if (e.target.closest && (e.target.closest('#record-preview') || e.target.closest('.hist-info'))) return;
  fermerApercuDossier();
}, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') fermerApercuDossier(); });
// Défilement : l'aperçu ne suivrait pas sa ligne. (Délai de grâce : le navigateur
// peut finir d'amener le bouton à l'écran juste après le toucher.)
window.addEventListener('scroll', () => { if (Date.now() - _apercuOuvertA > 300) fermerApercuDossier(); }, { capture: true, passive: true });

// ── Notification patient déjà vu ce mois ──
function checkPatientExistant() {
  const nom = document.getElementById('p_nom')?.value?.trim().toLowerCase();
  if (!nom || nom.length < 3) return;
  const thisMonth = new Date().toISOString().slice(0,7);
  const existant = getDB().find(r => {
    const n = (r.patient?.nom||'').toLowerCase();
    const d = r.patient?.date || r.savedAt || '';
    return n.includes(nom) && d.startsWith(thisMonth);
  });
  const el = document.getElementById('patient-existant-notif');
  if (!el) return;
  if (existant) {
    const p = existant.patient||{};
    el.innerHTML = `⚠️ <strong>${escHTML((p.nom||'').toUpperCase())}</strong> a déjà un dossier ce mois : <strong>${escHTML(p.dossier||'—')}</strong>
      <button class="btn btn-outline" style="padding:2px 8px;font-size:11px;margin-left:8px" onclick="editRecord(${existant.id})">Voir</button>`;
    el.style.display = 'block';
  } else {
    el.style.display = 'none';
  }
}

// ── Dupliquer un dossier ──
function dupliquerDossier(id) {
  if (blockIfSpectateur()) return;
  const record = getDB().find(r => r.id === id);
  if (!record) return;
  const p = {...record.patient};
  p.date = new Date().toISOString().slice(0,10);
  delete p.dossier;
  newPatient();
  showView('saisie');
  setTimeout(() => {
    // ── Infos patient ──────────────────────────────────────
    ['nom','age','sexe','telephone','medecin','clinique','service'].forEach(k => {
      const el = document.getElementById('p_'+k);
      if (el && p[k]) el.value = p[k];
    });
    const dateEl = document.getElementById('p_date');
    if (dateEl) dateEl.value = p.date;

    // Prescripteur lié
    if (record.prescripteur_id) {
      const sel = document.getElementById('p_prescripteur_id');
      if (sel) { sel.value = record.prescripteur_id; onPrescripteurChange(); }
    }

    // ── Examens cochés + prix ──────────────────────────────
    const restored = restoreFicheFromRecord(record);
    if (restored) {
      // Ouvrir les accordéons des groupes qui ont au moins un examen coché
      const cat = getCatalogueComplet();
      const groupesOuverts = new Set();
      cat.forEach(ex => {
        const chk = document.getElementById(ex.id);
        if (chk && chk.checked) {
          const gid = 'grp_' + (ex.groupe || '').replace(/[^a-z0-9]/gi, '_');
          if (!groupesOuverts.has(gid)) {
            const body = document.getElementById(gid);
            const arrow = document.getElementById(gid + '_arrow');
            if (body && body.style.display === 'none') {
              body.style.display = 'block';
              if (arrow) arrow.style.transform = 'rotate(0deg)';
            }
            groupesOuverts.add(gid);
          }
        }
      });
      toast('✅ Patient + ' + groupesOuverts.size + ' groupe(s) d\'examens restaurés — ajustez si besoin', 'ok');
    } else {
      toast('Patient dupliqué — vérifiez et complétez la fiche', 'ok');
    }
  }, 350);
}

// ── Top examens ──
function renderTopExamens() {
  const counts = {};
  getCalcDB().forEach(r => { // ✅ v13.30 — cohérent avec les autres statistiques (exclut les verrouillées)
    Object.values(r.resultats?._examens_coches||{}).flat()
      .forEach(label => { counts[label] = (counts[label]||0)+1; });
  });
  const sorted = Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,10);
  const el = document.getElementById('top-examens-body');
  if (!el) return;
  if (!sorted.length) { el.innerHTML = '<tr><td colspan="3" style="text-align:center;color:var(--text-muted)">Aucune donnée</td></tr>'; return; }
  el.innerHTML = sorted.map(([label,count],i) =>
    `<tr><td style="padding:6px 8px;font-weight:700;color:var(--text-muted)">${i+1}</td>
     <td style="padding:6px 8px">${escHTML(label)}</td>
     <td style="padding:6px 8px;font-weight:700;color:var(--cpmi-mid)">${count}</td></tr>`
  ).join('');
}

// ✅ v13.44 — Top examens en barres horizontales dans l'onglet Statistiques
// (visible par tous, sur la période filtrée). Compte chaque examen coché
// individuellement, tous types confondus.
function renderTopExamensChart(dbList) {
  const el = document.getElementById('chart-top-examens');
  if (!el) return;
  const counts = {};
  (dbList || []).forEach(r => {
    const coches = r.resultats?._examens_coches || {};
    // Format dossier : { type: [labels] } ; format ancien : [labels]
    const labels = Array.isArray(coches) ? coches : Object.values(coches).flat();
    labels.forEach(label => {
      if (!label) return;
      counts[label] = (counts[label] || 0) + 1;
    });
  });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const sub = document.getElementById('top-examens-sub');

  if (!sorted.length) {
    el.innerHTML = '<div class="stats-empty">Aucun examen sur cette période</div>';
    if (sub) sub.textContent = '';
    return;
  }
  const totalDemandes = Object.values(counts).reduce((a, b) => a + b, 0);
  const nbDistinct = Object.keys(counts).length;
  if (sub) sub.textContent = nbDistinct + ' examens distincts · ' + totalDemandes + ' demandes';

  const max = sorted[0][1];
  // Dégradé du plus demandé (teal foncé) au moins demandé (bleu clair)
  const colorAt = (i, n) => {
    const t = n <= 1 ? 0 : i / (n - 1);
    // interpole entre #0b2545 (navy) et #00b4d8 (teal)
    const lerp = (a, b) => Math.round(a + (b - a) * t);
    const r = lerp(0x0b, 0x00), g = lerp(0x25, 0xb4), b = lerp(0x45, 0xd8);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  };

  el.innerHTML =
    '<div class="bar-chart" style="gap:9px">' +
    sorted.map(([label, count], i) => {
      const pct = Math.round(count / max * 100);
      const medal = i === 0 ? '🥇 ' : i === 1 ? '🥈 ' : i === 2 ? '🥉 ' : '';
      return '<div style="display:flex;align-items:center;gap:10px;font-size:12px">'
        + '<div style="width:26px;text-align:right;font-weight:800;color:var(--text-muted);flex-shrink:0">' + (i + 1) + '</div>'
        + '<div style="flex:1;min-width:0">'
          + '<div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:3px">'
            + '<span style="font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + escHTML(label) + '">' + medal + escHTML(label) + '</span>'
            + '<span style="font-weight:800;color:var(--cpmi-deep);flex-shrink:0;font-variant-numeric:tabular-nums">' + count + '</span>'
          + '</div>'
          + '<div style="height:8px;background:var(--accent-light);border-radius:99px;overflow:hidden">'
            + '<div style="height:100%;width:' + pct + '%;background:' + colorAt(i, sorted.length) + ';border-radius:99px;transition:width .5s ease"></div>'
          + '</div>'
        + '</div>'
      + '</div>';
    }).join('') +
    '</div>';
}

document.addEventListener('DOMContentLoaded', initTheme);

// ============================================================
// VUE PUBLIQUE DE VÉRIFICATION (?share=TOKEN)
// Accessible sans connexion — lit le résultat via share_token
// ============================================================

async function checkShareMode() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('share');
  if (!token) return false;

  // Masquer login et app, afficher l'overlay de vérification
  // ✅ v13.34+ — login-screen est dans login.html, pas ici
  const appEl   = document.getElementById('app-root');
  if (appEl)   appEl.style.display   = 'none';

  const overlay = document.getElementById('share-view');
  if (!overlay) return true;
  overlay.style.display = 'flex';

  if (!initSupabase()) {
    overlay.innerHTML = buildShareCard('⚠ Connexion impossible', '<p>Impossible de contacter la base de données. Vérifiez votre connexion.</p>');
    return true;
  }

  try {
    const { data, error } = await _sb.rpc('get_public_result', { p_share_token: token.trim() });
    // ✅ v13.259 — Serveur injoignable ≠ dossier inexistant : avant, une simple
    //   coupure réseau affichait « Dossier introuvable » pour un dossier valide.
    if (error) {
      overlay.innerHTML = buildShareCard('Vérification impossible pour le moment',
        '<p>Le serveur du laboratoire n\'a pas pu être joint. Vérifiez la connexion internet, puis réessayez.</p>'
        + '<p style="text-align:center;margin-top:14px"><button onclick="location.reload()" '
        + 'style="padding:9px 20px;border:none;border-radius:10px;background:#0b2545;color:#fff;font-weight:700;font-size:14px;cursor:pointer">Réessayer</button></p>');
      return true;
    }
    if (!data || !data.length) {
      overlay.innerHTML = buildShareCard('Dossier introuvable',
        '<p style="color:#b91c1c">Ce lien de vérification ne correspond à aucun dossier en cours (lien incomplet, ou dossier supprimé). Contactez le laboratoire.</p>');
      return true;
    }
    const r = data[0];
    const p = typeof r.patient === 'string' ? JSON.parse(r.patient) : (r.patient || {});
    const dateF = p.date ? new Date(p.date).toLocaleDateString('fr-FR') : '—';
    // ✅ v13.269 — Dossier d'un mois supprimé de la base après archivage : le
    //   serveur n'en garde qu'une trace (n°, nom, date) qui suffit à confirmer
    //   l'authenticité du compte rendu imprimé.
    if (p.archive) {
      const moisF = /^\d{4}-\d{2}$/.test(p.mois || '')
        ? (MOIS_FR[Number(p.mois.slice(5)) - 1] + ' ' + p.mois.slice(0, 4)).toLowerCase() : '';
      overlay.innerHTML = buildShareCard(
        '✅ Compte rendu authentique — CPMI Grand-Bassam',
        `<div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:10px;padding:14px 18px;margin-bottom:14px">
          <div style="font-size:11px;color:#166534;font-weight:700;text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">Informations patient</div>
          <table style="width:100%;font-size:13px;border-collapse:collapse">
            <tr><td style="color:#4b5563;padding:3px 8px 3px 0;white-space:nowrap">N° Dossier</td><td><strong style="font-size:15px;color:#0b2545">${escHTML(p.dossier||'—')}</strong></td></tr>
            <tr><td style="color:#4b5563;padding:3px 8px 3px 0">Patient</td><td><strong style="text-transform:uppercase">${escHTML(p.nom||'—')}</strong></td></tr>
            <tr><td style="color:#4b5563;padding:3px 8px 3px 0">Date</td><td>${escHTML(dateF)}</td></tr>
          </table>
        </div>
        <div style="font-size:12.5px;color:#374151;text-align:center;line-height:1.5">
          Ce compte rendu a bien été émis par le laboratoire. Son détail a été archivé${moisF ? ' (' + escHTML(moisF) + ')' : ''} :
          pour en obtenir une copie, adressez-vous directement au laboratoire.
        </div>`
      );
      return true;
    }
    const types = Array.isArray(r.types) ? r.types.join(' · ') : (r.type || '—');
    overlay.innerHTML = buildShareCard(
      '✅ Résultat vérifié — CPMI Grand-Bassam',
      `<div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:10px;padding:14px 18px;margin-bottom:14px">
        <div style="font-size:11px;color:#166534;font-weight:700;text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">Informations patient</div>
        <table style="width:100%;font-size:13px;border-collapse:collapse">
          <tr><td style="color:#4b5563;padding:3px 8px 3px 0;white-space:nowrap">N° Dossier</td><td><strong style="font-size:15px;color:#0b2545">${escHTML(p.dossier||'—')}</strong></td></tr>
          <tr><td style="color:#4b5563;padding:3px 8px 3px 0">Patient</td><td><strong style="text-transform:uppercase">${escHTML(p.nom||'—')}</strong></td></tr>
          <tr><td style="color:#4b5563;padding:3px 8px 3px 0">Âge / Sexe</td><td>${p.age?escHTML(formatAge(p.age)):'—'} / ${p.sexe==='M'?'Masculin':p.sexe==='F'?'Féminin':'—'}</td></tr>
          <tr><td style="color:#4b5563;padding:3px 8px 3px 0">Date</td><td>${escHTML(dateF)}</td></tr>
          <tr><td style="color:#4b5563;padding:3px 8px 3px 0">Prescripteur</td><td>${escHTML(p.medecin||'—')}</td></tr>
          <tr><td style="color:#4b5563;padding:3px 8px 3px 0">Analyses</td><td><strong>${escHTML(types)}</strong></td></tr>
          <tr><td style="color:#4b5563;padding:3px 8px 3px 0">Saisi par</td><td>${escHTML(r.saisi_par||'—')}</td></tr>
        </table>
      </div>
      <div style="font-size:12px;color:#6b7280;text-align:center;font-style:italic">
        Ce document a été émis par le Laboratoire du CPMI de Grand-Bassam.<br>
        Pour toute question, contactez directement l'établissement.
      </div>`
    );
  } catch(e) {
    overlay.innerHTML = buildShareCard('Erreur', '<p>' + escHTML(e.message) + '</p>');
  }
  return true;
}

function buildShareCard(title, body) {
  return `<div style="background:#fff;border-radius:18px;padding:32px 28px;max-width:480px;width:100%;box-shadow:0 16px 48px rgba(0,0,0,.18);font-family:'Poppins',sans-serif">
    <div style="text-align:center;margin-bottom:18px">
      <div style="width:56px;height:56px;background:linear-gradient(135deg,#0b2545,#0096c7);border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:26px;margin:0 auto 10px">🔬</div>
      <div style="font-size:18px;font-weight:800;color:#0b2545">${escHTML(title)}</div>
      <div style="font-size:11px;color:#9ca3af;margin-top:2px">CPMI · Centre de Protection Mère et Infantile · Grand-Bassam</div>
    </div>
    ${body}
  </div>`;
}

// ════════════════════════════════════════════════════════════════
// ✅ v13.28 — NOUVELLES FONCTIONNALITÉS (features 2 à 10)
// ════════════════════════════════════════════════════════════════

const MOIS_FR = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
function _fmtF(n) { return (Number(n) || 0).toLocaleString('fr-FR'); }
function _recDate(r) { return r?.patient?.date || (r?.savedAt || '').slice(0,10) || ''; }

// ── FEATURE 2 : auto-complétion médecins ──────────────────────────
function refreshMedecinDatalist() {
  const dl = document.getElementById('medecin-datalist');
  if (!dl) return;
  const noms = new Set();
  (getDB() || []).forEach(r => {
    const m = (r.patient?.medecin || '').trim();
    if (m) noms.add(m);
  });
  // ✅ v13.241 — La liste vient de get_prescripteurs (RPC à jeton) : plus de
  //   lecture directe de la table, qui exposait téléphones et taux de ristourne.
  (_prescripteurs || []).forEach(p => { if (p?.nom) noms.add(String(p.nom).trim()); });
  _writeMedecinDatalist(dl, noms);
}
function _writeMedecinDatalist(dl, nomsSet) {
  dl.innerHTML = [...nomsSet].sort((a, b) => a.localeCompare(b, 'fr'))
    .map(n => `<option value="${esc(n)}"></option>`).join('');
}

// ── FEATURE 3 : modèles rapides d'examens ─────────────────────────
const MODELES_EXAMENS = {
  nfs:        { label: 'NFS complète',     mots: ['nfs','numération','hémoglobine','plaquette','leucocyte'] },
  renal:      { label: 'Bilan rénal',      mots: ['créatinine','urée','acide urique','ionogramme'] },
  hepatique:  { label: 'Bilan hépatique',  mots: ['transaminase','alat','asat','bilirubine','phosphatase'] },
  lipidique:  { label: 'Bilan lipidique',  mots: ['cholestérol','triglycéride','hdl','ldl'] },
  infectieux: { label: 'Bilan infectieux', mots: ['crp','vs ','fibrinogène','procalcitonine'] },
  groupe:     { label: 'Groupe sanguin',   mots: ['groupe','rhésus','rai'] },
  ecbu:       { label: 'ECBU',             mots: ['ecbu','examen cytobactériologique','uroculture'] },
  serologie:  { label: 'Sérologie',        mots: ['sérologie','elisa','hiv','vih','hépatite','syphilis'] },
};
function appliquerModele(key) {
  const modele = MODELES_EXAMENS[key];
  if (!modele) return;
  let n = 0;
  const groupesAOuvrir = new Set();
  getCatalogueComplet().forEach(ex => {
    const hay = ((ex.label || '') + ' ' + (ex.groupe || '')).toLowerCase();
    if (modele.mots.some(m => hay.includes(m))) {
      const chk = document.getElementById(ex.id);
      if (chk && !chk.checked) { chk.checked = true; n++; }
      else if (chk) n++;
      if (ex.groupe) groupesAOuvrir.add('grp_' + ex.groupe.replace(/[^a-z0-9]/gi, '_'));
    }
  });
  // Ouvrir les accordéons concernés
  groupesAOuvrir.forEach(gid => {
    const body = document.getElementById(gid);
    const arrow = document.getElementById(gid + '_arrow');
    if (body) { body.style.display = 'block'; if (arrow) arrow.style.transform = 'rotate(0deg)'; }
  });
  calcFicheTotal();
  toast(n + ' examen' + (n > 1 ? 's' : '') + ' coché' + (n > 1 ? 's' : '') + ' (' + modele.label + ')', 'ok');
}
function decocherTousExamens() {
  let n = 0;
  getCatalogueComplet().forEach(ex => {
    const chk = document.getElementById(ex.id);
    if (chk && chk.checked) { chk.checked = false; n++; }
    syncExamRowState(ex.id);
  });
  calcFicheTotal();
  toast(n + ' examen' + (n > 1 ? 's' : '') + ' décoché' + (n > 1 ? 's' : ''), '');
}

// ── FEATURE 4 : valeurs critiques ─────────────────────────────────
const VALEURS_CRITIQUES = {
  'hémoglobine': { min: 7, max: 20, unite: 'g/dL', label: 'Hémoglobine' },
  'plaquettes':  { min: 50000, max: 1000000, unite: '/mm³', label: 'Plaquettes' },
  'leucocytes':  { min: 2000, max: 30000, unite: '/mm³', label: 'Leucocytes' },
  'glycémie':    { min: 0.5, max: 5.0, unite: 'g/L', label: 'Glycémie' },
  'créatinine':  { min: 0, max: 200, unite: 'µmol/L', label: 'Créatinine' },
  'potassium':   { min: 2.5, max: 6.5, unite: 'mmol/L', label: 'Kaliémie' },
  'sodium':      { min: 120, max: 160, unite: 'mmol/L', label: 'Natrémie' },
};
// Reçoit un objet resultats (nom -> {valeur} ou valeur) → renvoie les alertes
function checkValeursCritiques(resultats) {
  const alerts = [];
  if (!resultats || typeof resultats !== 'object') return alerts;
  Object.entries(resultats).forEach(([nom, v]) => {
    if (!nom || nom.startsWith('_')) return;
    const key = nom.toLowerCase().trim();
    for (const [cle, crit] of Object.entries(VALEURS_CRITIQUES)) {
      // ✅ v13.34 — Match précis : le nom doit commencer par la clé ou y être égal
      // (évite que "créatinine" matche "créatinine sérique en µmol/L" faux positif)
      const cLabel = crit.label.toLowerCase();
      const matched = key === cle || key === cLabel
        || key.startsWith(cle + ' ') || key.startsWith(cle + '(')
        || key.startsWith(cLabel + ' ') || key.startsWith(cLabel + '(');
      if (!matched) continue;
      const brut = (typeof v === 'object' && v) ? (v.valeur ?? v.resultat ?? '') : v;
      const num = parseFloat(String(brut).replace(',', '.'));
      if (!isNaN(num) && (num < crit.min || num > crit.max)) {
        alerts.push({ label: crit.label, valeur: num, unite: crit.unite, min: crit.min, max: crit.max,
          sens: num < crit.min ? 'bas' : 'élevé' });
      }
      break;
    }
  });
  return alerts;
}
function hasCriticalValues(record) {
  if (!record) return false;
  // ✅ v13.34 — Ne pas utiliser has_critical résiduel : recalculer en direct
  // (évite les faux positifs après correction d'une valeur)
  if (record.resultats) {
    if (checkValeursCritiques(record.resultats).length) return true;
    for (const t of (record.resultats._types || [])) {
      if (checkValeursCritiques(record.resultats[t]).length) return true;
    }
  }
  return false;
}
// Vérification en direct pendant la saisie (non bloquante)
function checkCriticalLive() {
  const box = document.getElementById('critical-alert-box');
  if (!box) return;
  const alerts = [];
  document.querySelectorAll('#zone-saisie input[inputmode="decimal"]').forEach(inp => {
    const num = parseFloat((inp.value || '').replace(',', '.'));
    if (isNaN(num)) return;
    const label = (inp.closest('tr')?.cells?.[0]?.textContent || '').toLowerCase().trim();
    if (!label) return;
    for (const [cle, crit] of Object.entries(VALEURS_CRITIQUES)) {
      const cLabel = crit.label.toLowerCase();
      const matched = label === cle || label === cLabel
        || label.startsWith(cle + ' ') || label.startsWith(cle + '(')
        || label.startsWith(cLabel + ' ') || label.startsWith(cLabel + '(');
      if (!matched) continue;
      if (num < crit.min || num > crit.max) {
        alerts.push({ label: crit.label, valeur: num, unite: crit.unite, sens: num < crit.min ? 'bas' : 'élevé' });
      }
      break;
    }
  });
  if (alerts.length) {
    box.innerHTML = '🔴 <strong>VALEUR' + (alerts.length > 1 ? 'S' : '') + ' CRITIQUE' + (alerts.length > 1 ? 'S' : '') + ' détectée' + (alerts.length > 1 ? 's' : '') + ' :</strong> '
      + alerts.map(a => `${esc(a.label)} = ${a.valeur} ${esc(a.unite)} (${a.sens})`).join(' · ');
    box.style.display = 'block';
  } else {
    box.style.display = 'none';
    box.innerHTML = '';
  }
}
// Écoute déléguée : toute saisie numérique dans la zone de saisie déclenche le contrôle
document.addEventListener('input', e => {
  if (e.target && e.target.matches && e.target.matches('#zone-saisie input[inputmode="decimal"]')) checkCriticalLive();
});

// ── FEATURE 10 : notifications + badge de navigation ──────────────
async function requestNotifPermission() {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch (e) {}
  }
}
function notifyResultatPret(record) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const p = record?.patient || {};
  const icon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#0b2545"/><text x="32" y="42" font-size="32" text-anchor="middle" fill="#fff">✓</text></svg>');
  try {
    new Notification('✅ Résultat prêt — CPMI Grand-Bassam', {
      body: `${p.nom || 'Patient'} — Dossier ${p.dossier || '—'}`,
      icon, tag: 'resultat-' + record.id,
    });
  } catch (e) { /* navigateurs restreignant les notifications hors contexte HTTPS */ }
}
function updateHistoriqueBadge() {
  const badge = document.getElementById('hist-badge');
  if (!badge) return;
  const n = (getDB() || []).filter(r => getStatut(r.id) === 'attente').length;
  if (n > 0) { badge.textContent = n; badge.style.display = ''; }
  else { badge.style.display = 'none'; }
}

// ── FEATURE 9 : rafraîchissement automatique du jeton ─────────────
let _tokenRefreshInterval = null;
function setToken(newToken) {
  if (!newToken || !_currentUser) return;
  _currentUser.token = newToken;
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(_currentUser)); } catch (e) {}
}
function startTokenRefresh() {
  clearInterval(_tokenRefreshInterval);
  _tokenRefreshInterval = setInterval(async () => {
    if (!TK()) return;
    try {
      const { data, error } = await _sb.rpc('refresh_token', { p_token: TK() });
      // ✅ v13.236 — Une ERREUR (réseau, serveur) ne déconnecte plus : on réessaie
      //   au tour suivant. Avant, la fonction serveur était en panne (« token
      //   ambiguous ») et chaque tentative, toutes les 20 min, déconnectait l'agent.
      //   Seul un refus explicite du serveur (session inconnue/expirée) déconnecte.
      if (error) { console.warn('[LaboSaisie] refresh_token:', error.message || error); return; }
      const tok = Array.isArray(data) ? (data[0] && data[0].token) : (data && data.token);
      if (!tok) {
        clearInterval(_tokenRefreshInterval);
        toast('⏱ Session expirée — reconnexion requise', 'error');
        setTimeout(() => { doLogout(); }, 2000);
        return;
      }
      setToken(tok);
    } catch (e) { console.warn('[LaboSaisie] refresh_token:', e); }
  }, 20 * 60 * 1000); // toutes les 20 minutes
}
function stopTokenRefresh() {
  clearInterval(_tokenRefreshInterval);
  _tokenRefreshInterval = null;
}

// ── FEATURE 8 : changement de mot de passe à la première connexion ─
async function checkFirstLogin() {
  if (!_sb || !TK()) return;
  try {
    const { data, error } = await _sb.rpc('check_first_login', { p_token: TK() });
    if (error) return;
    const first = Array.isArray(data) ? data[0]?.first_login : data?.first_login;
    if (first === true) {
      const modal = document.getElementById('first-login-modal');
      if (modal) modal.style.display = 'flex';
    }
  } catch (e) { /* RPC absente → ignorer */ }
}
async function submitFirstLoginPassword() {
  const oldEl = document.getElementById('fl_old');
  const newEl = document.getElementById('fl_new');
  const confEl = document.getElementById('fl_confirm');
  const errEl = document.getElementById('fl-error');
  errEl.textContent = '';
  const oldPwd = oldEl.value, newPwd = newEl.value, conf = confEl.value;
  if (newPwd.length < 8) { errEl.textContent = 'Le mot de passe doit contenir au moins 8 caractères.'; return; }
  if (!/\d/.test(newPwd)) { errEl.textContent = 'Le mot de passe doit contenir au moins 1 chiffre.'; return; }
  if (newPwd !== conf) { errEl.textContent = 'Les deux mots de passe ne correspondent pas.'; return; }
  try {
    const { data, error } = await _sb.rpc('change_password', { p_token: TK(), p_old_password: oldPwd, p_new_password: newPwd });
    const ok = !error && (data === true || data?.success === true || (Array.isArray(data) ? data[0]?.success : false) || data === 'ok');
    if (error || !ok) { errEl.textContent = (error?.message) || 'Ancien mot de passe incorrect.'; return; }
    document.getElementById('first-login-modal').style.display = 'none';
    oldEl.value = newEl.value = confEl.value = '';
    toast('Mot de passe modifié ✓', 'ok');
  } catch (e) { errEl.textContent = 'Erreur : ' + (e.message || 'inconnue'); }
}

// ── v13.174 — Changement de mot de passe VOLONTAIRE (tous les rôles) ─
// Chaque agent peut changer son propre mot de passe à tout moment (et pas
// seulement à la première connexion). Réutilise la fonction sécurisée
// change_password déjà existante (vérifie l'ancien mot de passe côté serveur).
function ouvrirChangerMdp() {
  ['cp_old', 'cp_new', 'cp_confirm'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  const err = document.getElementById('cp-error'); if (err) err.textContent = '';
  const modal = document.getElementById('change-pwd-modal');
  if (modal) { modal.style.display = 'flex'; const f = document.getElementById('cp_old'); if (f) setTimeout(() => f.focus(), 50); }
}
function fermerChangerMdp() {
  const modal = document.getElementById('change-pwd-modal');
  if (modal) modal.style.display = 'none';
}
async function submitChangerMdp() {
  const oldEl = document.getElementById('cp_old');
  const newEl = document.getElementById('cp_new');
  const confEl = document.getElementById('cp_confirm');
  const errEl = document.getElementById('cp-error');
  if (!oldEl || !newEl || !confEl || !errEl) return;
  errEl.textContent = '';
  const oldPwd = oldEl.value, newPwd = newEl.value, conf = confEl.value;
  if (!oldPwd) { errEl.textContent = 'Saisissez votre mot de passe actuel.'; return; }
  if (newPwd.length < 8) { errEl.textContent = 'Le nouveau mot de passe doit contenir au moins 8 caractères.'; return; }
  if (!/\d/.test(newPwd)) { errEl.textContent = 'Le nouveau mot de passe doit contenir au moins 1 chiffre.'; return; }
  if (newPwd !== conf) { errEl.textContent = 'Les deux mots de passe ne correspondent pas.'; return; }
  if (newPwd === oldPwd) { errEl.textContent = 'Le nouveau mot de passe doit être différent de l\'ancien.'; return; }
  const btn = document.getElementById('cp-submit'); if (btn) btn.disabled = true;
  try {
    const { data, error } = await _sb.rpc('change_password', { p_token: TK(), p_old_password: oldPwd, p_new_password: newPwd });
    const ok = !error && (data === true || data?.success === true || (Array.isArray(data) ? data[0]?.success : false) || data === 'ok');
    if (error || !ok) { errEl.textContent = (error?.message) || 'Mot de passe actuel incorrect.'; return; }
    fermerChangerMdp();
    toast('Mot de passe modifié ✓', 'ok');
  } catch (e) {
    errEl.textContent = 'Erreur : ' + (e.message || 'inconnue');
  } finally { if (btn) btn.disabled = false; }
}

// ── FEATURE 5 : tableau de bord Caisse ────────────────────────────
// ✅ v13.108 — Défaut aligné sur les autres vues (« ce mois ») : la période
// est désormais commune à l'Historique, la Caisse et les Statistiques.
let _caissePeriode = 'jour';
let _caisseChart = null;
// ✅ v13.73 — décalage temporel de la Caisse (voir js/periode-nav.js)
let _caisseDecalage = 0;

function setCaissePeriode(p, garderDecalage) {
  // ✅ v13.108 — Période commune aux trois vues. Pour une plage libre, on lit
  // les champs de dates de la Caisse et on les propage aux autres onglets.
  if (p === 'custom') {
    const from = document.getElementById('caisse-date-from')?.value || '';
    const to   = document.getElementById('caisse-date-to')?.value   || '';
    appliquerPeriodePartout('custom', 0, from, to);
  } else {
    const dec = garderDecalage ? _caisseDecalage : 0;
    appliquerPeriodePartout(p, dec);
  }
  renderCaisse();
}

function decalerCaisse(pas) {
  if (!['jour','semaine','mois'].includes(_caissePeriode)) return;
  if (_caisseDecalage + pas > 0) return;      // pas de futur
  _caisseDecalage += pas;
  setCaissePeriode(_caissePeriode, true);
}

function retourCaisseCourante() {
  _caisseDecalage = 0;
  setCaissePeriode(_caissePeriode, true);
}

function allerAuMoisCaisse() {
  const d = decalageDepuisSelecteurs('caisse');
  if (d === null) { majBandeauPeriode('caisse', _caissePeriode, _caisseDecalage); return; }
  _caissePeriode = 'mois';
  _caisseDecalage = d;
  setCaissePeriode('mois', true);
}

function getCaisseRange() {
  if (_caissePeriode === 'custom') {
    return {
      from: document.getElementById('caisse-date-from')?.value || '',
      to:   document.getElementById('caisse-date-to')?.value || '',
    };
  }
  // ✅ v13.108 — La Caisse peut désormais recevoir « tout » (période commune) :
  // aucune borne de date, on montre l'ensemble.
  if (_caissePeriode === 'tout') return { from: '', to: '' };
  // ✅ v13.271 — Journée de service (8 h → 8 h), comme le registre et la clôture.
  return plagePeriodeService(_caissePeriode || 'mois', _caisseDecalage);
}
// ✅ v13.210 — Déplace l'unique carte « Registre du jour » dans la vue caisse
// active (complète ou simplifiée) pour que tous les agents y aient accès, sans
// dupliquer d'identifiant. order:7 la place en bas via le flex de chaque vue.
function _placerCarteRegistre(viewId) {
  const carte = document.getElementById('registre-card');
  const cible = document.getElementById(viewId);
  if (!carte || !cible) return;
  if (carte.parentElement !== cible) cible.appendChild(carte);
  carte.style.display = '';
  carte.style.order = '7';
}

async function renderCaisse() {
  await refreshDB();
  updateVerrouilleeBtn(); // ✅ v13.32 — bouton admin fiches verrouillées
  // ✅ v13.210 — La caissière a une vue MINIMALE : pas d'analyse ni de ristournes.
  //   (L'admin et l'agent qui tient la caisse gardent la vue complète.)
  try {
    // ✅ v13.245 — Le responsable garde la caisse complète (ristournes et
    //   analyse par période comprises) ; seule la caissière a la vue minimale.
    const _minimal = (typeof isCaissier === 'function' && isCaissier())
                  && !(typeof isAdmin === 'function' && isAdmin());
    document.body.classList.toggle('caisse-min', _minimal);
  } catch (e) {}
  // ✅ v13.33 — Brancher selon le rôle : agent → vue simplifiée, admin/caissier → caisse complète
  // ✅ v13.122 — Sauf si l'agent fait la caisse (aucun caissier) → caisse complète.
  if (!isAdmin() && !isCaissier() && !isSpectateur() && !(typeof tientLaCaisse === 'function' && tientLaCaisse())) {
    // La clôture est un document de caisse : elle n'a rien à faire dans la
    // vue simplifiée d'un agent, qui ne tient pas le tiroir.
    const carte = document.getElementById('cloture-card');
    if (carte) carte.style.display = 'none';
    // ✅ v13.210 — Le registre du jour est désormais ouvert à TOUS les agents.
    // La carte registre vit dans #view-caisse (masquée pour l'agent) ; on la
    // déplace dans la vue simplifiée pour que l'agent y accède (aperçu +
    // impression). Une seule carte existe : pas de doublon d'identifiant.
    _placerCarteRegistre('view-caisse-user');
    if (typeof renderRegistre === 'function') renderRegistre();
    renderUserCaisse(); return;
  }
  // ✅ v13.84 — Aperçu de la clôture du jour, recalculé à chaque ouverture.
  if (typeof renderCloture === 'function') renderCloture();
  // ✅ v13.210 — Caisse complète : la carte registre revient à sa place d'origine.
  _placerCarteRegistre('view-caisse');
  // ✅ v13.169 — Aperçu du registre du jour (document clinique).
  if (typeof renderRegistre === 'function') renderRegistre();
  const db = getCalcDB(); // exclut les fiches verrouillées selon le choix admin
  const { from, to } = getCaisseRange();
  // ✅ v13.271 — Par journée de service : le point du jour = le registre du jour.
  const rows = filtrerParJourService(db, from, to);
  const labelEl = document.getElementById('caisse-periode-label');
  if (labelEl) labelEl.textContent = (from || '…') + ' → ' + (to || '…');

  // ✅ v13.241 — « Total encaissé » = dossiers PAYÉS (comptait tout le facturé) ;
  //   « en attente de paiement » = non payés (comptait les résultats non rendus).
  const _paye = r => getPaiementStatus(r.id) === 'paye';
  const total = rows.filter(_paye).reduce((s, r) => s + (r.montant || 0), 0);
  const nb = rows.length;
  const moy = nb ? Math.round(rows.reduce((s, r) => s + (r.montant || 0), 0) / nb) : 0;
  const attente = rows.filter(r => !_paye(r) && (Number(r.montant) || 0) > 0).length;
  // ✅ v13.33 — Compte-à-rebours animé sur les KPI
  animateCount(document.getElementById('caisse-kpi-total'),   total,   700, true);
  animateCount(document.getElementById('caisse-kpi-nb'),      nb,      500, false);
  animateCount(document.getElementById('caisse-kpi-moy'),     moy,     600, true);
  animateCount(document.getElementById('caisse-kpi-attente'), attente, 400, false);
  renderCaisseAEncaisser(); // ✅ v13.35
  renderCaisseMonnaie();    // ✅ v13.36 — monnaie à rendre

  // Recettes par jour
  const parJour = {};
  rows.forEach(r => { const d = jourServiceDossier(r); if (d) parJour[d] = (parJour[d] || 0) + (r.montant || 0); });
  const jours = Object.keys(parJour).sort();
  const canvas = document.getElementById('caisse-chart-jour');
  avecGraphiques(() => {
  if (_caisseChart) { try { _caisseChart.destroy(); } catch (e) {} _caisseChart = null; }
  if (canvas && canvas.isConnected) {
    _caisseChart = new Chart(canvas, {
      type: 'bar',
      data: { labels: jours.map(j => j.slice(5)), datasets: [{ label: 'FCFA', data: jours.map(j => parJour[j]), backgroundColor: 'rgba(21,128,61,.75)', borderColor: '#15803d', borderWidth: 1, borderRadius: 4 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ' ' + _fmtF(c.raw) + ' FCFA' } } }, scales: { y: { beginAtZero: true, ticks: { font: { size: 10 }, callback: v => v >= 1000 ? (v / 1000).toFixed(0) + 'k' : v } }, x: { ticks: { font: { size: 10 } } } } }
    });
  }
  });

  // Répartition par type
  const byType = {};
  TYPES_ANALYSES.forEach(t => byType[t] = { nb: 0, total: 0 });
  rows.forEach(r => {
    const types = isDossierRecord(r) ? (r.resultats?._types || []) : [r.type];
    const montants = r.resultats?._montants || null;
    types.forEach(t => {
      if (!byType[t]) byType[t] = { nb: 0, total: 0 };
      byType[t].nb++;
      byType[t].total += montants ? (Number(montants[t]) || 0) : (types.length === 1 ? (r.montant || 0) : 0);
    });
  });
  const tbodyT = document.getElementById('caisse-type-body');
  if (tbodyT) {
    const entries = Object.entries(byType).filter(([, v]) => v.nb > 0).sort((a, b) => b[1].total - a[1].total);
    tbodyT.innerHTML = entries.length ? entries.map(([t, v]) =>
      `<tr><td>${esc(t)}</td><td style="text-align:center">${v.nb}</td><td style="text-align:right">${_fmtF(v.total)}</td><td style="text-align:right">${total ? Math.round(v.total / total * 100) : 0}%</td></tr>`
    ).join('') : '<tr><td colspan="4" style="text-align:center;color:var(--text-muted)">Aucune donnée</td></tr>';
  }

  // Top 5 prescripteurs
  const byPresc = {};
  rows.forEach(r => {
    const pid = r.prescripteur_id;
    const nom = (_prescripteurs.find(p => Number(p.id) === Number(pid))?.nom) || r.patient?.medecin || 'Inconnu';
    if (!byPresc[nom]) byPresc[nom] = { nb: 0, total: 0 };
    byPresc[nom].nb++;
    byPresc[nom].total += (r.montant || 0);
  });
  const topPresc = Object.entries(byPresc).sort((a, b) => b[1].nb - a[1].nb).slice(0, 5);
  const tbodyP = document.getElementById('caisse-top-presc-body');
  if (tbodyP) {
    tbodyP.innerHTML = topPresc.length ? topPresc.map(([nom, v], i) =>
      `<tr><td>${i + 1}</td><td>${esc(nom)}</td><td style="text-align:center">${v.nb}</td><td style="text-align:right">${_fmtF(v.total)}</td></tr>`
    ).join('') : '<tr><td colspan="4" style="text-align:center;color:var(--text-muted)">Aucune donnée</td></tr>';
  }

  populateMoisAnneeSelectors();
  renderRistournesMois();
}

// ── FEATURE 7 (v13.33) : Vue Caisse simplifiée pour utilisateurs non-admin ──────────
let _uCaissePeriode = 'jour';
let _uCaisseChart   = null;

// ✅ v13.73 — décalage temporel de la caisse personnelle
let _uCaisseDecalage = 0;

function setUCaissePeriode(p, garderDecalage) {
  if (!garderDecalage) _uCaisseDecalage = 0;
  _uCaissePeriode = p;
  ['jour','semaine','mois'].forEach(k => {
    const b = document.getElementById('ucaisse-btn-' + k);
    if (b) b.classList.toggle('active', k === p);
  });
  if (p !== 'custom') synchroniserChampsDate('ucaisse', p, _uCaisseDecalage);
  majBandeauPeriode('ucaisse', _uCaissePeriode, _uCaisseDecalage);
  renderUserCaisse();
}

function decalerUCaisse(pas) {
  if (!['jour','semaine','mois'].includes(_uCaissePeriode)) return;
  if (_uCaisseDecalage + pas > 0) return;
  _uCaisseDecalage += pas;
  setUCaissePeriode(_uCaissePeriode, true);
}

function retourUCaisseCourante() {
  _uCaisseDecalage = 0;
  setUCaissePeriode(_uCaissePeriode, true);
}

function allerAuMoisUCaisse() {
  const d = decalageDepuisSelecteurs('ucaisse');
  if (d === null) { majBandeauPeriode('ucaisse', _uCaissePeriode, _uCaisseDecalage); return; }
  _uCaissePeriode = 'mois';
  _uCaisseDecalage = d;
  setUCaissePeriode('mois', true);
}

function getUCaisseRange() {
  if (_uCaissePeriode === 'custom') {
    return {
      from: document.getElementById('ucaisse-date-from')?.value || '',
      to:   document.getElementById('ucaisse-date-to')?.value || '',
    };
  }
  return plagePeriodeService(_uCaissePeriode || 'jour', _uCaisseDecalage);
}

function populateUCaisseMoisAnnee() {
  const now  = new Date();
  const y    = now.getFullYear();
  const annees = [y, y - 1, y - 2];
  const mEl = document.getElementById('ucaisse-rist-mois');
  const aEl = document.getElementById('ucaisse-rist-annee');
  if (mEl && !mEl.dataset.filled) {
    mEl.innerHTML = MOIS_FR.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
    mEl.value = now.getMonth() + 1;
    mEl.dataset.filled = '1';
  }
  if (aEl && !aEl.dataset.filled) {
    aEl.innerHTML = annees.map(a => `<option value="${a}">${a}</option>`).join('');
    aEl.value = y;
    aEl.dataset.filled = '1';
  }
}

function renderUCaisseRistournes() {
  majLibelleSelecteursMois('ucaisse-rist-mois', 'ucaisse-rist-annee');
  const el = document.getElementById('ucaisse-rist-table');
  if (!el) return;
  const mois  = parseInt(document.getElementById('ucaisse-rist-mois')?.value  || (new Date().getMonth() + 1));
  const annee = parseInt(document.getElementById('ucaisse-rist-annee')?.value || new Date().getFullYear());
  // Réutiliser computeRistournesData qui filtre déjà par getCalcDB() (qui filtre par uid)
  const rows = computeRistournesData(mois, annee);
  if (!rows.length) {
    el.innerHTML = `<p style="font-size:12px;color:var(--text-muted)">Aucune ristourne pour ${MOIS_FR[mois - 1]} ${annee}.</p>`;
    return;
  }
  const totalRist = rows.reduce((s, r) => s + r.ristourne, 0);
  el.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:12px">
    <thead><tr style="background:var(--accent-light)">
      <th style="padding:5px 8px;text-align:left">Prescripteur</th>
      <th style="padding:5px 8px;text-align:center">Dossiers</th>
      <th style="padding:5px 8px;text-align:right">Montant</th>
      <th style="padding:5px 8px;text-align:right">Taux</th>
      <th style="padding:5px 8px;text-align:right">Ristourne</th>
    </tr></thead>
    <tbody>${rows.map(d => `<tr>
      <td style="padding:5px 8px">${esc(d.presc.nom)}</td>
      <td style="padding:5px 8px;text-align:center">${d.nbExtraBPN}</td>
      <td style="padding:5px 8px;text-align:right">${_fmtF(d.montantBrut)}</td>
      <td style="padding:5px 8px;text-align:right">${d.taux}%</td>
      <td style="padding:5px 8px;text-align:right;font-weight:600;color:var(--success)">${_fmtF(d.ristourne)}</td>
    </tr>`).join('')}</tbody>
    <tfoot><tr style="border-top:2px solid var(--border)">
      <td colspan="4" style="padding:6px 8px;font-weight:700;font-size:12.5px">Total ristournes</td>
      <td style="padding:6px 8px;text-align:right;font-weight:700;color:var(--success);font-size:13px">${_fmtF(totalRist)}</td>
    </tr></tfoot>
  </table>`;
}

function renderUserCaisse() {
  const db = getCalcDB(); // filtre par uid automatiquement pour non-admin
  const { from, to } = getUCaisseRange();
  const rows = filtrerParJourService(db, from, to);

  // Libellé période
  const labelEl = document.getElementById('ucaisse-periode-label');
  if (labelEl) labelEl.textContent = (from || '…') + ' → ' + (to || '…');

  // KPI avec compte-à-rebours animé ✅ v13.33
  const _paye   = r => getPaiementStatus(r.id) === 'paye';
  const total   = rows.filter(_paye).reduce((s, r) => s + (r.montant || 0), 0);
  const nb      = rows.length;
  const moy     = nb ? Math.round(rows.reduce((s, r) => s + (r.montant || 0), 0) / nb) : 0;
  const attente = rows.filter(r => !_paye(r) && (Number(r.montant) || 0) > 0).length;
  animateCount(document.getElementById('ucaisse-kpi-total'),   total,   700, true);
  animateCount(document.getElementById('ucaisse-kpi-nb'),      nb,      500, false);
  animateCount(document.getElementById('ucaisse-kpi-moy'),     moy,     600, true);
  animateCount(document.getElementById('ucaisse-kpi-attente'), attente, 400, false);

  // Graphique recettes par jour
  const parJour = {};
  rows.forEach(r => { const d = jourServiceDossier(r); if (d) parJour[d] = (parJour[d] || 0) + (r.montant || 0); });
  const jours = Object.keys(parJour).sort();
  const canvas = document.getElementById('ucaisse-chart-jour');
  avecGraphiques(() => {
  if (_uCaisseChart) { try { _uCaisseChart.destroy(); } catch (e) {} _uCaisseChart = null; }
  if (canvas && canvas.isConnected) {
    _uCaisseChart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: jours.map(j => j.slice(5)),
        datasets: [{ label: 'FCFA', data: jours.map(j => parJour[j]), backgroundColor: 'rgba(21,128,61,.75)', borderColor: '#15803d', borderWidth: 1, borderRadius: 4 }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ' ' + _fmtF(c.raw) + ' FCFA' } } },
        scales: {
          y: { beginAtZero: true, ticks: { font: { size: 10 }, callback: v => v >= 1000 ? (v / 1000).toFixed(0) + 'k' : v } },
          x: { ticks: { font: { size: 10 } } }
        }
      }
    });
  }
  });

  // Répartition par type d'examen
  const byType = {};
  TYPES_ANALYSES.forEach(t => byType[t] = { nb: 0, total: 0 });
  rows.forEach(r => {
    const types = isDossierRecord(r) ? (r.resultats?._types || []) : [r.type];
    const montants = r.resultats?._montants || null;
    types.forEach(t => {
      if (!byType[t]) byType[t] = { nb: 0, total: 0 };
      byType[t].nb++;
      byType[t].total += montants ? (Number(montants[t]) || 0) : (types.length === 1 ? (r.montant || 0) : 0);
    });
  });
  const tbodyT = document.getElementById('ucaisse-type-body');
  if (tbodyT) {
    const entries = Object.entries(byType).filter(([, v]) => v.nb > 0).sort((a, b) => b[1].total - a[1].total);
    tbodyT.innerHTML = entries.length
      ? entries.map(([t, v]) => `<tr>
          <td>${esc(t)}</td>
          <td style="text-align:center">${v.nb}</td>
          <td style="text-align:right">${_fmtF(v.total)}</td>
          <td style="text-align:right">${total ? Math.round(v.total / total * 100) : 0}%</td>
        </tr>`).join('')
      : '<tr><td colspan="4" style="text-align:center;color:var(--text-muted)">Aucune donnée</td></tr>';
  }

  // Ristournes
  populateUCaisseMoisAnnee();
  renderUCaisseRistournes();
}

// ── FEATURE 6 : ristournes mensuelles + export PDF/Excel ──────────
const RISTOURNE_TAUX_KEY = 'ristourne_taux_override';
function getRistourneOverrides() { try { return JSON.parse(localStorage.getItem(RISTOURNE_TAUX_KEY) || '{}'); } catch (e) { return {}; } }
function tauxFor(presc) {
  // ✅ v13.29 — priorité à la valeur en base (_prescripteurs déjà chargé depuis DB)
  // Le localStorage n'est plus la source de vérité ; on l'ignore si la base est disponible.
  if (_prescripteurs.length) return Number(presc.taux_ristourne) || 0;
  const ov = getRistourneOverrides(); // fallback hors-ligne uniquement
  if (ov[presc.id] !== undefined) return Number(ov[presc.id]) || 0;
  return Number(presc.taux_ristourne) || 0;
}
function populateMoisAnneeSelectors() {
  // ✅ v13.74 — après remplissage, synchroniser les libellés des flèches.
  setTimeout(() => {
    majLibelleSelecteursMois('rist-mois', 'rist-annee');
    majLibelleSelecteursMois('rapport-mois', 'rapport-annee');
  }, 0);
  const now = new Date();
  const y = now.getFullYear();
  const annees = [y, y - 1, y - 2];
  [['rist-mois', 'rist-annee'], ['rapport-mois', 'rapport-annee']].forEach(([mId, aId]) => {
    const mEl = document.getElementById(mId), aEl = document.getElementById(aId);
    if (mEl && !mEl.dataset.filled) { mEl.innerHTML = MOIS_FR.map((m, i) => `<option value="${i + 1}">${m}</option>`).join(''); mEl.value = now.getMonth() + 1; mEl.dataset.filled = '1'; }
    if (aEl && !aEl.dataset.filled) { aEl.innerHTML = annees.map(a => `<option value="${a}">${a}</option>`).join(''); aEl.value = y; aEl.dataset.filled = '1'; }
  });
}
function computeRistournesData(mois, annee) {
  const prefix = annee + '-' + String(mois).padStart(2, '0');
  const db = getCalcDB(); // ✅ v13.30 — exclut les fiches verrouillées des ristournes
  // ✅ v13.29 — même règle que Statistiques : 0 % sur les BPN
  const isBpn = r => r.est_bpn
    || getRecordTypes(r).includes('Bilan prénatal')
    || Object.values(r.resultats?._examens_coches || {}).flat().includes('Bilan prénatal complet (forfait)');
  return (_prescripteurs || []).map(presc => {
    const fiches    = db.filter(r => Number(r.prescripteur_id) === Number(presc.id) && _recDate(r).startsWith(prefix));
    const bpn       = fiches.filter(r => isBpn(r));
    const extraBPN  = fiches.filter(r => !isBpn(r));
    const montantBrut = extraBPN.reduce((s, r) => s + (r.montant || 0), 0); // base hors-BPN
    const taux      = tauxFor(presc);
    const ristourne = Math.round(montantBrut * taux / 100);
    return { presc, nb: fiches.length, nbBpn: bpn.length, nbExtraBPN: extraBPN.length, montantBrut, taux, ristourne };
  }).filter(r => r.nb > 0);
}
function renderRistournesMois() {
  majLibelleSelecteursMois('rist-mois', 'rist-annee');
  const el = document.getElementById('rist-mois-table');
  if (!el) return;
  const mois = parseInt(document.getElementById('rist-mois')?.value || (new Date().getMonth() + 1));
  const annee = parseInt(document.getElementById('rist-annee')?.value || new Date().getFullYear());
  const rows = computeRistournesData(mois, annee);
  if (!rows.length) { el.innerHTML = '<p style="font-size:12.5px;color:var(--text-muted)">Aucune activité prescripteur pour ' + MOIS_FR[mois - 1] + ' ' + annee + '.</p>'; return; }
  el.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:12.5px">
    <thead><tr style="background:var(--bg)">
      <th style="padding:8px;text-align:left;border-bottom:1px solid var(--border)">Prescripteur</th>
      <th style="padding:8px;text-align:center;border-bottom:1px solid var(--border)">Nb dossiers</th>
      <th style="padding:8px;text-align:right;border-bottom:1px solid var(--border)">Montant brut</th>
      <th style="padding:8px;text-align:center;border-bottom:1px solid var(--border)">Taux (%)</th>
      <th style="padding:8px;text-align:right;border-bottom:1px solid var(--border);color:#15803d">Ristourne</th>
    </tr></thead><tbody>
      ${rows.map(r => `<tr>
        <td style="padding:7px 8px;border-bottom:1px solid var(--border);font-weight:600">${esc(r.presc.nom)}</td>
        <td style="padding:7px 8px;text-align:center;border-bottom:1px solid var(--border)">${r.nb}</td>
        <td style="padding:7px 8px;text-align:right;border-bottom:1px solid var(--border)">${_fmtF(r.montantBrut)} F</td>
        <td style="padding:7px 8px;text-align:center;border-bottom:1px solid var(--border)"><input type="number" id="rist_taux_${r.presc.id}" value="${r.taux}" min="0" max="100" step="0.5" style="width:70px;padding:3px 6px;font-size:12px" data-brut="${r.montantBrut}" onchange="_previewRistourne(${r.presc.id},${r.montantBrut})"></td>
        <td id="rist_val_${r.presc.id}" style="padding:7px 8px;text-align:right;border-bottom:1px solid var(--border);font-weight:700;color:#15803d">${_fmtF(r.ristourne)} F</td>
      </tr>`).join('')}
      <tr style="background:var(--bg)"><td colspan="4" style="padding:8px;font-weight:700;text-align:right">Total ristournes :</td>
      <td id="rist-total-cell" style="padding:8px;font-weight:800;color:#15803d;text-align:right">${_fmtF(rows.reduce((s, r) => s + r.ristourne, 0))} FCFA</td></tr>
    </tbody></table>`;
}
function _previewRistourne(id, brut) {
  const taux = Number(document.getElementById('rist_taux_' + id)?.value) || 0;
  const cell = document.getElementById('rist_val_' + id);
  if (cell) cell.textContent = _fmtF(Math.round(brut * taux / 100)) + ' F';
  // ✅ v13.249 — Le total suit les taux affichés (même calcul que les lignes).
  const total = document.getElementById('rist-total-cell');
  if (total) total.textContent = _fmtF([...document.querySelectorAll('#rist-mois-table input[id^="rist_taux_"]')]
    .reduce((s, inp) => s + Math.round((Number(inp.dataset.brut) || 0) * (Number(inp.value) || 0) / 100), 0)) + ' FCFA';
}
function saveRistourneTaux() { return _uneSeuleFois('saveRistourneTaux', _saveRistourneTaux); }
async function _saveRistourneTaux() {
  if (!isAdmin() && !isResponsable()) { toast('Action non autorisée pour ce compte', 'err'); return; }
  // Taux modifiés à l'écran, par rapport à ceux connus du serveur.
  const changes = [];
  for (const p of (_prescripteurs || [])) {
    const inp = document.getElementById('rist_taux_' + p.id);
    if (!inp) continue;
    const taux = Number(inp.value) || 0;
    if (taux !== (Number(p.taux_ristourne) || 0)) changes.push({ p, taux });   // même lecture que tauxFor
  }
  if (!changes.length) { toast('Aucun taux modifié', ''); return; }
  showLoading('Enregistrement des taux…');
  let refus = 0, injoignables = 0;
  const echecs = [];
  // ✅ v13.248 — Envois en parallèle (indépendants) ; l'écran de chargement se
  //   referme quoi qu'il arrive.
  // ✅ v13.249 — Chaque envoi est annulé au bout de 20 s (comme les tarifs) :
  //   une requête bloquée ne laisse plus l'écran de chargement affiché.
  try {
    await Promise.all(changes.map(async ({ p, taux }) => {
      let rep;
      try {
        rep = await _rpcAvecDelai('set_taux_ristourne', { p_token: TK(), p_prescr_id: p.id, p_taux: taux });
      } catch (e) { rep = { error: e, status: 0 }; }
      if (!rep.error && rep.data === 'ok') { p.taux_ristourne = taux; return; }
      // Statut 0, 502/503/504, délai, exception = réseau ; le reste = refus du serveur.
      if (_serveurInjoignable(rep)) injoignables++; else refus++;
      echecs.push({ id: p.id, taux });
    }));
  } finally {
    hideLoading();
  }
  // L'ancienne surcharge locale n'est plus lue (le serveur fait foi) : on la purge.
  try { localStorage.removeItem(RISTOURNE_TAUX_KEY); } catch (e) {}
  renderRistournesMois();
  // ✅ v13.248 — Les taux NON enregistrés restent affichés tels que saisis
  //   (avec leur aperçu recalculé), pour pouvoir réessayer sans tout retaper.
  echecs.forEach(({ id, taux }) => {
    const inp = document.getElementById('rist_taux_' + id);
    if (inp) { inp.value = taux; inp.dispatchEvent(new Event('change')); }
  });
  if (!echecs.length) { toast('Taux de ristourne enregistrés en base ✓', 'ok'); return; }
  const parts = [];
  if (refus) parts.push(refus + ' refusé(s) par le serveur');
  if (injoignables) parts.push(injoignables + ' non envoyé(s), vérifiez la connexion');
  toast('Taux non enregistrés : ' + parts.join(' ; '), 'err');
}
// ✅ v13.35 — Code ristournes PDF/Excel déplacé dans print.js

