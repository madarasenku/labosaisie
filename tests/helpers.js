// ⚠ FORME DES RÉPONSES RPC (vérifiée sur le serveur — à respecter dans TOUT mock).
// Un mock qui se trompe de forme valide un contrat que la production ne respecte
// pas : c'est ainsi qu'un bug bloquant (ensureFull vidait les dossiers) est passé
// à travers 47 suites vertes.
//   get_resultat_full     → SETOF  → TABLEAU de lignes      [{ ...ligne }]
//   get_resultats_light   → TABLE  → TABLEAU de lignes      [{ ...ligne }]
//   insert_resultat       → jsonb  → OBJET                  { ...ligne }
//   update_resultat       → labo_resultats (non SETOF) → OBJET { ...ligne }
//   update_dossier_patient→ text   → chaîne
// ════════════════════════════════════════════════════════════════════
//  Socle commun des tests LaboSaisie
//
//  Principe : on sert le dépôt en local, on lance Chromium, et on
//  intercepte les appels REST vers Supabase pour renvoyer un jeu de
//  données maîtrisé. AUCUN test ne touche la base de production.
// ════════════════════════════════════════════════════════════════════
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MIME = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
               '.woff2':'font/woff2', '.json':'application/json' };

function serve(port = 8099) {
  const srv = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, url === '/' ? 'index.html' : url);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); return res.end('not found');
    }
    const body = fs.readFileSync(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
                         'Content-Length': body.length,
                         'Last-Modified': fs.statSync(file).mtime.toUTCString() });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
  return new Promise(r => srv.listen(port, '127.0.0.1', () => r(srv)));
}

// ── Dates RELATIVES à aujourd'hui ────────────────────────────────────
// ⚠️ Ne jamais remettre de dates en dur ici. La première version de ces
// tests figeait « aujourd'hui » au 5 août 2026 : trois jours plus tard, les
// contrôles « aujourd'hui » et « cette semaine » échouaient alors que
// l'application était parfaitement saine. Une suite qui devient rouge toute
// seule finit par être ignorée — c'est pire que pas de tests du tout.
const AUJ = new Date();
const iso = d => d.toISOString().slice(0, 10);
const decale = n => { const d = new Date(AUJ); d.setDate(d.getDate() - n); return iso(d); };
const premierDuMois = iso(new Date(AUJ.getFullYear(), AUJ.getMonth(), 1));
// Bornée au 1er du mois : le jeu reste valide même le 1er ou le 2 du mois.
const dansLeMois = n => { const d = decale(n); return d < premierDuMois ? premierDuMois : d; };
// 6 fiches dans le mois PRÉCÉDENT, à des jours valides quel que soit le mois
const moisPrec = j => {
  const d = new Date(AUJ.getFullYear(), AUJ.getMonth() - 1, j);
  return iso(d);
};

const AUJOURDHUI = iso(AUJ);
const MOIS_COURANT = AUJOURDHUI.slice(0, 7);
const MOIS_PRECEDENT = moisPrec(5).slice(0, 7);

const FICHES = [
  [101, moisPrec(5),  4000,'Hématologie',     'agent1','Maternité',   1,'rendu',  'KOUAME AYA'],
  [102, moisPrec(12), 6000,'Biochimie',       'agent1','Pédiatrie',   1,'attente','BAMBA SALIF'],
  [103, moisPrec(18), 5000,'Hématologie',     'agent2','Maternité',   1,'urgent', 'KOUAME AYA'],
  [104, moisPrec(22), 3000,'Parasitologie',   'agent2','Consultation',1,'rendu',  'TRAORE MOUSSA'],
  [105, moisPrec(25), 8000,'Immuno-Sérologie','agent1','Maternité',   1,'attente','DIALLO FATOU'],
  [106, moisPrec(27), 2000,'Biochimie',       'agent2','Pédiatrie',   1,'rendu',  'BAMBA SALIF'],
  [201, dansLeMois(5),5000,'Hématologie',     'agent1','Maternité',   2,'urgent', 'KOUAME AYA'],
  [202, dansLeMois(3),7000,'Biochimie',       'agent2','Pédiatrie',   2,'rendu',  'YAO KOFFI'],
  [203, AUJOURDHUI,   3000,'Hématologie',     'agent1','Consultation',2,'attente','TRAORE MOUSSA'],
  [204, AUJOURDHUI,   9000,'Parasitologie',   'agent2','Maternité',   2,'rendu',  'DIALLO FATOU'],
];

// ── Attendus CALCULÉS, avec la même logique que computeHistDateRange ──
const lundiDeCetteSemaine = (() => {
  const d = new Date(AUJ);
  const j = d.getDay();                 // dimanche = 0
  d.setDate(d.getDate() - (j === 0 ? 6 : j - 1));
  return iso(d);
})();

const dansPlage = (d, de, a) => (!de || d >= de) && (!a || d <= a);
const compte = (de, a) => FICHES.filter(f => dansPlage(f[1], de, a)).length;
const agrege = prefixe => {
  const s = FICHES.filter(f => f[1].startsWith(prefixe));
  return { nb: s.length, total: s.reduce((t, f) => t + f[2], 0) };
};

