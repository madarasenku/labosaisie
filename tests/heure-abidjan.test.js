// ════════════════════════════════════════════════════════════════════
//  Heure d'Abidjan (v13.274) — le poste (permanence / garde), la journée de
//  service et l'heure affichée ne dépendent plus du fuseau de l'appareil.
//  Cas réel : un observateur dont l'appareil est en UTC+1 (France, l'hiver)
//  voyait la permanence du 03/12 à 80 500 au lieu de 90 000 : les dossiers
//  saisis à 16:11 et 16:13 (heure d'Abidjan) passaient en « garde ».
//  Le fuseau est imposé au navigateur par la variable TZ, relue à chaque
//  lancement de Chromium.
// ════════════════════════════════════════════════════════════════════
const { serve, openApp, createReporter } = require('./helpers');

const PORT = 8379;
// Dossiers du 03/12 visibles par un observateur : [heure Abidjan, montant]
const DOSSIERS = [['08:05',1500],['08:22',3000],['08:23',3000],['08:39',6500],['09:24',6500],['09:52',6500],['09:54',6500],
  ['09:57',3000],['09:57',1500],['11:07',6500],['11:08',6500],['11:15',3000],['12:09',6500],['12:30',6500],['13:01',3500],
  ['13:34',6500],['14:24',3500],['16:11',6500],['16:13',3000],['19:54',6500],['19:55',3000],['20:13',10000],['22:34',3000]];

(async () => {
  const srv = await serve(PORT);
  const r = createReporter('HEURE D\'ABIDJAN — même résultat sur tous les fuseaux');
  const tzAvant = process.env.TZ;
  let erreurs = [];
  try {
    for (const tz of ['Africa/Abidjan', 'Europe/Paris', 'America/Los_Angeles', 'Pacific/Auckland']) {
      process.env.TZ = tz;
      const { ctx, page, errors } = await openApp({ role: 'spectateur', username: 'obs', port: PORT });
      const res = await page.evaluate(d => {
        const o = { tz: Intl.DateTimeFormat().resolvedOptions().timeZone, perm: 0, garde: 0 };
        d.forEach(([h, m]) => { const p = posteDossier({ savedAt: '2026-12-03T' + h + ':00Z', patient: { date: '2026-12-03' } });
          o[p === 'Permanence' ? 'perm' : 'garde'] += m; });
        const j = (savedAt, date) => { const x = posteInfoDossier({ savedAt, patient: date ? { date } : {} }); return x.poste + ' ' + x.jour; };
        o.minuit = j('2026-12-04T00:01:00Z', '2026-12-03');   // saisi à 00:01, daté de la veille
        o.matin = j('2026-12-04T07:55:00Z', '2026-12-04');    // 07:55 → garde de la veille
        o.huit = j('2026-12-04T08:00:00Z', '2026-12-04');
        o.finPerm = j('2026-12-04T16:29:00Z', '2026-12-04') + ' | ' + j('2026-12-04T16:30:00Z', '2026-12-04');
        o.mois = moisServiceLigne({ created_at: '2026-12-01T01:00:00Z', patient: { date: '2026-12-01' } });
        o.heure = heureEnregistrement({ savedAt: '2026-12-03T16:11:00Z', patient: { date: '2026-12-03' } });
        o.heureNuit = heureEnregistrement({ savedAt: '2026-12-04T00:01:00Z', patient: { date: '2026-12-03' } });
        o.plus = _jourPlus('2026-12-31', 1) + ' ' + _jourPlus('2026-03-01', -1) + ' ' + _jourPlus('2026-12-03', 0);
        o.jourDe = _jourLocal(new Date('2026-12-03T23:30:00Z')) + ' ' + _jourLocal(new Date('2026-12-04T00:30:00Z'));
        // « maintenant » : doit suivre l'heure UTC, quel que soit le fuseau
        const n = new Date();
        const attenduJour = n.toISOString().slice(0, 10);
        o.jourOk = _jourLocal() === attenduJour;
        const plage = calcPlagePeriode('jour', 0);
        o.periodeOk = plage.from === attenduJour && plage.to === attenduJour;
        const min = n.getUTCHours() * 60 + n.getUTCMinutes();
        o.serviceOk = _jourServiceCourant() === (min < 480 ? _jourPlus(attenduJour, -1) : attenduJour);
        return o;
      }, DOSSIERS);
      r.section(res.tz);
      r.check('permanence du 03/12 (observateur)', res.perm, 90000);
      r.check('garde du 03/12 (observateur)', res.garde, 22500);
      r.check('00:01 daté de la veille → garde de la veille', res.minuit, 'Garde 2026-12-03');
      r.check('07:55 → garde de la veille', res.matin, 'Garde 2026-12-03');
      r.check('08:00 → permanence du jour', res.huit, 'Permanence 2026-12-04');
      r.check('16:29 permanence, 16:30 garde', res.finPerm, 'Permanence 2026-12-04 | Garde 2026-12-04');
      r.check('mois de service au 1er à 01:00', res.mois, '2026-11');
      r.check('heure affichée : 16:11 Abidjan', res.heure, '16:11');
      r.check('heure affichée : 00:01 le 04/12 (dossier daté du 03)', res.heureNuit, 'le 04/12/2026 à 00:01');
      r.check('jour + 1 / − 1 (fin d\'année, 1er mars)', res.plus, '2027-01-01 2026-02-28 2026-12-03');
      r.check('jour d\'un instant (23:30 UTC / 00:30 UTC)', res.jourOk && res.jourDe, '2026-12-03 2026-12-04');
      r.check('« aujourd\'hui » = date d\'Abidjan', res.jourOk, true);
      r.check('période « jour » = date d\'Abidjan', res.periodeOk, true);
      r.check('journée de service en cours = Abidjan', res.serviceOk, true);
      erreurs = erreurs.concat(errors);
      await ctx.close();
    }
    r.check('aucune erreur JS', erreurs.length, 0);
    if (erreurs.length) console.log(erreurs.slice(0, 3));
  } catch (e) {
    console.error(e);
    r.check('exécution sans exception', String(e && e.message || e), 'aucune');
  } finally {
    if (tzAvant === undefined) delete process.env.TZ; else process.env.TZ = tzAvant;
  }
  const s = r.summary();
  srv.close();
  process.exit(s.allPassed ? 0 : 1);
})();
