// ════════════════════════════════════════════════════════════════════
//  Ancien format de `_examens_coches` (v13.277).
//  Un dossier de juillet (0224-0726) garde ses examens cochés sous forme de
//  TABLEAU de libellés, et non d'objet {type: [libellés]}. Object.values() donne
//  alors des chaînes : `(chaîne || []).forEach` plantait « forEach is not a
//  function » et l'archive de juillet échouait à l'écran.
// ════════════════════════════════════════════════════════════════════
const fs = require('fs');
const { serve, openApp, createReporter } = require('./helpers');

const PORT = 8381;
const ANCIEN = {
  id: 284, type: 'Dossier', montant: 6500, created_at: '2026-07-14T10:15:00Z', created_by: 'agent1', prescripteur_id: 1, est_bpn: false,
  patient: { nom: 'ANCIEN FORMAT', dossier: '0224-0726', sexe: 'F', age: '30', date: '2026-07-14', medecin: 'Dr ALPHA',
             paiement_status: 'paye', paiement_infos: { agent: 'caisse1', date: '2026-07-14T10:20:00Z' } },
  resultats: { _types: ['Hématologie'],
               _examens_coches: ['NFS — Numération Formule Sanguine', 'Électrophorèse de l\'hémoglobine', 'TDR Paludisme'],
               'Hématologie': { 'GE - Résultat': 'Négatif' } },
};
const NORMAL = {
  id: 285, type: 'Dossier', montant: 3000, created_at: '2026-07-15T10:15:00Z', created_by: 'agent1', prescripteur_id: 1, est_bpn: false,
  patient: { nom: 'FORMAT COURANT', dossier: '0225-0726', sexe: 'F', age: '30', date: '2026-07-15', medecin: 'Dr ALPHA',
             paiement_status: 'paye', paiement_infos: { agent: 'caisse1', date: '2026-07-15T10:20:00Z' } },
  resultats: { _types: ['Hématologie'], _examens_coches: { 'Hématologie': ['NFS — Numération Formule Sanguine'] },
               'Hématologie': { 'GE - Résultat': 'Négatif' } },
};

(async () => {
  const srv = await serve(PORT);
  const r = createReporter('ANCIEN FORMAT DE _examens_coches (TABLEAU)');
  const o = await openApp({ role: 'admin', username: 'admin', port: PORT });
  try {
    const { page } = o;
    r.section('Fonctions de lecture');
    const lecture = await page.evaluate(([a, n]) => {
      const t = f => { try { return f(); } catch (e) { return 'ERREUR ' + e.message; } };
      return {
        regAncien: t(() => _regExamens(a.resultats)),
        regCourant: t(() => _regExamens(n.resultats)),
        elecAncien: t(() => _elecCochee(a.resultats)),
        elecCourant: t(() => _elecCochee(n.resultats)),
        tdrDemandeAncien: t(() => _tdrDemande(a.resultats)),
        tdrMentionneAncien: t(() => _tdrMentionne(a.resultats)),
        tdrCourant: t(() => _tdrMentionne(n.resultats)),
        chaineSeule: t(() => _tdrMentionne({ _examens_coches: { 'Hématologie': 'TDR Paludisme' } })),
        vide: t(() => _regExamens({})),
      };
    }, [ANCIEN, NORMAL]);
    r.check('registre : ancien format sans erreur', /ERREUR/.test(lecture.regAncien), false);
    r.check('registre : les trois examens listés', /NFS/.test(lecture.regAncien) && /lectro/i.test(lecture.regAncien) && /TDR/i.test(lecture.regAncien), true);
    r.check('registre : format courant inchangé', /NFS/.test(lecture.regCourant) && !/ERREUR/.test(lecture.regCourant), true);
    r.check('électrophorèse reconnue (ancien format)', lecture.elecAncien, true);
    r.check('électrophorèse absente (format courant)', lecture.elecCourant, false);
    r.check('TDR demandé reconnu (ancien format)', lecture.tdrDemandeAncien, true);
    r.check('TDR mentionné reconnu (ancien format)', lecture.tdrMentionneAncien, true);
    r.check('TDR absent (format courant)', lecture.tdrCourant, false);
    r.check('valeur en simple chaîne acceptée', lecture.chaineSeule, true);
    r.check('dossier sans examens : vide, sans erreur', lecture.vide, '');

    r.section('Archive de juillet avec ce dossier');
    await page.evaluate(([a, n]) => {
      const leger = d => Object.assign({}, d, { resultats: Object.fromEntries(Object.entries(d.resultats).filter(([k]) => k[0] === '_')) });
      _sb.rpc = async (nom, p) => {
        if (nom === 'get_resultats_light') return { data: [a, n].map(leger), error: null };
        if (nom === 'get_resultat_full') { const d = [a, n].find(x => x.id === p.p_id); return { data: d ? [d] : [], error: null }; }
        if (nom === 'etat_coffre') return { data: { configure: true, ouvert: true }, error: null };
        if (nom === 'get_prescripteurs') return { data: [{ id: 1, nom: 'Dr ALPHA', actif: true, taux_ristourne: 10 }], error: null };
        if (nom === 'noter_archive_mois' || nom === 'envoyer_archive_serveur' || nom === 'enregistrer_chiffres_mois') return { data: 'ok', error: null };
        return { data: [], error: null };
      };
    }, [ANCIEN, NORMAL]);
    await page.evaluate(() => refreshDB(true));
    const res = await page.evaluate(async () => {
      try { const x = await construireArchiveMois('2026-07'); return { ok: true, dossiers: x.info.nbDossiers, taille: x.blob.size }; }
      catch (e) { return { ok: false, erreur: e.message }; }
    });
    r.check('archive construite sans erreur', res.ok, true);
    if (!res.ok) console.log(res);
    r.check('les deux dossiers y sont', res.dossiers, 2);
    r.check('aucune erreur JS', o.errors.length, 0);
  } catch (e) {
    console.error(e);
    r.check('exécution sans exception', String(e && e.message || e), 'aucune');
  }
  await o.ctx.close();
  const s = r.summary();
  srv.close();
  process.exit(s.allPassed ? 0 : 1);
})();
