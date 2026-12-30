// Cohérence de déploiement.
//
// Ce fichier existe à cause d'un incident réel du 9 août 2026 : après le
// déploiement de v13.72, l'application affichait la nouvelle interface mais
// « decalerPeriode is not defined » au moindre clic. Le navigateur servait
// un index.html tout neuf ET un js/historique.js périmé issu de son cache
// HTTP — les noms de fichiers étant stables, rien ne l'obligeait à
// redemander le module.
//
// Le symptôme était particulièrement trompeur : des boutons bien visibles
// qui ne font rien, sans message d'erreur pour l'utilisateur. Et il se
// serait reproduit à CHAQUE déploiement.
//
// La parade : chaque actif porte ?v=APP_VERSION. Ce test vérifie qu'aucun
// n'a été oublié et que les trois fichiers annoncent la même version.
const { createReporter } = require('./helpers');
const fs = require('fs');
const path = require('path');

const lire = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

(async () => {
  const r = createReporter('COHÉRENCE DE DÉPLOIEMENT');

  const sw = lire('sw.js');
  const version = /const APP_VERSION = '([^']+)'/.exec(sw)?.[1];
  r.check('APP_VERSION déclarée dans sw.js', !!version, true);
  console.log('    version courante :', version);

  r.section('Tous les actifs locaux sont versionnés');
  for (const f of ['index.html', 'login.html', 'soignant.html']) {
    const html = lire(f);
    // Tout <script src> / <link rel=stylesheet> pointant vers js/ css/ vendor/
    const tous = [
      ...html.matchAll(/<script src="(\.\/(?:js|vendor)\/[^"]+)"/g),
      ...html.matchAll(/<link rel="stylesheet" href="(\.\/(?:css|vendor)\/[^"]+)"/g),
    ].map(m => m[1]);
    // ✅ v13.286 — vendor/ : la version est dans le NOM du fichier. Un ?v= le ferait
    // retélécharger à chaque mise à jour de l'application, pour un contenu identique.
    const vendor = tous.filter(u => u.startsWith('./vendor/')), refs = tous.filter(u => !vendor.includes(u));
    r.check(`${f} — vendor/ sans ?v=`, vendor.filter(u => u.includes('?')).join(', ') || 'aucun', 'aucun');
    r.check(`${f} — bibliothèques au nom daté d'une version`,
            vendor.filter(u => u.endsWith('.js') && !/-\d+\.\d+\.\d+\./.test(u)).join(', ') || 'toutes', 'toutes');

    r.check(`${f} — actifs référencés`, tous.length > 0, true);
    const sansVersion = refs.filter(u => !u.includes('?v='));
    r.check(`${f} — aucun actif sans ?v=`,
            sansVersion.join(', ') || 'aucun', 'aucun');
    const mauvaise = refs.filter(u => u.includes('?v=') && !u.endsWith('?v=' + version));
    r.check(`${f} — tous sur la version ${version}`,
            mauvaise.join(', ') || 'aucun', 'aucun');
  }

  r.section('Le service worker précache les mêmes URL');
  const precache = [...sw.matchAll(/v\('(\.\/[^']+)'\)/g)].map(m => m[1] + '?v=' + version)
    .concat([...sw.matchAll(/^\s+'(\.\/vendor\/[^']+)',/gm)].map(m => m[1]));
  const html = lire('index.html');
  const refsIndex = [
    ...html.matchAll(/<script src="(\.\/(?:js|vendor)\/[^"]+)"/g),
    ...html.matchAll(/<link rel="stylesheet" href="(\.\/(?:css|vendor)\/[^"]+)"/g),
  ].map(m => m[1]);

  // Un actif référencé mais absent du précache = application cassée hors-ligne.
  const absents = refsIndex.filter(u => !precache.includes(u));
  r.check('aucun actif référencé absent du précache',
          absents.join(', ') || 'aucun', 'aucun');

  // ✅ v13.286 — Chargées à la demande : absentes du HTML, donc à vérifier ici.
  const aLaDemande = [...lire('js/bibliotheques.js').matchAll(/'([a-z0-9.-]+\.js)'/g)].map(m => './vendor/' + m[1]);
  r.check('bibliothèques à la demande : 4 fichiers', aLaDemande.length, 4);
  r.check('… présentes sur le disque et pré-cachées',
          aLaDemande.filter(u => !precache.includes(u) || !fs.existsSync(path.join(__dirname, '..', u))).join(', ') || 'toutes', 'toutes');
  r.check('… plus chargées au démarrage', aLaDemande.filter(u => html.includes(u)).join(', ') || 'aucune', 'aucune');

  r.section('Téléchargements annoncés d\'avance (en parallèle)');
  // La balise CSP empêche le navigateur de préparer les fichiers suivants : sans
  // cette liste il les télécharge un par un (~40 allers-retours).
  const annonces = [...html.matchAll(/<link rel="preload" as="(?:script|style)" href="([^"]+)">/g)].map(m => m[1]);
  r.check('tout script et feuille de style est annoncé',
          refsIndex.filter(u => !annonces.includes(u)).join(', ') || 'tous', 'tous');
  r.check('rien d\'annoncé pour rien', annonces.filter(u => !refsIndex.includes(u)).join(', ') || 'rien', 'rien');
  r.check('annonces avant le premier script', html.indexOf('rel="preload"') < html.indexOf('<script src='), true);
  const base = /const SUPABASE_URL = '([^']+)'/.exec(lire('js/supabase-db.js'))?.[1];
  r.check('connexion au serveur préparée (même adresse)',
          html.includes('<link rel="preconnect" href="' + base + '" crossorigin>'), true);

  r.section('Le nom du cache change à chaque version');
  const cache = /const CACHE = '([^']+)'/.exec(sw)?.[1];
  console.log('    cache courant :', cache);
  r.check('CACHE déclaré', !!cache, true);
  // Garde-fou : on ne peut pas deviner le numéro attendu, mais un CACHE
  // laissé identique alors qu'APP_VERSION a bougé signifie que les anciens
  // caches ne seront pas purgés. On vérifie au moins qu'ils sont cohérents
  // dans le temps via le journal git — ici on se contente du format.
  r.check('format du nom de cache', /^cpmi-labo-(V2-)?v\d+$/.test(cache || ''), true);

  r.section('Le badge de version n\'est pas figé (dérive du ?v=)');
  // Historique : APP_VERSION_UI était une constante codée en dur (« 13.152 »)
  // qu'on oubliait de bumper — le badge affichait une version périmée alors que
  // l'app tournait sur une autre. Il doit maintenant se DÉRIVER du ?v= des actifs.
  const idx = lire('index.html');
  r.check('pas de version codée en dur dans APP_VERSION_UI',
          /APP_VERSION_UI\s*=\s*['"]\d/.test(idx) ? 'codée en dur' : 'dérivée', 'dérivée');
  r.check('APP_VERSION_UI dérive du ?v=',
          /APP_VERSION_UI\s*=\s*\(function[\s\S]*\?v=/.test(idx), true);

  const s = r.summary();
  process.exit(s.allPassed ? 0 : 1);
})();
