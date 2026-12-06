// Contenu par défaut du site : BrawlingBlock, le serveur FiveM pour lequel ce
// site a été conçu, livré en démonstration. Tant qu'une section n'a pas été
// publiée depuis l'administration, c'est ce contenu qui s'affiche : le site
// fonctionne seul dès le premier lancement.
//
// Les images « asset:… » désignent les fichiers de src/assets (cf.
// src/content/images.ts). Les liens « @discord » et « @jouer » sont résolus
// avec les réglages (invitation Discord, code du serveur FiveM).
import { DEMO } from './demo'
import type { Contenus } from './schemas'
import {
  doc,
  element,
  encadre,
  fort,
  lien,
  liste,
  listeSerree,
  listeSimple,
  para,
  paraAttenue,
  retourLigne,
  titre,
} from './tiptap'

const MAJ = 'Dernière mise à jour : 14 mars 2026'

export const DEFAULTS: Contenus = {
  reglages: {
    nom: 'BrawlingBlock',
    logo: 'asset:logosf.png',
    favicon: '',
    discord: 'https://discord.gg/brawlingblock',
    reseaux: [
      { reseau: 'tiktok', url: 'https://www.tiktok.com/@brawlingblock' },
      { reseau: 'top-serveurs', url: 'https://top-serveurs.net/gta/brawlingblock' },
      { reseau: 'instagram', url: 'https://www.instagram.com/brawlingblock/' },
    ],
    boutique: 'https://brawlingblock.tebex.io',
    contact: 'contact@example.com',
    domaine: DEMO.domaine,
    hebergeur: { ...DEMO.hebergeur },
    fivem: DEMO.fivem,
    seo: {
      titre: 'Serveur FiveM RP Prison Francophone — Brawling Block',
      description:
        'Brawling Block, la référence du roleplay FiveM francophone avec sa signature carcérale. Incarnez un détenu ou un gardien du D.O.C. au pénitencier de Bolingbroke. Whitelist gratuite — rejoignez le Discord.',
      motsCles:
        'serveur FiveM RP, serveur RP FiveM francophone, meilleur serveur RP FiveM, serveur FiveM prison, roleplay carcéral, prison RP, FiveM français, GTA V RP, Brawling Block, pénitencier',
      nomSite: 'Brawling Block',
      descriptionPartage:
        "La référence du roleplay FiveM francophone, signature carcérale. D'un côté la matraque, de l'autre la cellule. Whitelist gratuite — rejoignez le pénitencier de Bolingbroke.",
      descriptionTwitter:
        'La référence du roleplay FiveM francophone, signature carcérale. Incarnez un détenu ou un gardien du D.O.C. Whitelist gratuite.',
      image: '/og-image.jpg',
      genres: ['Roleplay', 'RP', 'Prison RP', 'Carcéral', 'Simulation'],
      descriptionReglement: 'Règlement officiel du Pénitencier de Bolingbroke (BrawlingBlock).',
    },
  },

  navbar: {
    liens: [
      { label: 'Accueil', href: '#hero' },
      { label: 'Fonctionnalités', href: '#features' },
      { label: 'Histoire', href: '#lore' },
      { label: 'Galerie', href: '#gallery' },
      { label: 'Communauté', href: '#community' },
    ],
    boutonLabel: 'JOUER',
    boutonLabelMobile: 'JOUER MAINTENANT',
    boutonHref: '@jouer',
  },

  hero: {
    image: 'asset:hero.webp',
    logoAlt: 'Brawling Block — serveur FiveM prison RP',
    surtitre: 'Serveur Roleplay Carcéral FiveM',
    titre: 'BIENVENUE',
    titreAccent: 'EN ENFER',
    sousTitre: 'Le pénitencier de Bolingbroke vous accueille.',
    sousTitreSuite: "D'un côté la matraque, de l'autre la cellule. Aucun retour en arrière.",
    boutonDiscordLabel: 'DISCORD',
    boutonDiscordHref: '@discord',
    boutonJouerLabel: 'JOUER',
    boutonJouerHref: '@jouer',
    statutEnLigne: 'joueurs en ligne',
    statutHorsLigne: 'Serveur hors ligne',
    defiler: 'Défiler',
  },

  features: {
    titreAccessible: 'Pourquoi Brawling Block est le meilleur serveur FiveM prison RP',
    elements: [
      {
        icone: 'zap',
        titre: 'Tension Permanente',
        description:
          "Vivez des scènes de masse d'une intensité rare sans aucune coupure. Qu'il s'agisse d'une émeute générale dans la cour, d'une fouille surprise des cellules ou d'un combat clandestin dans les vestiaires, notre infrastructure s'efface pour laisser place à une fluidité absolue et des interactions mémorables.",
        couleur: '#FACC15',
        halo: 'rgba(250, 204, 21, 0.25)',
        bordure: 'rgba(250, 204, 21, 0.22)',
      },
      {
        icone: 'shield',
        titre: 'Réalisme Encadré',
        description:
          "Plongez dans un environnement où chaque scène va au bout d'elle-même. Notre équipe veille au respect strict des règles de Fair-Play et de cohérence. Ici, la défaite fait partie du jeu : que vous finissiez au mitard ou que vous perdiez votre influence, l'histoire de votre personnage reste la priorité.",
        couleur: '#4ADE80',
        halo: 'rgba(74, 222, 128, 0.2)',
        bordure: 'rgba(74, 222, 128, 0.2)',
      },
      {
        icone: 'users',
        titre: 'Dilemme Moral',
        description:
          "Arborez l'insigne du D.O.C. pour maintenir l'ordre à tout prix ou enfilez la combinaison orange pour tenter de régner sur les blocs. Nous privilégions la profondeur des personnages, la politique interne des gangs et la corruption. Choisissez votre camp : devenez le bourreau ou le roi de la cour.",
        couleur: '#C24009',
        halo: 'rgba(194, 64, 9, 0.28)',
        bordure: 'rgba(194, 64, 9, 0.28)',
      },
      {
        icone: 'refresh-cw',
        titre: 'Immersion Sans Couture',
        description:
          "Votre histoire commence dès votre dossier d'écrou. De votre premier entretien oral au parloir jusqu'à l'attribution de votre matricule unique gravé sur votre tenue en jeu, chaque étape est pensée pour vous plonger dans l'ambiance. Pas de menus à configurer, vous ouvrez les yeux, vous êtes en cellule.",
        couleur: '#60A5FA',
        halo: 'rgba(96, 165, 250, 0.2)',
        bordure: 'rgba(96, 165, 250, 0.2)',
      },
    ],
  },

  lore: {
    surtitre: 'Le côté Légal',
    titre: 'LA MATRAQUE,',
    titreAccent: "L'AUTORITÉ, LA BLOUSE",
    boutonLabel: 'REJOINDRE LE D.O.C.',
    boutonHref: '@jouer',
    onglets: [
      {
        onglet: 'D.O.C.',
        surtitre: 'Gardiens de pénitencier',
        titre: 'Le rempart en uniforme',
        texte:
          "Endossez l'uniforme bleu marine du Department of Corrections. Patrouilles dans les coursives, fouilles inopinées, comptages d'effectifs, escortes au parloir, gestion des incidents — votre quotidien oscille entre routine et chaos. Montez en grade, intégrez les unités d'intervention, gagnez la confiance de votre hiérarchie. La matraque est votre dernier recours, le regard votre premier outil. Ici, la moindre faille devient une émeute.",
        image: 'asset:Port_Gellhorn_02.webp',
        accent: '#C24009',
      },
      {
        onglet: 'Warden',
        surtitre: "Direction de l'établissement",
        titre: 'Le pouvoir au sommet',
        texte:
          "Le Warden dirige le pénitencier de Bolingbroke d'une main de fer — ou de velours. Politique interne, négociations discrètes avec les caïds, gestion des budgets, relations avec l'État. Chaque décision peut désamorcer une crise… ou en allumer une autre. La direction écrit les règles, mais c'est la cour qui décide si elles tiennent. Diriger un pénitencier, c'est marcher sur un fil au-dessus d'une émeute.",
        image: 'asset:Vice_City_02.webp',
        accent: '#FF7A1A',
      },
      {
        onglet: 'Medic',
        surtitre: 'Infirmerie pénitentiaire',
        titre: "La blouse blanche au milieu de l'orange",
        texte:
          "Soigner sans choisir son camp. Détenus blessés en cour, gardiens tabassés en cellule, overdoses, automutilations, urgences vitales — la blouse blanche traite tout le monde, sans distinction. Vous êtes neutre, mais jamais épargné : les détenus testent votre serment, les gardiens surveillent vos prescriptions. L'infirmerie est l'un des rares endroits où les deux camps se croisent sans matraque ni couteau.",
        image: 'asset:Ambrosia_01.webp',
        accent: '#FFA563',
      },
    ],
  },

  'legal-illegal': {
    surtitre: 'Le côté Détenu',
    titre: 'LA COMBINAISON',
    titreAccent: 'ORANGE',
    boutonLabel: 'PASSER LES BARREAUX',
    boutonHref: '@jouer',
    onglets: [
      {
        onglet: 'Arrivée',
        surtitre: 'Greffe, fouille & immatriculation',
        titre: "Le premier jour ne s'oublie pas",
        texte:
          "Vous franchissez les portes blindées du pénitencier de Bolingbroke. Photo d'écrou, prise d'empreintes, fouille intégrale, remise de la combinaison orange et de votre matricule unique. À cet instant précis, votre nom devient un numéro. On vous attribue une cellule, un bloc, et un coup de gueule du surveillant pour vous souhaiter la bienvenue. À partir d'ici, chaque erreur se paye — et chaque alliance peut sauver votre peau.",
        image: 'asset:Vice_City_09.webp',
        accent: '#C24009',
      },
      {
        onglet: 'Vie en cellule',
        surtitre: 'Cellblock & quotidien',
        titre: 'Quatre murs, deux lits, mille tensions',
        texte:
          'Une cellule, un co-détenu, et trop de temps pour penser. Les blocs ont leurs propres règles, leurs caïds, leurs zones interdites. Votre lit du haut ou du bas dit déjà qui vous êtes. Comptages à 6h, douches en groupe, promenade en cour, retour en cellule. La routine est une arme — elle vous tue lentement, ou elle vous rend invisible. À vous de choisir.',
        image: 'asset:Vice_City_08.webp',
        accent: '#FF7A1A',
      },
      {
        onglet: 'Gangs',
        surtitre: 'Hiérarchies & alliances',
        titre: 'On ne survit jamais seul',
        texte:
          "Les gangs se forment par bloc, par origine, par affinités, par nécessité. Chaque clan a son territoire dans la cour, sa table à la cantine, ses codes silencieux. Ralliez-vous, montez en grade, devenez bras droit du caïd — ou restez seul et payez votre indépendance. La protection se mérite. Les trahisons se règlent à l'intérieur, loin des caméras.",
        image: 'asset:Port_Gellhorn_03.webp',
        accent: '#FFA563',
      },
      {
        onglet: 'Contrebande',
        surtitre: 'Marché noir interne',
        titre: 'Tout circule, même ce qui ne devrait pas',
        texte:
          "Tabac, lames, téléphones, substances, faveurs. À Bolingbroke, le marché noir est partout — sous les matelas, dans les colis du parloir, entre deux mains tendues à la cantine. Les gardiens corrompus prennent leur dîme, les caïds organisent les flux, les petits dealers paient le prix fort. Devenez intermédiaire, fournisseur ou simple consommateur. Mais souvenez-vous : ici, rien n'est gratuit.",
        image: 'asset:Grassrivers_01.webp',
        accent: '#CC3700',
      },
    ],
  },

  activities: {
    surtitre: 'La vie à Bolingbroke',
    titre: 'UN PÉNITENCIER QUI',
    titreAccent: 'NE DORT JAMAIS',
    boutonLabel: 'DÉCOUVRIR LES JOBS',
    boutonHref: '@jouer',
    onglets: [
      {
        onglet: 'Gym',
        surtitre: 'Musculation, respect & domination',
        titre: 'La force fait la loi',
        texte:
          "Le gym n'est pas qu'une salle de sport — c'est une institution. C'est là que les hiérarchies se redessinent, que les caïds imposent leur stature et que les nouveaux apprennent leur place. Soulevez de la fonte, tissez des alliances, ou défiez les anciens. Ici, chaque répétition compte. Et chaque regard de travers peut finir au mitard.",
        image: 'asset:Vice_City_06.webp',
        accent: '#C24009',
      },
      {
        onglet: 'Plantations',
        surtitre: 'Champs, soleil & sueur',
        titre: 'Le travail à la dure',
        texte:
          "Les plantations attenantes au pénitencier emploient les détenus du matin au soir. Maraîchage, culture, récoltes — un travail manuel éreintant qui rapporte quelques crédits et un peu de tranquillité. Mais les champs ouverts sont aussi des zones d'échange, de chuchotements et de plans d'évasion. Travaillez la terre, ou cultivez d'autres affaires.",
        image: 'asset:Leonida_Keys_03.webp',
        accent: '#FF7A1A',
      },
      {
        onglet: 'Scierie & Atelier',
        surtitre: 'Bois, métal & mains calleuses',
        titre: 'Façonner sa peine',
        texte:
          "Scierie, menuiserie, atelier de soudure — les ateliers du pénitencier font tourner l'économie interne. Travailler ici réduit votre peine et améliore votre dossier… si vous tenez la cadence. Les machines sont anciennes, les contremaîtres exigeants, et les outils circulent parfois là où ils ne devraient pas. Un copeau, une lime, une chaîne disparue : tout sert dans la bonne main.",
        image: 'asset:Ambrosia_01.webp',
        accent: '#FFA563',
      },
      {
        onglet: 'Cantine',
        surtitre: 'Repas, alliances & trahisons',
        titre: 'Où tout se négocie',
        texte:
          "La cantine est le cœur social du pénitencier. Trois services par jour, des plateaux identiques, des tables divisées par clans. Choisir sa place, c'est choisir son camp. C'est là que les alliances se scellent autour d'un café tiède, que les dettes se paient en cigarettes, et que les rumeurs voyagent plus vite que les gardiens. Sautez un repas, et vous êtes oublié.",
        image: 'asset:Vice_City_04.webp',
        accent: '#CC3700',
      },
    ],
  },

  gallery: {
    surtitre: 'Événements & Moments',
    titre: 'LA VIE SUR',
    titreAccent: 'BRAWLINGBLOCK',
    rangee1: [
      { titre: 'Course de Nuit', image: 'asset:Vice_City_07.webp', categorie: 'Sport', couleur: '#38BDF8' },
      { titre: 'Gala du Maire', image: 'asset:Port_Gellhorn_02.webp', categorie: 'Culture', couleur: '#D4AF37' },
      { titre: 'Beach Party', image: 'asset:Leonida_Keys_04.webp', categorie: 'Soirée', couleur: '#E040FB' },
      { titre: 'Braquage Saison 3', image: 'asset:Vice_City_09.webp', categorie: 'Crime', couleur: '#E8820C' },
      { titre: 'Concert Live', image: 'asset:Ambrosia_03.webp', categorie: 'Soirée', couleur: '#E040FB' },
      { titre: 'Tournoi Fight Club', image: 'asset:Jason_Duval_03.webp', categorie: 'Sport', couleur: '#38BDF8' },
      { titre: 'Élection Corrompue', image: 'asset:Vice_City_02.webp', categorie: 'Politique', couleur: '#4ADE80' },
      { titre: 'Festival Gastronomique', image: 'asset:Grassrivers_03.webp', categorie: 'Culture', couleur: '#D4AF37' },
    ],
    rangee2: [
      { titre: 'Course de Jet-ski', image: 'asset:Leonida_Keys_05.webp', categorie: 'Sport', couleur: '#38BDF8' },
      { titre: 'Soirée VIP', image: 'asset:Vice_City_06.webp', categorie: 'Soirée', couleur: '#E040FB' },
      { titre: 'Opération Coup de Filet', image: 'asset:Port_Gellhorn_05.webp', categorie: 'Crime', couleur: '#E8820C' },
      { titre: 'Marché Nocturne', image: 'asset:Vice_City_04.webp', categorie: 'Culture', couleur: '#D4AF37' },
      { titre: 'Match de Boxe', image: 'asset:DreQuan_Priest_02.webp', categorie: 'Sport', couleur: '#38BDF8' },
      { titre: 'Cérémonie Faction', image: 'asset:Vice_City_08.webp', categorie: 'Politique', couleur: '#4ADE80' },
      { titre: 'Rave Secrète', image: 'asset:Ambrosia_05.webp', categorie: 'Soirée', couleur: '#E040FB' },
      {
        titre: 'Safari Photo',
        image: 'asset:Mount_Kalaga_National_Park_03.webp',
        categorie: 'Culture',
        couleur: '#D4AF37',
      },
    ],
  },

  cta: {
    image: 'asset:Vice_City_07.webp',
    statistiques: [
      {
        source: 'joueurs',
        valeur: 0,
        suffixe: '',
        label: 'Joueurs en ligne',
        sousLabel: 'actuellement sur le serveur',
        icone: 'users',
        couleur: '#C24009',
        halo: 'rgba(194,64,9,0.3)',
      },
      {
        // Le compteur venait des candidatures acceptées (recrutement, retiré) :
        // valeur fixe, à renseigner dans l'administration.
        source: 'fixe',
        valeur: 0,
        suffixe: '',
        label: 'Joueurs whitelist',
        sousLabel: 'autorisés à Bolingbroke',
        icone: 'shield-check',
        couleur: '#DD5618',
        halo: 'rgba(221,86,24,0.3)',
      },
      {
        source: 'discord',
        valeur: 0,
        suffixe: '',
        label: 'Membres Discord',
        sousLabel: 'dans notre communauté',
        icone: 'message-square',
        couleur: '#5865F2',
        halo: 'rgba(88,101,242,0.3)',
      },
      {
        source: 'fixe',
        valeur: 5,
        suffixe: '/5',
        label: 'Note communauté',
        sousLabel: 'sur Top Serveur',
        icone: 'star',
        couleur: '#4ADE80',
        halo: 'rgba(74,222,128,0.3)',
      },
    ],
    surtitre: 'Prêt à passer les barreaux ?',
    titre: 'VOTRE PEINE',
    titreAccent: 'COMMENCE ICI',
    texte:
      'Rejoignez des centaines de détenus et de gardiens, et écrivez votre propre dossier dans le pénitencier le plus immersif de FiveM.',
    boutonJouerLabel: 'JOUER MAINTENANT',
    boutonJouerHref: '@jouer',
    boutonDiscordLabel: 'REJOINDRE LE DISCORD',
    boutonDiscordHref: '@discord',
    hebergeLabel: 'Hébergé par',
  },

  faq: {
    surtitre: 'Questions fréquentes',
    titre: 'Tout savoir sur le serveur FiveM prison Brawling Block',
    questions: [
      {
        question: 'Qu’est-ce que Brawling Block ?',
        reponse:
          'Brawling Block est un serveur FiveM de roleplay francophone, l’une des références du RP carcéral sur GTA V. Vous incarnez un détenu en combinaison orange ou un gardien du Department of Corrections (D.O.C.) au sein du pénitencier de Bolingbroke, l’un des univers prison RP les plus immersifs de la communauté FiveM française.',
      },
      {
        question: 'Comment rejoindre le serveur FiveM Brawling Block ?',
        reponse:
          'Rejoignez d’abord le Discord, faites votre demande de whitelist en remplissant le formulaire de transfert, puis connectez-vous en jeu via FiveM une fois votre dossier validé.',
      },
      {
        question: 'Faut-il une whitelist pour jouer sur Brawling Block ?',
        reponse:
          'Oui. Brawling Block est un serveur whitelist : chaque joueur passe un dossier d’écrou (formulaire et entretien) pour garantir un roleplay carcéral sérieux et cohérent. La whitelist est gratuite et se fait via le Discord.',
      },
      {
        question: 'Peut-on jouer un gardien de prison ou seulement un détenu ?',
        reponse:
          'Les deux. Vous pouvez incarner un détenu et tenter de régner sur les blocs, ou rejoindre le Department of Corrections (D.O.C.) comme gardien, intégrer la direction ou l’infirmerie pénitentiaire. Chaque camp a sa propre progression et ses enjeux.',
      },
      {
        question: 'Brawling Block est-il gratuit ?',
        reponse:
          'Oui, jouer sur Brawling Block est entièrement gratuit. Il suffit de posséder GTA V et FiveM. Une boutique optionnelle de cosmétiques permet de soutenir le serveur sans avantage pay-to-win.',
      },
      {
        question: 'Quelles activités peut-on faire en prison sur Brawling Block ?',
        reponse:
          'Musculation au gym, travail aux plantations, scierie et ateliers, vie à la cantine, gestion des gangs, contrebande et marché noir, émeutes, escortes au parloir et événements roleplay réguliers. La vie carcérale tourne 24h/24.',
      },
    ],
  },

  footer: {
    marque: 'BRAWLING',
    marqueAccent: 'BLOCK',
    accroche: 'Le pénitencier de référence pour une expérience Roleplay carcérale immersive et sans concession.',
    colonnes: [
      {
        titre: 'Serveur',
        liens: [
          { label: 'Se connecter', href: '@jouer' },
          { label: 'Règlement', href: '/reglement' },
        ],
      },
      {
        titre: 'Communauté',
        liens: [
          { label: 'Discord', href: '@discord' },
          { label: 'Boutique', href: 'https://brawlingblock.tebex.io' },
        ],
      },
      {
        titre: 'Légal',
        liens: [
          { label: 'CGU', href: '/cgu' },
          { label: 'Mentions légales', href: '/mentions-legales' },
          { label: 'Confidentialité', href: '/confidentialite' },
        ],
      },
    ],
    copyright: 'BrawlingBlock Roleplay. Tous droits réservés.',
    hebergeLabel: 'Hébergé par',
    statutEnLigne: 'en ligne',
    statutHorsLigne: 'Serveur hors ligne',
  },

  cgu: {
    titre: "Conditions Générales d'Utilisation",
    description: "Conditions générales d'utilisation du serveur BrawlingBlock FiveM Roleplay.",
    miseAJour: MAJ,
    document: doc(
      titre('1. Objet'),
      para(
        "Les présentes Conditions Générales d'Utilisation (ci-après « CGU ») ont pour objet de définir les modalités et conditions d'accès et d'utilisation du serveur de jeu BrawlingBlock, accessible via la plateforme FiveM, ainsi que du site internet {{domaine}} (ci-après « le Service »).",
      ),
      para(
        "En accédant au Service, l'utilisateur accepte sans réserve les présentes CGU. Si vous n'acceptez pas ces conditions, veuillez ne pas utiliser le Service.",
      ),
      titre('2. Accès au Service'),
      para(
        "L'accès au serveur BrawlingBlock est gratuit. Toutefois, l'utilisateur doit disposer d'une copie légitime de Grand Theft Auto V ainsi que du client FiveM pour se connecter au serveur. L'utilisateur est responsable de son équipement informatique et de sa connexion internet.",
      ),
      para(
        'BrawlingBlock se réserve le droit de modifier, suspendre ou interrompre tout ou partie du Service à tout moment, sans préavis ni indemnité.',
      ),
      titre('3. Inscription et Compte'),
      para(
        "L'accès au serveur peut nécessiter une inscription via le Discord officiel de BrawlingBlock. L'utilisateur s'engage à fournir des informations exactes et à maintenir la confidentialité de ses identifiants de connexion.",
      ),
      para(
        "Chaque utilisateur ne peut posséder qu'un seul compte. La création de comptes multiples est strictement interdite et peut entraîner un bannissement définitif.",
      ),
      titre('4. Règles de Conduite'),
      para("L'utilisateur s'engage à :"),
      listeSerree(
        element('Respecter le règlement intérieur du serveur disponible sur le Discord officiel'),
        element("Adopter un comportement respectueux envers les autres joueurs et l'équipe de modération"),
        element('Ne pas utiliser de logiciels de triche, mods non autorisés ou exploits'),
        element('Ne pas diffuser de contenu haineux, discriminatoire, illégal ou à caractère sexuel'),
        element("Ne pas usurper l'identité d'un autre joueur ou membre du staff"),
        element("Respecter les principes du Roleplay et ne pas briser l'immersion volontairement"),
      ),
      titre('5. Sanctions'),
      para(
        "En cas de non-respect des présentes CGU ou du règlement du serveur, l'équipe de modération se réserve le droit d'appliquer des sanctions proportionnées, pouvant aller de l'avertissement au bannissement définitif, sans préavis ni indemnité.",
      ),
      para(
        "Les décisions de modération sont prises souverainement par l'équipe de BrawlingBlock. Les contestations peuvent être soumises via le système de tickets sur le Discord officiel.",
      ),
      titre('6. Propriété Intellectuelle'),
      para(
        "L'ensemble des éléments composant le Service (graphismes, textes, scripts, logos, interfaces) sont la propriété exclusive de BrawlingBlock ou font l'objet d'une autorisation d'utilisation. Toute reproduction, représentation ou exploitation non autorisée est interdite.",
      ),
      para(
        "Grand Theft Auto V et FiveM sont des marques déposées de leurs propriétaires respectifs. BrawlingBlock n'est affilié ni à Rockstar Games, ni à Take-Two Interactive, ni à Cfx.re.",
      ),
      titre('7. Achats et Donations'),
      para(
        'BrawlingBlock peut proposer des achats optionnels (cosmétiques, avantages non pay-to-win). Ces transactions sont effectuées à titre de donation et ne sont pas remboursables, sauf disposition légale contraire.',
      ),
      para(
        "Les donations ne garantissent aucun avantage permanent et n'exonèrent pas l'utilisateur du respect des règles du serveur.",
      ),
      titre('8. Limitation de Responsabilité'),
      para(
        "BrawlingBlock ne saurait être tenu responsable des dommages directs ou indirects résultant de l'utilisation ou de l'impossibilité d'utiliser le Service, incluant notamment la perte de données de jeu, les interruptions de service ou les problèmes de compatibilité.",
      ),
      titre('9. Modification des CGU'),
      para(
        "BrawlingBlock se réserve le droit de modifier les présentes CGU à tout moment. Les utilisateurs seront informés des modifications via le Discord officiel. La poursuite de l'utilisation du Service après modification vaut acceptation des nouvelles CGU.",
      ),
      titre('10. Contact'),
      para(
        "Pour toute question relative aux présentes CGU, vous pouvez nous contacter via le Discord officiel de BrawlingBlock ou par email à l'adresse indiquée dans les mentions légales.",
      ),
    ),
  },

  'mentions-legales': {
    titre: 'Mentions Légales',
    description: 'Mentions légales du site {{domaine}} — serveur FiveM Roleplay.',
    miseAJour: MAJ,
    document: doc(
      titre('1. Éditeur du Site'),
      para(
        "Le site {{domaine}} est édité par l'équipe BrawlingBlock, projet communautaire de serveur de jeu FiveM.",
      ),
      listeSimple(
        element(fort('Nom du projet :'), ' BrawlingBlock'),
        element(fort('Site internet :'), ' {{domaine}}'),
        element(
          fort('Contact :'),
          ' ',
          lien('{{contact}}', 'mailto:{{contact}}'),
          ' ou via le Discord officiel de BrawlingBlock',
        ),
      ),
      titre('2. Hébergement'),
      para('Le site et le serveur de jeu sont hébergés par :'),
      listeSimple(
        element(fort('Hébergeur :'), ' {{hebergeur}}'),
        element(fort('Site web :'), ' ', lien('{{hebergeur_domaine}}', '{{hebergeur_url}}')),
      ),
      titre('3. Propriété Intellectuelle'),
      para(
        "L'ensemble du contenu présent sur le site {{domaine}} (textes, images, graphismes, logo, icônes, vidéos, sons, logiciels, bases de données, scripts) est protégé par les lois en vigueur sur la propriété intellectuelle et est la propriété exclusive de BrawlingBlock ou fait l'objet d'une autorisation d'utilisation.",
      ),
      para(
        "Toute reproduction, représentation, modification, publication, transmission, dénaturation, totale ou partielle du site ou de son contenu, par quelque procédé que ce soit, et sur quelque support que ce soit est interdite sans l'autorisation écrite préalable de BrawlingBlock.",
      ),
      titre('4. Crédits'),
      listeSimple(
        element(fort('Design & développement :'), ' Équipe BrawlingBlock'),
        element(fort('Images :'), " Captures d'écran réalisées dans Grand Theft Auto V via FiveM"),
        element(fort('Polices :'), ' Bebas Neue, DM Sans (Google Fonts)'),
      ),
      titre('5. Marques Tierces'),
      para(
        "Grand Theft Auto, GTA et les logos associés sont des marques déposées de Take-Two Interactive Software, Inc. et Rockstar Games, Inc. FiveM est une marque de Cfx.re. BrawlingBlock n'est en aucun cas affilié, sponsorisé ou approuvé par ces entités.",
      ),
      titre('6. Liens Hypertextes'),
      para(
        "Le site {{domaine}} peut contenir des liens vers d'autres sites internet. BrawlingBlock ne dispose d'aucun contrôle sur le contenu de ces sites tiers et décline toute responsabilité quant à leur contenu ou aux éventuels dommages pouvant résulter de leur consultation.",
      ),
      titre('7. Droit Applicable'),
      para(
        'Les présentes mentions légales sont régies par le droit français. En cas de litige, les tribunaux français seront seuls compétents.',
      ),
      titre('8. Contact'),
      para(
        'Pour toute question relative aux présentes mentions légales, vous pouvez nous contacter via le Discord officiel de BrawlingBlock.',
      ),
    ),
  },

  confidentialite: {
    titre: 'Politique de Confidentialité',
    description: 'Politique de confidentialité et protection des données personnelles de BrawlingBlock.',
    miseAJour: MAJ,
    document: doc(
      titre('1. Introduction'),
      para(
        "BrawlingBlock s'engage à protéger la vie privée de ses utilisateurs et à ne collecter que le strict nécessaire au fonctionnement du service. La présente politique de confidentialité décrit les données que nous collectons et les mesures que nous prenons pour les protéger, conformément au Règlement Général sur la Protection des Données (RGPD) et à la loi Informatique et Libertés.",
      ),
      titre('2. Principe de Minimisation'),
      para(
        "BrawlingBlock applique un principe strict de minimisation des données. Nous ne collectons que les données techniques indispensables au fonctionnement du serveur de jeu et du site web. Aucune donnée personnelle n'est collectée à des fins commerciales, publicitaires, de profilage ou d'analyse comportementale.",
      ),
      titre('3. Données Collectées'),
      para(
        'Nous collectons uniquement les données techniques suivantes, strictement nécessaires au fonctionnement du service :',
      ),
      liste(
        element(
          fort('Adresse IP :'),
          ' enregistrée automatiquement lors de la connexion au serveur de jeu et au site web',
        ),
        element(
          fort('Informations du navigateur :'),
          ' type et version du navigateur (user-agent), transmis automatiquement lors de la navigation sur le site',
        ),
        element(fort('Logs de connexion :'), ' date, heure et durée des connexions au serveur de jeu'),
      ),
      encadre(
        "Aucune autre donnée n'est collectée, stockée ou utilisée. Nous ne collectons pas de données sensibles, de données de navigation détaillées, de cookies de traçage, ni aucune information personnelle au-delà de ce qui est listé ci-dessus.",
      ),
      titre('4. Utilisation des Données'),
      para('Les données collectées sont utilisées exclusivement pour :'),
      liste(
        element('Assurer le fonctionnement technique du serveur de jeu'),
        element('Appliquer le règlement et modérer le serveur en cas de besoin'),
        element('Diagnostiquer les problèmes techniques'),
      ),
      para(
        "Ces données ne sont jamais utilisées à d'autres fins, ne sont jamais vendues, et ne font l'objet d'aucun traitement commercial ou analytique.",
      ),
      titre('5. Base Légale'),
      para(
        "Le traitement des données est fondé sur l'intérêt légitime de BrawlingBlock à assurer le bon fonctionnement et la sécurité du serveur de jeu. Aucun consentement supplémentaire n'est requis dans la mesure où seules des données techniques indispensables sont collectées.",
      ),
      titre('6. Durée de Conservation'),
      liste(
        element(fort('Logs de connexion (IP, navigateur) :'), ' 6 mois maximum, conformément aux obligations légales'),
        element(fort('Données de modération :'), ' pendant la durée de la sanction éventuelle, puis supprimées'),
      ),
      para('Au-delà de ces durées, les données sont automatiquement supprimées.'),
      titre('7. Cookies'),
      para(
        "Le site {{domaine}} n'utilise aucun cookie de traçage, publicitaire ou analytique. Seuls des cookies techniques strictement nécessaires au fonctionnement du site peuvent être utilisés. Ces cookies techniques ne nécessitent pas votre consentement préalable conformément à la réglementation en vigueur.",
      ),
      titre('8. Partage des Données'),
      para(
        'BrawlingBlock ne vend, ne loue et ne partage jamais vos données avec des tiers. Les seuls accès possibles sont :',
      ),
      liste(
        element(
          fort('{{hebergeur}} :'),
          " notre hébergeur, qui a accès aux logs serveur dans le cadre du fonctionnement technique de l'infrastructure",
        ),
        element(fort('Autorités compétentes :'), " uniquement en cas d'obligation légale"),
      ),
      titre('9. Vos Droits (RGPD)'),
      para('Conformément au RGPD, vous disposez des droits suivants :'),
      liste(
        element(fort("Droit d'accès :"), ' obtenir une copie de vos données'),
        element(fort('Droit de rectification :'), ' corriger des données inexactes'),
        element(fort("Droit à l'effacement :"), ' demander la suppression de vos données'),
        element(fort("Droit d'opposition :"), ' vous opposer au traitement de vos données'),
      ),
      para(
        'Pour exercer ces droits, contactez-nous via le Discord officiel de BrawlingBlock. Nous répondrons dans un délai maximum de 30 jours.',
      ),
      titre('10. Sécurité'),
      para(
        'BrawlingBlock met en œuvre des mesures techniques appropriées pour protéger les données collectées :',
      ),
      liste(
        element('Chiffrement des communications (HTTPS/TLS)'),
        element("Accès restreint aux logs par l'équipe autorisée uniquement"),
        element('Hébergement sécurisé chez {{hebergeur}}'),
      ),
      titre('11. Réclamation'),
      para(
        "Si vous estimez que le traitement de vos données ne respecte pas la réglementation, vous pouvez introduire une réclamation auprès de la Commission Nationale de l'Informatique et des Libertés (CNIL) :",
      ),
      paraAttenue(
        'CNIL — 3 Place de Fontenoy, TSA 80715, 75334 Paris Cedex 07',
        retourLigne,
        lien('www.cnil.fr', 'https://www.cnil.fr'),
      ),
      titre('12. Modifications'),
      para(
        'BrawlingBlock se réserve le droit de modifier la présente politique de confidentialité à tout moment. Les utilisateurs seront informés de toute modification substantielle via le Discord officiel. La date de dernière mise à jour est indiquée en haut de cette page.',
      ),
    ),
  },
}
