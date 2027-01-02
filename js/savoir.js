// ════════════════════════════════════════════════════════════════════
//  ✅ v13.293 — ÉCRANS DE CHARGEMENT : une fiche santé à lire pendant l'attente
//    (demande de l'administrateur, 02/01/2027).
//    • Au démarrage : l'écran couvre l'application jusqu'à l'arrivée des dossiers.
//    • Ensuite : la fiche accompagne chaque attente (showLoading), si elle dure.
//    • Pour retenir : chaque jour UNE nouvelle fiche, qui passe une fois sur deux,
//      et les trois des jours précédents en rappel. Une fiche revient donc
//      pendant 4 jours avant de laisser la place. 74 fiches : 74 jours.
//      Une fiche reste la même tant qu'elle n'a pas été visible assez longtemps.
//    • L'attente n'est JAMAIS allongée : dès que c'est prêt, l'écran s'efface.
//    Repères de l'adulte, alignés sur les valeurs de référence de l'application
//    (js/donnees-analyses.js). Généralités : aucune dose, le traitement relève du
//    prescripteur. Chaque fiche porte sa source. Les fiches « Prélèvement » expliquent
//    un geste (Avant, Le geste, À éviter) ; le protocole du laboratoire passe d'abord.
//    Modifier une fiche = modifier une ligne ci-dessous (et sa source).
// ════════════════════════════════════════════════════════════════════
(function () {
  // [thème, titre, repère, causes, conduite, source] ; pour « Prélèvement » : [thème, titre, avant, le geste, à éviter, source].
  // Recoupées le 02/01/2027 par recherche, sur les extraits des documents cités.
  const F = [
    ['Hématologie', 'Hémoglobine basse : l’anémie', 'Homme : 13–17 g/dL. Femme : 12–16 g/dL. Femme enceinte : anémie au-dessous de 11 g/dL, 10,5 au 2ᵉ trimestre.', 'Manque de fer, paludisme, saignements, vers intestinaux, drépanocytose.', 'Chercher la cause avant tout. La ferritine confirme un manque de fer.', 'OMS 2024, HAS'],
    ['Prélèvement', 'La prise de sang, pas à pas', 'Demander au patient de dire son nom et sa date de naissance. Désinfecter la peau, laisser sécher, ne plus toucher la veine.', 'Garrot, piqûre, tubes dans l’ordre. Desserrer le garrot avant de retirer l’aiguille. Retourner doucement chaque tube.', 'Étiqueter à l’avance. L’étiquette se colle après, devant le patient.', 'EFLM, CHRU Strasbourg, guide OPIQ'],
    ['Paludisme', 'Les signes de gravité', 'Coma ou somnolence, convulsions, grande faiblesse, respiration difficile, jaunisse, saignements, sucre très bas, anémie sévère.', 'Un seul de ces signes suffit pour parler de paludisme grave.', 'Urgence hospitalière : artésunate injectable. Prévenir le prescripteur tout de suite.', 'OMS, SPILF 2017'],
    ['Biochimie', 'Glycémie élevée', 'À jeun : 0,70–1,10 g/L. Diabète : 1,26 g/L ou plus à deux reprises, ou 2 g/L avec des signes.', 'Hérédité, surpoids, manque d’activité, corticoïdes.', 'Confirmer sur un second prélèvement. Alimentation et activité physique, puis traitement choisi par le médecin.', 'HAS'],
    ['Au laboratoire', 'Piqûre avec une aiguille souillée', 'Ne pas faire saigner. Laver à l’eau et au savon, puis désinfecter au moins 5 minutes.', 'Aiguille recapuchonnée, collecteur trop plein, geste pressé.', 'Consulter tout de suite : le traitement préventif du VIH se prend au mieux dans les 4 heures, 48 heures au plus tard.', 'INRS, Rev. du Praticien'],
    ['Prélèvement', 'La goutte épaisse', 'Désinfecter le doigt, laisser sécher, piquer sur le côté. Essuyer la première goutte.', 'Étaler une goutte pas trop épaisse. La laisser bien sécher à plat, puis colorer au Giemsa sans la fixer.', 'Colorer trop tôt : la goutte se décolle. Dire « négatif » avant d’avoir lu au moins 100 champs.', 'OMS, CDC'],
    ['Hématologie', 'Plaquettes basses', 'Adulte : 150–400 × 10³/µL.', 'Le paludisme les fait baisser très souvent. Aussi : infections virales, médicaments, grossesse.', 'Vérifier l’absence de caillot et d’amas sur lame : l’EDTA peut créer une fausse baisse.', 'PAMJ 2017, PubMed'],
    ['Sérologie', 'Hépatite B (AgHBs positif)', 'AgHBs présent plus de 6 mois : hépatite B chronique.', 'De la mère à l’enfant, par le sang, par les rapports sexuels.', 'Suivi du foie, dépistage et vaccin de l’entourage. Vaccin du bébé dans les 24 heures après la naissance.', 'OMS, INRS'],
    ['Paludisme', 'Une goutte épaisse négative', 'Un seul examen négatif n’élimine pas un paludisme.', 'Parasites peu nombreux, traitement déjà commencé.', 'Si la fièvre continue, recommencer l’examen 12 à 24 heures plus tard.', 'SPILF'],
    ['Prélèvement', 'Le TDR du paludisme', 'Test et lancette neufs, gants. Écrire le nom du patient sur la cassette. Lire la notice du kit.', 'Déposer le sang, puis le nombre exact de gouttes de tampon. Lire au temps écrit sur la notice, la ligne C d’abord.', 'Pas de ligne C : test non valable, recommencer avec un test neuf. Ligne T pâle : c’est positif quand même.', 'OMS, notice du kit'],
    ['Au laboratoire', 'Le garrot', 'Une minute au maximum.', 'Trop long, il concentre le sang et fausse les résultats. Serrer le poing plusieurs fois fait monter le potassium.', 'Desserrer dès que le sang coule dans le tube.', 'EFLM, Manuel MSD'],
    ['Hématologie', 'La drépanocytose', 'Formes malades : SS, SC, S/β-thalassémie. Le profil AS est porteur, pas malade.', 'Maladie héréditaire : chaque parent transmet un gène.', 'Boire beaucoup, acide folique, vaccins, prévention des infections. L’hydroxyurée est proposée par le spécialiste.', 'HAS 2024'],
    ['Biochimie', 'Potassium élevé', 'Adulte : 3,5–5,1 mmol/L.', 'Insuffisance rénale, certains médicaments… mais d’abord un tube hémolysé, la fausse hausse la plus fréquente.', 'Regarder le plasma : s’il est rouge, refaire le prélèvement. Si c’est vrai, le cœur est en danger.', 'Vidal, Manuel MSD'],
    ['Prélèvement', 'Arrêter le saignement', 'Garrot desserré, compresse sèche prête.', 'Retirer l’aiguille, puis appuyer 1 à 2 minutes, bras tendu. Plus longtemps si le patient prend un anticoagulant.', 'Plier le bras : cela favorise l’hématome. Frotter. Quitter le patient avant l’arrêt du saignement.', 'CHUV, guides infirmiers'],
    ['Grossesse', 'Paludisme et grossesse', 'Traitement préventif à partir du 2ᵉ trimestre, à chaque grossesse.', 'Sans prévention : anémie de la mère et petit poids de naissance.', 'Au moins 3 prises, espacées d’un mois au moins, jamais au 1ᵉʳ trimestre. Dormir sous moustiquaire.', 'OMS 2022'],
    ['Sérologie', 'CRP élevée', 'Elle monte en quelques heures et baisse de moitié en 19 heures environ quand la cause disparaît.', 'Infection bactérienne surtout, inflammation. Un virus la fait monter moins haut.', 'Répétée, elle montre si le traitement marche. Seule, elle ne dit pas où est l’infection.', 'ULiège, EMC'],
    ['Transfusion', 'Le groupe sanguin', 'Il se détermine deux fois, sur deux prélèvements différents.', 'Le danger vient surtout d’une erreur d’identité : bon sang, mauvais nom sur le tube.', 'Demander au patient de dire son nom, et étiqueter le tube devant lui.', 'DGS, HAS'],
    ['Prélèvement', 'Expliquer l’ECBU au patient', 'Se laver les mains, puis faire la toilette intime. Femme : tampon en cas de règles ou de pertes. Homme : décalotter.', 'Laisser partir le premier jet dans les toilettes, puis remplir le flacon stérile avec le milieu du jet.', 'Recueillir le début du jet : il entraîne les germes de la peau.', 'CHU de Lille, Synlab'],
    ['Biochimie', 'Hypoglycémie', 'Au-dessous de 0,70 g/L : sueurs, tremblements, faim, confusion.', 'Repas sauté, effort, insuline, paludisme grave, alcool.', 'Personne consciente : du sucre, puis contrôle 15 minutes après. Inconsciente : appeler les urgences, ne rien faire avaler.', 'Diabète Canada 2018, MSF'],
    ['Parasites', 'Les vers intestinaux', 'Plus d’une personne sur cinq dans le monde en est porteuse.', 'Œufs avalés avec des aliments ou des mains sales ; l’ankylostome entre par la peau, depuis le sol.', 'L’ankylostome provoque une anémie. Déparasitage périodique, mains propres, chaussures, latrines.', 'OMS'],
    ['Hématologie', 'Deux parents AS', 'À chaque grossesse : 1 risque sur 4 d’un enfant SS, 1 sur 2 d’un enfant AS, 1 sur 4 d’un enfant AA.', 'Le risque est le même à chaque enfant, quel que soit le précédent.', 'Faire l’électrophorèse avant la grossesse permet de décider en connaissance.', 'OMS Afrique, CDC'],
    ['Prélèvement', 'Le patient perfusé', 'Regarder de quel côté se trouve la perfusion.', 'Prélever sur l’autre bras. Si c’est impossible : avec l’accord du soignant, arrêter la perfusion et attendre au moins 20 minutes.', 'Prélever près de la perfusion : le liquide se mélange au sang et fausse les résultats.', 'CHUV, HUG, Risch'],
    ['Sérologie', 'Le test de Widal', 'Un test positif seul ne prouve pas une typhoïde.', 'Ancienne infection, autre bactérie, et même paludisme peuvent le rendre positif. Il est souvent négatif la 1ʳᵉ semaine.', 'L’hémoculture, avant antibiotique, est bien plus fiable.', 'Biomnis, revue 2025'],
    ['Biochimie', 'Créatinine élevée', 'Homme : 7–13 mg/L. Femme : 6–11 mg/L.', 'Maladie des reins, diabète, tension élevée, déshydratation, certains médicaments.', 'Éviter les anti-inflammatoires. Estimer le DFG : la créatinine seule trompe.', 'HAS 2021'],
    ['Paludisme', 'TDR positif après traitement', 'Le TDR peut rester positif plusieurs semaines après la guérison.', 'Il détecte une protéine qui reste dans le sang, pas le parasite vivant.', 'Ne pas l’utiliser pour contrôler la guérison : demander une goutte épaisse.', 'MSF, Institut Pasteur de Dakar'],
    ['Prélèvement', 'L’hémoculture', 'Avant tout antibiotique si possible. Désinfecter la peau et le bouchon des flacons.', 'La faire avant les autres tubes. Flacon aérobie en premier, puis anaérobie : 8 à 10 mL par flacon chez l’adulte.', 'Flacon trop peu rempli : le microbe peut passer inaperçu. Un seul flacon ne suffit pas : 2 à 3 paires.', 'CHU de Lille, CHRU Strasbourg'],
    ['Au laboratoire', 'L’ordre des tubes', 'Citrate, sec, héparine, EDTA, puis fluorure.', 'L’EDTA qui passe dans un autre tube fait monter le potassium et baisser le calcium.', 'Remplir le tube citraté jusqu’au trait. Retourner doucement chaque tube 5 à 10 fois.', 'CLSI, EFLM 2018'],
    ['Sérologie', 'VIH : dépister pour vivre', 'Un test peut être négatif dans les premières semaines après le contact.', 'Rapports non protégés, sang, de la mère à l’enfant.', 'Traiter dès que possible. Avec une charge virale indétectable, le VIH ne se transmet plus par voie sexuelle.', 'OMS, ONUSIDA'],
    ['Hématologie', 'Éosinophiles élevés', 'Adulte : 1–6 % de la formule.', 'Vers, bilharziose, filariose, anguillulose ; allergies et médicaments.', 'Chercher un parasite : selles, urines, et répéter l’examen si besoin.', 'Rev. du Praticien'],
    ['Prélèvement', 'Un patient fait un malaise', 'Demander s’il a déjà fait un malaise. Si oui, ou s’il est anxieux, le prélever allongé.', 'Arrêter le prélèvement, retirer l’aiguille, appuyer. L’allonger, jambes surélevées, et rester près de lui.', 'Le relever trop vite, ou le laisser seul.', 'Manuel MSD, guides infirmiers'],
    ['Grossesse', 'Maman Rhésus négatif', 'Si le bébé est Rhésus positif, la mère peut fabriquer des anticorps contre son sang.', 'Accouchement, fausse couche, saignement ou choc pendant la grossesse.', 'Les immunoglobulines anti-D se donnent dans les 72 heures. Signaler le groupe sans attendre.', 'CNGOF 2017'],
    ['Biochimie', 'L’hémoglobine glyquée (HbA1c)', 'Repère : moins de 5,7 %. Elle résume l’équilibre du sucre sur 2 à 3 mois.', 'Drépanocytose, anémie hémolytique et transfusion peuvent la faire baisser à tort.', 'Chez ces patients, se fier plutôt à la glycémie.', 'Rev. du Praticien, Vidal'],
    ['Parasites', 'La bilharziose urinaire', 'Sang dans les urines en zone de bilharziose : rechercher les œufs.', 'Bain ou travail en eau douce contaminée.', 'Recueillir les urines entre 10 h et 14 h, quand les œufs sont les plus nombreux. Le praziquantel la traite.', 'CDC, MSF'],
    ['Prélèvement', 'Les selles pour parasites', 'Pot propre et sec. Pas de laxatif, d’antidiarrhéique ni d’antiacide la veille.', 'Examiner vite : selles liquides dans les 30 minutes, molles dans l’heure. Répéter 2 à 3 fois, à 2 ou 3 jours d’écart.', 'Mélanger les selles à l’urine ou à l’eau des toilettes.', 'INSPQ, CHUM'],
    ['Sérologie', 'La syphilis', 'VDRL : suit l’activité. TPHA : reste en général positif à vie.', 'Transmission sexuelle, et de la mère à l’enfant.', 'Elle se guérit par la pénicilline. Traiter aussi les partenaires. Ne pas attendre chez la femme enceinte.', 'SFD 2016, HAS'],
    ['Hématologie', 'Neutrophiles bas', 'Au-dessous de 1,5 × 10³/µL ; profond au-dessous de 0,5.', 'Virus, médicaments, paludisme. Un taux un peu bas est aussi courant, et sans danger, chez des personnes d’origine africaine.', 'Fièvre avec neutrophiles très bas : urgence.', 'HAS 2024, Manuel MSD'],
    ['Biochimie', 'La jaunisse (bilirubine)', 'Bilirubine totale : 3–12 mg/L. Elle se voit dans le blanc des yeux vers 20–30 mg/L.', 'Destruction des globules rouges, hépatite, obstacle sur les voies biliaires.', 'Chez le nouveau-né, une jaunisse dans les 24 premières heures est toujours anormale : avis urgent.', 'Manuel MSD'],
    ['Prélèvement', 'Piquer le talon du nouveau-né', 'Désinfecter à l’alcool et laisser sécher.', 'Piquer sur un bord du talon, du côté de la plante. Recueillir en moins d’une minute, avant que le sang coagule.', 'Piquer le centre du talon. Presser fort. Chauffer le talon avec un moyen improvisé.', 'CHUV, CHU de Québec'],
    ['Au laboratoire', 'Un bon ECBU', 'Urines du milieu du jet, après toilette, dans un flacon stérile.', 'À température ambiante, les germes se multiplient et faussent le résultat.', 'Analyser dans les 2 heures, sinon garder au réfrigérateur, 24 heures au plus.', 'Synlab, santé.fr'],
    ['Sérologie', 'Toxoplasmose et grossesse', 'IgG positives, IgM négatives : infection ancienne, la mère est protégée.', 'Viande peu cuite, légumes mal lavés, terre, litière de chat.', 'Non immunisée : bien cuire la viande, laver les crudités et les mains, surveiller pendant la grossesse.', 'Vidal, santé.fr'],
    ['Hématologie', 'Petits globules rouges (VGM bas)', 'VGM adulte : 80–100 fL.', 'Manque de fer le plus souvent ; aussi inflammation ou thalassémie.', 'Doser la ferritine. Avec une CRP élevée, une ferritine normale n’exclut pas un manque de fer.', 'Rev. du Praticien 2024'],
    ['Prélèvement', 'Le test au sucre (HGPO)', 'À jeun depuis au moins 8 heures ; l’eau est permise.', 'Prélever à jeun, faire boire 75 g de glucose en 5 minutes, puis prélever à 1 heure et à 2 heures, à l’heure exacte.', 'Manger, fumer ou marcher pendant le test. En cas de vomissement, arrêter et prévenir : il est souvent à refaire.', 'CHU Saint-Étienne, HUG, CH Vichy'],
    ['Sérologie', 'L’hépatite C se guérit', 'Des anticorps positifs montrent un contact. L’ARN dit si le virus est encore là.', 'Sang, matériel d’injection ou de coupure partagé. Il n’existe pas de vaccin.', 'Un traitement par comprimés de 8 à 12 semaines guérit plus de 95 % des malades.', 'OMS'],
    ['Biochimie', 'Transaminases élevées', 'ASAT et ALAT : environ moins de 40 UI/L. L’ALAT est surtout hépatique.', 'Hépatite virale, alcool, foie gras, médicaments. ASAT seule : penser aussi au muscle ou à un tube hémolysé.', 'Rechercher les hépatites B et C. Revoir les médicaments avec le prescripteur.', 'Rev. du Praticien, HUG'],
    ['Grossesse', 'Protéines dans les urines', 'Normalement absentes ou à l’état de traces.', 'Diabète, tension élevée, infection, maladie du rein.', 'Après 20 semaines, avec une tension à 140/90 ou plus : penser à la pré-éclampsie, avis urgent.', 'CNGOF 2023'],
    ['Prélèvement', 'L’ECBU du nourrisson', 'Nettoyer la peau, laisser sécher, puis coller la poche stérile autour du méat.', 'Surveiller, et retirer la poche dès que le bébé a uriné. Apporter les urines au laboratoire dans les 2 heures.', 'Laisser la poche plus de 30 minutes : la changer et recommencer la toilette.', 'Synlab, Labexa'],
    ['Paludisme', 'Goutte épaisse positive', 'Elle montre le parasite et permet de compter sa densité.', 'Piqûre de l’anophèle, surtout la nuit.', 'Paludisme simple : combinaison à base d’artémisinine pendant 3 jours, à prendre jusqu’au bout.', 'OMS, MSF'],
    ['Hématologie', 'Globules blancs élevés', 'Adulte : 4–10 × 10³/µL.', 'Infection bactérienne, inflammation, corticoïdes, tabac, effort, grossesse.', 'Lire la formule, puis le contexte : un chiffre seul ne fait pas une infection.', 'Manuel MSD'],
    ['Biochimie', 'Glycémie : le temps compte', 'Après le prélèvement, les globules continuent à consommer le sucre.', 'Dans un tube sec, la glycémie baisse d’heure en heure. Même le fluorure agit lentement.', 'Centrifuger vite, dans les 30 minutes si possible, quel que soit le tube.', 'ADA, Clin. Chem.'],
    ['Prélèvement', 'Les urines de 24 heures', 'Le matin, vider la vessie aux toilettes et noter l’heure.', 'Ensuite, recueillir toutes les urines, jour et nuit, jusqu’au lendemain à la même heure. Garder le bidon au frais.', 'Oublier une urine : le résultat est faux, il faut recommencer.', 'Hôpital d’Ottawa, Synlab'],
    ['Santé', 'Diarrhée : le premier geste', 'Le danger est la déshydratation : soif, yeux enfoncés, pli de peau qui reste.', 'Eau ou aliments souillés, virus, mains sales.', 'Solution de réhydratation orale dès le début, zinc chez l’enfant, et continuer l’allaitement.', 'OMS, UNICEF'],
    ['Sérologie', 'Rubéole et grossesse', 'Des IgG positives indiquent une protection.', 'La rubéole en début de grossesse peut atteindre gravement le bébé.', 'Vaccin vivant : interdit pendant la grossesse, proposé après l’accouchement, même en allaitant.', 'Santé publique Canada, santé.fr'],
    ['Biochimie', 'Sodium bas', 'Adulte : 135–145 mmol/L.', 'Diarrhée, vomissements, diurétiques, maladie du cœur, du foie ou du rein.', 'Très bas ou avec confusion : hôpital. Une correction trop rapide abîme le cerveau.', 'Rev. du Praticien'],
    ['Prélèvement', 'Le prélèvement vaginal', 'Ni rapport, ni ovule, ni toilette interne dans les 24 à 48 heures. En dehors des règles.', 'Pour la flore : sous spéculum, au fond du vagin, avec un écouvillon stérile. Étiqueter devant la patiente.', 'Commencer un traitement avant le prélèvement : il masque le germe.', 'Synlab, Unilabs, CHRU Strasbourg'],
    ['Hématologie', 'TP bas', 'Adulte : 70–100 %.', 'Maladie du foie, manque de vitamine K, anticoagulant de type AVK.', 'Tube citraté rempli à 90 % au moins : sinon le résultat est faux.', 'GFHT, Manuel MSD'],
    ['Parasites', 'Amibes et giardia', 'Selles sanglantes et glaireuses pour l’amibe, diarrhée qui traîne pour giardia.', 'Eau et aliments souillés.', 'Amibe : selles fraîches, chercher les formes mobiles. Giardia : 2 à 3 selles à quelques jours d’intervalle.', 'MSF'],
    ['Grossesse', 'Le diabète de la grossesse', 'À jeun : 0,92 g/L ou plus suffit à faire le diagnostic.', 'Surpoids, diabète dans la famille, gros bébé précédent, âge.', 'Alimentation, marche, surveillance ; insuline si besoin. Recontrôler après l’accouchement.', 'CNGOF, SFD 2010'],
    ['Prélèvement', 'Être vraiment à jeun', '12 heures sans manger pour les triglycérides. L’eau est permise.', 'Demander l’heure du dernier repas et la noter. Cortisol : prélever le matin, entre 7 et 9 heures.', 'Café, jus ou boisson sucrée le matin : ils rompent le jeûne.', 'EFLM, CHRU Strasbourg'],
    ['Au laboratoire', 'Se protéger de l’hépatite B', 'Le virus reste infectieux au moins 7 jours sur une surface.', 'Sang séché, paillasse, aiguille, petite coupure.', 'Vaccin complet pour tout le personnel, gants, paillasse désinfectée.', 'INRS'],
    ['Biochimie', 'Potassium bas', 'Au-dessous de 3,5 mmol/L : faiblesse, crampes, troubles du rythme du cœur.', 'Vomissements, diarrhée, diurétiques, laxatifs. Manger de l’argile en fait baisser aussi.', 'Traiter la cause et prévenir le prescripteur si le taux est très bas.', 'Manuel MSD'],
    ['Hématologie', 'La vitesse de sédimentation', 'Elle monte en 1 à 2 jours et redescend lentement.', 'Inflammation, infection ; elle augmente aussi avec l’âge.', 'Pour suivre une infection de jour en jour, la CRP est plus utile.', 'HAS 2025'],
    ['Hormones', 'La TSH et la thyroïde', 'TSH haute : thyroïde trop lente. TSH basse : thyroïde trop rapide.', 'Manque d’iode, maladie auto-immune, médicaments.', 'Une TSH un peu haute se contrôle avant de traiter. Le sel iodé prévient le goitre.', 'HAS 2023, OMS'],
    ['Biochimie', 'Acide urique et goutte', 'Homme : 35–70 mg/L. Femme : 25–60 mg/L.', 'Alimentation, maladie des reins, certains diurétiques.', 'Un taux élevé sans aucune crise ne se traite pas par médicament.', 'SFR 2020'],
    ['Sérologie', 'Les ASLO', 'Un taux élevé montre un contact récent avec un streptocoque.', 'Angine surtout.', 'Une angine à streptocoque traitée à temps protège du rhumatisme articulaire aigu et du cœur.', 'Manuel MSD, MSF'],
    ['Biochimie', 'La troponine', 'Elle monte quand le muscle du cœur souffre.', 'Infarctus, mais aussi insuffisance rénale, embolie pulmonaire, infection sévère.', 'Un seul dosage ne suffit pas toujours : on le répète. Douleur dans la poitrine : urgence, sans attendre le résultat.', 'SFMU 2015'],
    ['Hématologie', 'TCA allongé', 'Repère : 26–36 secondes.', 'Héparine, même une trace dans le prélèvement ; hémophilie ; anticoagulant de type lupique.', 'Contrôler sur un nouveau tube, prélevé loin d’une perfusion, avant de conclure.', 'Manuel MSD'],
    ['Biochimie', 'Les triglycérides', 'Moins de 1,50 g/L, à jeun depuis 12 heures.', 'Repas récent, alcool, diabète, surpoids, hérédité.', 'Vers 9 g/L et plus, risque de pancréatite : prévenir le prescripteur.', 'HAS, CMAJ'],
    ['Hématologie', 'Gros globules rouges (VGM haut)', 'Au-dessus de 100 fL.', 'Manque de folates ou de vitamine B12, alcool, maladie du foie, hydroxyurée.', 'Chercher la cause. Chez un drépanocytaire sous hydroxyurée, c’est attendu.', 'Manuel MSD'],
    ['Biochimie', 'L’albumine', 'Adulte : 35–52 g/L.', 'Basse en cas d’inflammation, de maladie du foie, de perte par les reins ou de dénutrition.', 'Jambes gonflées et albumine basse : chercher des protéines dans les urines.', 'Rev. du Praticien'],
    ['Grossesse', 'Fer et folates', 'Fer et acide folique chaque jour, dès le début de la grossesse.', 'Les besoins augmentent. Paludisme et vers aggravent le manque.', 'Éviter le thé et le café au repas et dans l’heure qui suit : ils bloquent le fer des végétaux.', 'OMS, INSPQ'],
    ['Biochimie', 'Calcium anormal', 'Adulte : 88–105 mg/L.', 'Haut : surtout glande parathyroïde ou cancer. Bas : manque de vitamine D, maladie des reins.', 'Lire le calcium avec l’albumine : si elle est basse, le calcium total baisse sans vrai manque.', 'Manuel MSD, CHUV 2025'],
    ['Biochimie', 'Les Gamma GT', 'Très sensibles, mais elles ne désignent pas une cause précise.', 'Alcool, maladie du foie ou des voies biliaires, médicaments.', 'Après l’arrêt de la cause, elles reviennent à la normale en quelques semaines.', 'GPnotebook, HUG'],
    ['Hormones', 'Le PSA', 'Un PSA élevé n’est pas un diagnostic de cancer : 7 fois sur 10, ce n’en est pas un.', 'Adénome, infection de la prostate ou des urines, cancer.', 'Après une infection, attendre environ 2 mois avant de doser.', 'INCa, Académie de chirurgie'],
    ['Biochimie', 'Le cholestérol', 'Total : moins de 2,00 g/L.', 'Hérédité, alimentation, manque d’activité, diabète, thyroïde lente.', 'On ne traite pas un chiffre seul, mais le risque global du patient : tabac, tension, diabète, âge.', 'HAS'],
  ];
  const ASSEZ_LU = 7000, CLE = 'labo_savoir';
  const ORDRE = [0, 1, 0, 2, 0, 3];      // 0 : la nouvelle du jour ; 1, 2, 3 : celles d'hier, avant-hier…
  const jourNum = d => Math.floor(((d || new Date()).getTime() - Date.UTC(2027, 0, 3)) / 86400000);   // fiche n° 1 le 3 janvier 2027
  const ficheNo = j => F[((j % F.length) + F.length) % F.length];
  /** Suite du jour : [{ f, rappel }], lue en boucle. */
  const fichesDuJour = d => ORDRE.map(k => ({ f: ficheNo(jourNum(d) - k), rappel: k > 0 }));
  const PAR_JOUR = ORDRE.length;

  // Rang dans la journée et temps déjà passé à l'écran : { j, i, lu }.
  function etat() {
    let e = null; try { e = JSON.parse(localStorage.getItem(CLE) || 'null'); } catch (x) {}
    const j = jourNum();
    return e && e.j === j && e.i >= 0 && e.i < PAR_JOUR ? e : { j, i: 0, lu: 0 };
  }
  function noterLecture(ms) {
    const e = etat(); e.lu += ms;
    if (e.lu >= ASSEZ_LU) { e.i = (e.i + 1) % PAR_JOUR; e.lu = 0; }
    try { localStorage.setItem(CLE, JSON.stringify(e)); } catch (x) {}
  }

  const TEINTES = { 'Hématologie': '#e0425f', 'Transfusion': '#c62f4b', 'Paludisme': '#b7791f', 'Biochimie': '#0e8f8a', 'Sérologie': '#5b6fd8', 'Hormones': '#8a5bd0',
    'Grossesse': '#d1568f', 'Parasites': '#6b8e23', 'Au laboratoire': '#0b6fa4', 'Prélèvement': '#c2410c', 'Santé': '#15803d' };
  const ech = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NOMS = ['À retenir', 'Causes', 'Que faire'], NOMS_GESTE = ['Avant', 'Le geste', 'À éviter'];
  function carteHtml(x) {
    const f = x.f || x, geste = f[0] === 'Prélèvement', n = geste ? NOMS_GESTE : NOMS;
    const l = (t, x) => x ? '<div class="sv-l"><b>' + t + '</b><span>' + ech(x) + '</span></div>' : '';
    return '<div class="sv-carte" style="--sv:' + (TEINTES[f[0]] || '#0e8f8a') + '"><div class="sv-theme">' + ech(f[0]) + '</div>' + (x.f ? '<span class="sv-nouv">' + (x.rappel ? 'Rappel' : 'Nouvelle du jour') + '</span>' : '') + '<div class="sv-titre">' + ech(f[1]) + '</div>'
      + l(n[0], f[2]) + l(n[1], f[3]) + l(n[2], f[4])
      + '<div class="sv-note">Source : ' + ech(f[5]) + '. ' + (geste ? 'Le protocole du laboratoire passe d’abord.' : 'Repères de l’adulte ; le traitement relève du médecin.') + '</div></div>';
  }
  const TRACE = '<svg class="sv-pouls" viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true"><path class="sv-fond" d="M0 32H120l10-6 10 6h14l8 8 12-36 14 48 10-20h16l12-10 14 10H400"/><path pathLength="100" d="M0 32H120l10-6 10 6h14l8 8 12-36 14 48 10-20h16l12-10 14 10H400"/></svg>';
  const CELLULES = '<div class="sv-cellules" aria-hidden="true">' + '<i></i>'.repeat(9) + '</div>';

  const style = document.createElement('style');
  style.textContent = `
.sv-carte{position:relative;box-sizing:border-box;width:min(520px,calc(100vw - 32px));max-height:calc(100dvh - 176px);overflow:auto;text-align:left;
  background:var(--surface,#fff);color:var(--text,#0f2a3d);border-radius:18px;padding:20px 22px 14px;box-shadow:0 18px 50px rgba(4,35,45,.22)}
.sv-theme{display:inline-block;font-size:12px;font-weight:700;color:#fff;background:var(--sv);border-radius:20px;padding:3px 12px;margin-bottom:10px}
.sv-nouv{margin-left:10px;font-size:12px;font-weight:600;color:var(--text-muted,#5b7083)}
.sv-titre{font-size:clamp(20px,5vw,25px);font-weight:800;line-height:1.2;text-wrap:balance;margin-bottom:12px}
.sv-l{display:grid;grid-template-columns:84px 1fr;gap:10px;padding:9px 0;border-top:1px solid var(--border,#e2e8f0);font-size:14.5px;line-height:1.45}
.sv-l b{color:var(--sv);font-weight:700}
.sv-note{font-size:11.5px;color:var(--text-muted,#5b7083);padding-top:9px;border-top:1px solid var(--border,#e2e8f0)}
[data-theme=dark] .sv-l b{filter:brightness(1.5)}
.sv-pouls{display:block;width:min(520px,calc(100vw - 32px));height:42px;overflow:visible}
.sv-pouls path{fill:none;stroke:currentColor;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:28 72;animation:sv-court 1.7s linear infinite;vector-effect:non-scaling-stroke}
.sv-pouls .sv-fond{opacity:.25;stroke-dasharray:none;animation:none}
@keyframes sv-court{from{stroke-dashoffset:100}to{stroke-dashoffset:0}}
#loading-overlay .sv-hote:empty{display:none}
#loading-overlay .sv-hote{opacity:0;animation:sv-vient .35s ease-out .35s forwards}
#loading-overlay.sv-avec{background:rgba(236,246,246,.86)}
[data-theme=dark] #loading-overlay.sv-avec{background:rgba(8,22,30,.88)}
@keyframes sv-vient{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
#ecran-demarrage{position:fixed;inset:0;z-index:99990;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:16px;
  color:#fff;background:linear-gradient(160deg,#0a5f66 0%,#0e8f8a 52%,#0b4f6c 100%);overflow:hidden}
#ecran-demarrage.part{opacity:0;transition:opacity .35s;pointer-events:none}
#ecran-demarrage .sv-etat{font-size:15px;font-weight:600;min-height:22px;text-align:center}
#ecran-demarrage .sv-hote{position:relative}
#ecran-demarrage button{font:inherit;font-size:15px;font-weight:700;min-height:46px;padding:10px 24px;border:0;border-radius:12px;background:#fff;color:#0a5f66;cursor:pointer}
#ecran-demarrage button[hidden]{display:none}
.sv-cellules{position:absolute;inset:0;pointer-events:none}
.sv-cellules i{position:absolute;bottom:-90px;width:54px;height:54px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.05) 28%,rgba(255,255,255,.2) 62%,rgba(255,255,255,.09) 100%);animation:sv-monte 13s linear infinite}
.sv-cellules i:nth-child(1){left:6%}.sv-cellules i:nth-child(2){left:18%;width:30px;height:30px;animation-delay:-4s;animation-duration:10s}
.sv-cellules i:nth-child(3){left:29%;animation-delay:-8s;animation-duration:16s}.sv-cellules i:nth-child(4){left:41%;width:38px;height:38px;animation-delay:-2s}
.sv-cellules i:nth-child(5){left:54%;width:70px;height:70px;animation-delay:-10s;animation-duration:18s}.sv-cellules i:nth-child(6){left:66%;width:28px;height:28px;animation-delay:-6s;animation-duration:9s}
.sv-cellules i:nth-child(7){left:76%;animation-delay:-3s;animation-duration:15s}.sv-cellules i:nth-child(8){left:87%;width:40px;height:40px;animation-delay:-9s}
.sv-cellules i:nth-child(9){left:95%;width:60px;height:60px;animation-delay:-1s;animation-duration:17s}
@keyframes sv-monte{to{transform:translateY(calc(-100dvh - 180px)) rotate(200deg)}}
@media (max-width:420px){.sv-carte{padding:16px 16px 12px}.sv-l{grid-template-columns:1fr;gap:1px}}
@media (prefers-reduced-motion:reduce){.sv-cellules{display:none}.sv-pouls path{animation:none;stroke-dasharray:none}#loading-overlay .sv-hote{animation-duration:.01s}}
@media print{#ecran-demarrage{display:none!important}}`;
  document.head.appendChild(style);

  // ── Pendant une attente (showLoading / hideLoading) ──
  let ouvertA = 0;
  window.savoirMontrer = function (el) {
    if (ouvertA || document.getElementById('ecran-demarrage') || document.getElementById('voeux')) return;
    let h = el.querySelector('.sv-hote');
    if (!h) { h = document.createElement('div'); h.className = 'sv-hote'; el.appendChild(h); }
    h.innerHTML = carteHtml(fichesDuJour()[etat().i]);
    el.classList.add('sv-avec'); ouvertA = Date.now();
  };
  window.savoirCacher = function (el) {
    if (!ouvertA) return;
    const ms = Date.now() - ouvertA; ouvertA = 0;
    el.classList.remove('sv-avec');
    const h = el.querySelector('.sv-hote'); if (h) h.innerHTML = '';
    if (ms > 700) noterLecture(ms - 700);          // avant, la fiche n'est pas encore lisible
  };

  // ── Au démarrage : jusqu'à l'arrivée des dossiers ──
  function demarrage() {
    if (document.getElementById('voeux') || /[?&]share=/.test(location.search)) return;
    let s = null; try { s = JSON.parse(localStorage.getItem('labo_session_user') || 'null'); } catch (e) {}
    if (!s || !s.token || !(s.expiresAt > Date.now())) return;
    const d = document.createElement('div'); d.id = 'ecran-demarrage'; d.setAttribute('role', 'status');
    d.innerHTML = CELLULES + '<div class="sv-hote">' + carteHtml(fichesDuJour()[etat().i]) + '</div>' + TRACE
      + '<div class="sv-etat">' + (s.role === 'prescripteur' ? 'Chargement de vos résultats…' : 'Chargement des dossiers…') + '</div><button type="button" hidden>Continuer sans attendre</button>';
    document.body.appendChild(d);
    const debut = Date.now(), b = d.querySelector('button');
    let fini = false;
    const fermer = () => { if (fini) return; fini = true; clearInterval(guet); noterLecture(Date.now() - debut); d.classList.add('part'); setTimeout(() => d.remove(), 360); };
    const guet = setInterval(() => {
      if ((document.readyState === 'complete' && window.__listeChargee) || document.getElementById('chargement-incomplet')) return fermer();
      if (b.hidden && Date.now() - debut > 12000) { b.hidden = false; d.querySelector('.sv-etat').textContent = 'Connexion lente : le chargement continue.'; }
    }, 120);
    b.addEventListener('click', fermer);
  }
  window.__savoir = { F, fichesDuJour, etat, noterLecture, carteHtml };   // pour les essais et la relecture
  if (document.body) { try { demarrage(); } catch (e) { /* décor : jamais bloquant */ } }
})();
