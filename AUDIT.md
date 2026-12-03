# Audit Complet — La Mappe

> **Mode** : Audit en lecture seule (aucun fichier applicatif modifié).  
> **Méthodologie** : Chaque constat distingue ce qui a été **constaté** (lu dans le code ou exécuté en terminal) de ce qui relève d'une **hypothèse** (comportement déduit sans test E2E navigateur ou contexte produit non documenté).

---

## PHASE 0 : EXPLORATION

### Résumé exécutif (5 lignes)
1. **La Mappe** est un jeu de cartes de plis multijoueur temps réel (2 à 4 joueurs, 28 cartes de `3` à `9` sur 4 enseignes, 5 cartes distribuées par joueur) avec règles spéciales à fort enjeu (*Triple 7*, *Tout déposer ≤ 21*, *Kora / Rafale / Carnage*).
2. **Stack** : monorepo npm (`la-mappe-client` en React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + PWA ; `la-mappe-server` en Node.js/Express 4 + Socket.IO 4.8 + `bcryptjs`), servi sur le port `3000`.
3. **Architecture** : client état-machine piloté par un hook monolithique (`client/src/hooks/useGame.ts`, 2 731 lignes) avec file d'animation séquentielle, et serveur autoritaire (`server/src/game/turnManager.ts`) incluant bots (`server/src/bot/`) et tournois (`server/src/tournament/tournamentManager.ts`).
4. **Maturité** : **Prototype avancé / Pré-bêta hétérogène** — le moteur de jeu central est travaillé et commenté, mais la couche d'intégration finale présente des régressions critiques et plusieurs chantiers (« Lots H / I / J ») codés à moitié et non branchés.
5. **Point de rupture critique** : le stockage est actuellement **100 % volatil en mémoire** (`server/src/db/sqliteStore.ts`), les 5 packs de skins SVG sont des **placeholders générés**, et ~2 200 lignes d'UI (emotes, XP, intro, moments spéciaux, effets canvas) sont **du code mort jamais monté**.

---

