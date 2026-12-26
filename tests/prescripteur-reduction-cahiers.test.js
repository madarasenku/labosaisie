// ════════════════════════════════════════════════════════════════════
//  v13.279 — trois corrections demandées :
//   1) Cahiers jaune et noir : chaque colonne a SA numérotation (1, 2, 3…).
//   2) Modifier la fiche d'un dossier avec réduction : la réduction reste
//      (elle retombait sur « Aucun » et l'enregistrement l'effaçait).
//   3) Prescripteur obligatoire ; « EXTERNE » exige le nom du prescripteur,
//      qui n'est plus remplacé par le mot « EXTERNE ».
// ════════════════════════════════════════════════════════════════════
const { serve, openApp, createReporter } = require('./helpers');

const PORT = 8382;
const PRESCS = [
  { id: 1, nom: 'DR ALPHA', actif: true, taux_ristourne: 10, structure: 'CPMI' },
  { id: 2, nom: 'DR BETA', actif: true, taux_ristourne: 5, structure: 'CPMI' },
  { id: 56, nom: 'EXTERNE', actif: true, taux_ristourne: 0, structure: '' },
];

(async () => {
  const srv = await serve(PORT);
  const r = createReporter('NUMÉROTATION PAR COLONNE · RÉDUCTION À LA MODIFICATION · PRESCRIPTEUR OBLIGATOIRE');
  const o = await openApp({ role: 'admin', username: 'admin', port: PORT,
    rpc: { get_prescripteurs: PRESCS, get_tarifs: {}, get_examens_custom: [] } });
  const { page } = o;
  try {
    // ── 1) Cahiers ─────────────────────────────────────────────────
    r.section('Cahiers : une numérotation par colonne');
    const numeros = await page.evaluate(() => {
      showView('cahier');
      const zone = document.getElementById('cahier-tableau');
      _cahierData = {
        lecture_seule: false,
        colonnes: [{ id: 1, libelle: 'SFPMI' }, { id: 2, libelle: 'SFHG' }, { id: 3, libelle: 'SOUS TRAITANCE' }],
        ecritures: [
          { id: 10, jour: '2026-12-02', colonne_id: 2, montant: 20000, explication: 'ALPHA' },
          { id: 11, jour: '2026-12-01', colonne_id: 3, montant: -3000, explication: 'Electro' },
          { id: 12, jour: '2026-12-03', colonne_id: 2, montant: 20000, explication: 'BETA' },
          { id: 13, jour: '2026-12-03', colonne_id: 3, montant: -1000, explication: 'IDE kone' },
          { id: 14, jour: '2026-12-01', colonne_id: 1, montant: 10000, explication: 'GAMMA' },
          { id: 15, jour: '2026-12-05', colonne_id: 2, montant: 20000, explication: 'DELTA' },
        ],
      };
      _cahierMois = '2026-12';
      renderCahierJaune();
      const lire = nom => [...zone.querySelectorAll('div[title="Cliquer pour modifier"], td div')]
        .filter(d => d.textContent.indexOf(nom) !== -1 && /^\d+\./.test(d.textContent.trim()))
        .map(d => d.textContent.trim().split('.')[0]);
      return { alpha: lire('ALPHA'), beta: lire('BETA'), delta: lire('DELTA'), gamma: lire('GAMMA'), electro: lire('Electro'), ide: lire('IDE kone') };
    });
    r.check('SFHG : ALPHA n°1', numeros.alpha[0], '1');
    r.check('SFHG : BETA n°2', numeros.beta[0], '2');
    r.check('SFHG : DELTA n°3', numeros.delta[0], '3');
    r.check('SFPMI : GAMMA n°1 (sa propre série)', numeros.gamma[0], '1');
    r.check('SOUS TRAITANCE : Electro n°1', numeros.electro[0], '1');
    r.check('SOUS TRAITANCE : IDE n°2', numeros.ide[0], '2');

    // ── 2) Réduction à la modification ─────────────────────────────
    r.section('Réduction : conservée à l\'ouverture de la modification');
    const prefill = await page.evaluate(() => {
      const lire = patient => { _prefillReduction(patient); calcFicheTotal();
        return { type: document.getElementById('remise-type').value, valeur: document.getElementById('remise-valeur').value,
                 demandeur: document.getElementById('remise-demandeur').value }; };
      return {
        montant: lire({ remise_type: 'remise_montant', remise_valeur: 2000, remise_montant: -2000, remise_demandee_par: 'DR ALPHA' }),
        pct: lire({ remise_type: 'remise_pct', remise_valeur: 50, remise_montant: -10000 }),
        supp: lire({ remise_type: 'supp_montant', remise_valeur: 500, remise_montant: 500 }),
        suppPct: lire({ remise_type: 'supp_pct', remise_valeur: 10, remise_montant: 300 }),
        ancien: lire({ remise_type: 'montant', remise_valeur: 1000, remise_montant: -1000 }),
        sansType: lire({ remise_montant: -1500 }),
        aucune: lire({}),
      };
    });
    r.check('réduction en FCFA conservée', prefill.montant.type + ' ' + prefill.montant.valeur, 'remise_montant 2000');
    r.check('« demandé par » conservé', prefill.montant.demandeur, 'DR ALPHA');
    r.check('réduction en % conservée', prefill.pct.type + ' ' + prefill.pct.valeur, 'remise_pct 50');
    r.check('supplément en FCFA conservé', prefill.supp.type + ' ' + prefill.supp.valeur, 'supp_montant 500');
    r.check('supplément en % conservé', prefill.suppPct.type + ' ' + prefill.suppPct.valeur, 'supp_pct 10');
    r.check('ancien format « montant » reconnu', prefill.ancien.type + ' ' + prefill.ancien.valeur, 'remise_montant 1000');
    r.check('montant sans type : déduit du signe', prefill.sansType.type + ' ' + prefill.sansType.valeur, 'remise_montant 1500');
    r.check('sans réduction : « Aucun »', prefill.aucune.type + ' ' + prefill.aucune.valeur, 'aucune 0');
    // Bout en bout : la réduction survit à l'ouverture puis à l'enregistrement.
    const bout = await page.evaluate(() => {
      _prefillReduction({ remise_type: 'remise_montant', remise_valeur: 2000, remise_montant: -2000, remise_demandee_par: 'X' });
      const p = {}; const montant = _appliquerRemisePatient(p, 6500);
      return { montant, type: p.remise_type, valeur: p.remise_valeur, total: p.remise_montant };
    });
    r.check('enregistrement : réduction toujours −2000', bout.montant, -2000);
    r.check('enregistrement : type conservé', bout.type, 'remise_montant');

    // ── 3) Prescripteur ───────────────────────────────────────────
    r.section('Prescripteur : le nom d\'un externe ne s\'efface plus');
    await page.evaluate(async () => { await loadPrescripteurs(); showView('saisie'); });
    await page.waitForTimeout(400);
    const etat = (champ) => page.evaluate(c => document.getElementById(c).value, champ);
    const choisir = id => page.evaluate(i => { const s = document.getElementById('p_prescripteur_id'); s.value = i; onPrescripteurChange(); }, String(id));
    const taper = t => page.evaluate(v => { const m = document.getElementById('p_medecin'); m.value = v; m.dispatchEvent(new Event('input', { bubbles: true })); }, t);
    await choisir(1);
    r.check('prescripteur du centre : son nom est repris', await etat('p_medecin'), 'DR ALPHA');
    await choisir(56);
    r.check('on passe à EXTERNE : le nom du précédent est effacé', await etat('p_medecin'), '');
    r.check('invite à saisir le nom', await page.evaluate(() => /EXTERNE.*obligatoire/i.test(document.getElementById('p_medecin').placeholder)), true);
    await taper('SFDE AMANGOUA');
    await choisir(56);
    r.check('EXTERNE re-choisi : le nom saisi reste', await etat('p_medecin'), 'SFDE AMANGOUA');
    // Rouvrir un dossier externe (nom chargé, puis prescripteur appliqué).
    await page.evaluate(() => { document.getElementById('p_medecin').value = 'SF KOUAME'; const s = document.getElementById('p_prescripteur_id'); s.value = '56'; onPrescripteurChange(); });
    r.check('dossier externe rouvert : « SF KOUAME » reste', await etat('p_medecin'), 'SF KOUAME');
    await page.evaluate(() => { document.getElementById('p_medecin').value = 'EXTERNE'; onPrescripteurChange(); });
    r.check('ancien dossier dont le nom était « EXTERNE » : à ressaisir', await etat('p_medecin'), '');
    await choisir(2);
    r.check('retour à un prescripteur du centre : son nom', await etat('p_medecin'), 'DR BETA');

    r.section('Prescripteur obligatoire');
    const valider = () => page.evaluate(() => { window.__toasts = []; const t0 = window.toast; window.toast = (m, k) => { window.__toasts.push(m); }; const ok = validerPrescripteur(); window.toast = t0; return { ok, msg: window.__toasts[0] || '' }; });
    await page.evaluate(() => { const s = document.getElementById('p_prescripteur_id'); s.value = ''; document.getElementById('p_medecin').value = ''; });
    let v = await valider();
    r.check('aucun prescripteur : refusé', v.ok, false);
    r.check('message clair', /Choisissez le prescripteur/.test(v.msg), true);
    await choisir(56);
    v = await valider();
    r.check('EXTERNE sans nom : refusé', v.ok, false);
    r.check('message : nom du prescripteur externe', /saisissez son nom/.test(v.msg), true);
    await taper('EXTERNE');
    v = await valider();
    r.check('EXTERNE avec le seul mot « EXTERNE » : refusé', v.ok, false);
    await taper('DR YAO');
    v = await valider();
    r.check('EXTERNE avec un nom : accepté', v.ok, true);
    await choisir(1);
    v = await valider();
    r.check('prescripteur du centre : accepté', v.ok, true);
    r.check('étoile sur le libellé', await page.evaluate(() => !!document.querySelector('label .req') && [...document.querySelectorAll('label')].some(l => /Médecin prescripteur\s*\*/.test(l.textContent))), true);

    r.section('Enregistrement de la fiche d\'accueil');
    let enregistre = 0;
    await page.evaluate(() => {
      window.__rpcs = [];
      const ancien = _sb.rpc.bind(_sb);
      _sb.rpc = async (n, p) => { window.__rpcs.push(n); return ancien(n, p); };
      window.showConfirmModal = async () => true;
      document.getElementById('p_nom').value = 'PATIENT ESSAI';
      document.getElementById('p_date').value = '2026-12-20';
      const nfs = document.getElementById('ex_nfs'); if (nfs) { nfs.checked = true; calcFicheTotal(); }
    });
    await page.evaluate(() => { const s = document.getElementById('p_prescripteur_id'); s.value = ''; document.getElementById('p_medecin').value = ''; });
    await page.evaluate(() => enregistrerFicheIdentif());
    enregistre = await page.evaluate(() => window.__rpcs.filter(n => /insert|enregistrer_dossier|save/i.test(n) && n !== 'enregistrer_chiffres_mois').length);
    r.check('sans prescripteur : rien n\'est envoyé', enregistre, 0);
    await choisir(56);
    await page.evaluate(() => enregistrerFicheIdentif());
    enregistre = await page.evaluate(() => window.__rpcs.filter(n => /insert|enregistrer_dossier|save/i.test(n) && n !== 'enregistrer_chiffres_mois').length);
    r.check('EXTERNE sans nom : rien n\'est envoyé', enregistre, 0);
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
