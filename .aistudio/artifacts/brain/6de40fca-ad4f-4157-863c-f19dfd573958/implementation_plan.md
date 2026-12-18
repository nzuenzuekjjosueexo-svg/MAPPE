# Plan de correction définitive de la sauvegarde Cloud SQL & Firestore

## Diagnostic des causes racines

Les pertes constatées sur `SyntaxBlade` (retour au niveau 2 · 170 XP après avoir atteint le niveau 3), sur votre profil PC (perte du skin **Graffiti** acheté 36 éclats) et sur vos **amis** proviennent de la combinaison de **quatre anomalies concrètes** :

1. **Disque éphémère sur Render sans `DATABASE_URL`** :
   - Sur votre serveur externe Render, sans variable `DATABASE_URL` (PostgreSQL externe comme Neon/Supabase/Render Postgres), le serveur retombe sur SQLite local (`./data/la-mappe.db`), qui est effacé à chaque redémarrage/mise en veille du conteneur.
   - Par ailleurs, les correctifs locaux ici (et Cloud SQL activé ici) ne s'appliquent sur Render qu'après déploiement de ce dépôt à jour sur Render.

2. **Documents Firestore figés à une ancienne version (`PERMISSION_DENIED` silencieux)** :
   - Dans `firestore.rules`, la règle `allow update` impose `isValidUserProfile(incoming())` (`data.keys().hasOnly([31 clés exactes])`) et `incoming().createdAt == existing().createdAt`.
   - Dans `client/src/utils/cloudProfile.ts`, `saveCloudProfile` utilise `updateDoc(ref, buildProfileUpdateFields(clean))`, ce qui **conserve d'éventuels anciens champs** présents dans le document Firestore existant d'un compte ancien (comme `SyntaxBlade`). Firestore rejette alors silencieusement chaque mise à jour, figeant le profil cloud à son ancien état (`Niveau 2 · 170 XP`) pendant que les nouvelles parties ou achats ne sont jamais écrits dans Firestore.

3. **Condition de course et écrasement destructif dans `client/src/hooks/useGame.ts`** :
   - Le `useEffect` d'hydratation cloud (`lignes 3702–3894`) inclut `state.account` dans ses dépendances tout en modifiant `state.account` en plein milieu (`ligne 3834`), ce qui déclenche `cancelled = true` et annule la suite de la synchronisation.
   - Si `restore_firebase_profile` échoue ou expire (jeton manquant/erreur réseau), l'exécution continue malgré tout jusqu'à `cloudHydratedUidRef.current = firebaseUid` (`ligne 3881`), puis l'effet d'écriture (`ligne 3919`) risque d'écraser Firestore avec le profil serveur vide.
   - La sauvegarde Firestore attend un délai de `250 ms` puis s'exécute en arrière-plan sans être attendue (`await`) lors d'un achat boutique/forge, d'un paquet mystère, d'un gain d'XP ou d'un ajout d'ami : en fermant l'application juste après, le navigateur coupe la requête avant la fin des 2 allers-retours Firestore.

4. **Restauration des amis et du `playerTag` après redémarrage serveur** :
   - Sur `postgresStore.ts` et `sqliteStore.ts`, `restoreProfileSnapshot` ne réapplique `playerTag` et certaines préférences/liens d'amis que si `gamesPlayed === 0`, et la résolution des `cloud_friend_links` ne se déclenche pas si le second joueur ne repasse pas par `restore_firebase_profile`.

---

## Changements prévus

