#!/usr/bin/env python3
"""owlive — passive live enemy-comp detector for the OW Pick Helper.

Reads the Overwatch scoreboard off-screen (NO game memory, NO input injection),
identifies the 5 enemy hero portraits via perceptual hashing, and serves the
result at http://127.0.0.1:<port>/enemies so ow_pick_helper.html can auto-fill
the enemy panel.

  python detect.py          # watch the screen, serve results (normal use)
  python detect.py --once   # single read to the terminal (debugging)

See README for the TOS/risk note. Passive screen capture only.
"""
import json
import socketserver
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler
from pathlib import Path

import imagehash
import mss
from PIL import Image

HERE = Path(__file__).resolve().parent
CFG = json.loads((HERE / "config.json").read_text(encoding="utf-8"))
NAMES = json.loads((HERE / "hero_names.json").read_text(encoding="utf-8"))
TPL_DIR = HERE / "templates"
HASH_SIZE = 16  # 256-bit phash

# shared, served as JSON
STATE = {"enemies": [], "confidence": 0.0, "ts": 0}


def load_templates():
    refs = []
    for p in sorted(TPL_DIR.glob("*.png")):
        app_name = NAMES.get(p.stem)
        if not app_name:
            continue  # hero not in the app roster -> skip
        try:
            img = Image.open(p).convert("RGB")
            refs.append((app_name, imagehash.phash(img, hash_size=HASH_SIZE)))
        except Exception as e:
            print(f"  skip {p.name}: {e}")
    return refs


REFS = load_templates()


def grab_frame(sct):
    mon = sct.monitors[CFG.get("monitor", 1)]
    raw = sct.grab(mon)
    return Image.frombytes("RGB", raw.size, raw.bgra, "raw", "BGRX")


def crop_boxes(frame):
    e = CFG["enemy_icons"]
    x, y0, step, size = e["x"], e["first_y"], e["y_step"], e["size"]
    return [frame.crop((x, y0 + i * step, x + size, y0 + i * step + size))
            for i in range(e.get("count", 5))]


def identify(crop):
    """Return (app_name, phash_distance) for the closest hero. Lower = better."""
    h = imagehash.phash(crop, hash_size=HASH_SIZE)
    best_name, best_d = None, 10 ** 9
    for name, rh in REFS:
        d = h - rh
        if d < best_d:
            best_name, best_d = name, d
    return best_name, best_d


def detect_once(sct):
    frame = grab_frame(sct)
    thresh = CFG.get("match_threshold", 22)
    names, dists = [], []
    for c in crop_boxes(frame):
        n, d = identify(c)
        if d <= thresh:
            names.append(n)
            dists.append(d)
    names = sorted(set(names))  # comp has no duplicate heroes
    conf = round(1 - (sum(dists) / len(dists)) / 64, 2) if dists else 0.0
    return names, conf


def watch():
    interval = CFG.get("poll_interval", 0.5)
    min_det = CFG.get("min_detected", 3)
    stable = CFG.get("stable_frames", 2)
    pending, count = None, 0
    with mss.mss() as sct:
        while True:
            try:
                names, conf = detect_once(sct)
            except Exception as e:
                print("capture error:", e)
                time.sleep(1)
                continue
            if len(names) >= min_det:
                if names == pending:
                    count += 1
                else:
                    pending, count = names, 1
                if count >= stable and names != STATE["enemies"]:
                    STATE.update(enemies=names, confidence=conf, ts=int(time.time()))
                    print(f"[{time.strftime('%H:%M:%S')}] enemies: "
                          f"{', '.join(names)}  (conf {conf})")
            time.sleep(interval)


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.split("?")[0] not in ("/enemies", "/"):
            self.send_error(404)
            return
        body = json.dumps(STATE).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass  # quiet


def serve():
    port = CFG.get("port", 8766)
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(("127.0.0.1", port), Handler) as httpd:
        print(f"serving enemies on http://127.0.0.1:{port}/enemies")
        httpd.serve_forever()


def main():
    if not REFS:
        print("No templates loaded. Run:  python fetch_icons.py")
        sys.exit(1)
    if CFG["enemy_icons"]["size"] == 0:
        print("enemy_icons not calibrated (size=0). See README -> Calibrate.")
        sys.exit(1)
    if "--once" in sys.argv:
        with mss.mss() as sct:
            names, conf = detect_once(sct)
        print(json.dumps({"enemies": names, "confidence": conf}, indent=2))
        return
    threading.Thread(target=serve, daemon=True).start()
    print(f"Loaded {len(REFS)} hero templates. Watching screen (Ctrl+C to stop).")
    print("Open the scoreboard (hold Tab) in a match to detect the enemy comp.")
    watch()


if __name__ == "__main__":
    main()
