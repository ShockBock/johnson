#!/usr/bin/env python3
"""Serve the game on localhost and open it in the default browser. --no-open just serves."""
import functools, http.server, json, os, sys, threading, urllib.parse, webbrowser
import fallout2, mapfiles, sync

link, lock = fallout2.Link(), threading.Lock()

def written():
    """When the server's own files were last changed. The page is read anew on every reload, but these only when starting."""
    try:
        return [os.path.getmtime(f) for f in (os.path.abspath(__file__), fallout2.__file__, mapfiles.__file__, sync.__file__)]
    except OSError:
        return None
STARTED = written()
own = sync.linked()   # campaigns and dialogues in a repository of their own
stores = mapfiles.stores(os.environ.get("JOHNSON_MAPS") or os.path.dirname(os.path.abspath(__file__)), own)   # the tests use a folder of their own
syncing = sync.Sync(own, lock) if own else None
SYNCED = "campaigns", "dialogues", "dialogue_context"

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")   # edits show up on reload
        super().end_headers()

    def ours(self):
        """Is this the game's own page asking? Other sites must not reach the player's files, or stop the server."""
        port = self.server.server_port
        hosts = f"127.0.0.1:{port}", f"localhost:{port}"
        origin = self.headers.get("Origin")
        return (self.headers.get("Host") in hosts and (origin is None or origin in ["http://" + h for h in hosts])
                and self.headers.get("Sec-Fetch-Site", "same-origin") == "same-origin")

    def reply(self, body, code=200, kind="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        url = urllib.parse.urlsplit(self.path)
        if not url.path.startswith("/api/"):
            return super().do_GET()
        if not self.ours():
            return self.send_error(403)
        name = urllib.parse.unquote(url.path[5:])
        if name == "fallout2":
            with lock:
                return self.reply({**link.status(), "old": written() != STARTED})
        if name == "folders":
            try:
                return self.reply(fallout2.browse(urllib.parse.parse_qs(url.query).get("path", [""])[0]))
            except ValueError as e:
                return self.reply({"problem": str(e)}, 400)
        if name == "sync":
            return self.reply(syncing.status() if syncing else {"linked": False})
        store, _, one = name.partition("/")
        if store in stores:
            try:
                if not one or not hasattr(stores[store], "read"):
                    if syncing and store in SYNCED:
                        syncing.fresh()
                    return self.reply(stores[store].list())
                with lock:
                    data = stores[store].read(one)
                    if syncing and store in SYNCED:
                        syncing.reading(stores[store], one, data)
                return self.reply(data, kind=stores[store].kind(one))
            except ValueError as e:
                return self.reply({"problem": str(e)}, 404)
            except OSError:
                return self.reply({"problem": "Can't read the folder."}, 500)
        with lock:
            link.status()
            game = link.game
        kind, _, file = name.partition("/")
        if kind in ("sounds", "music"):
            files = getattr(game, kind) if game else {}
            if not file:
                return self.reply(sorted(files))
            try:
                data = fallout2.Fallout2.read(files, file)
            except (OSError, ValueError):
                data = None
            if data:
                return self.reply(data, kind="application/octet-stream")
        self.send_error(404)

    def do_POST(self):
        if not self.ours() or not self.headers.get("Origin"):
            return self.send_error(403)
        if self.path == "/quit":
            self.send_response(204)
            self.end_headers()
            threading.Thread(target=self.server.shutdown).start()
        elif self.path == "/api/sync":
            if syncing:
                syncing.now(20)
            self.reply(syncing.status() if syncing else {"linked": False})
        elif self.path == "/api/fallout2":
            try:
                path = json.loads(self.rfile.read(min(65536, int(self.headers.get("Content-Length", 0)))))["path"]
                with lock:
                    link.set(os.path.abspath(path))
                    self.reply(link.status())
            except (ValueError, KeyError, TypeError) as e:
                self.reply({"problem": str(e)}, 400)
            except OSError:
                self.reply({"problem": "Can't read that folder, or can't save the setting."}, 400)
        elif self.path.startswith("/api/") and self.path.split("/")[2] in stores:
            url = urllib.parse.urlsplit(self.path)
            store, _, name = urllib.parse.unquote(url.path[5:]).partition("/")
            try:
                size = int(self.headers.get("Content-Length", 0))
                if not 0 < size <= mapfiles.LARGEST:
                    raise ValueError("This file is too large.")
                data = self.rfile.read(size)
                kept = stores[store]
                with lock:
                    if url.query == "move" and hasattr(kept, "move"):
                        done = kept.move(name, data.decode())
                        if done and syncing:
                            syncing.moved(getattr(kept, "tree", kept), name, data.decode(), hasattr(kept, "tree"))
                    elif url.query == "remove" and hasattr(kept, "remove"):
                        done = kept.remove(name)
                    elif url.query in ("", "replace"):
                        ours = syncing and store in SYNCED
                        kept.check(data) if ours else None
                        done = kept.save(name, syncing.saving(kept, name, data) if ours and url.query else data, url.query == "replace")
                        if ours and done:
                            syncing.reading(kept, name, data)
                    else:
                        raise ValueError("That can't be done here.")
                if syncing and done and (store in SYNCED or store in ("campaign_images", "dialogue_folders")):
                    syncing.touched()
                self.reply({"saved": done})
            except (ValueError, AttributeError) as e:
                self.reply({"problem": str(e)}, 400)
            except OSError:
                self.reply({"problem": "Can't write to the folder."}, 500)
        else:
            self.send_error(404)

    def log_message(self, *args): pass

class Server(http.server.ThreadingHTTPServer):
    allow_reuse_address = sys.platform != "win32"   # there it would let two games share a port, instead of failing

if __name__ == "__main__":
    root = os.path.dirname(os.path.abspath(__file__))
    port = int(os.environ.get("PORT", 8321))
    handler = functools.partial(Handler, directory=root)
    try:
        server = Server(("127.0.0.1", port), handler)
    except OSError:
        server = Server(("127.0.0.1", 0), handler)   # port taken: use any free one
    url = f"http://127.0.0.1:{server.server_port}/"
    print(f"Project Johnson: {url}  (Ctrl+C stops)", flush=True)
    if syncing:
        syncing.start()
    if "--no-open" not in sys.argv:
        threading.Timer(0.3, webbrowser.open, [url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    server.server_close()
    if syncing:
        syncing.finish()
