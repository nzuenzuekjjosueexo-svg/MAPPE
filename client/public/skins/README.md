# Assets des skins — La Mappe

Six directions artistiques complètes. Chaque skin est un dossier `skins/<id>/`
contenant **30 fichiers**, tous chargés localement (aucune requête externe) :

```
skins/<id>/
  faces/heart-3.png  …  faces/spade-9.png   28 faces illustrées, une par carte
  back.svg                                   le dos, commun
  table.svg                                  la surface du plateau
```

## Nommage des faces

Le nom d'une face est **exactement l'identifiant serveur de la carte** :
`<couleur>-<rang>` avec couleur ∈ {`heart`, `diamond`, `club`, `spade`} et
rang ∈ 3…9. Exemples : `heart-7.png`, `club-3.png`, `spade-9.png`.

## Les six thèmes disponibles

| id                | Direction                 | Dominantes                      | Face   |
|-------------------|---------------------------|---------------------------------|--------|
| `minimaliste`     | Minimalisme géométrique   | blanc pur, rouge #dc2626, noir  | claire |
| `royal`           | Royal enluminé            | ivoire ancien, or, grenat       | claire |
| `ukiyo-e`         | Estampe japonaise ukiyo-e | papier de riz, indigo, vermillon| claire |
| `steampunk`       | Steampunk laiton          | parchemin vieilli, bronze, rouille | claire |
| `emeraude-royale` | Émeraude royale & argent  | vert impérial, argent, rubis    | sombre |
| `neon-cyberpunk`  | Néon Cyberpunk            | noir nocturne, cyan, magenta    | sombre |