### Hypothèses explicites
* **Public cible (hypothèse déduite du gameplay et du lexique)** : joueurs francophones occasionnels à réguliers (16–35 ans), familiers des jeux de plis rapides de type *Garçon / Mappe / Kora* (Afrique centrale / diaspora / cercles d'amis), jouant majoritairement sur smartphone en LAN/Wi-Fi ou en ligne entre connaissances. *Constaté* : interface 100 % en français, scripts Windows LAN (`Lancer-La-Mappe.bat`), affichage explicite des IP Wi-Fi au boot (`server/src/index.ts:89-97`), vocabulaire *Kora / Rafale / Carnage* (`server/src/game/specialMoves.ts`).
* **Origine du stockage en mémoire (constaté vs supposé)** : *constaté* dans `server/src/db/sqliteStore.ts:42,61-65` que `SqliteStore` est une implémentation `Map` en mémoire qui remplace `better-sqlite3` pour compatibilité conteneur ; *supposé* que l'intention d'origine du dépôt était une persistance SQLite sur disque (tous les commentaires de `server/src/index.ts:25`, `server/src/identity.ts:8` et `server/src/socket/handlers.ts:644` mentionnent encore « SQLite »).
* **Environnement d'exécution** : tests de compilation, lint, démarrage serveur HTTP et suite unitaire exécutés dans ce conteneur Linux ; aucun test interactif multi-navigateurs réel sur smartphone iOS/Android n'a été lancé (points tactiles/PWA déduits de la lecture du code).

---

### Cartographie de l'existant (constatée)

#### 1. Arborescence et points d'entrée
* **Racine** : `package.json` (workspaces `client` et `server`), `metadata.json`, `.env.example`, `.claude/launch.json`, `Lancer-La-Mappe.bat`, `Lancer-La-Mappe-En-ligne.bat`.
* **Serveur (`server/src/`)** :
  * Boot HTTP + Socket.IO + service statique `client/dist` : `server/src/index.ts`
  * Authentification & mapping sockets : `server/src/identity.ts`
  * Persistance (en mémoire) : `server/src/db/{index,types,sqliteStore}.ts`
  * Moteur de jeu : `server/src/game/{cards,rules,room,turnManager,specialMoves,trophies,elo,xp}.ts`
  * IA bots : `server/src/bot/{botBrain,botManager,botPlayer}.ts`
  * Tournois (élimination directe & round-robin) : `server/src/tournament/tournamentManager.ts`
  * Transport Socket.IO : `server/src/socket/{handlers,serialize}.ts`
  * Script de vérification : `server/src/verify-turn-manager.ts`
* **Client (`client/src/`)** :
  * Entrée : `client/src/main.tsx`, `client/src/App.tsx` (navigation par `game.appView`, aucun routeur URL)
  * État & Socket & File d'animation : `client/src/hooks/useGame.ts` (2 731 lignes)
  * Écrans : `Home.tsx`, `WaitingRoom.tsx`, `GameTable.tsx`, `TableBrowser.tsx`, `Profile.tsx`, `Leaderboard.tsx`, `Tournaments.tsx`, `TournamentLobby.tsx`, `TournamentBracket.tsx`
  * Composants de table / UI : `Card.tsx`, `HandFan.tsx`, `SeatBadge.tsx`, `BankPile.tsx`, `Timer.tsx`, `DealAnimation.tsx`, `TrickLogPanel.tsx`, `RulesPanel.tsx`, `SettingsPanel.tsx`, `SidePanel.tsx`, `SkinGallery.tsx`, `SpecialMoveOverlay.tsx`, `MiniCard.tsx`, `EmoteBubble.tsx`
  * **Composants orphelins (non importés)** : `EmoteWheel.tsx`, `MatchIntro.tsx`, `SpecialMoment.tsx`, `XpBar.tsx`, `fx/FxLayer.tsx`, `fx/useScreenShake.ts`, `utils/cosmetics.ts`
  * Styles : `styles.css` (1 904 lignes), `styles/special-move.css`, `styles/skins.css` ; **orphelins** : `styles/emotes.css`, `styles/moments.css` (plus référence fantôme à `styles/progress.css` inexistante).
  * Assets PWA & Skins : `client/public/manifest.webmanifest`, `client/public/sw.js`, `client/public/skins/{blueprint,classique,digital,losange,neon-cyberpunk}/` (5 × 30 SVG = 150 fichiers marqués `"PLACEHOLDER"`).

#### 2. État des exécutions réelles (constaté)
| Vérification | Commande / Outil | Résultat |
| :--- | :--- | :--- |
| Build complet | `npm run build` (`tsc --noEmit && vite build` + `tsc`) | **OK** |
| Linter TypeScript | `npm run lint` (`tsc --noEmit` client & server ; aucun ESLint configuré) | **OK** |
| Tests serveur | `npx tsx server/src/verify-turn-manager.ts` | **OK** (`All turn manager + persistence + tournament + ELO/grace/trophy checks passed.`) |
| Boot & Healthcheck | `GET http://127.0.0.1:3000/health` & `GET /` | **HTTP 200** (`{"ok":true,"service":"la-mappe",...}`) |
| Audit dépendances | `bun audit` | **1 vulnérabilité HIGH** (`ws >=8.0.0 <8.23.0` via `socket.io` / `socket.io-client`, `GHSA-37g9-w4hg-h9qr`) |

---

## PHASE 1 : AUDIT DEV

### 1. Failles critiques (bugs bloquants et failles de sécurité majeures)

#### C1 — Closure `userId` obsolète après `login_account` (usurpation / désynchronisation d'identité)
* **Gravité** : **Critique**
* **Preuve** : `server/src/socket/handlers.ts:690, 858-883` et `client/src/hooks/useGame.ts:2356-2358`
* **Constat** : À la connexion WebSocket, `userId` est capturé dans une constante locale (`const userId = user.userId;`). Lorsqu'un utilisateur se connecte à un compte existant via `login_account`, le handler met à jour `socket.data.userId` et `rebindSocket`, mais **tous les autres écouteurs Socket.IO (`create_room`, `play_card`, `select_cosmetic`, `disconnect`, etc.) continuent de capturer l'ancienne constante `userId` de l'invité** dans leur closure. Le client contourne le problème en faisant `socket.disconnect().connect()` (`useGame.ts:2358`), ce qui reste contournable par tout client Socket.IO modifié, et déclenche en plus un `disconnect` sur le serveur avec l'ancien `userId`. Par ailleurs, `login_account` ne vérifie pas si l'utilisateur invité était déjà dans une salle active.
```ts
// server/src/socket/handlers.ts:690 & 867-869
const userId = user.userId; // <- capturé par tous les socket.on(...) !
...
socket.on('login_account', (payload: LoginAccountPayload, ack?: (res: unknown) => void) => {
  ...
  socket.data.userId = result.userId; // <- jamais lu par les autres handlers
  rebindSocket(socket.id, result.userId);
```

#### C2 — Bugs de sortie volontaire en pleine partie dans `handlePlayerLeave` (joueurs fantômes & parties bloquées)
* **Gravité** : **Critique**
* **Preuve** : `server/src/game/turnManager.ts:1033-1087`
* **Constat** : Deux défauts graves coexistent lorsque qu'un joueur quitte volontairement (`leave_room`) pendant une partie :
  1. **Lignes 1034-1044** : Si un suiveur qui n'a pas encore joué quitte pendant `others_responding`, `resolveTurn(roomCode)` est appelé **avant** de le marquer `eliminated = true` et de vider sa main. `resolveTurn` lui fait donc auto-jouer une carte et il reste **actif** dans la partie aux plis suivants alors qu'il a quitté la table.
  2. **Lignes 1046-1065** : Si le meneur (`turn.leaderId === playerId`) quitte pendant `waiting_leader`, le code le marque éliminé et vérifie uniquement `if (active.length === 0)` (ligne 1058), **oubliant `if (active.length === 1)`** (contrairement aux lignes 1080-1081). Dans une partie à 2 joueurs, le survivant reste bloqué seul à table indéfiniment sans déclencher `finishGame`.
```ts
// server/src/game/turnManager.ts:1041-1061
if (awaitingResponse) {
  resolveTurn(roomCode); // <- player.eliminated est encore false !
  return { updated: true, roomDeleted: false };
}
if (turn && !turn.isResolving && turn.phase === 'waiting_leader' && turn.leaderId === playerId) {
  player.eliminated = true;
  ...
  const active = getActivePlayerIds(room);
  if (active.length === 0) { // <- manque `active.length === 1 => finishGame(room, active[0], 'last_trick')`
    finishGame(room, '', 'last_trick');
    return { updated: true, roomDeleted: false };
  }
```

#### C3 — `start_game` exploitable en pleine partie (redistribution forcée par l'hôte)
* **Gravité** : **Critique**
* **Preuve** : `server/src/socket/handlers.ts:1215-1233` et `server/src/game/turnManager.ts:1230-1256`
* **Constat** : Ni le handler socket `start_game`, ni `startGame(roomCode)` ne vérifient que `room.gamePhase === 'lobby'`. Un hôte perdant peut émettre `start_game` au milieu d'une manche pour redistribuer les cartes et effacer la partie en cours (contrairement à `replayGame` qui appelle `dealHands` mais qui, lui aussi, gagne à être strictement borné à `finished`). De plus, `startGame` et `replayGame` n'annulent pas un éventuel `turnTimer` ou `revealTimer` en cours avant de réinitialiser `room.turn`.
```ts
// server/src/socket/handlers.ts:1215-1226
socket.on('start_game', (payload: RoomActionPayload, ack?: (res: unknown) => void) => {
  const room = rooms[payload?.roomCode];
  if (!room) { ... }
  if (room.hostId !== userId) { ... }
  // Aucune vérification `room.gamePhase !== 'lobby'` !
  const result = startGame(payload.roomCode);
```

#### C4 — Persistance annoncée « SQLite » totalement volatile en mémoire
* **Gravité** : **Critique**
* **Preuve** : `server/src/db/sqliteStore.ts:41-73` et `server/src/index.ts:18, 24-35`
* **Constat** : Le serveur affiche une création de compte avec mot de passe, des niveaux, de l'XP, des trophées, de l'ELO, un classement et la reprise de tournois après crash (`recoverTournaments()`). En réalité, `SqliteStore` stocke tout dans 5 `Map` JavaScript en RAM : **le moindre redémarrage serveur efface 100 % des comptes, mots de passe, historiques, trophées et tournois**. C'est un mensonge produit critique vis-à-vis de l'utilisateur qui vient de s'inscrire.

---

### 2. Problèmes majeurs (architecture, sécurité, validation, code mort, cohérence)

| Catégorie | Constat | Preuve (`fichier:ligne`) | Gravité |
| :--- | :--- | :--- | :--- |
| **Code mort massif (Lot J : Emotes)** | Le backend diffuse `emote_received` pour les bots, mais **le handler `socket.on('send_emote')` n'existe même pas** côté serveur (seule l'interface `SendEmotePayload` existe). Côté client, `EmoteWheel.tsx` (444 l.) n'est jamais importé, `styles/emotes.css` (484 l.) n'est pas importé dans `styles.css`, `useGame.ts` n'écoute pas `emote_received`, et `GameTable.tsx` ne passe jamais `emote`/`mood` à `SeatBadge`. | `server/src/socket/handlers.ts:132-136, 337-390`, `client/src/components/EmoteWheel.tsx:1-444`, `client/src/styles/emotes.css:1-484`, `client/src/styles.css:1-6`, `client/src/components/GameTable.tsx:32` | **Majeur** |
| **Code mort massif (Lot I : Intro / Moments / FX)** | `MatchIntro.tsx` (326 l.), `SpecialMoment.tsx` (408 l.), `styles/moments.css` (739 l.), `fx/FxLayer.tsx` et `fx/useScreenShake.ts` ne sont **importés nulle part**. Tous les effets particules (`fx.burst`, `fx.shockwave`) appellent un singleton sans `<FxLayer />` monté dans le DOM. | `client/src/App.tsx:1-13`, `client/src/components/GameTable.tsx:1-39, 108`, `client/src/components/MatchIntro.tsx:1-326`, `client/src/components/SpecialMoment.tsx:1-408`, `client/src/fx/FxLayer.tsx:10` | **Majeur** |
| **Progression XP/Cosmétiques cassée & désynchronisée** | 1) `XpBar.tsx` (259 l.) est inutilisé ; `Profile.tsx` n'affiche ni l'XP ni le niveau du joueur (hors cadenas de `SkinGallery`) et `useGame.ts` n'écoute pas `xp_awarded` envoyé par le serveur.<br>2) Le client n'affiche que les skins (`Profile.tsx:263-268`), cachant totalement les **6 dos de cartes** et **4 thèmes de table déblocables** pourtant gérés côté serveur (`select_cosmetic`).<br>3) `utils/cosmetics.ts` (413 l., mort) définit des IDs **incompatibles** avec le serveur (`damier`, `deco`, `constellation`, `holographique` vs `quadrille`, `braise`, `astral`, `or-royal`) et pointe vers `styles/progress.css` qui **n'existe pas**.<br>4) Les 4 thèmes déblocables (`sable-royal`, `emeraude`, `ardoise`, `velours-nuit`) n'ont **aucune règle CSS** dans `styles.css` ni d'entrée dans `client/src/types.ts` / `TableBrowser.tsx`. | `client/src/components/XpBar.tsx:1-259`, `client/src/components/Profile.tsx:262-269`, `server/src/socket/handlers.ts:667-671, 767-815`, `server/src/game/xp.ts:192-299`, `client/src/utils/cosmetics.ts:15, 121-307`, `client/src/styles.css:595-672`, `client/src/types.ts:30`, `client/src/components/TableBrowser.tsx:19-24` | **Majeur** |
| **CORS Socket.IO permissif (`origin: '*'`)** | N'importe quel site web tiers visité par un joueur peut ouvrir un socket authentifié ou abuser des handlers serveur depuis le navigateur de la victime. | `server/src/index.ts:69-71` | **Majeur** |
| **Auth faible & blocage Event Loop (`bcrypt Sync`)** | Mot de passe minimum à **4 caractères** sans limite max ni règle de complexité ; utilisation de `bcrypt.hashSync` et `bcrypt.compareSync` (cost 10 = ~60–100 ms chacun) qui **bloquent le thread unique Node.js** et décalent les timers de jeu sous charge/brute-force. | `server/src/identity.ts:151-153, 168, 201`, `client/src/components/Profile.tsx:446` | **Majeur** |
| **Absence de rate-limiting & bornage DoS** | Aucun rate-limit sur `login_account` (brute-force illimité), `claim_account`, `create_room` (fuite mémoire par création infinie de salles), ni `create_tournament`. De plus, `list_leaderboard` ne borne pas `limit` (un client peut passer `limit: 1e9`), `create_room`/`join_room` ne bornent pas `playerName.length <= 20`, et `play_card` lit `payload.card` sans vérifier `payload` (crash `TypeError` potentiel si non attrapé par Socket.IO). | `server/src/socket/handlers.ts:818-821, 858, 885-890, 988-999, 1240-1241, 1309` | **Majeur** |
| **Génération pseudo-aléatoire non cryptographique** | `shuffleDeck` et `generateRoomCode` utilisent `Math.random()` au lieu de `node:crypto` (`randomInt`). Sur un jeu avec classement/trophées, un PRNG prévisible est une mauvaise pratique. | `server/src/game/cards.ts:53-60`, `server/src/game/room.ts:35-41` | **Majeur** |
| **Algorithme Round-Robin défaillant & blocage de tournoi** | 1) `generateRoundRobin` se contente de `shuffle(ids)` à chaque round : des joueurs peuvent s'affronter 3 fois pendant que d'autres ne se rencontrent jamais, avec distribution inégale des « byes ».<br>2) `join_tournament_match` exige que **100 % des joueurs assignés** cliquent pour démarrer (`everyoneIn`) sans aucun timeout ni forfait automatique : un joueur absent bloque le tournoi ad vitam æternam. | `server/src/tournament/tournamentManager.ts:450-471`, `server/src/socket/handlers.ts:1394-1401` | **Majeur** |
| **Monolithe client `useGame.ts` (2 731 lignes)** | Auth, file d'animation 11 états, horloge client/serveur, matchmaking, navigateur de tables, cosmétiques, tournois, reconnexion et 30+ listeners sont imbriqués dans un seul fichier/hook. Tout changement provoque des risques de régression transverses et empêche les tests unitaires isolés. | `client/src/hooks/useGame.ts:1-2731` | **Majeur** |
| **Assets des 5 skins = placeholders générés** | Les 150 SVG des 5 skins (`blueprint`, `classique`, `digital`, `losange`, `neon-cyberpunk`) sont des gabarits provisoires avec bandeau d'avertissement visible dans l'UI. | `client/public/skins/README.md:57-59`, `client/public/skins/classique/faces/heart-7.svg`, `client/src/components/SkinGallery.tsx:47-55` | **Majeur** |
| **Vulnérabilité `ws` (HIGH)** | `bun audit` relève `GHSA-37g9-w4hg-h9qr` (DoS par épuisement mémoire via réponses pong non bornées sur `ws < 8.23.0` embarqué par `socket.io` / `socket.io-client`). | `package-lock.json` / dépendances `socket.io@^4.8.1` | **Majeur** |
| **Feature serveur non câblée (`add_bot_to_room`)** | Le serveur expose `add_bot_to_room` pour permettre à l'hôte de combler un salon en attente avec des bots, mais le client ne l'appelle nulle part dans `WaitingRoom.tsx` ou `useGame.ts`. | `server/src/socket/handlers.ts:965-986`, `client/src/components/WaitingRoom.tsx:1-204` | **Majeur** |

