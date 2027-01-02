// ════════════════════════════════════════════════════════════════════
//  v13.283 — Prescripteur trouvé en tapant quelques lettres ; et, en
//  modifiant un dossier, le LIEN suit le nom (la ristourne aussi).
// ════════════════════════════════════════════════════════════════════
const { serve, openApp, createReporter } = require('./helpers');
const P = (id, nom, specialite, structure, t) => ({ id, nom, specialite, structure, taux_ristourne: t || 0, actif: true });
const LISTE = [P(1, 'DR DJEREKE', 'MEDECIN', 'EPHD'), P(56, 'EXTERNE', '', ''), P(12, 'IDE AJAYI JULIHANA', 'SOINS INFIRMIER', 'CPMI', 10),
  P(3, 'IDE ADOUKOU', 'SOINS INFIRMIER', 'EPHD'), P(4, "IDE N'DRI ELIANE", 'SOINS INFIRMIER', 'EPHD'), P(5, 'SFDE AMANGOUA LYDIE', 'SAGE FEMME', 'EPHD'),
  P(6, 'SFDE AMICHIA', 'SAGE FEMME', 'CPMI', 10), P(7, 'SFDE ZAKEI', 'SAGE FEMME', 'EPHD'), P(8, 'SFDE ZEHI', 'SAGE FEMME', 'EPHD')];

