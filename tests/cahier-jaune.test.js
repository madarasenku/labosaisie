// Cahier jaune (v13.86).
//
// Reprise du cahier Excel tenu par le laboratoire. La forme suit le fichier
// réel : une ligne par jour ouvré, des colonnes nommées, des montants
// négatifs pour les sorties, un sous-total par semaine, un total du mois.
// Le personnel doit reconnaître son cahier — c'est ce que ces contrôles
// vérifient, autant que l'arithmétique.
const { serve, openApp, createReporter } = require('./helpers');

// Mois FIXE et passé : le cahier est un registre mensuel, pas un calcul
// relatif à aujourd'hui. Le figer ici ne crée pas de bombe à retardement,
// contrairement à une date « du jour » (voir tests/README.md) — mais on
// vérifie tout de même que les jours calculés correspondent au calendrier.
const MOIS = '2026-06';

const COLONNES = [
  { id: 1, libelle: 'SFPMI', ordre: 10, archivee: false },
  { id: 2, libelle: 'SFHG', ordre: 20, archivee: false },
  { id: 3, libelle: 'SOUS-TRAITANCE', ordre: 30, archivee: false },
];

// Reprise de la première semaine réelle du cahier de mai 2026, pour que les
// totaux attendus viennent du document du laboratoire et non de mon calcul.
const ECRITURES = [
  { id: 1, jour: '2026-06-01', colonne_id: 1, montant: 60000, origine: 'manuelle' },
  { id: 2, jour: '2026-06-01', colonne_id: 3, montant: -6000, explication: 'sous-traitance', origine: 'manuelle' },
  // Deux écritures le même jour et la même colonne : la cellule doit
  // afficher « 10000+10000 », pas « 20000 ».
  { id: 3, jour: '2026-06-03', colonne_id: 1, montant: 10000,
    explication: 'BPN interne — KOUAME AYA (0201-0626)', origine: 'bpn_interne', resultat_id: 201 },
  { id: 31, jour: '2026-06-03', colonne_id: 1, montant: 10000,
    explication: 'BPN interne — DIALLO FATOU (0202-0626)', origine: 'bpn_interne', resultat_id: 202 },
  { id: 4, jour: '2026-06-03', colonne_id: 3, montant: -2000, explication: 'sous-traitance', origine: 'manuelle' },
  { id: 5, jour: '2026-06-05', colonne_id: 1, montant: 30000, origine: 'manuelle' },
  { id: 6, jour: '2026-06-05', colonne_id: 2, montant: 30000, origine: 'manuelle' },
  { id: 7, jour: '2026-06-05', colonne_id: 3, montant: -5000, explication: 'sous-traitance', origine: 'manuelle' },
  // Un BPN interne reporté automatiquement par la base.
  { id: 8, jour: '2026-06-08', colonne_id: 1, montant: 10000,
    explication: 'BPN interne — SANKARA AWA (0092-0626)', origine: 'bpn_interne', resultat_id: 685 },
];
// SFPMI 60000+20000+30000+10000 = 120 000 · SFHG 30 000 · SOUS-TRAITANCE -13 000
const TOTAL_MOIS = 137000;

const preparer = (page, extra) => page.evaluate(([cols, ecr, sup]) => {
  window.__appels = [];
  _sb.rpc = async (nom, params) => {
    window.__appels.push({ nom, params });
    if (nom === 'get_cahier_jaune') return { data: { mois: params.p_mois, colonnes: cols, ecritures: ecr }, error: null };
    if (nom in sup) return { data: sup[nom], error: null };
    return { data: [], error: null };
  };
}, [COLONNES, ECRITURES, extra || {}]);

