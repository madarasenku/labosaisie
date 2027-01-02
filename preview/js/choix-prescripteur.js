/* ═══════════════════════════════════════════════════════════════
   LaboSaisie CPMI — choix-prescripteur.js
   ✅ v13.283 — Trouver un prescripteur en tapant deux ou trois lettres,
   au lieu de parcourir toute la liste. Script classique (portée globale).

   • La liste d'origine (#p_prescripteur_id) reste la source : cette fenêtre
     ne fait que la régler. Toucher la liste ouvre la recherche.
   • Avant toute frappe : les prescripteurs les plus fréquents d'abord.
   • « sf zehi », « Zéhi », « amongoua » trouvent SFDE ZEHI et SFDE AMANGOUA :
     accents, titres mal écrits et une faute de frappe sont acceptés.
   • Nom absent de la liste : un geste le met en EXTERNE, nom écrit.
   • ✅ v13.291 — Patient sans prescripteur : bouton « Venu de lui-même ».
     Le bulletin porte EXTERNE (demande de l'administrateur), et la base ne
     calcule pas de ristourne sur ce mot. Le repère patient.venu_seul distingue
     ce cas d'un nom oublié, toujours refusé à l'enregistrement.
   ═══════════════════════════════════════════════════════════════ */

// Case du nom : « EXTERNE » y est permis seulement si le patient est venu seul.
function marquerVenuSeul(oui) {
  const med = document.getElementById('p_medecin');
  if (!med) return;
  if (oui) { med.value = 'EXTERNE'; med.dataset.seul = '1'; delete med.dataset.auto; } else delete med.dataset.seul;
}
const estVenuSeul = () => { const med = document.getElementById('p_medecin');
  return !!med && med.dataset.seul === '1' && /^externe$/i.test(med.value.trim()); };
const _cpSimple = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toUpperCase().replace(/[’'`]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim();
// Titres : « SF », « SF DE », « SF. » → SFDE ; « DOCTEUR » → DR.
const cpTitre = s => String(s || '').replace(/\s+/g, ' ').trim().toUpperCase()
  .replace(/^S\.?\s?F\.?(\s?D\.?\s?E\.?)?(?=\s|$)\s*/, 'SFDE ').replace(/^(DOCTEUR|DR\.)\s*/, 'DR ').replace(/^IDE\.\s*/, 'IDE ').trim();

// Vrai si a et b diffèrent d'une lettre au plus (oubliée, en trop ou changée).
function _cpPresque(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1);
}

// { liste, approche } — approche : rien d'exact, on propose les noms voisins.
function chercherPrescripteurs(texte, tous, frequence) {
  const freq = frequence || {};
  const tri = (a, b) => (freq[b.id] || 0) - (freq[a.id] || 0) || String(a.nom).localeCompare(String(b.nom), 'fr');
  const mots = _cpSimple(cpTitre(texte)).split(' ').filter(Boolean);
  if (!mots.length) return { liste: tous.slice().sort(tri), approche: false };
  const cherche = accepte => tous.map(p => {
    const nom = _cpSimple(p.nom).split(' '), reste = _cpSimple([p.specialite, p.structure].join(' ')).split(' ');
    let points = 0;
    for (const m of mots) {
      if (nom.some(n => n.startsWith(m))) points += 3;
      else if (nom.some(n => m.length > 1 && n.includes(m))) points += 2;
      else if (reste.some(n => m.length > 2 && n.startsWith(m))) points += 1;
      else if (accepte && m.length > 3 && nom.some(n => n.length > 3 && (_cpPresque(m, n) || _cpPresque(m, n.slice(0, m.length))))) points += 1;
      else return null;
    }
    return { p, points };
  }).filter(Boolean).sort((a, b) => b.points - a.points || tri(a.p, b.p)).map(x => x.p);
  const exact = cherche(false);
  return exact.length ? { liste: exact, approche: false } : { liste: cherche(true), approche: true };
}

function _cpFrequence() {
  const f = {};
  (typeof getDB === 'function' ? getDB() : []).forEach(r => { if (r.prescripteur_id) f[r.prescripteur_id] = (f[r.prescripteur_id] || 0) + 1; });
  return f;
}

/** Ouvre la recherche. onChoix(prescripteur, nomLibre, venuSeul) — nomLibre : externe hors liste. */
function ouvrirChoixPrescripteur(onChoix) {
  const vieux = document.getElementById('modal-presc-choix');
  if (vieux) vieux.remove();
  const tous = (_prescripteurs || []).filter(p => p.actif !== false), freq = _cpFrequence();
  const externe = tous.find(_estPrescExterne);
  const m = document.createElement('div');
  m.id = 'modal-presc-choix'; m.className = 'modal-backdrop';
  m.style.cssText = 'z-index:9500;align-items:flex-start;padding-top:6vh';
  m.innerHTML = '<div class="modal-box" role="dialog" aria-label="Chercher un prescripteur" style="max-width:460px;max-height:78vh;max-height:78dvh;display:flex;flex-direction:column;overflow:hidden;background:var(--surface,#fff)">'
    + '<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px"><div class="modal-title" style="margin:0;flex:1">Prescripteur</div>'
    + '<button type="button" class="btn btn-outline" data-fermer style="padding:6px 12px">Fermer</button></div>'
    + '<input id="cp-recherche" class="modal-input" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" placeholder="Tapez quelques lettres : AMA, ZEHI…" style="font-size:16px;padding:12px;flex:none">'
    + (externe ? '<button type="button" id="cp-lui-meme" class="btn btn-outline" style="flex:none;display:block;margin-top:10px;width:100%;min-height:48px;padding:8px 12px;text-align:left">'
      + '<b style="display:block">Venu de lui-même</b><span style="display:block;font-size:12px;color:var(--text-muted);font-weight:400">Aucun prescripteur : EXTERNE sur le bulletin</span></button>' : '')
    + '<div id="cp-info" style="font-size:12px;color:var(--text-muted);margin:8px 2px 6px;flex:none"></div>'
    + '<div id="cp-liste" style="overflow-y:auto;overscroll-behavior:contain;flex:1;min-height:0"></div></div>';
  document.body.appendChild(m);
  const champ = m.querySelector('#cp-recherche'), zone = m.querySelector('#cp-liste'), info = m.querySelector('#cp-info');
  let choix = [], pos = 0;

  const fermer = () => m.remove();
  const prendre = i => { const c = choix[i]; if (!c) return; fermer(); onChoix(c.p, c.libre || ''); };
  const surligner = () => zone.querySelectorAll('[data-i]').forEach((el, i) => {
    el.style.background = i === pos ? 'var(--accent-light,#e0f2f1)' : 'transparent';
    if (i === pos) el.scrollIntoView({ block: 'nearest' });
  });
  const afficher = () => {
    const texte = champ.value.trim(), r = chercherPrescripteurs(texte, tous, freq);
    choix = r.liste.map(p => ({ p }));
    const libre = cpTitre(texte);
    const inconnu = texte.length > 1 && externe && !tous.some(p => _cpSimple(p.nom) === _cpSimple(libre));
    if (inconnu) choix.push({ p: externe, libre });
    pos = 0;
    info.textContent = !texte ? 'Les plus fréquents en premier'
      : !r.liste.length ? 'Pas dans la liste'
      : r.approche ? 'Orthographe proche :' : r.liste.length + ' trouvé' + (r.liste.length > 1 ? 's' : '');
    zone.innerHTML = choix.map((c, i) => '<button type="button" data-i="' + i + '" style="display:block;width:100%;text-align:left;border:0;border-bottom:1px solid var(--border);background:transparent;color:inherit;font:inherit;padding:11px 10px;cursor:pointer">'
      + (c.libre ? '<b>' + esc(c.libre) + '</b><span style="display:block;font-size:12px;color:var(--text-muted)">Pas dans la liste : enregistrer comme EXTERNE sous ce nom</span>'
        : '<b>' + esc(c.p.nom) + '</b><span style="display:block;font-size:12px;color:var(--text-muted)">' + esc([c.p.specialite, c.p.structure].map(x => String(x || '').trim()).filter(Boolean).join(' · ')) + '</span>')
      + '</button>').join('');
    surligner();
  };
  const lui = m.querySelector('#cp-lui-meme');
  if (lui) lui.addEventListener('click', () => { fermer(); onChoix(externe, '', true); });
  champ.addEventListener('input', afficher);
  champ.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pos = Math.max(0, Math.min(choix.length - 1, pos + (e.key === 'ArrowDown' ? 1 : -1))); surligner(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (champ.value.trim() || pos) prendre(pos); }
  });
  m.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); fermer(); } });
  m.addEventListener('click', e => {
    const b = e.target.closest('[data-i]');
    if (b) prendre(Number(b.dataset.i)); else if (e.target === m || e.target.closest('[data-fermer]')) fermer();
  });
  afficher();
  champ.focus();
}