const ATTENDU = {
  aujourdhui: AUJOURDHUI,
  moisCourantPrefixe: MOIS_COURANT,
  moisPrecedentPrefixe: MOIS_PRECEDENT,
  moisPrecedentNum: Number(MOIS_PRECEDENT.slice(5, 7)),
  moisPrecedentAnnee: Number(MOIS_PRECEDENT.slice(0, 4)),
  moisCourantNum: Number(MOIS_COURANT.slice(5, 7)),
  moisCourantAnnee: Number(MOIS_COURANT.slice(0, 4)),
  jour:    compte(AUJOURDHUI, AUJOURDHUI),
  semaine: compte(lundiDeCetteSemaine, AUJOURDHUI),
  mois:    compte(premierDuMois, AUJOURDHUI),
  tout:    FICHES.length,
  caisseMois:       agrege(MOIS_COURANT),
  // ✅ v13.271 — La caisse « Aujourd'hui » suit la journée de service : avant
  //   8 h, c'est encore la garde de la veille (fiches du jeu enregistrées à 9 h).
  caisseJour:       (() => { const jour = new Date().getHours() < 8 ? decale(1) : AUJOURDHUI;
                             const s = FICHES.filter(f => f[1] === jour);
                             return { nb: s.length, total: s.reduce((t, f) => t + f[2], 0) }; })(),
  ristournesCourant:   agrege(MOIS_COURANT),
  ristournesPrecedent: agrege(MOIS_PRECEDENT),
  // Plage personnalisée : du 18 au 27 du mois précédent → 3 fiches
  plageDe: moisPrec(18), plageA: moisPrec(27),
  plage:   compte(moisPrec(18), moisPrec(27)),
};

const rows = () => FICHES.map(([id,d,m,t,by,svc,p,st,nom]) => ({
  id, type:t, montant:m, created_at:d+'T09:00:00Z',
  patient:{ nom, age:30, sexe:'F', medecin:'Dr T', service:svc, dossier:'D'+id, statut:st },
  resultats:{}, created_by:by, prescripteur_id:p, est_bpn:false,
  restricted_by:null, deleted_at:null,
}));

const PRESCRIPTEURS = [{id:1,nom:'Dr ALPHA',actif:true},{id:2,nom:'Dr BETA',actif:true}];

// Réponses par défaut des RPC ; `extra` permet de surcharger au cas par cas.
function rpcResponses(extra = {}) {
  return Object.assign({
    get_resultats_light: rows(),
    get_prescripteurs:   PRESCRIPTEURS,
    get_deleted_status:  [],
    get_restriction_status: [],
    get_audit_log:       [],
    get_my_signature:    null,
    check_first_login:   false,
    get_refs_config_v2:  null,
    get_next_dossier_num:'0001-0826',
    // ✅ v13.270 — Écritures « text » : le serveur dit « ok » quand il accepte.
    //   L'appli ne prend plus une autre réponse pour un succès.
    update_dossier_patient: 'ok',
    set_dossier_statut:     'ok',
    soft_delete_dossier:    'ok',
    enregistrer_sauvegarde: 'ok',
    noter_archive_mois:     'ok',
  }, extra);
}

/**
 * Ouvre l'application avec une session simulée et les RPC interceptés.
 * @param {object} opts { role, username, userId, rpc, port }
 */
const MAX_LIGNES_SERVEUR = 1000;   // réglage « Max rows » de l'API Supabase

