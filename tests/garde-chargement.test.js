// ════════════════════════════════════════════════════════════════════
//  Garde « chargement incomplet » + fichiers versionnés servis du cache (v13.277).
//  Constat du 23/12 : sur un poste, « majBandeauPeriode is not defined » et
//  « appliquerPeriodePartout is not defined » dans l'Historique. Cause : la
//  connexion avait coupé un instant PENDANT le chargement de periode-nav.js ; le
//  service worker allait d'abord au réseau, ne trouvait rien, et l'application
//  démarrait à moitié, sans le dire.
//   1) un script manquant → rechargement automatique UNE fois, puis bandeau clair ;
//   2) un fichier ?v=… (immuable) est servi du cache, sans repasser par le réseau.
// ════════════════════════════════════════════════════════════════════
const { chromium } = require('playwright');
const { serve, createReporter } = require('./helpers');

const PORT = 8380;
const CIBLE = process.env.CIBLE || '/index.html';
const BASE = CIBLE.replace(/\/[^/]*$/, '');

const SESSION = JSON.stringify({ id: 1, username: 'admin1', role: 'admin', token: 'jeton-de-test', expiresAt: Date.now() + 86400000 });

async function ouvrir(browser, { serviceWorkers = 'block', bloquer = null } = {}) {
  const ctx = await browser.newContext({ serviceWorkers });
  const page = await ctx.newPage();
  const etat = { chargements: 0, essais: 0 };
  page.on('request', q => { if (/\/index\.html(\?|$)/.test(q.url()) && q.resourceType() === 'document') etat.chargements++; });
  await page.route(/\.supabase\.co\//, r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  if (bloquer) {
    await page.route('**/js/periode-nav.js*', r => {
      etat.essais++;
      return bloquer(etat.essais) ? r.abort('connectionreset') : r.continue();
    });
  }
  await page.goto('http://127.0.0.1:' + PORT + BASE + '/login.html');
  await page.evaluate(s => { localStorage.setItem('labo_session_user', s); localStorage.setItem('v2_labo_session_user', s); }, SESSION);
  await page.goto('http://127.0.0.1:' + PORT + CIBLE, { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  return { ctx, page, etat };
}

(async () => {
  const srv = await serve(PORT);
  const hits = [];
  srv.on('request', q => hits.push(q.url));
  const r = createReporter('CHARGEMENT INCOMPLET (GARDE) + CACHE DES FICHIERS VERSIONNÉS');
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const erreurs = [];
  try {
    {
      r.section('Chargement normal');
      const { ctx, page, etat } = await ouvrir(browser);
      r.check('aucun script manquant', await page.evaluate(() => window.__scriptsManquants.length), 0);
      r.check('pas de bandeau', await page.evaluate(() => !document.getElementById('chargement-incomplet')), true);
      r.check('page chargée une seule fois', etat.chargements, 1);
      r.check('periode-nav chargé', await page.evaluate(() => typeof majBandeauPeriode), 'function');
      await ctx.close();
    }
    {
      r.section('La connexion coupe UNE fois sur periode-nav.js : reprise automatique');
      const { ctx, page, etat } = await ouvrir(browser, { bloquer: n => n === 1 });
      r.check('rechargée une fois seule', etat.chargements, 2);
      r.check('periode-nav chargé après la reprise', await page.evaluate(() => typeof majBandeauPeriode), 'function');
      r.check('pas de bandeau', await page.evaluate(() => !document.getElementById('chargement-incomplet')), true);
      r.check('Historique : plus d\'erreur', await page.evaluate(() => { try { showView('historique'); setHistPeriode('mois'); return 'ok'; } catch (e) { return e.message; } }), 'ok');
      await ctx.close();
    }
    {
      r.section('Le fichier manque toujours : une seule reprise, puis un bandeau clair');
      const { ctx, page, etat } = await ouvrir(browser, { bloquer: () => true });
      r.check('rechargée une seule fois (pas de boucle)', etat.chargements, 2);
      r.check('bandeau affiché', await page.evaluate(() => !!document.getElementById('chargement-incomplet')), true);
      r.check('le bandeau nomme le fichier', await page.evaluate(() => /periode-nav\.js/.test(document.getElementById('chargement-incomplet').textContent)), true);
      r.check('bouton Recharger', await page.evaluate(() => /Recharger/.test(document.querySelector('#chargement-incomplet button').textContent)), true);
      await page.waitForTimeout(1500);
      r.check('toujours pas de boucle', etat.chargements, 2);
      await page.evaluate(() => document.querySelector('#chargement-incomplet button').click());
      await page.waitForTimeout(2500);
      r.check('« Recharger » recharge la page', etat.chargements >= 3, true);
      await ctx.close();
    }
    {
      r.section('Fichiers ?v=… servis du cache au démarrage suivant');
      const { ctx, page } = await ouvrir(browser, { serviceWorkers: 'allow' });
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload({ waitUntil: 'load' });          // la page passe sous le contrôle du service worker
      await page.waitForTimeout(1500);
      r.check('page contrôlée par le service worker', await page.evaluate(() => !!navigator.serviceWorker.controller), true);
      const avant = hits.length;
      await page.reload({ waitUntil: 'load' });
      await page.waitForTimeout(2500);
      const rechargees = hits.slice(avant).filter(u => /\/js\/[^?]+\.js\?v=/.test(u));
      r.check('aucun .js versionné redemandé au serveur', rechargees.length, 0);
      r.check('l\'application fonctionne', await page.evaluate(() => typeof majBandeauPeriode), 'function');
      r.check('aucun script manquant', await page.evaluate(() => window.__scriptsManquants.length), 0);
      await ctx.setOffline(true);
      await page.reload({ waitUntil: 'load' });
      await page.waitForTimeout(2000);
      r.check('hors-ligne : application chargée en entier', await page.evaluate(() => typeof majBandeauPeriode === 'function' && window.__scriptsManquants.length === 0), true);
      await ctx.close();
    }
  } catch (e) {
    console.error(e);
    r.check('exécution sans exception', String(e && e.message || e), 'aucune');
  }
  await browser.close();
  const s = r.summary();
  srv.close();
  process.exit(s.allPassed ? 0 : 1);
})();
