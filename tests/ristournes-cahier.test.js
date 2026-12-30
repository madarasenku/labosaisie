// ════════════════════════════════════════════════════════════════════
//  v13.285 — Ristournes calculées par le serveur, affichées sous le second
//  cahier ; « Noter » les ajoute dans Sous traitance, une seule fois.
//  (Taux et noms de test : le vrai taux n'est pas dans le dépôt.)
// ════════════════════════════════════════════════════════════════════
const fs = require('fs'); const path = require('path');
const { serve, openApp, createReporter } = require('./helpers');
const L = (cle, nom, nb, base, ristourne, notee) => ({ cle, nom, nb, base, ristourne, notee, reste: ristourne - notee, reste_nb: ristourne > notee ? nb : 0 });

(async () => {
  const r = createReporter('RISTOURNES SOUS LE CAHIER');
  const srv = await serve(8405);
  let ctx, errors = [];
  const ouvrir = async role => {
    if (ctx) await ctx.close();
    const o = await openApp({ role, username: role === 'admin' ? 'admin' : 'nadia', port: 8405 }); ctx = o.ctx; errors = o.errors;
    await o.page.evaluate(() => {
      window.__appels = []; window.__data = { regles: [{ depuis: '2026-12-01', taux: 12.5 }, { depuis: '2027-02-01', taux: 40 }], bpn: 2, sans_nom: 3, lignes: [] };
      _sb.rpc = (n, p) => { __appels.push([n, p]);
        const rep = { get_cahier_noir: { colonnes: [{ id: 1, libelle: 'SFHG' }, { id: 2, libelle: 'SOUS TRAITANCE' }], ecritures: [], lecture_seule: false },
          ristournes_cahier_noir: window.__data, noter_ristournes: window.__refus ? { erreur: 'forbidden' } : { ok: true, ecritures: 1, montant: 500 }, definir_taux_ristourne: 'ok' }[n];
        return Promise.resolve({ data: rep === undefined ? {} : rep, error: null }); };
      _cahierActif = 'noir'; showConfirmModal = async o => { window.__q = o; return window.__oui !== false; };
    });
    return o.page;
  };
  const texte = p => p.evaluate(() => (document.getElementById('cahier-ristournes') || {}).innerText || '');
  const appels = p => p.evaluate(() => { const a = __appels.filter(x => x[0] === 'noter_ristournes').map(x => x[1].p_mois + ':' + x[1].p_cle).join(' '); __appels = []; return a || 'aucun'; });
  try {
    let page = await ouvrir('admin');
    const montrer = async (lignes, mois) => { await page.evaluate(async ({ lignes, mois }) => { __data.lignes = lignes; await chargerCahierJaune(mois); }, { lignes, mois }); await page.waitForTimeout(80); };
    r.section('Affichage');
    await montrer([L('p1', 'SFDE ALPHA', 2, 9500, 1188, 1188), L('p2', 'IDE BETA', 1, 4000, 500, 0), L('nDR <GAMMA>', 'DR <GAMMA>', 1, 8000, 1000, 0)], '2026-12');
    let t = await texte(page);
    r.check('taux et date viennent de la base', /12,5 % du prix, à partir du 01\/12\/2026/.test(t), true);
    r.check('un prescripteur par ligne, nom échappé', /IDE BETA/.test(t) && /DR <GAMMA>/.test(t) && /SFDE ALPHA/.test(t), true);
    r.check('déjà notée : plus de bouton', (await page.evaluate(() => [...document.querySelectorAll('#cahier-ristournes tbody tr')].map(x => (x.querySelector('button') ? 'N' : 'ok') + ':' + x.cells[0].innerText).join(' | '))), 'N:DR <GAMMA> | N:IDE BETA | ok:SFDE ALPHA');
    r.check('ce qui n’est pas compté est dit', /2 bilan\(s\) prénatal/.test(t) && /3 dossier\(s\) sans nom/.test(t), true);
    r.section('Noter');
    await page.locator('#cahier-ristournes tbody tr', { hasText: 'IDE BETA' }).locator('button').evaluate(b => b.click()); await page.waitForTimeout(150);
    r.check('un prescripteur', await appels(page), '2026-12:p2');
    await page.evaluate(() => noterRistourne(-1)); r.check('tout noter : seulement ce qui reste', await appels(page), '2026-12:p2 2026-12:nDR <GAMMA>');
    await page.evaluate(() => { window.__oui = false; return noterRistourne(-1); }); r.check('annuler : rien n’est envoyé', await appels(page), 'aucun');
    r.check('refus du serveur : dit clairement', await page.evaluate(async () => { window.__oui = true; window.__refus = true; await noterRistourne(1); const x = document.getElementById('toast').textContent; window.__refus = false; return /non notée/.test(x); }), true);
    r.section('Taux');
    const taux = await page.evaluate(async () => { __appels = []; const v = []; for (const s of ['25,5', '150', 'abc', null]) { window.prompt = () => s; await changerTauxRistourne(); } return __appels.filter(x => x[0] === 'definir_taux_ristourne').map(x => x[1].p_taux + ' ' + (x[1].p_depuis === new Date().toISOString().slice(0, 10))).join(); });
    r.check('25,5 accepté dès aujourd’hui ; 150, texte et annulation refusés', taux, '25.5 true');
    await montrer([], '2026-11'); r.check('mois d’avant la règle : rien', (await texte(page)).trim() || 'vide', 'vide');
    await page.evaluate(async () => { _cahierActif = 'jaune'; await chargerCahierJaune('2026-12'); }); await page.waitForTimeout(80);
    r.check('premier cahier : rien', (await texte(page)).trim() || 'vide', 'vide');
    r.check('aucune erreur page', errors.join(' | ') || 'aucune', 'aucune');
    page = await ouvrir('agent');
    await page.evaluate(l => { __data.lignes = l; return chargerCahierJaune('2026-12'); }, [L('p2', 'IDE BETA', 1, 4000, 500, 0)]); await page.waitForTimeout(80);
    r.check('autre compte : ni affichage, ni appel', (await texte(page)).trim() + await page.evaluate(() => __appels.some(x => x[0] === 'ristournes_cahier_noir')), 'false');
    const js = fs.readFileSync(path.join(__dirname, '..', 'js', 'ristournes-cahier.js'), 'utf8');
    r.check('aucun taux dans le code public', /taux\s*[:=]\s*\d/i.test(js), false);
    const s = r.summary(); process.exitCode = s.allPassed ? 0 : 1;
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { if (ctx) await ctx.close(); srv.close(); }
})();
