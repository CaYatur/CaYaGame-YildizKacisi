"""Yıldız Kaçışı: simge (icon) ve kapak (cover) görsellerini üretir.
Kullanım: python3 tools/make-art.py   (Pillow gerekir; yazı tipi olarak sistemdeki Inter/DejaVu kullanılır)
Çıktı: assets/img/icon-512.png, icon-128.png, icon-64.png, assets/img/cover.png
"""
import math
import os
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'assets', 'img')
os.makedirs(OUT, exist_ok=True)

PINK = (236, 72, 153)
PINK_L = (251, 207, 232)
VIOLET = (124, 58, 237)
CRIMSON = (190, 18, 60)
ORANGE = (249, 115, 22)
AMBER = (254, 215, 170)

SERCE = [0, -24, 5, -12, 8, -2, 18, 8, 19, 13, 8, 12, 6, 16]


def mirror(half):
    pts = list(half)
    for i in range(len(half) - 2, -1, -2):
        pts += [-half[i], half[i + 1]]
    return [(pts[i], pts[i + 1]) for i in range(0, len(pts), 2)]


def vgrad(w, h, top, bottom):
    img = Image.new('RGB', (w, h), top)
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    return img


def glow_layer(size, items, blur):
    layer = Image.new('RGBA', size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for (x, y, rx, ry, col, a) in items:
        d.ellipse([x - rx, y - ry, x + rx, y + ry], fill=col + (a,))
    return layer.filter(ImageFilter.GaussianBlur(blur))


def stars(img, n, seed, scale=1.0):
    rnd = random.Random(seed)
    d = ImageDraw.Draw(img)
    w, h = img.size
    for _ in range(n):
        x, y = rnd.random() * w, rnd.random() * h
        r = rnd.choice([0.6, 0.8, 1.0, 1.4, 2.0]) * scale
        a = rnd.randint(90, 255)
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 236, 246, a))


def ship(img, cx, cy, s, angle=0.0, boost=True):
    w, h = img.size
    pts = mirror(SERCE)
    ca, sa = math.cos(angle), math.sin(angle)

    def tr(p):
        x, y = p[0] * s, p[1] * s
        return (cx + x * ca - y * sa, cy + x * sa + y * ca)

    # motor ışıması ve alev
    fl = 32 if boost else 18
    flame = [tr((-5, 12)), tr((5, 12)), tr((0, 12 + fl))]
    g = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(g)
    fx, fy = tr((0, 22))
    gd.ellipse([fx - 18 * s, fy - 18 * s, fx + 18 * s, fy + 18 * s], fill=PINK + (200,))
    gd.polygon(flame, fill=PINK_L + (255,))
    img.alpha_composite(g.filter(ImageFilter.GaussianBlur(7 * s)))
    d = ImageDraw.Draw(img)
    d.polygon(flame, fill=(255, 255, 255, 235))
    inner = [tr((-2.5, 12)), tr((2.5, 12)), tr((0, 12 + fl * 0.55))]
    d.polygon(inner, fill=(255, 255, 255, 255))
    # gövde
    body = [tr(p) for p in pts]
    d.polygon(body, fill=PINK + (255,))
    # ışıklı sol yarı (basit gölgelendirme)
    left = [tr(p) for p in pts if p[0] <= 0.01]
    d.polygon(left + [tr((0, 16))], fill=(244, 114, 182, 255))
    d.line(body + [body[0]], fill=PINK_L + (255,), width=max(1, int(1.2 * s)))
    d.line([tr((-8, 2)), tr((-16, 10))], fill=PINK_L + (200,), width=max(1, int(s)))
    d.line([tr((8, 2)), tr((16, 10))], fill=PINK_L + (200,), width=max(1, int(s)))
    ck = [tr((math.cos(a) * 2.6, -8 + math.sin(a) * 5.2)) for a in [i / 24 * math.tau for i in range(24)]]
    d.polygon(ck, fill=PINK_L + (255,))
    hl = [tr((math.cos(a) * 1.1 - 0.6, -10 + math.sin(a) * 2.4)) for a in [i / 16 * math.tau for i in range(16)]]
    d.polygon(hl, fill=(255, 255, 255, 255))


def wave(img, level, amp, phase=0.0):
    w, h = img.size
    y0 = h * (1 - level)
    pts = [(0, h)]
    for x in range(0, w + 10, 10):
        pts.append((x, y0 + math.sin(x * 0.012 + phase) * amp + math.sin(x * 0.005 - phase) * amp))
    pts.append((w, h))
    band = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    bd = ImageDraw.Draw(band)
    bd.polygon(pts, fill=CRIMSON + (190,))
    img.alpha_composite(band)
    edge = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    ed = ImageDraw.Draw(edge)
    ed.line(pts[1:-1], fill=ORANGE + (255,), width=int(amp * 1.6))
    img.alpha_composite(edge.filter(ImageFilter.GaussianBlur(amp)))
    d = ImageDraw.Draw(img)
    d.line(pts[1:-1], fill=AMBER + (255,), width=max(2, int(amp * 0.35)))


def orb(img, x, y, r, col):
    g = glow_layer(img.size, [(x, y, r * 2.4, r * 2.4, col, 190)], r)
    img.alpha_composite(g)
    d = ImageDraw.Draw(img)
    d.ellipse([x - r * 0.62, y - r * 0.62, x + r * 0.62, y + r * 0.62], fill=(255, 255, 255, 255))
    d.ellipse([x - r * 0.9, y - r * 0.9, x + r * 0.9, y + r * 0.9], outline=(219, 39, 119, 255), width=max(1, int(r * 0.25)))


