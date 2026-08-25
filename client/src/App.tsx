import { useCallback, useState } from 'react';
import { Home } from './components/Home';
import { WaitingRoom } from './components/WaitingRoom';
import { GameTable } from './components/GameTable';
import { Profile } from './components/Profile';
import { Leaderboard } from './components/Leaderboard';
import { TableBrowser } from './components/TableBrowser';
import { Tournaments } from './components/Tournaments';
import { TournamentLobby } from './components/TournamentLobby';
import { TournamentBracket } from './components/TournamentBracket';
import { useGame } from './hooks/useGame';
import './styles.css';

export function App() {
  const game = useGame();

  /**
   * Le pseudo saisi sur l'accueil, remonté ici pour que le navigateur de
   * tables puisse rejoindre sans repasser par l'accueil.
   */
  const [playerName, setPlayerName] = useState('');
  const name = playerName.trim() || game.account?.displayName?.trim() || '';

  const {
    setAppView,
    clearError,
    refreshProfile,
    joinRoom,
    joinRandomRoom,
    listPublicRooms,
    closeTableBrowser,
  } = game;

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

  const { selectCosmetic } = game;

  /** La galerie ne connaît que des identifiants ; le type est fixé ici. */
  const handleSelectSkin = useCallback(
    (id: string) => selectCosmetic('skin', id),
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
        onRefresh={() => game.listLeaderboard()}
        onBack={backHome}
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
        rank={game.rank}
        rankLadder={game.rankLadder}
        cosmetics={game.cosmetics}
        onLoadCosmetics={game.getCosmetics}
        onSelectSkin={handleSelectSkin}
        error={game.error}
        onBack={backHomeAndClear}
        onClearError={clearError}
        onSetDisplayName={game.setDisplayName}
        onClaimAccount={game.claimAccount}
        onLoginAccount={game.loginAccount}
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
        onClearError={clearError}
        onLeave={isTournamentMatch ? game.returnToTournament : game.leaveRoom}
        onReplay={game.replayGame}
        isTournamentMatch={isTournamentMatch}
        nextMatchRoomCode={game.pendingMatch?.roomCode ?? null}
        onReturnToTournament={game.returnToTournament}
        onJoinNextMatch={game.joinTournamentMatch}
        reconnectingPlayers={game.reconnectingPlayers}
        trophyAward={game.trophyAward}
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
      stats={game.stats}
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
      onOpenTables={game.openTableBrowser}
      onOpenTournaments={game.openTournaments}
      onOpenLeaderboard={game.openLeaderboard}
    />
  );
}
