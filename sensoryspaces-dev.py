#!/usr/bin/env python3
"""Local preview for the sensoryspaces.life site (folder: sensoryspaces-site/).

Mimics Cloudflare Pages: /pricing serves pricing.html, unknown paths serve
404.html, and nothing is cached so a reload always shows what is on disk.

Usage:  python sensoryspaces-dev.py [port]     (default 5700)
"""
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sensoryspaces-site")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_head(self):
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        fs = self.translate_path(path)
        if not os.path.exists(fs) and os.path.exists(fs + ".html"):
            q = self.path[len(path):]
            self.path = path + ".html" + q
        elif not os.path.exists(fs):
            self.path = "/404.html"
            f = super().send_head()
            return f
        return super().send_head()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5700
    print(f"Serving {ROOT} on http://localhost:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
