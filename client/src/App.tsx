import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Home } from './components/Home';
import { FxLayer } from './fx/FxLayer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { FriendsModal } from './components/FriendsModal';
import { PublicProfileModal } from './components/PublicProfileModal';
import { MysteryPackModal } from './components/MysteryPackModal';
import { DailyGiftModal } from './components/DailyGiftModal';
import { RulesPanel } from './components/RulesPanel';
import { SettingsPanel } from './components/SettingsPanel';
import {
  HUB_VIEWS,
  MobileBottomNav,
  MobileTopBar,
  type HubView,
} from './components/MobileAppChrome';
import type { PackKind } from './types';
import { useGame } from './hooks/useGame';
import { useI18n } from './i18n';
import { useHubSwipe } from './hooks/useHubSwipe';
import { haptics } from './utils/haptics';
import { HUB_SWIPE_TABS, normalizeHubTab } from './utils/hubSwipe';
import { applyPwaGlobalStatus, derivePwaStatus } from './utils/pwaStatusSync';
import { forceSyncPwaAssets } from './pwa';
import {
  exitNativeApp,
  initNativeChrome,
  subscribeNativeBackButton,
} from './utils/native';
import {
  clearLocalPlayerName,
  persistLocalPlayerName,
  readLocalPlayerName,
} from './utils/identityStorage';
import './styles.css';

const WaitingRoom = lazy(() =>
  import('./components/WaitingRoom').then((m) => ({ default: m.WaitingRoom })),
);
const GameTable = lazy(() =>
  import('./components/GameTable').then((m) => ({ default: m.GameTable })),
);
const Profile = lazy(() => import('./components/Profile').then((m) => ({ default: m.Profile })));
const Leaderboard = lazy(() =>
  import('./components/Leaderboard').then((m) => ({ default: m.Leaderboard })),
);
const TableBrowser = lazy(() =>
  import('./components/TableBrowser').then((m) => ({ default: m.TableBrowser })),
);
const Tournaments = lazy(() =>
  import('./components/Tournaments').then((m) => ({ default: m.Tournaments })),
);
const TournamentLobby = lazy(() =>
  import('./components/TournamentLobby').then((m) => ({ default: m.TournamentLobby })),
);
const TournamentBracket = lazy(() =>
  import('./components/TournamentBracket').then((m) => ({ default: m.TournamentBracket })),
);
const TutorialMatch = lazy(() =>
  import('./components/TutorialMatch').then((m) => ({ default: m.TutorialMatch })),
);
const CosmeticShop = lazy(() =>
  import('./components/CosmeticShop').then((m) => ({ default: m.CosmeticShop })),
);

const SUB_VIEWS = new Set(['tables', 'tournaments', 'leaderboard', 'profile', 'shop']);

