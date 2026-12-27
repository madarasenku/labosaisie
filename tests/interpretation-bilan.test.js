// ════════════════════════════════════════════════════════════════════
//  v13.280 — Électrophorèse : seul le PROFIL est interprété (jamais chaque
//  hémoglobine). Bilan (≥ 2 domaines de biochimie) : interprétation à la fin.
// ════════════════════════════════════════════════════════════════════
const { serve, openApp, createReporter } = require('./helpers');

const v = (valeur, unite, interp) => ({ valeur: String(valeur), unite, interp: interp || 'Normal' });
const NFS = 'NFS — Numération Formule Sanguine', EL = "Électrophorèse de l'hémoglobine";
const nfs = (hb, hbI, vgm, vgmI) => ({ 'Globules blancs (GB)': v(6.4, '10³/µL'), 'Hémoglobine (Hb)': v(hb, 'g/dL', hbI),
  'VGM ⚙': v(vgm, 'fL', vgmI), 'Plaquettes': v(245, '10³/µL'), 'Lymphocytes': v(1984, '/µL') });
const dossier = (coches, res, pat) => ({ id: 7001, type: 'Dossier', montant: 1, created_at: '2026-12-20T09:00:00Z', created_by: 'essai',
  patient: Object.assign({ nom: 'ESSAI BILAN', dossier: '0001-1226', sexe: 'M', age: '52', date: '2026-12-20' }, pat || {}),
  resultats: Object.assign({ _types: Object.keys(coches), _examens_coches: coches }, res), est_bpn: false });
const BIO = ['Glycémie à jeun', 'Urée', 'Créatinine'];
const bio = (gly, i) => ({ 'Glycémie à jeun': v(gly, 'g/L', i), 'Urée': v(0.31, 'g/L'), 'Créatinine': v(11, 'mg/L') });

