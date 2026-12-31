// ✅ v13.287 — Vœux de bonne année : à chaque connexion, du 31/12/2026 au 10/01/2027.
//   v13.288 : l'écran couvre tout le chargement, sans jamais bloquer personne.
//   La date est simulée : l'essai reste valable après la période.
const { serve, openApp, createReporter } = require('./helpers');

const PORT = 8408;
const BASE = (process.env.CIBLE || '/index.html').replace(/\/index\.html$/, '');
const URL_ = p => `http://127.0.0.1:${PORT}${BASE}${p}`;

(async () => {
  const r = createReporter('VŒUX DE BONNE ANNÉE');
  const srv = await serve(PORT);
  let role = 'agent';
  const { ctx, page, errors } = await openApp({ port: PORT, sansSession: true, connexion: BASE + '/login.html', cible: BASE + '/login.html' });
  await page.route('**/rpc/login_user', route => route.fulfill({ status: 200, contentType: 'application/json',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify([{ id: 2, username: 'agent1', role, token: 'jeton-de-test', status: 'ok' }]) }));
  const ouvert = () => page.evaluate(() => !!document.getElementById('voeux'));
  const lus = () => page.evaluate(() => [...document.querySelectorAll('#voeux li')].map(x => x.textContent));
  // Le bouton ne se libère qu'à la fin du chargement, plus longue sur une machine chargée.
  const libre = () => page.waitForSelector('#voeux button[aria-disabled=false]', { timeout: 20000 }).catch(() => {});
  // Vraie connexion : page de connexion, identifiant, mot de passe, bouton.
  const connecter = async (jour, page_ = 'index.html') => {
    await page.clock.setFixedTime(new Date(jour));
    await page.evaluate(() => localStorage.removeItem('labo_session_user'));
    await page.goto(URL_('/login.html'));
    await page.fill('#login-username', 'agent1'); await page.fill('#login-password', 'essai');
    await Promise.all([page.waitForURL('**/' + page_), page.click('#login-btn')]);
    await page.waitForLoadState('load'); await page.waitForTimeout(500);
  };

  r.section('Une connexion pendant la période');
  await connecter('2026-12-31T08:30:00Z');
  r.check('vœux affichés', await ouvert(), true);
  r.check('titre', await page.textContent('#voeux h2'), 'Bonne année 2027');
  r.check('adressés à la personne', (await page.textContent('#voeux .vx-nom')).startsWith('agent1,'), true);
  const premiers = await lus();
  r.check('trois vœux', premiers.length, 3);
  await page.waitForTimeout(2500);
  r.check('le feu d\'artifice est dessiné', await page.evaluate(() => {
    const c = document.querySelector('#voeux canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 60) n++; return n > 50; }), true);
  await libre();
  r.check('les dossiers se chargent derrière', await page.evaluate(() => _dbCache.length > 0), true);
  await libre(); await page.click('#voeux button'); await page.waitForTimeout(500);
  r.check('fermé d\'un appui', await ouvert(), false);
  await page.reload(); await page.waitForTimeout(600);
  r.check('recharger la page ne relance rien', await ouvert(), false);

  r.section('Vœux différents à chaque connexion');
  await connecter('2027-01-04T08:30:00Z');
  const seconds = await lus();
  r.check('aucun vœu répété', seconds.filter(v => premiers.includes(v)).length, 0);
  await libre(); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  r.check('fermé avec Échap', await ouvert(), false);
  r.check('16 connexions de suite : 48 vœux différents', await page.evaluate(() => {
    const vus = new Set(); for (let i = 0; i < 16; i++) __voeux.tirer('essai').forEach(v => vus.add(v)); return vus.size; }), 48);
  r.check('au changement de paquet, jamais deux fois de suite', await page.evaluate(() => {
    let avant = [], ok = true; for (let i = 0; i < 400; i++) { const t = __voeux.tirer('suite'); if (t.some((v, k) => v === avant[k])) ok = false; avant = t; } return ok; }), true);

  // La liste des dossiers n'arrive que lorsque l'essai le décide.
  const LISTE = /\/rpc\/get_resultats_light/;
  const retenue = () => { let laisser; const porte = new Promise(ok => { laisser = ok; });
    return { laisser, regle: async route => { await porte; await route.fallback().catch(() => {}); } }; };
  const bouton = () => page.evaluate(() => { const b = document.querySelector('#voeux button'); return b ? b.textContent + '/' + b.getAttribute('aria-disabled') : 'fermé'; });

  r.section('v13.288 — L\'écran reste jusqu\'à la fin du chargement');
  {
    const { laisser, regle } = retenue();
    await page.route(LISTE, regle);
    await connecter('2027-01-06T08:30:00Z');
    r.check('vœux chargés avant le reste de la page', await page.evaluate(() =>
      /voeux\.js/.test(document.querySelector('body script[src]').getAttribute('src'))), true);
    r.check('chargement annoncé, bouton en attente', await bouton(), 'Chargement des dossiers…/true');
    await page.mouse.click(20, 20); await page.keyboard.press('Escape'); await page.keyboard.press('Enter');
    await page.waitForTimeout(2500);
    r.check('ni appui, ni Échap, ni Entrée ne ferme', await bouton(), 'Chargement des dossiers…/true');
    laisser();
    await libre();
    r.check('dossiers arrivés : bouton libéré', await bouton(), 'Merci, je commence/false');
    await page.waitForTimeout(5000);
    r.check('les vœux restent lisibles', await ouvert(), true);
    await page.waitForTimeout(6500);
    r.check('puis fermé seul (14 secondes en tout)', await ouvert(), false);
    await page.unroute(LISTE, regle);
  }

  r.section('Serveur muet : personne ne reste bloqué');
  {
    const { laisser, regle } = retenue();
    await page.route(LISTE, regle);
    await connecter('2027-01-06T09:30:00Z');
    await page.waitForTimeout(19000);
    r.check('toujours en attente à 19 secondes', await bouton(), 'Chargement des dossiers…/true');
    await page.waitForTimeout(11500);
    r.check('à 30 secondes : on peut continuer', await bouton(), 'Continuer sans attendre/false');
    r.check('et c\'est expliqué', /Connexion lente/.test(await page.evaluate(() => (document.querySelector('#voeux .vx-lent') || {}).textContent)), true);
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    r.check('fermé avec Échap', await ouvert(), false);
    laisser(); await page.unroute(LISTE, regle);
  }

  r.section('Tous les comptes finissent par entrer');
  for (const x of ['admin', 'caissier', 'spectateur', 'responsable', 'agent']) {
    role = x;
    await connecter('2027-01-06T10:30:00Z'); await libre();
    r.check(x + ' : bouton libéré', await page.textContent('#voeux button'), 'Merci, je commence');
  }
  await page.evaluate(() => sessionStorage.removeItem('labo_voeux_connexion'));

  r.section('Dates (heure d\'Abidjan)');
  const actif = d => page.evaluate(x => __voeux.dansLaPeriode(new Date(x)), d);
  r.check('30 décembre au soir : non', await actif('2026-12-30T23:59:59Z'), false);
  r.check('10 janvier au soir : oui', await actif('2027-01-10T23:59:59Z'), true);
  r.check('11 janvier : non', await actif('2027-01-11T00:00:00Z'), false);
  await connecter('2027-01-11T08:30:00Z');
  r.check('connexion du 11 janvier : rien', await ouvert(), false);
  r.check('rien ne reste sur l\'appareil', await page.evaluate(() => localStorage.getItem('labo_voeux_paquets') + '/' + sessionStorage.getItem('labo_voeux_connexion')), 'null/null');

  r.section('Portail soignant');
  role = 'prescripteur';
  await connecter('2027-01-06T08:30:00Z', 'soignant.html');
  r.check('vœux affichés aussi', await ouvert(), true);
  await libre();
  r.check('bouton libéré après ses résultats', await page.textContent('#voeux button'), 'Merci, je commence');

  r.section('Mouvements réduits (réglage de l\'appareil)');
  role = 'agent';
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await connecter('2027-01-07T08:30:00Z');
  await page.waitForTimeout(1500);
  r.check('vœux affichés sans feu d\'artifice', await page.evaluate(() => {
    const c = document.querySelector('#voeux canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return document.querySelectorAll('#voeux li').length + '/' + d.some(x => x > 0); }), '3/false');

  r.check('aucune erreur', errors.join(' | ') || 'aucune', 'aucune');
  const { allPassed } = r.summary();
  await ctx.close(); srv.close();
  process.exit(allPassed ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