### 1. Fiabilisation du schéma et des écritures Firestore (`client/src/utils/cloudProfile.ts`, `firestore.rules`, `firebase-blueprint.json`)
- Mettre à jour `saveCloudProfile` pour :
  - Utiliser `setDoc` proprement (en conservant `createdAt` s'il existe déjà sur le document valide, ou en le réinitialisant côté serveur via `serverTimestamp()` si un document legacy doit être assaini) afin d'éliminer automatiquement tout ancien champ résiduel qui bloquerait `hasOnly(...)`.
  - Éviter le double aller-retour `getDoc` + `updateDoc` sur un profil déjà connu ou lors d'une fermeture urgente de page.
- Vérifier et ajuster `firestore.rules` (en conservant strictement l'isolation par propriétaire `request.auth.uid == userId`, la validation de schéma et la suite de tests `firestore.rules.test.ts` + ESLint `@firebase/eslint-plugin-security-rules`), puis redéployer les règles via `DeployRules`.
- Ajouter la prise en charge d'une sauvegarde immédiate/flush explicite en fin d'action critique.

### 2. Correction de la boucle d'hydratation et sauvegarde immédiate (`client/src/hooks/useGame.ts`)
- Retirer `state.account` de la liste de dépendances réactives du `useEffect` d'hydratation initiale afin d'éviter l'auto-annulation pendant `restore_firebase_profile` (se baser sur `state.connected`, `state.account?.hasFirebase`, `state.account?.userId` et `firebaseUid`).
- Empêcher formellement le passage à `cloudHydratedUidRef.current = firebaseUid` si `shouldRestoreCloudToServer` était vrai et que `restore_firebase_profile` a échoué (réessayer proprement sans jamais écraser Firestore avec un état vide).
- Déclencher une synchronisation cloud **immédiate et attendue (`await`)** à la fin des actions utilisateur critiques :
  - `purchaseCosmetic` (achat en pièces ou forge en éclats comme *Graffiti*),
  - `purchaseMysteryPack` / `openMysteryPack`,
  - `selectCosmetic`, `setDisplayName`, `claimDailyGift`, `claimSeasonReward`,
  - `sendFriendRequest` / `respondFriendRequest` et `friends_updated`,
  - `xp_awarded` / `trophies_awarded` / `coins_awarded` / `stats_updated` en fin de partie (avec `flushCloudSyncNow()` immédiat au lieu d'attendre 250 ms).

### 3. Consolidation de la restauration serveur et des amis (`server/src/db/postgresStore.ts`, `server/src/db/sqliteStore.ts`, `server/src/db/index.ts`, `client/src/utils/cloudProfileLogic.ts`)
- Dans `restoreProfileSnapshot` (PostgreSQL + SQLite) :
  - Toujours vérifier et fusionner `purchasedCosmetics`, `achievements`, `friends` et `cloud_friend_links`, même si le joueur a déjà joué une partie entre-temps (`isFreshServerProfile` faux), et permettre la résolution bidirectionnelle des amis dès l'authentification Firebase (`loginOrLinkWithFirebase` / `restoreProfileSnapshot`).
  - Veiller à ce que `purchasedCosmetics`, `coins`, `shards`, `xp` et `level` restent cohérents lorsqu'un achat a déjà été effectué en cloud (éviter qu'un conflit de champs ne réinitialise `purchasedCosmetics` ou `level`).
- Dans `server/src/db/index.ts` et `postgresStore.ts` :
  - Garantir que `DATABASE_URL` (PostgreSQL externe pour Render) gère proprement SSL (`ssl: { rejectUnauthorized: false }` pour Neon/Supabase/Render si non local) tout en conservant la connexion Cloud SQL (`SQL_HOST` / `SQL_USER` / `SQL_DB_NAME`) active ici dans AI Studio.
  - Mettre à jour `render.yaml` / `.env.example` si nécessaire sans exposer de secrets, et documenter brièvement la variable `DATABASE_URL` requise sur Render pour que Render partage la même durabilité permanente que Cloud SQL ici.

---

## Plan de vérification

1. **Tests automatisés unitaires & d'intégration** :
   - Exécuter `npm test` (incluant `cloudProfileLogic`, `security-and-db.test.ts`, `postgres-persistence.test.ts`, `shop.test.ts`, `economy.test.ts`) avec de nouveaux tests couvrant :
     - la migration/sauvegarde d'un document cloud contenant des champs legacy,
     - l'échec simulé de `restore_firebase_profile` ne devant jamais écraser le cloud,
     - l'achat de `graffiti` en éclats (`shards`) suivi d'une fermeture/réouverture et restauration complète,
     - la montée de niveau (XP -> niveau 3) et la restauration mutuelle des amis entre deux profils.
2. **Validation Firestore Rules & Lint / Build** :
   - Exécuter la validation ESLint sécurité sur `firestore.rules` + `firestore.rules.test.ts` et redéployer `firestore.rules` si modifié.
   - Exécuter `compile_applet` et `lint_applet`.
3. **Vérification bout-en-bout en direct sur le serveur connecté à Cloud SQL** :
   - Redémarrer le serveur (`restart_dev_server`) et vérifier `/health` (`backend: "postgres"`).
   - Tester en navigateur headless la création/connexion de deux profils, un match complet avec gain d'XP, un achat/équipement de skin, l'ajout d'ami et le rechargement complet pour confirmer la persistance réelle dans Cloud SQL.
