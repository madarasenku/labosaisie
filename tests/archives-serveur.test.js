// ════════════════════════════════════════════════════════════════════
//  Archives gardées sur le serveur (v13.276).
//  Quand l'archive d'un mois est faite, l'application envoie d'elle-même le ZIP
//  (par morceaux) et les chiffres du mois au serveur ; rien n'est chargé à
//  l'ouverture de l'écran (résumés seulement) ; le ZIP ne se télécharge que
//  sur clic ; les chiffres d'un mois supprimé de l'application s'ouvrent
//  depuis un bandeau des Statistiques.
// ════════════════════════════════════════════════════════════════════
const fs = require('fs');
const os = require('os');
const path = require('path');
const { serve, openApp, createReporter } = require('./helpers');

const PORT = 8379;
const GE = {
  _types: ['Hématologie'],
  _examens_coches: { 'Hématologie': ['Goutte épaisse / TDR Paludisme'] },
  'Hématologie': { 'GE - Résultat': 'Négatif' },
};
const D = (id, quand, nom, dossier, montant) => ({
  id, type: 'Dossier', montant, created_at: quand, created_by: 'agent1', prescripteur_id: 1, est_bpn: false,
  patient: { nom, dossier, sexe: 'F', age: '30', date: quand.slice(0, 10), medecin: 'Dr ALPHA',
             paiement_status: 'paye', paiement_infos: { agent: 'caisse1', date: quand } },
  resultats: GE,
});
const DOSSIERS = [
  D(301, '2026-09-03T10:15:00Z', 'DIARRA ROKIA', '0101-0926', 5000),
  D(302, '2026-09-04T11:00:00Z', 'KOUASSI AMA', '0102-0926', 3000),
];

// Mémoire du « serveur » simulé : morceaux reçus, chiffres reçus, appels.
async function ouvrir(options) {
  const o = await openApp({ role: (options && options.role) || 'admin', username: 'admin', port: PORT });
  await o.page.evaluate(({ dossiers, coffreOuvert, scenario }) => {
    const leger = d => Object.assign({}, d, { resultats: Object.fromEntries(Object.entries(d.resultats).filter(([k]) => k[0] === '_')) });
    window.__srv = { parties: {}, chiffres: null, appels: [], essais: {} };
    window.__scenario = scenario || {};
    _sb.rpc = async (n, p) => {
      const S = window.__srv;
      S.appels.push(n);
      if (n === 'get_resultats_light') return { data: dossiers.map(leger), error: null };
      if (n === 'get_resultat_full') { const d = dossiers.find(x => x.id === p.p_id); return { data: d ? [d] : [], error: null }; }
      if (n === 'get_restriction_status' || n === 'get_deleted_status') return { data: [], error: null };
      if (n === 'list_clotures') return { data: [], error: null };
      if (n === 'get_prescripteurs') return { data: [{ id: 1, nom: 'Dr ALPHA', actif: true, taux_ristourne: 10, structure: 'Clinique' }], error: null };
      if (n === 'etat_coffre') return { data: { configure: true, ouvert: coffreOuvert }, error: null };
      if (n === 'noter_archive_mois') return { data: 'ok', error: null };
      if (n === 'envoyer_archive_serveur') {
        S.essais[p.p_partie] = (S.essais[p.p_partie] || 0) + 1;
        if (window.__scenario.coupureAvant === p.p_partie && S.essais[p.p_partie] === 1) return { data: null, error: { message: 'Failed to fetch' } };
        if (window.__scenario.refus) return { data: window.__scenario.refus, error: null };
        S.parties[p.p_partie] = p;
        return { data: 'ok', error: null };
      }
      if (n === 'enregistrer_chiffres_mois') {
        if (window.__scenario.refusChiffres) return { data: window.__scenario.refusChiffres, error: null };
        S.chiffres = p; return { data: 'ok', error: null };
      }
      if (n === 'liste_archives_serveur') return { data: window.__scenario.liste || [], error: null };
      if (n === 'lire_archive_serveur') {
        const q = S.parties[p.p_partie];
        return q ? { data: { donnees: q.p_donnees, nb_parties: q.p_nb_parties, nom: q.p_nom }, error: null } : { data: { erreur: 'absente' }, error: null };
      }
      if (n === 'get_chiffres_mois') return S.chiffres ? { data: { resume: S.chiffres.p_resume, page: S.chiffres.p_page }, error: null } : { data: { erreur: 'absente' }, error: null };
      if (n === 'liste_chiffres_mois') return { data: (window.__scenario.moisChiffres || []).map(m => ({ mois: m })), error: null };
      return { data: [], error: null };
    };
  }, Object.assign({ dossiers: DOSSIERS, coffreOuvert: true, scenario: {} }, options));
  await o.page.evaluate(() => refreshDB(true));
  return o;
}

