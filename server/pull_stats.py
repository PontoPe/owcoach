#!/usr/bin/env python3
"""Cron job: pull OverFast stats and append a timestamped snapshot to history.json.

Runs on your Debian home server so snapshots happen on a schedule (accurate day
boundaries) instead of only when you open the app. Stdlib only — no pip needed.

  python3 pull_stats.py "PontoPe#1810"            # pc, all gamemodes combined
  python3 pull_stats.py "PontoPe#1810" pc all
  python3 pull_stats.py "PontoPe#1810" pc competitive

Env fallback: OW_TAG, OW_PLATFORM, OW_GAMEMODE.
Snapshot format matches the app exactly: {ts(ms), tag, summary}.
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
HIST = os.path.join(HERE, "history.json")
CAP = 400  # keep the most recent N snapshots


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "owcoach-server/0.1", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.loads(r.read())


def main():
    tag = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get("OW_TAG", "")).strip()
    if not tag:
        sys.exit("usage: pull_stats.py 'Name#1234' [platform] [gamemode]")
    platform = sys.argv[2] if len(sys.argv) > 2 else os.environ.get("OW_PLATFORM", "pc")
    gamemode = sys.argv[3] if len(sys.argv) > 3 else os.environ.get("OW_GAMEMODE", "")  # "" / "all" = combined

    qs = {}
    if platform and platform != "all":
        qs["platform"] = platform
    if gamemode and gamemode != "all":
        qs["gamemode"] = gamemode
    url = f"https://overfast-api.tekrop.fr/players/{urllib.parse.quote(tag.replace('#','-'))}/stats/summary"
    if qs:
        url += "?" + urllib.parse.urlencode(qs)

    summary = get(url)
    snap = {"ts": int(time.time() * 1000), "tag": tag, "summary": summary}

    hist = []
    if os.path.exists(HIST):
        try:
            hist = json.load(open(HIST, encoding="utf-8"))
        except Exception:
            hist = []
    hist.append(snap)
    hist = hist[-CAP:]
    tmp = HIST + ".tmp"
    json.dump(hist, open(tmp, "w", encoding="utf-8"))
    os.replace(tmp, HIST)  # atomic, so the server never serves a half-written file
    print(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] appended snapshot "
          f"({len(summary.get('heroes', {}))} heroes) -> {len(hist)} total")


if __name__ == "__main__":
    main()
