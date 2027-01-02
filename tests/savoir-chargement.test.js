// ════════════════════════════════════════════════════════════════════
//  v13.293 — Fiches santé pendant les chargements : différentes chaque jour,
//  jamais une seconde d'attente en plus, jamais bloquant.
// ════════════════════════════════════════════════════════════════════
const { serve, openApp, createReporter } = require('./helpers');
const PORT = 8422;
const BASE = (process.env.CIBLE || '/index.html').replace(/\/index\.html$/, '');

(async () => {
  const r = createReporter('FICHES SANTÉ PENDANT LES CHARGEMENTS');
  const srv = await serve(PORT);
  const { ctx, page, errors } = await openApp({ port: PORT, role: 'agent', username: 'agent1', userId: 2 });
  const LISTE = /\/rpc\/get_resultats_light/;
  const accueil = () => page.evaluate(() => !!document.getElementById('ecran-demarrage'));

  r.section('Les fiches');
  const f = await page.evaluate(() => {
    const { F, fichesDuJour } = __savoir, jour = n => new Date(Date.UTC(2027, 0, 4 + n)), t = n => fichesDuJour(jour(n)).map(x => x.f[1]);
    const nouv = n => fichesDuJour(jour(n)).filter(x => !x.rappel).map(x => x.f[1]);
    const presence = {}; for (let j = 0; j < F.length; j++) new Set(t(j)).forEach(x => { presence[x] = (presence[x] || 0) + 1; });
    return { completes: F.every(x => x.length === 6 && x.every(y => String(y).trim())), uniques: new Set(F.map(x => x[1])).size === F.length,
      jour: new Set(nouv(0)).size + ' ' + nouv(0).length + ' ' + new Set(t(0)).size, autre: nouv(0)[0] !== nouv(1)[0], revue: t(1).includes(nouv(0)[0]) && t(3).includes(nouv(0)[0]) && !t(4).includes(nouv(0)[0]),
      presence: Object.keys(presence).length === F.length && Object.values(presence).every(n => n === 4),
      dose: F.filter(x => /\b\d+([.,]\d+)?\s?(mg|ml|UI)\/(kg|jour|j)\b|comprimés? (par|\/) ?j/i.test(x.slice(0, 5).join(' '))).map(x => x[1]).join() };
  });
  r.check('toutes complètes, avec leur source, sans doublon', f.completes && f.uniques, true);
  r.check('1 nouvelle par jour, montrée 3 fois sur 6, et 3 rappels', f.jour, '1 3 4');
  r.check('le lendemain : une autre nouvelle', f.autre, true);
  r.check('une fiche revient 4 jours de suite, puis laisse la place', f.revue, true);
  r.check('toutes passent, chacune 4 jours', f.presence, true);
  r.check('aucune dose de médicament', f.dose || 'aucune', 'aucune');
  const g = await page.evaluate(() => { const noms = h => { const d = document.createElement('div'); d.innerHTML = __savoir.carteHtml(h); return [...d.querySelectorAll('.sv-l b')].map(b => b.textContent).join(', '); }, P = __savoir.F.filter(x => x[0] === 'Prélèvement');
    return { n: P.length >= 12, geste: [...new Set(P.map(noms))].join(' | '), autre: noms(__savoir.F[0]), tot: __savoir.F.slice(0, 5).some(x => x[0] === 'Prélèvement') }; });
  r.check('les prélèvements sont expliqués, dès les premiers jours', g.n && g.tot, true);
  r.check('un geste se lit : avant, le geste, à éviter', g.geste, 'Avant, Le geste, À éviter');
  r.check('les autres fiches gardent leur forme', g.autre, 'À retenir, Causes, Que faire');

  r.section('Au démarrage');
  let laisser; const porte = new Promise(ok => { laisser = ok; });
  const retenir = async route => { await porte; await route.fallback().catch(() => {}); };
  await page.route(LISTE, retenir);
  await page.reload(); await page.waitForTimeout(1500);
  r.check('écran affiché, avec une fiche du jour', await page.evaluate(() => { const t = document.querySelector('#ecran-demarrage .sv-titre'); return !!t && __savoir.fichesDuJour().some(x => x.f[1] === t.textContent); }), true);
  laisser(); await page.waitForFunction(() => window.__listeChargee); await page.waitForTimeout(700);
  r.check('dossiers arrivés : il s\'efface aussitôt', await accueil(), false);
  await page.unroute(LISTE, retenir);

  const muet = () => {}; await page.route(LISTE, muet);
  await page.reload(); await page.waitForTimeout(12600);
  r.check('serveur muet : on peut continuer', await page.locator('#ecran-demarrage button').isVisible(), true);
  await page.click('#ecran-demarrage button'); await page.waitForTimeout(500);
  r.check('et on entre', await accueil(), false);
  await page.unroute(LISTE, muet); await page.reload(); await page.waitForTimeout(1800);

  r.section('Pendant le travail');
  const fiche = () => page.evaluate(() => (document.querySelector('#loading-overlay .sv-titre') || {}).textContent || '');
  await page.evaluate(() => { localStorage.removeItem('labo_savoir'); showLoading('Chargement du cahier…'); });
  const un = await fiche();
  r.check('fiche et message affichés', !!un && await page.evaluate(() => document.getElementById('loading-label').textContent), 'Chargement du cahier…');
  await page.evaluate(() => { showLoading('Étape 2'); });
  r.check('message qui change : même fiche', await fiche(), un);
  await page.evaluate(() => hideLoading());
  r.check('fini : tout disparaît', await page.evaluate(() => document.getElementById('loading-overlay').classList.contains('active') + '/' + document.querySelectorAll('#loading-overlay .sv-carte').length), 'false/0');
  await page.evaluate(() => showLoading()); r.check('attente courte : on retrouve la même fiche', await fiche(), un); await page.evaluate(() => hideLoading());
  await page.evaluate(() => { __savoir.noterLecture(8000); showLoading(); });
  r.check('fiche assez lue : la suivante', (await fiche()) !== un, true);
  await page.evaluate(() => hideLoading());
  await page.evaluate(() => { __savoir.noterLecture(8000); showLoading(); });
  r.check('puis la nouvelle du jour revient, pour retenir', await fiche(), un);
  await page.evaluate(() => hideLoading());
  r.check('source affichée', await page.evaluate(() => { showLoading(); const t = document.querySelector('#loading-overlay .sv-note').textContent; hideLoading(); return /^Source : \S/.test(t); }), true);

  r.section('Avec les vœux, et sans compte');
  await page.clock.setFixedTime(new Date('2027-01-05T09:00:00Z'));
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('labo_session_user')); s.expiresAt = Date.UTC(2027, 0, 6); localStorage.setItem('labo_session_user', JSON.stringify(s)); sessionStorage.setItem('labo_voeux_connexion', '1'); });
  await page.reload(); await page.waitForTimeout(400);
  r.check('pendant les vœux : pas deux écrans', await page.evaluate(() => !!document.getElementById('voeux')) + ' ' + await accueil(), 'true false');
  await page.goto(`http://127.0.0.1:${PORT}${BASE}/index.html?share=abc`); await page.waitForTimeout(400);
  r.check('page de vérification d\'un QR : rien', await accueil(), false);
  r.check('aucune erreur', errors.join(' | ') || 'aucune', 'aucune');
  const s = r.summary(); await ctx.close(); srv.close(); process.exit(s.allPassed ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
