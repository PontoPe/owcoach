#!/usr/bin/env python3
"""OverFast stats fallback — only needed if the browser can't fetch directly (CORS).

Writes stats.json next to ow_pick_helper.html; the app loads it when you click Sync.

  python fetch_stats.py "PontoPe#1234"
  python fetch_stats.py "PontoPe#1234" pc competitive
  python fetch_stats.py "PontoPe#1234" console quickplay

Your Overwatch career profile must be set to PUBLIC.
"""
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

tag = sys.argv[1] if len(sys.argv) > 1 else input("BattleTag (Name#1234): ").strip()
platform = sys.argv[2] if len(sys.argv) > 2 else "pc"
gamemode = sys.argv[3] if len(sys.argv) > 3 else "competitive"

pid = tag.replace("#", "-")
params = {k: v for k, v in (("platform", platform), ("gamemode", gamemode)) if v}
url = f"https://overfast-api.tekrop.fr/players/{urllib.parse.quote(pid)}/stats/summary"
if params:
    url += "?" + urllib.parse.urlencode(params)

req = urllib.request.Request(url, headers={"User-Agent": "owstats/0.1", "Accept": "application/json"})
try:
    with urllib.request.urlopen(req, timeout=30) as r:
        summary = json.loads(r.read())
except urllib.error.HTTPError as e:
    if e.code == 404:
        sys.exit("Profile not found — check the BattleTag, platform, and that the profile is PUBLIC.")
    raise

out = Path(__file__).resolve().parent.parent / "stats.json"
out.write_text(json.dumps({"battletag": tag, "summary": summary}), encoding="utf-8")
n = len((summary or {}).get("heroes", {}))
print(f"Wrote {out}  ({n} heroes). Reload ow_pick_helper.html and click Sync.")
