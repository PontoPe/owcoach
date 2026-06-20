#!/usr/bin/env python3
"""Generate desktop/OWCoach.ico — a crosshair/target mark in the app palette.
Multi-resolution .ico (16-256px). Run by build.bat; needs Pillow."""
from pathlib import Path

from PIL import Image, ImageDraw

BG = (14, 17, 22)      # --bg
RING = (249, 158, 26)  # --accent (orange)
ACC = (90, 160, 255)   # --accent2 (blue)


def render(size):
    s = size * 4  # supersample for crisp edges, downscale at the end
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.18), fill=BG + (255,))
    cx = cy = s / 2
    R = s * 0.30
    w = max(2, int(s * 0.055))
    d.ellipse([cx - R, cy - R, cx + R, cy + R], outline=RING + (255,), width=w)
    L, g = s * 0.42, R * 0.45  # crosshair reach and inner gap
    d.line([cx, cy - L, cx, cy - g], fill=RING + (255,), width=w)
    d.line([cx, cy + g, cx, cy + L], fill=RING + (255,), width=w)
    d.line([cx - L, cy, cx - g, cy], fill=RING + (255,), width=w)
    d.line([cx + L, cy, cx + g, cy], fill=RING + (255,), width=w)
    dot = s * 0.06
    d.ellipse([cx - dot, cy - dot, cx + dot, cy + dot], fill=ACC + (255,))
    return img.resize((size, size), Image.LANCZOS)


def main():
    sizes = [16, 32, 48, 64, 128, 256]
    out = Path(__file__).resolve().parent / "OWCoach.ico"
    render(256).save(out, format="ICO", sizes=[(z, z) for z in sizes])
    print("wrote", out)


if __name__ == "__main__":
    main()
