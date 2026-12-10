#!/usr/bin/env python3
"""
decoupe_cartes.py — Découpe les planches de cartes (3→9 × ♠ ♥ ♦ ♣) en 28 images individuelles.

Installation : pip install pillow
Usage :
    python decoupe_cartes.py 277167.jpg 277168.jpg 277169.jpg 277170.jpg 277171.jpg
    python decoupe_cartes.py *.jpg -o cartes_out --format png --padding 1

Sortie : cartes_out/<nom_planche>/3_pique.png ... 9_trefle.png

Les planches ont une grille régulière (4 lignes x 7 colonnes), donc on utilise des
coordonnées mesurées par taille d'image. Pour une autre taille, la grille est mise
à l'échelle proportionnellement à partir du preset 864x1152. Si le découpage
est décalé, ajuste avec --left --top --cw --ch --px --py.
"""
import argparse
from pathlib import Path
from PIL import Image

RANKS = ["3", "4", "5", "6", "7", "8", "9"]
SUITS = ["pique", "coeur", "carreau", "trefle"]  # ordre des lignes

# (left, top, card_w, card_h, pitch_x, pitch_y) en pixels, mesurés sur les planches
PRESETS = {
    "A": ((864, 1152), (23, 182, 113, 194, 117.5, 199.0)),     # 1ères planches (blanc, vert, japonais, steampunk, vintage)
    "B": ((864, 1152), (17.5, 161, 111, 201, 119.5, 209.7)),   # planches sombres/néon/vitrail/kraft...
    "C": ((864, 1152), (17, 53, 117, 260, 118.7, 262.7)),      # planche étoilée (cartes hautes)
    "D": ((896, 1195), (38, 107, 108, 181, 118.5, 267.7)),     # planche vintage 896x1195
}


def auto_layout(img):
    """Choisit le preset dont le haut de la 1ère rangée correspond à l'image."""
    import numpy as np
    a = np.asarray(img).astype(int)
    bg = np.median(np.concatenate([a[:4].reshape(-1, 3), a[-4:].reshape(-1, 3)]), axis=0)
    mask = np.abs(a - bg).sum(axis=2) > 40
    ys = np.where(mask.sum(axis=1) > img.width * 0.1)[0]
    top = ys[0] if len(ys) else None
    cands = [k for k, (sz, _) in PRESETS.items() if sz == img.size]
    if not cands:  # taille inconnue : mise à l'échelle du preset B
        sx, sy = img.width / 864, img.height / 1152
        l, t, w, h, px, py = PRESETS["B"][1]
        return "B*", (l * sx, t * sy, w * sx, h * sy, px * sx, py * sy)
    if top is not None:
        best = min(cands, key=lambda k: abs(PRESETS[k][1][1] - top))
        if abs(PRESETS[best][1][1] - top) <= 8:
            return best, PRESETS[best][1]
    return cands[0], PRESETS[cands[0]][1]


def main():
    ap = argparse.ArgumentParser(description="Découpe des planches de cartes.")
    ap.add_argument("images", nargs="+")
    ap.add_argument("-o", "--out", default="cartes_out")
    ap.add_argument("--format", default="png", choices=["png", "jpg", "webp"])
    ap.add_argument("--layout", choices=list(PRESETS), help="forcer un preset (A, B, C, D) au lieu de l'auto-détection")
    ap.add_argument("--padding", type=int, default=0, help="px ajoutés autour de chaque carte (négatif = rogner)")
    for k in ("left", "top", "cw", "ch", "px", "py"):
        ap.add_argument(f"--{k}", type=float, default=None, help=f"override {k}")
    args = ap.parse_args()

    for path in map(Path, args.images):
        img = Image.open(path).convert("RGB")
        name, lay = (args.layout, PRESETS[args.layout][1]) if args.layout else auto_layout(img)
        l, t, cw, ch, px, py = lay
        l = args.left if args.left is not None else l
        t = args.top if args.top is not None else t
        cw = args.cw if args.cw is not None else cw
        ch = args.ch if args.ch is not None else ch
        px = args.px if args.px is not None else px
        py = args.py if args.py is not None else py

        dest = Path(args.out) / path.stem
        dest.mkdir(parents=True, exist_ok=True)
        p = args.padding
        for r, suit in enumerate(SUITS):
            for c, rank in enumerate(RANKS):
                x0, y0 = l + c * px, t + r * py
                box = (max(0, round(x0 - p)), max(0, round(y0 - p)),
                       min(img.width, round(x0 + cw + p)), min(img.height, round(y0 + ch + p)))
                img.crop(box).save(dest / f"{rank}_{suit}.{args.format}", quality=95)
        print(f"✔ {path.name} {img.size} layout {name} → {dest}/ (28 cartes)")


if __name__ == "__main__":
    main()
