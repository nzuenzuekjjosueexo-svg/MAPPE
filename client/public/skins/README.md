# Assets des skins — La Mappe

Vingt-sept directions artistiques complètes. Chaque skin est un dossier `skins/<id>/`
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

## Les vingt-sept thèmes disponibles

| id                | Direction                 | Dominantes                        | Face   |
|-------------------|---------------------------|-----------------------------------|--------|
| `minimaliste`     | Minimalisme géométrique   | blanc pur, rouge #dc2626, noir    | claire |
| `carnet-kraft`    | Carnet Kraft              | papier ligné kraft, rouge, encre  | claire |
| `royal`           | Royal enluminé            | ivoire ancien, or, grenat         | claire |
| `bauhaus`         | Bauhaus                   | crème, rouge, bleu, jaune         | claire |
| `pop-comics`      | Pop Comics                | trame BD halftone, carmin, jaune  | claire |
| `ukiyo-e`         | Estampe japonaise ukiyo-e | papier de riz, indigo, vermillon  | claire |
| `art-deco`        | Art Déco                  | obsidienne noire, chevrons or     | sombre |
| `crayon`          | Crayonné                  | kraft chaud, crayon rouge, fusain | claire |
| `trame-pop`       | Trame Pop                 | crème, halftone magenta & cyan    | claire |
| `tropical`        | Tropical                  | ivoire, corail rose, turquoise    | claire |
| `graffiti`        | Graffiti                  | mur clair, aérosol carmin & cyan  | claire |
| `vitrail`         | Vitrail                   | rubis, saphir, plomb doré         | sombre |
| `steampunk`       | Steampunk laiton          | parchemin vieilli, bronze         | claire |
| `constellations`  | Constellations            | indigo nocturne, argent, or       | sombre |
| `abysses`         | Abysses                   | bleu abyssal, cyan, magenta       | sombre |
| `emeraude-royale` | Émeraude royale & argent  | vert impérial, argent, rubis      | sombre |
| `origami`         | Origami                   | papier washi carmin plié          | sombre |
| `textile`         | Textile                   | drap grenat, broderie point croix | sombre |
| `cassette`        | Cassette                  | rétro 80s, bobines, néon rose     | sombre |
| `marbre-deco`     | Marbre Déco               | marbre pourpre veiné, or rose     | sombre |
| `magma`           | Magma                     | basalte volcanique, lave orange   | sombre |
| `neon-arcade`     | Néon Arcade               | noir prune, rose néon, cyan       | sombre |
| `neon-cyberpunk`  | Néon Cyberpunk            | noir nocturne, cyan, magenta      | sombre |
| `noir-victorien`  | Noir Victorien            | sépia sombre, or ancien, carmin   | sombre |
| `pharaon`         | Pharaon                   | grès pourpre, or solaire          | sombre |
| `gemmes`          | Gemmes                    | cristaux rubis & saphir           | sombre |
| `jardin-lumineux` | Jardin Lumineux           | nuit botanique, fleurs, or fin    | sombre |