async function openApp(opts = {}) {
  const { role = 'admin', username = 'admin1', userId = 1, rpc = {}, port = 8099,
          // Le portail du soignant est une page distincte : on doit pouvoir
          // l'ouvrir sans passer par l'application du laboratoire.
          cible = process.env.CIBLE || '/index.html', sansSession = false, appels = null,
          connexion = '/login.html' } = opts;
  // Le sandbox Cowork fournit Chromium à un emplacement figé ; la CI GitHub
  // (et les postes de dev) laissent Playwright installer le sien à son
  // emplacement par défaut. On n'impose donc executablePath QUE si ce binaire
  // précis existe — sinon Playwright choisit le sien. Sans ce garde-fou, la CI
  // échouait « All jobs failed » car le chemin du sandbox n'existe pas chez elle.
  const SANDBOX_CHROME = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
  const launchOpts = { headless: true, args: ['--no-sandbox'] };
  if (fs.existsSync(SANDBOX_CHROME)) launchOpts.executablePath = SANDBOX_CHROME;
  // Profil de navigateur jetable : supprimé à la fermeture. Sans cela, chaque test
  // laissait un dossier de plusieurs Mo dans /tmp (3 300 dossiers accumulés) et le
  // disque finissait plein — les suites échouaient alors sans rapport avec le code.
  const profil = fs.mkdtempSync('/tmp/pw-labo-');
  const ctx = await chromium.launchPersistentContext(profil, launchOpts);
  const fermer = ctx.close.bind(ctx);
  ctx.close = async (...a) => { try { return await fermer(...a); } finally { try { fs.rmSync(profil, { recursive: true, force: true }); } catch (e) {} } };
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  // Filet de sécurité : TOUT appel vers Supabase qui n'est pas un RPC simulé
  // (lecture directe d'une table, auth…) reçoit une réponse vide au lieu de
  // partir vers la vraie base. Déclaré AVANT la route RPC, qui reste prioritaire.
  // (Jusqu'en v13.240, la lecture directe des prescripteurs atteignait la
  //  base de production à chaque test : ~7 800 requêtes par jour.)
  await page.route(/\.supabase\.co\//, route => route.fulfill({
    status: 200, contentType: 'application/json', body: '[]' }));
  const responses = rpcResponses(rpc);
  await page.route('**/rest/v1/rpc/**', route => {
    const req = route.request();
    const u = new URL(req.url());
    const fn = u.pathname.split('/rpc/')[1];
    if (appels) appels.push(fn);
    let body = fn in responses ? responses[fn] : [];
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' };
    // ✅ v13.266 — Comme le vrai serveur Supabase : 1 000 lignes AU PLUS par
    //   réponse, pages (offset/limit, order=id.asc) et total annoncé
    //   (Prefer: count=exact → Content-Range « début-fin/total »). Sans ce
    //   plafond, les tests ne pouvaient pas voir que l'appli perdait des fiches.
    if (Array.isArray(body)) {
      let lignes = body;
      if (/^id\.asc/.test(u.searchParams.get('order') || '')) lignes = lignes.slice().sort((x, y) => (x.id || 0) - (y.id || 0));
      const total = lignes.length;
      const debut = parseInt(u.searchParams.get('offset') || '0', 10);
      const lim = Math.min(parseInt(u.searchParams.get('limit') || String(MAX_LIGNES_SERVEUR), 10), MAX_LIGNES_SERVEUR);
      lignes = lignes.slice(debut, debut + lim);
      const avecTotal = /count=exact/.test(req.headers()['prefer'] || '');
      headers['Content-Range'] = (lignes.length ? debut + '-' + (debut + lignes.length - 1) : '*')
        + '/' + (avecTotal ? total : '*');
      body = lignes;
    }
    route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(body) });
  });

  const base = `http://127.0.0.1:${port}`;
  await page.goto(base + connexion);
  // Le site secondaire préfixe ses clés (« v2_… ») pour ne pas partager le
  // localStorage du site principal, qui vit sur le même domaine. On pose les
  // deux : le même helper sert alors aux deux dépôts sans divergence.
  // Le site démo (/demo/) préfixe toutes ses clés par « demo: » (v13.265) :
  // depuis une page hors démo, on pose aussi la clé préfixée.
  await page.evaluate(s => { localStorage.setItem('labo_session_user', s);
                             localStorage.setItem('v2_labo_session_user', s);
                             localStorage.setItem('demo:labo_session_user', s); },
    JSON.stringify({ id:userId, username, role, token:'jeton-de-test',
                     expiresAt: Date.now() + 86400000 }));
  if (sansSession) {
    await page.evaluate(() => { localStorage.removeItem('labo_session_user');
                                localStorage.removeItem('v2_labo_session_user');
                                localStorage.removeItem('demo:labo_session_user'); });
  }
  await page.goto(base + cible, { waitUntil: 'load' });
  await page.waitForTimeout(cible.endsWith('/index.html') ? 2500 : 900);
  // v13.284 — L'application demande l'âge et le sexe manquants avant d'enregistrer.
  // Les essais qui ne portent pas sur ce point répondent « Je ne sais pas ».
  if (!opts.demanderAgeSexe) {
    await page.evaluate(() => { if (typeof demanderAgeSexe === 'function') window.demanderAgeSexe = async () => ({ age: '', sexe: '', inconnu: true }); });
  }
  return { ctx, page, errors };
}

// ── Micro-harnais d'assertions ──────────────────────────────────────
function createReporter(titre) {
  const res = [];
  console.log('\n══ ' + titre + ' ══');
  return {
    check(label, got, expected) {
      const ok = String(got) === String(expected);
      res.push(ok);
      console.log(`  ${ok ? '✔' : '✗'} ${label.padEnd(46)} ${got}` +
                  (ok ? '' : `   (attendu ${expected})`));
      return ok;
    },
    section(t) { console.log('\n  — ' + t); },
    summary() {
      const ok = res.filter(Boolean).length;
      console.log(`\n  ${ok}/${res.length} contrôles OK`);
      return { ok, total: res.length, allPassed: ok === res.length };
    },
  };
}

const histRows = page => page.evaluate(() => {
  const t = document.getElementById('history-body');
  return t ? [...t.querySelectorAll('tr')].filter(tr => tr.querySelectorAll('td').length > 1).length : -1;
});

const setField = (page, id, v) => page.evaluate(([i, x]) => {
  const e = document.getElementById(i);
  if (e) { e.value = x; e.dispatchEvent(new Event('change', { bubbles: true })); }
}, [id, v]);

const numeric = s => Number(String(s || '').replace(/[^0-9]/g, ''));

module.exports = { serve, openApp, createReporter, histRows, setField, numeric, rows, FICHES, ATTENDU };
