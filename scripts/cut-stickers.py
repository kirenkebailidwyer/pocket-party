"""Cut the Monoparty stickers out of their white JPG backgrounds.

The JPGs are rectangular with a white background; the sticker artwork
itself is edged by a thick black die-cut outline. Flood-fill the
near-white region connected to the image border to transparent, so the
black outline becomes the sticker's edge. Interior white (shirt,
moustache, WINNER/LOOSER letters) is enclosed by the black outline /
coloured art, so the flood fill cannot reach it. A light fringe pass
then softens the 1px anti-aliased halo left at the cut edge.
"""
import sys
import numpy as np
from PIL import Image, ImageDraw

for name in ("sticker-winner", "sticker-looser"):
    src = f"public/{name}.jpg"
    img = Image.open(src).convert("RGBA")
    w, h = img.size
    rgb = img.convert("RGB")
    seeds = []
    for x in range(0, w, 4):
        seeds += [(x, 0), (x, h - 1)]
    for y in range(0, h, 4):
        seeds += [(0, y), (w - 1, y)]
    filled = 0
    for (x, y) in seeds:
        if sum(rgb.getpixel((x, y))) >= 3 * 242:
            ImageDraw.floodfill(img, (x, y), (0, 0, 0, 0), thresh=28)
            filled += 1
    arr = np.array(img).astype(np.int32)
    alpha = arr[:, :, 3]
    # Fringe pass: opaque pixels touching a transparent neighbour that are
    # still very light are anti-aliasing halo — fade them out by whiteness.
    transparent = alpha == 0
    adj = np.zeros_like(transparent)
    adj[1:, :] |= transparent[:-1, :]
    adj[:-1, :] |= transparent[1:, :]
    adj[:, 1:] |= transparent[:, :-1]
    adj[:, :-1] |= transparent[:, 1:]
    light = (arr[:, :, :3].min(axis=2) >= 185) & (alpha > 0) & adj
    # alpha falls from 255 at min-channel 185 to 0 at 255
    fade = np.clip(255 - (arr[:, :, :3].min(axis=2) - 185) * 255 // 70, 0, 255)
    arr[:, :, 3] = np.where(light, np.minimum(alpha, fade), alpha)
    out = Image.fromarray(arr.astype(np.uint8), "RGBA")
    out.save(f"public/{name}.png", optimize=True)
    transparent_px = int((np.array(out)[:, :, 3] == 0).sum())
    print(f"{name}.png: {w}x{h}, seeds filled={filled}, "
          f"transparent={transparent_px} ({100 * transparent_px / (w * h):.1f}%)")