---

### 3. Problèmes mineurs (dette technique, duplication, accessibilité, ergonomie code)

| Catégorie | Constat | Preuve (`fichier:ligne`) | Gravité |
| :--- | :--- | :--- | :--- |
| **Réglage `intensity` caché à l'utilisateur** | `prefs.ts`, `PrefsContext.tsx` et `styles.css` (`html[data-intensity='sober']`) gèrent l'intensité visuelle (`sober`/`normal`/`festive`), mais `SettingsPanel.tsx` n'affiche que Rythme, Sons, Volume et Vibration. | `client/src/prefs/prefs.ts:17, 29`, `client/src/components/SettingsPanel.tsx:79-175` | **Mineur** |
| **Animation de distribution rejouée à la reconnexion** | `showDeal` s'initialise à `room.gamePhase === 'playing'` au montage de `GameTable`, déclenchant `DealAnimation` même lors d'une reprise en cours de 4e pli ou d'un `F5`. | `client/src/components/GameTable.tsx:108` | **Mineur** |
| **Duplication logique règles/cartes** | `cardsEqual` et `getValidPlays` sont dupliqués entre client et serveur au lieu d'être partagés dans un package/dossier `shared/`. | `server/src/game/{cards,rules}.ts`, `client/src/utils/cards.ts:71-84` | **Mineur** |
| **Routeur absent (URL toujours `/`)** | La navigation repose sur un `switch` React (`appView`), donc le bouton « Retour » du navigateur/Android quitte la PWA ou recharge l'app au lieu de revenir à l'accueil depuis Profil, Tournois ou Tables. | `client/src/App.tsx:70-236` | **Mineur** |
| **Accessibilité (A11y) perfectible** | Très bonne base sur `SkinGallery` (`aria-disabled`), `SettingsPanel` (`role="switch"`) et `Home` (`role="alert"`), mais : contraste faible des textes `text-white/35`–`text-white/45` sur fond sombre, absence d'attribut `lang` ou de focus-trap vérifié dans `SidePanel` / overlays de fin, et dépendance à la couleur/icône seule sur certains états compacts. | `client/src/components/Home.tsx:132, 407, 418`, `client/src/components/Profile.tsx:233, 251`, `client/src/components/GameTable.tsx` | **Mineur** |
| **Couverture de tests insuffisante** | 1 seul script maison (`verify-turn-manager.ts`) sans runner (`vitest`/`node:test`), **0 test client**, **0 test socket**, et les bugs critiques C1/C2/C3 ne sont pas couverts. `npm run lint` ne fait que `tsc --noEmit` (aucun ESLint). | `server/src/verify-turn-manager.ts`, `client/package.json:11`, `server/package.json:10` | **Mineur** |
| **Détails mineurs UI/CSS** | `Home.tsx` et `WaitingRoom.tsx` affichent des emojis bruts (`⚡`, `🤖`, `🏆`, `🏅`, `👑`) au rendu hétérogène selon l'OS ; `Tournaments.tsx` utilise un nom générique au lieu de proposer l'édition rapide du pseudo comme `Home`. | `client/src/components/Home.tsx:203, 219, 395, 404`, `client/src/components/WaitingRoom.tsx:132, 137`, `client/src/components/Tournaments.tsx:101-108` | **Mineur** |

---

## PHASE 2 : AUDIT CLIENT

### Reconstitution du parcours utilisateur (d'après écrans & code)

