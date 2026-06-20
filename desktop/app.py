#!/usr/bin/env python3
"""PontoPe OW Coach — desktop wrapper.

Runs the local HTML tool in a native window via pywebview (Edge WebView2 on
Windows 11, so modern JS + fetch work). A tiny localhost HTTP server backs it so
the page has a stable http origin (fetch to OverFast works, localStorage persists).

Run from source:   python desktop/app.py
Build a .exe:       see desktop/build.bat  (PyInstaller, single file)
"""
import http.server
import os
import socketserver
import sys
import threading

import webview

PORT = 8799  # keep fixed: localStorage is keyed by origin, so a stable port keeps history


def resource_dir():
    # PyInstaller --onefile unpacks bundled data to sys._MEIPASS; otherwise use the repo root.
    if getattr(sys, "frozen", False):
        return sys._MEIPASS
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


ROOT = resource_dir()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass  # quiet


def serve():
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", PORT), Handler) as httpd:
        httpd.serve_forever()


def main():
    threading.Thread(target=serve, daemon=True).start()
    # persist WebView2 profile (localStorage/history) across runs — NOT the temp unpack dir
    store = os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "OWCoach")
    os.makedirs(store, exist_ok=True)
    webview.create_window(
        "PontoPe OW Coach",
        f"http://127.0.0.1:{PORT}/ow_pick_helper.html",
        width=1180, height=920, text_select=True,
    )
    # private_mode=False + storage_path => localStorage survives restarts (history accrues)
    webview.start(private_mode=False, storage_path=store)


if __name__ == "__main__":
    main()
