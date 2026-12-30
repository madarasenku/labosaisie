// ============================================================
//  INTERPRÉTATION — profil d'électrophorèse et synthèse d'un bilan
//
//  1) L'électrophorèse s'interprète sur le PROFIL seul (AA, AS, SC…) : les
//     fractions (Hb A, A2, F, S, C…) sont des mesures, jamais commentées
//     une par une.
//  2) Un bilan (plusieurs domaines de biochimie) reçoit à la fin une synthèse
//     d'une ligne par domaine : Normal / À surveiller / Anormal.
//
//  Règles de prudence :
//   · la synthèse ne lit que les examens DEMANDÉS et les mêmes anomalies que
//     les tableaux : elle ne peut pas les contredire ;
//   · elle décrit et propose un contrôle, elle ne pose pas de diagnostic ;
//   · tout dosage hors norme est cité, même sans phrase prévue pour lui.
// ============================================================

const IB_NORMAL = 0, IB_SURVEILLER = 1, IB_ANORMAL = 2;
const IB_LIBELLES = ['Normal', 'À surveiller', 'Anormal'];

// ── Électrophorèse : une phrase par profil (dernier champ : porteur sain) ──
const IB_PROFILS_HB = [
  [/\bAA\b/,  IB_NORMAL,     'Électrophorèse normale : pas d\'hémoglobine anormale décelée.'],
  [/\bAS\b/,  IB_SURVEILLER, 'Trait drépanocytaire : porteur sain, sans maladie. Électrophorèse du conjoint conseillée avant un projet d\'enfant.', true],
  [/\bAC\b/,  IB_SURVEILLER, 'Trait HbC : porteur sain, sans maladie. Électrophorèse du conjoint conseillée avant un projet d\'enfant.', true],
  [/\bSS\b/,  IB_ANORMAL,    'Drépanocytose homozygote SS (syndrome drépanocytaire majeur) : suivi spécialisé nécessaire.'],
  [/\bSC\b/,  IB_ANORMAL,    'Drépanocytose SC (syndrome drépanocytaire majeur) : suivi spécialisé nécessaire.'],
  [/\bCC\b/,  IB_SURVEILLER, 'Hémoglobinose C homozygote : avis médical conseillé.'],
  [/thalass[ée]mie mineure/i, IB_SURVEILLER, 'Trait β-thalassémique : porteur sain. Électrophorèse du conjoint conseillée avant un projet d\'enfant.', true],
  [/thalass[ée]mie majeure/i, IB_ANORMAL,    'β-thalassémie majeure : suivi spécialisé nécessaire.'],
  [/\bAF\b/,  IB_SURVEILLER, 'Hémoglobine fœtale élevée : normale chez le nourrisson, à explorer au-delà.'],
];
function interpretationProfilHb(profil) {
  const s = crV(profil);
  if (!s) return null;
  const t = IB_PROFILS_HB.find(x => x[0].test(s));
  return t ? { niveau: t[1], texte: t[2], porteur: !!t[3] } : null;
}

// ── Interprétation d'un dosage : celle enregistrée, sinon recalculée ──
//   (hémostase, HbA1c… sont parfois enregistrées sans interprétation « — »).
function interpDosage(p, v, profile) {
  if (!p || !v) return '';
  // « 1. 37 » ou « 1,37 » étaient lus « 1 » à la saisie : l'interprétation alors
  // enregistrée peut être fausse, on la recalcule.
  const malEcrit = /[\s,]/.test(crV(v.valeur));
  // Âge ou sexe ajoutés APRÈS la saisie : jugés alors avec les normes de l'adulte.
  const aRefaire = malEcrit || (profile && profile.recalculer);
  if (!aRefaire && (v.interp === 'Élevé' || v.interp === 'Bas' || v.interp === 'Normal')) return v.interp;
  const n = ibNombre(v.valeur);
  if (n == null) return '';
  if (v.unite && p.unit && String(v.unite) !== String(p.unit)) return '';  // autre unité que la référence
  if (p.id === 'tp' && n < 10) return '';                                  // INR saisi dans la case TP (%)
  const ref = getRef(p.id, profile);
  if (!crV(ref ? ref.ref : p.ref)) return '';
  const i = interprete(n, ref ? ref.lo : p.lo, ref ? ref.hi : p.hi);
  // « < 4 » ne peut pas être dit élevé, ni « > 200 » bas.
  if ((/^[<≤]/.test(crV(v.valeur)) && i === 'Élevé') || (/^[>≥]/.test(crV(v.valeur)) && i === 'Bas')) return '';
  return i;
}
function ibNombre(x) {
  const n = parseFloat(String(x == null ? '' : x).replace(/[\s<>≤≥]/g, '').replace(',', '.'));
  return isNaN(n) ? null : n;
}
// Limites du vraisemblable (unité par défaut) : au-delà, c'est une faute de
// frappe (glycémie « 71 » pour 0,71) — on demande de vérifier, on n'interprète pas.
const IB_VRAISEMBLABLE = { gly: [0.1, 10], hba: [3, 20], crea: [1, 400], uree: [0.02, 6], na: [90, 200], k: [1.5, 10],
  cl: [60, 150], ca: [30, 200], chol: [0.2, 12], hb: [1.5, 25], gbc: [0.1, 900], plt: [1, 3000] };