1. **Découverte / Arrivée (`Home.tsx`)** :
   * L'utilisateur ouvre l'URL (ou lance la PWA). Le handshake Socket.IO crée automatiquement un invité anonyme avec un `deviceToken` stocké en `localStorage` — **zéro formulaire d'inscription bloquant**, très bon point.
   * L'écran d'accueil est propre mais dense : un titre élégant, un avatar initiale, un badge de rang (*Bois* + `0 Trophées`), un champ pseudo vide à remplir (sinon tous les boutons d'action sont grisés avec `disabled={!ready || !hasName}`), puis **6 actions empilées** : `Rejoindre ma partie` (si reprise), `Partie rapide`, `Jouer contre le robot`, `Tables ouvertes`, `Créer un salon` / `Rejoindre avec un code`, plus 3 boutons tertiaires (`Mon profil`, `Tournois`, `Classement`).
   * **Friction majeure de découverte** : **aucun bouton « Règles du jeu » sur l'accueil !** Un nouveau joueur qui ne connaît pas *La Mappe* (ou ses règles piégées comme *Tout déposer ≤ 21* ou *les 3 invincibles = Kora/Rafale/Carnage*) ne voit `RulesPanel` qu'une fois déjà assis dans une vraie partie (`GameTable.tsx`), avec un chrono de 40 secondes qui tourne déjà !

2. **Première partie (`WaitingRoom.tsx` → `GameTable.tsx`)** :
   * En salon privé, le gros bloc code 4 lettres « cliquer pour copier » est excellent pour jouer en vocal ou dans la même pièce. En revanche, s'il manque 1 joueur, **impossible d'ajouter un robot depuis la salle d'attente** (bien que le serveur sache le faire via `add_bot_to_room`), il faut quitter et recréer une partie solo !
   * Sur la table (`GameTable.tsx`), la sensation de jeu est le point fort : feutre texturé, cartes CSS réalistes, éventail tactile (`HandFan`) avec glisser-déposer (`useCardDrag`), chrono par joueur, log des plis (`TrickLogPanel`), bouton « Tout déposer » calculé automatiquement quand la somme ≤ 21, et overlay dramatique `SpecialMoveOverlay` sur Kora/Rafale/Carnage.
   * **Zones de confusion en partie** :
     * En arrivant en cours de partie après rafraîchissement (`F5`), une fausse animation de distribution (`DealAnimation`) se joue alors que le tour 3 est déjà en cours.
     * Les boutons d'emotes existent dans la tête des concepteurs (les bots envoient parfois des données d'emotes), mais **le joueur n'a aucune roue d'emotes ni réaction à cliquer**, et les bulles ne s'affichent jamais à la table.
     * En cas d'erreur serveur (ex. carte invalide, déconnexion), le bandeau s'affiche mais les états vides/transitions entre plis restent techniques si la connexion oscille.

3. **Usage régulier & Rétention (`Profile.tsx`, `Leaderboard.tsx`, `Tournaments.tsx`)** :
   * Le joueur revient pour monter son **Rang** (Bois → Prestige), grimper dans le **Classement ELO**, collectionner des **skins** et faire des **tournois**.
   * **Déception brutale à moyen terme** :
     * Sur son Profil, il gagne de l'XP après ses parties… **mais ne voit ni son niveau ni sa barre d'XP** ! Il doit deviner son niveau dans les cadenas de la galerie de skins (`Niveau 5 (vous : 1)`).
     * Il débloque soi-disant des dos de cartes et thèmes au fil des niveaux côté serveur, mais **aucun écran ne lui permet de les voir ou de les équiper**.
     * Les 5 skins proposés affichent un gros bandeau jaune *« Visuels provisoires : les skins utilisent des images de calage »* avec un badge `provisoire` et des dessins géométriques basiques.
     * S'il crée un compte (`Enregistrer mon compte`) puis que le serveur redémarre ou déploie une mise à jour, **son compte, ses trophées et son tournoi disparaissent complètement** (stockage mémoire).
     * En tournoi, si un adversaire s'est inscrit puis est parti manger, le match reste bloqué indéfiniment en attente sans forfait automatique.

---

### Notes Client / Utilisateur (sur 10)

| Critère | Note | Justification factuelle |
| :--- | :---: | :--- |
| **Clarté** | **5 / 10** | Interface en français soignée et carte jouable bien mise en avant, mais **aucun accès aux règles depuis l'accueil**, distinction opaque entre *Trophées / Rang* et *ELO* (dans `Leaderboard`), niveau/XP invisibles sur le profil, et boutons désactivés sans message explicite tant que le pseudo est vide. |
| **Utilité** | **6 / 10** | Répond bien au besoin central (lancer une partie à 2–4 avec code court, bots solo ou matchmaking rapide), mais la promesse « compte permanent + tournois + personnalisation » est cassée par l'absence de persistance réelle et les cosmétiques inaccessibles. |
| **Plaisir** | **7 / 10** | La table de jeu (`HandFan` + drag-and-drop + sons WebAudio + chorégraphie des plis + coups spéciaux Kora/Rafale/Carnage) est vraiment fun et tactile. Mais les skins placeholders, l'absence des emotes promises et le manque d'effets de niveau frustrent dès la 3e partie. |
| **Confiance** | **3 / 10** | **Point noir.** Perdre son compte créé par mot de passe au moindre redémarrage serveur, voir un bandeau « visuels provisoires » sur l'écran profil, et risquer des parties figées en cas de départ du meneur détruisent la confiance dès qu'on s'investit. |

---

### Synthèse des frictions & leviers

* **Ce qui manque** : règles accessibles dès l'accueil (et mini-tuto au 1er lancement), persistance réelle sur disque/BDD, barre d'XP + sélecteur complet dos/décors dans le Profil, bouton « Ajouter un robot » dans le salon d'attente, timeout/forfait automatique en tournoi, bouton « Retour » navigateur fonctionnel.
* **Ce qui est inutile / contre-productif en l'état** : afficher une galerie de 5 skins tous taggés `provisoire` en vitrine (donne une impression de chantier inachevé), et maintenir des systèmes fantômes (emotes bots émises dans le vide, préférence `intensity` sans bouton, `MatchIntro`/`SpecialMoment` morts).
* **Pourquoi je recommanderais l'app** : *« Viens on fait une Mappe, je te donne 4 lettres et on joue direct sur nos téléphones sans rien installer, les cartes glissent super bien et les Kora claquent ! »*
* **Pourquoi je l'abandonnerais** : *« J'ai créé mon compte, gagné 5 parties, monté mes trophées… et le lendemain tout était à zéro. En plus les skins sont des ébauches et notre tournoi s'est bloqué sur un absent. »*

---

## PHASE 3 : DÉBAT DEV vs CLIENT

### Demande 1 — *« Je veux ne plus jamais perdre mon compte, mes trophées et mes tournois quand le serveur redémarre ! »*
* **Client** : « C'est non négociable. Si vous me proposez un nom d'utilisateur et un mot de passe, mes stats doivent être là demain. Sinon enlevez le bouton “Enregistrer mon compte”. »
* **Dev** : « Faisable à **100 %**, coût **moyen (1 à 2 jours)**. L'interface `PersistenceStore` (`server/src/db/types.ts`) existe déjà proprement ! En revanche, dans cet environnement conteneurisé, `better-sqlite3` (natif C++) a dû être retiré car la compilation native casse ou bloque les déploiements légers. »
* **Risque / Désaccord** :
  * *Option Dev facile* : fichier JSON atomique ou `node:sqlite` intégré à Node 22+ (zéro dépendance C++ si Node ≥ 22.5) ou base managée (Postgres/Cloud SQL).
  * *Désaccord* : Le Client veut ça *avant* toute nouvelle feature ; le Dev avertit qu'une persistance fichier local restera éphémère sur certains hébergements cloud sans volume persistant, et qu'il faudra corriger en même temps la faille C1 (`login_account` closure `userId`) + passer `bcrypt` en asynchrone (`hash`/`compare`) sous peine de geler les parties à chaque connexion sur un vrai serveur.

