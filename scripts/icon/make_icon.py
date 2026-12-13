"""Draws the ChurchPresenter app icon: an open Bible on a deep-blue tile, with light rising
from its pages (the words going up on the screen). Writes build/icon.ico (16-256 px, used by
the installer and the .exe), build/icon.png (512 px) and resources/icon.png (the window icon).

Run from the repository root:  python scripts/icon/make_icon.py   (needs Pillow)
"""
import math
import os
from PIL import Image, ImageDraw, ImageFilter

S = 1024  # drawing size; every output is scaled down from this
NAVY_TOP, NAVY_BOTTOM = (28, 52, 96), (6, 13, 30)
GOLD, GOLD_LIGHT = (255, 196, 92), (255, 232, 170)
PAGE, PAGE_SHADE = (250, 246, 236), (214, 206, 188)


def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def tile(size, radius):
    """Rounded square with a vertical gradient."""
    grad = Image.new('RGBA', (size, size))
    d = ImageDraw.Draw(grad)
    for y in range(size):
        d.line([(0, y), (size, y)], fill=lerp(NAVY_TOP, NAVY_BOTTOM, y / (size - 1)) + (255,))
    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(grad, (0, 0), mask)
    return out


def book(d, cx, top, w, h, spine_dip, page_lines):
    """An open book seen from the front: two curved pages meeting at a spine."""
    half = w / 2
    steps = 40

    def page(side):
        pts = []
        for i in range(steps + 1):  # top edge: from the spine outwards, rising a little
            t = i / steps
            x = cx + side * half * t
            pts.append((x, top + spine_dip * (1 - t) ** 2))
        for i in range(steps + 1):  # bottom edge back to the spine
            t = 1 - i / steps
            x = cx + side * half * t
            pts.append((x, top + h + spine_dip * (1 - t) ** 2 * 0.6))
        return pts

    for side in (-1, 1):
        d.polygon(page(side), fill=PAGE)
    # a soft shade along the spine
    d.line([(cx, top + spine_dip), (cx, top + h + spine_dip * 0.6)], fill=PAGE_SHADE, width=max(2, round(w * 0.012)))
    # lines of text
    for side in (-1, 1):
        for k in range(page_lines):
            y = top + h * (0.24 + k * 0.17)
            x0, x1 = cx + side * half * 0.16, cx + side * half * 0.8
            dip = lambda x: spine_dip * (1 - abs(x - cx) / half) ** 2
            d.line([(x0, y + dip(x0)), (x1, y + dip(x1))], fill=PAGE_SHADE, width=max(2, round(h * 0.045)))
    # the cover peeking out under the pages
    d.polygon([(cx - half - w * 0.02, top + h + w * 0.01), (cx, top + h + spine_dip * 0.6 + w * 0.05),
               (cx + half + w * 0.02, top + h + w * 0.01), (cx + half + w * 0.02, top + h + w * 0.05),
               (cx, top + h + spine_dip * 0.6 + w * 0.09), (cx - half - w * 0.02, top + h + w * 0.05)], fill=GOLD)


def rays(size, cx, cy, n, length, spread, width):
    """Light rising from the pages, soft-edged."""
    layer = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for i in range(n):
        a = math.radians(-90 + (i - (n - 1) / 2) * spread)
        r0, r1 = length * 0.18, length * (1.0 if i == (n - 1) // 2 else 0.8)
        d.line([(cx + r0 * math.cos(a), cy + r0 * math.sin(a)), (cx + r1 * math.cos(a), cy + r1 * math.sin(a))],
               fill=GOLD_LIGHT + (255,), width=width)
    glow = layer.filter(ImageFilter.GaussianBlur(width * 0.9))
    return Image.alpha_composite(glow, layer)


def draw(detail=True):
    img = tile(S, round(S * 0.22))
    cx = S / 2
    # a warm glow behind the book
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([cx - S * 0.34, S * 0.30, cx + S * 0.34, S * 0.86], fill=GOLD + (90,))
    img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(S * 0.08)))
    img = Image.alpha_composite(img, rays(S, cx, S * 0.53, 5 if detail else 3, S * 0.36, 26 if detail else 34, round(S * (0.034 if detail else 0.06))))
    d = ImageDraw.Draw(img)
    book(d, cx, S * 0.50, S * 0.70, S * 0.27, S * 0.06, 3 if detail else 0)
    return img


def main():
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
    os.makedirs(os.path.join(root, 'build'), exist_ok=True)
    full, simple = draw(True), draw(False)
    # small sizes use the simpler drawing (fewer rays, no text lines) so they stay crisp
    sizes = [256, 128, 64, 48, 32, 24, 16]
    frames = [(simple if s <= 32 else full).resize((s, s), Image.LANCZOS) for s in sizes]
    frames[0].save(os.path.join(root, 'build', 'icon.ico'), sizes=[(s, s) for s in sizes], append_images=frames[1:])
    full.resize((512, 512), Image.LANCZOS).save(os.path.join(root, 'build', 'icon.png'))
    full.resize((256, 256), Image.LANCZOS).save(os.path.join(root, 'resources', 'icon.png'))
    # preview sheet (not shipped): every size on a light and a dark strip
    sheet = Image.new('RGBA', (1000, 560), (240, 240, 240, 255))
    ImageDraw.Draw(sheet).rectangle([0, 280, 1000, 560], fill=(32, 32, 36, 255))
    x = 20
    for s, f in zip(sizes, frames):
        for y0 in (0, 280):
            sheet.paste(f, (x, y0 + (280 - s) // 2), f)
        x += s + 30
    sheet.save(os.environ.get('ICON_PREVIEW', os.path.join(root, 'build', 'icon-preview.png')))


if __name__ == '__main__':
    main()
