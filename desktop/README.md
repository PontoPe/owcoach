# OWCoach desktop (.exe)

Wraps the HTML tool in a native window so it runs as a normal Windows app instead
of a browser tab. Uses **pywebview** (Edge **WebView2**, preinstalled on Windows 11)
+ **PyInstaller** to produce a single `OWCoach.exe`.

## Build

From the **repo root** (the folder containing `ow_pick_helper.html`):

```
desktop\build.bat
```

That will:
1. install deps,
2. generate the app **icon** (`desktop\OWCoach.ico`, via `make_icon.py`),
3. build **`dist\OWCoach.exe`** (`--onefile --windowed --icon`),
4. create a **Desktop shortcut** (`OWCoach.lnk`) pointing at the exe.

Double-click the desktop shortcut to run.

## Run from source (no build)

```
pip install -r desktop\requirements.txt
python desktop\app.py
```

## Pieces

- `app.py` — pywebview launcher + localhost server (stable `http://127.0.0.1:8799`
  origin so fetch works and localStorage persists).
- `make_icon.py` — draws a crosshair/target `.ico` in the app palette.
- `make_shortcut.bat` — (re)creates the Desktop shortcut without a full rebuild.
- `build.bat` — does all of the above.

## Notes

- WebView2 profile is stored in `%LOCALAPPDATA%\OWCoach` with `private_mode=False`,
  so **snapshots / goals / logged matches survive restarts and rebuilds**.
- **Auto-sync on open**: launching re-syncs OverFast if the last snapshot is >20h
  old, so trend history builds passively.
- Data here is separate from a regular browser (different origin).
- Windows 11 has WebView2 built in. On Windows 10 without it, install the
  "Evergreen WebView2 Runtime" from Microsoft once.
- Custom icon art: replace `make_icon.py`'s drawing, or drop your own
  `desktop\OWCoach.ico` (build.bat uses it if present).
```