// Fiche d'identification : la liste s'ouvre en recherche.
function rechercherPrescripteurFiche() {
  const sel = document.getElementById('p_prescripteur_id');
  if (!sel || sel.disabled) return;
  if (!(_prescripteurs || []).length) { toast('Liste des prescripteurs non chargée : écrivez le nom dessous', 'err'); return; }
  ouvrirChoixPrescripteur((p, libre, seul) => {
    const med = document.getElementById('p_medecin');
    marquerVenuSeul(seul);
    if (libre && med) { med.value = libre; delete med.dataset.auto; }
    sel.value = String(p.id);
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

// Fenêtre « Modifier les informations patient » : le nom ET le lien changent
// ensemble. Avant, seul le nom changeait : la ristourne restait au précédent.
function rechercherPrescripteurModif() {
  const champ = document.getElementById('ep_medecin');
  if (!champ || !(_prescripteurs || []).length) return;
  ouvrirChoixPrescripteur((p, libre, seul) => {
    champ.value = seul ? 'EXTERNE' : libre || (_estPrescExterne(p) ? '' : p.nom);
    if (seul) champ.dataset.seul = '1'; else delete champ.dataset.seul;
    if (!champ.value) { champ.placeholder = 'NOM DU PRESCRIPTEUR EXTERNE'; champ.focus(); }
  });
}
/** Prescripteur à lier pour ce nom : inchangé si le nom n'a pas bougé, sinon celui
    de la liste qui porte ce nom, à défaut EXTERNE. */
function prescripteurPourNom(nom, record) {
  const ancien = (record && record.prescripteur_id) || null;
  const n = _cpSimple(nom);
  if (!n || n === _cpSimple(record && record.patient && record.patient.medecin)) return ancien;
  const tous = _prescripteurs || [];
  const p = tous.find(x => _cpSimple(x.nom) === n) || tous.find(x => _cpSimple(x.nom) === _cpSimple(cpTitre(nom))) || tous.find(_estPrescExterne);
  return p ? p.id : ancien;
}