def drone(img, x, y, r, col=(244, 114, 182)):
    g = glow_layer(img.size, [(x, y, r * 1.8, r * 1.8, col, 120)], r * 0.8)
    img.alpha_composite(g)
    d = ImageDraw.Draw(img)
    d.polygon([(x, y + r), (x + r, y), (x, y - r * 0.8), (x - r, y)], fill=col + (255,), outline=(255, 255, 255, 160))
    d.ellipse([x - r * 0.22, y - r * 0.22, x + r * 0.22, y + r * 0.22], fill=(255, 255, 255, 255))


def font(size, bold=True):
    cands = ['/usr/share/fonts/opentype/inter/InterDisplay-ExtraBold.otf', '/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf',
             '/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']
    if not bold:
        cands = ['/usr/share/fonts/opentype/inter/InterDisplay-Medium.otf', '/usr/share/fonts/opentype/inter/Inter-Medium.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']
    for c in cands:
        if os.path.exists(c):
            return ImageFont.truetype(c, size)
    return ImageFont.load_default()


def make_icon(S=1024):
    img = vgrad(S, S, (30, 9, 32), (10, 13, 20)).convert('RGBA')
    img.alpha_composite(glow_layer((S, S), [(S * 0.25, S * 0.3, S * 0.45, S * 0.35, PINK, 110), (S * 0.8, S * 0.2, S * 0.4, S * 0.3, VIOLET, 110)], S * 0.09))
    stars(img, 160, 7, S / 512)
    # yıldız (çöken çekirdek) sağ üstte
    img.alpha_composite(glow_layer((S, S), [(S * 0.8, S * 0.18, S * 0.06, S * 0.06, (255, 255, 255), 230), (S * 0.8, S * 0.18, S * 0.14, S * 0.14, (253, 186, 116), 110)], S * 0.03))
    wave(img, 0.2, S * 0.018, 1.2)
    ship(img, S * 0.5, S * 0.47, S / 64 * 0.78, 0.0, True)
    orb(img, S * 0.2, S * 0.46, S * 0.022, PINK)
    orb(img, S * 0.82, S * 0.56, S * 0.018, PINK)
    # yuvarlak köşe maskesi
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
    out = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    for size in (512, 128, 64):
        out.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, 'icon-%d.png' % size), optimize=True)


def make_cover(W=2400, H=1260):
    img = vgrad(W, H, (22, 9, 26), (10, 13, 20)).convert('RGBA')
    img.alpha_composite(glow_layer((W, H), [(W * 0.7, H * 0.35, W * 0.35, H * 0.45, PINK, 90), (W * 0.95, H * 0.15, W * 0.25, H * 0.3, VIOLET, 110), (W * 0.15, H * 0.9, W * 0.3, H * 0.3, CRIMSON, 80)], W * 0.05))
    stars(img, 420, 11, 2.2)
    img.alpha_composite(glow_layer((W, H), [(W * 0.9, H * 0.14, W * 0.035, W * 0.035, (255, 255, 255), 230), (W * 0.9, H * 0.14, W * 0.08, W * 0.08, (253, 186, 116), 110)], W * 0.015))
    # düşmanlar ve mermiler
    for (x, y) in [(0.62, 0.22), (0.7, 0.16), (0.78, 0.24), (0.9, 0.42)]:
        drone(img, W * x, H * y, 30)
    rnd = random.Random(5)
    for i in range(16):
        a = i / 16 * math.tau
        orb(img, W * 0.72 + math.cos(a) * (240 + rnd.random() * 30), H * 0.42 + math.sin(a) * (170 + rnd.random() * 20), 14, PINK)
    wave(img, 0.2, 22, 0.6)
    ship(img, W * 0.72, H * 0.62, 6.0, 0.0, True)
    # oyuncu mermileri
    d = ImageDraw.Draw(img)
    for dx in (-26, -10, 10, 26):
        for k in range(3):
            x, y = W * 0.72 + dx * 1.2, H * 0.62 - 190 - k * 120
            d.rounded_rectangle([x - 5, y - 26, x + 5, y + 26], radius=5, fill=(255, 255, 255, 230))
        # başlık
    shade = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shade).rectangle([0, 0, W * 0.55, H], fill=(10, 13, 20, 120))
    img.alpha_composite(shade.filter(ImageFilter.GaussianBlur(120)))
    d = ImageDraw.Draw(img)
    f1, f2, f3 = font(196), font(84, False), font(58, False)
    tg = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(tg).text((140, 380), 'Yıldız Kaçışı', font=f1, fill=PINK + (255,))
    img.alpha_composite(tg.filter(ImageFilter.GaussianBlur(30)))
    d.text((140, 380), 'Yıldız Kaçışı', font=f1, fill=(255, 255, 255, 255))
    d.text((146, 620), 'Star Escape', font=f2, fill=PINK_L + (255,))
    d.text((146, 760), 'Hızlan · Sıyır · Kaç', font=f3, fill=(232, 236, 243, 210))
    img = img.resize((W // 2, H // 2), Image.LANCZOS)
    img.convert('RGB').save(os.path.join(OUT, 'cover.png'), optimize=True)


if __name__ == '__main__':
    make_icon()
    make_cover()
    print('ok')
