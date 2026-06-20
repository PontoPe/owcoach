# owlive — live enemy-comp detector

Feeds the OW Pick Helper a live enemy comp by reading the in-game **scoreboard**
off your screen. No official Overwatch live API exists, so — like Counterwatch —
this reads what the game already shows you.

## ⚠ Risk (read once)

- **Passive screen capture only.** It does not read game memory, hook the game
  process, or send any input. Same category as OBS / streaming overlays.
- This is **not officially sanctioned by Blizzard**. The only blessed route is an
  Overwolf app. Risk is low but nonzero, and a ban is irreversible. Personal/local
  use only; never add input automation.

## How it works

`detect.py` grabs your monitor a few times a second, crops the 5 enemy hero
portraits off the scoreboard, matches each against a library of hero icons
(perceptual hash), and serves the result at `http://127.0.0.1:8766/enemies`.
The web app polls that and auto-fills the **Enemy heroes** panel.

```
Overwatch scoreboard ──grab──> crop 5 boxes ──phash match──> enemies.json
                                                                   │
ow_pick_helper.html ◀──poll http://127.0.0.1:8766/enemies ─────────┘
```

## Setup

1. **Install deps** (needs Python 3.9+):
   ```
   pip install -r requirements.txt
   ```
2. **Get hero icons:**
   ```
   python fetch_icons.py
   ```
3. **Set your resolution** in `config.json` (`display.w/h`, and `monitor` if you
   use more than one screen).
4. **Calibrate the enemy icon box** (one-time, per resolution):
   - Launch Overwatch in **Borderless windowed**, start any match.
   - Run `python calibrate.py --delay 6`, alt-tab to the game, hold **Tab**.
   - Open `calib_full.png`. Read the pixel position of the 5 stacked enemy
     portraits and fill `enemy_icons` in `config.json`:
     - `x` = left edge of the portrait column
     - `first_y` = top of the topmost enemy portrait
     - `y_step` = vertical pixels from one portrait to the next
     - `size` = portrait width/height in px
   - Verify: `python calibrate.py --delay 6 --boxes` → each `calib_box_*.png`
     should be one clean portrait.
5. **Run it:**
   ```
   python detect.py
   ```
6. Open `ow_pick_helper.html`, click **◉ Live: OFF** to turn it ON.

## Tuning

- **Wrong / missing heroes:** the CDN portraits differ a bit from scoreboard
  icons. Best fix — rebuild templates from your own shots: crop each
  `calib_box_*.png` when you know the hero and save it as
  `templates/<overfast-key>.png` (keys are the filenames `fetch_icons.py` wrote).
- **Misses (too few detected):** raise `match_threshold` (e.g. 22 → 28).
- **False matches when scoreboard is closed:** lower `match_threshold`, or raise
  `min_detected` / `stable_frames`.
- New heroes not appearing: add their `overfast-key -> App Name` to
  `hero_names.json` (and the hero to the app's `enemyRoster`).

## Notes

- Detection only works while the scoreboard is visible (hold Tab). Between reads
  the last known comp is kept; toggle Live OFF to edit enemies by hand.
- Everything stays on `127.0.0.1`. Nothing is uploaded.
