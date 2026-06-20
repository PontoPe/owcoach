# PontoPe Coach — Overwolf app

A personal OW2 coach. Not an overlay — a desktop window. Reads the official
Overwolf Game Events Provider (GEP) and coaches against your documented leak
(dies early / overextends / hoards utility).

## What it shows

- **Live leak meter** — deaths, elims, deaths-per-10 vs your 8.4 baseline, with
  alerts ("first death 9s in — that's the overextend", "got a pick — RESET").
- **Your hero** — live tips/improves pulled from `data/ow_data.json`.
- **Enemy comp** — built from the **kill feed** (`kill` events) as fights happen;
  auto-upgrades to the GEP `roster` the moment Overwolf exposes the enemy team.
- **Best picks this map** — the map auto-detects from `match_info`; the same pick
  engine + matchup logic as `ow_pick_helper.html`, downgraded by the live comp.
- **GEP debug panel** — dumps the raw roster/events and prints **"Enemy hero
  names from roster: YES/NO"** — your live answer to "did the update ship?"

## Load it (sideload, no store submission)

1. Open **Overwolf Settings → About → Development** (enable Developer options),
   then **"Load unpacked extension"** and pick this `owcoach-overwolf` folder.
   (Menu wording varies slightly by Overwolf version — look for "Development" /
   "Load unpacked".)
2. Launch Overwatch 2. The app auto-starts (or open it from the Overwolf dock).
3. Toggle the window with **Ctrl+Shift+O**.

## First-run calibration (one time, needs a real match)

GEP payload field names vary by version, so the parser in `background.js` is
defensive (best-effort guesses + raw capture). In your first match:

1. Open the **GEP debug** panel.
2. Check **game classId** — if it isn't `21626`, put the shown value in
   `manifest.json` (`game_ids`) and `background.js` (`OW2_IDS`).
3. Look at **raw roster / last events**. If your hero, deaths, or enemy names are
   blank, the real field names differ from the guesses — adjust `readHero()`,
   `readTeam()`, `onKill()`, `onDeath()` in `background.js` to match the raw keys.
4. **"Enemy hero names from roster: YES"** means the enemy-roster update shipped —
   the app then uses it instead of the kill feed automatically.

## Notes

- `data/ow_data.json` is a **copy** of the repo's file (Overwolf apps are
  self-contained). Re-copy it when you update the main one.
- Verified so far only in DEMO mode (open `coach.html` in a browser). Live GEP
  behavior is confirmed on first real match via the debug panel.
- `../owlive` (screen-capture detector) is the optional booster if you want the
  full enemy comp at second 0 before the roster update ships.
