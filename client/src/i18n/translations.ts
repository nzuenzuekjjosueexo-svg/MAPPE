import type { Intensity, Locale, Pace } from '../prefs/prefs';

export type ServerErrorCode =
  | 'RATE_LIMITED'
  | 'IP_BLOCKED'
  | 'AUTH_FAILED'
  | 'ACCOUNT_BANNED'
  | 'NAME_REQUIRED'
  | 'NAME_TOO_LONG'
  | 'NAME_PROFANITY'
  | 'NAME_RESERVED'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'NOT_HOST'
  | 'GAME_ALREADY_STARTED'
  | 'INVALID_CARD'
  | 'INVALID_ACTION'
  | 'INSUFFICIENT_COINS'
  | 'INSUFFICIENT_SHARDS'
  | 'NO_PACK_AVAILABLE'
  | 'REPORT_INVALID'
  | 'AMBIGUOUS_PLAYER'
  | 'PLAYER_NOT_FOUND'
  | 'EXPORT_FAILED'
  | 'INTERNAL_ERROR';

export interface Messages {
  serverErrors: Record<ServerErrorCode, string>;
  common: {
    close: string;
    back: string;
    cancel: string;
    confirm: string;
    loading: string;
    offlineBanner: string;
    maintenanceNotice: string;
    guest: string;
  };
  settings: {
    title: string;
    subtitle: string;
    languageLabel: string;
    languageHint: string;
    languageNames: Record<Locale, string>;
    paceLabel: string;
    paceLabels: Record<Pace, string>;
    paceHints: Record<Pace, string>;
    reducedMotionHint: string;
    intensityLabel: string;
    intensityLabels: Record<Intensity, string>;
    intensityHints: Record<Intensity, string>;
    soundLabel: string;
    soundHint: string;
    soundVolumeLabel: string;
    musicLabel: string;
    musicHint: string;
    musicVolumeLabel: string;
    colorblindLabel: string;
    colorblindHint: string;
    hapticsLabel: string;
    hapticsHint: string;
    hapticsUnsupported: string;
    legalBtn: string;
    resetBtn: string;
  };
  home: {
    subtitle: string;
    rulesBtn: string;
    settingsBtn: string;
    shopBtn: string;
    packsBtn: string;
    tablesBtn: string;
    tournamentsBtn: string;
    leaderboardBtn: string;
    friendsBtn: string;
    rejoinGame: string;
    playerNamePlaceholder: string;
    quickMatch: string;
    playVsBots: string;
    createRoom: string;
    joinRoom: string;
    tutorialBtn: string;
    legalMentions: string;
    legalPrivacy: string;
    legalCgu: string;
  };
  profile: {
    title: string;
    accountSection: string;
    playerIdLabel: string;
    copyIdBtn: string;
    idCopied: string;
    editNameBtn: string;
    authBtnLink: string;
    authBtnSwitch: string;
    logoutBtn: string;
    loggingOutBtn: string;
    exportDataBtn: string;
    exportingBtn: string;
    exportSuccess: string;
    deleteAccountBtn: string;
    statsTitle: string;
    historyTitle: string;
    games: string;
    wins: string;
    losses: string;
    winrate: string;
  };
  shop: {
    title: string;
    packsTitle: string;
    openPackBtn: string;
    buyStandardBtn: string;
    buyEpicBtn: string;
  };
  legal: {
    title: string;
    subtitle: string;
    closeAria: string;
    closeBtn: string;
    tabs: {
      mentions: string;
      privacy: string;
      cgu: string;
      cookies: string;
    };
    mentions: {
      heading: string;
      publisherLabel: string;
      contactLabel: string;
      hostingLabel: string;
      hostingValue: string;
      storageLabel: string;
      ipHeading: string;
      ipBody: string;
    };
    privacy: {
      heading: string;
      intro: string;
      items: Array<{ title: string; body: string }>;
    };
    cgu: {
      heading: string;
      items: Array<{ title: string; body: string }>;
    };
    cookies: {
      heading: string;
      noAdsTitle: string;
      noAdsBody: string;
      necessaryTitle: string;
      items: Array<{ key: string; body: string }>;
      outro: string;
    };
  };
}

