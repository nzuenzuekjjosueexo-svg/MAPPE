import type { BotDifficulty, Suit, WinReason } from '../types';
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
    save: string;
    saving: string;
    loading: string;
    offlineBanner: string;
    maintenanceNotice: string;
    guest: string;
    you: string;
    youParens: string;
    home: string;
    refresh: string;
    open: string;
    claimed: string;
    done: string;
    max: string;
    equipped: string;
    equip: string;
    applying: string;
    daysShort: string;
    coinsShort: string;
    shardsShort: string;
    piecesWord: string;
    shardsWord: string;
    levelShort: string;
    levelWord: string;
    closePanelAria: string;
    connectingServer: string;
    disconnectedGuestNotice: string;
  };
  suits: Record<Suit, string>;
  winReasons: Record<WinReason, string>;
  botDifficulty: Record<BotDifficulty, string>;
  ranks: {
    bois: string;
    bronze: string;
    argent: string;
    or: string;
    prestige: string;
    noLoss: string;
  };
  nav: {
    mainNavAria: string;
    shop: string;
    profile: string;
    play: string;
    leaderboard: string;
    tournaments: string;
    openTables: string;
    viewProgressAria: string;
    shardsShopAria: string;
    coinsShopAria: string;
    friends: string;
    rules: string;
    settings: string;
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
    rejoining: string;
    searching: string;
    playerNamePlaceholder: string;
    quickMatch: string;
    playVsBots: string;
    createRoom: string;
    joinRoom: string;
    tutorialBtn: string;
    tutorialTitle: string;
    legalMentions: string;
    legalPrivacy: string;
    legalCgu: string;
    editProfileAria: string;
    rankLabel: string;
    winPctShort: string;
    tournamentsSub: string;
    giftTitle: string;
    giftOpen: string;
    giftClaimed: string;
    topPlayers: string;
    mysteryPacksTitle: string;
    mysteryPacksSub: string;
    questsShort: string;
    openPacksCount: string;
    soloAiTitle: string;
    soloAiSub: string;
    tablesTitle: string;
    tablesSub: string;
    createTitle: string;
    createSub: string;
    codeTitle: string;
    codeSub: string;
    botLabel: string;
    botsLabel: string;
    singleRound: string;
    bestOf3: string;
    creating: string;
    launchPlayers: string;
    privateLabel: string;
    publicLabel: string;
    createTableBtn: string;
    connecting: string;
    joinBtn: string;
    nicknameAria: string;
    saveTrophiesTitle: string;
    saveTrophiesSub: string;
    signInBtn: string;
    connectedAccount: string;
    signOutShort: string;
    legalFooterNote: string;
    tutorialAskTitle: string;
    tutorialAskSub: string;
    tutorialAskBody: string;
    tutorialAskYes: string;
    tutorialAskNo: string;
    authModalTitle: string;
    authModalBody: string;
  };
  dailyQuests: {
    title: string;
    compactTitle: string;
    firstWinDone: string;
    firstWinBonus: string;
    currentStreak: string;
    bestStreak: string;
    koraMoves: string;
    emptyPrompt: string;
    done: string;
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
    triple7: string;
    dumpAll: string;
    winrate: string;
    offlineReconnecting: string;
    choosePhotoAria: string;
    photoBtn: string;
    addPhotoBtn: string;
    removePhotoAria: string;
    photoUpdated: string;
    photoRemoved: string;
    photoError: string;
    nameUpdated: string;
    hideLadder: string;
    showLadder: string;
    sectionsAria: string;
    tabOverview: string;
    tabCosmetics: string;
    tabHistory: string;
    tabFriends: string;
    streakTitle: string;
    streakDaysSuffix: string;
    activeDaysSuffix: string;
    dailyGiftBtn: string;
    dailyGiftDoneBtn: string;
    newNamePlaceholder: string;
    customizationTitle: string;
    goldCoinsLabel: string;
    cosmeticTabs: {
      name_styles: string;
      player_titles: string;
      avatar_frames: string;
      battle_cards: string;
      trick_fx: string;
      card_backs: string;
      table_themes: string;
      skins: string;
    };
    battleCardPreview: string;
    bannerLabel: string;
    featuredStatLabel: string;
    testEffectBtn: string;
    randomThemeTitle: string;
    randomThemeSub: string;
    recentHistoryHint: string;
    friendsHint: string;
    deleteModalTitle: string;
    deleteModalBody: string;
    deletingBtn: string;
    deleteConfirmBtn: string;
    connectedPrefix: string;
    registeredAccountPrefix: string;
    guestSessionLabel: string;
    streakDaySingular: string;
    streakDayPlural: string;
    activeDaySingular: string;
    activeDayPlural: string;
  };
  shop: {
    title: string;
    packsTitle: string;
    openPackBtn: string;
    buyStandardBtn: string;
    buyEpicBtn: string;
    tabSkins: string;
    tabPacks: string;
    tabGuide: string;
    weeklyDeal: string;
    filterAria: string;
    filterAll: string;
    filterForSale: string;
    filterAffordable: string;
    filterOwned: string;
    loadingCatalog: string;
    noSkinsMatch: string;
    noSkinsAffordableHint: string;
    noSkinsDefaultHint: string;
    showAllSkins: string;
    collectionBadge: string;
    unlockedBadge: string;
    obtainedInShop: string;
    includedFromStart: string;
    buying: string;
    forging: string;
    forgeAction: string;
    packsOddsHint: string;
    openMyPacks: string;
    noPendingPacks: string;
    standardPackDesc: string;
    dailyLimitLabel: string;
    soldOutToday: string;
    epicPackDesc: string;
    weeklyOfferLabel: string;
    soldOutWeek: string;
    buyAction: string;
    forgeTitle: string;
    forgeBodyPrefix: string;
    forgeBodySuffix: string;
    viewForgeableBtn: string;
    earnCoinsTitle: string;
    earnOnlineWin: string;
    earnDumpAll: string;
    earnSpecialBonus: string;
    earnSoloWin: string;
    dailyPacksTitle: string;
    dailyPackBullet1: string;
    dailyPackBullet2: string;
    dailyPackBullet3: string;
    streakSkinsTitle: string;
    streakSkinsIntro: string;
    streakSkin3: string;
    streakSkin7: string;
    streakSkin14: string;
    tiers: {
      classique: string;
      epique: string;
      prestige: string;
      exclusif: string;
    };
    tierLabels: {
      t1: string;
      t2: string;
      t3: string;
    };
    coinsBalanceAria: string;
    shardsBalanceAria: string;
    sectionsAria: string;
    skinForgedPrefix: string;
    skinForgedSuffix: string;
    skinBoughtPrefix: string;
    skinBoughtSuffix: string;
    skinOpErr: string;
    packBuyErr: string;
    skinEquippedPrefix: string;
    skinEquippedSuffix: string;
    remainingTodaySuffix: string;
    remainingWeekSuffix: string;
    rewardOnlineWinVal: string;
    rewardDumpAllVal: string;
    rewardSpecialVal: string;
    rewardSoloVal: string;
  };
  leaderboard: {
    title: string;
    refreshAria: string;
    seasonPeak: string;
    tierLabel: string;
    rankedMatches: string;
    daysLeft: string;
    hideTiers: string;
    showTiers: string;
    rewardReady: string;
    claiming: string;
    claimReward: string;
    claimError: string;
    tiersHeading: string;
    seasonResetNote: string;
    seasonBadgesLabel: string;
    topPlayersTitle: string;
    topPlayersSub: string;
    playersCount: string;
    emptyState: string;
    openPacksBtn: string;
    winsPlayedShort: string;
    standardPack: string;
    epicPack: string;
  };
  tournaments: {
    title: string;
    refreshAria: string;
    organizeTitle: string;
    organizeSub: string;
    pseudoLabel: string;
    pseudoPlaceholder: string;
    closeForm: string;
    createBtn: string;
    nameLabel: string;
    namePlaceholder: string;
    formatLabel: string;
    singleElim: string;
    roundRobin: string;
    singleElimHint: string;
    roundRobinHint: string;
    maxPlayersLabel: string;
    playersPerTableLabel: string;
    creating: string;
    openRegBtn: string;
    tabActive: string;
    tabCompleted: string;
    emptyActive: string;
    emptyCompleted: string;
    playersWord: string;
    perTable: string;
    inProgress: string;
    champion: string;
    full: string;
    join: string;
    view: string;
  };
  game: {
    turn: string;
    suit: string;
    bank: string;
    bankAria: string;
    spectatorsTitle: string;
    spectatorsShort: string;
    bo3Title: string;
    blitzTitle: string;
    blitzLabel: string;
    relaxedTitle: string;
    relaxedLabel: string;
    pureTricksTitle: string;
    pureTricksLabel: string;
    trickLogAria: string;
    rulesAria: string;
    settingsAria: string;
    leave: string;
    leaveTutorial: string;
    tutorialGuideAria: string;
    spectatorBanner: string;
    closeAlertAria: string;
    reconnecting: string;
    forfeitOnExpire: string;
    leaderOpening: string;
    preparingTurn: string;
    spectatorFooter: string;
    leaveSpectator: string;
    yourHand: string;
    toLead: string;
    toFollow: string;
    waitingOthers: string;
    eliminated: string;
    waitingTurn: string;
    declareTriple7: string;
    dumpAll: string;
    playCard: string;
    playCardAria: string;
    shortcuts: string;
    confirmLeaveTitle: string;
    confirmLeaveBody: string;
    stay: string;
    connLostTitle: string;
    connLostBody: string;
    graceLeft: string;
    graceChecking: string;
    tutorialDoneTitle: string;
    tutorialDoneIntro: string;
    tutorialBullet1: string;
    tutorialBullet2: string;
    tutorialBullet3: string;
    playVsBotsBtn: string;
    replayTutorialBtn: string;
    backHomeBtn: string;
    bo3Badge: string;
    roundFinished: string;
    roundWonBy: string;
    seriesScore: string;
    target2Wins: string;
    rewardsAtSeriesEnd: string;
    readyNextRound: string;
    startNextRound: string;
    waitingHostRound: string;
    reviewTricks: string;
    leaveSeries: string;
    seriesWon: string;
    youWon: string;
    seriesFinished: string;
    matchFinished: string;
    seriesWinnerIs: string;
    victoryOf: string;
    trophies: string;
    trophyBreakdown: string;
    rankUp: string;
    rankDown: string;
    trainingNoTrophies: string;
    leveledUp: string;
    unlockedLabel: string;
    coinsEarned: string;
    totalCoinsSuffix: string;
    packsEarned: string;
    packsReadySuffix: string;
    bo3Summary: string;
    coachTip: string;
    nextMatch: string;
    backToTournament: string;
    readyRematch: string;
    playAgain: string;
    waitingHostRematch: string;
    leaveRoom: string;
    botTag: string;
    offline: string;
    cardsSingular: string;
    cardsPlural: string;
    viewProfileAria: string;
    moodThinking: string;
    moodWinner: string;
    stateLeader: string;
    stateEliminated: string;
    stateOffline: string;
    statePlayed: string;
  };
  trickLog: {
    title: string;
    playedCount: string;
    emptyTitle: string;
    emptyBody: string;
    leftPlayer: string;
    leaderTitle: string;
    slept: string;
    sleptTitle: string;
    wonTrickTitle: string;
    wonBy: string;
    withCard: string;
    ofSuit: string;
  };
  rules: {
    title: string;
    subtitle: string;
    intro: string;
    tutorialPrompt: string;
    tutorialCta: string;
    deckTitle: string;
    deckP1a: string;
    deckP1b: string;
    deckP1c: string;
    deckP2: string;
    winsTitle: string;
    win1Title: string;
    win1Body: string;
    win2Title: string;
    win2Body: string;
    win3Title: string;
    win3Body: string;
    trickTitle: string;
    trickP1: string;
    trickP2: string;
    trickP3: string;
    trickP4: string;
    specialsTitle: string;
    specialsP1: string;
    specialsP2: string;
    koraSub: string;
    koraBody: string;
    rafaleSub: string;
    rafaleBody: string;
    carnageSub: string;
    carnageBody: string;
    specialsNote: string;
    trophiesTitle: string;
    trophiesP1: string;
    trophiesP2: string;
    trophiesP3: string;
    timerTitle: string;
    timerP1: string;
    timerP2: string;
    timerP3: string;
    reconnectTitle: string;
    reconnectP1: string;
    reconnectP2: string;
    reconnectP3: string;
    tableTitle: string;
    tableBullets: string[];
  };
  tutorial: {
    introStep: string;
    introTitle: string;
    introBody: string;
    introCta: string;
    stepPrefix: string;
    koraTitle: string;
    koraBody: string;
    resolvingTitle: string;
    resolvingBody: string;
    opponentsTitle: string;
    opponentsBody: string;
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
  pwa: {
    installApp: string;
    installAppAria: string;
    subtitle: string;
    embeddedHint: string;
    copyLink: string;
    linkCopied: string;
    gotIt: string;
    platformTitles: {
      ios: string;
      android: string;
      desktop: string;
    };
    iosSteps: [string, string, string];
    androidSteps: [string, string, string];
    desktopSteps: [string, string, string];
  };
  streakSkins: {
    aurora: string;
    cosmos: string;
    phoenix: string;
  };
  quests: Record<string, { title: string; description: string }>;
  app: {
    pressAgainToExit: string;
    inviteToTable: string;
    ignore: string;
    join: string;
    firstWinDay: string;
    dailyQuestCompleted: string;
    trophiesWord: string;
  };
  auth: {
    googleSuccess: string;
    googleError: string;
    passwordMin6: string;
    emailRegistered: string;
    emailSignedIn: string;
    emailError: string;
    enterEmailFirst: string;
    resetSentPrefix: string;
    resetError: string;
    legacyRegistered: string;
    legacyRestored: string;
    googleConnecting: string;
    googleContinue: string;
    orByEmail: string;
    loginTab: string;
    registerTab: string;
    emailLabel: string;
    emailPlaceholder: string;
    passwordLabel: string;
    passwordRegPlaceholder: string;
    passwordLoginPlaceholder: string;
    sending: string;
    forgotPassword: string;
    pleaseWait: string;
    createWithEmail: string;
    signIn: string;
    hideLegacy: string;
    showLegacy: string;
    claimLegacyTab: string;
    usernamePlaceholder: string;
    legacyPassRegPlaceholder: string;
    legacyPassPlaceholder: string;
    saveUsernameBtn: string;
    legacyLoginBtn: string;
  };
  dailyGift: {
    title: string;
    cycleSubtitlePrefix: string;
    dayWord: string;
    megaPackOnDay: string;
    megaProgressLabel: string;
    streakLabel: string;
    megaTooltip: string;
    rulesSummary: string;
    megaRewardLabel: string;
    claimedTodayLabel: string;
    epicPlusPack: string;
    standardPack: string;
    openPackNow: string;
    megaReadyPrompt: string;
    normalReadyPrompt: string;
    opening: string;
    openGiftBtn: string;
    alreadyClaimed: string;
    comeBackTomorrow: string;
    activeStreakTitle: string;
    streakSummaryConsec: string;
    streakSummaryActive: string;
    daysWord: string;
    streakHint: string;
    recentGiftsTitle: string;
    claimError: string;
  };
  mysteryPack: {
    title: string;
    openingProgress: string;
    pendingSuffix: string;
    packSingular: string;
    packPlural: string;
    openingDone: string;
    noPending: string;
    tapLastLegendary: string;
    tapLastTier: string;
    tapUpgraded: string;
    tapPrompt: string;
    preparing: string;
    openPack: string;
    emptyTitle: string;
    emptyBody: string;
    goToShop: string;
    tapsCounter: string;
    remainingSingular: string;
    remainingPlural: string;
    upgradedBadge: string;
    revealAll: string;
    packLabel: string;
    newSkin: string;
    newCosmetic: string;
    equippedOnDeck: string;
    equipSkin: string;
    duplicateConverted: string;
    coinsLabel: string;
    shardsLabel: string;
    xpLabel: string;
    openNext: string;
    awesome: string;
    openError: string;
    epicPlusGuaranteed: string;
    standardGuaranteed: string;
    rarities: Record<'rare' | 'super_rare' | 'epic' | 'mythic' | 'legendary', string>;
    sources: Record<'daily_win_1' | 'daily_win_3' | 'daily_win_6' | 'daily_quests' | 'daily_gift' | 'shop' | 'season_reward', string>;
    kinds: { standard: string; epic_plus: string };
  };
  friends: {
    title: string;
    friendSingular: string;
    friendPlural: string;
    requestsSuffix: string;
    refreshAria: string;
    requestSent: string;
    requestSentTo: string;
    addError: string;
    inviteSentTo: string;
    inviteError: string;
    yourIdLabel: string;
    searchModeAria: string;
    byNameTab: string;
    byTagTab: string;
    namePlaceholder: string;
    tagPlaceholder: string;
    addBtn: string;
    nameSearchHint: string;
    tagSearchHint: string;
    searching: string;
    foundPlayers: string;
    noPlayerFound: string;
    alreadyFriend: string;
    pending: string;
    accept: string;
    decline: string;
    incomingTitle: string;
    trophiesWord: string;
    yourFriendsTitle: string;
    noFriendsHint: string;
    inGame: string;
    inLobby: string;
    online: string;
    offline: string;
    offlinePendingSync: string;
    inviteBtn: string;
    spectateBtn: string;
    removeAria: string;
    outgoingTitle: string;
  };
  publicProfile: {
    title: string;
    loading: string;
    copyIdTitle: string;
    copied: string;
    games: string;
    wins: string;
    winRate: string;
    bestStreak: string;
    inviteSent: string;
    addFriend: string;
    acceptInvite: string;
    removeFriend: string;
    reportBtn: string;
    reportReasonLabel: string;
    sendReportBtn: string;
    reportSent: string;
    reportError: string;
    actionError: string;
    acceptedNotice: string;
    removedNotice: string;
    recentMatches: string;
    emptyMatches: string;
    reportReasons: [string, string, string];
  };
  matchHistory: {
    emptyDefault: string;
    win: string;
    loss: string;
    vs: string;
    roomPrefix: string;
    inspectTooltip: string;
  };
  skinGallery: {
    ownedSummary: string;
    getMoreInShop: string;
    cacheReady: string;
    preloadBtn: string;
    offlineTitle: string;
    cachingProgress: string;
    offlineCompletePrefix: string;
    offlineCompleteMid: string;
    offlineCompleteSuffix: string;
    offlinePreloadPrefix: string;
    offlinePreloadMid: string;
    offlinePreloadSuffix: string;
    allDownloaded: string;
    downloadAll: string;
    unlockHint: string;
    openShop: string;
    filterAll: string;
    filterUnlocked: string;
    filterLocked: string;
    tierMythic: string;
    tierLegendary: string;
    shopPacksForge: string;
    youParen: string;
    purchased: string;
  };
  tableBrowser: {
    title: string;
    refreshAria: string;
    joinFreeTitle: string;
    readyDesc: string;
    needNameDesc: string;
    randomTableBtn: string;
    availableSingular: string;
    availablePlural: string;
    updatedLabel: string;
    justNow: string;
    secAgoPrefix: string;
    secAgoSuffix: string;
    minAgoPrefix: string;
    minAgoSuffix: string;
    noOpenTables: string;
    noOpenTablesHint: string;
    emptyTable: string;
    startsInPrefix: string;
    joinSeatSingular: string;
    joinSeatPlural: string;
    themePrefix: string;
    themes: Record<string, string>;
  };
  waitingRoom: {
    publicLabel: string;
    privateLabel: string;
    title: string;
    playersWord: string;
    spectatingNotice: string;
    spectatorsConnected: string;
    spectatorSingular: string;
    spectatorPlural: string;
    codeHint: string;
    codeCopied: string;
    shareTitle: string;
    shareTextPrefix: string;
    linkCopied: string;
    shareLinkBtn: string;
    inviteFriendBtn: string;
    autoStartLabel: string;
    waitingStart: string;
    canStartPrompt: string;
    min2PlayersPrompt: string;
    waitingHostPrompt: string;
    tableFormatLabel: string;
    singleRound: string;
    bestOf3: string;
    variantsLabel: string;
    turnPaceLabel: string;
    winRuleLabel: string;
    fullRules: string;
    pureTricks: string;
    pureTricksNotePrefix: string;
    pureTricksNoteMid: string;
    pureTricksNoteAnd: string;
    pureTricksNoteSuffix: string;
    pace15: string;
    pace40: string;
    pace40Short: string;
    pace60: string;
    pace60Short: string;
    playersAroundTable: string;
    hostTag: string;
    botTag: string;
    kickBtn: string;
    emptySeat: string;
    addingBot: string;
    addBotBtn: string;
    botTrainingHint: string;
    quickChatLabel: string;
    spectatorModeBar: string;
    startMatchBtn: string;
    min2PlayersBtn: string;
    startingSoon: string;
    waitingHostShort: string;
    chatPresets: Record<'pret' | 'attends' | 'lance' | 'revanche' | 'bienvenue' | 'bonne-chance', string>;
  };
  tournamentRooms: {
    registrationOpen: string;
    perTable: string;
    registered: string;
    host: string;
    unregister: string;
    startTournament: string;
    min2Players: string;
    waitingOrganizer: string;
    cancelConfirmPrefix: string;
    cancelLobbyMid: string;
    cancelLobbySuffix: string;
    keepTournament: string;
    confirmCancel: string;
    cancelTournament: string;
    roundRobinStanding: string;
    playerCol: string;
    ptsCol: string;
    winsCol: string;
    alertsBtn: string;
    cancelBracketBody: string;
    continueTournament: string;
    championLabel: string;
    rejoinActiveMatch: string;
    joinNextMatch: string;
    rejoinMyTable: string;
    spectateMatch: string;
    matchInterrupted: string;
    restartMatch: string;
    tablePrefix: string;
    roundPrefix: string;
    matchRoundPrefix: string;
    statuses: Record<'pending' | 'active' | 'reported', string>;
  };
  gameplayExtras: {
    specialMoment: {
      triple7Sr: string;
      dumpFailSr: string;
      dumpOkSr: string;
      dumpsHandSuffix: string;
      instantWinOf: string;
      verdictFail: string;
      verdictOk: string;
    };
    specialMove: {
      youStrike: string;
      otherStrike: string;
      perOpponent: string;
      opponentSingular: string;
      trophiesWord: string;
      youWonPrefix: string;
      otherWonSuffix: string;
      turnsLabel: string;
      turnLabel: string;
      unbeaten3Suffix: string;
      forEachOpponent: string;
      forOpponent: string;
    };
    matchIntro: {
      titleDuel: string;
      titlePlayers: string;
      titleDefault: string;
      srRoundPrefix: string;
      srNewGame: string;
      srPlayersPrefix: string;
      srDealStarts: string;
      botBadge: string;
      themes: Record<string, string>;
    };
    emoteWheel: {
      menuAria: string;
      chooseHint: string;
      coolingAria: string;
      sendAria: string;
      coolingTitle: string;
      emotes: Record<string, string>;
    };
    card: {
      faceDownAria: string;
      ofWord: string;
    };
    xpBar: {
      levelLabel: string;
      ariaLabel: string;
      maxValuePrefix: string;
      valuePrefix: string;
    };
    errorBoundary: {
      title: string;
      body: string;
      reloadBtn: string;
    };
  };
  gameRuntime: {
    cloudQuotaReached: string;
    cloudSyncUnavailable: string;
    previousGameGone: string;
    waitingLeaderTurnPrefix: string;
    waitingLeaderTurnSuffix: string;
    demandedSuitPrefix: string;
    cardPlayed: string;
    cardAutoPlayed: string;
    othersTimerPrefix: string;
    othersTimerSuffix: string;
    trickWonTurnPrefix: string;
    penaltySingular: string;
    penaltyPlural: string;
    roundEndedPrefix: string;
    roundEndedSuffix: string;
    matchEnded: string;
    newGame: string;
    dumpSuccessPrefix: string;
    dumpFailPrefix: string;
    sumWord: string;
    triple7Win: string;
    playerDisconnectedSuffix: string;
    playerReconnectedSuffix: string;
    unknownPlayerReconnected: string;
    playerTimedOutSuffix: string;
    unknownPlayerTimedOut: string;
    gameResynced: string;
    tournamentCancelledErrorPrefix: string;
    tournamentCancelledErrorSuffix: string;
    tournamentCancelledStatusPrefix: string;
    tournamentCancelledStatusSuffix: string;
    notifMatchReadyTitle: string;
    notifTablePrefix: string;
    notifTableSuffix: string;
    kickedFromRoom: string;
    notConnected: string;
    serverTimeout: string;
    createRoomFailed: string;
    quickMatchFailed: string;
    soloStartFailed: string;
    joinRoomFailed: string;
    startGameFailed: string;
    invalidMove: string;
    actionFailed: string;
    noOpenRoom: string;
    seasonRewardUnavailable: string;
    gameResumed: string;
    dailyGiftUnavailable: string;
    cosmeticUnavailable: string;
    purchaseFailed: string;
    packPurchaseFailed: string;
    packOpenFailed: string;
    avatarSaveFailed: string;
    addBotFailed: string;
    displayNameFailed: string;
    accountCreateFailed: string;
    loginFailed: string;
    accountSignedIn: string;
    logoutFailed: string;
    signedOutGuest: string;
    deleteAccountFailed: string;
    accountDeleted: string;
    createTournamentFailed: string;
    joinTournamentFailed: string;
    leaveTournamentFailed: string;
    cancelTournamentFailed: string;
    startTournamentFailed: string;
    restartMatchFailed: string;
    joinMatchFailed: string;
    spectateFailed: string;
    updateFailed: string;
    sendFailed: string;
    kickFailed: string;
    profileUnavailable: string;
    noActiveRoom: string;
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
    save: 'Enregistrer',
    saving: 'Enregistrement…',
    loading: 'Chargement…',
    offlineBanner: 'Hors ligne — connexion requise pour jouer en réseau.',
    maintenanceNotice: 'Maintenance serveur en cours, reconnexion automatique…',
    guest: 'Invité',
    you: 'Vous',
    youParens: '(vous)',
    home: 'Accueil',
    refresh: 'Actualiser',
    open: 'Ouvrir',
    claimed: 'Pris ✓',
    done: 'Fait',
    max: 'Max',
    equipped: 'Équipé',
    equip: 'Équiper',
    applying: 'Application…',
    daysShort: 'j',
    coinsShort: 'p',
    shardsShort: 'é',
    piecesWord: 'pièces',
    shardsWord: 'Éclats',
    levelShort: 'Niv.',
    levelWord: 'Niveau',
    closePanelAria: 'Fermer le panneau',
    connectingServer: 'Connexion au serveur en cours…',
    disconnectedGuestNotice: 'Déconnecté. Session invitée active.',
  },
  suits: {
    heart: 'Cœur',
    diamond: 'Carreau',
    club: 'Trèfle',
    spade: 'Pique',
  },
  winReasons: {
    last_trick: 'Dernier pli',
    dump_all: 'Tout déposer (≤ 21)',
    triple_7: 'Triple 7',
  },
  botDifficulty: {
    easy: 'Facile',
    normal: 'Normal',
    hard: 'Difficile',
  },
  ranks: {
    bois: 'Bois',
    bronze: 'Bronze',
    argent: 'Argent',
    or: 'Or',
    prestige: 'Prestige',
    noLoss: 'aucune perte',
  },
  nav: {
    mainNavAria: 'Navigation principale',
    shop: 'Boutique',
    profile: 'Profil',
    play: 'Jouer',
    leaderboard: 'Classement',
    tournaments: 'Tournois',
    openTables: 'Tables ouvertes',
    viewProgressAria: 'Voir ma progression',
    shardsShopAria: 'Éclats — ouvrir la boutique',
    coinsShopAria: 'Pièces — ouvrir la boutique',
    friends: 'Amis',
    rules: 'Règles du jeu',
    settings: 'Réglages',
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
    rejoining: 'Reprise en cours…',
    searching: 'Recherche…',
    playerNamePlaceholder: 'Votre pseudo (ex. KoraKing)',
    quickMatch: 'Partie rapide',
    playVsBots: 'Solo contre IA',
    createRoom: 'Créer une table',
    joinRoom: 'Rejoindre avec un code',
    tutorialBtn: 'Tutoriel',
    tutorialTitle: 'Lancer le match guidé (1 min)',
    legalMentions: 'Mentions légales',
    legalPrivacy: 'Confidentialité (RGPD)',
    legalCgu: 'Conditions d’utilisation',
    editProfileAria: 'Modifier mon profil',
    rankLabel: 'Rang',
    winPctShort: 'vict.',
    tournamentsSub: 'Tableaux & saison',
    giftTitle: 'Cadeau',
    giftOpen: 'Ouvrir',
    giftClaimed: 'Pris ✓',
    topPlayers: 'Top joueurs',
    mysteryPacksTitle: 'Paquets Mystères',
    mysteryPacksSub: 'Victoires du jour & cosmétiques',
    questsShort: 'Quêtes 3/3',
    openPacksCount: 'Ouvrir',
    soloAiTitle: 'Solo IA',
    soloAiSub: '1 à 3 robots',
    tablesTitle: 'Tables',
    tablesSub: 'Salons ouverts',
    createTitle: 'Créer',
    createSub: 'Privée / publique',
    codeTitle: 'Code',
    codeSub: 'Rejoindre un ami',
    botLabel: 'robot',
    botsLabel: 'robots',
    singleRound: '1 manche',
    bestOf3: 'Best-of-3',
    creating: 'Création…',
    launchPlayers: 'Lancer à',
    privateLabel: 'Privé',
    publicLabel: 'Public',
    createTableBtn: 'Créer la table',
    connecting: 'Connexion…',
    joinBtn: 'Rejoindre',
    nicknameAria: 'Pseudo',
    saveTrophiesTitle: 'Sauvegarde tes trophées',
    saveTrophiesSub: 'Google ou e-mail pour synchroniser',
    signInBtn: 'Connexion',
    connectedAccount: 'Compte connecté',
    signOutShort: 'Déco.',
    legalFooterNote: 'Aucun traceur publicitaire · Stockage technique minimal',
    tutorialAskTitle: 'Voulez-vous voir le match tutoriel ?',
    tutorialAskSub: 'Facultatif · environ 1 minute',
    tutorialAskBody:
      'Si vous ne connaissez pas encore La Mappe, ce match guidé vous montre comment jouer directement sur la table sans avoir à lire les règles.',
    tutorialAskYes: 'Oui, voir le tutoriel',
    tutorialAskNo: 'Non merci, jouer directement',
    authModalTitle: 'Sauvegarder ou restaurer mon compte',
    authModalBody:
      'Connectez-vous avec Google ou par e-mail pour retrouver vos trophées et cosmétiques partout.',
  },
  dailyQuests: {
    title: 'Missions du jour et séries',
    compactTitle: 'Missions du jour',
    firstWinDone: '1re victoire validée',
    firstWinBonus: '1re victoire · +30 XP',
    currentStreak: 'Série actuelle',
    bestStreak: 'Record série',
    koraMoves: 'Coups Kora',
    emptyPrompt: 'Joue une partie pour activer tes missions quotidiennes.',
    done: 'Fait',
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
    triple7: 'Triple 7',
    dumpAll: 'Tout déposer',
    winrate: 'Réussite',
    offlineReconnecting: 'Hors ligne — reconnexion en cours…',
    choosePhotoAria: 'Choisir une photo de profil',
    photoBtn: 'Photo',
    addPhotoBtn: 'Ajouter photo',
    removePhotoAria: 'Retirer la photo',
    photoUpdated: 'Photo de profil mise à jour. Elle apparaîtra dans vos matchs.',
    photoRemoved: 'Photo de profil retirée.',
    photoError: 'Impossible de charger cette photo.',
    nameUpdated: 'Pseudo mis à jour.',
    hideLadder: 'Masquer barème',
    showLadder: 'Barème',
    sectionsAria: 'Sections du profil',
    tabOverview: 'Aperçu',
    tabCosmetics: 'Personnalisation',
    tabHistory: 'Historique',
    tabFriends: 'Amis',
    streakTitle: 'Série de jeu active & Fidélité',
    streakDaysSuffix: 'consec.',
    activeDaysSuffix: 'actifs au total',
    dailyGiftBtn: 'Cadeau du jour',
    dailyGiftDoneBtn: 'Cadeau du jour ✓',
    newNamePlaceholder: 'Nouveau pseudo',
    customizationTitle: 'Personnalisation',
    goldCoinsLabel: 'pièces d’or',
    cosmeticTabs: {
      name_styles: 'Pseudo',
      player_titles: 'Titres',
      avatar_frames: 'Cadres',
      battle_cards: 'Carte',
      trick_fx: 'Effets',
      card_backs: 'Dos',
      table_themes: 'Décors',
      skins: 'Apparence',
    },
    battleCardPreview: 'Aperçu avant match',
    bannerLabel: 'Bannière',
    featuredStatLabel: 'Statistique mise en avant',
    testEffectBtn: 'Tester l’effet',
    randomThemeTitle: 'Tirage au sort',
    randomThemeSub: 'Alterne automatiquement à chaque partie.',
    recentHistoryHint: 'Touchez un joueur pour voir son profil ou son #ID',
    friendsHint: 'Gestion des amis disponible depuis le bouton Amis en haut de l’accueil.',
    deleteModalTitle: 'Supprimer mon compte et mes données ?',
    deleteModalBody:
      'Cette action est définitive. Votre pseudo, vos statistiques, vos trophées, votre niveau XP, vos cosmétiques et vos identifiants de connexion seront supprimés de la base de données et de cet appareil.',
    deletingBtn: 'Suppression…',
    deleteConfirmBtn: 'Supprimer définitivement',
    connectedPrefix: 'Connecté',
    registeredAccountPrefix: 'Compte enregistré',
    guestSessionLabel: 'Session invitée sur cet appareil',
    streakDaySingular: 'jour consécutif',
    streakDayPlural: 'jours consécutifs',
    activeDaySingular: 'jour actif au total',
    activeDayPlural: 'jours actifs au total',
  },
  shop: {
    title: 'Boutique & Paquets',
    packsTitle: 'Paquets Mystères',
    openPackBtn: 'Ouvrir un paquet',
    buyStandardBtn: 'Paquet Standard',
    buyEpicBtn: 'Paquet Épique+',
    tabSkins: 'Skins',
    tabPacks: 'Paquets & Forge',
    tabGuide: 'Infos & Gains',
    weeklyDeal: 'Offre de la semaine',
    filterAria: 'Filtrer les skins',
    filterAll: 'Tous',
    filterForSale: 'À débloquer',
    filterAffordable: 'Abordables',
    filterOwned: 'Possédés',
    loadingCatalog: 'Chargement du catalogue de skins…',
    noSkinsMatch: 'Aucun skin ne correspond à ce filtre pour le moment.',
    noSkinsAffordableHint:
      'Remportez des parties, ouvrez votre cadeau quotidien ou des Paquets Mystères pour accumuler pièces et Éclats.',
    noSkinsDefaultHint: 'Consultez l’onglet Tous pour parcourir la collection complète.',
    showAllSkins: 'Afficher tous les skins',
    collectionBadge: 'Collection',
    unlockedBadge: 'Débloqué',
    obtainedInShop: 'Obtenu en boutique, forge ou paquet',
    includedFromStart: 'Inclus dès le départ',
    buying: 'Achat…',
    forging: 'Forge…',
    forgeAction: 'Forger',
    packsOddsHint:
      '4 taps par palier (réinitialisés à chaque montée) · Rare 50% · Super Rare 28% · Épique 15% · Mythique 5% · Légendaire 2%',
    openMyPacks: 'Ouvrir mes paquets',
    noPendingPacks: 'Aucun paquet en attente',
    standardPackDesc: 'De Rare à Légendaire · Contient pièces, XP, Éclats et skins/cosmétiques.',
    dailyLimitLabel: 'Limite quotidienne',
    soldOutToday: 'Épuisé aujourd’hui',
    epicPackDesc: 'Épique minimum garanti · Hautes chances de skins complets et d’Éclats.',
    weeklyOfferLabel: 'Offre hebdomadaire',
    soldOutWeek: 'Épuisé cette semaine',
    buyAction: 'Acheter',
    forgeTitle: 'Forge aux Éclats',
    forgeBodyPrefix: 'Vos Éclats',
    forgeBodySuffix:
      'proviennent des Paquets Mystères, des doublons convertis et du Cadeau quotidien. Utilisez-les depuis l’onglet Skins pour forger n’importe quel skin verrouillé.',
    viewForgeableBtn: 'Voir les skins forgeables',
    earnCoinsTitle: 'Gagner des pièces',
    earnOnlineWin: 'Victoire en ligne',
    earnDumpAll: 'Victoire par Tout déposer',
    earnSpecialBonus: 'Triple 7 / Kora / Rafale / Carnage',
    earnSoloWin: 'Victoire solo face aux robots',
    dailyPacksTitle: 'Cadeau quotidien & Paquets',
    dailyPackBullet1:
      '• Cadeau quotidien gratuit chaque jour : pièces (≤ 100), Éclats (≤ 50) ou paquets sans répétition directe.',
    dailyPackBullet2: '• Méga Paquet garanti tous les 7 jours de cadeaux quotidiens.',
    dailyPackBullet3:
      '• Paquets du jour en jouant : 1re, 3e et 6e victoires + 3/3 défis quotidiens.',
    streakSkinsTitle: 'Skins exclusifs de série active',
    streakSkinsIntro:
      'Disputez au moins une partie par jour pour débloquer les apparences de fidélité :',
    streakSkin3: 'Aurore Boréale (3 jours)',
    streakSkin7: 'Cosmos Doré (7 jours)',
    streakSkin14: 'Phénix Impérial (14 jours)',
    tiers: {
      classique: 'Classique',
      epique: 'Épique',
      prestige: 'Prestige',
      exclusif: 'Exclusif',
    },
    tierLabels: {
      t1: 'Palier I',
      t2: 'Palier II',
      t3: 'Palier III',
    },
    coinsBalanceAria: 'Solde en pièces d’or :',
    shardsBalanceAria: 'Solde en Éclats :',
    sectionsAria: 'Sections de la boutique',
    skinForgedPrefix: 'Skin «',
    skinForgedSuffix: '» forgé avec vos Éclats !',
    skinBoughtPrefix: 'Skin «',
    skinBoughtSuffix: '» acheté ! Vous pouvez maintenant l’équiper.',
    skinOpErr: 'Impossible de finaliser cette opération.',
    packBuyErr: 'Impossible d’acheter ce paquet pour le moment.',
    skinEquippedPrefix: 'Skin «',
    skinEquippedSuffix: '» équipé pour vos prochaines parties.',
    remainingTodaySuffix: 'restant aujourd’hui',
    remainingWeekSuffix: 'restant cette semaine',
    rewardOnlineWinVal: '+20 pièces',
    rewardDumpAllVal: '+5 bonus',
    rewardSpecialVal: '+10 bonus',
    rewardSoloVal: '+5 (5/jour max)',
  },
  leaderboard: {
    title: 'Classement & Saisons',
    refreshAria: 'Actualiser le classement',
    seasonPeak: 'Pic saison',
    tierLabel: 'Palier',
    rankedMatches: 'match(s) classé(s)',
    daysLeft: 'j restants',
    hideTiers: 'Masquer paliers',
    showTiers: 'Voir paliers',
    rewardReady: 'Récompense prête',
    claiming: 'Attribution…',
    claimReward: 'Récupérer la récompense',
    claimError: 'Impossible de récupérer la récompense.',
    tiersHeading: 'Récompenses de fin de mois (selon votre pic de trophées)',
    seasonResetNote:
      'En fin de mois, les trophées au-dessus de 200 subissent un ajustement progressif (55 % conservés) pour relancer chaque saison.',
    seasonBadgesLabel: 'Écussons de saison',
    topPlayersTitle: 'Meilleurs joueurs',
    topPlayersSub: 'Classés par nombre de trophées · touchez un joueur pour voir sa fiche',
    playersCount: 'joueur(s)',
    emptyState:
      'Aucun classement pour l’instant. Jouez une partie en ligne pour apparaître ici.',
    openPacksBtn: 'Ouvrir mes paquets',
    winsPlayedShort: 'V / P',
    standardPack: 'Standard',
    epicPack: 'Épique+',
  },
  tournaments: {
    title: 'Tournois',
    refreshAria: 'Actualiser les tournois',
    organizeTitle: 'Organiser',
    organizeSub: 'Tableaux à élimination ou championnats',
    pseudoLabel: 'Votre pseudo en tournoi',
    pseudoPlaceholder: 'Ex. Simon',
    closeForm: 'Fermer le formulaire',
    createBtn: 'Créer un tournoi',
    nameLabel: 'Nom du tournoi',
    namePlaceholder: 'Ex. Coupe du salon',
    formatLabel: 'Format',
    singleElim: 'Élimination simple',
    roundRobin: 'Championnat',
    singleElimHint: 'Tableau à élimination directe : le gagnant de chaque table avance.',
    roundRobinHint: 'Championnat : plusieurs manches, classement aux points.',
    maxPlayersLabel: 'Joueurs max',
    playersPerTableLabel: 'Joueurs / table',
    creating: 'Création…',
    openRegBtn: 'Ouvrir les inscriptions',
    tabActive: 'Ouverts & en cours',
    tabCompleted: 'Terminés',
    emptyActive: 'Aucun tournoi actif pour le moment.',
    emptyCompleted: 'Aucun tournoi terminé récemment.',
    playersWord: 'joueurs',
    perTable: 'table',
    inProgress: 'en cours',
    champion: 'Champion',
    full: 'Complet',
    join: 'Rejoindre',
    view: 'Voir',
  },
  game: {
    turn: 'Tour',
    suit: 'Couleur',
    bank: 'Banque',
    bankAria: 'Banque',
    spectatorsTitle: 'spectateur(s)',
    spectatorsShort: 'spect.',
    bo3Title: 'Série en 2 manches gagnantes (Best-of-3)',
    blitzTitle: 'Cadence rapide : 15 secondes par tour',
    blitzLabel: '15s Blitz',
    relaxedTitle: 'Cadence détendue : 60 secondes par tour',
    relaxedLabel: '60s Détente',
    pureTricksTitle: 'Tout déposer et Triple 7 désactivés',
    pureTricksLabel: 'Plis purs',
    trickLogAria: 'Journal des plis',
    rulesAria: 'Les règles',
    settingsAria: 'Réglages',
    leave: 'Quitter',
    leaveTutorial: 'Quitter le tutoriel',
    tutorialGuideAria: 'Guide du tutoriel',
    spectatorBanner: 'Mode spectateur — Vous observez cette table en direct',
    closeAlertAria: 'Fermer l’alerte',
    reconnecting: 'reconnexion',
    forfeitOnExpire: 'Forfait à l’expiration.',
    leaderOpening: 'ouvre le pli…',
    preparingTurn: 'Préparation du tour…',
    spectatorFooter: 'Vous observez cette table en direct',
    leaveSpectator: 'Quitter l’observation',
    yourHand: 'Votre main',
    toLead: 'À vous de mener',
    toFollow: 'À vous de suivre',
    waitingOthers: 'En attente des autres…',
    eliminated: 'Vous êtes éliminé',
    waitingTurn: 'En attente de votre tour…',
    declareTriple7: 'Annoncer Triple 7',
    dumpAll: 'Tout déposer',
    playCard: 'Jouer la carte',
    playCardAria: 'Jouer le',
    shortcuts: '←/→ Choisir · Entrée Jouer · D Tout déposer · L Journal',
    confirmLeaveTitle: 'Quitter la partie en cours ?',
    confirmLeaveBody:
      'Vos cartes seront défaussées et vous quitterez immédiatement la table.',
    stay: 'Rester',
    connLostTitle: 'Connexion perdue',
    connLostBody:
      'Reconnexion automatique en cours. Votre main et votre place vous attendent.',
    graceLeft: 's avant forfait',
    graceChecking: 'Délai dépassé — vérification…',
    tutorialDoneTitle: 'Vous savez jouer !',
    tutorialDoneIntro: 'Vous venez de gagner votre premier match sur La Mappe avec un Kora.',
    tutorialBullet1:
      'Suivre ou dormir : jouez la couleur demandée si vous l’avez, sinon défaussez une carte faible.',
    tutorialBullet2:
      'Dernier pli & Kora : gagner le 5e pli remporte la partie ; le gagner avec un 3 déclenche un Kora.',
    tutorialBullet3:
      'Victoires rapides : annoncez Tout déposer (somme ≤ 21) avant de mener, ou gagnez d’office avec un Triple 7.',
    playVsBotsBtn: 'Jouer contre les robots',
    replayTutorialBtn: 'Revoir le tutoriel',
    backHomeBtn: 'Retour à l’accueil',
    bo3Badge: 'Best-of-3 · Premier à 2 manches',
    roundFinished: 'terminée',
    roundWonBy: 'Manche remportée par',
    seriesScore: 'Score de la série',
    target2Wins: 'Objectif : 2 victoires',
    rewardsAtSeriesEnd:
      'Les récompenses finales (pièces, trophées, paquets) seront attribuées à la fin de la série.',
    readyNextRound: 'Prêt pour la manche',
    startNextRound: 'Lancer la manche',
    waitingHostRound: 'En attente de l’hôte pour lancer la manche',
    reviewTricks: 'Revoir les plis',
    leaveSeries: 'Quitter la série',
    seriesWon: 'Série remportée !',
    youWon: 'Vous gagnez !',
    seriesFinished: 'Série terminée',
    matchFinished: 'Partie terminée',
    seriesWinnerIs: 'Vainqueur de la série :',
    victoryOf: 'Victoire de',
    trophies: 'Trophées',
    trophyBreakdown: 'de barème et de coup spécial',
    rankUp: 'Nouveau rang :',
    rankDown: 'Rang perdu :',
    trainingNoTrophies: 'Partie d’entraînement : aucun trophée en jeu.',
    leveledUp: 'Niveau supérieur atteint :',
    unlockedLabel: 'Débloqué',
    coinsEarned: 'Pièces d’or gagnées',
    totalCoinsSuffix: 'au total',
    packsEarned: 'Paquet(s) Mystère(s) gagné(s)',
    packsReadySuffix: 'prêt(s)',
    bo3Summary: 'Bilan Best-of-3',
    coachTip: 'Conseil du coach',
    nextMatch: 'Match suivant',
    backToTournament: 'Retour au tournoi',
    readyRematch: 'Prêt pour la revanche',
    playAgain: 'Rejouer',
    waitingHostRematch: 'En attente de l’hôte (ou vote unanime)…',
    leaveRoom: 'Quitter le salon',
    botTag: 'IA',
    offline: 'Hors ligne',
    cardsSingular: 'carte',
    cardsPlural: 'cartes',
    viewProfileAria: 'Voir le profil de',
    moodThinking: 'réfléchit',
    moodWinner: 'remporte le pli',
    stateLeader: 'meneur',
    stateEliminated: 'éliminé',
    stateOffline: 'hors ligne',
    statePlayed: 'a joué',
  },
  trickLog: {
    title: 'Journal des plis',
    playedCount: 'pli(s) joué(s)',
    emptyTitle: 'Le journal est vierge',
    emptyBody: 'Chaque pli résolu viendra s’inscrire ici, avec les cartes de tout le monde.',
    leftPlayer: 'Joueur parti',
    leaderTitle: 'A mené le pli',
    slept: 'dort',
    sleptTitle: 'N’a pas suivi la couleur demandée',
    wonTrickTitle: 'Remporte le pli',
    wonBy: 'Remporté par',
    withCard: 'avec le',
    ofSuit: 'de',
  },
  rules: {
    title: 'Les règles',
    subtitle: 'Tout tient en une page',
    intro:
      'Un pli, une couleur demandée, la plus forte l’emporte. Celui qui remporte le dernier pli remporte la partie — sauf si quelqu’un a gagné avant.',
    tutorialPrompt:
      'Pas envie de tout lire ? Apprenez directement sur la table avec un match guidé en 1 minute.',
    tutorialCta: 'Lancer le match tutoriel →',
    deckTitle: 'Le paquet',
    deckP1a: '28 cartes : quatre couleurs —',
    deckP1b: '— et sept rangs, du 3 au 9.',
    deckP1c: 'Ni figure, ni as, ni atout.',
    deckP2: 'De 2 à 4 joueurs. Chacun reçoit 5 cartes. Le reste du paquet dort.',
    winsTitle: 'Les trois façons de gagner',
    win1Title: 'Tout déposer',
    win1Body:
      'Avant de mener, avec vos 5 cartes encore en main, appuyez sur « Tout déposer ». Si la somme est ≤ 21, vous gagnez immédiatement. Au-delà, vous êtes éliminé.',
    win2Title: 'Triple 7',
    win2Body:
      'Avec trois 7 en main, appuyez sur « Annoncer Triple 7 » avant de jouer : rien n’est automatique.',
    win3Title: 'Dernier pli',
    win3Body: 'Quand toutes les mains sont vides, le gagnant du 5e et dernier pli l’emporte.',
    trickTitle: 'Le déroulement d’un pli',
    trickP1: 'Le meneur pose une carte de son choix : sa couleur devient la couleur demandée.',
    trickP2:
      'Les autres doivent suivre s’ils le peuvent — jamais obligé de monter. Sinon, ils posent n’importe quelle carte (« dorment ») et ne peuvent pas gagner le pli.',
    trickP3: 'La plus haute carte de la couleur demandée remporte le pli et mène le suivant.',
    trickP4: 'Les cartes jouées vont à la Banque et ne reviennent plus en jeu.',
    specialsTitle: 'Les coups spéciaux',
    specialsP1:
      'Un 3 est la carte la plus faible. La mener et remporter quand même le pli est un coup d’éclat.',
    specialsP2: 'Ces séries doivent se terminer sur le tout dernier pli (5e tour).',
    koraSub: '· 1 pénalité',
    koraBody: 'Un 3 imbattu au 5e tour. +5 pour l’auteur, −5 pour la cible.',
    rafaleSub: '· 2 pénalités',
    rafaleBody: 'Deux 3 imbattus d’affilée (4e et 5e tours). +12 pour l’auteur, −10 pour la cible.',
    carnageSub: '· 3 pénalités',
    carnageBody:
      'Trois 3 imbattus d’affilée (3e, 4e et 5e tours). +25 pour l’auteur, −20 pour la cible.',
    specialsNote: 'Un Tout déposer ou un Triple 7 n’accorde aucun coup spécial.',
    trophiesTitle: 'Trophées et rangs',
    trophiesP1:
      'Une victoire rapporte +10 trophées. Une défaite coûte selon votre rang — rien au rang Bois.',
    trophiesP2:
      'Bois (0–249) 0 · Bronze (250–499) −2 · Argent (500–749) −4 · Or (750–999) −6 · Prestige (1000+) −8 à −10.',
    trophiesP3: 'Votre total ne descend jamais sous zéro.',
    timerTitle: 'Le chrono',
    timerP1: 'Un chrono de 40 secondes démarre pour les réponses après l’ouverture du pli.',
    timerP2: 'S’il expire, le serveur joue automatiquement la carte valide la plus faible.',
    timerP3: 'Le pli se résout dès que tout le monde a répondu.',
    reconnectTitle: 'Si la connexion lâche',
    reconnectP1:
      'Vous disposez de 40 secondes pour revenir : votre main et votre place vous attendent.',
    reconnectP2: 'La reconnexion est automatique dès votre retour sur le jeu.',
    reconnectP3: 'Passé ce délai, la partie est perdue par forfait.',
    tableTitle: 'À la table',
    tableBullets: [
      'La couleur demandée et le numéro du tour sont affichés en permanence en haut.',
      'Une carte grisée dans votre main est injouable pour ce pli.',
      'Glissez une carte vers le centre pour la jouer, ou touchez-la deux fois.',
      'Le compteur « Banque » indique les cartes déjà sorties du jeu.',
      'Le journal des plis retrace toute la partie, carte par carte.',
    ],
  },
  tutorial: {
    introStep: 'Introduction',
    introTitle: 'Les 3 façons de gagner',
    introBody:
      'Chacun reçoit 5 cartes (du 3 au 9). Gagnez au 5e et dernier pli — ou tout de suite avec un Triple 7 ou un Tout déposer (somme ≤ 21).',
    introCta: 'Commencer le 1er pli →',
    stepPrefix: 'Pli',
    koraTitle: 'Kora et victoire !',
    koraBody: 'Votre 3 de Trèfle est resté imbattu au dernier pli.',
    resolvingTitle: 'Révélation du pli…',
    resolvingBody:
      'Toutes les cartes sont retournées : la plus haute dans la couleur demandée l’emporte.',
    opponentsTitle: 'Les adversaires jouent…',
    opponentsBody: 'Observez la couleur demandée affichée en haut de la table.',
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
      hostingValue:
        'Render Services Inc. (525 Brannan Street, San Francisco, CA 94107, États-Unis — render.com).',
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
  pwa: {
    installApp: 'Installer l’app',
    installAppAria: 'Installer La Mappe en application ou raccourci',
    subtitle: 'Lancez La Mappe en plein écran depuis votre écran d’accueil ou bureau.',
    embeddedHint:
      'Aperçu intégré détecté : ouvrez ce lien directement dans Chrome ou Safari pour créer le raccourci.',
    copyLink: 'Copier le lien',
    linkCopied: 'Lien copié',
    gotIt: 'Compris',
    platformTitles: {
      ios: 'Installer sur iPhone / iPad',
      android: 'Ajouter à l’écran d’accueil',
      desktop: 'Installer le raccourci La Mappe',
    },
    iosSteps: [
      'Touchez Partager dans la barre Safari.',
      'Choisissez « Sur l’écran d’accueil ».',
      'Validez avec « Ajouter » en haut à droite.',
    ],
    androidSteps: [
      'Ouvrez le menu ⋮ en haut à droite du navigateur.',
      'Touchez « Installer l’application » ou « Ajouter à l’écran d’accueil ».',
      'Confirmez pour placer l’icône La Mappe sur votre téléphone.',
    ],
    desktopSteps: [
      'Cliquez sur l’icône d’installation à droite de la barre d’adresse (Chrome / Edge).',
      'Ou ouvrez le menu → « Installer La Mappe » (Safari Mac : Fichier → Ajouter au Dock).',
      'Le raccourci ouvrira La Mappe dans sa propre fenêtre.',
    ],
  },
  streakSkins: {
    aurora: 'Aurore Boréale',
    cosmos: 'Cosmos Doré',
    phoenix: 'Phénix Impérial',
  },
  quests: {
    play_games: {
      title: 'Habitué du tapis',
      description: 'Terminer 3 parties multijoueur',
    },
    win_games: {
      title: 'Main gagnante',
      description: 'Remporter 2 parties multijoueur',
    },
    win_with_3: {
      title: 'Coup du 3',
      description: 'Réussir un Kora, Rafale ou Carnage',
    },
    dump_all_win: {
      title: 'Pari ≤ 21',
      description: 'Gagner en déposant toute sa main',
    },
    win_streak_2: {
      title: 'Double enchaîné',
      description: 'Enchaîner 2 victoires d’affilée',
    },
  },
  app: {
    pressAgainToExit: 'Appuyez encore pour quitter La Mappe',
    inviteToTable: 'vous invite à sa table',
    ignore: 'Ignorer',
    join: 'Rejoindre',
    firstWinDay: 'Bonus 1re victoire du jour !',
    dailyQuestCompleted: 'Défi quotidien accompli !',
    trophiesWord: 'trophées',
  },
  auth: {
    googleSuccess: 'Compte Google connecté. Votre progression est synchronisée.',
    googleError: 'Connexion Google impossible.',
    passwordMin6: 'Le mot de passe doit contenir au moins 6 caractères.',
    emailRegistered: 'Compte créé et connecté. Votre progression est sauvegardée.',
    emailSignedIn: 'Compte connecté sur cet appareil.',
    emailError: 'Connexion par e-mail impossible.',
    enterEmailFirst: 'Saisissez d’abord votre adresse e-mail ci-dessus.',
    resetSentPrefix: 'Un e-mail de réinitialisation a été envoyé à',
    resetError: 'Envoi impossible.',
    legacyRegistered: 'Identifiant enregistré sur ce compte.',
    legacyRestored: 'Compte restauré sur cet appareil.',
    googleConnecting: 'Connexion avec Google…',
    googleContinue: 'Continuer avec Google',
    orByEmail: 'ou par e-mail',
    loginTab: 'Connexion',
    registerTab: 'Créer un compte',
    emailLabel: 'Adresse e-mail',
    emailPlaceholder: 'vous@exemple.com',
    passwordLabel: 'Mot de passe',
    passwordRegPlaceholder: '6 caractères minimum',
    passwordLoginPlaceholder: 'Votre mot de passe',
    sending: 'Envoi…',
    forgotPassword: 'Mot de passe oublié ?',
    pleaseWait: 'Patientez…',
    createWithEmail: 'Créer avec cet e-mail',
    signIn: 'Se connecter',
    hideLegacy: 'Masquer l’identifiant classique',
    showLegacy: 'Connexion par identifiant classique (@pseudo)',
    claimLegacyTab: 'Créer @pseudo',
    usernamePlaceholder: 'Identifiant (3 à 20 caractères)',
    legacyPassRegPlaceholder: 'Mot de passe (8 car. min.)',
    legacyPassPlaceholder: 'Mot de passe',
    saveUsernameBtn: 'Enregistrer cet identifiant',
    legacyLoginBtn: 'Connexion classique',
  },
  dailyGift: {
    title: 'Cadeau quotidien',
    cycleSubtitlePrefix: 'Cycle 7 jours · Jour',
    dayWord: 'Jour',
    megaPackOnDay: 'Méga Paquet au jour',
    megaProgressLabel: 'Progression Méga Paquet',
    streakLabel: 'Série :',
    megaTooltip: 'Méga Paquet tous les 7 jours',
    rulesSummary:
      'Récompenses variées sans répétition : pièces (≤ 100), Éclats (≤ 50), paquets et Méga Paquet garanti chaque 7e jour.',
    megaRewardLabel: 'Méga récompense · Jour',
    claimedTodayLabel: 'Cadeau du jour récupéré',
    epicPlusPack: 'Paquet Épique+',
    standardPack: 'Paquet Standard',
    openPackNow: 'Ouvrir mon paquet maintenant',
    megaReadyPrompt: 'Méga Palier du 7e jour prêt : un Paquet Mystère vous attend !',
    normalReadyPrompt: 'Votre coffre quotidien est prêt à être ouvert.',
    opening: 'Ouverture…',
    openGiftBtn: 'Ouvrir le cadeau du jour',
    alreadyClaimed: 'Cadeau déjà récupéré aujourd’hui',
    comeBackTomorrow: 'Revenez demain (00h00 UTC) pour le prochain cadeau du cycle.',
    activeStreakTitle: 'Série de jeu active',
    streakSummaryConsec: 'j suite',
    streakSummaryActive: 'j actifs',
    daysWord: 'jours',
    streakHint: 'Disputez au moins 1 partie par jour pour débloquer ces skins exclusifs de fidélité.',
    recentGiftsTitle: 'Derniers cadeaux reçus',
    claimError: 'Impossible d’ouvrir votre cadeau quotidien.',
  },
  mysteryPack: {
    title: 'Paquets Mystères',
    openingProgress: 'Ouverture en cours',
    pendingSuffix: 'en attente',
    packSingular: 'paquet',
    packPlural: 'paquets',
    openingDone: 'Ouverture terminée',
    noPending: 'Aucun paquet en attente',
    tapLastLegendary: 'Dernier tap : ouvrir la récompense Légendaire !',
    tapLastTier: 'Dernier tap de ce palier !',
    tapUpgraded: 'Palier supérieur ! Compteur remis à 4 taps',
    tapPrompt: 'Tapez sur le paquet !',
    preparing: 'Préparation du paquet…',
    openPack: 'Ouvrir le paquet',
    emptyTitle: 'Vous n’avez aucun paquet à ouvrir pour l’instant.',
    emptyBody:
      'Gagnez des paquets sur votre 1re, 3e et 6e victoire en ligne du jour, en complétant vos 3 défis quotidiens ou dans la boutique.',
    goToShop: 'Aller à la boutique',
    tapsCounter: 'taps sur ce palier ·',
    remainingSingular: 'restant',
    remainingPlural: 'restants',
    upgradedBadge: 'Amélioration ! Compteur réinitialisé',
    revealAll: 'Tout révéler',
    packLabel: 'Paquet',
    newSkin: 'Nouveau skin débloqué',
    newCosmetic: 'Nouveau cosmétique débloqué',
    equippedOnDeck: 'Équipé sur votre jeu',
    equipSkin: 'Équiper ce skin',
    duplicateConverted: 'Doublon converti automatiquement :',
    coinsLabel: 'Pièces d’or',
    shardsLabel: 'Éclats',
    xpLabel: 'Expérience',
    openNext: 'Ouvrir le suivant',
    awesome: 'Super !',
    openError: 'Impossible d’ouvrir ce paquet pour le moment.',
    epicPlusGuaranteed: 'Rareté Épique garantie dès le départ · 4 taps par palier jusqu’à Légendaire.',
    standardGuaranteed: '4 taps par palier : chaque amélioration de rareté réinitialise le compteur à 4.',
    rarities: {
      rare: 'Rare',
      super_rare: 'Super Rare',
      epic: 'Épique',
      mythic: 'Mythique',
      legendary: 'Légendaire',
    },
    sources: {
      daily_win_1: '1re victoire du jour',
      daily_win_3: '3e victoire du jour',
      daily_win_6: '6e victoire du jour',
      daily_quests: 'Bonus 3/3 défis quotidiens',
      daily_gift: 'Cadeau quotidien',
      shop: 'Achat en boutique',
      season_reward: 'Récompense de saison',
    },
    kinds: {
      standard: 'Paquet Mystère Standard',
      epic_plus: 'Paquet Mystère Épique+',
    },
  },
  friends: {
    title: 'Amis',
    friendSingular: 'ami',
    friendPlural: 'amis',
    requestsSuffix: 'demande(s)',
    refreshAria: 'Actualiser la liste d’amis',
    requestSent: 'Demande d’ami envoyée.',
    requestSentTo: 'Demande envoyée à',
    addError: 'Impossible d’ajouter ce joueur.',
    inviteSentTo: 'Invitation envoyée à',
    inviteError: 'Invitation impossible.',
    yourIdLabel: 'Votre ID joueur :',
    searchModeAria: 'Mode de recherche d’ami',
    byNameTab: 'Par pseudo',
    byTagTab: 'Par identifiant (#ID)',
    namePlaceholder: 'Pseudo du joueur (ex. Syntax Blade)',
    tagPlaceholder: 'Identifiant seul (ex. #K7M4P9 ou K7M4P9)',
    addBtn: 'Ajouter',
    nameSearchHint: 'Recherchez directement par pseudo sans connaître son identifiant.',
    tagSearchHint:
      'Saisissez uniquement l’identifiant (avec ou sans #), utile si le pseudo est difficile à écrire.',
    searching: 'Recherche en cours…',
    foundPlayers: 'Joueurs trouvés',
    noPlayerFound: 'Aucun joueur trouvé',
    alreadyFriend: 'Déjà ami',
    pending: 'En attente',
    accept: 'Accepter',
    decline: 'Refuser',
    incomingTitle: 'Demandes reçues',
    trophiesWord: 'trophées',
    yourFriendsTitle: 'Vos amis',
    noFriendsHint: 'Aucun ami pour l’instant. Ajoutez un joueur par son pseudo, son #ID ou depuis un match.',
    inGame: 'En partie',
    inLobby: 'En salon',
    online: 'En ligne',
    offline: 'Hors ligne',
    offlinePendingSync: 'Hors ligne · Synchronisation en attente',
    inviteBtn: 'Inviter',
    spectateBtn: 'Observer',
    removeAria: 'Retirer',
    outgoingTitle: 'En attente',
  },
  publicProfile: {
    title: 'Fiche joueur',
    loading: 'Chargement du profil…',
    copyIdTitle: 'Copier l’ID joueur',
    copied: 'Copié',
    games: 'Parties',
    wins: 'Victoires',
    winRate: 'Réussite',
    bestStreak: 'Meilleure série',
    inviteSent: 'Invitation envoyée',
    addFriend: 'Ajouter en ami',
    acceptInvite: 'Accepter l’invitation',
    removeFriend: 'Amis (retirer)',
    reportBtn: 'Signaler',
    reportReasonLabel: 'Motif du signalement',
    sendReportBtn: 'Envoyer',
    reportSent: 'Signalement transmis à la modération.',
    reportError: 'Impossible d’envoyer le signalement.',
    actionError: 'Action impossible.',
    acceptedNotice: 'Demande acceptée !',
    removedNotice: 'Retiré de la liste d’amis.',
    recentMatches: 'Dernières parties',
    emptyMatches: 'Aucune partie publique enregistrée.',
    reportReasons: [
      'Anti-jeu ou abandon volontaire',
      'Pseudo ou photo inapproprié',
      'Comportement suspect / triche',
    ],
  },
  matchHistory: {
    emptyDefault: 'Aucune partie terminée récemment.',
    win: 'Victoire',
    loss: 'Défaite',
    vs: 'vs',
    roomPrefix: 'Salon',
    inspectTooltip: 'Voir le profil et l’identifiant du joueur',
  },
  skinGallery: {
    ownedSummary: 'Vos skins acquis',
    getMoreInShop: 'Obtenir plus de skins en Boutique',
    cacheReady: 'Cache prêt',
    preloadBtn: 'Précharger',
    offlineTitle: 'Téléchargement hors ligne des skins',
    cachingProgress: 'Mise en cache des textures…',
    offlineCompletePrefix: 'Les',
    offlineCompleteMid: 'packs',
    offlineCompleteSuffix: 'cartes et plateaux) sont stockés localement.',
    offlinePreloadPrefix: 'Préchargez les',
    offlinePreloadMid: 'packs',
    offlinePreloadSuffix: 'en cache) pour supprimer tout délai.',
    allDownloaded: 'Tous les skins téléchargés',
    downloadAll: 'Télécharger tous les skins',
    unlockHint: 'Débloquez les skins en jouant ou achetez-les en boutique',
    openShop: 'Ouvrir la boutique',
    filterAll: 'Tous',
    filterUnlocked: 'Débloqués',
    filterLocked: 'À débloquer',
    tierMythic: 'Mythique',
    tierLegendary: 'Légendaire',
    shopPacksForge: 'Boutique · Paquets · Forge',
    youParen: 'vous :',
    purchased: 'Acheté',
  },
  tableBrowser: {
    title: 'Tables ouvertes',
    refreshAria: 'Actualiser les tables',
    joinFreeTitle: 'Entrer sur une table libre',
    readyDesc: 'Vous rejoignez aléatoirement une table publique, ou une nouvelle s’ouvre.',
    needNameDesc: 'Saisissez d’abord un pseudo sur l’accueil.',
    randomTableBtn: 'Table au hasard',
    availableSingular: 'table disponible',
    availablePlural: 'tables disponibles',
    updatedLabel: 'Actualisé',
    justNow: 'à l’instant',
    secAgoPrefix: 'il y a',
    secAgoSuffix: 's',
    minAgoPrefix: 'il y a',
    minAgoSuffix: 'min',
    noOpenTables: 'Aucune table ouverte',
    noOpenTablesHint: 'Utilisez « Table au hasard » pour ouvrir une table publique immédiatement.',
    emptyTable: 'Table vide',
    startsInPrefix: 'Démarrage dans',
    joinSeatSingular: 'Rejoindre · 1 place',
    joinSeatPlural: 'places',
    themePrefix: 'Décor :',
    themes: {
      'felt-green': 'Feutre vert',
      'felt-burgundy': 'Bordeaux',
      wood: 'Bois ciré',
      midnight: 'Minuit',
      'sable-royal': 'Sable royal',
      emeraude: 'Émeraude',
      ardoise: 'Ardoise',
      'velours-nuit': 'Velours de nuit',
    },
  },
  waitingRoom: {
    publicLabel: 'Salon public · partie rapide',
    privateLabel: 'Salon privé',
    title: 'Salle d’attente',
    playersWord: 'joueurs',
    spectatingNotice: 'Vous observez cette table en mode spectateur.',
    spectatorsConnected: 'Spectateurs connectés à la table',
    spectatorSingular: 'spectateur',
    spectatorPlural: 'spectateurs',
    codeHint: 'Code du salon · toucher pour copier',
    codeCopied: 'Code copié',
    shareTitle: 'La Mappe — Invitation',
    shareTextPrefix: 'Rejoins ma table de La Mappe',
    linkCopied: 'Lien copié',
    shareLinkBtn: 'Partager le lien',
    inviteFriendBtn: 'Inviter un ami',
    autoStartLabel: 'Démarrage automatique',
    waitingStart: 'En attente du lancement de la partie.',
    canStartPrompt: 'Vous pouvez lancer la partie.',
    min2PlayersPrompt: 'Minimum 2 joueurs pour démarrer.',
    waitingHostPrompt: 'En attente du lancement par l’hôte.',
    tableFormatLabel: 'Format de la table',
    singleRound: '1 manche',
    bestOf3: 'Best-of-3',
    variantsLabel: 'Variantes de table',
    turnPaceLabel: 'Cadence du tour',
    winRuleLabel: 'Règle de victoire',
    fullRules: 'Complet',
    pureTricks: 'Plis purs',
    pureTricksNotePrefix: 'Mode Plis purs actif :',
    pureTricksNoteMid: 'Tout déposer',
    pureTricksNoteAnd: 'et',
    pureTricksNoteSuffix: 'sont désactivés pour toute la manche.',
    pace15: '15s Blitz',
    pace40: '40s Standard',
    pace40Short: '40s Std',
    pace60: '60s Détente',
    pace60Short: '60s Dét.',
    playersAroundTable: 'Joueurs autour de la table',
    hostTag: 'Hôte',
    botTag: 'Robot',
    kickBtn: 'Exclure',
    emptySeat: 'Place libre',
    addingBot: 'Ajout du robot…',
    addBotBtn: 'Ajouter un robot',
    botTrainingHint: 'Ajouter un robot passe la table en entraînement (sans trophées ni ELO).',
    quickChatLabel: 'Messages rapides du salon',
    spectatorModeBar: 'Mode spectateur — la partie démarrera bientôt',
    startMatchBtn: 'Lancer la partie',
    min2PlayersBtn: 'Minimum 2 joueurs',
    startingSoon: 'Démarrage imminent…',
    waitingHostShort: 'En attente de l’hôte…',
    chatPresets: {
      pret: 'Je suis prêt !',
      attends: 'J’attends un ami…',
      lance: 'On lance ?',
      revanche: 'On fait une revanche ?',
      bienvenue: 'Bienvenue à la table !',
      'bonne-chance': 'Bonne chance à tous !',
    },
  },
  tournamentRooms: {
    registrationOpen: 'Inscriptions ouvertes',
    perTable: 'joueurs / table',
    registered: 'inscrits',
    host: 'Hôte',
    unregister: 'Se désinscrire',
    startTournament: 'Démarrer le tournoi',
    min2Players: 'Minimum 2 joueurs',
    waitingOrganizer: 'En attente du lancement par l’organisateur…',
    cancelConfirmPrefix: 'Annuler «',
    cancelLobbyMid: '» ? Les',
    cancelLobbySuffix: 'seront renvoyés au menu et le tournoi sera supprimé.',
    keepTournament: 'Garder le tournoi',
    confirmCancel: 'Oui, annuler',
    cancelTournament: 'Annuler le tournoi',
    roundRobinStanding: 'Classement',
    playerCol: 'Joueur',
    ptsCol: 'Pts',
    winsCol: 'V',
    alertsBtn: 'Alertes',
    cancelBracketBody:
      'Les matchs en cours seront interrompus et tous les participants renvoyés au menu.',
    continueTournament: 'Poursuivre le tournoi',
    championLabel: 'Champion',
    rejoinActiveMatch: 'Rejoindre mon match en cours',
    joinNextMatch: 'Rejoindre mon prochain match',
    rejoinMyTable: 'Rejoindre ma table',
    spectateMatch: 'Observer ce match',
    matchInterrupted: 'Match interrompu.',
    restartMatch: 'Relancer ce match',
    tablePrefix: 'Table',
    roundPrefix: 'Tour',
    matchRoundPrefix: 'Manche',
    statuses: {
      pending: 'À venir',
      active: 'En cours',
      reported: 'Terminé',
    },
  },
  gameplayExtras: {
    specialMoment: {
      triple7Sr: 'gagne la partie.',
      dumpFailSr: 'dépose sa main : {n} points, plus de 21. Éliminé.',
      dumpOkSr: 'dépose sa main : {n} points, 21 ou moins. Dépôt réussi.',
      dumpsHandSuffix: 'dépose toute sa main',
      instantWinOf: 'Victoire immédiate de',
      verdictFail: '> 21 · Éliminé',
      verdictOk: '≤ 21 · Dépôt réussi',
    },
    specialMove: {
      youStrike: 'portez le coup',
      otherStrike: 'porte le coup',
      perOpponent: 'par adversaire',
      opponentSingular: 'adversaire',
      trophiesWord: 'trophées',
      youWonPrefix: 'Vous avez remporté',
      otherWonSuffix: 'a remporté',
      turnsLabel: 'les tours',
      turnLabel: 'le tour',
      unbeaten3Suffix: 'avec un 3 imbattu.',
      forEachOpponent: 'pour chaque adversaire',
      forOpponent: 'pour l’adversaire',
    },
    matchIntro: {
      titleDuel: 'DUEL',
      titlePlayers: 'JOUEURS',
      titleDefault: 'LA MAPPE',
      srRoundPrefix: 'Manche',
      srNewGame: 'Nouvelle partie.',
      srPlayersPrefix: 'Joueurs :',
      srDealStarts: 'La donne commence.',
      botBadge: 'IA',
      themes: {
        'felt-green': 'Feutre vert',
        'felt-burgundy': 'Feutre bordeaux',
        wood: 'Table en bois',
        midnight: 'Minuit',
        'sable-royal': 'Sable royal',
        emeraude: 'Émeraude',
        ardoise: 'Ardoise',
        'velours-nuit': 'Velours de nuit',
      },
    },
    emoteWheel: {
      menuAria: 'Roue d’emotes',
      chooseHint: 'Choisissez une emote',
      coolingAria: 'Emotes — rechargement en cours',
      sendAria: 'Envoyer une emote',
      coolingTitle: 'Rechargement…',
      emotes: {
        salut: 'Salut !',
        bravo: 'Bravo !',
        'bien-joue': 'Bien joué',
        'beau-pli': 'Beau pli !',
        oups: 'Oups…',
        reflechis: 'Je réfléchis…',
        chanceux: 'Petit chanceux !',
        merci: 'Merci !',
      },
    },
    card: {
      faceDownAria: 'Carte face cachée',
      ofWord: 'de',
    },
    xpBar: {
      levelLabel: 'Niveau',
      ariaLabel: 'Progression d’expérience',
      maxValuePrefix: 'XP, niveau',
      valuePrefix: 'XP, niveau',
    },
    errorBoundary: {
      title: 'Une erreur inattendue est survenue',
      body: 'Votre session reste enregistrée. Rechargez l’application pour reprendre immédiatement.',
      reloadBtn: 'Recharger l’application',
    },
  },
  gameRuntime: {
    cloudQuotaReached: 'Quota de sauvegarde cloud quotidien atteint. Votre progression locale reste active et reprendra demain.',
    cloudSyncUnavailable: 'Sauvegarde cloud temporairement indisponible. Vérifiez votre connexion.',
    previousGameGone: 'La partie précédente n’existe plus.',
    waitingLeaderTurnPrefix: 'Tour ',
    waitingLeaderTurnSuffix: ' — en attente du meneur',
    demandedSuitPrefix: 'Couleur demandée : ',
    cardPlayed: 'Carte jouée',
    cardAutoPlayed: 'Carte auto-jouée (temps écoulé)',
    othersTimerPrefix: 'Les autres joueurs ont ',
    othersTimerSuffix: ' secondes',
    trickWonTurnPrefix: 'Pli remporté — tour ',
    penaltySingular: 'pénalité',
    penaltyPlural: 'pénalités',
    roundEndedPrefix: 'Manche ',
    roundEndedSuffix: ' terminée',
    matchEnded: 'Partie terminée',
    newGame: 'Nouvelle partie',
    dumpSuccessPrefix: 'Tout déposer réussi',
    dumpFailPrefix: 'Tout déposer échoué',
    sumWord: 'somme',
    triple7Win: 'Annonce Triple 7 — victoire !',
    playerDisconnectedSuffix: ' s’est déconnecté — reconnexion possible',
    playerReconnectedSuffix: ' s’est reconnecté',
    unknownPlayerReconnected: 'Un joueur s’est reconnecté',
    playerTimedOutSuffix: ' déclaré forfait (absent trop longtemps)',
    unknownPlayerTimedOut: 'Un joueur absent a été déclaré forfait',
    gameResynced: 'Partie resynchronisée',
    tournamentCancelledErrorPrefix: 'Le tournoi « ',
    tournamentCancelledErrorSuffix: ' » a été annulé par son organisateur.',
    tournamentCancelledStatusPrefix: 'Tournoi « ',
    tournamentCancelledStatusSuffix: ' » annulé par l’organisateur',
    notifMatchReadyTitle: 'La Mappe — Votre match de tournoi est prêt !',
    notifTablePrefix: 'Table ',
    notifTableSuffix: ' ouverte.',
    kickedFromRoom: 'Vous avez été exclu de la salle par l’hôte.',
    notConnected: 'Non connecté',
    serverTimeout: 'Le serveur ne répond pas. Réessayez.',
    createRoomFailed: 'Impossible de créer le salon.',
    quickMatchFailed: 'Recherche de partie impossible.',
    soloStartFailed: 'Impossible de lancer la partie solo.',
    joinRoomFailed: 'Impossible de rejoindre',
    startGameFailed: 'Impossible de démarrer',
    invalidMove: 'Coup invalide',
    actionFailed: 'Action impossible.',
    noOpenRoom: 'Aucune table disponible.',
    seasonRewardUnavailable: 'Récompense de saison indisponible.',
    gameResumed: 'Partie reprise',
    dailyGiftUnavailable: 'Cadeau du jour indisponible.',
    cosmeticUnavailable: 'Cosmétique indisponible.',
    purchaseFailed: 'Achat impossible.',
    packPurchaseFailed: 'Achat du paquet impossible.',
    packOpenFailed: 'Impossible d’ouvrir le paquet.',
    avatarSaveFailed: 'Impossible d’enregistrer la photo.',
    addBotFailed: 'Impossible d’ajouter un robot.',
    displayNameFailed: 'Impossible de changer le pseudo.',
    accountCreateFailed: 'Impossible de créer le compte.',
    loginFailed: 'Connexion impossible.',
    accountSignedIn: 'Compte connecté.',
    logoutFailed: 'Déconnexion impossible pour le moment.',
    signedOutGuest: 'Déconnecté. Session invitée active.',
    deleteAccountFailed: 'Impossible de supprimer le compte pour le moment.',
    accountDeleted: 'Votre compte et vos données ont été supprimés.',
    createTournamentFailed: 'Impossible de créer le tournoi.',
    joinTournamentFailed: 'Impossible de rejoindre le tournoi.',
    leaveTournamentFailed: 'Impossible de quitter le tournoi.',
    cancelTournamentFailed: "Impossible d'annuler le tournoi.",
    startTournamentFailed: 'Impossible de démarrer le tournoi.',
    restartMatchFailed: 'Impossible de relancer le match.',
    joinMatchFailed: 'Impossible de rejoindre le match.',
    spectateFailed: 'Impossible d’observer ce match.',
    updateFailed: 'Modification impossible.',
    sendFailed: 'Envoi impossible.',
    kickFailed: 'Exclusion impossible.',
    profileUnavailable: 'Profil indisponible.',
    noActiveRoom: 'Aucune salle active.',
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
    save: 'Save',
    saving: 'Saving…',
    loading: 'Loading…',
    offlineBanner: 'Offline — internet connection required for online play.',
    maintenanceNotice: 'Server maintenance in progress, reconnecting automatically…',
    guest: 'Guest',
    you: 'You',
    youParens: '(you)',
    home: 'Home',
    refresh: 'Refresh',
    open: 'Open',
    claimed: 'Claimed ✓',
    done: 'Done',
    max: 'Max',
    equipped: 'Equipped',
    equip: 'Equip',
    applying: 'Applying…',
    daysShort: 'd',
    coinsShort: 'c',
    shardsShort: 's',
    piecesWord: 'coins',
    shardsWord: 'Shards',
    levelShort: 'Lv.',
    levelWord: 'Level',
    closePanelAria: 'Close panel',
    connectingServer: 'Connecting to server…',
    disconnectedGuestNotice: 'Signed out. Guest session active.',
  },
  suits: {
    heart: 'Hearts',
    diamond: 'Diamonds',
    club: 'Clubs',
    spade: 'Spades',
  },
  winReasons: {
    last_trick: 'Last trick',
    dump_all: 'Dump all (≤ 21)',
    triple_7: 'Triple 7',
  },
  botDifficulty: {
    easy: 'Easy',
    normal: 'Normal',
    hard: 'Hard',
  },
  ranks: {
    bois: 'Wood',
    bronze: 'Bronze',
    argent: 'Silver',
    or: 'Gold',
    prestige: 'Prestige',
    noLoss: 'no loss',
  },
  nav: {
    mainNavAria: 'Main navigation',
    shop: 'Shop',
    profile: 'Profile',
    play: 'Play',
    leaderboard: 'Ranks',
    tournaments: 'Tourneys',
    openTables: 'Open tables',
    viewProgressAria: 'View progress',
    shardsShopAria: 'Shards — open shop',
    coinsShopAria: 'Coins — open shop',
    friends: 'Friends',
    rules: 'Game rules',
    settings: 'Settings',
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
    rejoining: 'Rejoining…',
    searching: 'Searching…',
    playerNamePlaceholder: 'Your nickname (e.g. KoraKing)',
    quickMatch: 'Quick Match',
    playVsBots: 'Solo vs AI',
    createRoom: 'Create Room',
    joinRoom: 'Join with Code',
    tutorialBtn: 'Tutorial',
    tutorialTitle: 'Start guided match (1 min)',
    legalMentions: 'Legal Notice',
    legalPrivacy: 'Privacy (GDPR)',
    legalCgu: 'Terms of Use',
    editProfileAria: 'Edit my profile',
    rankLabel: 'Rank',
    winPctShort: 'win',
    tournamentsSub: 'Brackets & season',
    giftTitle: 'Gift',
    giftOpen: 'Open',
    giftClaimed: 'Claimed ✓',
    topPlayers: 'Top players',
    mysteryPacksTitle: 'Mystery Packs',
    mysteryPacksSub: 'Daily wins & cosmetics',
    questsShort: 'Quests 3/3',
    openPacksCount: 'Open',
    soloAiTitle: 'Solo AI',
    soloAiSub: '1 to 3 bots',
    tablesTitle: 'Tables',
    tablesSub: 'Open rooms',
    createTitle: 'Create',
    createSub: 'Private / public',
    codeTitle: 'Code',
    codeSub: 'Join a friend',
    botLabel: 'bot',
    botsLabel: 'bots',
    singleRound: '1 round',
    bestOf3: 'Best-of-3',
    creating: 'Creating…',
    launchPlayers: 'Start with',
    privateLabel: 'Private',
    publicLabel: 'Public',
    createTableBtn: 'Create room',
    connecting: 'Connecting…',
    joinBtn: 'Join',
    nicknameAria: 'Nickname',
    saveTrophiesTitle: 'Save your trophies',
    saveTrophiesSub: 'Google or email to sync',
    signInBtn: 'Sign in',
    connectedAccount: 'Connected account',
    signOutShort: 'Sign out',
    legalFooterNote: 'No ad trackers · Minimal technical storage',
    tutorialAskTitle: 'Would you like to play the tutorial?',
    tutorialAskSub: 'Optional · about 1 minute',
    tutorialAskBody:
      'If you are new to La Mappe, this guided match shows you how to play right on the table without reading the rules.',
    tutorialAskYes: 'Yes, start the tutorial',
    tutorialAskNo: 'No thanks, play now',
    authModalTitle: 'Save or restore your account',
    authModalBody:
      'Sign in with Google or email to keep your trophies and cosmetics across every device.',
  },
  dailyQuests: {
    title: 'Daily quests & streaks',
    compactTitle: 'Daily quests',
    firstWinDone: '1st win claimed',
    firstWinBonus: '1st win · +30 XP',
    currentStreak: 'Current streak',
    bestStreak: 'Best streak',
    koraMoves: 'Kora wins',
    emptyPrompt: 'Play a match to activate your daily quests.',
    done: 'Done',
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
    triple7: 'Triple 7',
    dumpAll: 'Dump all',
    winrate: 'Win Rate',
    offlineReconnecting: 'Offline — reconnecting…',
    choosePhotoAria: 'Choose a profile photo',
    photoBtn: 'Photo',
    addPhotoBtn: 'Add photo',
    removePhotoAria: 'Remove photo',
    photoUpdated: 'Profile photo updated. It will show in your matches.',
    photoRemoved: 'Profile photo removed.',
    photoError: 'Unable to load this photo.',
    nameUpdated: 'Nickname updated.',
    hideLadder: 'Hide tiers',
    showLadder: 'Tiers',
    sectionsAria: 'Profile sections',
    tabOverview: 'Overview',
    tabCosmetics: 'Customize',
    tabHistory: 'History',
    tabFriends: 'Friends',
    streakTitle: 'Active Play Streak & Loyalty',
    streakDaysSuffix: 'in a row',
    activeDaysSuffix: 'active days total',
    dailyGiftBtn: 'Daily gift',
    dailyGiftDoneBtn: 'Daily gift ✓',
    newNamePlaceholder: 'New nickname',
    customizationTitle: 'Customization',
    goldCoinsLabel: 'gold coins',
    cosmeticTabs: {
      name_styles: 'Name',
      player_titles: 'Titles',
      avatar_frames: 'Frames',
      battle_cards: 'Card',
      trick_fx: 'Effects',
      card_backs: 'Backs',
      table_themes: 'Tables',
      skins: 'Skins',
    },
    battleCardPreview: 'Pre-match preview',
    bannerLabel: 'Banner',
    featuredStatLabel: 'Featured stat',
    testEffectBtn: 'Test effect',
    randomThemeTitle: 'Shuffle',
    randomThemeSub: 'Automatically rotates each match.',
    recentHistoryHint: 'Tap a player to view their profile or #ID',
    friendsHint: 'Friends are available from the Friends button on the home bar.',
    deleteModalTitle: 'Delete my account and data?',
    deleteModalBody:
      'This action is permanent. Your nickname, stats, trophies, XP level, cosmetics, and login credentials will be erased from the server and this device.',
    deletingBtn: 'Deleting…',
    deleteConfirmBtn: 'Delete permanently',
    connectedPrefix: 'Signed in',
    registeredAccountPrefix: 'Registered account',
    guestSessionLabel: 'Guest session on this device',
    streakDaySingular: 'consecutive day',
    streakDayPlural: 'consecutive days',
    activeDaySingular: 'active day total',
    activeDayPlural: 'active days total',
  },
  shop: {
    title: 'Shop & Packs',
    packsTitle: 'Mystery Packs',
    openPackBtn: 'Open a pack',
    buyStandardBtn: 'Standard Pack',
    buyEpicBtn: 'Epic+ Pack',
    tabSkins: 'Skins',
    tabPacks: 'Packs & Forge',
    tabGuide: 'Info & Rewards',
    weeklyDeal: 'Weekly deal',
    filterAria: 'Filter skins',
    filterAll: 'All',
    filterForSale: 'Locked',
    filterAffordable: 'Affordable',
    filterOwned: 'Owned',
    loadingCatalog: 'Loading skin catalog…',
    noSkinsMatch: 'No skins match this filter right now.',
    noSkinsAffordableHint:
      'Win matches, claim your daily gift, or open Mystery Packs to earn coins and Shards.',
    noSkinsDefaultHint: 'Check the All tab to browse the full collection.',
    showAllSkins: 'Show all skins',
    collectionBadge: 'Collection',
    unlockedBadge: 'Unlocked',
    obtainedInShop: 'Earned via shop, forge, or packs',
    includedFromStart: 'Included by default',
    buying: 'Buying…',
    forging: 'Forging…',
    forgeAction: 'Forge',
    packsOddsHint:
      '4 taps per tier (reset on upgrade) · Rare 50% · Super Rare 28% · Epic 15% · Mythic 5% · Legendary 2%',
    openMyPacks: 'Open my packs',
    noPendingPacks: 'No pending packs',
    standardPackDesc: 'Rare to Legendary · Contains coins, XP, Shards, and skins/cosmetics.',
    dailyLimitLabel: 'Daily limit',
    soldOutToday: 'Sold out today',
    epicPackDesc: 'Guaranteed Epic minimum · High odds of full skins and Shards.',
    weeklyOfferLabel: 'Weekly offer',
    soldOutWeek: 'Sold out this week',
    buyAction: 'Buy',
    forgeTitle: 'Shard Forge',
    forgeBodyPrefix: 'Your Shards',
    forgeBodySuffix:
      'come from Mystery Packs, duplicate conversions, and the Daily Gift. Use them in the Skins tab to forge any locked skin.',
    viewForgeableBtn: 'Browse forgeable skins',
    earnCoinsTitle: 'Earn coins',
    earnOnlineWin: 'Online win',
    earnDumpAll: 'Dump all win',
    earnSpecialBonus: 'Triple 7 / Kora / Rafale / Carnage',
    earnSoloWin: 'Solo vs bots win',
    dailyPacksTitle: 'Daily Gift & Packs',
    dailyPackBullet1:
      '• Free daily gift every day: coins (≤ 100), Shards (≤ 50), or packs with no back-to-back repeats.',
    dailyPackBullet2: '• Guaranteed Mega Pack every 7 daily gifts.',
    dailyPackBullet3: '• Play packs: 1st, 3rd, and 6th daily wins + 3/3 daily quests.',
    streakSkinsTitle: 'Exclusive streak skins',
    streakSkinsIntro: 'Play at least one match a day to unlock loyalty skins:',
    streakSkin3: 'Aurora Borealis (3 days)',
    streakSkin7: 'Golden Cosmos (7 days)',
    streakSkin14: 'Imperial Phoenix (14 days)',
    tiers: {
      classique: 'Classic',
      epique: 'Epic',
      prestige: 'Prestige',
      exclusif: 'Exclusive',
    },
    tierLabels: {
      t1: 'Tier I',
      t2: 'Tier II',
      t3: 'Tier III',
    },
    coinsBalanceAria: 'Gold coins balance:',
    shardsBalanceAria: 'Shards balance:',
    sectionsAria: 'Shop sections',
    skinForgedPrefix: 'Skin "',
    skinForgedSuffix: '" forged with your Shards!',
    skinBoughtPrefix: 'Skin "',
    skinBoughtSuffix: '" purchased! You can now equip it.',
    skinOpErr: 'Unable to complete this action.',
    packBuyErr: 'Unable to buy this pack right now.',
    skinEquippedPrefix: 'Skin "',
    skinEquippedSuffix: '" equipped for your upcoming matches.',
    remainingTodaySuffix: 'left today',
    remainingWeekSuffix: 'left this week',
    rewardOnlineWinVal: '+20 coins',
    rewardDumpAllVal: '+5 bonus',
    rewardSpecialVal: '+10 bonus',
    rewardSoloVal: '+5 (5/day max)',
  },
  leaderboard: {
    title: 'Leaderboard & Seasons',
    refreshAria: 'Refresh leaderboard',
    seasonPeak: 'Season peak',
    tierLabel: 'Tier',
    rankedMatches: 'ranked match(es)',
    daysLeft: 'd left',
    hideTiers: 'Hide tiers',
    showTiers: 'View tiers',
    rewardReady: 'Reward ready',
    claiming: 'Claiming…',
    claimReward: 'Claim reward',
    claimError: 'Unable to claim reward.',
    tiersHeading: 'End-of-month rewards (based on your peak trophies)',
    seasonResetNote:
      'At month end, trophies above 200 undergo a soft reset (55% kept) to kick off the next season.',
    seasonBadgesLabel: 'Season badges',
    topPlayersTitle: 'Top players',
    topPlayersSub: 'Ranked by trophies · tap any player to view profile',
    playersCount: 'player(s)',
    emptyState: 'No rankings yet. Play an online match to appear here.',
    openPacksBtn: 'Open my packs',
    winsPlayedShort: 'W / G',
    standardPack: 'Standard',
    epicPack: 'Epic+',
  },
  tournaments: {
    title: 'Tournaments',
    refreshAria: 'Refresh tournaments',
    organizeTitle: 'Host',
    organizeSub: 'Knockout brackets or round-robin leagues',
    pseudoLabel: 'Tournament nickname',
    pseudoPlaceholder: 'e.g. Simon',
    closeForm: 'Close form',
    createBtn: 'Create tournament',
    nameLabel: 'Tournament name',
    namePlaceholder: 'e.g. Lounge Cup',
    formatLabel: 'Format',
    singleElim: 'Single elimination',
    roundRobin: 'Round robin',
    singleElimHint: 'Knockout bracket: each table winner advances.',
    roundRobinHint: 'League format: multiple rounds ranked by points.',
    maxPlayersLabel: 'Max players',
    playersPerTableLabel: 'Players / table',
    creating: 'Creating…',
    openRegBtn: 'Open registration',
    tabActive: 'Open & live',
    tabCompleted: 'Completed',
    emptyActive: 'No active tournaments right now.',
    emptyCompleted: 'No recently finished tournaments.',
    playersWord: 'players',
    perTable: 'table',
    inProgress: 'live',
    champion: 'Champion',
    full: 'Full',
    join: 'Join',
    view: 'View',
  },
  game: {
    turn: 'Turn',
    suit: 'Suit',
    bank: 'Bank',
    bankAria: 'Bank',
    spectatorsTitle: 'spectator(s)',
    spectatorsShort: 'spec.',
    bo3Title: 'Best-of-3 series (first to 2 wins)',
    blitzTitle: 'Fast clock: 15 seconds per turn',
    blitzLabel: '15s Blitz',
    relaxedTitle: 'Relaxed clock: 60 seconds per turn',
    relaxedLabel: '60s Relaxed',
    pureTricksTitle: 'Dump all and Triple 7 disabled',
    pureTricksLabel: 'Pure tricks',
    trickLogAria: 'Trick log',
    rulesAria: 'Rules',
    settingsAria: 'Settings',
    leave: 'Leave',
    leaveTutorial: 'Exit tutorial',
    tutorialGuideAria: 'Tutorial guide',
    spectatorBanner: 'Spectator mode — Watching this table live',
    closeAlertAria: 'Dismiss alert',
    reconnecting: 'reconnecting',
    forfeitOnExpire: 'Forfeit on expiry.',
    leaderOpening: 'is leading…',
    preparingTurn: 'Preparing turn…',
    spectatorFooter: 'Watching this table live',
    leaveSpectator: 'Stop watching',
    yourHand: 'Your hand',
    toLead: 'Your turn to lead',
    toFollow: 'Your turn to follow',
    waitingOthers: 'Waiting for others…',
    eliminated: 'You are eliminated',
    waitingTurn: 'Waiting for your turn…',
    declareTriple7: 'Declare Triple 7',
    dumpAll: 'Dump all',
    playCard: 'Play card',
    playCardAria: 'Play',
    shortcuts: '←/→ Select · Enter Play · D Dump all · L Log',
    confirmLeaveTitle: 'Leave ongoing match?',
    confirmLeaveBody: 'Your cards will be discarded and you will leave the table immediately.',
    stay: 'Stay',
    connLostTitle: 'Connection lost',
    connLostBody: 'Reconnecting automatically. Your hand and seat are held for you.',
    graceLeft: 's until forfeit',
    graceChecking: 'Timer expired — checking…',
    tutorialDoneTitle: 'You know how to play!',
    tutorialDoneIntro: 'You just won your first match on La Mappe with a Kora.',
    tutorialBullet1:
      'Follow or sleep: play the demanded suit if you can, otherwise discard a low card.',
    tutorialBullet2:
      'Last trick & Kora: winning the 5th trick wins the match; doing so with a 3 scores a Kora.',
    tutorialBullet3:
      'Quick wins: declare Dump all (sum ≤ 21) before leading, or win instantly with Triple 7.',
    playVsBotsBtn: 'Play vs bots',
    replayTutorialBtn: 'Replay tutorial',
    backHomeBtn: 'Back to home',
    bo3Badge: 'Best-of-3 · First to 2 wins',
    roundFinished: 'finished',
    roundWonBy: 'Round won by',
    seriesScore: 'Series score',
    target2Wins: 'Target: 2 wins',
    rewardsAtSeriesEnd:
      'Final rewards (coins, trophies, packs) are granted at the end of the series.',
    readyNextRound: 'Ready for round',
    startNextRound: 'Start round',
    waitingHostRound: 'Waiting for host to start round',
    reviewTricks: 'Review tricks',
    leaveSeries: 'Leave series',
    seriesWon: 'Series won!',
    youWon: 'You win!',
    seriesFinished: 'Series finished',
    matchFinished: 'Match finished',
    seriesWinnerIs: 'Series winner:',
    victoryOf: 'Winner:',
    trophies: 'Trophies',
    trophyBreakdown: 'base and special bonus',
    rankUp: 'New rank:',
    rankDown: 'Rank down:',
    trainingNoTrophies: 'Practice match: no trophies at stake.',
    leveledUp: 'Level up:',
    unlockedLabel: 'Unlocked',
    coinsEarned: 'Gold coins earned',
    totalCoinsSuffix: 'total',
    packsEarned: 'Mystery Pack(s) earned',
    packsReadySuffix: 'ready',
    bo3Summary: 'Best-of-3 summary',
    coachTip: 'Coach tip',
    nextMatch: 'Next match',
    backToTournament: 'Back to tournament',
    readyRematch: 'Ready for rematch',
    playAgain: 'Play again',
    waitingHostRematch: 'Waiting for host (or unanimous vote)…',
    leaveRoom: 'Leave room',
    botTag: 'Bot',
    offline: 'Offline',
    cardsSingular: 'card',
    cardsPlural: 'cards',
    viewProfileAria: 'View profile of',
    moodThinking: 'thinking',
    moodWinner: 'won the trick',
    stateLeader: 'leader',
    stateEliminated: 'eliminated',
    stateOffline: 'offline',
    statePlayed: 'played',
  },
  trickLog: {
    title: 'Trick Log',
    playedCount: 'trick(s) played',
    emptyTitle: 'No tricks yet',
    emptyBody: 'Each completed trick will appear here with every card played.',
    leftPlayer: 'Left player',
    leaderTitle: 'Led the trick',
    slept: 'sleep',
    sleptTitle: 'Did not follow the demanded suit',
    wonTrickTitle: 'Won the trick',
    wonBy: 'Won by',
    withCard: 'with the',
    ofSuit: 'of',
  },
  rules: {
    title: 'Rules',
    subtitle: 'Everything on one page',
    intro:
      'One trick, one demanded suit, highest card wins. Whoever wins the last trick wins the match — unless someone wins early.',
    tutorialPrompt: 'Prefer learning by playing? Try the guided 1-minute table match.',
    tutorialCta: 'Start tutorial match →',
    deckTitle: 'The Deck',
    deckP1a: '28 cards: four suits —',
    deckP1b: '— and seven ranks, from 3 to 9.',
    deckP1c: 'No face cards, no aces, no trumps.',
    deckP2: '2 to 4 players. Everyone gets 5 cards. The rest stay aside.',
    winsTitle: 'Three Ways to Win',
    win1Title: 'Dump All',
    win1Body:
      'Before leading with all 5 cards in hand, press "Dump all". If the total is ≤ 21 you win instantly; otherwise you are eliminated.',
    win2Title: 'Triple 7',
    win2Body:
      'With three 7s in hand, press "Declare Triple 7" before playing — nothing triggers automatically.',
    win3Title: 'Last Trick',
    win3Body: 'When all hands are empty, whoever wins the 5th and final trick wins.',
    trickTitle: 'How a Trick Plays',
    trickP1: 'The leader plays any card: its suit becomes the demanded suit.',
    trickP2:
      'Others must follow suit if they can — never forced to beat the card. If void, they play any card ("sleep") and cannot win the trick.',
    trickP3: 'The highest card of the demanded suit wins and leads the next trick.',
    trickP4: 'Played cards go to the Bank and never return.',
    specialsTitle: 'Special Moves',
    specialsP1:
      'A 3 is the weakest card. Leading it and still winning the trick is the signature move.',
    specialsP2: 'These streaks must finish on the 5th and final trick.',
    koraSub: '· 1 penalty',
    koraBody: 'One unbeaten 3 on turn 5. +5 for author, −5 for target.',
    rafaleSub: '· 2 penalties',
    rafaleBody: 'Two unbeaten 3s in a row (turns 4 & 5). +12 for author, −10 for target.',
    carnageSub: '· 3 penalties',
    carnageBody: 'Three unbeaten 3s in a row (turns 3, 4 & 5). +25 for author, −20 for target.',
    specialsNote: 'Early wins (Dump all / Triple 7) never award special bonuses.',
    trophiesTitle: 'Trophies & Ranks',
    trophiesP1: 'A win grants +10 trophies. Losses depend on your rank — zero loss in Wood.',
    trophiesP2:
      'Wood (0–249) 0 · Bronze (250–499) −2 · Silver (500–749) −4 · Gold (750–999) −6 · Prestige (1000+) −8 to −10.',
    trophiesP3: 'Your total never drops below zero.',
    timerTitle: 'The Timer',
    timerP1: 'A 40-second timer starts for responders after the leader plays.',
    timerP2: 'On expiry, the server automatically plays your lowest valid card.',
    timerP3: 'The trick resolves immediately once everyone responds.',
    reconnectTitle: 'If You Disconnect',
    reconnectP1: 'You have 40 seconds to return: your hand and seat remain reserved.',
    reconnectP2: 'Reconnection happens automatically when you come back.',
    reconnectP3: 'After that window, the match counts as a forfeit.',
    tableTitle: 'At the Table',
    tableBullets: [
      'The demanded suit and turn number stay clearly visible at the top.',
      'Dimmed cards in your hand are not playable for this trick.',
      'Drag a card toward the center to play, or tap it twice.',
      'The Bank counter shows how many cards have left play.',
      'The Trick Log replays the entire match card by card.',
    ],
  },
  tutorial: {
    introStep: 'Introduction',
    introTitle: 'Three ways to win',
    introBody:
      'Everyone gets 5 cards (3 to 9). Win the 5th and final trick — or win immediately with Triple 7 or Dump all (sum ≤ 21).',
    introCta: 'Start trick 1 →',
    stepPrefix: 'Trick',
    koraTitle: 'Kora and victory!',
    koraBody: 'Your 3 of Clubs stayed unbeaten on the final trick.',
    resolvingTitle: 'Revealing the trick…',
    resolvingBody: 'All cards flip face up: the highest card of the demanded suit wins.',
    opponentsTitle: 'Opponents are playing…',
    opponentsBody: 'Watch the demanded suit shown at the top of the table.',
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
      hostingValue:
        'Render Services Inc. (525 Brannan Street, San Francisco, CA 94107, USA — render.com).',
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
  pwa: {
    installApp: 'Install app',
    installAppAria: 'Install La Mappe as an app or shortcut',
    subtitle: 'Launch La Mappe full-screen directly from your home screen or desktop.',
    embeddedHint:
      'Embedded preview detected: open this link directly in Chrome or Safari to create the shortcut.',
    copyLink: 'Copy link',
    linkCopied: 'Link copied',
    gotIt: 'Got it',
    platformTitles: {
      ios: 'Install on iPhone / iPad',
      android: 'Add to Home Screen',
      desktop: 'Install La Mappe Shortcut',
    },
    iosSteps: [
      'Tap Share in the Safari toolbar.',
      'Choose "Add to Home Screen".',
      'Confirm by tapping "Add" in the top right.',
    ],
    androidSteps: [
      'Open the ⋮ menu in the top-right corner of your browser.',
      'Tap "Install app" or "Add to Home screen".',
      'Confirm to place the La Mappe icon on your phone.',
    ],
    desktopSteps: [
      'Click the install icon on the right side of the address bar (Chrome / Edge).',
      'Or open menu → "Install La Mappe" (Mac Safari: File → Add to Dock).',
      'The shortcut will launch La Mappe in its own window.',
    ],
  },
  streakSkins: {
    aurora: 'Aurora Borealis',
    cosmos: 'Golden Cosmos',
    phoenix: 'Imperial Phoenix',
  },
  quests: {
    play_games: {
      title: 'Table Regular',
      description: 'Finish 3 multiplayer matches',
    },
    win_games: {
      title: 'Winning Hand',
      description: 'Win 2 multiplayer matches',
    },
    win_with_3: {
      title: 'Strike of 3',
      description: 'Pull off a Kora, Rafale, or Carnage',
    },
    dump_all_win: {
      title: '≤ 21 Gamble',
      description: 'Win by dumping your entire hand',
    },
    win_streak_2: {
      title: 'Back-to-Back',
      description: 'Win 2 matches in a row',
    },
  },
  app: {
    pressAgainToExit: 'Press back again to exit La Mappe',
    inviteToTable: 'invited you to their table',
    ignore: 'Dismiss',
    join: 'Join',
    firstWinDay: 'First win of the day bonus!',
    dailyQuestCompleted: 'Daily quest completed!',
    trophiesWord: 'trophies',
  },
  auth: {
    googleSuccess: 'Google account linked. Your progress is now synced.',
    googleError: 'Google sign-in failed.',
    passwordMin6: 'Password must be at least 6 characters long.',
    emailRegistered: 'Account created and signed in. Your progress is saved.',
    emailSignedIn: 'Account signed in on this device.',
    emailError: 'Email sign-in failed.',
    enterEmailFirst: 'Enter your email address above first.',
    resetSentPrefix: 'A password reset email was sent to',
    resetError: 'Could not send reset email.',
    legacyRegistered: 'Username saved on this account.',
    legacyRestored: 'Account restored on this device.',
    googleConnecting: 'Signing in with Google…',
    googleContinue: 'Continue with Google',
    orByEmail: 'or with email',
    loginTab: 'Sign in',
    registerTab: 'Create account',
    emailLabel: 'Email address',
    emailPlaceholder: 'you@example.com',
    passwordLabel: 'Password',
    passwordRegPlaceholder: 'At least 6 characters',
    passwordLoginPlaceholder: 'Your password',
    sending: 'Sending…',
    forgotPassword: 'Forgot password?',
    pleaseWait: 'Please wait…',
    createWithEmail: 'Create with this email',
    signIn: 'Sign in',
    hideLegacy: 'Hide classic username login',
    showLegacy: 'Sign in with classic username (@handle)',
    claimLegacyTab: 'Create @handle',
    usernamePlaceholder: 'Username (3 to 20 characters)',
    legacyPassRegPlaceholder: 'Password (8 chars min.)',
    legacyPassPlaceholder: 'Password',
    saveUsernameBtn: 'Save this username',
    legacyLoginBtn: 'Classic sign-in',
  },
  dailyGift: {
    title: 'Daily Gift',
    cycleSubtitlePrefix: '7-day cycle · Day',
    dayWord: 'Day',
    megaPackOnDay: 'Mega Pack on day',
    megaProgressLabel: 'Mega Pack Progress',
    streakLabel: 'Streak:',
    megaTooltip: 'Mega Pack every 7 days',
    rulesSummary:
      'Varied non-repeating rewards: coins (≤ 100), Shards (≤ 50), packs, and a guaranteed Mega Pack every 7th day.',
    megaRewardLabel: 'Mega Reward · Day',
    claimedTodayLabel: 'Daily gift claimed',
    epicPlusPack: 'Epic+ Pack',
    standardPack: 'Standard Pack',
    openPackNow: 'Open my pack now',
    megaReadyPrompt: 'Day-7 Mega Milestone ready: a Mystery Pack awaits!',
    normalReadyPrompt: 'Your daily chest is ready to open.',
    opening: 'Opening…',
    openGiftBtn: 'Open daily gift',
    alreadyClaimed: 'Gift already claimed today',
    comeBackTomorrow: 'Come back tomorrow (00:00 UTC) for the next reward in the cycle.',
    activeStreakTitle: 'Active Play Streak',
    streakSummaryConsec: 'd streak',
    streakSummaryActive: 'd active',
    daysWord: 'days',
    streakHint: 'Play at least 1 match per day to unlock these exclusive loyalty skins.',
    recentGiftsTitle: 'Recent gifts received',
    claimError: 'Could not open your daily gift.',
  },
  mysteryPack: {
    title: 'Mystery Packs',
    openingProgress: 'Opening in progress',
    pendingSuffix: 'pending',
    packSingular: 'pack',
    packPlural: 'packs',
    openingDone: 'Opening complete',
    noPending: 'No pending packs',
    tapLastLegendary: 'Final tap: open the Legendary reward!',
    tapLastTier: 'Final tap for this tier!',
    tapUpgraded: 'Tier upgraded! Counter reset to 4 taps',
    tapPrompt: 'Tap the pack!',
    preparing: 'Preparing pack…',
    openPack: 'Open pack',
    emptyTitle: 'You have no mystery packs to open right now.',
    emptyBody:
      'Earn packs on your 1st, 3rd, and 6th online win each day, by finishing 3/3 daily quests, or from the shop.',
    goToShop: 'Go to Shop',
    tapsCounter: 'taps on this tier ·',
    remainingSingular: 'left',
    remainingPlural: 'left',
    upgradedBadge: 'Upgraded! Counter reset',
    revealAll: 'Reveal all',
    packLabel: 'Pack',
    newSkin: 'New skin unlocked',
    newCosmetic: 'New cosmetic unlocked',
    equippedOnDeck: 'Equipped on your deck',
    equipSkin: 'Equip this skin',
    duplicateConverted: 'Duplicate automatically converted:',
    coinsLabel: 'Gold coins',
    shardsLabel: 'Shards',
    xpLabel: 'Experience',
    openNext: 'Open next',
    awesome: 'Awesome!',
    openError: 'Unable to open this pack right now.',
    epicPlusGuaranteed: 'Epic rarity guaranteed from the start · 4 taps per tier up to Legendary.',
    standardGuaranteed: '4 taps per tier: every rarity upgrade resets the counter to 4.',
    rarities: {
      rare: 'Rare',
      super_rare: 'Super Rare',
      epic: 'Epic',
      mythic: 'Mythic',
      legendary: 'Legendary',
    },
    sources: {
      daily_win_1: '1st win of the day',
      daily_win_3: '3rd win of the day',
      daily_win_6: '6th win of the day',
      daily_quests: '3/3 Daily Quests bonus',
      daily_gift: 'Daily Gift',
      shop: 'Shop purchase',
      season_reward: 'Season reward',
    },
    kinds: {
      standard: 'Standard Mystery Pack',
      epic_plus: 'Epic+ Mystery Pack',
    },
  },
  friends: {
    title: 'Friends',
    friendSingular: 'friend',
    friendPlural: 'friends',
    requestsSuffix: 'request(s)',
    refreshAria: 'Refresh friends list',
    requestSent: 'Friend request sent.',
    requestSentTo: 'Friend request sent to',
    addError: 'Could not add this player.',
    inviteSentTo: 'Invitation sent to',
    inviteError: 'Could not send invite.',
    yourIdLabel: 'Your player ID:',
    searchModeAria: 'Friend search mode',
    byNameTab: 'By nickname',
    byTagTab: 'By player ID (#ID)',
    namePlaceholder: 'Player nickname (e.g. Syntax Blade)',
    tagPlaceholder: 'ID only (e.g. #K7M4P9 or K7M4P9)',
    addBtn: 'Add',
    nameSearchHint: 'Search directly by nickname without knowing their #ID.',
    tagSearchHint: 'Enter only the #ID (with or without #) if the nickname is hard to spell.',
    searching: 'Searching…',
    foundPlayers: 'Players found',
    noPlayerFound: 'No player found',
    alreadyFriend: 'Already friends',
    pending: 'Pending',
    accept: 'Accept',
    decline: 'Decline',
    incomingTitle: 'Incoming requests',
    trophiesWord: 'trophies',
    yourFriendsTitle: 'Your friends',
    noFriendsHint: 'No friends yet. Add a player by nickname, #ID, or from a match.',
    inGame: 'In match',
    inLobby: 'In lobby',
    online: 'Online',
    offline: 'Offline',
    offlinePendingSync: 'Offline · Pending sync',
    inviteBtn: 'Invite',
    spectateBtn: 'Spectate',
    removeAria: 'Remove',
    outgoingTitle: 'Sent requests',
  },
  publicProfile: {
    title: 'Player Profile',
    loading: 'Loading profile…',
    copyIdTitle: 'Copy player ID',
    copied: 'Copied',
    games: 'Matches',
    wins: 'Wins',
    winRate: 'Win rate',
    bestStreak: 'Best streak',
    inviteSent: 'Invite sent',
    addFriend: 'Add friend',
    acceptInvite: 'Accept request',
    removeFriend: 'Friends (remove)',
    reportBtn: 'Report',
    reportReasonLabel: 'Report reason',
    sendReportBtn: 'Submit',
    reportSent: 'Report sent to moderation.',
    reportError: 'Could not submit report.',
    actionError: 'Action failed.',
    acceptedNotice: 'Friend request accepted!',
    removedNotice: 'Removed from friends list.',
    recentMatches: 'Recent matches',
    emptyMatches: 'No public matches recorded yet.',
    reportReasons: [
      'Unsportsmanlike play or intentional abandon',
      'Inappropriate nickname or avatar',
      'Suspicious behavior / cheating',
    ],
  },
  matchHistory: {
    emptyDefault: 'No recent finished matches.',
    win: 'Victory',
    loss: 'Defeat',
    vs: 'vs',
    roomPrefix: 'Room',
    inspectTooltip: 'View player profile & ID',
  },
  skinGallery: {
    ownedSummary: 'Owned skins',
    getMoreInShop: 'Get more skins in Shop',
    cacheReady: 'Cache ready',
    preloadBtn: 'Preload',
    offlineTitle: 'Offline skin downloads',
    cachingProgress: 'Caching textures…',
    offlineCompletePrefix: 'All',
    offlineCompleteMid: 'packs',
    offlineCompleteSuffix: 'cards & tables) are cached locally.',
    offlinePreloadPrefix: 'Preload all',
    offlinePreloadMid: 'packs',
    offlinePreloadSuffix: 'cached) to eliminate loading delay.',
    allDownloaded: 'All skins downloaded',
    downloadAll: 'Download all skins',
    unlockHint: 'Unlock skins by playing or buy them in the shop',
    openShop: 'Open Shop',
    filterAll: 'All',
    filterUnlocked: 'Unlocked',
    filterLocked: 'Locked',
    tierMythic: 'Mythic',
    tierLegendary: 'Legendary',
    shopPacksForge: 'Shop · Packs · Forge',
    youParen: 'you:',
    purchased: 'Owned',
  },
  tableBrowser: {
    title: 'Open Tables',
    refreshAria: 'Refresh tables',
    joinFreeTitle: 'Join an open table',
    readyDesc: 'Join a random public table or open a new one.',
    needNameDesc: 'Enter a nickname on Home first.',
    randomTableBtn: 'Random table',
    availableSingular: 'open table',
    availablePlural: 'open tables',
    updatedLabel: 'Updated',
    justNow: 'just now',
    secAgoPrefix: '',
    secAgoSuffix: 's ago',
    minAgoPrefix: '',
    minAgoSuffix: 'm ago',
    noOpenTables: 'No open tables',
    noOpenTablesHint: 'Use "Random table" to start a public room immediately.',
    emptyTable: 'Empty table',
    startsInPrefix: 'Starts in',
    joinSeatSingular: 'Join · 1 seat',
    joinSeatPlural: 'seats',
    themePrefix: 'Theme:',
    themes: {
      'felt-green': 'Green felt',
      'felt-burgundy': 'Burgundy',
      wood: 'Polished wood',
      midnight: 'Midnight',
      'sable-royal': 'Royal sand',
      emeraude: 'Emerald',
      ardoise: 'Slate',
      'velours-nuit': 'Night velvet',
    },
  },
  waitingRoom: {
    publicLabel: 'Public room · quick match',
    privateLabel: 'Private room',
    title: 'Waiting Room',
    playersWord: 'players',
    spectatingNotice: 'You are watching this table as a spectator.',
    spectatorsConnected: 'Spectators at this table',
    spectatorSingular: 'spectator',
    spectatorPlural: 'spectators',
    codeHint: 'Room code · tap to copy',
    codeCopied: 'Code copied',
    shareTitle: 'La Mappe — Invitation',
    shareTextPrefix: 'Join my La Mappe table',
    linkCopied: 'Link copied',
    shareLinkBtn: 'Share link',
    inviteFriendBtn: 'Invite friend',
    autoStartLabel: 'Auto-start',
    waitingStart: 'Waiting for the match to start.',
    canStartPrompt: 'Ready to launch the match.',
    min2PlayersPrompt: 'Need at least 2 players to start.',
    waitingHostPrompt: 'Waiting for the host to start.',
    tableFormatLabel: 'Table format',
    singleRound: '1 round',
    bestOf3: 'Best-of-3',
    variantsLabel: 'Table variants',
    turnPaceLabel: 'Turn timer',
    winRuleLabel: 'Win rule',
    fullRules: 'Standard',
    pureTricks: 'Pure tricks',
    pureTricksNotePrefix: 'Pure tricks mode active:',
    pureTricksNoteMid: 'Dump all',
    pureTricksNoteAnd: 'and',
    pureTricksNoteSuffix: 'are disabled for the entire round.',
    pace15: '15s Blitz',
    pace40: '40s Standard',
    pace40Short: '40s Std',
    pace60: '60s Relaxed',
    pace60Short: '60s Rel.',
    playersAroundTable: 'Players at the table',
    hostTag: 'Host',
    botTag: 'Bot',
    kickBtn: 'Kick',
    emptySeat: 'Open seat',
    addingBot: 'Adding bot…',
    addBotBtn: 'Add a bot',
    botTrainingHint: 'Adding a bot switches this room to practice mode (no trophies or ELO).',
    quickChatLabel: 'Quick lobby chat',
    spectatorModeBar: 'Spectator mode — the match will start soon',
    startMatchBtn: 'Start match',
    min2PlayersBtn: 'Minimum 2 players',
    startingSoon: 'Starting soon…',
    waitingHostShort: 'Waiting for host…',
    chatPresets: {
      pret: 'I’m ready!',
      attends: 'Waiting for a friend…',
      lance: 'Ready to start?',
      revanche: 'Rematch?',
      bienvenue: 'Welcome to the table!',
      'bonne-chance': 'Good luck everyone!',
    },
  },
  tournamentRooms: {
    registrationOpen: 'Registration open',
    perTable: 'players / table',
    registered: 'registered',
    host: 'Host',
    unregister: 'Withdraw',
    startTournament: 'Start tournament',
    min2Players: 'Minimum 2 players',
    waitingOrganizer: 'Waiting for the organizer to start…',
    cancelConfirmPrefix: 'Cancel "',
    cancelLobbyMid: '"? All',
    cancelLobbySuffix: 'will be returned to menu and the tournament will be deleted.',
    keepTournament: 'Keep tournament',
    confirmCancel: 'Yes, cancel',
    cancelTournament: 'Cancel tournament',
    roundRobinStanding: 'Standings',
    playerCol: 'Player',
    ptsCol: 'Pts',
    winsCol: 'W',
    alertsBtn: 'Alerts',
    cancelBracketBody: 'Ongoing matches will end and all players will return to the menu.',
    continueTournament: 'Resume tournament',
    championLabel: 'Champion',
    rejoinActiveMatch: 'Join my active match',
    joinNextMatch: 'Join my next match',
    rejoinMyTable: 'Join my table',
    spectateMatch: 'Spectate match',
    matchInterrupted: 'Match interrupted.',
    restartMatch: 'Restart match',
    tablePrefix: 'Table',
    roundPrefix: 'Round',
    matchRoundPrefix: 'Round',
    statuses: {
      pending: 'Upcoming',
      active: 'Live',
      reported: 'Finished',
    },
  },
  gameplayExtras: {
    specialMoment: {
      triple7Sr: 'wins the match.',
      dumpFailSr: 'dumps hand: {n} points, over 21. Eliminated.',
      dumpOkSr: 'dumps hand: {n} points, 21 or less. Dump succeeded.',
      dumpsHandSuffix: 'dumps their entire hand',
      instantWinOf: 'Instant win by',
      verdictFail: '> 21 · Eliminated',
      verdictOk: '≤ 21 · Succeeded',
    },
    specialMove: {
      youStrike: 'deliver the strike',
      otherStrike: 'delivers the strike',
      perOpponent: 'per opponent',
      opponentSingular: 'opponent',
      trophiesWord: 'trophies',
      youWonPrefix: 'You won',
      otherWonSuffix: 'won',
      turnsLabel: 'turns',
      turnLabel: 'turn',
      unbeaten3Suffix: 'with an unbeaten 3.',
      forEachOpponent: 'for each opponent',
      forOpponent: 'for the opponent',
    },
    matchIntro: {
      titleDuel: 'DUEL',
      titlePlayers: 'PLAYERS',
      titleDefault: 'LA MAPPE',
      srRoundPrefix: 'Round',
      srNewGame: 'New match.',
      srPlayersPrefix: 'Players:',
      srDealStarts: 'Dealing starts now.',
      botBadge: 'BOT',
      themes: {
        'felt-green': 'Green felt',
        'felt-burgundy': 'Burgundy felt',
        wood: 'Wood table',
        midnight: 'Midnight',
        'sable-royal': 'Royal sand',
        emeraude: 'Emerald',
        ardoise: 'Slate',
        'velours-nuit': 'Night velvet',
      },
    },
    emoteWheel: {
      menuAria: 'Emote wheel',
      chooseHint: 'Pick an emote',
      coolingAria: 'Emotes — cooling down',
      sendAria: 'Send an emote',
      coolingTitle: 'Cooling down…',
      emotes: {
        salut: 'Hi!',
        bravo: 'Nice!',
        'bien-joue': 'Well played',
        'beau-pli': 'Great trick!',
        oups: 'Oops…',
        reflechis: 'Thinking…',
        chanceux: 'Lucky you!',
        merci: 'Thanks!',
      },
    },
    card: {
      faceDownAria: 'Face-down card',
      ofWord: 'of',
    },
    xpBar: {
      levelLabel: 'Level',
      ariaLabel: 'Experience progress',
      maxValuePrefix: 'XP, level',
      valuePrefix: 'XP, level',
    },
    errorBoundary: {
      title: 'An unexpected error occurred',
      body: 'Your session is still saved. Reload the app to pick right back up.',
      reloadBtn: 'Reload application',
    },
  },
  gameRuntime: {
    cloudQuotaReached: 'Daily cloud save quota reached. Your local progress remains active and sync will resume tomorrow.',
    cloudSyncUnavailable: 'Cloud save temporarily unavailable. Check your connection.',
    previousGameGone: 'The previous match no longer exists.',
    waitingLeaderTurnPrefix: 'Turn ',
    waitingLeaderTurnSuffix: ' — waiting for the leader',
    demandedSuitPrefix: 'Demanded suit: ',
    cardPlayed: 'Card played',
    cardAutoPlayed: 'Card auto-played (time expired)',
    othersTimerPrefix: 'Other players have ',
    othersTimerSuffix: ' seconds',
    trickWonTurnPrefix: 'Trick won — turn ',
    penaltySingular: 'penalty',
    penaltyPlural: 'penalties',
    roundEndedPrefix: 'Round ',
    roundEndedSuffix: ' finished',
    matchEnded: 'Match finished',
    newGame: 'New match',
    dumpSuccessPrefix: 'Dump all succeeded',
    dumpFailPrefix: 'Dump all failed',
    sumWord: 'sum',
    triple7Win: 'Triple 7 declared — win!',
    playerDisconnectedSuffix: ' disconnected — reconnection possible',
    playerReconnectedSuffix: ' reconnected',
    unknownPlayerReconnected: 'A player reconnected',
    playerTimedOutSuffix: ' forfeited (absent too long)',
    unknownPlayerTimedOut: 'An absent player forfeited',
    gameResynced: 'Match resynchronized',
    tournamentCancelledErrorPrefix: 'Tournament "',
    tournamentCancelledErrorSuffix: '" was cancelled by the organizer.',
    tournamentCancelledStatusPrefix: 'Tournament "',
    tournamentCancelledStatusSuffix: '" cancelled by organizer',
    notifMatchReadyTitle: 'La Mappe — Your tournament match is ready!',
    notifTablePrefix: 'Table ',
    notifTableSuffix: ' is open.',
    kickedFromRoom: 'You were removed from the room by the host.',
    notConnected: 'Not connected',
    serverTimeout: 'Server is not responding. Try again.',
    createRoomFailed: 'Unable to create the room.',
    quickMatchFailed: 'Unable to find a match.',
    soloStartFailed: 'Unable to start solo match.',
    joinRoomFailed: 'Unable to join room.',
    startGameFailed: 'Unable to start match.',
    invalidMove: 'Invalid move',
    actionFailed: 'Action unavailable.',
    noOpenRoom: 'No open table available.',
    seasonRewardUnavailable: 'Season reward unavailable.',
    gameResumed: 'Match resumed',
    dailyGiftUnavailable: 'Daily gift unavailable.',
    cosmeticUnavailable: 'Cosmetic unavailable.',
    purchaseFailed: 'Purchase failed.',
    packPurchaseFailed: 'Pack purchase failed.',
    packOpenFailed: 'Unable to open pack.',
    avatarSaveFailed: 'Unable to save photo.',
    addBotFailed: 'Unable to add bot.',
    displayNameFailed: 'Unable to update nickname.',
    accountCreateFailed: 'Unable to create account.',
    loginFailed: 'Sign in failed.',
    accountSignedIn: 'Account signed in.',
    logoutFailed: 'Unable to sign out right now.',
    signedOutGuest: 'Signed out. Guest session active.',
    deleteAccountFailed: 'Unable to delete account right now.',
    accountDeleted: 'Your account and data have been deleted.',
    createTournamentFailed: 'Unable to create tournament.',
    joinTournamentFailed: 'Unable to join tournament.',
    leaveTournamentFailed: 'Unable to leave tournament.',
    cancelTournamentFailed: 'Unable to cancel tournament.',
    startTournamentFailed: 'Unable to start tournament.',
    restartMatchFailed: 'Unable to restart match.',
    joinMatchFailed: 'Unable to join match.',
    spectateFailed: 'Unable to spectate this match.',
    updateFailed: 'Update failed.',
    sendFailed: 'Send failed.',
    kickFailed: 'Unable to remove player.',
    profileUnavailable: 'Profile unavailable.',
    noActiveRoom: 'No active room.',
  },
};

export const I18N_MESSAGES: Record<Locale, Messages> = { fr, en };
