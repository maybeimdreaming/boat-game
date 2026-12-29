"""Makes the surface textures in public/textures from free photographs, and a few from nothing.

    python3 -m pip install numpy scipy pillow
    git clone --depth 1 https://github.com/wwwriks/wrad-textures        SRC/wrad
    git clone --depth 1 https://github.com/DaZCDude/ZCs-Spectacular-Textures SRC/zc
    python3 tools/textures/make.py SRC [name ...]

Every surface becomes four files. `<name>.webp` is its colour. `<name>-d.jpg` is its detail: which way it leans, across in
red and down in green, and in blue how rough it is. `<name>-s` and `<name>-s-d` are the same at half the size, for phones.
Photographs come with the light of the day they were taken in. That is flattened out, so that only the game's sun lights them.
"""
import sys, json
from pathlib import Path
from multiprocessing import Pool
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/textures'
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('.')
W, Z = 'wrad/seamless/', 'zc/textures/'
Image.MAX_IMAGE_PIXELS = None

# --- small tools. Everything wraps round, so that a surface can be laid edge to edge. ---
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)
lum = lambda c: c @ np.array([0.2126, 0.7152, 0.0722])
blur = lambda a, s: nd.gaussian_filter(a, s if np.ndim(s) else (s, s) + (0,) * (a.ndim - 2), mode='wrap')
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
unit = lambda a: (a - a.mean()) / (a.std() + 1e-9)


def noise(shape, cells, seed, octaves=4, gain=0.5):
    """Smooth wrapping noise, 0 on average and about 1 in spread. `cells` is how many blobs down and across."""
    r, out, k = np.random.default_rng(seed), np.zeros(shape), 1.0
    cy, cx = cells if np.ndim(cells) else (cells, cells)
    for _ in range(octaves):
        if cy > shape[0] or cx > shape[1]: break
        g = np.pad(r.standard_normal((cy, cx)), 3, mode='wrap')
        y = np.arange(shape[0]) * cy / shape[0] + 3
        x = np.arange(shape[1]) * cx / shape[1] + 3
        out += k * nd.map_coordinates(g, np.meshgrid(y, x, indexing='ij'), order=3, mode='nearest', prefilter=False)
        k *= gain; cy *= 2; cx *= 2
    return unit(out)


def photo(path, size=(1024, 1024), turn=False, crop=None):
    """A photograph in linear light, rows by columns by three."""
    im = Image.open(SRC / path).convert('RGB')
    if crop: im = im.crop(crop)
    if turn: im = im.transpose(Image.Transpose.ROTATE_90)
    if im.size != size: im = im.resize(size, Image.Resampling.LANCZOS)
    return lin(np.asarray(im, float) / 255)


