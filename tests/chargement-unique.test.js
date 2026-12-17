// ════════════════════════════════════════════════════════════════════
//  Chargement unique de la liste des dossiers (v13.275).
//  Au démarrage, plusieurs écrans demandaient la liste en même temps
//  (refreshDB sans partage) et chacun la téléchargeait en entier : la liste
//  (3,6 Mo pour 3 400 dossiers) arrivait 2 à 3 fois, d'où un chargement lent.
//  Désormais : une lecture simple rejoint le chargement en cours ; une lecture
//  FORCÉE (après un enregistrement) attend la fin du chargement en cours puis en
//  relance UN SEUL, partagé. Masquage, corbeille et journées verrouillées se
//  lisent en parallèle, pas l'une après l'autre.
// ════════════════════════════════════════════════════════════════════
const { serve, openApp, createReporter } = require('./helpers');

const PORT = 8378;
const N = 3400;                                   // → 4 pages de 1 000
const PAGES = Math.ceil(N / 1000);
const fiches = Array.from({ length: N }, (_, i) => ({
  id: i + 1, type: 'Dossier', montant: 3000, created_at: '2026-12-10T10:00:00Z', created_by: 'admin',
  patient: { nom: 'PATIENT ' + i, dossier: 'D' + (i + 1), date: '2026-12-10' },
  resultats: { _types: ['Hématologie'] }, prescripteur_id: 1, est_bpn: false,
}));

(async () => {
  const srv = await serve(PORT);
  const r = createReporter('CHARGEMENT UNIQUE DE LA LISTE');
  const appels = [];
  const o = await openApp({ role: 'admin', username: 'admin', port: PORT, appels,
    rpc: { get_resultats_light: fiches, get_restriction_status: [], get_deleted_status: [], list_clotures: [] } });
  const nb = fn => appels.filter(a => a === fn).length;
  try {
    r.section('Au démarrage');
    r.check('liste des dossiers : chaque page UNE fois', nb('get_resultats_light'), PAGES);
    r.check('masquage lu une fois', nb('get_restriction_status'), 1);
    r.check('corbeille lue une fois', nb('get_deleted_status'), 1);
    r.check('dossiers en mémoire', await o.page.evaluate(() => _dbCache.length), N);

    r.section('Trois lectures simultanées, cache vide');
    let avant = nb('get_resultats_light');
    const memePromesse = await o.page.evaluate(async () => {
      _dbCache = [];
      const [a, b, c] = await Promise.all([refreshDB(), refreshDB(), refreshDB()]);
      return { n: _dbCache.length, memeListe: a === b && b === c };
    });
    r.check('une seule liste téléchargée', nb('get_resultats_light') - avant, PAGES);
    r.check('les trois reçoivent la même liste', memePromesse.memeListe, true);
    r.check('dossiers chargés', memePromesse.n, N);

    r.section('Lectures forcées simultanées (après un enregistrement)');
    avant = nb('get_resultats_light');
    await o.page.evaluate(async () => { await Promise.all([refreshDB(true), refreshDB(true), refreshDB(true)]); });
    // Une lecture déjà lancée + UNE lecture partagée pour les suivantes : jamais trois.
    r.check('au plus deux chargements (pas trois)', nb('get_resultats_light') - avant <= 2 * PAGES, true);
    r.check('au moins un chargement complet', nb('get_resultats_light') - avant >= PAGES, true);

    r.section('Lecture simple avec cache plein');
    avant = nb('get_resultats_light');
    await o.page.evaluate(async () => { await refreshDB(); });
    r.check('rien n\'est retéléchargé', nb('get_resultats_light') - avant, 0);

    r.check('aucune erreur JS', o.errors.length, 0);
    if (o.errors.length) console.log(o.errors);
  } catch (e) {
    console.error(e);
    r.check('exécution sans exception', String(e && e.message || e), 'aucune');
  }
  await o.ctx.close();
  const s = r.summary();
  srv.close();
  process.exit(s.allPassed ? 0 : 1);
})();