### Demande 2 — *« Je veux comprendre les règles AVANT de lancer ma première partie, et ajouter un robot si un ami met trop de temps à rejoindre le salon. »*
* **Client** : « Sur l'accueil, j'ai cliqué sur Partie Rapide sans savoir ce que veut dire “Tout déposer ≤ 21” ni pourquoi un 3 m'a coûté un Carnage. Et dans le salon privé à 2, j'aimerais ajouter 1 bot pour jouer à 3. »
* **Dev** : « Coût **très faible (< 0,5 jour)**. `RulesPanel.tsx` existe déjà — il suffit de le rendre ouvrable depuis `Home.tsx` (sans dépendre de `GameTable`). Et côté serveur, `socket.on('add_bot_to_room')` (`handlers.ts:965`) est **déjà codé et prêt**, il manque littéralement un bouton dans `WaitingRoom.tsx` et une méthode dans `useGame.ts`. »
* **Risque / Désaccord** : Quasi aucun désaccord technique, mais le Dev signale qu'il faut décider clairement côté produit si une salle privée à laquelle l'hôte ajoute un bot bascule en « partie d'entraînement sans trophées/ELO » (`shouldSkipStatsForRoom` le fait déjà : dès qu'il y a ≥ 1 bot, aucun ELO/trophée n'est compté !). Le Client exige que ce soit écrit noir sur blanc dans `WaitingRoom.tsx` avant de cliquer sur « + Ajouter un robot », pour ne pas frustrer des amis qui pensaient jouer pour les trophées.

### Demande 3 — *« Activez tout ce qui semble déjà exister : les emotes sur la table, ma barre d'XP, les dos de cartes et les thèmes ! »*
* **Client** : « J'ai entendu dire que les bots réagissent, je gagne des trucs en fin de partie mais je ne vois ni mon niveau ni mes dos de cartes. Je veux tout ça dès cette semaine. »
* **Dev** : **Frein fort.** « C'est un piège classique : les fichiers existent (`EmoteWheel.tsx`, `XpBar.tsx`, `MatchIntro.tsx`, `SpecialMoment.tsx`, `FxLayer.tsx`, `utils/cosmetics.ts`), **mais ils ont été écrits en parallèle ou abandonnés sans contrat commun**. Par exemple, `utils/cosmetics.ts` a des IDs faux (`damier` vs `quadrille`), référence un `styles/progress.css` inexistant, et `handlers.ts` n'a même pas de listener `send_emote`. Brancher tout d'un bloc sans nettoyer va casser le build CSS, faire exploser `useGame.ts` (déjà 2 731 lignes) et générer des bugs d'états concurrents. »
* **Risque / Désaccord** : Le Client veut tout « puisque c'est déjà codé » ; le Dev refuse un branchement sauvage et impose de découper d'abord `useGame.ts`, supprimer `utils/cosmetics.ts` au profit d'un catalogue partagé serveur/client, puis réactiver lot par lot : 1) `XpBar` + dos/décors (1,5 j), 2) `EmoteWheel` + `send_emote` (1 j), 3) `FxLayer` + `SpecialMoment`/`MatchIntro` en dernier (1,5 j).