(async () => {
  const srv = await serve();
  const r = createReporter('CAHIER JAUNE');

  {
    const { ctx, page, errors } = await openApp({
      role: 'admin', rpc: { get_tarifs: {}, get_examens_custom: [] },
    });
    r.section('Le tableau reprend la forme du cahier');
    await preparer(page);
    await page.evaluate(m => chargerCahierJaune(m), MOIS);
    await page.waitForTimeout(900);

    const vu = await page.evaluate(() => {
      const t = document.querySelector('#cahier-tableau table');
      if (!t) return null;
      const entetes = [...t.querySelectorAll('thead th')].map(x => x.textContent.trim());
      const semaines = [...t.querySelectorAll('tbody tr')]
        .filter(tr => /^SEMAINE/.test(tr.children[0].textContent.trim()))
        .map(tr => [...tr.children].map(td => td.textContent.trim()));
      const pied = [...t.querySelectorAll('tfoot td')].map(td => td.textContent.trim());
      const jours = [...t.querySelectorAll('tbody tr')]
        .filter(tr => !/^SEMAINE/.test(tr.children[0].textContent.trim())).length;
      return { entetes, semaines, pied, jours };
    });

    r.check('une colonne par intervenant', vu && vu.entetes.includes('SFPMI'), true);
    r.check('SOUS-TRAITANCE aussi', vu && vu.entetes.includes('SOUS-TRAITANCE'), true);
    r.check('une colonne TOTAL', vu && vu.entetes.includes('TOTAL'), true);
    // ✅ Labo 24h/24, 7j/7 : tous les jours du mois figurent (juin 2026 = 30 jours),
    //    week-ends inclus.
    r.check('un jour par ligne (week-ends inclus)', vu && vu.jours, 30);
    r.check('des sous-totaux hebdomadaires', vu && vu.semaines.length, 5);
    r.check('le pied porte le total du mois',
            vu && vu.pied.some(c => /137\s?000/.test(c)), true);
    r.check('aucune erreur JS', errors.length, 0);
    if (errors.length) console.log('   ', errors.slice(0, 3));

    r.section('Le détail reste lisible dans la cellule');
    const cellules = await page.evaluate(() => {
      const t = document.querySelector('#cahier-tableau table');
      const lignes = [...t.querySelectorAll('tbody tr')]
        .filter(tr => !/^SEMAINE/.test(tr.children[0].textContent.trim()));
      // 3 juin = 3e jour ouvré du mois (1er, 2, 3 juin sont lun/mar/mer).
      const l = lignes.find(tr => /03\/06/.test(tr.children[0].textContent));
      return { sfpmi: l ? l.children[1].textContent.trim() : '',
               soust: l ? l.children[3].textContent.trim() : '' };
    });
    // Deux bilans dans la journée doivent rester deux nombres visibles :
    // additionnés, on ne peut plus pointer le cahier contre les dossiers.
    // Comparaison par motif, pas par chaîne : fr-FR sépare les milliers par
    // une espace insécable étroite (U+202F). Une égalité littérale échoue
    // sur un affichage parfaitement juste — c'est le piège 4 du README.
    // Chaque écriture porte son nom, son montant et un numéro d'ordre :
    // une somme seule ne permet pas de pointer le cahier contre les dossiers.
    r.check('la première patiente est nommée', /KOUAME AYA/.test(cellules.sfpmi), true);
    r.check('la seconde aussi', /DIALLO FATOU/.test(cellules.sfpmi), true);
    r.check('chacune avec son montant',
            (cellules.sfpmi.match(/10\s?000/g) || []).length >= 2, true);
    // ✅ v13.279 — Chaque COLONNE a sa propre numérotation (avant : un compteur unique
    // sur toutes les colonnes, KOUAME AYA n°3 et DIALLO FATOU n°5). Dans SFPMI : le
    // 1er juin porte le n° 1, donc KOUAME AYA (3 juin) est le n° 2 et DIALLO FATOU le n° 3.
    // Pas de \b devant le chiffre : dans textContent les lignes se collent
    // (« …10 0003. DIALLO… »), et « 0 » suivi de « 3 » n'offre aucune
    // frontière de mot. Le rendu à l'écran, lui, est bien sur deux lignes.
    r.check('numéro d\'ordre dans la colonne', /\b2\.\s*KOUAME AYA/.test(cellules.sfpmi), true);
    r.check('et il s\'incrémente dans la colonne', /3\.\s*DIALLO FATOU/.test(cellules.sfpmi), true);
    // SOUS-TRAITANCE a sa propre série : sa 1re écriture est le 1er juin, celle du
    // 3 juin est donc la n° 2 (et non la n° 4 comme avec un compteur unique).
    r.check('la sortie SOUS-TRAITANCE a sa propre série', /^2\./.test(cellules.soust), true);
    r.check('le sous-total de la cellule reste affiché',
            /20\s?000/.test(cellules.sfpmi), true);
    // La cellule contient désormais « n°. libellé montant » : on cherche le
    // montant négatif dans le texte et non la cellule entière.
    r.check('une sortie garde son signe', /-2\s?000/.test(cellules.soust), true);
    r.check('et son explication', /sous-traitance/i.test(cellules.soust), true);
    r.check('aucune erreur JS', errors.length, 0);

    r.section('Arithmétique');
    // La première semaine du cahier réel : 110 000 − 13 000 = 97 000 pour
    // SFPMI et la sous-traitance, plus 30 000 de SFHG.
    const s1 = vu.semaines[0];
    r.check('SFPMI de la semaine 1', /110\s?000/.test(s1[1]), true);
    r.check('SFHG de la semaine 1', /30\s?000/.test(s1[2]), true);
    // Une sortie doit rester NÉGATIVE : un signe perdu et le cahier
    // additionne ce qu'il devrait retrancher.
    r.check('la sous-traitance reste négative', /-13\s?000/.test(s1[3]), true);
    r.check('total de la semaine 1', /127\s?000/.test(s1[4]), true);
    r.check('aucune erreur JS', errors.length, 0);
    if (errors.length) console.log('   ', errors.slice(0, 3));
    await ctx.close();
  }

  {
    const { ctx, page, errors } = await openApp({
      role: 'admin', rpc: { get_tarifs: {}, get_examens_custom: [] },
    });
    r.section('Saisie d\'une écriture');
    await preparer(page, { ajouter_ecriture_cahier: { id: 99 } });
    await page.evaluate(m => chargerCahierJaune(m), MOIS);
    await page.waitForTimeout(800);

    // Une sortie sans explication doit être refusée AVANT d'atteindre le
    // serveur : c'est exactement ce que la colonne EXPLICATION du fichier
    // Excel sert à empêcher.
    const refus = await page.evaluate(async () => {
      await ouvrirSaisieCahier('2026-06-10');
      document.getElementById('cj-montant').value = '-5000';
      document.getElementById('cj-explication').value = '';
      await enregistrerEcritureCahier('2026-06-10');
      return { msg: document.getElementById('cj-err')?.textContent || '',
               appels: window.__appels.filter(a => a.nom === 'ajouter_ecriture_cahier').length };
    });
    r.check('sortie sans explication refusée', /expliqu/i.test(refus.msg), true);
    r.check('et rien n\'est envoyé au serveur', refus.appels, 0);

    const ok = await page.evaluate(async () => {
      document.getElementById('cj-explication').value = 'MR NGUESSAN';
      await enregistrerEcritureCahier('2026-06-10');
      return window.__appels.filter(a => a.nom === 'ajouter_ecriture_cahier');
    });
    r.check('une sortie expliquée passe', ok.length, 1);
    r.check('le montant reste négatif', ok[0] && ok[0].params.p_montant, -5000);
    r.check('l\'explication accompagne', ok[0] && ok[0].params.p_explication, 'MR NGUESSAN');
    r.check('sur le bon jour', ok[0] && ok[0].params.p_jour, '2026-06-10');
    r.check('aucune erreur JS', errors.length, 0);
    if (errors.length) console.log('   ', errors.slice(0, 3));
    await ctx.close();
  }

  {
    const { ctx, page, errors } = await openApp({
      role: 'spectateur', username: 'obs', userId: 5,
      rpc: { get_tarifs: {}, get_examens_custom: [] },
    });
    r.section('Le spectateur lit sans écrire');
    await preparer(page);
    await page.evaluate(m => chargerCahierJaune(m), MOIS);
    await page.waitForTimeout(900);
    r.check('le cahier s\'affiche', await page.evaluate(
      () => !!document.querySelector('#cahier-tableau table')), true);
    r.check('aucun bouton d\'ajout', await page.evaluate(
      () => [...document.querySelectorAll('#cahier-tableau button')]
              .filter(b => /ouvrirSaisieCahier/.test(b.getAttribute('onclick') || '')).length), 0);
    const msg = await page.evaluate(async () => {
      let capté = ''; const vrai = window.toast; window.toast = m => { capté = m; };
      await ouvrirSaisieCahier('2026-06-10');
      window.toast = vrai; return capté;
    });
    r.check('la saisie lui est refusée', /lecture seule/i.test(msg), true);
    r.check('aucune erreur JS', errors.length, 0);
    await ctx.close();
  }

  {
    const { ctx, page, errors } = await openApp({
      role: 'agent', username: 'agent1', userId: 2,
      rpc: { get_tarifs: {}, get_examens_custom: [] },
    });
    r.section('Le cahier ne concerne pas les agents');
    r.check('onglet masqué', await page.evaluate(
      () => document.getElementById('btn-nav-cahier')?.style.display), 'none');
    r.check('vue inaccessible', await page.evaluate(() => {
      showView('cahier');
      return document.getElementById('view-cahier')?.style.display;
    }), 'none');
    r.check('aucune erreur JS', errors.length, 0);
    await ctx.close();
  }

  {
    const { ctx, page, errors } = await openApp({
      role: 'admin', rpc: { get_tarifs: {}, get_examens_custom: [] },
    });
    r.section('Correction d\'une écriture existante');
    await preparer(page, { modifier_ecriture_cahier: { ok: true },
                           supprimer_ecriture_cahier: { ok: true } });
    await page.evaluate(m => chargerCahierJaune(m), MOIS);
    await page.waitForTimeout(800);

    // Les lignes doivent être cliquables : sans cela il faut supprimer puis
    // ressaisir, ce qui casse le lien avec le dossier et la numérotation.
    r.check('les lignes sont cliquables', await page.evaluate(
      () => [...document.querySelectorAll('#cahier-tableau div')]
              .filter(d => /ouvrirSaisieCahier\([^)]*,\s*\d+\)/.test(d.getAttribute('onclick') || '')).length > 0), true);

    const prerempli = await page.evaluate(async () => {
      await ouvrirSaisieCahier('2026-06-03', 3);
      return { montant: document.getElementById('cj-montant')?.value,
               colonne: document.getElementById('cj-colonne')?.value,
               expl: document.getElementById('cj-explication')?.value,
               // Une écriture issue d'un dossier doit être signalée comme telle.
               avertissement: /report[ée]e automatiquement/i.test(
                 document.getElementById('cahier-modal')?.textContent || ''),
               suppr: !!document.querySelector('#cahier-modal .btn-danger') };
    });
    r.check('le montant est prérempli', prerempli.montant, '10000');
    r.check('la colonne aussi', prerempli.colonne, '1');
    r.check('l\'explication aussi', /KOUAME AYA/.test(prerempli.expl), true);
    r.check('un report automatique est signalé', prerempli.avertissement, true);
    r.check('la suppression est proposée', prerempli.suppr, true);

    const envoi = await page.evaluate(async () => {
      document.getElementById('cj-montant').value = '12000';
      await enregistrerEcritureCahier('2026-06-03', 3);
      return window.__appels.filter(a => /modifier_ecriture_cahier|ajouter_ecriture_cahier/.test(a.nom));
    });
    r.check('c\'est une modification, pas un ajout', envoi.length && envoi[0].nom, 'modifier_ecriture_cahier');
    r.check('sur la bonne écriture', envoi[0] && envoi[0].params.p_id, 3);
    r.check('avec le nouveau montant', envoi[0] && envoi[0].params.p_montant, 12000);
    r.check('aucune erreur JS', errors.length, 0);
    if (errors.length) console.log('   ', errors.slice(0, 3));
    await ctx.close();
  }

  // ── Partage décidé par l'administrateur (v13.92) ───────────────────
  {
    // ✅ v13.107 — Depuis la seconde porte : un admin en session ORDINAIRE
    // (coffre fermé, mon_acces_cahier renvoie autorise:false) ne doit voir
    // NI l'onglet NI les cartes de réglage. Avant, ui-auth révélait l'onglet
    // « parce qu'on est admin » avant même la réponse du serveur.
    const { ctx, page, errors } = await openApp({
      role: 'admin', username: 'chef', userId: 1,
      rpc: { get_tarifs: {}, get_examens_custom: [] },
    });
    r.section('Un admin en session ordinaire ne voit aucun indice du cahier');
    await page.evaluate(() => {
      _sb.rpc = async (nom) => {
        if (nom === 'mon_acces_cahier') return { data: { autorise: false, admin: false }, error: null };
        return { data: [], error: null };
      };
    });
    await page.evaluate(() => chargerAccesCahier());
    await page.waitForTimeout(500);
    r.check('onglet masqué pour l\'admin ordinaire', await page.evaluate(
      () => document.getElementById('btn-nav-cahier')?.style.display), 'none');
    r.check('aucune carte de partage', await page.evaluate(
      () => document.getElementById('cahier-partage-card')?.style.display), 'none');
    r.check('aucune carte de colonnes', await page.evaluate(
      () => document.getElementById('cahier-colonnes-card')?.style.display), 'none');
    r.check('aucune erreur JS', errors.length, 0);
    await ctx.close();
  }

  {
    // ✅ v13.107 — Le vrai risque : si le serveur ne répond pas, l'onglet ne
    // doit PAS rester visible. C'est ce cas, et non le cas nominal, qui
    // distingue la correction de l'ancien code (qui révélait l'onglet
    // « parce qu'on est admin » avant toute réponse serveur).
    const { ctx, page, errors } = await openApp({
      role: 'admin', username: 'chef', userId: 1,
      rpc: { get_tarifs: {}, get_examens_custom: [] },
    });
    r.section('Serveur muet — l\'onglet reste masqué, pas révélé par défaut');
    await page.evaluate(() => {
      // mon_acces_cahier échoue : chargerAccesCahier() ressort sans toucher
      // l'onglet, qui doit donc garder l'état posé par updateUserBadge().
      _sb.rpc = async (nom) => (nom === 'mon_acces_cahier')
        ? { data: null, error: { message: 'réseau' } }
        : { data: [], error: null };
    });
    await page.evaluate(() => updateUserBadge());
    await page.waitForTimeout(400);
    r.check('onglet masqué malgré l\'échec serveur', await page.evaluate(
      () => document.getElementById('btn-nav-cahier')?.style.display), 'none');
    r.check('aucune erreur JS', errors.length, 0);
    await ctx.close();
  }

  {
    const { ctx, page, errors } = await openApp({
      role: 'admin', rpc: { get_tarifs: {}, get_examens_custom: [] },
    });
    r.section('L\'admin ouvre le cahier');
    await page.evaluate(() => {
      window.__appels = [];
      _sb.rpc = async (nom, params) => {
        window.__appels.push({ nom, params });
        if (nom === 'mon_acces_cahier') return { data: { autorise: true, admin: true,
          config: { actif: false, roles: [], periode_debut: null, periode_fin: null,
                    maj_par: 'admin', maj_le: new Date().toISOString() } }, error: null };
        if (nom === 'definir_partage_cahier') return { data: { ok: true }, error: null };
        return { data: [], error: null };
      };
    });
    await page.evaluate(() => chargerAccesCahier());
    await page.waitForTimeout(600);
    r.check('le panneau de partage lui est visible', await page.evaluate(
      () => document.getElementById('cahier-partage-card')?.style.display), '');

    // Ouvrir sans désigner personne ne partage rien : mieux vaut le dire.
    const vide = await page.evaluate(async () => {
      document.getElementById('partage-actif').checked = true;
      ['caissier','spectateur','agent'].forEach(x =>
        document.getElementById('partage-role-' + x).checked = false);
      let capté = ''; const vrai = window.toast; window.toast = m => { capté = m; };
      await enregistrerPartageCahier();
      window.toast = vrai;
      return { capté, appels: window.__appels.filter(a => a.nom === 'definir_partage_cahier').length };
    });
    r.check('partage sans profil refusé', /au moins un profil/i.test(vide.capté), true);
    r.check('et rien n\'est envoyé', vide.appels, 0);

    const envoi = await page.evaluate(async () => {
      document.getElementById('partage-role-spectateur').checked = true;
      document.getElementById('partage-debut').value = '2026-08-04';
      document.getElementById('partage-fin').value = '2026-08-05';
      await enregistrerPartageCahier();
      return window.__appels.filter(a => a.nom === 'definir_partage_cahier')[0];
    });
    r.check('le partage est envoyé', !!envoi, true);
    r.check('avec le profil choisi', envoi && envoi.params.p_roles.join(','), 'spectateur');
    r.check('et la période', envoi && envoi.params.p_debut + '→' + envoi.params.p_fin,
            '2026-08-04→2026-08-05');
    r.check('aucune erreur JS', errors.length, 0);
    if (errors.length) console.log('   ', errors.slice(0, 3));
    await ctx.close();
  }

  {
    const { ctx, page, errors } = await openApp({
      role: 'spectateur', username: 'obs', userId: 5,
      rpc: { get_tarifs: {}, get_examens_custom: [] },
    });
    r.section('Un spectateur non autorisé ne voit pas l\'onglet');
    await page.evaluate(() => {
      _sb.rpc = async (nom) => {
        if (nom === 'mon_acces_cahier') return { data: { autorise: false, admin: false }, error: null };
        if (nom === 'get_cahier_jaune') return { data: { erreur: 'forbidden' }, error: null };
        return { data: [], error: null };
      };
    });
    await page.evaluate(() => chargerAccesCahier());
    await page.waitForTimeout(500);
    r.check('onglet masqué', await page.evaluate(
      () => document.getElementById('btn-nav-cahier')?.style.display), 'none');
    r.check('aucun panneau de partage', await page.evaluate(
      () => document.getElementById('cahier-partage-card')?.style.display), 'none');
    // Et s'il force l'ouverture, le serveur refuse et on le dit en clair.
    await page.evaluate(() => chargerCahierJaune('2026-08'));
    await page.waitForTimeout(600);
    r.check('refus expliqué', await page.evaluate(
      () => /ne vous est pas ouvert/.test(document.getElementById('cahier-tableau')?.textContent || '')), true);
    r.check('aucune erreur JS', errors.length, 0);
    await ctx.close();
  }

  {
    const { ctx, page, errors } = await openApp({
      role: 'spectateur', username: 'obs', userId: 5,
      rpc: { get_tarifs: {}, get_examens_custom: [] },
    });
    r.section('Un spectateur autorisé lit, sans écrire');
    await page.evaluate(([cols, ecr]) => {
      _sb.rpc = async (nom, params) => {
        if (nom === 'mon_acces_cahier') return { data: { autorise: true, admin: false,
          periode_debut: '2026-06-01', periode_fin: '2026-06-05' }, error: null };
        if (nom === 'get_cahier_jaune') {
          if (params.p_mois !== '2026-06')
            return { data: { mois: params.p_mois, colonnes: [], ecritures: [], hors_periode: true }, error: null };
          return { data: { mois: params.p_mois, colonnes: cols, ecritures: ecr,
                           lecture_seule: true }, error: null };
        }
        return { data: [], error: null };
      };
    }, [COLONNES, ECRITURES]);
    await page.evaluate(() => chargerAccesCahier());
    await page.waitForTimeout(400);
    r.check('onglet visible', await page.evaluate(
      () => document.getElementById('btn-nav-cahier')?.style.display), '');
    await page.evaluate(() => chargerCahierJaune('2026-06'));
    await page.waitForTimeout(700);
    r.check('le cahier s\'affiche', await page.evaluate(
      () => !!document.querySelector('#cahier-tableau table')), true);
    // Lecture seule : ni bouton d'ajout ni ligne cliquable.
    r.check('aucun bouton d\'ajout', await page.evaluate(
      () => [...document.querySelectorAll('#cahier-tableau button')]
              .filter(b => /ouvrirSaisieCahier/.test(b.getAttribute('onclick') || '')).length), 0);
    r.check('aucune ligne cliquable', await page.evaluate(
      () => [...document.querySelectorAll('#cahier-tableau div')]
              .filter(d => /ouvrirSaisieCahier/.test(d.getAttribute('onclick') || '')).length), 0);
    // Hors période : on le dit, plutôt que de montrer un mois vide.
    await page.evaluate(() => chargerCahierJaune('2026-07'));
    await page.waitForTimeout(600);
    r.check('mois hors période expliqué', await page.evaluate(
      () => /en dehors de la période/.test(document.getElementById('cahier-tableau')?.textContent || '')), true);
    r.check('aucune erreur JS', errors.length, 0);
    if (errors.length) console.log('   ', errors.slice(0, 3));
    await ctx.close();
  }

  const s = r.summary();
  srv.close();
  process.exit(s.allPassed ? 0 : 1);
})();