const fr: Messages = {
  serverErrors: {
    RATE_LIMITED: 'Trop de requêtes. Patientez quelques secondes.',
    IP_BLOCKED: 'Accès temporairement bloqué par sécurité.',
    AUTH_FAILED: 'Identifiants ou session invalides.',
    ACCOUNT_BANNED: 'Ce compte est temporairement suspendu suite à des signalements.',
    NAME_REQUIRED: 'Pseudo requis.',
    NAME_TOO_LONG: 'Nom trop long (20 caractères max).',
    NAME_PROFANITY: 'Ce texte contient un terme inapproprié.',
    NAME_RESERVED: 'Ce nom est réservé par l’équipe.',
    ROOM_NOT_FOUND: 'Salle introuvable. Vérifiez le code.',
    ROOM_FULL: 'La salle est pleine (4 joueurs max).',
    NOT_HOST: 'Seul l’hôte peut effectuer cette action.',
    GAME_ALREADY_STARTED: 'La partie a déjà commencé.',
    INVALID_CARD: 'Carte invalide pour ce pli.',
    INVALID_ACTION: 'Action non autorisée à ce moment.',
    INSUFFICIENT_COINS: 'Pièces d’or insuffisantes.',
    INSUFFICIENT_SHARDS: 'Éclats insuffisants.',
    NO_PACK_AVAILABLE: 'Aucun paquet mystère disponible.',
    REPORT_INVALID: 'Signalement invalide ou déjà envoyé récemment.',
    AMBIGUOUS_PLAYER:
      'Plusieurs joueurs portent ce pseudo. Précisez avec leur #ID (ex. Simon#K7M4P9).',
    PLAYER_NOT_FOUND: 'Aucun joueur trouvé avec ce pseudo ou cet #ID.',
    EXPORT_FAILED: 'Impossible d’exporter vos données pour le moment.',
    INTERNAL_ERROR: 'Erreur serveur temporaire. Réessayez.',
  },
  common: {
    close: 'Fermer',
    back: 'Retour',
    cancel: 'Annuler',
    confirm: 'Confirmer',
    loading: 'Chargement…',
    offlineBanner: 'Hors ligne — connexion requise pour jouer en réseau.',
    maintenanceNotice: 'Maintenance serveur en cours, reconnexion automatique…',
    guest: 'Invité',
  },
  settings: {
    title: 'Réglages',
    subtitle: 'Appliqués immédiatement',
    languageLabel: 'Langue / Language',
    languageHint: 'Bascule l’interface entre le français et l’anglais.',
    languageNames: {
      fr: 'Français',
      en: 'English',
    },
    paceLabel: 'Rythme du pli',
    paceLabels: {
      fast: 'Rapide',
      normal: 'Normal',
      cinema: 'Cinéma',
    },
    paceHints: {
      fast: 'Résolution nerveuse, environ 1,5 s par pli.',
      normal: 'Rythme d’une vraie table, environ 3 s par pli.',
      cinema: 'Chaque retournement respire, environ 5 s par pli.',
    },
    reducedMotionHint:
      'Votre système demande de réduire les animations : la chorégraphie est raccourcie au maximum.',
    intensityLabel: 'Intensité des effets',
    intensityLabels: {
      sober: 'Sobre',
      normal: 'Normal',
      festive: 'Festif',
    },
    intensityHints: {
      sober: 'Aucune particule ni secousse : lecture calme et épurée.',
      normal: 'Particules et retours visuels équilibrés.',
      festive: 'Confettis, secousses et éclats renforcés.',
    },
    soundLabel: 'Sons',
    soundHint: 'Cartes posées, retournements, plis remportés.',
    soundVolumeLabel: 'Volume des effets',
    musicLabel: 'Musique d’ambiance',
    musicHint: 'Nappe sonore douce générée localement pendant vos parties.',
    musicVolumeLabel: 'Volume de la musique',
    colorblindLabel: 'Jeu 4 couleurs (daltonisme)',
    colorblindHint:
      'Affiche le Carreau en bleu et le Trèfle en vert pour distinguer immédiatement chaque couleur.',
    hapticsLabel: 'Vibration',
    hapticsHint: 'Votre tour, chrono urgent, pli remporté.',
    hapticsUnsupported: 'Non supporté par votre navigateur (iOS notamment).',
    legalBtn: 'Informations légales & confidentialité',
    resetBtn: 'Rétablir les réglages par défaut',
  },
  home: {
    subtitle: 'Jeu de cartes tactique • 2 à 4 joueurs',
    rulesBtn: 'Règles',
    settingsBtn: 'Réglages',
    shopBtn: 'Boutique',
    packsBtn: 'Paquets',
    tablesBtn: 'Tables publiques',
    tournamentsBtn: 'Tournois',
    leaderboardBtn: 'Classement',
    friendsBtn: 'Amis',
    rejoinGame: 'Reprendre ma partie en cours',
    playerNamePlaceholder: 'Votre pseudo (ex. KoraKing)',
    quickMatch: 'Partie rapide',
    playVsBots: 'Solo contre IA',
    createRoom: 'Créer une table',
    joinRoom: 'Rejoindre avec un code',
    tutorialBtn: 'Tutoriel interactif',
    legalMentions: 'Mentions légales',
    legalPrivacy: 'Confidentialité (RGPD)',
    legalCgu: 'Conditions d’utilisation',
  },
  profile: {
    title: 'Mon profil',
    accountSection: 'Compte & appareil',
    playerIdLabel: 'ID joueur',
    copyIdBtn: 'Copier l’ID',
    idCopied: 'ID copié !',
    editNameBtn: 'Modifier le pseudo',
    authBtnLink: 'Connexion Google / E-mail',
    authBtnSwitch: 'Changer de compte (Google / E-mail)',
    logoutBtn: 'Se déconnecter',
    loggingOutBtn: 'Déconnexion…',
    exportDataBtn: 'Exporter mes données (JSON)',
    exportingBtn: 'Export en cours…',
    exportSuccess: 'Export RGPD téléchargé en JSON.',
    deleteAccountBtn: 'Supprimer mon compte et mes données',
    statsTitle: 'Statistiques',
    historyTitle: 'Historique récent',
    games: 'Parties',
    wins: 'Victoires',
    losses: 'Défaites',
    winrate: 'Réussite',
  },
  shop: {
    title: 'Boutique & Paquets',
    packsTitle: 'Paquets Mystères',
    openPackBtn: 'Ouvrir un paquet',
    buyStandardBtn: 'Paquet Standard',
    buyEpicBtn: 'Paquet Épique+',
  },
  legal: {
    title: 'Informations légales — La Mappe',
    subtitle: 'Service gratuit sans mise d’argent ni publicité',
    closeAria: 'Fermer la fenêtre légale',
    closeBtn: 'Fermer',
    tabs: {
      mentions: 'Mentions légales',
      privacy: 'Confidentialité',
      cgu: 'CGU',
      cookies: 'Cookies & stockage',
    },
    mentions: {
      heading: 'Mentions légales',
      publisherLabel: 'Éditeur du service :',
      contactLabel: 'Contact :',
      hostingLabel: 'Hébergement applicatif :',
      hostingValue: 'Render Services Inc. (525 Brannan Street, San Francisco, CA 94107, États-Unis — render.com).',
      storageLabel: 'Stockage des données :',
      ipHeading: 'Propriété intellectuelle :',
      ipBody:
        'Les règles visuelles, interfaces, cartes illustrées et textes de La Mappe sont réservés à l’utilisation personnelle dans le cadre du service. Toute extraction automatisée sans autorisation est interdite.',
    },
    privacy: {
      heading: 'Politique de confidentialité & RGPD',
      intro:
        'La Mappe applique le principe de minimisation des données : vous pouvez jouer dès l’ouverture en invité, ou associer un compte e-mail / Google pour sauvegarder votre progression.',
      items: [
        {
          title: 'Âge minimum :',
          body: 'Le service s’adresse aux personnes âgées d’au moins 13 ans (ou 15 ans dans l’UE sans consentement parental).',
        },
        {
          title: 'Données enregistrées :',
          body: 'identifiant technique aléatoire (UUID), jeton de session, pseudo affiché, photo optionnelle, statistiques (parties, victoires, séries, quêtes, trophées, XP, ELO), historique des matchs, amis et cosmétiques.',
        },
        {
          title: 'Portabilité & export (Article 20 RGPD) :',
          body: 'téléchargez une copie lisible en JSON de l’ensemble de vos données depuis Mon profil → Exporter mes données (JSON).',
        },
        {
          title: 'Droit à l’effacement :',
          body: 'supprimez intégralement votre compte et vos données à tout moment depuis Mon profil → Supprimer mon compte et mes données.',
        },
        {
          title: 'Sous-traitants & absence de publicité :',
          body: 'aucune régie publicitaire ni traceur marketing n’est intégré. Les données transitent uniquement vers l’hébergeur et la base configurée.',
        },
      ],
    },
    cgu: {
      heading: 'Conditions générales d’utilisation',
      items: [
        {
          title: 'Jeu gratuit sans argent réel :',
          body: 'La Mappe est un jeu de cartes gratuit sans mise d’argent réel, sans achat payant ni gain financier.',
        },
        {
          title: 'Transparence des Paquets Mystères :',
          body: 'les paquets s’obtiennent uniquement via la monnaie virtuelle gagnée en jouant. Taux officiels : Rare 50 %, Super Rare 28 %, Épique 15 %, Mythique 5 %, Légendaire 2 %.',
        },
        {
          title: 'Modération & respect :',
          body: 'les pseudos injurieux ou usurpant l’équipe sont bloqués automatiquement. Tout comportement abusif ou signalements répétés entraînent une suspension temporaire ou définitive.',
        },
        {
          title: 'Arbitrage serveur :',
          body: 'le serveur fait seul foi sur la distribution, la validité des coups, les chronos et le classement.',
        },
      ],
    },
    cookies: {
      heading: 'Cookies & stockage local',
      noAdsTitle: 'Zéro traceur publicitaire :',
      noAdsBody: 'La Mappe ne dépose aucun cookie publicitaire et n’affiche aucune annonce.',
      necessaryTitle: 'Stockage technique strictement nécessaire :',
      items: [
        {
          key: 'lamappe_session / lamappe_device_token / lamappe_user_id',
          body: 'conservent votre session authentifiée entre deux rechargements.',
        },
        {
          key: 'lamappe_prefs_v1',
          body: 'mémorise vos réglages (langue, vitesse, musique, volume, mode daltonien, vibrations).',
        },
      ],
      outro:
        'Ces traceurs techniques essentiels ne nécessitent pas de bandeau publicitaire et peuvent être effacés à tout moment via votre navigateur ou la suppression de compte.',
    },
  },
};

