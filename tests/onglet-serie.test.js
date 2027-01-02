// ════════════════════════════════════════════════════════════════════
//  v13.292 — 1) Saisie en série : un onglet à elle seule.
//            2) Corriger un résultat : une case VIDÉE efface l'ancienne valeur
//               (goutte épaisse « Négatif » imprimée avec une densité de 200).
// ════════════════════════════════════════════════════════════════════
const { serve, openApp, createReporter } = require('./helpers');
const PORT = 8419;
const AUJ = new Date().toISOString().slice(0, 10);
const D = (id, nom, coches, res) => ({ id, type: 'Dossier', montant: 2000, created_at: AUJ + 'T09:00:00Z',
  patient: { nom, dossier: '' + id, sexe: 'M', age: '20', date: AUJ }, created_by: 'admin1', prescripteur_id: 1, est_bpn: false, restricted_by: null, deleted_at: null,
  resultats: Object.assign({ _types: Object.keys(coches), _facture_seule: !res, _examens_coches: coches, _examens_prix: {}, _montants: {} }, res || {}) });
const H = 'Hématologie', SE = 'Immuno-Sérologie', GE = 'Goutte épaisse (GE)', CRP = 'CRP — Protéine C-réactive';

(async () => {
  const r = createReporter('ONGLET « SAISIE EN SÉRIE » ET VALEUR EFFACÉE');
  const srv = await serve(PORT);
  const ouvrir = async (role, dossiers) => {
    const a = await openApp({ port: PORT, role, username: role === 'admin' ? 'admin1' : 'agent1', userId: 2 });
    await a.page.evaluate(d => {
      window.__base = d; window.__charges = 0; window.showConfirmModal = async () => true;
      const vrai = _sb.rpc.bind(_sb);
      _sb.rpc = async (nom, p) => {
        if (nom === 'get_resultats_light') { __charges++; return { data: __base.map(x => Object.assign({}, x, { resultats: Object.fromEntries(Object.entries(x.resultats).filter(([k]) => k[0] === '_')) })), error: null }; }
        if (nom === 'get_resultat_full') return { data: [__base.find(z => z.id === p.p_id)], error: null };
        if (nom === 'update_resultat') { const x = __base.find(z => z.id === p.p_id); x.resultats = p.p_resultats; return { data: x, error: null }; }
        return { data: nom === 'set_dossier_statut' ? 'ok' : [], error: null };
      };
    }, dossiers);
    await a.page.evaluate(() => refreshDB(true));
    return a;
  };
  const vue = page => page.evaluate(() => [...document.querySelectorAll('main > [id^="view-"]')].filter(e => e.style.display !== 'none').map(e => e.id).join());
  const taper = (page, id, v) => page.evaluate(([i, x]) => { const e = document.getElementById(i); e.focus(); e.value = x; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }, [id, v]);

  { r.section('Un onglet à part (agent)');
    const { ctx, page, errors } = await ouvrir('agent', [D(951, 'ALPHA', { [H]: [GE] }), D(952, 'BETA', { [SE]: [CRP] })]);
    r.check('bouton dans la barre du haut', await page.locator('#btn-nav-serie').isVisible(), true);
    await page.evaluate(() => showView('saisie'));
    await page.fill('#p_nom', 'PATIENT COMMENCE'); await page.fill('#p_age', '7');
    await page.evaluate(() => { document.getElementById('p_sexe').value = 'F'; const c = document.getElementById('ex_gly'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
    const fiche = () => page.evaluate(() => [p_nom.value, p_age.value, p_sexe.value, ex_gly.checked, ex_ge.checked, document.getElementById('fiche-identification').style.display].join('|'));
    const avant = await fiche(), charges = await page.evaluate(() => __charges);
    await page.click('#btn-nav-serie'); await page.waitForTimeout(500);
    r.check('écran de série seul à l\'écran', await vue(page), 'view-serie');
    r.check('onglet allumé', await page.evaluate(() => [...document.querySelectorAll('header .nav-btn.active')].map(b => b.dataset.view).join()), 'serie');
    r.check('les deux patients sont là', await page.evaluate(() => document.querySelectorAll('#grille-serie tr[data-doss]').length), 2);
    r.check('sans retélécharger tous les dossiers', await page.evaluate(() => __charges) - charges, 0);
    await taper(page, 'g_951_ge_gedens', '120');
    await page.evaluate(() => showView('historique')); await page.click('#btn-nav-serie'); await page.waitForTimeout(300);
    r.check('changer d\'onglet : ce qui est tapé reste', await page.evaluate(() => document.getElementById('g_951_ge_gedens').value), '120');
    r.check('mise à jour automatique retenue pendant ce temps', await page.evaluate(() => { showView('historique'); __majAuto.activite(0); const a = __majAuto.posteLibre(); ouvrirOngletSerie(); return a; }), false);
    await page.evaluate(() => grilleSaveAll()); await page.waitForTimeout(600);
    r.check('enregistré', await page.evaluate(() => { const h = __base[0].resultats['Hématologie']; return h['GE - Résultat'] + ' ' + h['GE - Densité parasitaire (/µL)']; }), 'Positif 120');
    await page.evaluate(() => showView('saisie'));
    r.check('fiche commencée dans « Nouvelle saisie » intacte', await fiche(), avant);
    await page.evaluate(() => ouvrirGrilleDossier(951)); await page.waitForTimeout(500);
    r.check('« Modifier un résultat » : dans l\'onglet', await vue(page) + ' ' + await page.evaluate(() => document.querySelectorAll('#grille-serie tr[data-doss]').length), 'view-serie 1');
    await page.evaluate(() => fermerGrille());
    r.check('« Terminer » revient d\'où l\'on vient', await vue(page), 'view-saisie');
    await page.click('#btn-nav-serie'); await page.waitForTimeout(400);
    r.check('puis l\'onglet reprend la liste du jour', await page.evaluate(() => [_grilleDate === _grilleJourLocal(), _grilleInclureSaisis, _grilleFocusId].join()), 'true,false,');
    await page.reload(); await page.waitForTimeout(1500);
    r.check('rechargement : on revient sur l\'onglet', await vue(page), 'view-serie');
    r.check('aucune erreur', errors.join(' | ') || 'aucune', 'aucune');
    await ctx.close(); }

  { r.section('Qui n\'y a pas droit');
    for (const role of ['caissier', 'spectateur']) {
      const { ctx, page } = await openApp({ port: PORT, role, username: role, userId: 3 });
      await page.evaluate(() => showView('serie'));
      r.check(role, await page.locator('#btn-nav-serie').isVisible() + ' ' + /serie/.test(await vue(page)), 'false false');
      await ctx.close();
    } }

  { r.section('Corriger : la case vidée efface l\'ancienne valeur');
    const { ctx, page, errors } = await ouvrir('admin', [
      D(961, 'GAMMA', { [H]: [GE] }, { _saisi_serie: { ge: true }, [H]: { 'GE - Résultat': 'Positif', 'GE - Densité parasitaire (/µL)': '200', 'GE - Espèce': 'Plasmodium falciparum', 'Note libre': 'à garder' } }),
      D(962, 'DELTA', { [H]: ['NFS — Numération Formule Sanguine'] }, { _saisi_serie: { nfs: true }, [H]: {
        'Globules blancs (GB)': { valeur: '6', unite: '10³/µL', interp: 'Normal' }, 'Hémoglobine (Hb)': { valeur: '11', unite: 'g/dL', interp: 'Bas' }, 'Plaquettes': { valeur: '999', unite: '10³/µL', interp: 'Élevé' } } })]);
    const corriger = async (id, actions) => { await page.evaluate(i => ouvrirGrilleDossier(i), id); await page.waitForTimeout(600);
      for (const [c, v] of actions) await taper(page, 'g_' + id + '_' + c, v);
      await page.evaluate(i => { const c = document.getElementById('gsel_' + i); c.checked = true; grilleSelToggle(i); return grilleSaveAll(); }, id); await page.waitForTimeout(500); };
    const hema = i => page.evaluate(n => __base[n].resultats['Hématologie'], i);
    await corriger(961, [['ge_gedens', ''], ['ge_geres', 'Négatif']]);
    let h = await hema(0);
    r.check('densité vidée puis Négatif', h['GE - Résultat'] + '/' + h['GE - Densité parasitaire (/µL)'] + '/' + h['GE - Espèce'], 'Négatif//');
    r.check('le reste du dossier est gardé', h['Note libre'], 'à garder');
    r.check('plus de densité sur le compte rendu', await page.evaluate(async () => { const x = getDB().find(z => z.id === 961); await ensureFull(x); const t = await crBuildHTML(x); return /Négatif/.test(t) + ' ' + /Densité parasitaire/.test(t); }), 'true false');
    await corriger(961, [['ge_gedens', '300']]); await corriger(961, [['ge_geres', 'Négatif']]);
    h = await hema(0);
    r.check('Négatif choisi directement : la densité part aussi', h['GE - Résultat'] + '/' + h['GE - Densité parasitaire (/µL)'], 'Négatif/');
    await corriger(962, [['nfs_plt', '']]);
    h = await hema(1);
    r.check('autre examen : plaquettes vidées, le reste intact', [(h['Plaquettes'] || {}).valeur, h['Hémoglobine (Hb)'].valeur, h['Globules blancs (GB)'].valeur].join('|'), '|11|6');
    await corriger(962, [['nfs_hb', '12']]);
    h = await hema(1);
    r.check('corriger une valeur : les autres restent', h['Hémoglobine (Hb)'].valeur + '|' + h['Globules blancs (GB)'].valeur, '12|6');
    r.section('Formulaire complet');
    r.check('Négatif vide densité et espèce ; densité remet Positif', await page.evaluate(() => {
      const e = x => document.getElementById(x), c = x => e(x).dispatchEvent(new Event('change', { bubbles: true }));
      e('ge_densite').value = '500'; e('ge_espece').selectedIndex = 1; e('ge_result').value = 'Négatif'; c('ge_result');
      const a = e('ge_densite').value + e('ge_espece').value; e('ge_densite').value = '80'; c('ge_densite'); return a + '|' + e('ge_result').value; }), '|Positif');
    r.check('aucune erreur', errors.join(' | ') || 'aucune', 'aucune');
    await ctx.close(); }
  const s = r.summary(); srv.close(); process.exit(s.allPassed ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
