// ════════════════════════════════════════════════════════════════════
//  v13.282 — Cachets : l'administrateur choisit « avec » ou « sans » avant
//  chaque impression de bulletin ; personne d'autre n'y a accès.
//  (Images de test fabriquées : aucun vrai cachet dans le dépôt.)
// ════════════════════════════════════════════════════════════════════
const fs = require('fs'); const path = require('path');
const { serve, openApp, createReporter } = require('./helpers');
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const v = (x, u) => ({ valeur: String(x), unite: u, interp: 'Normal' });
const D = n => ({ id: 8200 + n, type: 'Dossier', montant: 3000, created_at: '2026-12-20T09:00:00Z', created_by: 'essai',
  patient: { nom: 'ESSAI CACHET ' + n, dossier: '000' + n + '-1226', sexe: 'F', age: '30', date: '2026-12-20' },
  resultats: { _types: ['Hématologie'], _examens_coches: { 'Hématologie': ['NFS — Numération Formule Sanguine'] },
    'Hématologie': { 'Globules blancs (GB)': v(6.4, '10³/µL'), 'Hémoglobine (Hb)': v(13, 'g/dL') } } });

(async () => {
  const r = createReporter('CACHETS SUR LES BULLETINS');
  const srv = await serve(8402);
  let ctx; let erreurs = [];
  const ouvrir = async (role, cachets) => {
    if (ctx) await ctx.close();
    const app = await openApp({ role, port: 8402, rpc: { get_mes_cachets: cachets, set_mes_cachets: 'ok' } });
    ctx = app.ctx; erreurs = app.errors;
    await app.page.evaluate(() => { window.__n = 0; window.print = () => { window.__n++; }; });
    return app.page;
  };
  // Lance l'impression, répond à la question s'il y en a une, et décrit le résultat.
  const imprimer = (page, liste, choix) => page.evaluate(async ({ liste, choix }) => {
    window.__n = 0; const anc = document.getElementById('print-render'); if (anc) anc.innerHTML = '';
    const fini = liste.length > 1 ? printLot(liste) : buildAndPrint(prepareRecordForPrint(liste[0]));
    let question = false;
    for (let i = 0; i < 40 && !question; i++) { await new Promise(ok => setTimeout(ok, 25)); question = !!document.getElementById('modal-cachet'); if (window.__n) break; }
    if (question) document.querySelector('#modal-cachet [data-choix="' + choix + '"]').click();
    await fini;
    const d = document.getElementById('print-render');
    return { question, n: window.__n, reste: !!document.getElementById('modal-cachet'), pieds: d ? d.querySelectorAll('.cr-foot').length : 0,
      cachets: d ? [...d.querySelectorAll('.cr-foot')].map(p => p.querySelectorAll('.cr-cachet').length).join(',') : '', tech: d ? [...d.querySelectorAll('.cr-tech')].every(t => getComputedStyle(t).display === 'none') : null };
  }, { liste, choix });
  try {
    let page = await ouvrir('admin', [PIXEL, PIXEL]);
    r.section('Administrateur');
    let a = await imprimer(page, [D(1)], 'avec');
    r.check('la question est posée', a.question, true);
    r.check('avec : les deux cachets sur chaque pied, imprimé une fois', a.cachets + ' ' + a.n, '2,2 1');
    r.check('la ligne « TBM … » laisse la place au cachet', a.tech, true);
    a = await imprimer(page, [D(1)], 'sans');
    r.check('sans : aucun cachet, ligne « TBM … » gardée', a.question + ' ' + a.cachets + ' ' + a.n + ' ' + a.tech, 'true 0,0 1 false');
    a = await imprimer(page, [D(1)], 'annuler');
    r.check('annuler : rien ne s’imprime', a.n + ' ' + a.pieds + ' ' + a.reste, '0 0 false');
    a = await imprimer(page, [D(1), D(2)], 'avec');
    r.check('lot : une question, les cachets sur tous les bulletins', a.question + ' ' + a.cachets + ' ' + a.n, 'true 2,2,2,2 1');
    const haut = await page.evaluate(async d => { const h = await crBuildHTML(d), x = document.createElement('div'); x.id = 'print-render'; document.getElementById('print-render')?.remove(); document.body.appendChild(x);
      x.style.display = 'block'; x.innerHTML = h; const f = () => x.querySelector('.cr-foot-fixed .cr-foot').getBoundingClientRect().height; const avant = f(); x.innerHTML = poserCachets(h, [d.px, d.px]); const apres = f(); x.remove(); return apres - avant; }, Object.assign(D(1), { px: PIXEL }));
    r.check('le pied ne grandit pas (pas de feuille en plus)', haut <= 2, true);

    r.section('Réglage');
    const reg = await page.evaluate(async px => {
      const envois = []; const vrai = _sb.rpc.bind(_sb); _sb.rpc = (n, p) => { if (n === 'set_mes_cachets') { envois.push(p.p_cachets); return Promise.resolve({ data: 'ok', error: null }); } return vrai(n, p); };
      await afficherMesCachets(); const vus = document.querySelectorAll('#cachets-liste img').length, visible = document.getElementById('cachets-card').style.display !== 'none';
      window.confirm = () => true; await retirerCachet(0);
      const bin = atob(px.split(',')[1]), f = new File([Uint8Array.from(bin, c => c.charCodeAt(0))], 'c.png', { type: 'image/png' });
      await choisirCachet(0, { files: [f] });
      return [visible, vus, envois[0][0] === '' && envois[0][1] === px, /^data:image\/png;base64,/.test(envois[1][0]) && envois[1][1] === px].join(' ');
    }, PIXEL);
    r.check('carte visible, retrait et ajout gardent l’autre cachet', reg, 'true 2 true true');
    r.check('aucune erreur page (admin)', erreurs.join(' | ') || 'aucune', 'aucune');

    r.section('Sans cachet enregistré, ou autre compte');
    page = await ouvrir('admin', []);
    a = await imprimer(page, [D(1)], 'avec');
    r.check('admin sans cachet : impression directe, comme avant', a.question + ' ' + a.n, 'false 1');
    page = await ouvrir('admin', ['javascript:alert(1)', '"><img src=x onerror=1>']);
    a = await imprimer(page, [D(1)], 'avec');
    r.check('contenu qui n’est pas une image : ignoré', a.question + ' ' + a.cachets, 'false 0,0');
    for (const role of ['agent', 'caissier', 'responsable']) {
      page = await ouvrir(role, [PIXEL, PIXEL]);        // même si le serveur répondait
      a = await imprimer(page, [D(1)], 'avec');
      const carte = await page.evaluate(async () => { await afficherMesCachets(); return document.getElementById('cachets-card').style.display; });
      r.check(role + ' : ni question, ni cachet, ni réglage', a.question + ' ' + a.cachets + ' ' + carte, 'false 0,0 none');
    }
    r.section('Le dépôt est public');
    const js = fs.readFileSync(path.join(__dirname, '..', 'js', 'cachets.js'), 'utf8');
    r.check('aucune image dans le code, rien gardé sur l’appareil', /base64,[A-Za-z0-9+/]{40}|localStorage|sessionStorage/.test(js), false);
    r.check('aucune erreur page', erreurs.join(' | ') || 'aucune', 'aucune');
    const s = r.summary(); process.exitCode = s.allPassed ? 0 : 1;
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { if (ctx) await ctx.close(); srv.close(); }
})();
