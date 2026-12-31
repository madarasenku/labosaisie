// ════════════════════════════════════════════════════════════════════
//  ✅ v13.287 — VŒUX DE BONNE ANNÉE (demande du 31/12/2026)
//    À chaque connexion, du 31/12/2026 au 10/01/2027 inclus (heure d'Abidjan) :
//    feu d'artifice, « Bonne année 2027 » et trois vœux tirés au sort.
//    • login.html pose le repère « labo_voeux_connexion » ; un simple
//      rechargement de la page ne relance donc rien.
//    • Un vœu ne revient pas avant que tous les autres soient passés
//      (paquets mélangés, par compte, gardés sur l'appareil).
//    • Se ferme d'un appui, avec Échap, ou seul après 14 secondes ;
//      les dossiers se chargent derrière pendant ce temps.
//  Purement visuel. Après le 10 janvier, le fichier ne fait plus rien et
//  peut être retiré.
// ════════════════════════════════════════════════════════════════════
(function () {
  const DEBUT = '2026-12-31', FIN = '2027-01-10', ANNEE = 2027;
  const REPERE = 'labo_voeux_connexion', PAQUETS = 'labo_voeux_paquets', DUREE = 14000;

  // Trois familles : à chaque connexion, un vœu de chacune.
  const VOEUX = [
    [ // Santé et bien-être
      'Une santé solide, du premier au dernier jour de l’année.',
      'Du repos vrai après chaque garde.',
      'Un corps en forme et un esprit tranquille.',
      'Des nuits paisibles et des réveils légers.',
      'De l’énergie à revendre, même le lundi matin.',
      'Moins de fatigue, plus de sourires.',
      'La paix du cœur, chaque jour de l’année.',
      'Des moments rien que pour vous, sans téléphone qui sonne.',
      'Que la maladie passe loin de vous et de votre maison.',
      'Une année douce, sans mauvaise surprise.',
      'Du courage quand il en faut, du calme le reste du temps.',
      'De bons repas, de bonnes marches et de bons fous rires.',
      'Que chaque matin vous trouve en pleine forme.',
      'Une année à prendre soin de vous autant que des autres.',
      'La sérénité, même les jours de grande affluence.',
      'Longue vie et belle santé à vous.',
    ],
    [ // Travail
      'Des prélèvements réussis du premier coup.',
      'Des résultats justes, rendus à l’heure.',
      'Une équipe unie, où l’on s’entraide.',
      'Des patients rassurés grâce à votre sourire.',
      'Des gardes calmes et des relèves à l’heure.',
      'Des automates qui ne tombent jamais en panne.',
      'De la reconnaissance pour tout le travail que l’on ne voit pas.',
      'Une caisse juste, tous les soirs.',
      'De nouvelles compétences et de belles réussites.',
      'Des réactifs toujours en stock.',
      'La fierté du travail bien fait, jour après jour.',
      'Des projets qui avancent et des efforts récompensés.',
      'Du courant et du réseau, du matin au soir.',
      'Des collègues sur qui compter, et qui comptent sur vous.',
      'Des mamans et des bébés en bonne santé, grâce à vos soins.',
      'Merci pour votre dévouement : qu’il vous soit rendu au centuple.',
    ],
    [ // Famille, réussite, bonheur
      'Beaucoup de joie à la maison.',
      'La réussite des enfants et la fierté des parents.',
      'La prospérité, et de quoi la partager.',
      'Des retrouvailles, des fêtes et de belles photos.',
      'Que vos projets les plus chers se réalisent.',
      'Des amis fidèles et des voisins généreux.',
      'De bonnes nouvelles à chaque appel.',
      'L’abondance sur votre table et la paix sous votre toit.',
      'Un rêve ancien qui devient enfin réalité.',
      'De l’amour, beaucoup d’amour.',
      'Des portes qui s’ouvrent là où vous frappez.',
      'Un beau voyage, ou une belle journée au bord de la mer.',
      'Que tout ce que vous entreprenez porte ses fruits.',
      'Des rires en famille, plus souvent que l’an dernier.',
      'La paix pour votre famille et pour le pays.',
      'Que l’année vous donne plus que ce que vous osez demander.',
    ],
  ];

  // La Côte d'Ivoire est à l'heure UTC toute l'année.
  const dansLaPeriode = (d) => { const j = (d || new Date()).toISOString().slice(0, 10); return j >= DEBUT && j <= FIN; };

  function melanger(n, exclu) {
    const t = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; }
    if (t[0] === exclu) t.push(t.shift());       // pas deux fois de suite d'un paquet à l'autre
    return t;
  }

  // Tire un vœu par famille ; ceux déjà vus par ce compte ne reviennent qu'une fois le paquet épuisé.
  function tirer(compte) {
    let tout = {};
    try { tout = JSON.parse(localStorage.getItem(PAQUETS) || '{}') || {}; } catch (e) {}
    const etat = Array.isArray(tout[compte]) ? tout[compte] : [];
    const choisis = VOEUX.map((liste, f) => {
      const e = etat[f] || {};
      let reste = Array.isArray(e.reste) ? e.reste.filter(i => Number.isInteger(i) && i >= 0 && i < liste.length) : [];
      if (!reste.length) reste = melanger(liste.length, e.dernier);
      const i = reste.shift();
      etat[f] = { reste, dernier: i };
      return liste[i];
    });
    tout[compte] = etat;
    try { localStorage.setItem(PAQUETS, JSON.stringify(tout)); } catch (e) {}
    return choisis;
  }

  const STYLE = `
#voeux{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px;
  background:radial-gradient(120% 90% at 50% 100%,#12355f 0%,#081a33 55%,#040d1c 100%);color:#fff;text-align:center;
  overflow:auto;cursor:pointer;animation:voeux-in .4s ease-out both}
#voeux.part{opacity:0;transition:opacity .3s}
#voeux canvas{position:fixed;inset:0;width:100%;height:100%;pointer-events:none}
#voeux .vx-carte{position:relative;max-width:780px;width:100%;margin:auto}
#voeux .vx-nom{font-size:17px;font-weight:600;color:#cfe3f7;margin:0 0 6px}
#voeux h2{margin:0;font-size:clamp(38px,10vw,76px);line-height:1.05;font-weight:800;letter-spacing:-.02em;color:#ffd76a;
  text-shadow:0 2px 24px rgba(4,13,28,.9)}
#voeux ul{list-style:none;margin:26px 0 28px;padding:0;display:grid;gap:12px}
#voeux li{font-size:clamp(16px,4.2vw,20px);line-height:1.4;font-weight:500;text-wrap:balance;text-shadow:0 1px 10px #040d1c,0 0 3px #040d1c;
  animation:voeux-li .6s ease-out both}
#voeux li:nth-child(1){animation-delay:.7s}#voeux li:nth-child(2){animation-delay:1.7s}#voeux li:nth-child(3){animation-delay:2.7s}
#voeux button{font:inherit;font-size:16px;font-weight:700;min-height:48px;padding:12px 28px;border:0;border-radius:12px;
  background:#ffd76a;color:#0b2545;cursor:pointer}
#voeux button:focus-visible{outline:3px solid #fff;outline-offset:3px}
@keyframes voeux-in{from{opacity:0}}
@keyframes voeux-li{from{opacity:0;transform:translateY(10px)}}
@media (prefers-reduced-motion:reduce){#voeux,#voeux li{animation:none}}
@media print{#voeux{display:none!important}}`;

  // Feu d'artifice sur canevas : nombre d'étincelles plafonné pour les petits téléphones.
  function feuDArtifice(cv) {
    const c = cv.getContext('2d');
    if (!c) return () => {};
    const COULEURS = ['#ffd76a', '#ff7a59', '#ff5fa2', '#6fe3ff', '#8dffb0', '#c9a2ff', '#ffffff'];
    const MAX = 420;
    let L, H, fusees = [], eclats = [], prochaine = 0, avant = 0, id = 0;
    const taille = () => {
      const r = Math.min(window.devicePixelRatio || 1, 1.5);
      L = window.innerWidth; H = window.innerHeight;
      cv.width = L * r; cv.height = H * r; c.setTransform(r, 0, 0, r, 0, 0);
    };
    taille();
    window.addEventListener('resize', taille);
    const hasard = (a, b) => a + Math.random() * (b - a);
    const lancer = () => fusees.push({ x: hasard(L * .12, L * .88), y: H, but: hasard(H * .08, H * .45), v: H * hasard(.75, 1),
                                       couleur: COULEURS[Math.floor(Math.random() * COULEURS.length)] });
    const eclater = (f) => {
      const n = Math.min(70, MAX - eclats.length), force = hasard(.75, 1.15) * Math.min(260, 120 + L * .16);
      for (let i = 0; i < n; i++) {
        const a = Math.PI * 2 * i / n, v = force * hasard(.35, 1);
        eclats.push({ x: f.x, y: f.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vie: 1, duree: hasard(1.1, 1.9),
                      couleur: i % 5 ? f.couleur : '#ffffff' });
      }
    };
    const image = (t) => {
      const dt = Math.min((t - (avant || t)) / 1000, .05); avant = t;
      // Traînées : on efface peu à peu au lieu de tout effacer.
      c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1;
      c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(0, 0, L, H);
      c.globalCompositeOperation = 'lighter';
      if (t > prochaine) { lancer(); if (Math.random() < .35) lancer(); prochaine = t + hasard(380, 850); }
      fusees = fusees.filter(f => {
        f.y -= f.v * dt;
        c.fillStyle = f.couleur; c.fillRect(f.x - 1.5, f.y, 3, 9);
        if (f.y > f.but) return true;
        eclater(f); return false;
      });
      eclats = eclats.filter(e => {
        e.vie -= dt / e.duree; if (e.vie <= 0) return false;
        const frein = Math.pow(.25, dt); e.vx *= frein; e.vy = e.vy * frein + 90 * dt;
        e.x += e.vx * dt; e.y += e.vy * dt;
        c.globalAlpha = Math.max(0, e.vie); c.fillStyle = e.couleur;
        c.beginPath(); c.arc(e.x, e.y, 2.1, 0, 6.3); c.fill();
        return true;
      });
      id = requestAnimationFrame(image);
    };
    id = requestAnimationFrame(image);
    return () => { cancelAnimationFrame(id); window.removeEventListener('resize', taille); };
  }

  function afficher(nom) {
    if (document.getElementById('voeux')) return;
    const st = document.createElement('style'); st.textContent = STYLE;
    const d = document.createElement('div');
    d.id = 'voeux'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'voeux-titre');
    d.innerHTML = '<canvas aria-hidden="true"></canvas><div class="vx-carte"><p class="vx-nom"></p><h2 id="voeux-titre">Bonne année ' + ANNEE
      + '</h2><ul></ul><button type="button">Merci, je commence</button></div>';
    d.querySelector('.vx-nom').textContent = nom ? nom + ', nous vous souhaitons une' : 'Nous vous souhaitons une';
    tirer(nom || '?').forEach(v => { const li = document.createElement('li'); li.textContent = v; d.querySelector('ul').appendChild(li); });
    d.appendChild(st);
    const focusAvant = document.activeElement;
    document.body.appendChild(d);
    const bouton = d.querySelector('button');
    bouton.focus({ preventScroll: true });
    const calme = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const arreter = calme ? () => {} : feuDArtifice(d.querySelector('canvas'));
    let fini = false;
    const fermer = () => {
      if (fini) return; fini = true;
      clearTimeout(minuterie); document.removeEventListener('keydown', touche, true);
      try { sessionStorage.removeItem(REPERE); } catch (e) {}
      arreter(); d.classList.add('part'); setTimeout(() => d.remove(), 320);
      try { if (focusAvant && focusAvant !== document.body) focusAvant.focus({ preventScroll: true }); } catch (e) {}
    };
    const touche = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer(); }
      else if (e.key === 'Tab') { e.preventDefault(); bouton.focus(); }   // seul élément actif de l'écran
    };
    const minuterie = setTimeout(fermer, DUREE);
    document.addEventListener('keydown', touche, true);
    d.addEventListener('click', fermer);
  }

  function demarrer() {
    try {
      if (!dansLaPeriode()) { localStorage.removeItem(PAQUETS); sessionStorage.removeItem(REPERE); return; }
      if (sessionStorage.getItem(REPERE) !== '1') return;
      const s = JSON.parse(localStorage.getItem('labo_session_user') || 'null');
      if (!s || !s.token) return;
      afficher(String(s.username || ''));
    } catch (e) { /* décor : jamais bloquant */ }
  }
  window.__voeux = { VOEUX, dansLaPeriode, tirer };   // pour les essais
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer);
  else demarrer();
})();
