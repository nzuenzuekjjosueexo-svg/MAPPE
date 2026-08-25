# Assets des skins — La Mappe

Cinq directions artistiques. Chaque skin est un dossier `skins/<id>/` contenant
**30 fichiers**, tous chargés localement (aucune requête externe) :

```
skins/<id>/
  faces/heart-3.svg  …  faces/spade-9.svg   28 faces, une par carte
  back.svg                                   le dos, commun
  table.svg                                  la surface du plateau
```

## Nommage des faces

Le nom d'une face est **exactement l'identifiant serveur de la carte** :
`<couleur>-<rang>` avec couleur ∈ {`heart`, `diamond`, `club`, `spade`} et
rang ∈ 3…9. Exemples : `heart-7.svg`, `club-3.svg`, `spade-9.svg`.

Aucune table de correspondance n'est maintenue nulle part : c'est l'identifiant
du moteur qui sert de nom de fichier.

## Les cinq directions

| id               | Direction                  | Dominantes                    | Face   |
|------------------|----------------------------|-------------------------------|--------|
| `blueprint`      | Blueprint géométrique      | gris clair, bleu-gris, noir   | claire |
| `classique`      | Classique rouge et noir    | blanc, rouge #c1121f, bois    | claire |
| `losange`        | Minimaliste losange rouge  | blanc, rouge #e02020          | claire |
| `digital`        | Digital 7-segments néon    | noir, une teinte par enseigne | sombre |
| `neon-cyberpunk` | Néon Cyberpunk synthwave   | noir, cyan #67e8f9, magenta   | sombre |

## Remplacer les placeholders

1. Déposer les fichiers dans `skins/<id>/faces/` et `skins/<id>/` **sous les
   mêmes noms**.
2. Le `.png` est accepté : mettre à jour `ext` dans `client/src/utils/skins.ts`.
3. Passer `placeholder: false` sur ce skin : le bandeau « visuels provisoires »
   disparaît de l'écran de personnalisation.

C'est le SEUL fichier à toucher — aucune logique de jeu, aucun composant.

**Livraison progressive possible.** Une face manquante n'affiche pas une carte
vide : les enseignes dessinées en SVG par `Card.tsx` réapparaissent à sa place.
On peut donc livrer les 28 faces d'un skin par lots.

## Contraintes de cadrage

- **Faces** (630 × 880) : l'illustration recouvre TOUTE la carte, valeur et
  enseignes comprises — c'est elle qui les dessine. Recadrage `cover`, prévoir
  ~4 % de marge perdue sur chaque bord.
- **Dos** (630 × 880) : même recadrage. Aucun texte près du bord.
- **Plateau** (1600 × 1000) : recadré `cover` sur une table ovale. Le centre
  reçoit le pli en cours ; le garder sobre.
- Poids conseillé : moins de 150 Ko par face (28 faces × 5 skins, sur téléphone
  en Wi-Fi local).

Les fichiers présents sont des **placeholders générés** : ils portent la mention
PLACEHOLDER, la palette de leur direction, et affichent leur propre rang et
enseigne — une correspondance erronée se voit immédiatement.
