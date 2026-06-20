# OWCoach stats server (Debian)

Pulls your OverFast stats on a schedule and serves them to the app, so snapshots
have **accurate, regular timing** instead of only firing when you open the app.

```
Debian cron ──pull_stats.py──> history.json ──serve.py(:8770,CORS)──> app "Pull from server"
```

Stdlib only — no pip install.

## Setup

1. Copy this `server/` folder to the Debian box, e.g. `/home/pedro/owcoach-server/`.
2. **Test a pull:**
   ```
   cd /home/pedro/owcoach-server
   python3 pull_stats.py 'PontoPe#1810' pc all
   cat history.json | head -c 200
   ```
3. **Schedule it** — `crontab -e`, then (daily at 05:00, clean day boundaries):
   ```
   0 5 * * * cd /home/pedro/owcoach-server && /usr/bin/python3 pull_stats.py 'PontoPe#1810' pc all >> pull.log 2>&1
   ```
   For finer timing use every 6h: `0 */6 * * *` (OverFast only changes after matches, so daily is usually enough).
4. **Serve it** — run `serve.py` as a service. Create `/etc/systemd/system/owcoach.service`:
   ```ini
   [Unit]
   Description=OWCoach stats server
   After=network.target
   [Service]
   ExecStart=/usr/bin/python3 /home/pedro/owcoach-server/serve.py 8770
   WorkingDirectory=/home/pedro/owcoach-server
   Restart=always
   User=pedro
   [Install]
   WantedBy=multi-user.target
   ```
   Then:
   ```
   sudo systemctl enable --now owcoach
   ```
5. **Open the port on your LAN** (if ufw is on): `sudo ufw allow 8770/tcp`.
6. **Point the app at it**: open `performance.html` → **Home server** field → `http://<debian-ip>:8770` → **Pull from server**. After that it auto-pulls every time you open the app, and merges the server's snapshots into your trends / daily breakdown / leak board.

## Notes

- Profile must be **public** for OverFast to read it.
- `history.json` is the source of truth once configured; the app merges it (dedupes by timestamp). Local auto-sync-on-open is skipped when a server URL is set.
- Timestamps are epoch **milliseconds** to match the app.
- Want it fully centralized? Copy the app files (`ow_pick_helper.html`, `performance.html`, `ow_stats.js`, `ow_data.json`) into this folder too — then `serve.py` hosts the app itself at `http://<server-ip>:8770/ow_pick_helper.html` (same-origin, no CORS, open from any device).