async function telecharger(page, appel) {
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.evaluate(appel);
  const d = await dl;
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'archive-srv-')), d.suggestedFilename());
  await d.saveAs(f);
  return f;
}

(async () => {
  const srv = await serve(PORT);
  const r = createReporter('ARCHIVES GARDÉES SUR LE SERVEUR');
  let erreurs = [];
  try {
    {
      r.section('Archive du mois : téléchargée ET envoyée au serveur');
      const { ctx, page, errors } = await ouvrir({});
      const f = await telecharger(page, () => telechargerArchiveMois('2026-09'));
      const zip = fs.readFileSync(f);
      const S = await page.evaluate(() => window.__srv);
      const nums = Object.keys(S.parties).map(Number).sort((a, b) => a - b);
      r.check('au moins un morceau envoyé', nums.length >= 1, true);
      r.check('morceaux numérotés 0, 1, 2…', nums.join(','), nums.map((_, i) => i).join(','));
      r.check('nb_parties annoncé = morceaux reçus', S.parties[0].p_nb_parties, nums.length);
      r.check('mois', S.parties[0].p_mois, '2026-09');
      r.check('nom du fichier', S.parties[0].p_nom, path.basename(f));
      r.check('taille annoncée = taille du ZIP', S.parties[0].p_taille, zip.length);
      r.check('chaque morceau ≤ 512 Ko', nums.every(i => Buffer.from(S.parties[i].p_donnees, 'base64').length <= 524288), true);
      const recolle = Buffer.concat(nums.map(i => Buffer.from(S.parties[i].p_donnees, 'base64')));
      r.check('morceaux recollés = ZIP téléchargé (octet pour octet)', recolle.equals(zip), true);
      r.check('chiffres envoyés après le ZIP', S.appels.lastIndexOf('envoyer_archive_serveur') < S.appels.indexOf('enregistrer_chiffres_mois'), true);
      r.check('chiffres : mois', S.chiffres.p_mois, '2026-09');
      r.check('chiffres : recette du mois', S.chiffres.p_resume.recette, 8000);
      r.check('chiffres : nombre de dossiers', S.chiffres.p_resume.dossiers, 2);
      r.check('chiffres : page HTML complète', /<!doctype html>/i.test(S.chiffres.p_page) && /Caisse/.test(S.chiffres.p_page), true);
      r.check('message : gardée sur le serveur', await page.evaluate(() => !/NON gardée/.test(document.getElementById('archive-etat').textContent)), true);
      erreurs = erreurs.concat(errors); await ctx.close();
    }
    {
      r.section('Coupure réseau sur un morceau : reprise');
      const { ctx, page, errors } = await ouvrir({ scenario: { coupureAvant: 0 } });
      await telecharger(page, () => telechargerArchiveMois('2026-09'));
      const S = await page.evaluate(() => window.__srv);
      r.check('le morceau 0 a été renvoyé', S.essais[0], 2);
      r.check('chiffres bien envoyés ensuite', !!S.chiffres, true);
      erreurs = erreurs.concat(errors); await ctx.close();
    }
    {
      r.section('Refus du serveur : dit clairement, jamais rejoué');
      const { ctx, page, errors } = await ouvrir({ scenario: { refus: 'coffre_requis' } });
      await telecharger(page, () => telechargerArchiveMois('2026-09'));
      const S = await page.evaluate(() => window.__srv);
      r.check('un seul essai (refus non rejoué)', S.essais[0], 1);
      r.check('aucun chiffre envoyé', S.chiffres, null);
      r.check('écran : NON gardée + motif', await page.evaluate(() => /NON gardée sur le serveur \(se connecter avec le second mot de passe\)/.test(document.getElementById('archive-etat').textContent)), true);
      erreurs = erreurs.concat(errors); await ctx.close();
    }
    {
      r.section('Session ordinaire (sans masqués) : rien n\'est envoyé');
      const { ctx, page, errors } = await ouvrir({ coffreOuvert: false });
      await telecharger(page, () => telechargerArchiveMois('2026-09'));
      const S = await page.evaluate(() => window.__srv);
      r.check('aucun morceau envoyé', Object.keys(S.parties).length, 0);
      r.check('aucun chiffre envoyé', S.chiffres, null);
      r.check('écran : seconde porte demandée', await page.evaluate(() => /NON gardée sur le serveur \(session ordinaire/.test(document.getElementById('archive-etat').textContent)), true);
      erreurs = erreurs.concat(errors); await ctx.close();
    }
    {
      r.section('Fonction du serveur pas encore installée');
      const { ctx, page, errors } = await ouvrir({});
      await page.evaluate(() => {
        const ancien = _sb.rpc;
        _sb.rpc = async (n, p) => n === 'envoyer_archive_serveur'
          ? { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.envoyer_archive_serveur' } } : ancien(n, p);
      });
      await telecharger(page, () => telechargerArchiveMois('2026-09'));
      r.check('écran : script SQL v13.276 demandé', await page.evaluate(() => /script SQL v13\.276/.test(document.getElementById('archive-etat').textContent)), true);
      erreurs = erreurs.concat(errors); await ctx.close();
    }
    {
      r.section('Écran des archives : résumés seulement, ZIP sur clic');
      const liste = [{ mois: '2026-09', nom: 'LaboSaisie_Archive_2026-09_Septembre.zip', taille: 2097152, nb_parties: 4, complete: true,
                       envoye_le: '2026-12-17T10:00:00Z', envoye_par: 'admin', a_chiffres: true,
                       resume: { dossiers: 2, recette: 8000 } }];
      const { ctx, page, errors } = await ouvrir({ scenario: { liste, moisChiffres: ['2026-09'] } });
      await telecharger(page, () => telechargerArchiveMois('2026-09'));   // remplit le « serveur »
      await page.evaluate(() => { window.__srv.appels.length = 0; showView('comptes'); preparerCarteArchive(); });
      await page.waitForTimeout(500);
      const S = await page.evaluate(() => window.__srv);
      r.check('la liste est demandée une fois', S.appels.filter(n => n === 'liste_archives_serveur').length, 1);
      r.check('aucun morceau de ZIP lu à l\'ouverture', S.appels.filter(n => n === 'lire_archive_serveur').length, 0);
      r.check('aucun chiffre lu à l\'ouverture', S.appels.filter(n => n === 'get_chiffres_mois').length, 0);
      r.check('ligne du mois affichée avec la recette', await page.evaluate(() => {
        const t = document.getElementById('archives-serveur-zone').textContent; return /Septembre/.test(t) && /8\s?000 F/.test(t) && /2 dossier/.test(t); }), true);
      // Clic « Télécharger le ZIP » : seulement maintenant, on lit les morceaux.
      await page.evaluate(() => { window.__srv.appels.length = 0; });
      const f = await telecharger(page, () => telechargerArchiveServeur('2026-09'));
      const lus = await page.evaluate(() => window.__srv.appels.filter(n => n === 'lire_archive_serveur').length);
      r.check('les morceaux sont lus au clic', lus >= 1, true);
      r.check('ZIP reconstitué : signature PK', fs.readFileSync(f).slice(0, 2).toString('latin1'), 'PK');
      const nomPropose = path.basename(f);
      r.check('nom du fichier conservé', nomPropose, 'LaboSaisie_Archive_2026-09_Septembre.zip');
      erreurs = erreurs.concat(errors); await ctx.close();
    }
    {
      r.section('Chiffres du mois : fenêtre protégée, et bandeau des Statistiques');
      const { ctx, page, errors } = await ouvrir({ scenario: { moisChiffres: ['2026-06', '2026-09'] } });
      await telecharger(page, () => telechargerArchiveMois('2026-09'));   // met les chiffres sur le « serveur »
      await page.evaluate(() => voirChiffresMois('2026-09'));
      await page.waitForSelector('#chiffres-mois-cadre', { timeout: 5000 });
      const cadre = await page.evaluate(() => { const c = document.getElementById('chiffres-mois-cadre');
        return { sandbox: c.hasAttribute('sandbox'), valeur: c.getAttribute('sandbox'), srcdoc: /Caisse/.test(c.getAttribute('srcdoc') || '') }; });
      r.check('chiffres dans un cadre isolé (sandbox)', cadre.sandbox && cadre.valeur === '', true);
      r.check('page de caisse affichée', cadre.srcdoc, true);
      await page.evaluate(() => document.getElementById('chiffres-mois-fermer').click());
      r.check('fenêtre fermée', await page.evaluate(() => !document.getElementById('chiffres-mois-backdrop')), true);

      // Juin : plus de dossier dans l'application, chiffres sur le serveur → bandeau.
      await page.evaluate(() => { showView('stats'); });
      await page.evaluate(() => {
        document.getElementById('stats-date-from').value = '2026-06-01';
        document.getElementById('stats-date-to').value = '2026-06-30';
        setStatsPeriode('custom');
      });
      await page.waitForTimeout(600);
      r.check('juin supprimé : bandeau affiché', await page.evaluate(() => /n'est plus dans l'application/.test(document.getElementById('bandeau-mois-archive').textContent)), true);
      r.check('bandeau : bouton « Voir les chiffres »', await page.evaluate(() => /Voir les chiffres du mois/.test(document.getElementById('bandeau-mois-archive').textContent)), true);
      // Septembre : encore des dossiers → pas de bandeau.
      await page.evaluate(() => {
        document.getElementById('stats-date-from').value = '2026-09-01';
        document.getElementById('stats-date-to').value = '2026-09-30';
        setStatsPeriode('custom');
      });
      await page.waitForTimeout(600);
      r.check('septembre encore présent : pas de bandeau', await page.evaluate(() => document.getElementById('bandeau-mois-archive').innerHTML.trim()), '');
      // Mois sans chiffres (mai) : pas de bandeau.
      await page.evaluate(() => {
        document.getElementById('stats-date-from').value = '2026-05-01';
        document.getElementById('stats-date-to').value = '2026-05-31';
        setStatsPeriode('custom');
      });
      await page.waitForTimeout(600);
      r.check('mois sans chiffres : pas de bandeau', await page.evaluate(() => document.getElementById('bandeau-mois-archive').innerHTML.trim()), '');
      // Plage sur deux mois : pas de bandeau.
      await page.evaluate(() => {
        document.getElementById('stats-date-from').value = '2026-06-15';
        document.getElementById('stats-date-to').value = '2026-07-15';
        setStatsPeriode('custom');
      });
      await page.waitForTimeout(600);
      r.check('plage sur deux mois : pas de bandeau', await page.evaluate(() => document.getElementById('bandeau-mois-archive').innerHTML.trim()), '');
      erreurs = erreurs.concat(errors); await ctx.close();
    }
    {
      r.section('Autres rôles : rien de tout cela');
      const { ctx, page, errors } = await ouvrir({ role: 'caissier', scenario: { moisChiffres: ['2026-06'] } });
      await page.evaluate(() => { window.__srv.appels.length = 0; showView('stats');
        document.getElementById('stats-date-from').value = '2026-06-01';
        document.getElementById('stats-date-to').value = '2026-06-30';
        setStatsPeriode('custom'); });
      await page.waitForTimeout(600);
      r.check('pas de bandeau pour un caissier', await page.evaluate(() => document.getElementById('bandeau-mois-archive').innerHTML.trim()), '');
      r.check('aucune lecture des chiffres', await page.evaluate(() => window.__srv.appels.filter(n => n === 'liste_chiffres_mois').length), 0);
      erreurs = erreurs.concat(errors); await ctx.close();
    }
    r.check('aucune erreur JS', erreurs.length, 0);
    if (erreurs.length) console.log(erreurs);
  } catch (e) {
    console.error(e);
    r.check('exécution sans exception', String(e && e.message || e), 'aucune');
  }
  const s = r.summary();
  srv.close();
  process.exit(s.allPassed ? 0 : 1);
})();
