// ════════════════════════════════════════════════════════════════════
//  v13.285 — Ristournes calculées par le serveur, affichées sous le second
//  cahier ; « Noter » les ajoute dans Sous traitance, une seule fois.
//  v13.289 : même calcul sous le premier (hors BPN ; v13.290 : tous les prescripteurs).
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
        const rep = { get_cahier_noir: { colonnes: [{ id: 1, libelle: 'SFHG' }, { id: 2, libelle: 'SOUS TRAITANCE' }], ecritures: window.__ecr || [], lecture_seule: false }, get_cahier_jaune: { colonnes: [{ id: 1, libelle: 'EXTERNE' }], ecritures: [], lecture_seule: false },
          ristournes_cahier_jaune: window.__jaune || undefined, noter_ristournes_jaune: { ok: true, ecritures: 1, montant: 500 },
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
    r.check('taux et date viennent de la base', /12,5 % du prix, hors bilans prénatals, à partir du 01\/12\/2026/.test(t), true);
    r.check('un prescripteur par ligne, nom échappé', /IDE BETA/.test(t) && /DR <GAMMA>/.test(t) && /SFDE ALPHA/.test(t), true);
    r.check('déjà notée : plus de bouton', (await page.evaluate(() => [...document.querySelectorAll('#cahier-ristournes tbody tr')].map(x => (x.querySelector('button') ? 'N' : 'ok') + ':' + x.cells[0].innerText).join(' | '))), 'N:DR <GAMMA> | N:IDE BETA | ok:SFDE ALPHA');
    r.check('ce qui n’est pas compté est dit', /2 bilan\(s\) prénatal/.test(t) && /3 dossier\(s\) sans prescripteur/.test(t), true);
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

    r.section('v13.290 — Premier cahier : tous les prescripteurs, hors BPN');
    const jaune = async (lignes, mois) => { await page.evaluate(async ({ lignes, mois }) => { _cahierActif = 'jaune'; __appels = [];
      __jaune = lignes && { regles: [{ depuis: '2026-12-01', taux: 12.5 }], bpn: 4, hors_centre: 3, lignes }; await chargerCahierJaune(mois); }, { lignes, mois }); await page.waitForTimeout(80); };
    await jaune(null, '2026-12');
    r.check('base pas encore à jour : rien, sans erreur', (await texte(page)).trim() || 'vide', 'vide');
    await jaune([L('p7', 'IDE DELTA', 2, 10000, 1250, 0), L('p8', 'SFDE OMEGA', 1, 4000, 500, 500), L('nSFDE DEHORS', 'SFDE DEHORS', 1, 2000, 250, 0)], '2026-12');
    t = await texte(page);
    r.check('demande le calcul du premier cahier, pas du second', await page.evaluate(() => __appels.map(x => x[0]).filter(x => /^ristournes/.test(x)).join()), 'ristournes_cahier_jaune');
    r.check('titre : plus de limite au centre, hors bilans prénatals', /Ristournes des prescripteurs/i.test(t) && !/du centre/.test(t) && /hors bilans prénatals/.test(t), true);
    r.check('montant calculé affiché', /IDE DELTA/.test(t) && /Noter 1.250/.test(t), true);
    r.check('ce qui n’est pas compté est dit', /4 bilan\(s\) prénatal/.test(t) && /3 dossier\(s\) sans prescripteur \(venus d.eux-mêmes/.test(t), true);
    await page.evaluate(() => { __appels = []; __oui = true; return noterRistourne(-1); });
    r.check('noter : dans le premier cahier', await page.evaluate(() => __appels.filter(x => /^noter/.test(x[0])).map(x => x[0] + ':' + x[1].p_cle).join()), 'noter_ristournes_jaune:p7,noter_ristournes_jaune:nSFDE DEHORS');
    await jaune([], '2026-12'); r.check('aucun dossier : dit simplement', /Aucun dossier hors BPN/.test(await texte(page)), true);
    r.section('v13.289 — Second cahier : électrophorèse des BPN');
    await page.evaluate(async () => { _cahierActif = 'noir'; __ecr = [{ id: 1, jour: '2026-12-31', colonne_id: 1, montant: 20000, explication: 'TEST (0001-1226)', origine: 'manuelle' },
      { id: 2, jour: '2026-12-31', colonne_id: 2, montant: -700, explication: 'ELECTRO BPN 0001-1226', origine: 'electro_bpn', retire: false }]; await chargerCahierJaune('2026-12'); });
    const tab = await page.evaluate(() => document.getElementById('cahier-tableau').innerText);
    r.check('ligne visible, non retirée, et expliquée', /ELECTRO BPN 0001-1226/.test(tab) && /non retirée/.test(tab) && /retirée automatiquement pour chaque bilan/.test(tab), true);
    r.check('total du jour déduit', /19.300/.test(tab), true);
    await page.evaluate(() => ouvrirSaisieCahier('2026-12-31', 2));
    r.check('fenêtre : dit d’où vient la ligne', /avec le bilan prénatal du même dossier/.test(await page.evaluate(() => document.getElementById('cahier-modal').innerText)), true);
    await page.evaluate(() => { document.getElementById('cahier-modal').remove(); __ecr = []; });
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
