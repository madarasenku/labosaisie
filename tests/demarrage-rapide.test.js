// ✅ v13.286 — Démarrage plus rapide chez les agents.
//   1. Excel, PDF et graphiques ne sont lus qu'au premier usage.
//   2. La liste des dossiers est demandée dès le début du chargement, une seule
//      fois, après le repère de synchronisation ; toute anomalie → chargement normal.
//   3. Une mise à jour ne retélécharge pas les bibliothèques.
const { serve, openApp, createReporter, rows } = require('./helpers');
const fs = require('fs'), path = require('path');

const PORT = 8406;
const BASE = (process.env.CIBLE || '/index.html').replace(/\/index\.html$/, '');
const compter = (appels, n) => appels.filter(x => x === n).length;

(async () => {
  const r = createReporter('DÉMARRAGE RAPIDE');
  const srv = await serve(PORT);

  r.section('Agent : ni Excel, ni PDF, ni graphiques au démarrage');
  {
    const appels = [];
    const { ctx, page, errors } = await openApp({ port: PORT, role: 'agent', username: 'agent1', userId: 2, appels,
      rpc: { get_resultats_depuis: { maj: 50, changements: [] },
             get_restriction_status: [{ id: 202, restricted_by: 'admin1' }],
             get_deleted_status: [{ id: 106, deleted_at: '2026-01-01T00:00:00Z', deleted_by: 'admin1' }] } });
    const etat = () => page.evaluate(() => [typeof ExcelJS, typeof Chart, typeof window.jspdf].join(','));
    r.check('aucune bibliothèque chargée', await etat(), 'undefined,undefined,undefined');
    const lus = await page.evaluate(() => performance.getEntriesByType('resource').map(x => x.name).filter(n => /exceljs|chart-|jspdf/.test(n)).length);
    r.check('aucun de ces fichiers demandé par la page', lus, 0);

    r.section('Liste demandée d\'avance, une seule fois');
    r.check('dossiers chargés', await page.evaluate(() => _dbCache.length), rows().length);
    r.check('get_resultats_light appelé une fois', compter(appels, 'get_resultats_light'), 1);
    r.check('masquage lu une fois', compter(appels, 'get_restriction_status'), 1);
    r.check('corbeille lue une fois', compter(appels, 'get_deleted_status'), 1);
    r.check('le repère est demandé AVANT la liste', appels.indexOf('get_resultats_depuis') < appels.indexOf('get_resultats_light'), true);
    r.check('la liste part avant le démarrage de l\'application',
            appels.indexOf('get_resultats_depuis') < appels.indexOf('get_prescripteurs'), true);
    r.check('repère de synchronisation posé', await page.evaluate(() => _syncDepuis), 50);
    r.check('masquage appliqué', await page.evaluate(() => _dbCache.find(x => x.id === 202).restrictedBy), 'admin1');
    r.check('corbeille appliquée', await page.evaluate(() => _dbCache.find(x => x.id === 106).deletedBy), 'admin1');
    r.check('avance consommée', await page.evaluate(() => _amorce), null);
    await page.evaluate(() => refreshDB(true));
    r.check('un rechargement forcé relit le serveur', compter(appels, 'get_resultats_light'), 2);

    r.section('Avance écartée au moindre doute');
    const essai = (prep) => page.evaluate(async p => {
      _amorce = { jeton: TK(), debut: Date.now(), repere: Promise.resolve(60),
                  liste: Promise.resolve({ data: [], error: null }),
                  get_restriction_status: Promise.resolve(null), get_deleted_status: Promise.resolve(null) };
      _syncDepuis = null;
      if (p === 'jeton') _amorce.jeton = 'autre';
      if (p === 'vieille') _amorce.debut -= 60000;
      if (p === 'repere') _amorce.repere = Promise.resolve(null);
      if (p === 'dejaposé') _syncDepuis = 70;
      const a = await _amorcePrendre();
      return (a ? 'prise' : 'écartée') + '/' + _syncDepuis;
    }, prep);
    r.check('valable → prise', await essai(''), 'prise/60');
    r.check('autre session → écartée', await essai('jeton'), 'écartée/null');
    r.check('trop ancienne → écartée', await essai('vieille'), 'écartée/null');
    r.check('repère non lu → écartée', await essai('repere'), 'écartée/null');
    r.check('repère plus récent déjà posé → écartée', await essai('dejaposé'), 'écartée/70');
    r.check('liste en échec → relue normalement', await page.evaluate(async () => {
      _dbCache = []; _syncDepuis = null;
      _amorce = { jeton: TK(), debut: Date.now(), repere: Promise.resolve(60), liste: Promise.resolve(null),
                  get_restriction_status: Promise.resolve(null), get_deleted_status: Promise.resolve(null) };
      await refreshDB();
      return _dbCache.length + '/' + _dbCache.find(x => x.id === 202).restrictedBy;
    }), rows().length + '/admin1');

    r.section('Chargées au premier usage');
    r.check('Excel', await page.evaluate(() => chargerBibliotheque('excel')) + ' ' + await etat(), 'true object,undefined,undefined');
    r.check('PDF (avec les tableaux)', await page.evaluate(async () => await chargerBibliotheque('pdf') && typeof new jspdf.jsPDF().autoTable), 'function');
    r.check('deux demandes en même temps : un seul fichier', await page.evaluate(async () => {
      await Promise.all([chargerBibliotheque('graphiques'), chargerBibliotheque('graphiques')]);
      return document.querySelectorAll('script[src*="chart-"]').length + ' ' + typeof Chart;
    }), '1 function');
    r.check('aucune erreur', errors.join(' | ') || 'aucune', 'aucune');
    await ctx.close();
  }

  r.section('Admin : les écrans qui s\'en servent');
  {
    const { ctx, page, errors } = await openApp({ port: PORT });
    await page.evaluate(() => showView('stats'));
    await page.waitForFunction(() => window._charts && window._charts.donut && window._charts.line, null, { timeout: 8000 }).catch(() => {});
    r.check('statistiques : 3 graphiques dessinés', await page.evaluate(() => Object.keys(window._charts || {}).sort().join(',')), 'barRec,donut,line');
    await page.evaluate(async () => { await Promise.all([renderStats(), renderStats()]); });
    r.check('redessin sans erreur', await page.evaluate(() => Object.keys(window._charts).length), 3);
    const pdf = await Promise.all([
      page.waitForEvent('download', { timeout: 10000 }).then(d => d.suggestedFilename()).catch(() => 'rien'),
      page.evaluate(() => exportRistournesPDF()).catch(e => console.log(e.message)),
    ]);
    r.check('PDF des ristournes téléchargé', pdf[0] !== 'rien', true);

    r.section('Fichier injoignable : message, puis nouvel essai possible');
    r.check('message clair', await page.evaluate(async () => {
      const bon = BIBLIOTHEQUES.excel.fichiers; BIBLIOTHEQUES.excel.fichiers = ['absent-0.0.0.js'];
      let m = ''; const t = window.toast; window.toast = x => { m = x; };
      const ok = await ensureExcelJSReady(); window.toast = t; BIBLIOTHEQUES.excel.fichiers = bon; return ok + ' ' + /Excel indisponible/.test(m);
    }), 'false true');
    r.check('le clic suivant réussit', await page.evaluate(() => ensureExcelJSReady()), true);
    r.check('aucune erreur', errors.join(' | ') || 'aucune', 'aucune');
    await ctx.close();
  }

  r.section('Mise à jour : les bibliothèques ne sont pas retéléchargées');
  {
    const { ctx, page } = await openApp({ port: PORT });
    const sw = fs.readFileSync(path.join(__dirname, '..', BASE, 'sw.js'), 'utf8');
    const cache = /const CACHE = '([^']+)'/.exec(sw)[1];
    const res = await page.evaluate(async ({ src, cache }) => {
      // On exécute la vraie fonction du service worker sur de vrais caches.
      const code = src.slice(src.indexOf('const estVendor'), src.indexOf("self.addEventListener('install'"));
      const mettreEnCache = new Function('self', code + '; return mettreEnCache;')(window);
      const ancien = await caches.open('essai-ancien'), neuf = await caches.open('essai-neuf');
      await ancien.put('./vendor/essai-1.0.0.js?v=13.1', new Response('ANCIEN'));
      await ancien.put('./js/essai.js?v=13.2', new Response('ANCIEN'));
      await mettreEnCache(neuf, './vendor/essai-1.0.0.js');
      const lire = async u => { const x = await neuf.match(u); return x ? await x.text() : 'absent'; };
      const a = await lire('./vendor/essai-1.0.0.js');
      const b = await mettreEnCache(neuf, './js/essai.js?v=13.3').then(() => 'copié', () => 'redemandé');
      await caches.delete('essai-ancien'); await caches.delete('essai-neuf');
      return a + '/' + b;
    }, { src: sw, cache });
    r.check('bibliothèque recopiée ; fichier d\'une autre version redemandé', res, 'ANCIEN/redemandé');
    await ctx.close();
  }

  srv.close();
  process.exit(r.summary().allPassed ? 0 : 1);
})();