function ibInvraisemblable(p, v) {
  const b = IB_VRAISEMBLABLE[p.id], n = ibNombre(v.valeur);
  if (!b || n == null || /^[<>≤≥]/.test(crV(v.valeur)) || (v.unite && v.unite !== p.unit)) return false;
  return n < b[0] || n > b[1];
}
function ibNom(n) { return String(n).replace(/\s*⚙\s*$/, ''); }
// « 1. 37 » → « 1.37 » (espace tapé après le point)
function ibPropre(x) { return crV(x).replace(/(\d)\s*([.,])\s*(?=\d)/g, '$1$2'); }
function ibMaj(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
function ibListe(t) { return t.length < 2 ? t.join('') : t.slice(0, -1).join(', ') + ' et ' + t[t.length - 1]; }

// Lecture d'un groupe de dosages : { id: {p, n, val, unite, interp} }
function ibLire(groupe, res, profile, autorises) {
  const out = {};
  (groupe || []).forEach(p => {
    if (autorises && !autorises.has(p.name)) return;
    const v = res[p.name];
    if (!v || crV(v.valeur) === '' || ibInvraisemblable(p, v)) return;
    out[p.id] = { p, n: ibNombre(v.valeur), val: ibPropre(v.valeur), unite: v.unite || p.unit || '',
                  std: !v.unite || v.unite === p.unit, interp: interpDosage(p, v, profile) };
  });
  return out;
}
const ibHaut = d => !!d && d.interp === 'Élevé';
const ibBas  = d => !!d && d.interp === 'Bas';
const ibVal  = d => d.val + (d.unite ? ' ' + d.unite : '');

// Ligne de synthèse : des phrases, chacune avec son niveau ; le plus haut l'emporte.
function ibLigne(domaine) {
  const L = { domaine, niveau: IB_NORMAL, phrases: [], cites: new Set() };
  L.dire = (niveau, texte, ids) => {
    L.niveau = Math.max(L.niveau, niveau); L.phrases.push(texte);
    (ids || []).forEach(i => L.cites.add(i));
  };
  // Tout dosage hors norme qui n'a pas été cité l'est ici ; un dosage sans
  // valeur normale est renvoyé au médecin, jamais annoncé « normal ».
  L.reste = d => {
    const t = Object.keys(d).filter(k => !L.cites.has(k) && (ibHaut(d[k]) || ibBas(d[k])))
      .map(k => ibNom(d[k].p.name) + (ibHaut(d[k]) ? ' élevé(e)' : ' bas(se)') + ' (' + ibVal(d[k]) + ')');
    if (t.length) L.dire(IB_SURVEILLER, 'Hors norme : ' + t.join(', ') + '.');
    const sans = Object.keys(d).filter(k => !d[k].interp && !L.cites.has(k)).map(k => ibNom(d[k].p.name) + ' (' + ibVal(d[k]) + ')');
    if (sans.length) { L.sansNorme = true; L.phrases.push('À interpréter par le médecin : ' + sans.join(', ') + '.'); }
  };
  L.finir = normal => { if (!L.phrases.length) L.phrases.push(normal); return L; };
  return L;
}

// ── Sang (NFS, VS) ──────────────────────────────────────────
function ibSang(hema, profile) {
  const d = ibLire(HEMA_PARAMS, hema, profile), f = ibLire(HEMA_FL, hema, profile);
  if (!d.gbc && !d.hb && !d.vs) return null;
  const L = ibLigne(d.hb || d.gbc ? 'Sang (NFS)' : 'VS');
  // Formule : jugée en valeur absolue, comme dans le tableau NFS.
  Object.keys(f).forEach(k => {
    const x = f[k];
    if (x.n == null || !/µL/.test(x.unite)) { delete f[k]; return; }
    x.interp = interprete(x.n, x.p.lo, x.p.hi);
  });
  if (ibBas(d.hb)) {
    const micro = ibBas(d.vgm), macro = ibHaut(d.vgm);
    const g = d.hb.std && d.hb.n != null ? d.hb.n : null;
    // Degrés OMS de l'adulte ; chez l'enfant, seule l'anémie sévère est qualifiée.
    const enfant = profile && profile.age != null && profile.age < 12;
    const severe = g != null && g < (enfant ? 7 : 8), nette = g != null && g < (enfant ? 10 : 11);
    const force = g == null ? '' : severe ? ' sévère' : enfant ? '' : nette ? ' modérée' : ' légère';
    const genre = !d.vgm ? '' : micro ? ' microcytaire' : macro ? ' macrocytaire' : ' normocytaire';
    const suite = severe ? 'avis médical rapide.'
      : micro ? 'bilan martial (ferritine) conseillé.'
      : macro ? 'dosage de la vitamine B12 et des folates à discuter.'
      : 'à confronter à la clinique (réticulocytes, ferritine).';
    L.dire(nette ? IB_ANORMAL : IB_SURVEILLER,
      'Anémie' + force + genre + (micro && ibBas(d.tcmh) ? ' hypochrome' : '') + ' (Hb ' + ibVal(d.hb) + ') : ' + suite,
      ['hb', 'gr', 'ht', 'vgm', 'tcmh', 'ccmh']);
  } else if (ibHaut(d.hb)) {
    L.dire(IB_SURVEILLER, 'Hémoglobine élevée (' + ibVal(d.hb) + ') : à contrôler.', ['hb', 'gr', 'ht']);
  } else if (d.hb && ibBas(d.vgm)) {
    L.dire(IB_SURVEILLER, 'Microcytose sans anémie (VGM ' + ibVal(d.vgm) + ') : ferritine à discuter.', ['vgm', 'tcmh', 'ccmh']);
  } else if (d.hb && ibHaut(d.vgm)) {
    L.dire(IB_SURVEILLER, 'Macrocytose sans anémie (VGM ' + ibVal(d.vgm) + ') : à contrôler.', ['vgm', 'tcmh', 'ccmh']);
  }
  if (ibHaut(d.gbc)) {
    const q = ibHaut(f.pnn) ? ' à neutrophiles' : ibHaut(f.lymp) ? ' à lymphocytes' : '';
    L.dire(IB_ANORMAL, 'Globules blancs élevés' + q + ' (' + ibVal(d.gbc) + ') : rechercher une infection ou une inflammation.',
      ['gbc'].concat(ibHaut(f.pnn) ? ['pnn'] : ibHaut(f.lymp) ? ['lymp'] : []));
  } else if (ibBas(d.gbc)) {
    L.dire(IB_SURVEILLER, 'Globules blancs bas (' + ibVal(d.gbc) + ') : à contrôler.', ['gbc']);
  }
  if (ibHaut(f.pne)) L.dire(IB_SURVEILLER, 'Éosinophiles élevés (' + ibVal(f.pne) + ') : rechercher une parasitose (selles) ou une allergie.', ['pne']);
  if (ibBas(f.pnn) && f.pnn.n < 1000) L.dire(IB_ANORMAL, 'Neutrophiles très bas (' + ibVal(f.pnn) + ') : avis médical.', ['pnn']);
  if (ibBas(d.plt)) {
    const grave = d.plt.std && d.plt.n != null && d.plt.n < 50;
    L.dire(d.plt.std && d.plt.n != null && d.plt.n < 100 ? IB_ANORMAL : IB_SURVEILLER,
      'Plaquettes basses (' + ibVal(d.plt) + ') : ' + (grave ? 'avis médical rapide.' : 'à contrôler.'), ['plt']);
  } else if (ibHaut(d.plt)) {
    L.dire(IB_SURVEILLER, 'Plaquettes élevées (' + ibVal(d.plt) + ') : à contrôler.', ['plt']);
  }
  if (ibHaut(d.vs)) L.dire(IB_SURVEILLER, 'VS accélérée (' + ibVal(d.vs) + ').', ['vs']);
  L.reste(Object.assign({}, d, f));
  return L.finir(d.hb || d.gbc ? 'Pas d\'anémie ; globules blancs et plaquettes normaux.' : 'VS normale.');
}

// ── Paludisme, inflammation, Widal ──────────────────────────
function ibPalu(hema) {
  const ge = crV(hema['GE - Résultat']), tdr = crV(hema['GE - TDR']);
  if (!ge && !tdr) return null;
  const L = ibLigne('Paludisme');
  const gePos = /posit/i.test(ge), tdrPos = /posit/i.test(tdr);
  if (gePos) {
    const esp = crV(hema['GE - Espèce']), dens = crV(hema['GE - Densité parasitaire (/µL)']);
    const det = [esp, dens ? dens + ' /µL' : ''].filter(Boolean).join(', ');
    L.dire(IB_ANORMAL, 'Goutte épaisse positive' + (det ? ' (' + det + ')' : '') + ' : paludisme à traiter sur avis médical.');
  } else if (tdrPos) {
    L.dire(IB_ANORMAL, ge ? 'TDR positif avec goutte épaisse négative : paludisme récent possible, à confronter à la clinique.'
                          : 'TDR positif : à confirmer par la goutte épaisse.');
  }
  return L.finir('Pas de paludisme décelé.');
}
function ibCRP(sero) {
  const brut = crV(sero['CRP - Valeur']);
  if (!brut) return null;
  const L = ibLigne('Inflammation (CRP)'), n = ibNombre(brut);
  if (brut !== 'neg' && n != null && n >= 6) {
    L.dire(n > 24 ? IB_ANORMAL : IB_SURVEILLER, 'Syndrome inflammatoire ' + (n <= 24 ? 'modéré' : n <= 96 ? 'important' : 'majeur')
      + ' (CRP ' + brut + ' mg/L) : en rechercher la cause.');
  }
  return L.finir('Pas de syndrome inflammatoire.');
}
function ibWidal(sero) {
  const concl = crV(sero['Widal - Conclusion']).replace(/^—$/, '');
  const pos = WIDAL_ANTIGENES.some(a => { const w = sero['Widal - ' + a.name];
    return w && crV(w.titre) && w.titre !== 'Négatif' && w.titre !== 'Non réalisé'; });
  const fait = concl || WIDAL_ANTIGENES.some(a => { const w = sero['Widal - ' + a.name];
    return w && crV(w.titre) && w.titre !== 'Non réalisé'; });
  if (!fait) return null;
  const L = ibLigne('Typhoïde (Widal)');
  // La conclusion calculée à la saisie (js/donnees-analyses.js) fait foi ; à
  // défaut, on regarde les titres.
  const negatif = concl ? /n[ée]gatif|non significatif|pas d.agglutination/i.test(concl) : !pos;
  if (!negatif) {
    const texte = /PHASE D.[ÉE]TAT/i.test(concl) ? 'Titres en faveur d\'une fièvre typhoïde en phase d\'état'
      : /D[ÉE]BUT/i.test(concl) ? 'Titres pouvant traduire un début de fièvre typhoïde'
      : /CICATRICIELLE/i.test(concl) ? 'Traces d\'un contact ancien ou d\'une vaccination'
      : concl ? concl.replace(/\.\s*$/, '') : 'Agglutination présente';
    L.dire(IB_SURVEILLER, texte + '. Un Widal seul ne suffit pas : à confronter à la clinique, à une hémoculture ou à une coproculture.');
  }
  return L.finir('Pas d\'agglutination significative.');
}

// ── Biochimie ───────────────────────────────────────────────
function ibSucre(d, ctx) {
  if (!Object.keys(d).length) return null;
  const L = ibLigne('Sucre (diabète)'), g = d.gly, h = d.hba;
  if (ibHaut(g)) {
    const diab = g.std && g.n != null && g.n >= 1.26;
    L.dire(diab ? IB_ANORMAL : IB_SURVEILLER, diab
      ? 'Glycémie élevée (' + ibVal(g) + '), au seuil du diabète (1,26 g/L à jeun) : à confirmer par un second dosage à jeun ou une HbA1c.'
      : 'Glycémie un peu élevée (' + ibVal(g) + ') : à contrôler à jeun, HbA1c à discuter.', ['gly']);
  } else if (ibBas(g)) {
    L.dire(IB_ANORMAL, 'Glycémie basse (' + ibVal(g) + ') : à confronter aux signes cliniques et aux traitements.', ['gly']);
  }
  if (ibHaut(h)) {
    const diab = h.std && h.n != null && h.n >= 6.5;
    L.dire(diab ? IB_ANORMAL : IB_SURVEILLER, diab
      ? 'HbA1c à ' + ibVal(h) + ', au-dessus du seuil du diabète (6,5 %) : à confirmer, ou à comparer à l\'objectif si le diabète est connu.'
      : 'HbA1c à ' + ibVal(h) + ' : risque de diabète, à surveiller.', ['hba']);
  }
  L.reste(d);
  if (h && ctx.hbAnormale) L.phrases.push('HbA1c à interpréter avec prudence : hémoglobine anormale à l\'électrophorèse.');
  return L.finir(g && h ? 'Glycémie et HbA1c normales.' : g ? 'Glycémie à jeun normale.' : 'HbA1c normale.');
}
function ibReins(d) {
  const ids = ['crea', 'uree', 'malb', 'dfg', 'dfgcg'].filter(k => d[k]);
  if (!ids.length) return null;
  const L = ibLigne('Reins'), dfg = d.dfg || d.dfgcg;
  // Urée CALCULÉE depuis la créatinine (créatinine / 44, voir deduireUreeDeCrea) :
  // elle ne dit rien de plus que la créatinine, on ne la commente pas à part.
  const ureeCalculee = !!(d.uree && d.crea && d.uree.n != null && d.crea.n != null
    && Math.abs(d.uree.n - d.crea.n / 44) < 0.006);
  if (ureeCalculee) { d = Object.assign({}, d); delete d.uree; ids.splice(ids.indexOf('uree'), 1); }
  const n = dfg && dfg.n;
  if (n != null && n < 60) {
    L.dire(IB_ANORMAL, 'Débit de filtration diminué (' + ibVal(dfg) + ', ' + dfgStade(n).replace(/^.*\((G\w+)\).*$/, 'stade $1')
      + ') : à confirmer par un contrôle, avis médical.', ['dfg', 'dfgcg', 'crea', 'uree']);
  } else if (ibHaut(d.crea)) {
    L.dire(IB_ANORMAL, 'Créatinine élevée (' + ibVal(d.crea) + ')' + (ibHaut(d.uree) ? ' et urée élevée (' + ibVal(d.uree) + ')' : '')
      + ' : fonction rénale à explorer' + (dfg ? '.' : ' (DFG).'), ['crea', 'uree', 'dfg', 'dfgcg']);
  } else {
    if (n != null && n < 90) {
      L.dire(IB_SURVEILLER, 'Filtration légèrement diminuée (' + ibVal(dfg) + ')'
        + (d.crea ? ', créatinine non élevée' : '') + ' : à recontrôler.', ['dfg', 'dfgcg']);
    }
    if (ibHaut(d.uree)) L.dire(IB_SURVEILLER, 'Urée élevée (' + ibVal(d.uree) + ')' + (d.crea ? ', créatinine non élevée' : '')
      + ' : hydratation et alimentation à vérifier, à recontrôler.', ['uree']);
  }
  if (ibHaut(d.malb)) L.dire(IB_ANORMAL, 'Microalbuminurie élevée (' + ibVal(d.malb) + ') : à confirmer, retentissement rénal possible.', ['malb']);
  // Une créatinine ou une urée BASSE ne traduit pas une atteinte rénale.
  const basses = ['crea', 'uree'].filter(k => ibBas(d[k]) && !L.cites.has(k));
  if (basses.length) {
    const t = basses.map(k => (k === 'crea' ? 'créatinine' : 'urée') + ' basse (' + ibVal(d[k]) + ')');
    basses.forEach(k => L.cites.add(k));
    L.phrases.push((L.phrases.length ? '' : 'Pas de signe d\'atteinte rénale. ')
      + ibMaj(ibListe(t)) + ' : souvent sans gravité (masse musculaire, alimentation).');
  }
  L.reste(ids.reduce((a, k) => (a[k] = d[k], a), {}));
  const lus = ['uree', 'crea'].filter(k => d[k]).map(k => k === 'uree' ? 'urée' : 'créatinine');
  return L.finir(lus.length ? ibMaj(ibListe(lus)) + ' normale' + (lus.length > 1 ? 's' : '') + '.' : 'Filtration rénale normale.');
}
function ibUrique(d) {
  if (!d.ua) return null;
  const L = ibLigne('Acide urique');
  if (ibHaut(d.ua)) L.dire(IB_SURVEILLER, 'Acide urique élevé (' + ibVal(d.ua) + ') : risque de goutte, alimentation et boissons à revoir.', ['ua']);
  L.reste({ ua: d.ua });
  return L.finir('Acide urique normal.');
}
function ibFoie(d, profile) {
  const foie = ['asat', 'alat', 'ggt', 'pal', 'bili', 'bilid', 'prot', 'alb', 'ldh', 'amy', 'lip'].filter(k => d[k]);
  if (!foie.length) return null;
  const L = ibLigne('Foie');
  const tr = ['asat', 'alat'].filter(k => ibHaut(d[k]));
  if (tr.length) {
    const fois = Math.max.apply(null, tr.map(k => {
      const ref = getRef(d[k].p.id, profile), hi = ref ? ref.hi : d[k].p.hi;
      return d[k].std && d[k].n != null && hi ? d[k].n / hi : 1; }));
    L.dire(fois >= 3 ? IB_ANORMAL : IB_SURVEILLER, 'Transaminases ' + (fois >= 10 ? 'très élevées' : fois >= 3 ? 'nettement élevées' : 'modérément élevées')
      + ' (' + tr.map(k => k.toUpperCase() + ' ' + d[k].val).join(', ') + ' ' + d[tr[0]].unite + ') : à contrôler ; rechercher une hépatite virale, un médicament ou l\'alcool.', tr);
  }
  const chol = ['ggt', 'pal'].filter(k => ibHaut(d[k]));
  if (chol.length === 2) L.dire(IB_SURVEILLER, 'Gamma GT et phosphatases alcalines élevées : cholestase possible, à explorer.', chol);
  else if (chol[0] === 'ggt') L.dire(IB_SURVEILLER, 'Gamma GT élevés (' + ibVal(d.ggt) + ') : à confronter au contexte (alcool, médicaments, surpoids).', chol);
  if (ibHaut(d.bili)) L.dire(IB_ANORMAL, 'Bilirubine élevée (' + ibVal(d.bili) + ') : à explorer.', ['bili', 'bilid']);
  L.reste(foie.reduce((a, k) => (a[k] = d[k], a), {}));
  return L.finir(d.asat || d.alat ? 'Pas de souffrance du foie décelée.' : 'Dosages normaux.');
}
function ibLipides(d) {
  if (!Object.keys(d).length) return null;
  const L = ibLigne('Graisses (lipides)');
  const c = ibHaut(d.chol) || ibHaut(d.ldl), t = ibHaut(d.trig);
  const vals = ['chol', 'ldl', 'trig'].filter(k => ibHaut(d[k]))
    .map(k => ({ chol: 'cholestérol total', ldl: 'LDL', trig: 'triglycérides' })[k] + ' ' + ibVal(d[k]));
  if (c || t) {
    L.dire(t && d.trig.std && d.trig.n >= 5 ? IB_ANORMAL : IB_SURVEILLER,
      (c && t ? 'Cholestérol et triglycérides élevés' : c ? 'Cholestérol élevé' : 'Triglycérides élevés') + ' (' + vals.join(', ')
      + ') : alimentation et activité physique à revoir, à interpréter selon le risque cardiovasculaire.', ['chol', 'ldl', 'trig']);
  }
  if (ibBas(d.hdl)) L.dire(IB_SURVEILLER, 'HDL (« bon cholestérol ») bas (' + ibVal(d.hdl) + ') : l\'activité physique aide à le remonter.', ['hdl']);
  L.reste(d);
  return L.finir('Bilan lipidique normal.');
}
function ibSels(d) {
  if (!Object.keys(d).length) return null;
  const L = ibLigne('Sels minéraux');
  const hors = Object.keys(d).filter(k => ibHaut(d[k]) || ibBas(d[k]));
  const grave = (d.k && d.k.std && d.k.n != null && (d.k.n >= 6 || d.k.n < 3)) || (d.na && d.na.std && d.na.n != null && (d.na.n < 125 || d.na.n > 155));
  if (hors.length) {
    L.dire(grave ? IB_ANORMAL : IB_SURVEILLER, 'Hors norme : ' + hors.map(k => ibNom(d[k].p.name).replace(/\s*\(.*\)$/, '').toLowerCase()
      + (ibHaut(d[k]) ? ' élevé' : ' bas') + ' (' + ibVal(d[k]) + ')').join(', ')
      + '. ' + (grave ? 'Contrôle immédiat sur un nouveau prélèvement et avis médical rapide.' : 'À contrôler.'), hors);
  }
  L.reste(d);
  return L.finir(d.na || d.k ? 'Ionogramme normal.' : 'Dosages normaux.');
}
// Familles sans phrase dédiée : on dit ce qui est hors norme, et ce qui n'a pas de norme.
function ibSimple(domaine, d, grave) {
  if (!Object.keys(d).length) return null;
  const L = ibLigne(domaine);
  L.reste(d);
  if (grave && L.niveau) { L.niveau = IB_ANORMAL; L.phrases.push('Avis médical rapide.'); }
  return L.finir('Dosages dans les valeurs normales.');
}

// ── Sérologies, bactériologie, parasitologie ────────────────
function ibSerologies(sero, seroOrd) {
  const L = ibLigne('Sérologies'), neg = [], medecin = [];
  const lire = t => { const v = sero[t.name]; return (!v || (seroOrd && !seroOrd.has(t.id))) ? '' : crV(v.resultat) || crV(v.valeur); };
  const COURT = { vih1: 'VIH', hbsag: 'hépatite B (Ag HBs)', hbcac: 'Ac anti-HBc', hcv: 'hépatite C', syphil: 'syphilis', toxoig: 'toxoplasmose IgM', aso: 'ASLO', latex: 'latex' };
  const POS = {
    vih1: 'VIH réactif : à confirmer selon l\'algorithme national, résultat à remettre en consultation.',
    hbsag: 'Ag HBs positif : infection par le virus de l\'hépatite B, avis spécialisé conseillé.',
    hbcac: 'Ac anti-HBc positif : contact ancien ou actuel avec le virus de l\'hépatite B.',
    hcv: 'Ac anti-VHC positif : à confirmer par la recherche du virus (PCR).',
    syphil: 'Sérologie syphilis positive : infection récente ou ancienne, avis médical.',
    toxoig: 'Toxoplasmose IgM positive : infection récente possible, à contrôler.',
  };
  let vu = false;
  SERO_TESTS.forEach(t => {
    const val = lire(t); if (!val) return;
    vu = true;
    const douteux = /douteux/i.test(val), n = ibNombre((sero[t.name] || {}).valeur);
    if (t.id === 'toxo' || t.id === 'rubig') {   // IgG : un « positif » est une immunité, pas une anomalie
      const nom = t.id === 'toxo' ? 'toxoplasmose' : 'rubéole';
      if (/positif/i.test(val)) L.phrases.push('Immunité ancienne contre la ' + nom + '.');
      else if (/n[ée]gatif/i.test(val)) L.phrases.push('Pas d\'immunité contre la ' + nom + '.');
      else medecin.push(t.name);
      return;
    }
    if (t.id === 'hbsac') {
      if (n != null) L.phrases.push(n >= 10 ? 'Protection contre l\'hépatite B (Ac anti-HBs ' + n + ' UI/L).'
                                             : 'Pas de protection contre l\'hépatite B (Ac anti-HBs ' + n + ' UI/L).');
      else if (/positif/i.test(val)) L.phrases.push('Ac anti-HBs positif : protection contre l\'hépatite B.');
      else if (/n[ée]gatif/i.test(val)) L.phrases.push('Ac anti-HBs négatif : pas de protection contre l\'hépatite B.');
      return;
    }
    const pos = /positif/i.test(val) || ((t.id === 'hbsag' || t.id === 'hbcac') && n != null && n > 1);
    if (douteux) L.dire(IB_SURVEILLER, ibMaj(COURT[t.id] || t.name) + ' douteux : à refaire sur un nouveau prélèvement.');
    else if (pos) L.dire(t.id === 'hbcac' ? IB_SURVEILLER : IB_ANORMAL, POS[t.id] || t.name + ' positif : à confronter à la clinique.');
    else if (/n[ée]gatif/i.test(val) || ((t.id === 'hbsag' || t.id === 'hbcac') && n != null)) neg.push(COURT[t.id] || t.name);
    else medecin.push(t.name);
  });
  if (!vu) return null;
  if (neg.length) L.phrases.push('Négatif : ' + neg.join(', ') + '.');
  if (medecin.length) { L.sansNorme = true; L.phrases.push('À interpréter par le médecin : ' + medecin.join(', ') + '.'); }
  return L.finir('');
}
function ibBacterio(B) {
  const c = crV(B && B['Culture']); if (!c) return null;
  const L = ibLigne('Bactériologie');
  if (/^pos/i.test(c)) L.dire(IB_ANORMAL, 'Culture positive' + (crV(B['Germe identifié']) ? ' à ' + crV(B['Germe identifié']) : '') + ' : traitement selon l\'antibiogramme et l\'avis médical.');
  else if (/^contam/i.test(c)) L.dire(IB_SURVEILLER, 'Prélèvement contaminé : à refaire.');
  return L.finir('Culture négative.');
}
function ibParasito(P) {
  const v = crV(P && P['Résultat global']); if (!v) return null;
  const L = ibLigne('Parasitologie');
  const pos = PARA_EPS.filter(n => /positif/i.test(P[n] || ''));
  if (/positif/i.test(v) || pos.length) L.dire(IB_ANORMAL, 'Parasites trouvés' + (pos.length ? ' : ' + pos.join(', ') : '') + '. Traitement sur avis médical.');
  return L.finir('Pas de parasite trouvé.');
}

// ── Un dossier est-il un BILAN ? ────────────────────────────
//   Au moins deux domaines de biochimie réellement dosés (ex. sucre + reins).
//   Une NFS + GE + CRP n'en est pas un, et le bilan prénatal garde son rendu.
function crEstBilan(c) {
  if (c.bpn) return false;
  const n = [BIO_GLUCIDES, BIO_REIN, BIO_FOIE, BIO_LIPIDES, BIO_IONO, BIO_FER, BIO_CARD, BIO_HORM, BIO_COAG]
    .filter(g => g.some(p => (!c.autorises || c.autorises.has(p.name)) && c.bio[p.name] && crV(c.bio[p.name].valeur) !== '')).length;
  return n >= 2;
}

// ── Synthèse : liste des lignes, dans l'ordre d'un bilan ────
//   c = { hema, bio, sero, bact, para, profile, autorises, seroOrd, demande(rx), bpn }
function interpreterBilan(c) {
  const lire = g => ibLire(g, c.bio, c.profile, c.autorises);
  const rein = lire(BIO_REIN), lignes = [], add = l => { if (l) lignes.push(l); };
  const douteux = [[HEMA_PARAMS, c.hema], [BIO_GLUCIDES, c.bio], [BIO_REIN, c.bio], [BIO_LIPIDES, c.bio], [BIO_IONO, c.bio]]
    .reduce((a, x) => a.concat(x[0].filter(p => (x[1] === c.hema || !c.autorises || c.autorises.has(p.name))
      && x[1][p.name] && crV(x[1][p.name].valeur) !== '' && ibInvraisemblable(p, x[1][p.name]))
      .map(p => ibNom(p.name) + ' (' + ibPropre(x[1][p.name].valeur) + ' ' + p.unit + ')')), []);
  if (douteux.length) add({ domaine: 'À vérifier', niveau: IB_ANORMAL, avis: 'Vérifier',
    phrases: ['Valeur invraisemblable, erreur de saisie probable : ' + douteux.join(', ') + '.'] });
  const electro = c.demande(/Électro|Electro|Hémoglobine/i) ? interpretationProfilHb(c.hema['Profil Hb']) : null;
  if (c.demande(/\bNFS\b|Num[ée]ration Formule|H[ée]mogramme|\bVS\b|Vitesse de s[ée]d/i)) add(ibSang(c.hema, c.profile));
  if (electro) add({ domaine: 'Électrophorèse', niveau: electro.niveau, avis: electro.porteur ? 'Porteur sain' : '',
    phrases: [crV(c.hema['Profil Hb']).replace(/\s*\(.*\)$/, '') + '. ' + electro.texte] });
  if (c.demande(/Goutte|TDR|Palud|\bGE\b/i)) add(ibPalu(c.hema));
  if (c.demande(/CRP/i)) add(ibCRP(c.sero));
  if (c.demande(/Widal|SWF/i)) add(ibWidal(c.sero));
  add(ibSucre(lire(BIO_GLUCIDES), { hbAnormale: !!(electro && electro.niveau) }));
  add(ibReins(rein));
  add(ibUrique(rein));
  add(ibFoie(lire(BIO_FOIE), c.profile));
  add(ibLipides(lire(BIO_LIPIDES)));
  add(ibSels(lire(BIO_IONO)));
  add(ibSimple('Fer', lire(BIO_FER)));
  add(ibSimple('Cœur', lire(BIO_CARD), true));
  add(ibSimple('Coagulation', lire(BIO_COAG)));
  add(ibSimple('Hormones et vitamines', lire(BIO_HORM)));
  add(ibSimple('Autres dosages', lire(BIO_AUTRE)));
  add(ibSerologies(c.sero, c.seroOrd));
  add(ibBacterio(c.bact));
  add(ibParasito(c.para));
  return lignes;
}

function crBlocInterpretation(c, nonFaits) {
  const lignes = interpreterBilan(c);
  if (!lignes.length) return '';
  const noms = n => lignes.filter(l => l.niveau === n && !l.avis).map(l => l.domaine.replace(/\s*\(.*\)$/, ''));
  const ano = noms(IB_ANORMAL), sur = noms(IB_SURVEILLER);
  let concl = ano.length || sur.length
    ? [ano.length ? 'Anormal : ' + ibListe(ano) + '.' : '', sur.length ? 'À surveiller : ' + ibListe(sur) + '.' : ''].filter(Boolean).join(' ')
    : lignes.some(l => l.sansNorme) ? 'Pas d\'anomalie décelée parmi les dosages qui ont une valeur normale.'
    : 'Pas d\'anomalie décelée sur les examens réalisés.';
  if (lignes.some(l => l.avis === 'Porteur sain')) concl += ' Porteur sain d\'un trait de l\'hémoglobine (voir électrophorèse).';
  if (lignes.some(l => l.avis === 'Vérifier')) concl = 'Des valeurs sont à vérifier avant de remettre ce résultat. ' + concl;
  if (nonFaits && nonFaits.length) concl += ' Interprétation incomplète, non réalisé : ' + nonFaits.join(', ') + '.';
  return '<table class="cr-t cr-synthese"><thead><tr><th class="cr-th-nom">Interprétation du bilan</th>'
    + '<th class="cr-th-c">Avis</th><th class="cr-th-c">Commentaire</th></tr></thead><tbody>'
    + lignes.map(l => '<tr><td class="cr-nom">' + crEsc(l.domaine) + '</td>'
      + '<td class="cr-avis cr-avis-' + l.niveau + '">' + crEsc(l.avis || (l.sansNorme && !l.niveau ? 'Voir médecin' : IB_LIBELLES[l.niveau])) + '</td>'
      + '<td class="cr-comm">' + crEsc(l.phrases.filter(Boolean).join(' ')) + '</td></tr>').join('')
    + '<tr><td class="cr-concl" colspan="3"><b>Conclusion.</b> ' + crEsc(concl)
    + '<div class="cr-prudence">Aide à la lecture établie d\'après les valeurs normales du laboratoire. Seul le médecin pose un diagnostic, après examen du patient.</div></td></tr>'
    + '</tbody></table>';
}