const en: Messages = {
  serverErrors: {
    RATE_LIMITED: 'Too many requests. Please wait a few seconds.',
    IP_BLOCKED: 'Access temporarily blocked for security.',
    AUTH_FAILED: 'Invalid credentials or expired session.',
    ACCOUNT_BANNED: 'This account is temporarily suspended due to player reports.',
    NAME_REQUIRED: 'Display name is required.',
    NAME_TOO_LONG: 'Name is too long (20 characters max).',
    NAME_PROFANITY: 'This text contains inappropriate language.',
    NAME_RESERVED: 'This name is reserved by the staff.',
    ROOM_NOT_FOUND: 'Room not found. Check the code.',
    ROOM_FULL: 'Room is full (4 players max).',
    NOT_HOST: 'Only the room host can do that.',
    GAME_ALREADY_STARTED: 'The match has already started.',
    INVALID_CARD: 'Invalid card for this trick.',
    INVALID_ACTION: 'Action is not allowed right now.',
    INSUFFICIENT_COINS: 'Not enough gold coins.',
    INSUFFICIENT_SHARDS: 'Not enough shards.',
    NO_PACK_AVAILABLE: 'No mystery pack available to open.',
    REPORT_INVALID: 'Invalid report or already submitted recently.',
    AMBIGUOUS_PLAYER:
      'Multiple players share this nickname. Specify their #ID (e.g. Simon#K7M4P9).',
    PLAYER_NOT_FOUND: 'No player found matching this nickname or #ID.',
    EXPORT_FAILED: 'Unable to export your data right now.',
    INTERNAL_ERROR: 'Temporary server error. Please try again.',
  },
  common: {
    close: 'Close',
    back: 'Back',
    cancel: 'Cancel',
    confirm: 'Confirm',
    loading: 'Loading…',
    offlineBanner: 'Offline — internet connection required for online play.',
    maintenanceNotice: 'Server maintenance in progress, reconnecting automatically…',
    guest: 'Guest',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Applied immediately',
    languageLabel: 'Language / Langue',
    languageHint: 'Switches the interface between French and English.',
    languageNames: {
      fr: 'Français',
      en: 'English',
    },
    paceLabel: 'Trick Pace',
    paceLabels: {
      fast: 'Fast',
      normal: 'Normal',
      cinema: 'Cinema',
    },
    paceHints: {
      fast: 'Snappy resolution, about 1.5s per trick.',
      normal: 'Natural table rhythm, about 3s per trick.',
      cinema: 'Relaxed reveal animations, about 5s per trick.',
    },
    reducedMotionHint:
      'Your system requests reduced motion: table animations are minimized.',
    intensityLabel: 'Effects Intensity',
    intensityLabels: {
      sober: 'Subtle',
      normal: 'Normal',
      festive: 'Festive',
    },
    intensityHints: {
      sober: 'No particles or shakes: clean, calm visuals.',
      normal: 'Balanced particles and feedback.',
      festive: 'Enhanced confetti, shakes, and sparkles.',
    },
    soundLabel: 'Sound Effects',
    soundHint: 'Card plays, flips, and trick wins.',
    soundVolumeLabel: 'Effects Volume',
    musicLabel: 'Ambient Music',
    musicHint: 'Soft locally generated soundtrack during matches.',
    musicVolumeLabel: 'Music Volume',
    colorblindLabel: '4-Color Deck (Colorblind)',
    colorblindHint:
      'Displays Diamonds in blue and Clubs in green for instant suit clarity.',
    hapticsLabel: 'Haptics',
    hapticsHint: 'Your turn, urgent timer, trick won.',
    hapticsUnsupported: 'Not supported by your current browser.',
    legalBtn: 'Legal & Privacy Notice',
    resetBtn: 'Reset to default settings',
  },
  home: {
    subtitle: 'Tactical card game • 2 to 4 players',
    rulesBtn: 'Rules',
    settingsBtn: 'Settings',
    shopBtn: 'Shop',
    packsBtn: 'Packs',
    tablesBtn: 'Public Tables',
    tournamentsBtn: 'Tournaments',
    leaderboardBtn: 'Leaderboard',
    friendsBtn: 'Friends',
    rejoinGame: 'Rejoin ongoing match',
    playerNamePlaceholder: 'Your nickname (e.g. KoraKing)',
    quickMatch: 'Quick Match',
    playVsBots: 'Solo vs AI',
    createRoom: 'Create Room',
    joinRoom: 'Join with Code',
    tutorialBtn: 'Interactive Tutorial',
    legalMentions: 'Legal Notice',
    legalPrivacy: 'Privacy (GDPR)',
    legalCgu: 'Terms of Use',
  },
  profile: {
    title: 'My Profile',
    accountSection: 'Account & Device',
    playerIdLabel: 'Player ID',
    copyIdBtn: 'Copy ID',
    idCopied: 'ID copied!',
    editNameBtn: 'Edit nickname',
    authBtnLink: 'Sign in with Google / Email',
    authBtnSwitch: 'Switch account (Google / Email)',
    logoutBtn: 'Sign out',
    loggingOutBtn: 'Signing out…',
    exportDataBtn: 'Export my data (JSON)',
    exportingBtn: 'Exporting…',
    exportSuccess: 'GDPR data export downloaded as JSON.',
    deleteAccountBtn: 'Delete my account and data',
    statsTitle: 'Statistics',
    historyTitle: 'Recent Matches',
    games: 'Games',
    wins: 'Wins',
    losses: 'Losses',
    winrate: 'Win Rate',
  },
  shop: {
    title: 'Shop & Packs',
    packsTitle: 'Mystery Packs',
    openPackBtn: 'Open a pack',
    buyStandardBtn: 'Standard Pack',
    buyEpicBtn: 'Epic+ Pack',
  },
  legal: {
    title: 'Legal & Privacy — La Mappe',
    subtitle: 'Free-to-play card game • No real-money gambling or ads',
    closeAria: 'Close legal modal',
    closeBtn: 'Close',
    tabs: {
      mentions: 'Legal Notice',
      privacy: 'Privacy',
      cgu: 'Terms',
      cookies: 'Cookies & Storage',
    },
    mentions: {
      heading: 'Legal Notice',
      publisherLabel: 'Publisher:',
      contactLabel: 'Contact:',
      hostingLabel: 'Application Hosting:',
      hostingValue: 'Render Services Inc. (525 Brannan Street, San Francisco, CA 94107, USA — render.com).',
      storageLabel: 'Data Storage:',
      ipHeading: 'Intellectual Property:',
      ipBody:
        'Visual rules, UI design, custom illustrated cards, and copy of La Mappe are reserved for personal gameplay use. Automated scraping is prohibited.',
    },
    privacy: {
      heading: 'Privacy Policy & GDPR / CCPA',
      intro:
        'La Mappe applies data minimization: you can play immediately as a guest, or link an Email / Google account to sync progress across devices.',
      items: [
        {
          title: 'Minimum Age:',
          body: 'This service is intended for users aged 13+ (or 15+ in EU jurisdictions requiring higher digital consent).',
        },
        {
          title: 'Stored Data:',
          body: 'random technical UUID, session token, display name, optional avatar, gameplay stats (matches, wins, streaks, quests, trophies, XP, ELO), match history, friends, and cosmetics.',
        },
        {
          title: 'Data Portability (GDPR Art. 20):',
          body: 'download a machine-readable JSON copy of your profile, stats, matches, and friends from My Profile → Export my data (JSON).',
        },
        {
          title: 'Right to Erasure:',
          body: 'permanently delete your account and all linked data anytime from My Profile → Delete my account and data.',
        },
        {
          title: 'No Ad Trackers:',
          body: 'zero advertising networks or behavioral tracking SDKs are used.',
        },
      ],
    },
    cgu: {
      heading: 'Terms of Use',
      items: [
        {
          title: 'No Real-Money Gambling:',
          body: 'La Mappe is strictly free-to-play with zero real-money wagering, paid loot boxes, or cash payouts.',
        },
        {
          title: 'Mystery Pack Odds Transparency:',
          body: 'packs are earned exclusively through in-game coins and victories. Official drop rates: Rare 50%, Super Rare 28%, Epic 15%, Mythic 5%, Legendary 2%.',
        },
        {
          title: 'Fair Play & Moderation:',
          body: 'offensive or impersonating names are blocked automatically. Abusive behavior or repeated player reports trigger temporary or permanent suspension.',
        },
        {
          title: 'Server Authority:',
          body: 'the game server is authoritative for card dealing, move legality, timers, and rankings.',
        },
      ],
    },
    cookies: {
      heading: 'Cookies & Local Storage',
      noAdsTitle: 'Zero Advertising Trackers:',
      noAdsBody: 'La Mappe sets no ad cookies and serves no third-party ads.',
      necessaryTitle: 'Strictly Necessary Technical Storage:',
      items: [
        {
          key: 'lamappe_session / lamappe_device_token / lamappe_user_id',
          body: 'keep your authenticated session active across reloads.',
        },
        {
          key: 'lamappe_prefs_v1',
          body: 'remembers your preferences (language, pace, music, volume, colorblind mode, haptics).',
        },
      ],
      outro:
        'Essential storage can be cleared anytime via browser settings or by deleting your account.',
    },
  },
};

export const I18N_MESSAGES: Record<Locale, Messages> = { fr, en };
