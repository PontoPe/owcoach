#!/usr/bin/env python3
"""Serve history.json with permissive CORS so the OW coach app can pull it.
Stdlib only. Binds 0.0.0.0 so other devices on your LAN can reach it.

  python3 serve.py            # port 8770
  python3 serve.py 8770

Tip: if you drop the app's HTML/JS in this folder too, this also HOSTS the app
(open http://<server-ip>:8770/ow_pick_helper.html) — then it's same-origin, no CORS needed.
"""
import http.server
import os
import socketserver
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8770


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=HERE, **k)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


def main():
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("0.0.0.0", PORT), Handler) as httpd:
        print(f"serving {HERE} on 0.0.0.0:{PORT}  (history.json + CORS)")
        httpd.serve_forever()


if __name__ == "__main__":
    main()
