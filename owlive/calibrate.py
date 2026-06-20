#!/usr/bin/env python3
"""Capture the screen so you can dial in the enemy-icon coordinates.

  python calibrate.py --delay 6          # wait 6s, then grab -> calib_full.png
  python calibrate.py --delay 6 --boxes  # also crop the current config boxes

Flow: launch Overwatch (Borderless windowed is easiest), start a match, run this
with --delay, ALT-TAB to the game and HOLD Tab until the countdown fires. Open
calib_full.png, read the pixel coords of the 5 stacked enemy portraits, and put
x / first_y / y_step / size into config.json. Re-run with --boxes to verify the
crops land dead-on each portrait.
"""
import json
import sys
import time
from pathlib import Path

import mss
from PIL import Image

HERE = Path(__file__).resolve().parent
CFG = json.loads((HERE / "config.json").read_text(encoding="utf-8"))


def grab():
    with mss.mss() as sct:
        mon = sct.monitors[CFG.get("monitor", 1)]
        raw = sct.grab(mon)
        return Image.frombytes("RGB", raw.size, raw.bgra, "raw", "BGRX")


def arg(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def main():
    delay = int(arg("--delay", 0) or 0)
    if delay:
        print(f"Switch to Overwatch and HOLD Tab. Capturing in {delay}s...")
        for i in range(delay, 0, -1):
            print(i, end=" ", flush=True)
            time.sleep(1)
        print()
    img = grab()
    out = HERE / "calib_full.png"
    img.save(out)
    print(f"saved {out}  ({img.size[0]}x{img.size[1]})")
    if "--boxes" in sys.argv:
        e = CFG["enemy_icons"]
        x, y0, st, s = e["x"], e["first_y"], e["y_step"], e["size"]
        for i in range(e.get("count", 5)):
            t = y0 + i * st
            img.crop((x, t, x + s, t + s)).save(HERE / f"calib_box_{i}.png")
        print("saved calib_box_0..N.png — each should be one clean enemy portrait")


if __name__ == "__main__":
    main()
