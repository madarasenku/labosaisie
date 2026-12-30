/* ═══════════════════════════════════════════════════════════════
   LaboSaisie CPMI — age-sexe.js
   ✅ v13.284 — L'âge et le sexe ne manquent plus en silence.
   Chargé en script classique (portée globale), comme les autres modules.

   Sans âge, les valeurs normales sont celles d'un ADULTE : un nourrisson est
   mal interprété. Un dossier sur deux n'avait pas l'âge. L'application le
   demande donc au moment d'enregistrer, dans une petite fenêtre où l'on
   répond en deux touches ; « Je ne sais pas » reste possible.

   Un dossier ENCAISSÉ n'est plus modifiable par un agent : l'âge ou le sexe
   MANQUANT s'y ajoute par completer_age_sexe, qui ne remplace jamais une
   valeur déjà saisie.
   ═══════════════════════════════════════════════════════════════ */

const _asVide = v => v == null || String(v).trim() === '';
function manqueAgeSexe(p) { return { age: _asVide(p && p.age), sexe: _asVide(p && p.sexe) }; }
const _asBebe = nom => /(^|\s)(BB|BEBE|BÉBÉ|NN|NOUVEAU[- ]NE)(\s|$)/i.test(String(nom || ''));

/** Demande l'âge et le sexe manquants.
    → { age, sexe, inconnu } ; inconnu : l'un des deux reste vide. null : annulé. */
function demanderAgeSexe(patient) {
  const p = patient || {}, manque = manqueAgeSexe(p);
  return new Promise(rendre => {
    const vieux = document.getElementById('modal-age-sexe');
    if (vieux) vieux.remove();
    let unite = _asBebe(p.nom) ? 'mois' : 'ans', sexe = manque.sexe ? '' : p.sexe;
    const m = document.createElement('div');
    m.id = 'modal-age-sexe'; m.className = 'modal-backdrop'; m.style.zIndex = 9500;
    const choix = (nom, v, texte) => '<button type="button" class="btn btn-outline" data-' + nom + '="' + v + '" style="flex:1;justify-content:center;padding:12px 6px">' + texte + '</button>';
    m.innerHTML = '<div class="modal-box" role="dialog" aria-label="Âge et sexe du patient" style="max-width:400px;background:var(--surface,#fff)">'
      + '<div class="modal-title" style="margin-bottom:4px">' + (manque.age && manque.sexe ? 'Âge et sexe' : manque.age ? 'Âge' : 'Sexe') + ' du patient</div>'
      + '<p style="font-size:13px;color:var(--text-muted);margin:0 0 14px"><b>' + esc(p.nom || '') + '</b><br>'
      + (manque.age ? 'Sans l\'âge, les valeurs normales sont celles d\'un adulte.' : 'Les valeurs normales ne sont pas les mêmes pour un homme et une femme.') + '</p>'
      + (manque.age ? '<input id="as-age" class="modal-input" type="text" inputmode="decimal" autocomplete="off" placeholder="Âge" aria-label="Âge" style="font-size:18px;padding:12px;margin-bottom:8px">'
        + '<div style="display:flex;gap:8px;margin-bottom:14px">' + choix('u', 'ans', 'ans') + choix('u', 'mois', 'mois') + choix('u', 'jours', 'jours') + '</div>' : '')
      + (manque.sexe ? '<div style="display:flex;gap:8px;margin-bottom:14px">' + choix('s', 'M', 'Masculin') + choix('s', 'F', 'Féminin') + '</div>' : '')
      + '<div class="modal-error" id="as-err"></div>'
      + '<div style="display:flex;flex-direction:column;gap:8px;margin-top:6px">'
      + '<button type="button" class="btn btn-primary" data-ok style="justify-content:center;padding:12px">Enregistrer</button>'
      + '<button type="button" class="btn btn-outline" data-inconnu style="justify-content:center;padding:9px">Je ne sais pas</button></div></div>';
    const champ = m.querySelector('#as-age'), err = m.querySelector('#as-err');
    const peindre = () => m.querySelectorAll('[data-u],[data-s]').forEach(b => {
      const on = b.dataset.u ? b.dataset.u === unite : b.dataset.s === sexe;
      b.style.background = on ? 'var(--accent)' : ''; b.style.color = on ? '#fff' : ''; b.setAttribute('aria-pressed', on);
    });
    // Âge au format enregistré : « 26 » (années), « 3 mois », « 10 jours ».
    const age = () => {
      if (!manque.age) return p.age;
      const n = parseFloat(String(champ.value).replace(/\s/g, '').replace(',', '.'));
      return !isFinite(n) || n < 0 ? '' : unite === 'ans' ? String(n) : n + ' ' + unite;
    };
    const finir = r => { m.remove(); rendre(r); };
    m.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) { if (e.target === m) finir(null); return; }
      if (b.dataset.u) { unite = b.dataset.u; peindre(); champ.focus(); return; }
      if (b.dataset.s) { sexe = b.dataset.s; peindre(); return; }
      const a = age(), n = parseFloat(a);
      if (b.hasAttribute('data-inconnu')) { finir({ age: a || '', sexe: sexe || '', inconnu: !a || !sexe }); return; }
      if (!a) { err.textContent = 'Écrivez l\'âge, ou « Je ne sais pas ».'; champ.focus(); return; }
      if (manque.age && ((unite === 'ans' && n > 120) || (unite === 'mois' && n > 60) || (unite === 'jours' && n > 120))) {
        err.textContent = 'Vérifiez l\'âge : ' + n + ' ' + unite + ' ?'; champ.focus(); return;
      }
      if (!sexe) { err.textContent = 'Choisissez le sexe, ou « Je ne sais pas ».'; return; }
      finir({ age: a, sexe, inconnu: false });
    });
    m.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); finir(null); }
      else if (e.key === 'Enter' && e.target === champ) { e.preventDefault(); m.querySelector('[data-ok]').click(); }
    });
    document.body.appendChild(m);
    peindre();
    if (champ) champ.focus();
  });
}