def heal(c, share=0.09):
    """Hides the join of a photograph that does not quite wrap, with a copy of itself moved by half."""
    h, w = c.shape[:2]
    for ax, n in ((0, h), (1, w)):
        d = np.minimum(np.arange(n), n - 1 - np.arange(n)) / n
        k = step(0.0, share, d + 0.2 * share * 0)
        k = k.reshape((-1, 1, 1) if ax == 0 else (1, -1, 1))
        # A ragged edge to the blend, or it shows as a soft straight band.
        rag = noise((h, w), 24, 5 + ax, 3)[..., None] * 0.18 * (k > 0) * (k < 1)
        k = np.clip(k + rag, 0, 1)
        c = c * k + np.roll(c, n // 2, ax) * (1 - k)
    return c


def flatten(c, far=90, much=0.85, lift=0.35):
    """Takes the light out of a photograph: slow changes of brightness, and the blackness of small shadows."""
    y = np.maximum(lum(c), 1e-4)
    slow = np.exp(blur(np.log(y), far))
    c = c * ((slow.mean() / slow) ** much)[..., None]
    y = np.maximum(lum(c), 1e-4); near = np.exp(blur(np.log(y), 6))
    floor = np.exp(np.mean(np.log(near))) * 0.55
    return c * (1 + lift * np.maximum(floor / np.maximum(near, 1e-4) - 1, 0))[..., None]


def relief(c, bands=((1.2, 0.5), (4, 1.0), (14, 1.0)), flip=1.0):
    """How high each point is, guessed from how bright it is: hollows are dark. In pixels, roughly."""
    y = np.log(np.maximum(lum(c), 2e-3)); out = np.zeros(y.shape); last = y
    for s, k in bands:
        soft = blur(y, s); b = last - soft; last = soft
        out += k * s * np.tanh(b / (2.2 * b.std() + 1e-9))
    return out * flip


def lean(h, k):
    """Slopes of a height map given in pixels: -dh/dx and -dh/dy, then made into the first two parts of a normal."""
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * -0.5 * k
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * -0.5 * k
    n = np.sqrt(gx * gx + gy * gy + 1)
    return gx / n, gy / n


def tone(c, mean, sat=1.0):
    """Sets how much light a surface gives back on average, and how colourful it is."""
    y = lum(c)[..., None]; c = np.maximum(y + (c - y) * sat, 0)
    m = np.asarray(mean, float)
    return c * (m / lum(c).mean()) if m.ndim == 0 else c * (m / c.reshape(-1, 3).mean(0))


def surface(c, h, bump=1.0, rough=0.85, swing=0.10, pits=0.35, alpha=None, r=None):
    """Colour, height and roughness as they are kept. `swing` is how much brighter means smoother; `pits` darkens hollows."""
    hollow = np.clip(-(h - blur(h, 9)) / (h.std() * 2.5 + 1e-9), 0, 1)
    if r is None: r = rough - swing * np.tanh(unit(blur(lum(c), 1)) * 0.6) + 0.08 * hollow
    x, y = lean(h, bump)
    return c * (1 - pits * hollow)[..., None], np.dstack([x * 0.5 + 0.5, y * 0.5 + 0.5, np.clip(r, 0.03, 1)]), alpha


def boards(c, cuts, n=8, px=128, seed=1, pick=None):
    """Lays the boards of a photograph again, `n` side by side, each moved along and some turned round, so that no two neighbours match."""
    r, tall = np.random.default_rng(seed), c.shape[0]; row = []; k = len(cuts) - 1; pick = pick or [r.integers(k) for _ in range(n)]
    c = np.concatenate([c, c], 1)
    for j in pick:
        b = c[:, cuts[j]:cuts[j + 1]]
        x = np.linspace(0, b.shape[1] - 1, px); i = np.minimum(x.astype(int), b.shape[1] - 2); f = (x - i)[None, :, None]
        s = max(b.shape[1] / px * 0.45, 0.01); b = nd.gaussian_filter(b, (0, s, 0), mode='nearest')
        b = b[:, i] * (1 - f) + b[:, i + 1] * f
        if r.random() < 0.5: b = b[::-1]
        if r.random() < 0.5: b = b[:, ::-1]
        row.append(np.roll(b, r.integers(tall), 0) * r.uniform(0.86, 1.12))
    out = np.concatenate(row, 1); want = px * n // 2
    s = tall / want
    return nd.zoom(nd.gaussian_filter(out, (s * 0.45, 0, 0), mode='wrap'), (want / tall, 1, 1), order=1, mode='grid-wrap', grid_mode=True)


def board_height(n=8, px=128, gap=3.0, round_=9.0, deep=14.0):
    """Boards standing up from the gaps between them, with worn edges, in pixels."""
    x = np.arange(px) + 0.5; d = np.minimum(x, px - x)
    return np.tile(deep * step(gap * 0.3, gap, d) + 2.5 * np.sqrt(step(0, round_, d)), n)[None, :]


# --- the surfaces ---
def deck():
    c = photo(W + 'planks2.png'); c = boards(flatten(c, 80, 0.7, 0.2), [6, 231, 456, 685, 917], seed=4, pick=[2, 3, 2, 0, 2, 3, 1, 2])
    h = relief(c, ((1.0, 1.2), (3, 0.8))) * 0.9 + board_height()
    gap = step(0.6, 2.6, np.minimum(np.arange(1024) % 128 + .5, 128 - np.arange(1024) % 128 - .5))[None, :, None]
    return surface(tone(c, (0.235, 0.215, 0.19)) * (0.10 + 0.90 * gap), h, 0.42, 0.82, 0.07, 0.3)

def decking():
    c = photo(Z + 'T_wood01/T_wood01_albedo.jpg', (1500, 1500), True)
    c = boards(flatten(c, 120, 0.6, 0.2), [124, 509, 896, 1273, 1624], seed=9, pick=[0, 2, 1, 3, 0, 1, 2, 3])
    h = relief(c, ((1.0, 1.0), (3, 0.6))) * 0.7 + board_height(round_=7)
    gap = step(0.6, 2.4, np.minimum(np.arange(1024) % 128 + .5, 128 - np.arange(1024) % 128 - .5))[None, :, None]
    return surface(tone(c, (0.23, 0.125, 0.062), 0.9) * (0.10 + 0.90 * gap), h, 0.34, 0.62, 0.10, 0.3)

def rust():
    c = photo(W + 'rust2.png'); y = lum(c)[..., None]
    pale = step(0.18, 0.55, y); c = c * (1 - pale * 0.62) * (1 + pale * (np.array([1.12, 0.92, 0.8]) - 1))
    return surface(tone(flatten(c, 60, 0.7), (0.185, 0.072, 0.032), 0.92), relief(c), 0.27, 0.88, 0.05, 0.4)

def hull():
    c = photo(W + 'rust1.png'); h = relief(c, ((1.2, 0.8), (4, 0.7), (12, 0.5)))
    return surface(tone(flatten(c, 160, 0.5, 0.2), 0.115, 1.0), h, 0.34, 0.58, 0.05, 0.3)

def zinc():
    c = photo(W + 'metal3.png'); s = (1024, 1024)
    h = noise(s, 90, 3, 3) * 0.5 + unit(blur(lum(c), 1.0)) * 0.15
    y = unit(blur(lum(c), 1.5))
    return surface(tone(flatten(c, 120, 0.8, 0), (0.42, 0.44, 0.455), 0.6), h, 0.10, r=np.clip(0.42 - 0.07 * np.tanh(y) + 0.02 * noise(s, 30, 6), 0.2, 0.7), pits=0)

def chips(seed, much):
    """Where paint has come off: sharp-edged flakes, a few large ones and many small, gathered round the same places. 1 is bare."""
    s = (1024, 1024); where = noise(s, 4, seed, 3); big = noise(s, 22, seed + 1, 5, 0.6); small = noise(s, 85, seed + 2, 4, 0.6)
    return np.maximum(step(0, 0.10, big + where * 0.55 - much), step(0, 0.16, small + where * 0.75 - much - 0.15))

def paint():
    s = (1024, 1024); r = photo(W + 'rust2.png'); bare = chips(31, 2.45)
    scratch = step(2.7, 3.0, noise(s, (14, 420), 7, 2)) * step(0.4, 1.2, noise(s, 6, 8, 2)); bare = np.maximum(bare, scratch * 0.6)
    near = np.clip(blur(bare, 5) * 1.3, 0, 1); run = np.zeros(s); k = bare.copy()
    for i in range(230): k = np.roll(k, 1, 0) * 0.986; run = np.maximum(run, k)  # rust runs down from every chip
    run = blur(run, (3, 1.8)) * (0.6 + 0.4 * np.clip(noise(s, (4, 170), 12, 3), -1, 1)) * (1 - bare)
    stain = np.clip(near * 0.6 + run * 0.5, 0, 0.85) * (1 - bare)
    grime = 1 - 0.08 * np.clip(noise(s, (3, 14), 15, 4) + 0.3, 0, 2) - 0.03 * noise(s, 60, 16, 3)
    base = np.ones(s + (3,)) * 0.80 * grime[..., None]; rusty = tone(flatten(r, 60), (0.24, 0.092, 0.036))
    # Under a stain the picture holds the colour of the stain alone, and the see-through part says how thick it is, so that it looks right on any paint.
    w = step(0.02, 0.2, stain)[..., None]; c = base * (1 - w) + np.array([0.27, 0.115, 0.04]) * w; c = c * (1 - bare[..., None]) + rusty * bare[..., None]
    peel = noise(s, 70, 21, 2) * 0.5 + noise(s, 9, 22, 2) * 1.6  # brush marks, and the plate behind not quite flat
    h = peel - 2.6 * blur(bare, 0.8) + 1.0 * step(0.05, 0.6, blur(bare, 3)) * (1 - bare) + relief(r) * 0.3 * bare
    return surface(c, h, 0.30, pits=0.1, r=0.33 + 0.05 * noise(s, 12, 23, 4) + 0.30 * stain + 0.5 * bare, alpha=1 - np.clip(bare + stain * 0.9, 0, 1))

def tread():
    """Five-bar plate, as on gangways and ramps."""
    n = 1024; y, x = np.mgrid[0:n, 0:n] / n * 4; h = np.zeros((n, n))
    for cy in range(4):
        for cx in range(4):
            u, v = x - cx - 0.5, y - cy - 0.5
            if (cx + cy) % 2: u, v = v, u
            for b in range(-2, 3):
                d = np.sqrt((u / 0.40) ** 2 + ((v - b * 0.155) / 0.036) ** 2 * (1 + 0 * u)); h = np.maximum(h, 1 - step(0.55, 1.06, d))
    s = (n, n); worn = step(0.8, 1.0, h); p = photo(W + 'metal2.png'); grain = unit(blur(lum(flatten(p, 60)), 0.7))
    scr = step(2.2, 3.0, noise(s, (60, 700), 3, 1)) + step(2.2, 3.0, noise(s, (700, 60), 4, 1))
    dirt = np.clip(0.55 + 0.35 * noise(s, 14, 6, 4), 0, 1) * (1 - step(0.02, 0.5, h)) * (0.45 + 0.55 * step(0.0, 0.25, blur(h, 9)))
    c = np.ones(s + (3,)) * np.array([0.36, 0.355, 0.345]) * (1 + 0.05 * grain + 0.30 * worn + 0.12 * scr)[..., None]
    c = c * (1 - 0.62 * dirt[..., None]) + np.array([0.055, 0.045, 0.034]) * 0.62 * dirt[..., None]
    return surface(c, h * 9 + grain * 0.18, 0.75, pits=0.2, r=0.50 - 0.18 * worn + 0.34 * dirt + 0.04 * grain)

def rope():
    """Three strands laid to the right. Across the picture is along the rope, down is once round it."""
    n, m = 1024, 512; v, u = np.mgrid[0:m, 0:n]; u = (u + 0.5) / n; v = (v + 0.5) / m; s = (m, n)
    lay = 3 * v + 7 * u; f = lay - np.floor(lay) - 0.5; strand = np.sqrt(np.maximum(1 - (f * 2) ** 2, 0))
    wob = noise(s, (5, 14), 2, 3) * 0.12
    yarn = 24 * v + 10 * u + wob; g = yarn - np.floor(yarn) - 0.5; y1 = np.sqrt(np.maximum(1 - (g * 2) ** 2, 0))
    fib = noise(s, (130, 26), 8, 3, 0.7); fuzz = noise(s, (170, 340), 5, 2); tint = noise(s, (24, 9), 9, 2)  # fibres run nearly along the rope, as the yarns do
    h = 34 * strand + 5 * y1 * (0.5 + 0.5 * strand) + 1.1 * fib + 0.4 * fuzz
    c = np.ones(s + (3,)) * np.array([0.50, 0.405, 0.275]) * (1 + 0.15 * np.clip(fib, -2, 2) + 0.06 * fuzz + 0.08 * tint)[..., None]
    c = c * (0.16 + 0.84 * step(0.05, 0.80, strand))[..., None] * (0.55 + 0.45 * step(0.05, 0.75, y1))[..., None]
    return surface(c, h, 0.85, 0.93, 0.0, 0.15)

def brick():
    c = photo(Z + 'T_bricks01/T_bricks01_albedo.jpg'); y = lum(c); red = c[..., 0] / np.maximum(c[..., 2], 1e-3)
    clay = blur(step(1.7, 3.2, blur(red, 1.0)), 1.2)  # mortar is grey, brick is not
    c = c * (1 - (1 - clay[..., None]) * 0.42)
    h = clay * 7 + relief(c, ((1.2, 0.8), (3.5, 0.6))) * 0.7
    return surface(tone(flatten(c, 90, 0.6, 0.3), 0.155, 0.80), h, 0.42, 0.90, 0.04, 0.3)

def darkbrick():
    c = photo(W + 'bricks3.png'); red = blur(c[..., 0] / np.maximum(c[..., 1], 1e-3), 1.5); m = blur(step(1.04, 1.28, red), 2)
    h = (1 - m) * 7 + relief(c, ((1.2, 0.8), (4, 0.7))) * 0.8
    return surface(tone(flatten(c, 110, 0.8, 0.3), 0.115, 0.8), h, 0.36, 0.90, 0.04, 0.3)

def sandstone():
    c = photo(W + 'bricks5.png'); y = blur(lum(c), 2.0); face = blur(step(0.10, 0.24, y), 2)
    h = face * 9 + relief(c, ((1.2, 0.8), (4, 0.9), (14, 0.4))) * 0.8
    return surface(tone(flatten(c, 120, 0.35, 0.3), 0.30, 0.85), h, 0.36, 0.88, 0.04, 0.3)

def rubble():
    c = photo(W + 'rocks4.png'); h = relief(c, ((1.2, 0.7), (5, 0.7), (22, 1.6)))
    return surface(tone(flatten(c, 60, 0.45, 0.8), 0.19, 0.75), h, 0.34, 0.90, 0.05, 0.35)

def concrete():
    c = heal(photo(Z + 'T_concrete01/T_concrete01_albedo.jpg')); return surface(tone(flatten(c, 150, 0.35, 0.2), (0.315, 0.305, 0.285)), relief(c, ((1.0, 0.6), (4, 0.5))), 0.26, 0.90, 0.05, 0.25)

def castwall():
    c = photo(W + 'concrete3.png'); return surface(tone(flatten(c, 200, 0.5, 0.15), 0.285, 0.8), relief(c, ((1.2, 0.8), (5, 0.5))), 0.20, 0.86, 0.06, 0.25)

def boardwall():
    c = photo(W + 'concrete2.png'); return surface(tone(flatten(c, 170, 0.6, 0.3), 0.27, 0.6), relief(c, ((1.2, 0.8), (4, 0.6), (12, 0.5))), 0.26, 0.90, 0.05, 0.3)

def stucco():
    c = photo(Z + 'T_wall01/T_wall01_albedo.jpg'); h = relief(c, ((1.0, 0.6), (3, 0.9)))
    return surface(tone(flatten(c, 60, 1.0, 0.3), (0.62, 0.61, 0.585)), h, 0.24, 0.86, 0.03, 0.2, alpha=np.ones((1024, 1024)))

def tarmac():
    c = heal(photo(Z + 'T_asphalt01/T_asphalt01_albedo.jpg')); h = relief(c, ((1.0, 0.9), (3, 0.7)))
    return surface(tone(flatten(c, 60, 0.9, 0.2), (0.082, 0.080, 0.078)), h, 0.40, 0.88, 0.07, 0.3)

def paving():
    c = photo(W + 'street2.png'); return surface(tone(flatten(c, 45, 0.85, 0.3), 0.27, 0.8), relief(c, ((1.2, 0.6), (5, 0.35), (16, 0.7))), 0.24, 0.88, 0.05, 0.3)

def aggregate():
    c = photo(Z + 'T_pebble_pavement01/T_pebble_pavement01_albedo.jpg'); return surface(tone(flatten(c, 80, 0.8, 0.4), 0.21, 0.85), relief(c, ((1.2, 0.7), (4, 1.2))), 0.42, 0.80, 0.10, 0.35)

def grime():
    """Dirt on glass: dried runs, dust gathered at the bottom, wiped arcs. How much of it there is, is in the see-through part."""
    s = (1024, 1024); run = np.clip(noise(s, (2, 34), 4, 5) * 0.7 + noise(s, (5, 210), 5, 2) * 0.3, 0, 3); dust = np.clip(0.5 + 0.35 * noise(s, 5, 6, 5), 0, 1)
    spot = np.zeros(s); r = np.random.default_rng(3); yy, xx = np.mgrid[0:1024, 0:1024]
    for _ in range(900):  # dried drops leave a ring
        cy, cx, q = r.integers(1024), r.integers(1024), r.uniform(2, 11) ** 1.0; k = int(q + 4)
        iy, ix = np.mgrid[-k:k + 1, -k:k + 1]; d = np.sqrt(iy ** 2 + (ix * r.uniform(1.0, 1.2)) ** 2)
        ring = np.exp(-((d - q) / 1.0) ** 2) * 0.8 + (d < q) * 0.18; Y, X = (cy + iy) % 1024, (cx + ix) % 1024; spot[Y, X] = np.maximum(spot[Y, X], ring * r.uniform(0.2, 0.8))
    a = np.clip(0.10 * dust + 0.07 * run * step(-0.2, 1.5, noise(s, 4, 9, 2)) + 0.32 * spot * step(-0.4, 1.0, noise(s, 4, 10, 2)), 0, 0.85)
    return surface(np.ones(s + (3,)) * np.array([0.42, 0.385, 0.33]), blur(a, 1) * 2, 0.15, pits=0, r=0.25 + 0.7 * np.clip(a * 1.6, 0, 1), alpha=a)

def lawn():
    c = heal(photo(W + 'grass3.png')); return surface(tone(flatten(c, 60, 0.7, 0.45), (0.085, 0.125, 0.040), 0.85), relief(c, ((1.2, 0.9), (4, 1.0))), 0.50, 0.84, 0.05, 0.35)

def meadow():
    c = photo(W + 'grass2.png'); return surface(tone(flatten(c, 60, 0.7, 0.5), (0.095, 0.140, 0.030), 0.75), relief(c, ((1.4, 1.0), (5, 1.1))), 0.55, 0.78, 0.06, 0.4)

def dryturf():
    c = photo(W + 'grass4.png'); return surface(tone(flatten(c, 70, 0.7, 0.45), (0.185, 0.165, 0.098), 0.9), relief(c, ((1.2, 0.9), (4, 0.9))), 0.48, 0.90, 0.04, 0.35)

def moss():
    c = photo(W + 'grass5.png'); return surface(tone(flatten(c, 70, 0.7, 0.4), (0.125, 0.130, 0.036), 0.85), relief(c, ((1.4, 0.9), (5, 1.0), (16, 0.7))), 0.46, 0.93, 0.03, 0.35)

def soil():
    c = photo(W + 'dirt1.png'); return surface(tone(flatten(c, 80, 0.8, 0.3), (0.165, 0.130, 0.098)), relief(c, ((1.2, 0.8), (4, 0.9))), 0.42, 0.93, 0.03, 0.3)

def mud():
    c = photo(W + 'dirt2.png'); return surface(tone(flatten(c, 90, 0.8, 0.4), (0.150, 0.110, 0.078), 0.9), relief(c, ((1.4, 0.7), (6, 1.0), (18, 0.9))), 0.28, 0.88, 0.06, 0.3)

def sand():
    # Fine sand for its grain, and the shallow dents of trodden sand laid over it.
    c = heal(photo(W + 'sand1.png'), 0.12); t = photo(W + 'sand2.png'); dent = blur(unit(np.log(np.maximum(blur(lum(t), 7), 1e-3))), 5); g = noise((1024, 1024), 400, 4, 1)
    c = tone(flatten(c, 26, 0.9, 0.2), (0.50, 0.415, 0.295), 0.6) * (1 + 0.025 * g + 0.045 * np.clip(dent, -2, 2))[..., None]
    c = tone(c * np.array([1.06, 1.0, 0.90]), (0.50, 0.415, 0.295)); return surface(c, relief(c, ((1.0, 0.8), (4, 0.5))) + g * 0.1 + dent * 7, 0.22, 0.94, 0.02, 0.1)

def rock():
    c = heal(photo(W + 'stone2.png'), 0.06); return surface(tone(flatten(c, 60, 0.6, 0.55), (0.235, 0.222, 0.200), 0.9), relief(c, ((1.4, 0.7), (6, 0.8), (24, 1.4))), 0.26, 0.90, 0.04, 0.3)

def lichen():
    c = photo(W + 'stone4.png'); return surface(tone(flatten(c, 150, 0.3, 0.35), 0.17, 0.75), relief(c, ((1.4, 0.8), (6, 0.8), (20, 0.5))), 0.36, 0.90, 0.03, 0.3)

def forest():
    c = heal(photo(W + 'dirt4.png'), 0.06); return surface(tone(flatten(c, 60, 0.7, 0.5), (0.105, 0.062, 0.036), 0.80), relief(c, ((1.2, 0.9), (4, 1.1), (12, 0.6))), 0.46, 0.93, 0.03, 0.35)

def gravel():
    c = photo(W + 'rocks2.png'); return surface(tone(flatten(c, 60, 0.7, 0.45), (0.215, 0.205, 0.190), 0.9), relief(c, ((1.4, 0.7), (6, 1.5))), 0.50, 0.86, 0.05, 0.45)

def bark():
    c = heal(photo(W + 'wood4.png'), 0.06); return surface(tone(flatten(c, 70, 0.6, 0.55), (0.165, 0.088, 0.055), 0.8), relief(c, ((1.4, 0.8), (6, 1.0), (22, 1.3))), 0.46, 0.92, 0.03, 0.35)

def hedge():
    c = photo(W + 'foliage2.png'); return surface(tone(flatten(c, 70, 0.6, 0.45), (0.060, 0.098, 0.022), 0.75), relief(c, ((1.4, 0.8), (6, 1.2), (20, 0.8))), 0.50, 0.72, 0.06, 0.4)


def cut(im, a, b, wide, long=260):
    """One leaflet of a fern out of the photograph: from a to b, laid upright with the tip at the top. Its outline is drawn just inside the real one."""
    a, b = np.array(a, float), np.array(b, float); d = b - a; q = np.array([-d[1], d[0]]) / np.hypot(*d); w = 72; t = (np.arange(long) + 0.5) / long; x = (np.arange(w) + 0.5) / w * 2 - 1
    T, X = np.meshgrid(t, x, indexing='ij'); half = wide * (1 - 0.42 * T ** 1.6); P = a + d * T[..., None] * 0.985 + q * (X * half)[..., None]
    rgb = np.dstack([nd.map_coordinates(im[..., k], [np.mod(P[..., 1], im.shape[0]), np.mod(P[..., 0], im.shape[1])], order=1, mode='grid-wrap') for k in range(3)])
    edge = np.sqrt(np.clip(1 - np.clip((T - 0.80) / 0.20, 0, 1) ** 2, 0, 1)) * (0.93 + 0.05 * np.sin(T * 60)); return rgb[::-1], (np.abs(X) < edge)[::-1].astype(float), wide / np.hypot(*d)

def sprigs():
    """Four plants cut out of their background: a leafy twig, a fern frond, a tuft of grass, flowers. Each grows up from the middle of its bottom edge."""
    n, r = 1024, np.random.default_rng(12); sheet = np.zeros((2 * n, 2 * n, 3)); mask = np.zeros((2 * n, 2 * n)); high = np.zeros((2 * n, 2 * n))
    def lay(cell, rgb, a, x, y, turn, wide, tall, shade, up=0.0):
        """Puts a picture whose foot is its bottom middle at x, y (0 to 1, up from the bottom), leaning `turn` to the right."""
        ox, oy = (cell % 2) * n, (cell // 2) * n; W_, H_ = wide * n, tall * n; c, s = np.cos(turn), np.sin(turn); fx, fy = ox + x * n, oy + (1 - y) * n
        px = [fx + p * c + q * s for p in (-W_ / 2, W_ / 2) for q in (0, H_)]; py = [fy + p * s - q * c for p in (-W_ / 2, W_ / 2) for q in (0, H_)]
        x0, x1, y0, y1 = max(int(min(px)) - 1, ox + 6), min(int(max(px)) + 2, ox + n - 6), max(int(min(py)) - 1, oy + 6), min(int(max(py)) + 2, oy + n - 1)
        if x1 <= x0 or y1 <= y0: return
        Y, X = np.mgrid[y0:y1, x0:x1]; dx, dy = X + 0.5 - fx, fy - Y - 0.5; p = (dx * c - dy * s) / W_ + 0.5; q = (dx * s + dy * c) / H_
        at = [(1 - q) * rgb.shape[0] - 0.5, p * rgb.shape[1] - 0.5]; k = nd.map_coordinates(a, at, order=1, cval=0) * (q > 0) * (q < 1); 
        col = np.dstack([nd.map_coordinates(rgb[..., i], at, order=1, mode='nearest') for i in range(3)]) * shade
        S = (slice(y0, y1), slice(x0, x1)); sheet[S] = sheet[S] * (1 - k[..., None]) + col * k[..., None]; mask[S] = np.maximum(mask[S], k); high[S] = high[S] * (1 - k) + (up + 6 * (1 - (2 * p - 1) ** 2)) * k
    # The twig: one real leaf, many times.
    im = Image.open(SRC / Z / 'T_leaf01/T_leaf01_PNG.png').convert('RGBA'); im = im.resize((im.width * 520 // im.height, 520), Image.Resampling.LANCZOS); L = np.asarray(im, float) / 255; leaf, la = tone(lin(L[..., :3]), (0.115, 0.185, 0.045), 0.95), L[..., 3]; leaf = np.where(la[..., None] > 0.9, leaf, np.array([0.115, 0.185, 0.045]))
    wood = np.ones((200, 8, 3)) * np.array([0.10, 0.065, 0.04]) * (0.6 + 0.8 * np.sin(np.linspace(0.3, 2.8, 8)))[None, :, None]; full = np.ones((200, 8)); ratio = leaf.shape[1] / leaf.shape[0]
    spine = lambda t: (0.5 + 0.07 * np.sin(t * 2.6), 0.0 + 0.80 * t)
    for i in range(24): (x, y), (x1, y1) = spine(i / 24), spine((i + 1.4) / 24); lay(0, wood, full, x, y, np.arctan2(x1 - x, y1 - y), 0.016 * (1 - 0.6 * i / 24), np.hypot(x1 - x, y1 - y), 1)
    for i in range(15):
        t = 0.12 + 0.88 * i / 14; side = 1 if i % 2 else -1; x, y = spine(t); size = (0.25 + 0.09 * np.sin(np.pi * t)) * r.uniform(0.85, 1.12); turn = side * (1.45 - 0.85 * t) + r.uniform(-0.35, 0.35)
        if i == 14: turn = 0.1
        lay(0, leaf, la, x, y, turn, size * ratio * r.uniform(0.62, 1.0), size, r.uniform(0.62, 1.12), r.uniform(0, 14))
    # The fern: leaflets of a real one, set along a new stem.
    f = np.asarray(Image.open(SRC / W / 'foliage5.png').convert('RGB'), float) / 255; f = lin(np.roll(f, (-256, -256), (0, 1)))
    bits = [cut(f, a, b, w) for a, b, w in (((567, 363), (566, 478), 12.5), ((606, 386), (616, 493), 12.5), ((643, 403), (658, 477), 12.5), ((679, 420), (692, 488), 11.5), ((713, 433), (731, 487), 11.5))]
    rib = np.ones((200, 8, 3)) * np.array([0.10, 0.13, 0.035]) * (0.7 + 0.6 * np.sin(np.linspace(0.3, 2.8, 8)))[None, :, None]; stem = lambda t: (0.5 + 0.05 * np.sin(t * 2.2) - 0.03 * t, 0.96 * t)
    for i in range(22, -1, -1):
        t = 0.14 + 0.83 * i / 22; tall = 0.265 * np.sin(np.pi * min(0.20 + 0.80 * t, 1.0)) ** 0.75 * (1 if t < 0.93 else 0.8) + 0.018; x, y = stem(t)
        for side in (-1, 1): rgb, a, w = bits[r.integers(5)]; h_ = tall * r.uniform(0.92, 1.06); lay(1, tone(rgb, (0.085, 0.155, 0.028), 0.9), a, x, y + 0.006 * side, side * (1.32 - 0.50 * t + r.uniform(-0.05, 0.05)), min(max(h_ * w * 2.0, 0.012), 0.035), h_, (0.86 if side < 0 else 1.0) * r.uniform(0.85, 1.12), 2)
    for i in range(40): (x, y), (x1, y1) = stem(i / 40), stem((i + 1.3) / 40); lay(1, rib, full, x, y, np.arctan2(x1 - x, y1 - y), 0.013 * (1 - 0.75 * i / 40), np.hypot(x1 - x, y1 - y), 1, 5)
    # Grass: blades that bow over, darker at the foot, dry at some tips.
    grass = [np.array(k) for k in ((0.105, 0.165, 0.030), (0.080, 0.140, 0.028), (0.150, 0.190, 0.045), (0.240, 0.205, 0.095))]
    def blade(cell, x, tall, bow, wide, col, dry=0.0, up=0.0, tip=0.05):
        N = 26; px, py, a = x, 0.0, bow * 0.15
        for i in range(N):
            t = i / N; w = wide * (1 - t) ** 0.55 * min(1, 0.6 + 2 * t) + 0.0012; seg = tall / N; c = col * (0.30 + 0.80 * min(1, t * 1.8)) * (1 - dry * t) + np.array([0.27, 0.22, 0.10]) * dry * t
            strip = np.ones((6, 12, 3)) * c * (np.array([0.80, 0.95, 1.05, 1.10, 1.02, 0.80, 0.80, 1.0, 1.12, 1.08, 0.98, 0.82]))[None, :, None]; lay(cell, strip, np.ones((6, 12)), px, py, a, w, seg * 1.35, 1, up)
            px += np.sin(a) * seg; py += np.cos(a) * seg; a += bow / N * (0.5 + 1.6 * t)
        return px, py
    for i in range(120):
        k = i / 120; g = grass[r.choice(4, p=[0.4, 0.35, 0.17, 0.08])] * r.uniform(0.8, 1.15) * (0.55 + 0.5 * k); x = 0.5 + float(np.clip(r.normal(0, 0.085), -0.2, 0.2)); blade(2, x, r.uniform(0.35, 0.97) * (1 - 1.1 * abs(x - 0.5)), float(np.clip((x - 0.5) * 2.4 + r.normal(0, 0.32), -0.95, 0.95)), r.uniform(0.009, 0.017), g, max(0, r.normal(0.05, 0.3)), k * 12)
    # Flowers on thin stalks among a little grass.
    for i in range(60): x = 0.5 + float(np.clip(r.normal(0, 0.11), -0.24, 0.24)); blade(3, x, r.uniform(0.2, 0.55), float(np.clip((x - 0.5) * 2 + r.normal(0, 0.4), -0.9, 0.9)), r.uniform(0.008, 0.014), grass[r.integers(3)] * r.uniform(0.7, 1.1), 0, 2)
    yy, xx = np.mgrid[0:96, 0:96] / 95 * 2 - 1; q = np.hypot(xx, yy); ang = np.arctan2(yy, xx)
    def bloom(petals, long, inner, heart, colour):
        w = np.abs(np.mod(ang * petals / (2 * np.pi) + 0.15 * np.sin(ang * 3), 1) - 0.5) * 2; edge = long * (1 - 0.55 * w ** 3) * (0.93 + 0.07 * np.sin(np.floor(ang * petals / 6.283) * 4.1)); on = q < edge
        c = np.ones((96, 96, 3)) * np.array(colour) * (0.72 + 0.34 * np.clip(q, 0, 1) - 0.30 * step(0.6, 1.0, w))[..., None]; mid = q < inner; c[mid] = np.array(heart) * (0.75 + 0.5 * np.random.default_rng(3).random((96, 96)))[mid][:, None]; return c, on.astype(float)
    kinds = [bloom(17, 0.98, 0.27, (0.62, 0.38, 0.03), (0.78, 0.77, 0.72)), bloom(5, 0.92, 0.20, (0.40, 0.30, 0.03), (0.72, 0.48, 0.02)), bloom(12, 0.95, 0.22, (0.35, 0.28, 0.06), (0.30, 0.20, 0.50))]
    for i in range(17):
        x = float(np.clip(0.5 + r.normal(0, 0.13), 0.26, 0.74)); j = r.choice(3, p=[0.5, 0.3, 0.2]); px, py = blade(3, x, r.uniform(0.40, 0.88), (x - 0.5) * 1.2 + r.normal(0, 0.18), 0.0055, grass[1] * 0.9, 0, 6); c, a = kinds[j]; d = (0.088, 0.055, 0.060)[j] * r.uniform(0.85, 1.1); tilt = r.uniform(0.45, 0.95)
        lay(3, c, a, px, min(py, 0.93) - d * tilt / 2, r.uniform(-0.4, 0.4), d, d * tilt, r.uniform(0.85, 1.05), 16)
    half = lambda x: (x[0::2, 0::2] + x[1::2, 0::2] + x[0::2, 1::2] + x[1::2, 1::2]) / 4; m3 = half(mask); c = half(sheet * mask[..., None]) / np.maximum(m3, 1e-3)[..., None]; h = half(high)
    # Clear pixels take the colour beside them, so that no pale or dark rim shows from afar.
    near = nd.distance_transform_edt(m3 < 0.5, return_distances=False, return_indices=True); c = c[near[0], near[1]]; soft = blur(c, 6); d = np.clip(nd.distance_transform_edt(m3 < 0.5) / 12, 0, 1)[..., None]; c = c * (1 - d) + soft * d
    x, y = lean(blur(h, 0.7), 0.30); return c, np.dstack([x * 0.5 + 0.5, y * 0.5 + 0.5, m3]), None


# name: (how it is made, metres across and down, where it comes from, what it is)
MINE = 'made here'
ALL = {
    'deck': (deck, (1.16, 0.58), W + 'planks2.png', 'Silver-grey dock planks'), 'decking': (decking, (1.12, 0.56), Z + 'T_wood01', 'Oiled brown planks'),
    'rust': (rust, (0.6, 0.6), W + 'rust2.png', 'Thick rust'), 'hull': (hull, (2.4, 2.4), W + 'rust1.png', 'Old painted plates, rusting at the seams'),
    'paint': (paint, (2.0, 2.0), W + 'rust2.png', 'Painted steel, chipped. Takes any colour'), 'zinc': (zinc, (0.7, 0.7), W + 'metal3.png', 'Galvanised steel'),
    'tread': (tread, (0.5, 0.5), W + 'metal2.png', 'Five-bar tread plate'), 'rope': (rope, (0.16, 0.0628), MINE, 'Three-strand rope'),
    'brick': (brick, (1.25, 1.25), Z + 'T_bricks01', 'Old red brick'), 'darkbrick': (darkbrick, (0.75, 0.75), W + 'bricks3.png', 'Dark brick'),
    'sandstone': (sandstone, (0.75, 0.75), W + 'bricks5.png', 'Pale stone blocks'), 'rubble': (rubble, (1.1, 1.1), W + 'rocks4.png', 'Boulder wall'),
    'concrete': (concrete, (1.5, 1.5), Z + 'T_concrete01', 'Plain concrete'), 'castwall': (castwall, (2.4, 2.4), W + 'concrete3.png', 'Cast concrete with tie holes'),
    'boardwall': (boardwall, (1.3, 1.3), W + 'concrete2.png', 'Weathered concrete cast against boards'), 'stucco': (stucco, (1.2, 1.2), Z + 'T_wall01', 'Rendered wall. Takes any colour'),
    'tarmac': (tarmac, (1.0, 1.0), Z + 'T_asphalt01', 'Tarmac'), 'paving': (paving, (0.9, 0.9), W + 'street2.png', 'Worn paving blocks'),
    'aggregate': (aggregate, (0.8, 0.8), Z + 'T_pebble_pavement01', 'Pebbled concrete'), 'grime': (grime, (1.5, 1.5), MINE, 'Dirt on glass'),
    'lawn': (lawn, (0.8, 0.8), W + 'grass3.png', 'Short grass'), 'meadow': (meadow, (0.8, 0.8), W + 'grass2.png', 'Long grass'),
    'dryturf': (dryturf, (1.3, 1.3), W + 'grass4.png', 'Dry, worn grass'), 'moss': (moss, (0.6, 0.6), W + 'grass5.png', 'Moss'),
    'soil': (soil, (0.9, 0.9), W + 'dirt1.png', 'Bare earth with small stones'), 'mud': (mud, (1.2, 1.2), W + 'dirt2.png', 'Trodden mud'),
    'sand': (sand, (1.4, 1.4), W + 'sand2.png', 'Dry beach sand'), 'rock': (rock, (1.6, 1.6), W + 'stone2.png', 'Grey rock'),
    'lichen': (lichen, (1.4, 1.4), W + 'stone4.png', 'Rock with lichen'), 'forest': (forest, (0.9, 0.9), W + 'dirt4.png', 'Forest floor'),
    'gravel': (gravel, (0.7, 0.7), W + 'rocks2.png', 'Sharp gravel'), 'bark': (bark, (0.7, 0.7), W + 'wood4.png', 'Deep red-brown bark'),
    'hedge': (hedge, (0.9, 0.9), W + 'foliage2.png', 'Clipped hedge'),
    'sprigs': (sprigs, (2, 2), W + 'foliage5.png, ' + Z + 'T_leaf01', 'Leafy twig, fern, grass and flowers, cut out'),
}


def save(name, c, d, a):
    size = 0; c8 = Image.fromarray((np.clip(srgb(np.clip(c, 0, 1)), 0, 1) * 255 + 0.5).astype('uint8')); d8 = Image.fromarray((np.clip(d, 0, 1) * 255 + 0.5).astype('uint8'))
    if a is not None: a = 0.25 + 0.75 * np.clip(a, 0, 1)  # never nothing, or browsers forget the colour there. The shader undoes it.
    if a is not None: c8.putalpha(Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype('uint8')))
    for tag, k, q in (('', 1, 78), ('-s', 2, 78)):
        to = (c8.width // k, c8.height // k)
        if k == 1: p, n = c8, d8
        else:  # Halve in linear light and keep the edges joined
            half = lambda x: x.reshape(to[1], k, to[0], k, -1).mean((1, 3)); p = Image.fromarray((srgb(half(np.clip(c, 0, 1))) * 255 + 0.5).astype('uint8')); n = Image.fromarray((half(np.clip(d, 0, 1)) * 255 + 0.5).astype('uint8'))
            if a is not None: p.putalpha(Image.fromarray((half(np.clip(a, 0, 1))[..., 0] * 255 + 0.5).astype('uint8')))
        p.save(OUT / f'{name}{tag}.webp', quality=q, method=6, exact=True, alpha_quality=80); n.save(OUT / f'{name}{tag}-d.jpg', quality=71, subsampling=0, optimize=True, progressive=True)
        size += (OUT / f'{name}{tag}.webp').stat().st_size + (OUT / f'{name}{tag}-d.jpg').stat().st_size if k == 1 else 0
    return size


def one(name):
    fn, m, src, what = ALL[name]; c, d, a = fn(); size = save(name, c, d, a)
    join = lambda x: max(np.abs(x[:, 0] - x[:, -1]).mean() / (np.abs(np.diff(x, axis=1)).mean() + 1e-9), np.abs(x[0] - x[-1]).mean() / (np.abs(np.diff(x, axis=0)).mean() + 1e-9))
    mean = np.clip(c, 0, 1).reshape(-1, 3).mean(0) if a is None else (c * a[..., None]).reshape(-1, 3).sum(0) / max(a.sum(), 1)
    return name, dict(m=m, px=c.shape[1::-1], mean=[round(float(v), 3) for v in mean], alpha=a is not None), round(join(lum(c)), 2), size


HEADER = '''Where the pictures in this folder come from.
Written by tools/textures/make.py, which also makes them. Change it there.

The photographs were given away under CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/) by the people who publish
them: free to use in anything, sold or not, with no credit required. Their light was evened out, their edges joined, and the
relief was worked out from them.

wriks thanks other people for a few pictures in that collection, among them "Zach Smith, rust image", without saying which.
The collection as a whole, those included, is published as CC0.

Taken on 2026-12-29 from wrad-textures at 8b8ae35 and ZCs-Spectacular-Textures at a866769.
'''


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True); names = sys.argv[2:] or list(ALL)
    with Pool(4) as p:
        for name, info, join, size in p.imap(one, names): print(f'{name:10} {size // 1024:4} KB  join {join}  {json.dumps(info)}', flush=True)
    HOMES = {W: ('wriks (WRAD TEXTURES)', 'https://github.com/wwwriks/wrad-textures'), Z: ("ZC's Spectacular Textures", 'https://github.com/DaZCDude/ZCs-Spectacular-Textures')}
    text = HEADER
    for name, (_, m, src, what) in ALL.items():
        text += f'\n{name}.webp, {name}-d.jpg, {name}-s.webp, {name}-s-d.jpg\n{what}, {m[0]:g} by {m[1]:g} m\n' if name != 'sprigs' else f'\nsprigs.webp, sprigs-d.jpg, sprigs-s.webp, sprigs-s-d.jpg\n{what}. The leaves are photographs, the grass and flowers are made here\n'
        for one_ in src.split(', '):
            home = next((h for k, h in HOMES.items() if one_.startswith(k)), None)
            text += f'CC0 1.0, photograph by {home[0]}\n{home[1]}, {one_.split("/", 1)[1]}\n' if home else 'Made for this game by tools/textures/make.py\n'
    (OUT / 'SOURCES.txt').write_text(text)
