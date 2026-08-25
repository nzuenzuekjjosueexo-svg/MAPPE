# La Mappe — jeu de cartes multijoueur

Jeu de cartes temps réel **La Mappe** (2–4 joueurs) — backend Node.js + Express + Socket.io,
frontend React + Tailwind CSS. Tout l'état du jeu et le chrono de 40 s tournent côté serveur
(anti-triche) ; le client ne reçoit que ses propres cartes.

## Prérequis

- Node.js 18+

## Lancer en local (un seul PC)

### 1. Builder le client

```bash
cd client
npm install
npm run build
```

### 2. Démarrer le serveur (il sert aussi le client)

```bash
cd server
npm install
npm run build
npm start
```

Le serveur écoute sur le port `3001` et **sert directement le client buildé**. Ouvrez
**http://localhost:3001**.

## Jouer à plusieurs sur le même Wi-Fi (façon Brawl Stars)

1. Lancez le serveur comme ci-dessus. Au démarrage, il affiche les URL LAN :

   ```
   • Wi-Fi/LAN  : http://192.168.30.169:3001   ← tapez ceci sur les téléphones
   ```

2. Sur chaque téléphone (Simon, Nordi, le vôtre…) **connecté au même Wi-Fi**, ouvrez cette URL
   dans le navigateur. Le client se connecte automatiquement via `window.location.origin`, donc
   aucune IP n'est codée en dur.
3. Un joueur **crée un salon** (un code à 4 lettres est généré). Les autres **rejoignent** avec ce
   code. 4 joueurs maximum par salon ; le 5ᵉ reçoit un message « salle pleine ».
4. L'hôte clique **Lancer la partie**.

> Astuce : pour exposer le serveur hors du réseau local, utilisez un tunnel (ngrok / localtunnel)
> et ouvrez l'URL du tunnel. `window.location.origin` fait fonctionner le tout sans config.
> Variable optionnelle `VITE_SERVER_URL` pour pointer le socket vers une autre origine en dev.

## Développement (deux serveurs séparés)

```bash
# Terminal 1 — API + sockets, rechargement à chaud
cd server && npm run dev

# Terminal 2 — Vite (HMR) sur http://localhost:5173
cd client && npm run dev
```

En dev séparé, définissez `VITE_SERVER_URL=http://localhost:3001` côté client (ou exposez les deux
via le même proxy).

## Suivre les joueurs connectés dans les logs

Le serveur journalise chaque événement de connexion dans la console :

```
[socket] connecté : 8f3kZ... (total: 3)
[room QXTM] création par Simon — 1/4 joueurs · phase=lobby · [Simon (hôte)]
[room QXTM] Nordi rejoint — 2/4 joueurs · phase=lobby · [Simon (hôte), Nordi]
[room QXTM] partie démarrée — 2/4 joueurs · phase=playing · [...]
[socket] déconnecté : 8f3kZ... (transport close)
[room QXTM] départ joueur — 1/4 joueurs · phase=playing · [Nordi (hôte)]
```

- `[socket] connecté / déconnecté` + `total` = nombre de sockets ouverts.
- `[room CODE] … — X/4 joueurs` = effectif courant d'un salon, sa phase, et la liste des joueurs
  avec leurs tags (`hôte`, `hors-ligne`, `éliminé`).

## Règles de La Mappe

- **Deck** : 28 cartes (valeurs 3→9, 4 couleurs : Cœur, Carreau, Trèfle, Pique).
- **Distribution** : 5 cartes / joueur, distribuées en 5 tours de table (une carte à la fois).
- **Tout déposer** : au début de partie ou de son tour, si la somme des 5 cartes ≤ 21 → victoire ;
  si > 21 → éliminé.
- **Triple 7** : trois « 7 » en main au départ = victoire immédiate absolue.
- **Tour simultané** : le meneur pose une carte (couleur demandée), un chrono serveur de 40 s se
  lance pour tous les autres. Ils doivent suivre la couleur s'ils l'ont (« dormir » autorisé).
- **AFK** : à l'expiration du chrono, le serveur joue automatiquement la carte valide la plus faible.
- **Résolution** : la plus haute carte de la couleur demandée gagne le pli ; son propriétaire mène
  le tour suivant, les cartes vont à la Banque.
- **Fin** : mains vides → le meneur du dernier pli gagne.

### Confidentialité des cartes

Le serveur ne diffuse **jamais** la carte d'un suiveur avant la révélation du pli : hors phase de
révélation, un client ne reçoit que sa propre carte et celle du meneur (qui fixe la couleur
demandée). Savoir **qui** a déjà joué reste public — c'est une information visible à une vraie table.

### Rythme du pli

Entre la résolution d'un pli et l'ouverture du suivant, le serveur maintient une phase
`revealing` de 2,6 s (`TRICK_REVEAL_MS`). Elle permet une chorégraphie synchronisée sur tous
les écrans — retournement séquentiel des cartes, mise en avant du gagnant, glissement vers la
Banque — et empêche les robots de jouer pendant l'animation. Chaque joueur module la vitesse
côté client (Rapide / Normal / Cinéma) sans affecter les autres.

## Écrans

| Écran | Description |
|-------|-------------|
| **Accueil** | Pseudo, partie rapide, solo contre robots, tables ouvertes, créer / rejoindre par code |
| **Tables ouvertes** | Liste des tables publiques joignables (code, effectif, joueurs, décor, compte à rebours) + « Table au hasard » |
| **Salle d'attente** | Code du salon copiable, badges joueurs, compte à rebours de démarrage auto, bouton hôte « Lancer » |
| **Plateau** | Table de feutre ovale (4 décors tirés au sort), joueurs assis autour avec anneau de chrono, cartes à vrais pips, main en éventail (glisser-déposer sur mobile), pile de Banque, compteur central |
| **Journal des plis** | Historique de la partie : couleur demandée, carte de chaque joueur, gagnant |
| **Règles** | Aide-mémoire consultable en cours de partie |
| **Réglages** | Vitesse d'animation, sons, volume, vibration |
| **Fin** | Overlay victoire avec motif de gain, rejouer, revoir les plis |

## Accessibilité et confort

- Cartes annoncées en clair (« 7 de Cœur »), navigation clavier dans la main (flèches, Entrée).
- `prefers-reduced-motion` respecté : chaque animation a un équivalent statique.
- Mobile : plein écran `100dvh`, encoches gérées via `env(safe-area-inset-*)`, aucun défilement
  de page en jeu, cibles tactiles ≥ 44 px.
- Sons synthétisés en Web Audio (aucun fichier audio) et vibration, tous deux désactivables.
