# Audit Sécurité, Firestore & Architecture — La Mappe

Ce plan présente les résultats de l’audit complet de sécurité, des règles Firestore, de l’architecture temps réel et des dépendances de **La Mappe**, ainsi que la feuille de route de correction avant mise en production. L’objectif est de supprimer les failles exploitables côté serveur et règles cloud, d’optimiser le quota Firestore et la résilience de synchronisation, et de rétablir l’intégrité complète de la suite de tests.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> **Arbitrages de sécurité et de déploiement à valider avant exécution**
> Les corrections ci-dessous durcissent la frontière de confiance entre le client, Firestore et le serveur temps réel tout en préservant l’intégralité des profils légitimes existants.

- **Périmètre d’audit confirmé** : Audit complet couvrant la sécurité applicative, les règles et schémas Firestore, l’architecture client/serveur et les dépendances.
- **Stratégie de correction confirmée** : Application directe de l’ensemble des correctifs vérifiés après validation de ce plan, accompagnée de tests de régression ciblés et d’une vérification bout-en-bout.
- **Déploiement cloud et dépendances confirmé** : Mise à jour et validation syntaxique des règles de sécurité Firestore suivies de leur redéploiement sur le projet Firebase configuré, et résolution des vulnérabilités détectées dans l’arbre de dépendances.
- **Rétrocompatibilité des skins équipés** *(Recommandé)* : La restauration cloud n’ajoutera plus automatiquement un skin envoyé par le client dans la liste des achats avant vérification d’accès ; seuls les skins déjà acquis, débloqués par palier/statistiques, ou associés au statut fondateur légitime côté serveur resteront autorisés.

---

## 1. Overview & Core Concept

- **What It Does** : Durcit de bout en bout les flux d’authentification, de synchronisation cloud Firestore, d’économie de jeu, de salles multijoueur temps réel et de mise en cache hors ligne, sans perturber l’expérience de jeu.
- **Target Audience / Persona** : Tous les joueurs de La Mappe (invités locaux, joueurs authentifiés Google/e-mail via Firebase, joueurs en tournoi ou en salle publique/privée) ainsi que l’exploitant du service.
- **Key Value** : Garantit l’intégrité de l’économie (pièces, Éclats, Paquets Mystères, skins), bloque l’accès aux salles aux comptes suspendus, élimine les fuites de quota Firestore et assure une base de code saine et entièrement vérifiée par les tests.

---

## 2. User Experience & Visual Design

- **Key User Flows** :
  - *Connexion et synchronisation cloud* : Les synchronisations Firestore suivantes évitent les lectures préalables inutiles lorsque l’état d’existence du document est déjà connu en mémoire, et appliquent un repli exponentiel plafonné en cas d’erreur réseau ou de quota au lieu de boucler indéfiniment. En cas d’échec persistant de sauvegarde cloud, un avertissement discret informe le joueur sans bloquer la partie.
  - *Boutique, Paquets Mystères et Personnalisation* : Le tirage aléatoire des améliorations et des récompenses quotidiennes utilise un générateur cryptographique côté serveur, garantissant une équité stricte. Les 31 apparences (dont les 27 packs graphiques et les 3 rendus CSS d’assiduité) restent accessibles de manière cohérente entre le client et le serveur.
  - *Modération et accès aux tables* : Un compte suspendu se voit refuser de manière uniforme la création, la connexion aléatoire, le mode bots et le mode spectateur, même sur une connexion Socket déjà ouverte au moment de la sanction.
  - *Navigation et hors-ligne (PWA)* : Le Service Worker rejette les chemins ambigus de type protocole relatif lors du rafraîchissement des ressources mises en cache.
- **Visual Identity & Theme** :
  - *Aesthetic Direction* : Studio de jeu de cartes sombre et raffiné, inspiré du feutre de table classique avec accents néon cyan et or, sans aucune altération cosmétique ou régression sur les écrans existants.
  - *Color Palette & Mood* : Préservation stricte des jetons de thème existants (`--background`, `--primary`, `--accent`, surfaces sombres translucides et badges de rareté).
  - *Typography & Hierarchy* : Hiérarchie conservée entre titres d’affichage, libellés d’interface lisibles et compteurs chiffrés à chasse fixe.
  - *Component Styling & Layout* : Aucune refonte visuelle superflue ; seul un retour d’état clair sur la synchronisation cloud en cas d’erreur persistante vient renforcer la fiabilité perçue.
- **Interactive Feedback & Motion** : Les erreurs critiques de rendu restent capturées par la barrière d’erreur racine, tandis que les échecs de synchronisation cloud cessent d’être avalés silencieusement après épuisement des tentatives de reprise.

---

## 3. Key Product Decisions & Trade-Offs

### A. Sécurité Serveur & Économie de Jeu

