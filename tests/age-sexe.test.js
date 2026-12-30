// ════════════════════════════════════════════════════════════════════
//  v13.284 — Âge et sexe demandés quand ils manquent : sans âge, un
//  nourrisson est jugé avec les valeurs normales de l'adulte.
// ════════════════════════════════════════════════════════════════════
const { serve, openApp, createReporter } = require('./helpers');

(async () => {
  const r = createReporter('ÂGE ET SEXE DU PATIENT');
  const srv = await serve(8404);
  const { ctx, page, errors } = await openApp({ role: 'agent', username: 'agent1', port: 8404, demanderAgeSexe: true, rpc: { completer_age_sexe: 'ok' } });
  // Ouvre la fenêtre, exécute les gestes, renvoie la réponse.
  const repondre = async (patient, gestes) => {
    await page.evaluate(p => { window.__r = undefined; demanderAgeSexe(p).then(x => { window.__r = x; }); }, patient);
    await gestes(page); await page.waitForTimeout(30);
    return page.evaluate(() => JSON.stringify(window.__r) + (document.getElementById('modal-age-sexe') ? ' ouverte: ' + document.getElementById('as-err').textContent : ''));
  };
  const cl = s => page.click('#modal-age-sexe ' + s);
  try {
    r.section('La fenêtre');
    r.check('34 ans, féminin', await repondre({ nom: 'ESSAI' }, async () => { await page.keyboard.type('34'); await cl('[data-s=F]'); await cl('[data-ok]'); }), '{"age":"34","sexe":"F","inconnu":false}');
    r.check('« BB … » : l’unité est déjà « mois »', await repondre({ nom: 'BB ESSAI' }, async () => { await page.keyboard.type('7'); await cl('[data-s=M]'); await page.keyboard.press('Tab'); await cl('[data-ok]'); }), '{"age":"7 mois","sexe":"M","inconnu":false}');
    r.check('jours', await repondre({ nom: 'X' }, async () => { await page.keyboard.type('12'); await cl('[data-u=jours]'); await cl('[data-s=M]'); await cl('[data-ok]'); }), '{"age":"12 jours","sexe":"M","inconnu":false}');
    r.check('sexe déjà connu : seul l’âge est demandé', await repondre({ nom: 'X', sexe: 'F' }, async () => { const n = await page.locator('#modal-age-sexe [data-s]').count(); await page.keyboard.type(String(40 + n)); await page.keyboard.press('Enter'); }), '{"age":"40","sexe":"F","inconnu":false}');
    r.check('340 ans : refusé, fenêtre gardée', /undefined ouverte: Vérifiez l'âge/.test(await repondre({ nom: 'X' }, async () => { await page.keyboard.type('340'); await cl('[data-s=F]'); await cl('[data-ok]'); })), true);
    r.check('« Je ne sais pas » garde ce qui est connu', await repondre({ nom: 'X' }, async () => { await cl('[data-s=F]'); await cl('[data-inconnu]'); }), '{"age":"","sexe":"F","inconnu":true}');
    r.check('Échap : annulé', await repondre({ nom: 'X' }, async () => { await page.keyboard.press('Escape'); }), 'null');
    r.check('nom échappé', await repondre({ nom: '<img src=x onerror=window.__x=1>' }, async () => { await cl('[data-inconnu]'); }) && await page.evaluate(() => window.__x || 'ok'), 'ok');

    r.section('Nouveau dossier');
    const fiche = await page.evaluate(async () => {
      document.getElementById('p_age').value = ''; document.getElementById('p_sexe').value = '';
      const p = { nom: 'BB ESSAI', age: '', sexe: '' }, f = assurerAgeSexe(p);
      document.getElementById('as-age').value = '5'; document.querySelector('#modal-age-sexe [data-s=M]').click(); document.querySelector('#modal-age-sexe [data-ok]').click();
      const ok = await f, pr = getPatientProfile();
      return [ok, p.age, p.sexe, ageSaisi(), pr.tranche].join('|');
    });
    r.check('la fiche est remplie et passe aux normes du nourrisson', fiche, 'true|5 mois|M|5 mois|NOURR');
    r.check('déjà complet : aucune question', await page.evaluate(async () => { const o = await assurerAgeSexe({ nom: 'X', age: '3', sexe: 'F' }); return o + ' ' + !!document.getElementById('modal-age-sexe'); }), 'true false');

    r.section('Dossier existant (même encaissé)');
    const exist = await page.evaluate(async () => {
      const appels = [], vrai = window._rpcAvecDelai; window._rpcAvecDelai = async (n, a) => { appels.push([n, a.p_id, a.p_age, a.p_sexe].join(',')); return { data: window.__rep || 'ok' }; };
      const rec = { id: 77, patient: { nom: 'X', age: '', sexe: 'F' } }, p = { nom: 'X', age: '', sexe: 'F' };
      const f = assurerAgeSexeResultats(rec, p); document.getElementById('as-age').value = '2,5'; document.querySelector('#modal-age-sexe [data-ok]').click(); const ok = await f;
      window.__rep = 'forbidden'; const rec2 = { id: 78, patient: { nom: 'Y', age: '', sexe: 'M' } };
      const ok2 = await assurerAgeSexeResultats(rec2, { nom: 'Y', age: '8', sexe: 'M' }); window._rpcAvecDelai = vrai; window.__rep = null;
      return [ok, rec.patient.age, !!rec.patient.age_complete_le, ok2, rec2.patient.age || 'vide', appels.join(' ')].join('|');
    });
    r.check('envoyé à la base ; un refus n’empêche pas les résultats', exist, 'true|2.5|true|true|vide|completer_age_sexe,77,2.5,F completer_age_sexe,78,8,M');

    r.section('Saisie en série');
    const serie = await page.evaluate(() => [{ id: 1, patient: {} }, { id: 2, patient: { age: '3', sexe: '' } }, { id: 3, patient: { age: '3', sexe: 'F' } }].map(x => (/>([^<]+)<\/button>/.exec(grilleAgeSexeHtml(x)) || [])[1] || '-').join('|'));
    r.check('bouton sur les lignes incomplètes seulement', serie, 'Âge et sexe ?|Sexe ?|-');

    r.section('Compte rendu : âge ajouté après la saisie');
    const cr = await page.evaluate(async () => {
      const d = le => ({ id: 9, type: 'Dossier', montant: 0, patient: Object.assign({ nom: 'X', dossier: '1', sexe: 'M', age: '8 mois' }, le ? { age_complete_le: '2026-12-30' } : {}),
        resultats: { _types: ['Hématologie'], _examens_coches: { 'Hématologie': ['NFS — Numération Formule Sanguine'] }, 'Hématologie': { 'Globules blancs (GB)': { valeur: '14', unite: '10³/µL', interp: 'Élevé' } } } });
      const an = async x => /cr-ano">14/.test(await crBuildHTML(x)); return await an(d(false)) + ' ' + await an(d(true));
    });
    r.check('GB 14 chez un nourrisson : n’est plus signalé', cr, 'true false');
    r.check('aucune erreur page', errors.join(' | ') || 'aucune', 'aucune');
    const s = r.summary(); process.exitCode = s.allPassed ? 0 : 1;
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { await ctx.close(); srv.close(); }
})();