// Reporte la réponse dans la fiche : les valeurs normales se recalculent.
function _asRemplirFiche(r) {
  const g = id => document.getElementById(id), m = /^([\d.]+)\s*(mois|jours)?$/.exec(String(r.age || ''));
  if (m && g('p_age')) { g('p_age').value = m[1]; if (g('p_age_unit')) g('p_age_unit').value = m[2] || 'ans'; }
  if (r.sexe && g('p_sexe')) g('p_sexe').value = r.sexe;
  onAgeInput();
}

/** NOUVEAU dossier : complète la fiche avant l'enregistrement. Faux : annulé. */
async function assurerAgeSexe(p) {
  const manque = manqueAgeSexe(p);
  if (!manque.age && !manque.sexe) return true;
  const r = await demanderAgeSexe(p);
  if (!r) return false;
  _asRemplirFiche(r);
  p.age = r.age || p.age; p.sexe = r.sexe || p.sexe;
  return true;
}

/** Ajoute sur la base l'âge / le sexe MANQUANT d'un dossier existant. */
async function completerAgeSexe(record, r) {
  if (!record || (!r.age && !r.sexe)) return false;
  const rep = await _rpcAvecDelai('completer_age_sexe', { p_token: TK(), p_id: record.id, p_age: r.age || '', p_sexe: r.sexe || '' });
  if (!rep || rep.delai || rep.error || rep.data !== 'ok') { toast('Âge et sexe non enregistrés sur le dossier', 'err'); return false; }
  const poser = x => { if (!x || !x.patient) return;
    if (_asVide(x.patient.age) && r.age) x.patient.age = r.age;
    if (_asVide(x.patient.sexe) && r.sexe) x.patient.sexe = r.sexe;
    x.patient.age_complete_le = new Date().toISOString(); };
  poser(record);
  const c = (typeof _dbCache !== 'undefined' ? _dbCache : []).find(x => String(x.id) === String(record.id));
  if (c !== record) poser(c);
  return true;
}

/** Résultats d'un dossier EXISTANT : demande ce qui manque, puis le complète. Faux : annulé. */
async function assurerAgeSexeResultats(record, p) {
  const base = manqueAgeSexe(record && record.patient), fiche = manqueAgeSexe(p);
  if (!base.age && !base.sexe) return true;
  let r = { age: p.age, sexe: p.sexe };
  if (fiche.age || fiche.sexe) {
    r = await demanderAgeSexe(p);
    if (!r) return false;
    _asRemplirFiche(r);
    p.age = r.age || p.age; p.sexe = r.sexe || p.sexe;
  }
  await completerAgeSexe(record, r);          // un refus n'empêche pas d'enregistrer les résultats
  return true;
}

// Saisie en série : bouton « âge ? » sur la ligne du patient.
function grilleAgeSexeHtml(r) {
  const manque = manqueAgeSexe(r.patient);
  if (!manque.age && !manque.sexe) return '';
  return ' · <button type="button" id="gage_' + r.id + '" onclick="grilleCompleterAge(' + r.id + ')" style="border:1px solid #d97706;background:#fff7ed;color:#9a3412;border-radius:6px;font-size:11px;font-weight:600;padding:2px 7px;cursor:pointer">'
    + (manque.age && manque.sexe ? 'Âge et sexe ?' : manque.age ? 'Âge ?' : 'Sexe ?') + '</button>';
}
async function grilleCompleterAge(id) {
  const r = _grilleDossier(id); if (!r) return;
  const rep = await demanderAgeSexe(r.patient);
  if (!rep || !await completerAgeSexe(r, rep)) return;
  const b = document.getElementById('gage_' + id), manque = manqueAgeSexe(r.patient);
  if (b && !manque.age && !manque.sexe) b.outerHTML = esc(formatAge(r.patient.age) + ' ' + r.patient.sexe);
  toast('✅ ' + (r.patient.nom || '') + ' : âge et sexe complétés', 'ok');
}
