#!/usr/bin/env python3
"""
decoupe_cartes.py — Découpe les planches de cartes (3→9 x pique/coeur/carreau/trefle)
en 28 images et les range dans un dossier au NOM DU THEME.

Installation (Termux) :  pkg install python-pillow python-numpy
Usage :
    python decoupe_cartes.py *.jpg -o cartes_out
    python decoupe_cartes.py *.jpg -o cartes_out --format png --padding 1

Sortie : cartes_out/<theme>/3_pique.png ... 9_trefle.png

- Le thème est reconnu à partir de l'IMAGE elle-même (pas du nom du fichier).
  Planche inconnue -> dossier au nom du fichier.
- La grille est détectée automatiquement ; sinon on utilise une grille mesurée.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image

RANKS = ["3", "4", "5", "6", "7", "8", "9"]
SUITS = ["pique", "coeur", "carreau", "trefle"]  # ordre des lignes
ROWS, COLS = len(SUITS), len(RANKS)

# Empreintes (miniature 8x8 en hexa) des planches connues -> nom du thème
THEMES = {
    "pharaon": "1415191415191415191415191415191415191415191415192a333d343b41353c42353c41363d43383e43393f443139415033315b3d355b3c345a3c365c3d365b3c355c3d36533733772d238235268335268235268437278336268339287b34269b7934a68037a78137a67f37a57e36a47e35a57f359b7833595c3a64643d64643d63633d63633c63633d65643d5c5e3a284a3f3252423351413351403651413651413a5340334d3d141519141519141519141519141519141519141519141519",
    "neon_arcade": "1314191314181213181314181314181314181314181314180e243c0e2a440e2c490e2e4c0e31510f32510f35560e32542517312e1d3f2e1d3e301e41301e412d1c3d2f1f422a1c3c360b1a410c1c460d1e490d1f4f0e20490d1f59102358112437290d3f2f0d42320d45340e4a370e49370e513d0e4b390e2332182e421d2c3f1c2f441e2f441d2c411c2e431d2a3c1b0c2b1d0d34210e37230e3a250f3e270e3c2510442a11442a131318131318141318131318131318131318131318131318",
    "pop_comics": "14151914151a14151914151914151a14151a1414191414199aa1a39eabae9aa7ab96a4a991a0a6919fa58a9aa17c8990a7a0a2aa9ea3ada2a6a89ba1a99ca2aca2a6a89da29e9297c2a8a7ceaeafcda9aacca6a8cba1a4cca6a8c9989db88a8fc2b9a5d1c5aad0c2a8cfc1a4cebfa0cdbea0ccbb99bcac8cabaa9cadad9aafaf9eaaab98abab98adae9cabac999e9f9099a29a9eada29ba99f96a69c91a19793a49a8a9c927d8b8314151a14151914151a14151a14151a14151a141519141519",
    "bauhaus": "18181a18181a18191b18191b18191a18181a18181a18191aa5a39facaba7a9a8a4a6a6a2a2a2a0a2a2a09d9d9b8d8e8eaea6a1b5a9a4b7aba6b4a6a2b5a7a2b8aba5b4a8a3a99c98c0afa8cbb8b1ccb6afcbb4adcbb1aacbb5aec9aba5bc9c97c1b8adcac1b6ccc0b3cabfb2ccbdafcabdafc8b9abbfac9db1aca2b6b1a6b8b2a7b5afa4b5b0a4b5b2a7b4afa5a8a39aa2a29baaaba3a8a9a2a5a6a0a2a39da4a59e9d9f998f918c18191b18181a18191b18191b18191b18191b19191a18191b",
    "abysses": "050b17050b17050b17050b17050b17050b17050b17050b170d21320f263810293a102b3d112e40112d3f123143103042191f3323283d21263b25293e24293f22263a22293e20263921192d271b302c1c322f1d34341f36331e363a213a3c21381f20242525262927262c2926302c262f2c26373126352f251a262724312c212f2b26342c26342b22312a24332b202e290f2528132b2c142e2c15302d16352e15322d18392f18382f050b17050b17050b17050b17050b17050b17050b17050b16",
    "carnet_kraft": "c1a37bc1a37bc1a37bc1a37cc1a37cc2a47dc1a47dc1a37ccab18dc9b08bc3ad8cc6b08ebca889c2ad8fc0ad92b4a081d1b392cdad8ecdae92caab8ecead90d0af91ceb094caa98adebe9fdeb89cdfb69adfba9ddfb99ddfb99dddad93dbac8fdebf98e1c4a1e2c4a2e3c6a4e1c09ae0bf9ae0bd9cdebb98d1b58cceb591d1b893cdb693cfb591cdb691cbb592ccb390c9b28bc4b28cc0b391c5b38fc0b08cc0b28fbaab88b6a683c1a27bc1a37cc1a27bc0a17ac0a27bc0a27bc0a27bc0a27b",
    "vitrail": "131418131418131418131318131418131418131418131418293d562d3f562e42562e3e552f40532e3f532f3e502d3b4b46313b4a363c4a363d48343b48343b47333b49333a46303972292b762f2e772f2b782f2e742d2c742d2f732e2d6d2a288c61288a5c298b5f2a8b5b298a59298a5c298a5829855726525333555432545231545232545033545030555030504f2f2f573a33553a33563a3456373856383653363954383a5238131418131418131418131418131418131418131418131418",
    "magma": "14100f14100f14100f14100f14100f14100f14100f14100f30211b35241e36251e38261e3b261e3b261e3f28203d261d36211a40261e3d251e43261d44271d3e251d42271e3f241c341e193a221b3d231c40231b45251c3f231b4c261c4b241a35221b3a251f3d261e40271e44281e43281e4b2b1f49281d35221b3e271f3c261e41271e41271f3d261e40271f3c241d2c1d1832211b32211b34211b37231c35221c39241d35221b14100f14100f14100f14100f14100f14100f14100f14100f",
    "noir_victorien": "1615111615111615111615111615111615111615111615112b231830271c31281c32281b33291c342a1c362b1d31281b2f2419362a1e362a1d382a1d382b1d372a1d392b1c34281b2d231932271d33271d36281c39291c37281c3d2b1d3c291c2e231832271c34281c36281b37281c37291d3b2a1d37271b302619382b1d362a1d392c1d3a2c1d382b1d3a2c1d35291b2c241830271c31281c33291b362b1c352a1c392d1d372c1c161511161511161511161511161511161511161511161511",
    "constellations": "8a8d9c777b8e787c8f787e90787d8f787e90787d908b8f9f464964272948292d4d292f4e2a32522931502b35554c5975504760362b47362b47392c48392b483d2d493e2d495d4b6450455f3125433727453b28463f28463b2746412846634862534861332947382a483a2b493e2c4a402c4a3e2c4a5f4b664e4860342a46362b47382b47382b47362a473b2c485e4b63474b66272a49282e4e2a31502a33532b35552b36554b57737a7c8d65687d65697e666b7f656a7f65697d656b807b8293",
    "art_deco": "1314181314181314181314181314181314181314181314182926202e2a22312c22332e233731243631253b35273a34272e27203a3024382f233c31243c3124382f233c3225372e2329221d2f2720332920342920382a213429213e2d233e2a2227211d2e2720302820322820342920342921392c223728202d2720383023372f233a31243a3124372f23393124352c2228251f2e2a21312c22322d22363024342f233a34253a3426131418131418131418131418131418131418131418131418",
    "antique": "f0eadeefe7dbece5d8ece4d8ebe4d7ebe3d6ebe3d6ece5d9eadfcfe9ddcae2d6c3e1d4c1ddcfbcdccdbad7c8b4dacebeefe6d8eee2d3ebdfcfeadecee9ddcde7dacae6d8c8e8dcceebdfd0ecdfcde6d8c7e4d5c4e2d1bfe3d2c0dfcebce1d2c2ece1d1ece1cfe8dac8e8d9c7e6d5c3e4d3c2e4d3c2e5d8c8ede4d5ebe0d0e8ddcde9ddcde8dccce8ddcde6d8c8e7dccee6dbcae8dac7e2d3bfe0d2beddcdb9dbcbb8d7c6b2dccdbceae1d5e8ded1e5dbcee5dbcee5dbcde5dccde5dccde6ddd0",
    "steampunk": "311e10311e10311e10311e10311e10311e10311e10311e10846b4d9378568e73528d72518a6f4e886c4c896e4d785e429a7b58ab8961a7855ea6835ca6835ca7845da4825b8f704fa48562bb9b72b7946cb7946cb48f68b38d66b28b649c7756a78966bb9b72b7956db7956db5926ab39069b390689b79579a7d5aac8b63a88760a7865fa7855ea4835ca5845e90725082684a9578568f73518d71508a6d4d8b6f4f896d4c7a6043311e10311e10311e10311e10311e10311e10311e10311e10",
    "vagues_japon": "f3ebd8f4ebd9f4ebdaf4ebdaf4ebdaf4ebdaf4ebdaf4ebd9e4dbc8e4dbc8ddd4c2dbd2c0d6cdbcd3cbbad6cdbcd6cebde4d5c2decebbdac9b6d8c5b3d7c5b3dac8b5d4c4b2d5c5b4ebd9c6e9d9c5e8d2bfe7d0bde6cbb8e6cab6e5c5b2e8c5b2eddcc9eadbc8e9d5c2e8d4c1e7d0bde7cebae7cdbae8ccb8e3d6c3ded0bddacab8d8c8b6d8c7b5d5c5b3d5c6b5d6c6b5e3d9c7e3dac7dcd3c1d9d0bfd4cbbad7cebdd4cbbad4cbbbf3ead8f3ebd9f4ebdaf4ecdaf4ebdaf4ebdaf4ecdbf4ebda",
    "tapis_vert": "072e1b072e1b072e1b072e1b072e1b072e1b072e1b072e1b1a3f2e1b402f214635234736274a3a2a4c3c274a3a2548381f3d2d2843342e46383047393147392f4638314a3b2f493a1d3b2a203f2f274030294031304032314032364033363c2f1b3a291d3f2e243f2f253f302940302d40312d41322e3c2e1d3e2d2543332b45372d47382e4739304a3b2f4a3b2e48391a3f2d1b412f224635244837294c3c274a39294c3c284b3b072e1b072e1b072e1b072e1b072e1b072e1b072e1b072e1b",
    "classique": "f1f1f0f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1e6e6e6e8e8e8dfdfdfddddddd8d8d8d5d5d5d8d8d8d7d7d7eae3e3e5dcdde0d5d5ded2d2ddd1d2dfd4d4d9d0d0d8cfcff3e8e9f2e9eaf0e0e1f0dddfeed7d8eed5d6edcfd1efcbcdf4eaebf2ecedf1e4e5f1e3e4f0dedfefdadceedadbf0d6d7e9e5e5e5dfdfe1d8d8dfd5d6ded4d5dad1d2dad3d4dad1d1e7e7e7e8e8e8dfdfdfdbdbdbd6d6d6d9d9d9d5d5d5d3d3d3f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1",
    "trame_pop": "1112161112161112161112161112161112161112161112169da8a6aab5b2a3b2b19eb1b099aeaf98adae92aaad7d9ba1a3a5a5a9a9aaabaaaaa8a4a6a8a4a6aca8a9aaa6a79e979bbfaaa7ccb7b3cbb3b0cab0adc9aba9c8acaac7a5a4b69092c0b9a7cec7b3cdc5afccc3aacbc0a6cac0a6c8bd9fb9ac8daaaf98afb69bb0b79daab598aab598abb79caab69c9caa919bab9ba7b7a6a3b5a4a0b4a29bb29e9eb2a097af9b829f8a111216111216111216111216111216111216111216111216",
    "jardin_lumineux": "0d0e120d0e120d0e120d0e120d0e120d0e120d0e120d0e12192a261b2e291c302b1c332e1c36311d36301d39331b3934252b282e34302d322f3035323035322e322f2e35312c312f2c2524322a27362b28382c2a3e2d2c382c2a46302f482e2f272a1e2e2f213031213334213636223636223d3b233d39212330232b3b282a3a272d3e292d3e29293b292b3d29283927192d241c32271c35271c382a1d3c2c1d3a2b1e402e1c412f0d0e120d0e120d0e120d0e120d0e120d0e120d0e120d0e12",
    "tropical": "0f10140f10140f10140e0f130e0f140f10140e0f130e0f139ca7aaa0b2b79dafb89aaeb896abb895abb890a8b78198aaaaa6acb1aab6b5adb7b1a9b6b1aab6b4adb7b1abb6a69da8c8adadd6b6b8d7b3b7d6b1b5d5adb4d6b1b6d4a7afc499a1cabe9fdbcaa2dbcaa0dac89ddac79bdac79bd9c595c8b68ab1b697b7c29ab8c39cb5c198b6c299b6c39bb5c29ba6b4909ab298a2bfa19fbfa09dbe9e98be9c9abd9d93bc9985ac8c0f10140e0f130e0f130e0f130e0f130e0f130e0f130e0f13",
    "gemmes": "0a0b0f0a0b0f0a0b0f0a0b0f0a0b0f0a0b0f0a0b0f0b0c100c34610c3d700d40720d41730e43760e44760e46780e3f6e32254d3e2d5a3d2d5a402f5b3f2e5c3d2c593e2f5b3929505f0f2b6f11317212327312327613347212327a15356e15316445127752127954137b55147e57147d5714825b1575511338481c435821425821445b22445b22425921435a223a4d1e0c42200e4e250e50260e53271055280f532811582a104f270a0b0f0a0b0f0a0b0f0a0b0f0a0b0f0a0b0f0a0b0f0a0b0f",
    "cassette": "0e0f130e0f130e0e130d0e120e0f130e0f130e0f130e0f13142d4914305115345614314f13324e143656143959143b592d203b372a4b332848352643352643362849352b4b30294756132f5e15325f15326315336416335f16326516335f142f4e3915533c164f3b174c37154d3814543d144f3a175841132b361a364a20313f1d31431d31421d35421c34431e33451e133821134224134022124123124424134224134625134c270e0e130e0f130e0f130e0f130e0f130e0f130e0f130e0f13",
    "graffiti": "40444564777a636e78637479637579606c785f6d78323b4645515a8d99a0899a9f81979e7f909c81909c7b8c9a464f554f48499173759173759070738f6e718e6a6e8e696d4e383d5641459e82839d7d7f9c797c9c777a9c787b9a747753434757544da0967c9f957b9e93769d92749d91739d9173554f3e514b3c948b7493896f93897092896f92886e90866a4f4b425158528ba48d8aa18b829f867d9d827c9c817c9b813f554734433a68796a6377666478686377666177655d766239423c",
    "marbre_deco": "191f2a222e40232d40232e40232d3f242e3f242e3f191f2a1d243227344b28334a2934492a364b2b364b2d384c1e242f311a1f4a21284b22294a22284d242a50262c4f252b311b1f30181d4c1f254c1f254e20264e212650212652232832191d49371c7b56227b55217c56227d57237c57237c572447341b3e2e186a491d6b481c6b481c6b491c6b481c6b491e3e2d181d2c242945322946332b47342d47342e47342e4633202d2416211c1e30241f31251e31251e31251f312521322518221d",
    "origami": "1e283f233d6a243f6d253f6c243f6b253b68253d6a16233e17244625498727519426488727458126447f284d8d1d2d4c4b252c80303b7f303a7f2f3b7d303b80313c7e323c431b234a1c24872d3989303c862f3a882f3b88313d88303c4e222a5843259f72299f772f9f74309f772d9e73299e752b573f1e50391b9067268f652690652c906926906b248e64264f3a2228442c407b3f417d4042783f488240427640467c3f2542271d3521355e33365e34345c34376033355d34355d32233525",
    "textile": "1d2939212c3a1c27361f2b3a202c3b1e2a39212e3d1d29391e2d3f232f3f1e2b3c223040233142202d3e253344202e3f581d20501f22501e23511d22531f22571e22541c1f5721245a1c20532022531d22541e22561e22571b1f581c205c202472562b694d276c532e6b512b6a4f286c532d694d2772572e6a5028624825664f2c644b27634a27644c296248256b522b20342a2e4033344130303b2c2e3d2f2c403224372c3845331b2c2527362c2c36292a332728342925352b2030272f3a2c",
    "crayon": "3c35336c5f566b615a6c615a6a5e58665b57695d57383538433c3a8071668374697d70697b6c657c6c647a6d67443d3a4a383089644f8b62508b634f8b614d8a5e4c8b604e4b35304d382f92675192685293655092654f93644f93634f4e393050413096774f96785097774f97784e97774c97774d51412e4b3d2b8b6e488b6e498d6f478d6f488d6e478d6d464b3c2d474536817e5e817f5d7d7d5e7a7d5e797c5d7c7d5d3f433638392e69664b67654c67664c67654c66654b61644b38382e",
}
MATCH_MAX = 2.5  # écart moyen max pour reconnaître un thème

# Grilles mesurées (secours si la détection auto échoue) : (left, top, w, h, pitch_x, pitch_y)
PRESETS = {
    "A": ((864, 1152), (23, 182, 113, 194, 117.5, 199.0)),
    "B": ((864, 1152), (17.5, 161, 111, 201, 119.5, 209.7)),
    "C": ((864, 1152), (17, 53, 117, 260, 118.7, 262.7)),
    "D": ((896, 1195), (38, 107, 108, 181, 118.5, 267.7)),
    "E": ((1344, 756), (104, 25, 125, 167, 168.5, 180.0)),
}


def fingerprint(img):
    return np.asarray(img.convert("RGB").resize((8, 8), Image.BOX)).astype(int).reshape(-1)


def theme_of(img):
    fp = fingerprint(img)
    best, best_d = None, 1e9
    for name, hx in THEMES.items():
        d = np.abs(fp - np.frombuffer(bytes.fromhex(hx), dtype=np.uint8).astype(int)).mean()
        if d < best_d:
            best, best_d = name, d
    return best if best_d <= MATCH_MAX else None


def runs(flags, min_len):
    out, start = [], None
    for i, v in enumerate(flags):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if i - start >= min_len:
                out.append((start, i - 1))
            start = None
    if start is not None and len(flags) - start >= min_len:
        out.append((start, len(flags) - 1))
    return out


def detect_grid(img):
    """Détection auto, en essayant plusieurs seuils. Retourne (left, top, w, h, px, py) ou None."""
    a = np.asarray(img.convert("RGB")).astype(int)
    bg = np.median(np.concatenate([a[:4].reshape(-1, 3), a[-4:].reshape(-1, 3)]), axis=0)
    diff = np.abs(a - bg).sum(axis=2)
    for thr in (40, 28, 18, 12, 8):
        g = _grid_from_mask(diff > thr, a.shape[1], a.shape[0])
        if g:
            return g
    return None


def _grid_from_mask(mask, W, H):
    rr = runs(mask.sum(axis=1) > W * 0.10, H * 0.12)
    if len(rr) != ROWS:
        return None
    col_starts, col_w = [], []
    for (y0, y1) in rr:
        cr = runs(mask[y0:y1 + 1].sum(axis=0) > (y1 - y0 + 1) * 0.25, W * 0.05)
        if len(cr) != COLS:
            return None
        col_starts.append([c[0] for c in cr])
        col_w.append([c[1] - c[0] + 1 for c in cr])
    xs = np.median(np.array(col_starts), axis=0)
    cw = float(np.median(col_w))
    ys = np.array([r[0] for r in rr], dtype=float)
    ch = float(np.median([r[1] - r[0] + 1 for r in rr]))
    px, left = np.polyfit(range(COLS), xs, 1)
    py, top = np.polyfit(range(ROWS), ys, 1)
    # validation : grille régulière, cartes plausibles, pas de chevauchement
    if np.abs(xs - (left + px * np.arange(COLS))).max() > 6 or np.abs(ys - (top + py * np.arange(ROWS))).max() > 6:
        return None
    if px < cw or py < ch or cw < W * 0.05 or ch < H * 0.1:
        return None
    return (left, top, cw, ch, px, py)


# Grille imposée pour les thèmes où la détection auto échoue ou se trompe
THEME_LAYOUT = {"constellations": "C", "art_deco": "B", "vagues_japon": "A", "antique": "D", "tapis_vert": "A"}


def preset_layout(img, theme=None):
    if theme in THEME_LAYOUT:
        return THEME_LAYOUT[theme], PRESETS[THEME_LAYOUT[theme]][1]
    cands = [k for k, (sz, _) in PRESETS.items() if sz == img.size]
    if not cands:  # taille inconnue : preset B mis à l'échelle
        sx, sy = img.width / 864, img.height / 1152
        return "B*", tuple(v * s for v, s in zip(PRESETS["B"][1], (sx, sy, sx, sy, sx, sy)))
    return cands[0], PRESETS[cands[0]][1]


def main():
    ap = argparse.ArgumentParser(description="Découpe des planches de cartes et range par thème.")
    ap.add_argument("images", nargs="+")
    ap.add_argument("-o", "--out", default="cartes_out")
    ap.add_argument("--format", default="png", choices=["png", "jpg", "webp"])
    ap.add_argument("--padding", type=int, default=0, help="px ajoutés autour de chaque carte (négatif = rogner)")
    ap.add_argument("--layout", choices=list(PRESETS), help="forcer une grille mesurée (A..E)")
    ap.add_argument("--no-theme", action="store_true", help="dossier = nom du fichier au lieu du thème")
    args = ap.parse_args()

    done = set()
    for path in map(Path, args.images):
        try:
            img = Image.open(path).convert("RGB")
        except Exception:
            print(f"✘ {path.name} : pas une image, ignoré")
            continue
        theme = None if args.no_theme else theme_of(img)
        grid = None if (args.layout or theme in THEME_LAYOUT) else detect_grid(img)
        if args.layout:
            name, grid = args.layout, PRESETS[args.layout][1]
        elif grid:
            name = "auto"
        else:
            name, grid = preset_layout(img, theme)
        l, t, cw, ch, px, py = grid

        folder = theme or path.stem
        dest = Path(args.out) / folder
        if folder in done:  # deux planches du même thème : on évite d'écraser
            dest = Path(args.out) / f"{folder}_{path.stem}"
        done.add(folder)
        dest.mkdir(parents=True, exist_ok=True)
        p = args.padding
        for r, suit in enumerate(SUITS):
            for c, rank in enumerate(RANKS):
                x0, y0 = l + c * px, t + r * py
                box = (max(0, round(x0 - p)), max(0, round(y0 - p)),
                       min(img.width, round(x0 + cw + p)), min(img.height, round(y0 + ch + p)))
                img.crop(box).save(dest / f"{rank}_{suit}.{args.format}", quality=95)
        tag = theme if theme else "thème inconnu"
        print(f"✔ {path.name} → {dest.name}/  [{tag}, grille {name}]")


if __name__ == "__main__":
    main()
