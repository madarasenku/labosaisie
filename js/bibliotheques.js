/* ═══════════════════════════════════════════════════════════════
   LaboSaisie CPMI — bibliotheques.js                    ✅ v13.286
   Bibliothèques lourdes (Excel, PDF, graphiques) chargées À LA DEMANDE.

   Elles pesaient la moitié de l'application et étaient lues à chaque
   ouverture, même chez un agent qui n'a ni exports ni statistiques ; et
   comme le navigateur attend tous les scripts avant de démarrer
   l'application, elles retardaient la liste des dossiers de plusieurs
   secondes sur une connexion lente. Le premier export (ou la première
   statistique) les charge ; elles restent pré-cachées pour le hors-ligne.
   ═══════════════════════════════════════════════════════════════ */

const BIBLIOTHEQUES = {
  excel:      { fichiers: ['exceljs-4.4.0.min.js'], prete: () => typeof ExcelJS !== 'undefined' },
  graphiques: { fichiers: ['chart-4.4.1.umd.js'], prete: () => typeof Chart !== 'undefined' },
  // L'ordre compte : autotable se greffe sur jsPDF.
  pdf:        { fichiers: ['jspdf-2.5.1.umd.min.js', 'jspdf-autotable-3.8.2.min.js'],
                prete: () => !!(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API.autoTable) },
};
const _bibliothequesEnCours = {};

function _chargerScript(src) {
  return new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => ok();
    s.onerror = () => { s.remove(); ko(new Error(src)); };
    document.head.appendChild(s);
  });
}

/** Rend true quand la bibliothèque est utilisable, false si elle n'a pas pu
 *  être chargée (un nouvel appel réessaie). */
function chargerBibliotheque(nom) {
  const b = BIBLIOTHEQUES[nom];
  if (b.prete()) return Promise.resolve(true);
  if (!_bibliothequesEnCours[nom]) {
    _bibliothequesEnCours[nom] = (async () => {
      try {
        for (const f of b.fichiers) await _chargerScript('./vendor/' + f);
        return b.prete();
      } catch (e) {
        console.error('Bibliothèque non chargée :', e.message);
        return false;
      } finally { delete _bibliothequesEnCours[nom]; }
    })();
  }
  return _bibliothequesEnCours[nom];
}

async function pdfPret() {
  if (await chargerBibliotheque('pdf')) return true;
  toast('Bibliothèque PDF non disponible — vérifiez votre connexion internet', 'err');
  return false;
}

/** Dessine tout de suite si les graphiques sont prêts, sinon dès qu'ils le sont :
 *  l'écran s'affiche sans les attendre. */
function avecGraphiques(dessiner) {
  if (BIBLIOTHEQUES.graphiques.prete()) { dessiner(); return; }
  chargerBibliotheque('graphiques').then(ok => { if (ok) dessiner(); })
    .catch(e => console.error('graphiques :', e));
}
