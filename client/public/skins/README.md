# Assets des skins — La Mappe

Cinq directions artistiques, chacune dans son dossier `skins/<id>/` avec
**trois fichiers**, tous chargés localement (aucune requête externe) :

| Fichier         | Rôle                          | Ratio de référence |
|-----------------|-------------------------------|--------------------|
| `card-back.svg` | Dos de carte                  | 630 x 880          |
| `card-face.svg` | Habillage de la face de carte | 630 x 880          |
| `table.svg`     | Surface du plateau            | 1600 x 1000        |

## Les cinq directions

| id               | Direction                  | Dominantes                    | Face   |
|------------------|----------------------------|-------------------------------|--------|
| `blueprint`      | Blueprint géométrique      | gris clair, bleu-gris, noir   | claire |
| `classique`      | Classique rouge et noir    | blanc, rouge #c1121f, bois    | claire |
| `losange`        | Minimaliste losange rouge  | blanc, rouge #e02020          | claire |
| `digital`        | Digital 7-segments néon    | noir, cyan/magenta/rose/vert  | sombre |
| `neon-cyberpunk` | Néon Cyberpunk synthwave   | noir, cyan #67e8f9, magenta   | sombre |

## Remplacer un placeholder par l'asset final

1. Déposer le fichier final dans `skins/<id>/` **sous le même nom de base**.
2. Le `.png` est accepté : mettre à jour `ext` dans `client/src/utils/skins.ts`.
3. Passer `placeholder: false` sur ce skin : le bandeau « visuels provisoires »
   de l'écran de personnalisation disparaît.

C'est le SEUL fichier à toucher — aucune logique de jeu, aucun composant.

## Contraintes de cadrage

- **Dos** : recadré en `cover`, prévoir ~4 % de marge perdue sur chaque bord.
  Aucun texte près du bord.
- **Face** : les valeurs et les enseignes sont dessinées PAR-DESSUS en SVG par
  `Card.tsx`. Cet asset ne fournit que le fond et le cadre.
  - Face **claire** : garder le centre peu contrasté, l'encre reste rouge/noir.
  - Face **sombre** : l'encre est automatiquement repeinte en néon (champ `ink`
    du manifeste). Garder malgré tout le centre calme — un motif chargé sous les
    pips les rendrait illisibles quelle que soit leur couleur.
- **Plateau** : recadré en `cover` sur une table ovale. Le centre reçoit le pli
  en cours ; le garder sobre.
- Poids conseillé : moins de 300 Ko par fichier (jeu joué sur téléphone en
  Wi-Fi local).

Les fichiers présents sont des **placeholders générés**, reconnaissables à leur
mention PLACEHOLDER. Ils portent déjà la palette et l'ambiance de chaque
direction : ce qu'on voit à l'écran aujourd'hui préfigure le cadrage final.