(async () => {
  const r = createReporter('INTERPRÉTATION — PROFIL Hb ET BILAN');
  const srv = await serve(8397);
  let ctx;
  try {
    const app = await openApp({ role: 'admin', port: 8397 });
    ctx = app.ctx; const { page, errors } = app;
    // Rend le compte rendu : { html, txt, lignes: {domaine: [avis, commentaire]}, concl }
    const rendre = d => page.evaluate(async d => {
      const html = await crBuildHTML(d);
      const div = document.createElement('div'); div.innerHTML = html;
      const lignes = {};
      div.querySelectorAll('.cr-synthese tbody tr').forEach(tr => { if (tr.cells.length === 3)
        lignes[tr.cells[0].textContent] = [tr.cells[1].textContent, tr.cells[2].textContent]; });
      const c = div.querySelector('.cr-concl');
      return { html, txt: div.querySelector('.cr-body').textContent.replace(/\s+/g, ' '), lignes, concl: c ? c.textContent : '',
               bilan: !!div.querySelector('.cr-bilan'), ordre: [...div.querySelectorAll('.cr-body table.cr-t')].findIndex(t => t.classList.contains('cr-synthese')) === div.querySelectorAll('.cr-body table.cr-t').length - 1 };
    }, d);

    r.section('Électrophorèse : le profil, pas les fractions');
    const hb = p => ({ 'Hématologie': { 'Hb A': v(61.7, '%', 'Anormal'), 'Hb S': v(36.7, '%', 'Anormal'), 'Hb A2': v(1.6, '%'), 'Profil Hb': p, 'Commentaire Hb': '' } });
    const e = await rendre(dossier({ 'Hématologie': [EL] }, hb('Profil AS (Drépanocytose trait)')));
    r.check('les pourcentages restent imprimés', /61\.7/.test(e.txt) && /36\.7/.test(e.txt) && /1\.6/.test(e.txt), true);
    r.check('aucun « Normal / Anormal » par fraction', /Anormal|Normal/.test(e.txt), false);
    r.check('aucune fraction surlignée', /cr-ano">/.test(e.html), false);
    r.check('le profil est affiché', /Profil : AS \(Drépanocytose trait\)/.test(e.txt), true);
    r.check('le profil est interprété', /Interprétation : Trait drépanocytaire : porteur sain/.test(e.txt), true);
    const prof = await page.evaluate(() => _EPHB_PROFILS.filter(o => o[0]).map(o => { const i = interpretationProfilHb(o[0]); return i ? i.niveau : 'absent'; }).join(','));
    r.check('chaque profil de la liste a sa phrase (AA AS SS AC SC CC β-min β-maj AF)', prof, '0,1,2,1,2,1,1,2,1');
    const saisie = await page.evaluate(() => { const s = (i, x) => { document.getElementById(i).value = x; };
      s('ephb_a', '61.7'); s('ephb_s', '36.7'); s('ephb_a2', '1.6'); checkEphbTotal();
      const t = document.getElementById('sec-ephb'); return { total: document.getElementById('ephb_total').textContent, colonne: /Interprétation/.test(t.querySelector('thead').textContent), corps: /Anormal/.test(document.getElementById('ephb-body').textContent) }; });
    r.check('saisie : le total reste calculé', saisie.total, '100.0');
    r.check('saisie : plus d’interprétation par fraction', saisie.colonne || saisie.corps, false);
    const ancien = await page.evaluate(h => buildPrintSections('Hématologie', h, {}), hb('Profil AS (Drépanocytose trait)')['Hématologie']);
    r.check('impression de secours : pas d’« Anormal » non plus', /Anormal/.test(ancien), false);

    r.section('Quand la synthèse apparaît');
    const sans = await rendre(dossier({ 'Hématologie': [NFS, 'Goutte épaisse (GE)'], 'Biochimie': ['Glycémie à jeun'] },
      { 'Hématologie': Object.assign(nfs(14, '', 90, ''), { 'GE - Résultat': 'Négatif' }), 'Biochimie': { 'Glycémie à jeun': v(0.9, 'g/L') } }));
    r.check('NFS + GE + glycémie : rendu habituel', sans.bilan || Object.keys(sans.lignes).length > 0, false);
    const bpn = await rendre(Object.assign(dossier({ 'Hématologie': ['Bilan prénatal complet', NFS], 'Biochimie': BIO },
      { 'Hématologie': nfs(11, '', 90, ''), 'Biochimie': bio(0.8) }), { est_bpn: true }));
    r.check('bilan prénatal : rendu inchangé', bpn.bilan, false);

    r.section('Bilan normal');
    const ok = await rendre(dossier({ 'Hématologie': [NFS], 'Biochimie': BIO }, { 'Hématologie': nfs(14.2, '', 90, ''), 'Biochimie': bio(0.92) }));
    r.check('synthèse en dernier, après tous les tableaux', ok.bilan && ok.ordre, true);
    r.check('un domaine par ligne', Object.keys(ok.lignes).join(' | '), 'Sang (NFS) | Sucre (diabète) | Reins');
    r.check('tout est normal', Object.values(ok.lignes).every(l => l[0] === 'Normal'), true);
    r.check('conclusion', /Pas d'anomalie décelée/.test(ok.concl), true);
    r.check('mention de prudence', /Seul le médecin pose un diagnostic/.test(ok.concl), true);

    r.section('Bilan avec anomalies');
    const ano = await rendre(dossier(
      { 'Hématologie': [NFS, EL], 'Biochimie': ['Glycémie à jeun', 'HbA1c', 'Créatinine', 'Urée', 'Clairance créatinine (DFG)', 'ASAT / ALAT (Transaminases)', 'Ionogramme (Na, K, Cl)', 'TP / INR'], 'Immuno-Sérologie': ['Ag HBs (Hépatite B)', 'Sérologie VIH 1 & 2'] },
      { 'Hématologie': Object.assign(nfs(7.4, 'Bas', 72, 'Bas'), { 'Profil Hb': 'Profil SC (Drépanocytose SC)', 'Hb S': v(50, '%') }),
        'Biochimie': { 'Glycémie à jeun': v(1.62, 'g/L', 'Élevé'), 'HbA1c': v(7.1, '%', '—'), 'Créatinine': v(24, 'mg/L', 'Élevé'), 'Urée': v(0.8, 'g/L', 'Élevé'),
          'DFG estimé — CKD-EPI 2021': v(31.2, 'mL/min/1.73m²', 'Bas'), 'ASAT (TGO)': v(160, 'UI/L', 'Élevé'), 'ALAT (TGP)': v(38, 'UI/L'),
          'Sodium (Na⁺)': v(138, 'mmol/L'), 'Potassium (K⁺)': v(6.4, 'mmol/L', 'Élevé'), 'Chlore (Cl⁻)': v(100, 'mmol/L'), 'TP / INR': v(45, '%', '—'),
          'Triglycérides': v(9, 'g/L', 'Élevé') },
        'Immuno-Sérologie': { 'Ag HBs': { resultat: 'Positif' }, 'VIH 1 & 2': { resultat: 'Négatif' } } }));
    const L = ano.lignes, dit = (d, rx) => !!L[d] && L[d][0] === 'Anormal' && rx.test(L[d][1]);
    r.check('anémie sévère microcytaire', dit('Sang (NFS)', /Anémie sévère microcytaire.*avis médical rapide/), true);
    r.check('profil SC', dit('Électrophorèse', /Profil SC\. .*suivi spécialisé/), true);
    r.check('glycémie au seuil du diabète, à confirmer', dit('Sucre (diabète)', /seuil du diabète.*à confirmer/), true);
    r.check('HbA1c enregistrée sans interprétation : recalculée', /HbA1c à 7\.1 %/.test(L['Sucre (diabète)'][1]), true);
    r.check('HbA1c : prudence si hémoglobine anormale', /HbA1c à interpréter avec prudence/.test(L['Sucre (diabète)'][1]), true);
    r.check('DFG 31 : stade G3b', dit('Reins', /stade G3b/), true);
    r.check('ASAT 4 fois la normale', dit('Foie', /nettement élevées \(ASAT 160/), true);
    r.check('potassium 6,4 : contrôle immédiat', dit('Sels minéraux', /potassium élevé.*Contrôle immédiat/), true);
    r.check('Ag HBs positif, VIH négatif', dit('Sérologies', /Ag HBs positif.*Négatif : VIH/), true);
    r.check('TP bas signalé aussi dans le tableau', /cr-ano">45/.test(ano.html) && /TP \/ INR bas/.test((L['Coagulation'] || [])[1] || ''), true);
    r.check('examen NON demandé ignoré (triglycérides)', /iglycérides/.test(ano.txt), false);
    r.check('sens de l’anomalie à côté de la valeur', /1\.62<span class="cr-sens"> ▲/.test(ano.html), true);
    r.check('conclusion : les domaines anormaux', /Anormal : Sang, Électrophorèse, Sucre, Reins, Foie, Sels minéraux et Sérologies/.test(ano.concl), true);

    r.section('Prudence');
    const basse = await rendre(dossier({ 'Hématologie': [NFS], 'Biochimie': BIO }, { 'Hématologie': nfs(14, '', 90, ''),
      'Biochimie': { 'Glycémie à jeun': v(0.9, 'g/L'), 'Urée': v(0.1, 'g/L', 'Bas'), 'Créatinine': v(11, 'mg/L') } }));
    r.check('urée basse : pas une atteinte rénale', basse.lignes['Reins'][0] === 'Normal' && /Urée basse.*souvent sans gravité/.test(basse.lignes['Reins'][1]), true);
    const ccmh = await rendre(dossier({ 'Hématologie': [NFS], 'Biochimie': BIO }, { 'Hématologie': Object.assign(nfs(14, '', 90, ''), { 'CCMH ⚙': v(30.1, 'g/dL', 'Bas') }), 'Biochimie': bio(0.9) }));
    r.check('un hors-norme sans phrase dédiée est quand même cité', ccmh.lignes['Sang (NFS)'][0] === 'À surveiller' && /CCMH.*30\.1/.test(ccmh.lignes['Sang (NFS)'][1]), true);
    const manque = await rendre(dossier({ 'Hématologie': [NFS], 'Biochimie': BIO, 'Immuno-Sérologie': ['CRP — Protéine C-réactive'] }, { 'Hématologie': nfs(14, '', 90, ''), 'Biochimie': bio(0.9), 'Immuno-Sérologie': {} }));
    r.check('examen non réalisé : interprétation dite incomplète', /Interprétation incomplète, non réalisé : CRP/.test(manque.concl), true);
    const as = await rendre(dossier({ 'Hématologie': [NFS, EL], 'Biochimie': BIO }, { 'Hématologie': Object.assign(nfs(14, '', 90, ''), { 'Profil Hb': 'Profil AS (Drépanocytose trait)' }), 'Biochimie': bio(0.9) }));
    r.check('trait AS : « Porteur sain », pas « Anormal »', as.lignes['Électrophorèse'][0], 'Porteur sain');
    const inj = await rendre(dossier({ 'Biochimie': BIO, 'Immuno-Sérologie': ['Widal & Félix (SWF)'] }, { 'Biochimie': bio(0.9), 'Immuno-Sérologie': { 'Widal - Conclusion': '<img src=x onerror=1>' } }));
    r.check('texte libre échappé dans la synthèse', /<img src=x/.test(inj.html), false);

    r.section('Valeurs mal écrites');
    const espace = await rendre(dossier({ 'Hématologie': [NFS], 'Biochimie': BIO }, { 'Hématologie': nfs(14, '', 90, ''), 'Biochimie': bio('1. 37', 'Normal') }));
    r.check('« 1. 37 » enregistré « Normal » : relu 1.37, élevé', /cr-ano">1\.37</.test(espace.html) && /Glycémie élevée \(1\.37 g\/L\)/.test((espace.lignes['Sucre (diabète)'] || [])[1]), true);
    const frappe = await rendre(dossier({ 'Hématologie': [NFS], 'Biochimie': BIO }, { 'Hématologie': nfs(14, '', 90, ''), 'Biochimie': bio(71, 'Élevé') }));
    r.check('glycémie « 71 » : à vérifier, pas interprétée', /Glycémie à jeun \(71 g\/L\)/.test((frappe.lignes['À vérifier'] || [])[1]) && !frappe.lignes['Sucre (diabète)'] && /à vérifier avant de remettre/.test(frappe.concl), true);
    const calc = await rendre(dossier({ 'Hématologie': [NFS], 'Biochimie': BIO }, { 'Hématologie': nfs(14, '', 90, ''),
      'Biochimie': { 'Glycémie à jeun': v(0.9, 'g/L'), 'Créatinine': v(6.2, 'mg/L', 'Bas'), 'Urée': v('0.14', 'g/L', 'Bas') } }));
    r.check('urée calculée depuis la créatinine : pas commentée à part', /Créatinine basse/.test(calc.lignes['Reins'][1]) && !/rée basse/.test(calc.lignes['Reins'][1]), true);
    const clavier = await page.evaluate(() => { if (!document.getElementById('v_gly')) buildBio(); _locksDisabled = true; applyExamLocks(); const e = document.getElementById('v_gly'); e.value = '1. 37'; onParamInput('gly'); const a = [e.value, document.getElementById('i_gly').textContent]; e.value = '1,37'; onParamInput('gly'); return a.concat(e.value).join(' '); });
    r.check('saisie : « 1. 37 » et « 1,37 » deviennent 1.37, Élevé', clavier, '1.37 Élevé 1.37');
    const wid = c => rendre(dossier({ 'Biochimie': BIO, 'Immuno-Sérologie': ['Widal & Félix (SWF)'] }, { 'Biochimie': bio(0.9), 'Immuno-Sérologie': { 'Widal - Conclusion': c } }));
    r.check('Widal non significatif : normal', (await wid('⚪ TITRES NON SIGNIFICATIFS — TO et TH < 1/80. Pas d\'argument sérologique.')).lignes['Typhoïde (Widal)'][0], 'Normal');
    r.check('Widal phase d\'état : à confronter', /phase d'état\. Un Widal seul ne suffit pas/.test((await wid('🔴 PHASE D\'ÉTAT — TO ≥ 1/80 ET TH ≥ 1/80.')).lignes['Typhoïde (Widal)'][1]), true);

    r.check('aucune erreur page', errors.join(' | ') || 'aucune', 'aucune');
    const s = r.summary(); process.exitCode = s.allPassed ? 0 : 1;
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { if (ctx) await ctx.close(); srv.close(); }
})();