(async () => {
  const r = createReporter('CHOIX RAPIDE DU PRESCRIPTEUR');
  const srv = await serve(8403);
  const { ctx, page, errors } = await openApp({ role: 'admin', username: 'admin', port: 8403, rpc: { get_prescripteurs: LISTE } });
  try {
    r.section('Recherche');
    const ch = q => page.evaluate(q => { const x = chercherPrescripteurs(q, _prescripteurs, {}); return (x.approche ? '~' : '') + x.liste.map(p => p.nom.split(' ')[1] || p.nom).join(','); }, q);
    r.check('« ama »', await ch('ama'), 'AMANGOUA');
    r.check('« zé » (accent)', await ch('zé'), 'ZEHI');
    r.check('« lydie » (prénom)', await ch('lydie'), 'AMANGOUA');
    r.check('« sf zehi » et « SF. DE ZEHI »', await ch('sf zehi') + ' ' + await ch('SF. DE ZEHI'), 'ZEHI ZEHI');
    r.check('« ndri » trouve N\'DRI', await ch('ndri'), "N'DRI");
    r.check('« docteur dje »', await ch('docteur dje'), 'DJEREKE');
    r.check('« amongoua » : faute de frappe, nom proche proposé', await ch('amongoua'), '~AMANGOUA');
    r.check('« xyzt » : rien d’inventé', await ch('xyzt'), '~');
    const frq = await page.evaluate(() => chercherPrescripteurs('', _prescripteurs, { 8: 5, 12: 9 }).liste.slice(0, 2).map(p => p.id).join());
    r.check('sans rien taper : les plus fréquents d’abord', frq, '12,8');

    r.section('Fiche d’identification');
    await page.evaluate(() => { showView('saisie'); if (typeof showSaisieStep === 'function') try { showSaisieStep(1); } catch (e) {} });
    const visible = await page.locator('#p_prescripteur_btn').isVisible();
    if (visible) await page.click('#p_prescripteur_btn'); else await page.evaluate(() => rechercherPrescripteurFiche());
    r.check('toucher la liste ouvre la recherche', visible + ' ' + await page.locator('#modal-presc-choix').count(), 'true 1');
    r.check('le curseur est déjà dans la case', await page.evaluate(() => document.activeElement.id), 'cp-recherche');
    const etat = () => page.evaluate(() => [document.getElementById('p_prescripteur_id').value, document.getElementById('p_medecin').value, document.querySelectorAll('#modal-presc-choix').length].join('|'));
    await page.keyboard.type('zeh'); await page.keyboard.press('Enter');
    r.check('« zeh » puis Entrée', await etat(), '8|SFDE ZEHI|0');
    await page.evaluate(() => rechercherPrescripteurFiche());
    await page.fill('#cp-recherche', 'am'); await page.locator('#cp-liste [data-i]', { hasText: 'AMICHIA' }).click();
    r.check('un toucher sur le nom', await etat(), '6|SFDE AMICHIA|0');
    await page.evaluate(() => rechercherPrescripteurFiche());
    await page.fill('#cp-recherche', 'sf koulibaly'); await page.locator('#cp-liste [data-i]').last().click();
    r.check('pas dans la liste : EXTERNE avec le nom écrit', await etat(), '56|SFDE KOULIBALY|0');
    r.check('… et la fiche est acceptée', await page.evaluate(() => validerPrescripteur()), true);
    await page.evaluate(() => rechercherPrescripteurFiche()); await page.keyboard.press('Escape');
    r.check('Échap : rien ne change', await etat(), '56|SFDE KOULIBALY|0');

    r.section('v13.291 — Patient venu de lui-même');
    const patient = () => page.evaluate(() => { const p = getPatient(); return p.medecin + '/' + (p.venu_seul === true); });
    await page.evaluate(() => rechercherPrescripteurFiche());
    r.check('bouton visible sans rien taper', await page.locator('#cp-lui-meme').isVisible(), true);
    await page.click('#cp-lui-meme');
    r.check('un seul appui : EXTERNE sur le bulletin', await etat(), '56|EXTERNE|0');
    r.check('… et la fiche est acceptée', await page.evaluate(() => validerPrescripteur()), true);
    r.check('le dossier retient qu’il est venu seul', await patient(), 'EXTERNE/true');
    await page.evaluate(() => { document.getElementById('p_medecin').value = ''; document.getElementById('p_medecin').dispatchEvent(new Event('input', { bubbles: true })); });
    r.check('nom effacé à la main : de nouveau obligatoire', await page.evaluate(() => validerPrescripteur()), false);
    await page.fill('#p_medecin', 'EXTERNE');
    r.check('« EXTERNE » tapé à la main : toujours refusé', await page.evaluate(() => validerPrescripteur()), false);
    await page.evaluate(() => rechercherPrescripteurFiche()); await page.click('#cp-lui-meme');
    await page.evaluate(() => rechercherPrescripteurFiche());
    await page.fill('#cp-recherche', 'zeh'); await page.keyboard.press('Enter');
    r.check('on peut revenir à un prescripteur', await etat() + ' ' + await patient(), '8|SFDE ZEHI|0 SFDE ZEHI/false');
    await page.evaluate(() => rechercherPrescripteurFiche()); await page.click('#cp-lui-meme');
    await page.evaluate(async () => { window.showConfirmModal = async () => true; window.confirm = () => true; await newPatient(); });
    r.check('patient suivant : rien n’est repris', await patient(), '/false');
    const rouvert = await page.evaluate(async () => {
      const f = Object.getOwnPropertyNames(window).find(n => typeof window[n] === 'function' && /Afficher la fiche d'identification, masquer la zone/.test(String(window[n])));
      const rec = getDB()[0]; const garde = [rec.patient, rec.prescripteur_id]; const v = [];
      for (const seul of [true, false]) {
        rec.prescripteur_id = 56; rec.patient = { ...garde[0], medecin: 'EXTERNE' }; if (seul) rec.patient.venu_seul = true;
        await window[f](rec.id); v.push(document.getElementById('p_medecin').value + ':' + validerPrescripteur());
      }
      [rec.patient, rec.prescripteur_id] = garde; return v.join(' '); });
    r.check('dossier rouvert : gardé ; ancien EXTERNE sans nom : à compléter', rouvert, 'EXTERNE:true :false');
    const modif = await page.evaluate(async () => {
      const rec = getDB()[0]; rec.prescripteur_id = 12; rec.patient.medecin = 'IDE AJAYI JULIHANA';
      const recu = []; const vrai = window.updateRecordRemote; window.updateRecordRemote = async (id, x) => { recu.push([x.patient.medecin, x.prescripteur_id, !!x.patient.venu_seul].join('|')); Object.assign(rec, x); return { ...rec }; };
      const f = Object.getOwnPropertyNames(window).find(n => typeof window[n] === 'function' && /edit-patient-modal-bd'\s*;/.test(String(window[n])));
      await window[f](rec.id); rechercherPrescripteurModif(); document.querySelector('#cp-lui-meme').click(); await savePatientEdit(rec.id);
      await window[f](rec.id); await savePatientEdit(rec.id);
      await window[f](rec.id); document.getElementById('ep_medecin').value = 'IDE ADOUKOU'; await savePatientEdit(rec.id);
      window.updateRecordRemote = vrai; return recu.join(' ; '); });
    r.check('fenêtre Modifier : posé, gardé, puis retiré avec un vrai nom', modif, 'EXTERNE|56|true ; EXTERNE|56|true ; IDE ADOUKOU|3|false');

    r.section('Modifier un dossier : le lien suit le nom');
    const lien = await page.evaluate(() => { const rec = { prescripteur_id: 12, patient: { medecin: 'IDE AJAYI JULIHANA' } };
      return ['IDE ADOUKOU', 'sf zehi', 'IDE INCONNU', 'IDE  Ajayi Julihana', ''].map(n => prescripteurPourNom(n, rec)).join(); });
    r.check('liste, titre mal écrit, inconnu → EXTERNE, inchangé, vide', lien, '3,8,56,12,12');
    const envoi = await page.evaluate(async () => {
      const rec = getDB()[0]; rec.prescripteur_id = 12; rec.patient.medecin = 'IDE AJAYI JULIHANA';
      let recu = null; const vrai = window.updateRecordRemote; window.updateRecordRemote = async (id, x) => { recu = x; return { ...rec, ...x }; };
      const f = Object.getOwnPropertyNames(window).find(n => typeof window[n] === 'function' && /edit-patient-modal-bd'\s*;/.test(String(window[n])));
      await window[f](rec.id); rechercherPrescripteurModif();
      document.querySelector('#cp-recherche').value = 'adou'; document.querySelector('#cp-recherche').dispatchEvent(new Event('input'));
      document.querySelector('#cp-liste [data-i]').click();
      await savePatientEdit(rec.id); window.updateRecordRemote = vrai;
      return recu && [recu.patient.medecin, recu.prescripteur_id].join('|');
    });
    r.check('« Chercher » dans la fenêtre de modification', envoi, 'IDE ADOUKOU|3');
    r.check('aucune erreur page', errors.join(' | ') || 'aucune', 'aucune');
    const s = r.summary(); process.exitCode = s.allPassed ? 0 : 1;
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { await ctx.close(); srv.close(); }
})();
