#!/usr/bin/env python3
"""Serve the game on localhost and open it in the default browser. --no-open just serves."""
import functools, http.server, os, sys, threading, webbrowser

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")   # edits show up on reload
        super().end_headers()
    def do_POST(self):   # Exit game: only from the game's own page
        if self.path == "/quit" and self.headers.get("Origin") == f"http://127.0.0.1:{self.server.server_port}":
            self.send_response(204)
            self.end_headers()
            threading.Thread(target=self.server.shutdown).start()
        else:
            self.send_error(403)
    def log_message(self, *args): pass

root = os.path.dirname(os.path.abspath(__file__))
port = int(os.environ.get("PORT", 8321))
handler = functools.partial(Handler, directory=root)
try:
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
except OSError:
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)   # port taken: use any free one
url = f"http://127.0.0.1:{server.server_port}/"
print(f"Project Johnson: {url}  (Ctrl+C stops)", flush=True)
if "--no-open" not in sys.argv:
    threading.Timer(0.3, webbrowser.open, [url]).start()
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
