#!/usr/bin/env python3
"""Download hero portrait icons from the OverFast API into templates/.

These seed the matcher. Scoreboard icons differ slightly from these portraits;
if matching is weak, rebuild templates from your own screenshots (see README).
"""
import json
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
TPL = HERE / "templates"
TPL.mkdir(exist_ok=True)
API = "https://overfast-api.tekrop.fr/heroes"
UA = {"User-Agent": "owlive/0.1 (personal pick-helper)"}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read()


def main():
    try:
        heroes = json.loads(get(API))
    except Exception as e:
        print("Failed to reach OverFast:", e)
        sys.exit(1)
    print(f"{len(heroes)} heroes from OverFast")
    ok = 0
    for h in heroes:
        key = h.get("key")
        url = h.get("portrait") or h.get("icon")
        if not key or not url:
            print("  no portrait:", key)
            continue
        try:
            (TPL / f"{key}.png").write_bytes(get(url))
            ok += 1
        except Exception as e:
            print("  FAIL", key, e)
    print(f"Saved {ok} icons to {TPL}")
    print("Next: calibrate (see README), then `python detect.py`.")


if __name__ == "__main__":
    main()