- **Fermeture du contournement de skins lors de la restauration cloud** *(Critique / Élevé)* :
  - *Chosen Approach* : Lors d’une restauration de profil Firebase, le serveur vérifie d’abord si le skin demandé est réellement débloqué (niveau, succès, assiduité ou clé d’achat valide déjà persistée) avant d’accepter l’équipement, et supprime l’ajout automatique de la clé d’achat pour un skin arbitraire transmis par le client.
  - *Why* : Aujourd’hui, un client authentifié peut envoyer un identifiant de skin payant ou légendaire lors de la restauration cloud et voir le serveur l’enregistrer automatiquement comme « acheté ».
  - *Alternatives Considered* : Faire confiance à la liste cloud uniquement ; écarté car le joueur est propriétaire de son document Firestore et peut modifier le contenu côté client avant l’envoi au serveur de jeu.

- **Application uniforme des suspensions sur toutes les entrées de salle** *(Moyen)* :
  - *Chosen Approach* : Ajouter le contrôle de suspension actif aux gestionnaires de partie contre bots, de salle aléatoire et de mode spectateur, à l’identique de la création, de la jonction par code et de la partie rapide.
  - *Why* : Un utilisateur suspendu après l’établissement de sa connexion Socket pouvait encore rejoindre une table aléatoire, lancer contre des bots ou observer une partie.
  - *Alternatives Considered* : Déconnecter brutalement toutes les sockets à l’instant du signalement ; conservé comme complément possible, mais la vérification à chaque point d’entrée reste indispensable.

- **Remplacement du générateur pseudo-aléatoire faible dans l’économie et les cadeaux** *(Moyen)* :
  - *Chosen Approach* : Injecter un générateur aléatoire cryptographiquement sûr par défaut dans le moteur de Paquets Mystères et le module de récompenses quotidiennes tout en conservant la possibilité d’injecter un générateur déterministe pour les tests unitaires.
  - *Why* : Le tirage des raretés, des améliorations de paquets et des récompenses journalières ne doit pas reposer sur un générateur standard prévisible.
  - *Alternatives Considered* : Tout basculer sans paramètre injectable ; écarté afin de préserver la testabilité déterministe.

### B. Firestore — Règles de Sécurité, Blueprint & Efficacité de Quota

- **Durcissement des validations de listes et objets imbriqués dans les règles Firestore** *(Moyen)* :
  - *Chosen Approach* : Compléter les validateurs de règles pour exiger les clés obligatoires, les types exacts, les expressions régulières et les bornes sur le premier élément des listes d’historique de cadeaux, des paliers de quêtes, des paquets en attente, ainsi que des listes de récompenses et paliers de saison autorisés ; synchroniser intégralement le schéma de référence JSON avec ces propriétés et contraintes ; valider avec le linter officiel puis redéployer les règles.
  - *Why* : Actuellement, l’historique de cadeaux ne vérifie pas les clés obligatoires ni les types internes, le palier de récompense de saison accepte une chaîne arbitraire jusqu’à 20 caractères au lieu de la liste fermée des 6 paliers, et le schéma JSON déclare trois champs critiques comme des objets opaques sans description de leurs champs.
  - *Alternatives Considered* : S’appuyer uniquement sur la validation TypeScript côté client ; insuffisant face à des appels directs sur l’API Firestore.

- **Réduction des lectures redondantes et repli maîtrisé de synchronisation** *(Moyen)* :
  - *Chosen Approach* : Mémoriser par utilisateur si le document de profil et le sous-document d’avatar existent déjà dans Firestore après le chargement initial afin d’exécuter directement la mise à jour ciblée sans lecture préalable systématique (avec repli sur création en cas d’absence), et remplacer la boucle de réessai infinie toutes les 2,5 secondes par un repli exponentiel plafonné remontant l’erreur en interface après échec durable.
  - *Why* : Chaque sauvegarde de profil ou d’avatar déclenche aujourd’hui une à deux lectures supplémentaires inutiles qui consomment le quota journalier gratuit de lectures, et une perte de quota ou de droits provoque des tentatives perpétuelles silencieuses.
  - *Alternatives Considered* : Utiliser une écriture aveugle avec fusion ; impossible sans conflit avec les règles d’immutabilité sur l’horodatage de création.

### C. Service Worker, Tests de Catalogue de Skins & Dépendances

- **Durcissement du filtre d’URL dans le Service Worker** *(Faible)* :
  - *Chosen Approach* : Exiger un chemin relatif strict commençant par un seul `/` (et refusant `//`, le protocole ou les caractères de contrôle) et normaliser contre l’origine courante lors du rafraîchissement des ressources et du préchargement de skins.
  - *Why* : Un contrôle limité au préfixe `/` laisse passer les URL relatives au protocole (`//hôte-externe/...`) pouvant déclencher des requêtes sortantes inattendues.
  - *Alternatives Considered* : Aucun compromis nécessaire ; la vérification stricte d’origine est sans risque.

- **Alignement du catalogue des 31 skins et correction des tests en échec** *(Architecture / Qualité)* :
  - *Chosen Approach* : Mettre à jour les assertions de la suite de tests pour refléter fidèlement l’architecture actuelle validée du catalogue : 31 skins au total, dont 27 packs graphiques complets (810 fichiers PNG/SVG sur disque) et 3 skins CSS d’assiduité sans fichiers images externes.
  - *Why* : Trois tests unitaires échouaient depuis l’ajout des 10 nouveaux packs illustrés et des 3 skins CSS d’assiduité, masquant l’état réel de conformité du projet.
  - *Alternatives Considered* : Générer des fichiers factices pour les skins purement CSS ; inutile et contre-productif par rapport à leur conception CSS native.