### Demande 4 — *« Remplacez les 5 skins “provisoires” par de vraies cartes illustrées dignes d'un jeu pro, tout de suite. »*
* **Client** : « Le bandeau jaune “visuels provisoires” me donne l'impression de jouer à un projet étudiant pas fini. Je veux de vrais beaux skins maintenant. »
* **Dev** : « Techniquement, le système `client/public/skins/<id>/` est déjà prêt pour recevoir de vrais SVG/WebP/PNG sans toucher au moteur (`skins.ts` et `styles/skins.css`). Mais produire 5 × 30 = **150 illustrations de cartes + 5 plateaux** de qualité commerciale ne s'improvise pas en code : soit on paie un illustrateur / on génère des sets cohérents et vérifiés à la main, soit on fait exploser le poids de la PWA (et le service worker `sw.js` met déjà les fichiers en cache). »
* **Risque / Désaccord** : Désaccord direct sur la tactique : le Client veut cacher le défaut ; le Dev propose à court terme de **ne garder que les cartes CSS natives (qui sont déjà très réussies) + 1 ou 2 skins vraiment finalisés** et de retirer les 5 packs placeholders (et donc le bandeau d'avertissement) plutôt que d'exposer du contenu inachevé.

### Demande 5 — *« En tournoi, si quelqu'un ne répond pas en 60 secondes, donnez-lui forfait automatiquement, et laissez-moi lancer la partie vite ! »*
* **Client** : « Hier on était 4, un joueur s'est déconnecté avant son match de demi-finale et tout le tournoi est resté coincé. Je veux du rythme. »
* **Dev** : « Faisable mais **risqué sur la stabilité** (coût **2 jours**). Il faut un timer d'appel par match dans `tournamentManager.ts`, gérer la reconnexion si le joueur arrive à la 59e seconde, décider du vainqueur dans des matchs à 3 ou 4 joueurs si un seul manque (démarre-t-on à N-1 joueurs ou annule-t-on sa place ?), et persister l'échéance si on garde la reprise après redémarrage. En plus, il faut réécrire `generateRoundRobin` avec un vrai calendrier de Berger pour éviter les doublons de matchs. »
* **Risque / Désaccord** : Le Client pousse pour un timer strict à 30 s ; le Dev insiste sur un **délai minimal de 90 s + bouton « Relancer / Forfait » pour l'organisateur** afin d'éviter des forfaits injustes sur réseau mobile lent.

---

## PHASE 4 : AMÉLIORATIONS

| Problème | Fichier(s) concerné(s) | Solution | Impact (1-5) | Effort (1-5) | Priorité |
| :--- | :--- | :--- | :---: | :---: | :---: |
| Closure `userId` stale après `login_account` + absence de nettoyage salle | `server/src/socket/handlers.ts:690,858-883` | Remplacer l'usage de `const userId` dans tous les handlers par un helper `currentUserId(socket)` lisant `socket.data.userId`, et quitter proprement toute salle active avant switch. | 5 | 2 | **P0** |
| Bugs `handlePlayerLeave` (suiveur non éliminé + 2 joueurs bloqué) | `server/src/game/turnManager.ts:1033-1087` | Marquer `eliminated = true` + vider la main à la Banque **avant** `resolveTurn()`, et vérifier `active.length === 1` après départ du meneur en `waiting_leader`. | 5 | 1 | **P0** |
| `start_game` exploitable en cours de partie + timers non purgés | `server/src/socket/handlers.ts:1215`, `server/src/game/turnManager.ts:1230` | Refuser `startGame` si `room.gamePhase !== 'lobby'` ; nettoyer `turnTimer`/`revealTimer` dans `dealHands`/`replayGame`. | 5 | 1 | **P0** |
| Persistance volatile en mémoire (perte totale au reboot) | `server/src/db/sqliteStore.ts`, `server/src/index.ts` | Réimplémenter `PersistenceStore` sur un backend durable sans compilation C++ fragile (ex. `node:sqlite` sur Node 22+ ou PostgreSQL/Drizzle ou snapshot atomique JSON chiffré/verrouillé en fallback). | 5 | 3 | **P0** |
| CORS `*`, `bcrypt` bloquant, mdp 4 car., pas de rate-limit ni validation payloads | `server/src/index.ts:70`, `server/src/identity.ts:151-201`, `server/src/socket/handlers.ts:818-1315` | Restreindre `cors.origin` via env var, passer à `bcrypt.hash/compare` async, exiger ≥ 8 car., rate-limiter `login_account`/`create_room`/`create_tournament`, borner `limit` & `playerName`, valider `payload?.card` et utiliser `crypto.randomInt`. | 5 | 2 | **P1** |
| Règles inaccessibles depuis l'accueil | `client/src/components/Home.tsx`, `client/src/components/RulesPanel.tsx` | Ajouter un bouton « Règles du jeu » sur `Home` ouvrant `RulesPanel` (et un bandeau « 1ère partie ? » compact). | 4 | 1 | **P1** |
| Cosmétiques déblocables cachés + IDs cassés + CSS manquants pour 4 thèmes | `client/src/components/Profile.tsx`, `client/src/utils/cosmetics.ts`, `client/src/styles.css`, `client/src/types.ts`, `client/src/components/TableBrowser.tsx` | Supprimer `utils/cosmetics.ts` obsolète, partager les IDs serveur/client, ajouter les CSS des 4 thèmes (`sable-royal`, `emeraude`, `ardoise`, `velours-nuit`) et les onglets « Dos de cartes » & « Décors » dans `Profile`. | 4 | 2 | **P1** |
| Niveau & XP invisibles + événement `xp_awarded` ignoré | `client/src/hooks/useGame.ts`, `client/src/components/Profile.tsx`, `client/src/components/XpBar.tsx`, `client/src/components/GameTable.tsx` | Écouter `xp_awarded`, afficher le niveau/barre de progression dans `Profile` et brancher `XpBar.tsx` en fin de partie (ou retour accueil). | 4 | 2 | **P1** |
| Bouton « Ajouter un robot » absent de la salle d'attente | `client/src/components/WaitingRoom.tsx`, `client/src/hooks/useGame.ts`, `server/src/socket/handlers.ts:965` | Exposer l'action `addBotToRoom()` dans `useGame.ts` et un bouton hôte dans `WaitingRoom` avec mention claire « Mode entraînement : sans trophées/ELO ». | 4 | 1 | **P1** |
| Emotes mortes côté client & `send_emote` manquant côté serveur | `server/src/socket/handlers.ts`, `client/src/hooks/useGame.ts`, `client/src/components/GameTable.tsx`, `client/src/components/EmoteWheel.tsx`, `client/src/styles.css` | Ajouter `socket.on('send_emote')` (validé avec `consumeEmoteToken`), importer `styles/emotes.css`, câbler `EmoteWheel` + `emote_received` dans `GameTable` et `SeatBadge`. | 3 | 2 | **P2** |
| Tournois : Round-Robin faussé & matchs bloqués par les absents | `server/src/tournament/tournamentManager.ts:450-510`, `server/src/socket/handlers.ts:1380-1402` | Implémenter un calendrier Round-Robin équilibré (rotation de Berger) et un compte à rebours d'entrée de match (90 s) avec forfait ou lancement partiel. | 4 | 3 | **P2** |
| Skins placeholders dévalorisants (150 SVG provisoires + bandeau warning) | `client/public/skins/`, `client/src/components/SkinGallery.tsx`, `server/src/game/xp.ts` | Retirer les 5 packs incomplets du catalogue actif tant que les vrais visuels ne sont pas livrés, ou ne publier que 1–2 packs finalisés sans étiquette `provisoire`. | 4 | 3 | **P2** |
| Monolithe `useGame.ts` (2 731 l.) + duplication `cards.ts` | `client/src/hooks/useGame.ts`, `client/src/utils/cards.ts`, `server/src/game/cards.ts` | Scinder `useGame.ts` en `useSocketSession`, `useAnimQueue`, `useTournaments`, `useRooms` et créer un module `shared/` pour cartes/règles/types. | 4 | 4 | **P2** |
| Réglage `intensity` absent + `FxLayer` / `MatchIntro` / `SpecialMoment` morts | `client/src/components/SettingsPanel.tsx`, `client/src/App.tsx`, `client/src/components/GameTable.tsx`, `client/src/styles.css` | Monter `<FxLayer />`, ajouter le sélecteur Sobre/Normal/Festif dans `SettingsPanel`, corriger `showDeal` sur reconnexion, puis intégrer `SpecialMoment` + `MatchIntro` + `styles/moments.css`. | 3 | 3 | **P2** |
| Upgrade `ws` (CVE `GHSA-37g9-w4hg-h9qr`) & mise en place Vitest + Playwright | `server/package.json`, `client/package.json`, `server/src/verify-turn-manager.ts` | Mettre à jour `socket.io` / `socket.io-client` (`ws >= 8.23.0`), migrer `verify-turn-manager.ts` vers `vitest` et ajouter tests de non-régression C1/C2/C3 + E2E 2 joueurs. | 4 | 3 | **P1** |
| Support bouton « Retour » navigateur/Android | `client/src/App.tsx`, `client/src/hooks/useGame.ts` | Synchroniser `appView` avec `window.history.pushState` / `popstate` (hors table en cours avec confirmation). | 3 | 2 | **P3** |

---

## PHASE 5 : NOUVELLES FONCTIONNALITÉS

### Indispensables

1. **Onboarding interactif en 30 secondes (« Premier pli guidé »)**
   * **Problème résolu** : Le joueur débutant découvre *Tout déposer ≤ 21*, *suivre l'enseigne* et la *Banque* sous la pression du chrono de 40 s sans avoir vu les règles à l'accueil.
   * **Utilisateur concerné** : Nouveaux joueurs (première session).
   * **Fichiers/modules à toucher** : `client/src/components/Home.tsx`, `client/src/components/RulesPanel.tsx`, nouveau `client/src/components/TutorialModal.tsx`, `client/src/prefs/prefs.ts` (flag `tutorialSeen`).
   * **Complexité** : Faible (S — 1 jour).
   * **Mesure du succès** : Baisse des abandons avant la fin de la 1re partie et réduction des coups invalides / timeouts au tour 1.

2. **Lien d'invitation directe + QR Code de salle (`?join=QXTM`)**
   * **Problème résolu** : Dicter un code à 4 lettres et ouvrir l'app puis cliquer « Rejoindre avec un code » ajoute 3 étapes inutiles entre amis ou via WhatsApp.
   * **Utilisateur concerné** : Hôtes de salons privés et joueurs mobiles sur le même Wi-Fi / groupes WhatsApp.
   * **Fichiers/modules à toucher** : `client/src/App.tsx` (lecture `URLSearchParams`), `client/src/components/WaitingRoom.tsx` (bouton « Partager le lien » + QR code SVG léger), `client/src/components/Home.tsx` (pré-ouverture du panneau code).
   * **Complexité** : Faible (S — 0,5 à 1 jour).
   * **Mesure du succès** : Taux de conversion entre création de salon privé et démarrage d'une partie à ≥ 2 humains.

3. **Système d'abandon propre (« Passer la main / Déclarer forfait ») + Notification d'hôte en pause**
   * **Problème résolu** : Aujourd'hui quitter une partie volontairement déclenche des bugs (C2) et l'absence d'action explicite laisse croire au joueur qu'il peut fermer l'onglet sans conséquence.
   * **Utilisateur concerné** : Joueurs en partie classée ou en tournoi.
   * **Fichiers/modules à toucher** : `server/src/game/turnManager.ts`, `client/src/components/GameTable.tsx` (modale de confirmation avant `onLeave` si `gamePhase === 'playing'`).
   * **Complexité** : Faible (S — 0,5 jour).
   * **Mesure du succès** : Zéro partie bloquée en `waiting_leader` ou joueur fantôme après `leave_room`.

### Différenciantes

4. **Mode « Rematch instantané & Série de manches » (Premier à 3 victoires)**
   * **Problème résolu** : Une manche de 5 plis dure ~90 secondes ; re-cliquer « Rejouer » et perdre le fil des duels entre amis casse le rythme des soirées.
   * **Utilisateur concerné** : Groupes d'amis en salon privé et compétiteurs 1v1.
   * **Fichiers/modules à toucher** : `server/src/types/game.ts` (`matchSeries`), `server/src/game/turnManager.ts`, `server/src/socket/handlers.ts`, `client/src/components/GameTable.tsx` (scorecumulé par siège dans l'overlay de fin).
   * **Complexité** : Moyenne (M — 2 jours).
   * **Mesure du succès** : Nombre moyen de manches enchaînées par session dans un même salon (`replay_game` / salon).

5. **Coach post-partie léger (« Pourquoi j'ai perdu ce pli / Kora évitable »)**
   * **Problème résolu** : Le joueur novice comprend mal pourquoi son `3` resté en main lui a coûté un *Kora* ou pourquoi il n'a pas suivi le dernier pli.
   * **Utilisateur concerné** : Joueurs casual en progression vers les rangs Argent/Or.
   * **Fichiers/modules à toucher** : `server/src/game/specialMoves.ts`, `client/src/components/TrickLogPanel.tsx`, `client/src/components/GameTable.tsx` (1 ligne d'analyse déterministe dans l'overlay de fin basée sur le `TrickRecord`, sans IA externe).
   * **Complexité** : Moyenne (M — 1,5 jour).
   * **Mesure du succès** : Rétention J+1 et taux de consultation de l'historique des plis.

6. **Profils adverses cliquables & Historique des 10 dernières parties**
   * **Problème résolu** : Le classement (`Leaderboard.tsx`) est une liste figée anonyme ; on ne peut ni consulter la fiche d'un rival ni revoir ses récentes séries de trophées.
   * **Utilisateur concerné** : Joueurs compétitifs (classement / tournois).
   * **Fichiers/modules à toucher** : `server/src/db/types.ts`, `server/src/db/sqliteStore.ts` (table `game_history`), `server/src/socket/handlers.ts` (`get_player_card`), `client/src/components/Leaderboard.tsx`, `client/src/components/Profile.tsx`.
   * **Complexité** : Moyenne (M — 2 jours).
   * **Mesure du succès** : Clics sur les lignes du classement et volume de sessions avec ≥ 3 parties classées/jour.

### Bonus

7. **Mode Spectateur sur les tables publiques et demi-finales/finales de tournoi**
   * **Problème résolu** : Les joueurs éliminés d'un tournoi attendent passivement dans `TournamentBracket.tsx` que l'autre demi-finale se termine.
   * **Utilisateur concerné** : Participants éliminés ou organisateurs de tournois.
   * **Fichiers/modules à toucher** : `server/src/socket/handlers.ts` (`spectate_room`, `sanitizeRoomForClient` avec `myHand: []` et cartes adverses masquées jusqu'à `resolving`), `client/src/components/TournamentBracket.tsx`, `client/src/components/GameTable.tsx` (mode lecture seule sans `HandFan`).
   * **Complexité** : Moyenne-Élevée (L — 3 jours).
   * **Mesure du succès** : Temps passé dans l'application entre l'élimination en tournoi et la fin du tournoi (réduction des abandons de tournoi).

---

## PHASE 6 : NOUVEAU DESIGN

### 1. Direction visuelle proposée : *« Cercle Nocturne & Tactile »*
L'identité actuelle oscille entre deux univers qui se contredisent : d'un côté un **feutre de cercle de jeu soigné** (`Cormorant Garamond` + textures grain de cuir/bois dans `styles.css`), et de l'autre des **dégradés néon cyber violet/cyan** hérités de templates SaaS sombres (`from-violet-500 to-cyan-500`) ainsi que des emojis système (`⚡`, `🤖`, `🏆`).

**Proposition** : Unifier l'application sous la direction **« Salon Privé Nocturne & Tactile »** — l'ambiance feutrée d'un vrai club de cartes moderne :
* Fond d'encre chaude très sombre (proche de `--color-ink-950`) mettant en valeur la **matière** (feutre, laiton/or mat, cartes ivoire haute lisibilité) plutôt que du néon générique.
* Conservation de la dualité typographique qui fonctionne déjà très bien : `Cormorant Garamond` pour la noblesse du titre et des valeurs de cartes/trophées + `Outfit` pour la lisibilité instantanée des contrôles tactiles.
* **Zéro emoji OS** dans les boutons et badges principaux : icônes SVG vectorielles cohérentes (trait `1.75px` arrondi) pour un rendu identique sur iOS, Android et Windows.

---

### 2. Design System (ancré sur `client/src/styles.css`)

* **Palette (évolution de `@theme` dans `styles.css:15-45`)** :
  * *Surfaces* : `--surface-obsidian: #07090d` (fond), `--surface-panel: rgba(16, 20, 28, 0.82)` (verre fumé `.glass-strong`), `--surface-elevated: rgba(255, 255, 255, 0.06)`.
  * *Accents hiérarchisés* :
    * **Or laiton (`#e6b85c`)** : action principale / meneur / trophées / victoire (remplace le dégradé violet→cyan partout sur les CTA primaires).
    * **Émeraude jeu (`#2dd4a0`)** : disponibilité / carte jouable / validation / solo bots.
    * **Cyan focal (`#38bdf8`)** : focus clavier, chronomètre normal, sélection subtile.
    * **Corail alerte (`#fb7185`)** : erreur, fin de chrono < 10 s, *Carnage*.
  * *Contraste A11y* : relever les textes secondaires de `white/40` à `white/65` minimum (`>= 4.5:1` sur `#07090d`).
* **Typographie** :
  * Display : `'Cormorant Garamond', Georgia, serif` (titres, noms de coups spéciaux, chiffres de rang/code).
  * UI / Chiffres tabulaires : `'Outfit', system-ui, sans-serif` + `font-variant-numeric: tabular-nums` obligatoire sur tous les chronos, compteurs de trophées et classements.
* **Rayons & Ombres** :
  * Cartes modales/surfaces : `20px` (`rounded-2xl`), boutons d'action : `14px`, badges compacts : `8px` ou `rounded-full` réservé uniquement aux pastilles de statut/compteur.
  * Ombres d'élévation réalistes : `0 18px 48px rgba(0, 0, 0, 0.55)` avec bordure interne `inset 0 1px 0 rgba(255, 255, 255, 0.08)` (déjà amorcé dans `.glass`).
* **Composants clés** :
  * `ActionButton` (variants `primary-gold`, `secondary-glass`, `danger-soft`, `ghost`, hauteur tactile min `48px`).
  * `CardShell` (conserver les 4 couches CSS de `Card.tsx` + `styles.css` — elles sont le bijou du projet).
  * `InlineRuleHint` / `BottomSheet` (remplace l'empilement de sous-formulaires accordéons dans `Home.tsx`).

---

### 3. Ce qu'on garde vs ce qu'on refait

| Élément existant | Décision | Raison concrète |
| :--- | :--- | :--- |
| **`Card.tsx` + couches CSS cartes + `HandFan.tsx` + `useCardDrag.ts`** | **ON GARDE (et on polit)** | L'éventail tactile, le drag-and-drop et le rendu CSS pur 4 couches des cartes sont déjà supérieurs aux placeholders SVG des dossiers `skins/`. |
| **`.felt` / `.table-frame` + 4 thèmes de base (`styles.css:595-672`)** | **ON GARDE + ON COMPLÈTE** | L'architecture à variables CSS (`--felt-base`, `--rail-grain`) est excellente ; il suffit d'ajouter les 4 palettes manquantes (`sable-royal`, `emeraude`, `ardoise`, `velours-nuit`). |
| **`SidePanel.tsx`, `TrickLogPanel.tsx`, `RulesPanel.tsx`, `SpecialMoveOverlay.tsx`** | **ON GARDE** | Structure propre, responsive et lisible. À enrichir uniquement en accessibilité (piège à focus + touche `Échap`). |
| **`Home.tsx` (hiérarchie et densité)** | **ON REFAIT** | Trop de boutons concurrents de même poids visuel, pseudo requis bloquant sans guidage, règles absentes, pas de séparation nette *Jouer* vs *Communauté*. |
| **`Profile.tsx` & `SkinGallery.tsx` & `utils/cosmetics.ts`** | **ON REFAIT** | `utils/cosmetics.ts` est à jeter. `Profile.tsx` doit afficher niveau + barre XP + 3 onglets de personnalisation (Dos de cartes CSS, Décors de table CSS, Skins illustrés quand prêts) et supprimer les visuels placeholders. |
| **`EmoteWheel.tsx` / `MatchIntro.tsx` / `SpecialMoment.tsx` / `FxLayer.tsx`** | **ON RÉPARE / BRANCHE** | Le code visuel et CSS (`emotes.css`, `moments.css`) est déjà écrit et soigné : il faut simplement le câbler proprement à `GameTable`, `App` et au serveur. |

---

### 4. Refonte des écrans clés (Mobile d'abord — `375×812` puis Desktop)

1. **`Home.tsx` (Hub en 3 zones respirantes)** :
   * **En-tête compact** : Carte identité cliquable vers Profil (Avatar + Pseudo éditable inline en 1 tap + Badge Rang + barre XP miniature + icône `? Règles` + icône `⚙ Réglages` accessibles dès l'accueil !).
   * **Action Héros unique** : Bouton principal *« Partie rapide »* (ou *« Reprendre la partie »* en priorité absolue si `hasResumableGame`).
   * **Grille Modes (2×2)** : `Contre Robots`, `Tables ouvertes`, `Créer un salon`, `Code salon` — chacun ouvrant une **feuille modale / bottom-sheet** dédiée au lieu d'étirer la carte centrale hors écran sur iPhone SE.
   * **Barre inférieure fixe (Navigation mobile)** : `Jouer` | `Tournois` | `Classement` | `Profil` (remplace les 3 boutons tertiaires perdus en bas de carte).
2. **`WaitingRoom.tsx`** :
   * En haut : Code 4 lettres + boutons 1-tap `Copier le code` et `Partager le lien`.
   * Liste des 4 sièges avec bouton direct `+ Ajouter un robot` sur les emplacements vides (hôte uniquement) et avertissement discret *« Table avec robot : pas de trophées »*.
3. **`GameTable.tsx`** :
   * Conserver la pleine hauteur `100dvh` verrouillée (`data-in-game="true"`).
   * Ajouter un déclencheur discret d'emotes (`EmoteWheel`) ancré au pouce droit au-dessus de l'éventail, et un bouton `Tout déposer` bien distinct uniquement lorsqu'éligible (avec rappel du total ex. `Somme : 19 / 21`).
4. **États vides, chargement et erreurs** :
   * *Chargement* : squelettes animés (`skeleton`) dans `TableBrowser`, `Leaderboard` et `Tournaments` au lieu d'un texte nu `Chargement…`.
   * *États vides* : illustration vectorielle + CTA direct (« Aucune table publique ouverte → Créer une table publique maintenant » dans `TableBrowser.tsx`).
   * *Erreurs / Hors-ligne* : toast non bloquant en haut d'écran avec auto-fermeture pour les erreurs légères, et bannière persistante claire + compteur de grâce uniquement lors d'une vraie perte de socket.

---

### 5. Micro-interactions clés
* **Validation de carte jouable** : léger soulèvement (`-6px`) + halo émeraude/cyan discret uniquement sur les cartes légales (`playableCards`) au tour du joueur (déjà amorcé, à adoucir en mode sobre).
* **Passage `Tout déposer`** : l'indicateur de somme de main passe progressivement au vert puis pulse doucement si `somme <= 21` pour rendre la mécanique intuitive sans lire la doc.
* **Gain de trophées / XP au retour au lobby** : interpolation chiffrée (`tabular-nums`) sur le badge trophées et remplissage fluide de `XpBar` déclenchés une seule fois après `xp_awarded` / `trophies_awarded`.

---

## PHASE 7 : ROADMAP

### Quick wins (< 1 jour)
1. Corriger **C1** (`socket.data.userId` lu dynamiquement dans `handlers.ts`), **C2** (`handlePlayerLeave` dans `turnManager.ts`) et **C3** (garde `room.gamePhase === 'lobby'` dans `startGame`).
2. Ajouter `RulesPanel` et `SettingsPanel` sur `Home.tsx`.
3. Câbler le bouton `+ Ajouter un robot` dans `WaitingRoom.tsx` vers `add_bot_to_room`.
4. Masquer le bandeau `provisoire` en retirant les packs placeholders incomplets tant que des assets définitifs ne sont pas prêts.
5. Corriger les failles simples de validation (`play_card` null-check, `playerName <= 20`, `limit` borné sur leaderboard, `crypto.randomInt` dans `cards.ts`/`room.ts`, `ws` mis à jour).

### Sprint 1 (Semaine 1–2 : Socle fiable & Expérience complète)
1. **Persistance réelle** derrière `PersistenceStore` (`node:sqlite` ou PostgreSQL) + `bcrypt` asynchrone + mots de passe ≥ 8 caractères + CORS configuré + rate-limiting socket.
2. **Suite de tests automatisés** (`vitest`) couvrant `turnManager`, `handlePlayerLeave`, `login_account`, `tournamentManager`, et migration de `verify-turn-manager.ts`.
3. **Finalisation Lot H (Progression & Cosmétiques)** : supprimer `utils/cosmetics.ts`, partager les types/catalogues `shared/`, ajouter les 4 thèmes CSS dans `styles.css`, câbler `xp_awarded` + `XpBar` + onglets Dos/Décors dans `Profile`.
4. **Refonte Mobile-First `Home.tsx`** (barre de navigation, règles accessibles, lien d'invitation `?join=`).

### Sprint 2 (Semaine 3–4 : Social, Tournois robustes & Jus visuel)
1. **Refactorisation `useGame.ts`** en hooks spécialisés (`useSocketSession`, `useAnimQueue`, `useTournamentState`) + synchronisation `history.pushState` pour le bouton Retour.
2. **Tournois fiables** : vraie rotation Round-Robin (algorithme de Berger) + timer d'entrée de match (90 s) avec forfait / lancement automatique.
3. **Finalisation Lots I & J** : ajouter `send_emote` serveur, monter `<FxLayer />`, activer `EmoteWheel`, `SpecialMoment`, `MatchIntro` et le réglage `intensity` dans `SettingsPanel` (et corriger `showDeal` sur reconnexion).
4. **Série de manches (`Best of 3/5`)** en salon privé.

### Vision long terme (Mois 2+)
1. **Vrais packs artistiques de skins** (2 à 3 collections complètes dessinées/optimisées en SVG allégés + chargement paresseux hors cache critique).
2. **Matchmaking classé par ELO** (salles publiques séparées *Détente* vs *Classé* avec file d'attente par tranche de niveau).
3. **Mode Spectateur** pour les tournois communautaires et rediffusion (« replay ») des coups spéciaux (*Kora / Rafale / Carnage*).
4. **Système d'amis / clubs** et tournois programmés récurrents avec notifications Push PWA.

---

## VERDICT : Les 3 actions à faire en premier

1. **Verrouiller les 3 bugs critiques serveur immédiatement** : corriger la closure `userId` après `login_account` (`server/src/socket/handlers.ts:690,868`), corriger `handlePlayerLeave` pour éliminer le joueur avant `resolveTurn` et terminer la partie à 1 survivant (`server/src/game/turnManager.ts:1041-1061`), et bloquer `start_game` hors phase `lobby` (`server/src/socket/handlers.ts:1215`).
2. **Remplacer le stockage mémoire par une vraie persistance durable** (`server/src/db/sqliteStore.ts`) tout en sécurisant l'auth (`bcrypt` async, rate-limiting sur `login_account`, CORS restreint) — sans cela, aucune progression ni création de compte n'a de valeur réelle.
3. **Aligner la vitrine client sur ce qui fonctionne réellement** : rendre les règles et le niveau/XP visibles dès `Home` et `Profile`, activer les dos de cartes et thèmes CSS déjà gérés par le serveur, et retirer les 5 packs de skins placeholders (ou les remplacer) plutôt que d'exposer du code mort et des bandeaux « provisoire » au joueur.
