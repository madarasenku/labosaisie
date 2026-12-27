// ════════════════════════════════════════════════════════════════════
//  v13.281 — Impression : plus de lien (ni dans le code QR, ni l'adresse du
//  site imprimée par le navigateur dans les marges) ; le prix du dossier est
//  sur la feuille et dans le code QR.
// ════════════════════════════════════════════════════════════════════
const { serve, openApp, createReporter } = require('./helpers');
const v = (x, u) => ({ valeur: String(x), unite: u, interp: 'Normal' });
const dossier = extra => Object.assign({ id: 8101, type: 'Dossier', montant: 12500, created_at: '2026-12-20T09:00:00Z', created_by: 'essai',
  patient: { nom: 'ESSAI PRIX', dossier: '0002-1226', sexe: 'F', age: '30', date: '2026-12-20', share_token: 'jeton-secret-1' },
  resultats: { _types: ['Hématologie', 'Biochimie'], _examens_coches: { 'Hématologie': ['NFS — Numération Formule Sanguine'], 'Biochimie': ['Glycémie à jeun'] },
    'Hématologie': { 'Globules blancs (GB)': v(6.4, '10³/µL'), 'Hémoglobine (Hb)': v(13, 'g/dL') }, 'Biochimie': { 'Glycémie à jeun': v(0.9, 'g/L') } } }, extra || {});

(async () => {
  const r = createReporter('IMPRESSION — PRIX, SANS LIEN');
  const srv = await serve(8398);
  let ctx;
  try {
    const app = await openApp({ role: 'admin', port: 8398 });
    ctx = app.ctx; const { page, errors } = app;
    // Imprime pour de vrai (print neutralisé) et note les textes mis en code QR.
    const imprimer = d => page.evaluate(async d => {
      window.print = () => {};
      const vrai = window.__qrVrai || (window.__qrVrai = generateQRDataURL), qr = [];
      window.generateQRDataURL = (t, n) => { qr.push(t); return vrai(t, n); };
      await buildAndPrint(prepareRecordForPrint(d));
      const div = document.getElementById('print-render');
      return { qr: qr.join('\n---\n'), html: div.innerHTML, pied: div.querySelector('.cr-foot-fixed').textContent };
    }, d);

    r.section('Compte rendu');
    const a = await imprimer(dossier());
    r.check('prix au pied de la feuille', /Prix : 12 500 FCFA/.test(a.pied), true);
    r.check('prix dans le code QR', /\nPrix: 12 500 FCFA$/.test(a.qr), true);
    r.check('code QR : dossier et patient', /Dossier: 0002-1226\nPatient: ESSAI PRIX/.test(a.qr), true);
    r.check('aucun lien dans le code QR', /http|share|jeton/.test(a.qr), false);
    r.check('aucun lien sur la feuille', /https?:|jeton-secret/.test(a.html.replace(/data:image[^"]+/g, '')), false);
    r.check('sans prix enregistré : rien n’est inventé', /Prix|FCFA/.test((await imprimer(dossier({ montant: 0 }))).pied), false);
    r.check('bilan prénatal : le forfait', /Prix : 20 000 FCFA/.test((await imprimer(dossier({ montant: 10000, est_bpn: true }))).pied), true);

    // Le navigateur n'écrit l'adresse du site que s'il y a une marge de page.
    const marges = () => page.evaluate(() => {
      const m = [];
      const lire = rs => [...rs].forEach(x => { if (x instanceof CSSPageRule) m.push(x.style.margin); else if (x.cssRules) lire(x.cssRules); });
      [...document.querySelectorAll('#print-render style')].forEach(s => lire(s.sheet.cssRules));
      return m.filter(Boolean).pop();
    });
    r.section('Adresse du site dans les marges');
    await imprimer(dossier());
    r.check('compte rendu : marge de page nulle', await marges(), '0px');
    const cadre = await page.evaluate(() => {
      const d = document.getElementById('print-render');
      d.innerHTML = '<style>@page{size:A4;margin:12mm 10mm}</style><h1 id="t1">Titre</h1><table id="t2"><tr><td>x</td></tr></table>';
      cadrerImpression(d);
      const c = d.querySelector('.imp-cadre');
      return [!!c.querySelector('tbody #t1'), !!c.querySelector('tbody #t2'), getComputedStyle(c.tHead).display, getComputedStyle(c.tFoot).display].join(' ');
    });
    r.check('listes : contenu gardé, marges répétées à chaque feuille', cadre, 'true true table-header-group table-footer-group');
    r.check('listes : marge de page nulle', await marges(), '0px');
    const branchees = await page.evaluate(() => [imprimerElectro, imprimerTdr, imprimerRegistre, imprimerCloture].map(f => /cadrerImpression\(/.test(String(f))).join(' '));
    r.check('électrophorèses, TDR, registre et clôture passent par ce cadre', branchees, 'true true true true');

    r.check('aucune erreur page', errors.join(' | ') || 'aucune', 'aucune');
    const s = r.summary(); process.exitCode = s.allPassed ? 0 : 1;
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { if (ctx) await ctx.close(); srv.close(); }
})();