- **Mise à jour des dépendances vulnérables détectées par l’audit** *(Élevé / Faible)* :
  - *Chosen Approach* : Mettre à jour les paquets parents et, lorsque les vulnérabilités se situent dans des dépendances transitives profondes (bibliothèque WebSocket temps réel et transport gRPC du SDK Firebase), appliquer des résolutions de versions sûres via les mécanismes standards du gestionnaire de paquets puis ré-auditer jusqu’à zéro alerte haute ou critique résiduelle accessible.
  - *Why* : L’audit signale une vulnérabilité de déni de service par épuisement mémoire sur la couche WebSocket et deux vulnérabilités sur le client gRPC utilisé par les SDK Firebase.
  - *Alternatives Considered* : Ignorer les alertes transitives ; inacceptable pour la couche WebSocket exposée en production sur un serveur Socket.IO public.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Trust Boundaries

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ CLIENT NAVIGATEUR / PWA                                                     │
│  ├─ Interface React + Barrière d’Erreur globale                             │
│  ├─ Service Worker PWA (cache shell / assets / skins — URL même origine)    │
│  ├─ Client Socket.IO ──▶ Événements temps réel (auth, salles, jeu, shop)    │
│  └─ Client Firebase SDK (Auth + Firestore)                                  │
└───────────────┬────────────────────────────────────────┬────────────────────┘
                │ Jetons ID Firebase + Sync profil/avatar │ Flux WebSocket + HTTP
                ▼                                        ▼
┌───────────────────────────────────┐    ┌────────────────────────────────────┐
│ CLOUD FIRESTORE (Frontière Client)│    │ SERVEUR NODE / EXPRESS + SOCKET.IO │
│  ├─ Règles strictes par UID       │    │  ├─ En-têtes CSP, CORS strict, IP  │
│  ├─ /users/{uid} (progression,    │    │  ├─ Cookie session HttpOnly        │
│  │   méta paquets/saison/quêtes)  │    │  ├─ Vérif. Jeton Firebase + Bans   │
│  └─ /users/{uid}/media/avatar     │    │  ├─ Moteur Jeu / Tournois / CSPRNG │
└───────────────────────────────────┘    │  └─ Persistance SQLite / Postgres  │
                                         └────────────────────────────────────┘
```

### Data Model & State

- **Profil Joueur Serveur (Autorité Maîtresse)** : Identifiant stable, jeton d’appareil, identifiant Firebase lié, tag unique, statistiques de jeu, XP/niveau, pièces, Éclats, état des Paquets Mystères, saison mensuelle, séries quotidiennes, cosmétiques débloqués/achetés, relations d’amis et statut de modération/suspension.
- **Profil Cloud Firestore (`UserProfile` & `UserAvatarMedia`)** : Réplique privée isolée par propriétaire (`ownerId == request.auth.uid`), validée structurellement par les règles Firestore sur chaque création et mise à jour partielle, avec séparation de l’image d’avatar dans un sous-document dédié afin d’éviter de facturer le poids de l’image à chaque mise à jour de statistiques.
- **État de Synchronisation Client** : Mémorisation de la dernière empreinte synchronisée, de l’état d’existence cloud des documents (évitant les lectures redondantes) et d’un compteur de tentatives avec temporisation exponentielle et signalement utilisateur en cas d’échec persistant.

### Interactive Component & State Mapping

- **Restauration de Profil Cloud -> Serveur** : Le client transmet son jeton Firebase et sa capture cloud ; le serveur vérifie le jeton, filtre strictement les statistiques admissibles, valide l’éligibilité de chaque cosmétique/skin contre l’historique serveur vérifié (sans auto-octroi), puis renvoie l’état consolidé.
- **Entrées de Salle / Matchmaking -> Moteur de Jeu** : Toute demande d’entrée (création, code privé, partie rapide, bots, salle aléatoire, spectateur) traverse la vérification d’identité, de limite de débit et d’absence de suspension active avant de manipuler une salle.
- **Ouverture de Paquet / Récompense Quotidienne -> Économie** : Les transactions sont atomiques en base de données et s’appuient désormais sur un aléa cryptographique par défaut pour le tirage des raretés, améliorations et cadeaux.

### Verification Plan (Phase 3 après approbation)

1. Validation syntaxique et de sécurité des règles Firestore avec le linter dédié avant déploiement effectif via l’outil de déploiement Firebase.
2. Exécution des tests unitaires et d’intégration existants complétés par de nouveaux tests de régression et scénarios de preuve de correction (tentative d’auto-octroi de skin lors de la restauration cloud, accès aux salles par un compte suspendu, sécurité des chemins du Service Worker, usage CSPRNG, alignement complet du catalogue des 31 skins).
3. Vérification de l’audit des dépendances, compilation et linting client/serveur complets, et contrôle visuel et fonctionnel sur le navigateur réel avant rédaction du rapport de synthèse final.