export function App() {
  const game = useGame();
  const { t } = useI18n();

  /**
   * Le pseudo saisi sur l'accueil, remonté ici pour que le navigateur de
   * tables puisse rejoindre sans repasser par l'accueil.
   */
  const [playerName, setPlayerNameState] = useState<string>(() => readLocalPlayerName());
  const setPlayerName = useCallback((next: string) => {
    setPlayerNameState(next);
    persistLocalPlayerName(next);
  }, []);
  const accountDisplayName = game.account?.displayName?.trim() ?? '';
  const prevAccountNameRef = useRef<string>(accountDisplayName);
  useEffect(() => {
    const prev = prevAccountNameRef.current;
    prevAccountNameRef.current = accountDisplayName;
    if (!accountDisplayName) return;
    if (!playerName.trim() || (prev !== '' && prev !== accountDisplayName)) {
      setPlayerNameState(accountDisplayName);
      persistLocalPlayerName(accountDisplayName);
    }
  }, [accountDisplayName, playerName]);
  const name = playerName.trim() || accountDisplayName;

  /** Code de salle passé dans l'URL (`/?join=ABCD`). */
  const [initialRoomCode, setInitialRoomCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('join')?.trim().toUpperCase() ?? '';
    return /^[A-Z]{4,6}$/.test(raw) ? raw : null;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has('join')) return;
    params.delete('join');
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState({}, '', nextUrl);
  }, []);

  const consumeInitialRoomCode = useCallback(() => {
    setInitialRoomCode(null);
  }, []);

  const {
    appView,
    setAppView,
    clearError,
    refreshProfile,
    joinRoom,
    joinRandomRoom,
    listPublicRooms,
    closeTableBrowser,
    exitTournamentView,
    selectCosmetic,
    purchaseCosmetic,
    purchaseMysteryPack,
    openMysteryPack,
    openShop,
  } = game;

  /**
   * Synchronisation légère avec l'historique navigateur : le bouton Retour
   * matériel (Android) ou navigateur ramène à l'accueil depuis les écrans
   * secondaires sans recharger la page ni couper la socket.
   */
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [mysteryPackModalOpen, setMysteryPackModalOpen] = useState(false);
  const [dailyGiftOpen, setDailyGiftOpen] = useState(false);
  const [mobileDrawer, setMobileDrawer] = useState<'none' | 'rules' | 'settings'>('none');
  const [exitToastVisible, setExitToastVisible] = useState(false);
  const lastBackExitAttemptRef = useRef(0);
  const tutorialOpenRef = useRef(tutorialOpen);
  tutorialOpenRef.current = tutorialOpen;

  const prevViewRef = useRef(appView);
  const appViewRef = useRef(appView);
  appViewRef.current = appView;

  const modalStateRef = useRef({
    friendsOpen,
    mysteryPackModalOpen,
    dailyGiftOpen,
    mobileDrawer,
    hasPublicProfile: Boolean(game.publicProfile),
    hasCurrentTournament: Boolean(game.currentTournament),
    joinedViaQuickMatch: game.joinedViaQuickMatch,
    isTournamentRoom: Boolean(game.room?.tournamentId),
  });
  modalStateRef.current = {
    friendsOpen,
    mysteryPackModalOpen,
    dailyGiftOpen,
    mobileDrawer,
    hasPublicProfile: Boolean(game.publicProfile),
    hasCurrentTournament: Boolean(game.currentTournament),
    joinedViaQuickMatch: game.joinedViaQuickMatch,
    isTournamentRoom: Boolean(game.room?.tournamentId),
  };

  useEffect(() => {
    void initNativeChrome();
  }, []);

  useEffect(() => {
    if (appView === 'waiting' || appView === 'game') {
      setTutorialOpen(false);
      setMobileDrawer('none');
    }
    if (appView !== 'game' && typeof document !== 'undefined') {
      delete document.body.dataset.inGame;
    }
  }, [appView]);

  const isClaimed = Boolean(game.account?.claimed);
  const rankTier = game.rank?.tier ?? null;
  const gamePhase = game.room?.gamePhase ?? null;
  const hasPendingTournamentMatch = Boolean(game.pendingMatch);

  useEffect(() => {
    const status = derivePwaStatus({
      appView: game.appView,
      isClaimed,
      rankTier,
      gamePhase,
      isMyTurn: game.isMyTurn,
      reconnecting: game.reconnecting,
      hasPendingTournamentMatch,
      tutorialOpen,
    });
    const { changed, manifestUrl } = applyPwaGlobalStatus(status);
    if (changed) {
      forceSyncPwaAssets(status.statusKey, manifestUrl);
    }
  }, [
    game.appView,
    isClaimed,
    rankTier,
    gamePhase,
    game.isMyTurn,
    game.reconnecting,
    hasPendingTournamentMatch,
    tutorialOpen,
  ]);

  useEffect(() => {
    const prev = prevViewRef.current;
    prevViewRef.current = appView;
    if (typeof window === 'undefined') return;
    if (SUB_VIEWS.has(appView) && !SUB_VIEWS.has(prev)) {
      if (window.history.state?.view !== appView) {
        window.history.pushState({ view: appView }, '');
      }
    }
  }, [appView]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      if (tutorialOpenRef.current) {
        setTutorialOpen(false);
        return;
      }
      const cur = appViewRef.current;
      if (!SUB_VIEWS.has(cur)) return;
      if (cur === 'tables') closeTableBrowser();
      else if (cur === 'tournaments' && modalStateRef.current.hasCurrentTournament) {
        exitTournamentView();
      } else {
        clearError();
        setAppView('home');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [clearError, closeTableBrowser, exitTournamentView, setAppView]);

  useEffect(() => {
    let toastTimer: number | null = null;
    const unsub = subscribeNativeBackButton(() => {
      const m = modalStateRef.current;
      if (m.hasPublicProfile) {
        game.closePublicProfile();
        return;
      }
      if (m.friendsOpen) {
        setFriendsOpen(false);
        return;
      }
      if (m.mysteryPackModalOpen) {
        setMysteryPackModalOpen(false);
        return;
      }
      if (m.dailyGiftOpen) {
        setDailyGiftOpen(false);
        return;
      }
      if (m.mobileDrawer !== 'none') {
        setMobileDrawer('none');
        return;
      }
      if (tutorialOpenRef.current) {
        setTutorialOpen(false);
        return;
      }
      const cur = appViewRef.current;
      if (cur === 'waiting') {
        if (m.isTournamentRoom) void game.returnToTournament();
        else if (m.joinedViaQuickMatch) void game.cancelQuickMatch();
        else void game.leaveRoom();
        return;
      }
      if (SUB_VIEWS.has(cur)) {
        if (cur === 'tables') closeTableBrowser();
        else if (cur === 'tournaments' && m.hasCurrentTournament) exitTournamentView();
        else {
          clearError();
          setAppView('home');
        }
        return;
      }
      const now = Date.now();
      if (now - lastBackExitAttemptRef.current < 2000) {
        void exitNativeApp();
        return;
      }
      lastBackExitAttemptRef.current = now;
      setExitToastVisible(true);
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => setExitToastVisible(false), 2000);
    });
    return () => {
      unsub();
      if (toastTimer !== null) window.clearTimeout(toastTimer);
    };
  }, [clearError, closeTableBrowser, exitTournamentView, game, setAppView]);

  const handleJoinTable = useCallback(
    (code: string) => {
      void joinRoom(code, name);
    },
    [joinRoom, name],
  );

  const handleRandomTable = useCallback(() => {
    void joinRandomRoom(name);
  }, [joinRandomRoom, name]);

  const handleRefreshTables = useCallback(() => {
    void listPublicRooms();
  }, [listPublicRooms]);

  const handleSelectSkin = useCallback(
    (id: string) => selectCosmetic('skin', id),
    [selectCosmetic],
  );

  const handlePurchaseSkin = useCallback(
    (id: string, currency: 'coins' | 'shards' = 'coins') =>
      purchaseCosmetic('skin', id, currency),
    [purchaseCosmetic],
  );

  const handlePurchaseMysteryPack = useCallback(
    (kind: PackKind) => purchaseMysteryPack(kind),
    [purchaseMysteryPack],
  );

  const openMysteryPacks = useCallback(() => {
    clearError();
    setMysteryPackModalOpen(true);
  }, [clearError]);

  const handleSelectCardBack = useCallback(
    (id: string) => selectCosmetic('card_back', id),
    [selectCosmetic],
  );

  const handleSelectTableTheme = useCallback(
    (id: string | null) => selectCosmetic('table_theme', id),
    [selectCosmetic],
  );

  const handleSelectNameStyle = useCallback(
    (id: string) => selectCosmetic('name_style', id),
    [selectCosmetic],
  );

  const handleSelectPlayerTitle = useCallback(
    (id: string) => selectCosmetic('player_title', id),
    [selectCosmetic],
  );

  const handleSelectAvatarFrame = useCallback(
    (id: string) => selectCosmetic('avatar_frame', id),
    [selectCosmetic],
  );

  const handleSelectBattleBanner = useCallback(
    (id: string) => selectCosmetic('battle_banner', id),
    [selectCosmetic],
  );

  const handleSelectBattleStat = useCallback(
    (id: string) => selectCosmetic('battle_stat', id),
    [selectCosmetic],
  );

  const handleSelectTrickFx = useCallback(
    (id: string) => selectCosmetic('trick_fx', id),
    [selectCosmetic],
  );

  const openProfile = useCallback(() => {
    clearError();
    void refreshProfile();
    setAppView('profile');
  }, [clearError, refreshProfile, setAppView]);

  const backHome = useCallback(() => setAppView('home'), [setAppView]);

  const backHomeAndClear = useCallback(() => {
    clearError();
    setAppView('home');
  }, [clearError, setAppView]);

  const openTutorial = useCallback(() => {
    clearError();
    if (typeof window !== 'undefined' && window.history.state?.view !== 'tutorial') {
      window.history.pushState({ view: 'tutorial' }, '');
    }
    setTutorialOpen(true);
  }, [clearError]);

  const closeTutorial = useCallback(() => {
    setTutorialOpen(false);
  }, []);

  const [hubSlideDir, setHubSlideDir] = useState<'none' | 'left' | 'right'>('none');
  const [hubSlideSeq, setHubSlideSeq] = useState(0);

  const navigateHubView = useCallback(
    (target: HubView, explicitDirection?: -1 | 1) => {
      const fromTab = normalizeHubTab(appViewRef.current);
      const toTab = normalizeHubTab(target);
      if (explicitDirection !== undefined) {
        setHubSlideDir(explicitDirection > 0 ? 'right' : 'left');
        setHubSlideSeq((n) => n + 1);
      } else if (fromTab && toTab && fromTab !== toTab) {
        const fromIdx = HUB_SWIPE_TABS.indexOf(fromTab);
        const toIdx = HUB_SWIPE_TABS.indexOf(toTab);
        setHubSlideDir(toIdx > fromIdx ? 'right' : 'left');
        setHubSlideSeq((n) => n + 1);
      }

      clearError();
      if (target === 'home') {
        if (appViewRef.current === 'tables') closeTableBrowser();
        else setAppView('home');
        return;
      }
      if (target === 'tables') {
        void game.openTableBrowser();
        return;
      }
      if (target === 'tournaments') {
        void game.openTournaments();
        return;
      }
      if (target === 'leaderboard') {
        void game.openLeaderboard();
        return;
      }
      if (target === 'shop') {
        void openShop();
        return;
      }
      if (target === 'profile') {
        openProfile();
      }
    },
    [clearError, closeTableBrowser, exitTournamentView, game, openProfile, openShop, setAppView],
  );

  const hasOpenOverlay =
    friendsOpen ||
    mysteryPackModalOpen ||
    dailyGiftOpen ||
    mobileDrawer !== 'none' ||
    Boolean(game.publicProfile) ||
    Boolean(game.appView === 'tournaments' && game.currentTournament);

  const handleHubSwipeNavigate = useCallback(
    (target: HubView, direction: -1 | 1) => {
      haptics.buzz('select');
      navigateHubView(target, direction);
    },
    [navigateHubView],
  );

  const renderScreen = () => {
    if (tutorialOpen) {
      return (
        <TutorialMatch
          playerName={name}
          cardBack={game.cosmetics?.selectedCardBack}
          skin={game.cosmetics?.selectedSkin}
          canStartVsBots={game.connected}
          onExit={closeTutorial}
          onStartVsBots={() => {
            setTutorialOpen(false);
            void game.playVsBots(name || 'Joueur', 1);
          }}
        />
      );
    }

    if (game.appView === 'tables') {
      return (
        <TableBrowser
          rooms={game.publicRooms}
          loading={game.publicRoomsLoading}
          lastUpdated={game.publicRoomsUpdatedAt}
          playerName={name}
          connected={game.connected}
          error={game.error}
          onRefresh={handleRefreshTables}
          onJoin={handleJoinTable}
          onRandom={handleRandomTable}
          onBack={closeTableBrowser}
          onClearError={clearError}
        />
      );
    }

    if (game.appView === 'tournaments') {
      const snapshot = game.currentTournament;
      if (snapshot && game.playerId) {
        if (snapshot.tournament.status === 'registration') {
          return (
            <TournamentLobby
              snapshot={snapshot}
              playerId={game.playerId}
              error={game.error}
              onStart={game.startTournament}
              onLeave={game.leaveTournament}
              onCancel={game.cancelTournament}
              onBack={game.exitTournamentView}
              onClearError={clearError}
            />
          );
        }
        return (
          <TournamentBracket
            snapshot={snapshot}
            playerId={game.playerId}
            pendingMatch={game.pendingMatch}
            error={game.error}
            onJoinMatch={game.joinTournamentMatch}
            onSpectateMatch={(code) => {
              void game.spectateRoom(code);
            }}
            onRestartMatch={game.restartTournamentMatch}
            onCancel={game.cancelTournament}
            onBack={game.exitTournamentView}
            onClearError={clearError}
          />
        );
      }
      return (
        <Tournaments
          tournaments={game.tournaments}
          displayName={game.account?.displayName ?? playerName}
          onSaveDisplayName={game.setDisplayName}
          error={game.error}
          onRefresh={game.listTournaments}
          onCreate={game.createTournament}
          onJoin={game.joinTournament}
          onView={game.getTournament}
          onBack={backHome}
          onClearError={clearError}
        />
      );
    }

    if (game.appView === 'leaderboard') {
      return (
        <Leaderboard
          connected={game.connected}
          entries={game.leaderboard}
          currentUserId={game.playerId}
          season={game.season}
          seasonTiers={game.seasonTiers}
          seasonState={game.stats?.seasonState ?? null}
          trophies={game.stats?.trophies ?? 0}
          onClaimSeasonReward={game.claimSeasonReward}
          onOpenMysteryPacks={openMysteryPacks}
          onSelectPlayer={(uid) => {
            void game.openPublicProfile(uid);
          }}
          onRefresh={() => game.listLeaderboard()}
          onBack={backHome}
        />
      );
    }

    if (game.appView === 'shop') {
      return (
        <CosmeticShop
          connected={game.connected}
          coins={game.stats?.coins ?? game.cosmetics?.coins ?? 0}
          shards={game.stats?.shards ?? game.cosmetics?.shards ?? 0}
          level={game.progression?.level ?? game.stats?.level ?? 1}
          cosmetics={game.cosmetics}
          error={game.error}
          onLoadCosmetics={game.getCosmetics}
          onPurchaseSkin={handlePurchaseSkin}
          onPurchaseMysteryPack={handlePurchaseMysteryPack}
          onOpenMysteryPacks={openMysteryPacks}
          onSelectSkin={handleSelectSkin}
          onClearError={clearError}
          onBack={backHomeAndClear}
        />
      );
    }

    if (game.appView === 'profile') {
      return (
        <Profile
          connected={game.connected}
          displayName={game.account?.displayName ?? ''}
          account={game.account}
          stats={game.stats}
          progression={game.progression}
          rank={game.rank}
          rankLadder={game.rankLadder}
          cosmetics={game.cosmetics}
          dailyGiftStatus={game.dailyGiftStatus}
          friendsOverview={game.friends}
          currentRoomCode={game.roomCode}
          matchHistory={game.matchHistory}
          onLoadMatchHistory={game.loadMatchHistory}
          onInspectPlayer={(uid) => {
            void game.openPublicProfile(uid);
          }}
          onRefreshFriends={game.listFriends}
          onSearchPlayers={game.searchPlayers}
          onSendFriendRequest={game.sendFriendRequest}
          onRespondFriendRequest={game.respondFriendRequest}
          onInviteFriendToRoom={game.inviteFriendToRoom}
          onSpectateRoom={game.spectateRoom}
          onLoadCosmetics={game.getCosmetics}
          onSelectCardBack={handleSelectCardBack}
          onSelectTableTheme={handleSelectTableTheme}
          onSelectSkin={handleSelectSkin}
          onOpenShop={openShop}
          onOpenDailyGift={() => setDailyGiftOpen(true)}
          onSelectNameStyle={handleSelectNameStyle}
          onSelectPlayerTitle={handleSelectPlayerTitle}
          onSelectAvatarFrame={handleSelectAvatarFrame}
          onSelectBattleBanner={handleSelectBattleBanner}
          onSelectBattleStat={handleSelectBattleStat}
          onSelectTrickFx={handleSelectTrickFx}
          onSetAvatar={game.setAvatar}
          error={game.error}
          onBack={backHomeAndClear}
          onClearError={clearError}
          onSetDisplayName={game.setDisplayName}
          onClaimAccount={game.claimAccount}
          onLoginAccount={game.loginAccount}
          onFirebaseAuth={game.authenticateWithFirebase}
          onLogoutAccount={async () => {
            const ok = await game.logoutAccount();
            if (ok) {
              clearLocalPlayerName();
              setPlayerNameState('');
            }
            return ok;
          }}
          onExportData={game.exportMyData}
          onDeleteAccount={async () => {
            const ok = await game.deleteAccount();
            if (ok) {
              clearLocalPlayerName();
              setPlayerNameState('');
            }
            return ok;
          }}
        />
      );
    }

    if (game.appView === 'waiting' && game.room && game.playerId) {
      const isTournamentMatch = Boolean(game.room.tournamentId);
      return (
        <WaitingRoom
          room={game.room}
          playerId={game.playerId}
          error={game.error}
          joinedViaQuickMatch={game.joinedViaQuickMatch}
          autoStartSecondsLeft={game.autoStartSecondsLeft}
          onStart={game.startGame}
          onAddBot={game.addBotToRoom}
          onSetSeriesTarget={game.setSeriesTarget}
          onSetRoomVariants={game.setRoomVariants}
          onKickPlayer={game.kickPlayer}
          onOpenFriends={() => setFriendsOpen(true)}
          lobbyChatMessages={game.lobbyChatMessages}
          onSendLobbyChat={game.sendLobbyChat}
          onInspectPlayer={(uid) => {
            void game.openPublicProfile(uid);
          }}
          onLeave={isTournamentMatch ? game.returnToTournament : game.leaveRoom}
          onCancelQuickMatch={game.cancelQuickMatch}
          onClearError={clearError}
        />
      );
    }

    if (game.appView === 'game' && game.room && game.playerId) {
      const isTournamentMatch = Boolean(game.room.tournamentId);
      return (
        <GameTable
          room={game.room}
          playerId={game.playerId}
          display={game.display}
          timerEndsAt={game.timerEndsAt}
          timerDurationMs={game.timerDurationMs}
          error={game.error}
          handCards={game.handCards}
          playableCards={game.playableCards}
          isMyTurn={game.isMyTurn}
          onPlayCard={game.playCard}
          onDumpAll={game.dumpAll}
          onDeclareTriple7={game.declareTriple7}
          onClearError={clearError}
          onLeave={isTournamentMatch ? game.returnToTournament : game.leaveRoom}
          onReplay={game.replayGame}
          onToggleRematchReady={game.toggleRematchReady}
          onInspectPlayer={(uid) => {
            void game.openPublicProfile(uid);
          }}
          isTournamentMatch={isTournamentMatch}
          nextMatchRoomCode={game.pendingMatch?.roomCode ?? null}
          onReturnToTournament={game.returnToTournament}
          onJoinNextMatch={game.joinTournamentMatch}
          reconnectingPlayers={game.reconnectingPlayers}
          trophyAward={game.trophyAward}
          xpAward={game.xpAward}
          coinAward={game.coinAward}
          mysteryPackAward={game.mysteryPackAward}
          postMatchInsights={game.gameOver?.postMatchInsights ?? game.room.postMatchInsights ?? null}
          seatEmotes={game.seatEmotes}
          onSendEmote={game.sendEmote}
          connected={game.connected}
          disconnectedAt={game.disconnectedAt}
          graceMs={game.graceMs}
        />
      );
    }

    return (
      <Home
        connected={game.connected}
        displayName={game.account?.displayName ?? ''}
        account={game.account}
        stats={game.stats}
        level={game.progression?.level ?? game.stats?.level}
        initialRoomCode={initialRoomCode}
        onConsumeInitialRoomCode={consumeInitialRoomCode}
        rank={game.rank}
        hasResumableGame={game.hasResumableGame}
        onRejoinGame={game.rejoinGame}
        error={game.error}
        playerName={playerName}
        onPlayerNameChange={setPlayerName}
        onQuickMatch={game.quickMatch}
        onPlayVsBots={game.playVsBots}
        onCreateRoom={game.createRoom}
        onJoinRoom={game.joinRoom}
        onClearError={clearError}
        onOpenProfile={openProfile}
        onOpenShop={openShop}
        onOpenMysteryPacks={openMysteryPacks}
        dailyGiftStatus={game.dailyGiftStatus}
        onOpenDailyGift={() => setDailyGiftOpen(true)}
        onOpenTables={game.openTableBrowser}
        onOpenTournaments={game.openTournaments}
        onOpenLeaderboard={game.openLeaderboard}
        onOpenFriends={() => setFriendsOpen(true)}
        incomingFriendCount={game.friends?.incoming.length ?? 0}
        onStartTutorial={openTutorial}
        onFirebaseAuth={game.authenticateWithFirebase}
        onClaimAccount={game.claimAccount}
        onLoginAccount={game.loginAccount}
        onLogoutAccount={async () => {
          const ok = await game.logoutAccount();
          if (ok) {
            clearLocalPlayerName();
            setPlayerNameState('');
          }
          return ok;
        }}
      />
    );
  };

  useEffect(() => {
    if (game.appView === 'waiting') {
      void import('./components/GameTable');
    }
  }, [game.appView]);

  const showMobileHubChrome = !tutorialOpen && HUB_VIEWS.has(game.appView);
  const hubSwipeRef = useHubSwipe({
    enabled: showMobileHubChrome && !hasOpenOverlay,
    activeView: game.appView,
    connected: game.connected,
    onNavigate: handleHubSwipeNavigate,
  });

  const hubSlideClass =
    hubSlideDir === 'right'
      ? 'hub-slide-in-right'
      : hubSlideDir === 'left'
        ? 'hub-slide-in-left'
        : '';

  return (
    <>
      {showMobileHubChrome && (
        <MobileTopBar
          activeView={game.appView}
          playerName={playerName}
          account={game.account}
          rank={game.rank}
          level={game.progression?.level ?? game.stats?.level ?? 1}
          xpProgress={game.progression}
          coins={game.stats?.coins ?? game.cosmetics?.coins ?? 0}
          shards={game.stats?.shards ?? game.cosmetics?.shards ?? 0}
          connected={game.connected}
          incomingFriendCount={game.friends?.incoming.length ?? 0}
          onNavigate={navigateHubView}
          onBackFromTables={closeTableBrowser}
          onOpenFriends={() => setFriendsOpen(true)}
          onOpenRules={() => setMobileDrawer('rules')}
          onOpenSettings={() => setMobileDrawer('settings')}
        />
      )}

      <div
        ref={hubSwipeRef}
        className={showMobileHubChrome ? 'mobile-hub-shell' : undefined}
      >
        <div
          key={showMobileHubChrome ? `${game.appView}-${hubSlideSeq}` : undefined}
          className={showMobileHubChrome ? hubSlideClass : undefined}
        >
          <Suspense fallback={null}>{renderScreen()}</Suspense>
        </div>
      </div>

      {showMobileHubChrome && (
        <MobileBottomNav
          activeView={game.appView}
          connected={game.connected}
          pendingPacksCount={
            game.stats?.economy?.pendingPacks?.length ??
            game.cosmetics?.economy?.pendingPacks?.length ??
            0
          }
          hasPendingSeasonReward={Boolean(game.stats?.seasonState?.pendingReward)}
          dailyGiftAvailable={game.dailyGiftStatus?.canClaimToday !== false}
          onNavigate={navigateHubView}
        />
      )}

      <FxLayer />
      <OfflineIndicator />

      <RulesPanel
        open={mobileDrawer === 'rules'}
        onClose={() => setMobileDrawer('none')}
        onStartTutorial={() => {
          setMobileDrawer('none');
          openTutorial();
        }}
      />
      <SettingsPanel
        open={mobileDrawer === 'settings'}
        onClose={() => setMobileDrawer('none')}
      />

      <FriendsModal
        open={friendsOpen}
        connected={game.connected}
        playerTag={game.account?.playerTag}
        overview={game.friends}
        currentRoomCode={game.roomCode}
        onClose={() => setFriendsOpen(false)}
        onRefresh={game.listFriends}
        onSearchPlayers={game.searchPlayers}
        onSendRequest={game.sendFriendRequest}
        onRespondRequest={game.respondFriendRequest}
        onInviteToRoom={game.inviteFriendToRoom}
        onSpectateRoom={game.spectateRoom}
        onInspectProfile={(id) => {
          setFriendsOpen(false);
          void game.openPublicProfile(id);
        }}
      />

      <PublicProfileModal
        profile={game.publicProfile}
        loading={game.publicProfileLoading}
        selfUserId={game.playerId}
        onClose={game.closePublicProfile}
        onAddFriend={game.sendFriendRequest}
        onRespondFriend={game.respondFriendRequest}
        onReportPlayer={game.reportPlayer}
        onInspectPlayer={(uid) => {
          void game.openPublicProfile(uid);
        }}
      />

      <MysteryPackModal
        open={mysteryPackModalOpen}
        connected={game.connected}
        pendingPacks={
          game.stats?.economy?.pendingPacks ?? game.cosmetics?.economy?.pendingPacks ?? []
        }
        onOpenPack={openMysteryPack}
        onEquipSkin={handleSelectSkin}
        onOpenShop={openShop}
        onClose={() => setMysteryPackModalOpen(false)}
      />

      <DailyGiftModal
        open={dailyGiftOpen}
        connected={game.connected}
        dailyGiftStatus={game.dailyGiftStatus}
        onClaimDailyGift={game.claimDailyGift}
        onOpenMysteryPacks={openMysteryPacks}
        onClose={() => setDailyGiftOpen(false)}
      />

      {exitToastVisible &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="status"
            className="fixed left-1/2 -translate-x-1/2 bottom-[calc(4.75rem+var(--sab))] z-[90] px-4 py-2 rounded-full bg-[#1b1f2c]/95 border border-white/15 text-xs font-semibold text-slate-100 shadow-2xl whitespace-nowrap"
          >
            {t.app.pressAgainToExit}
          </div>,
          document.body,
        )}

      {game.roomInvite &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="status"
            className="fixed bottom-[calc(4.5rem+var(--sab))] lg:bottom-4 right-[calc(1rem+var(--sar))] z-50 max-w-sm rounded-2xl bg-[#151822]/95 backdrop-blur-md border border-[#00D4FF]/45 p-4 shadow-2xl animate-pop-in space-y-2.5"
          >
            <p className="text-xs font-bold text-slate-50">
              {game.roomInvite.fromName} {t.app.inviteToTable} ({game.roomInvite.roomCode})
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={game.dismissRoomInvite}
                className="btn-secondary min-h-[34px] px-3 rounded-lg text-xs"
              >
                {t.app.ignore}
              </button>
              <button
                type="button"
                onClick={() => void game.acceptRoomInvite(name || t.common.guest)}
                className="btn-primary flex-1 min-h-[34px] px-3 rounded-lg text-xs"
              >
                {t.app.join}
              </button>
            </div>
          </div>,
          document.body,
        )}

      {game.dailyQuestBanner &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="status"
            className="fixed top-[calc(3.85rem+var(--sat))] lg:top-4 right-[calc(1rem+var(--sar))] z-50 max-w-sm rounded-2xl bg-[#151822]/95 backdrop-blur-md border border-emerald-400/45 p-4 shadow-2xl animate-pop-in space-y-2"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-emerald-300">
                  {game.dailyQuestBanner.firstWinTriggered
                    ? t.app.firstWinDay
                    : t.app.dailyQuestCompleted}
                </p>
                <p className="text-xs text-slate-200 mt-0.5">
                  +{game.dailyQuestBanner.bonusXp} XP
                  {game.dailyQuestBanner.bonusTrophies > 0
                    ? ` · +${game.dailyQuestBanner.bonusTrophies} ${t.app.trophiesWord}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={game.dismissDailyQuestBanner}
                className="btn-secondary min-h-[30px] px-2.5 rounded-lg text-[0.7rem]"
              >
                {t.common.close}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
