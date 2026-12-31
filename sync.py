"""Keeps the folder of campaigns and dialogues in step with a private git repository, so that they can be worked on from more than one device.
An open editor counts as one more device: what it last read or wrote is remembered, so saving never undoes what came in meanwhile."""
import hashlib, json, os, subprocess, threading, time
import fallout2, mapfiles

QUIET, MOST, AGAIN, FRESH = 20, 120, 60, 30   # seconds: without a save before syncing, at most until then, until another try, and how long a sync counts as recent
BRANCH, REMOTE = "refs/heads/main", "refs/remotes/origin/main"
GONE = object()

def linked():
    """The folder set as "mod_files" in the settings, or None."""
    try:
        with open(fallout2.config_file(), encoding="utf-8") as f:
            return json.load(f).get("mod_files")
    except (OSError, ValueError, AttributeError):
        return None

# ---- merging. base: what both sides began with, None if there was nothing ----

def merge_rows(base, ours, theirs, clashes):
    """Two versions of a card, field by field. Where both changed a field, ours stays and its name goes into clashes."""
    out = {}
    for key in [*ours, *(k for k in theirs if k not in ours)]:
        b, o, t = (row.get(key, GONE) for row in (base, ours, theirs))
        if o != t and o != b and t != b:
            clashes.append(key)
            keep = t if o is GONE else o
        else:
            keep = t if o == b else o
        if keep is not GONE:
            out[key] = keep
    return out

def merge_campaigns(base, ours, theirs):
    """(merged, clashes). A card deleted on one side and changed on the other stays."""
    clashes, cards = [], lambda c: {card["id"]: card for card in c.get("cards", [])}
    b, o, t = cards(base), cards(ours), cards(theirs)
    kept = {}
    for id in [*o, *(i for i in t if i not in o)]:
        if id in o and id in t:
            kept[id] = merge_rows(b.get(id, {}), o[id], t[id], clashes)
        else:
            card = o.get(id) or t[id]
            if card != b.get(id):   # new, or changed since the other side deleted it
                kept[id] = card
    for card in list(kept.values()):   # an area stays as long as something in it does
        area = card.get("area")
        if isinstance(area, str) and area not in kept and (area in o or area in t):
            kept[area] = o.get(area) or t[area]
    common = [i for i in b if i in o and i in t]
    first, second = (t, o) if [i for i in o if i in common] == common else (o, t)   # the order of whichever side moved cards
    order = [i for i in first if i in kept]
    before = None
    for id in second:   # what only the other side has goes behind what it follows there
        if id in kept and id not in order:
            order.insert(order.index(before) + 1 if before in order else 0, id)
        if id in order:
            before = id
    top = lambda c: {k: v for k, v in c.items() if k not in ("info", "cards")}
    return {**merge_rows(top(base), top(ours), top(theirs), clashes), "info": merge_rows(base.get("info", {}), ours.get("info", {}), theirs.get("info", {}), clashes),
            "cards": [kept[i] for i in order]}, clashes

def campaign(data):
    """A campaign as read, or None if it isn't one that can be merged."""
    try:
        c = json.loads(data)
        good = c["format"] == "johnson-campaign" and isinstance(c["info"], dict) and all(isinstance(k, dict) and isinstance(k["id"], str) for k in c["cards"])
        return c if good and len({k["id"] for k in c["cards"]}) == len(c["cards"]) else None
    except (ValueError, KeyError, TypeError):
        return None

def merge(path, base, ours, theirs):
    """Two versions of a file: (what to keep, whether theirs should also be kept as a copy). None is no file."""
    if ours == theirs or theirs == base:
        return ours, False
    if ours == base:
        return theirs, False
    if ours is None or theirs is None:
        return (theirs if ours is None else ours), False   # changed on one side, deleted on the other
    if path.endswith(".json"):
        o, t = campaign(ours), campaign(theirs)
        if o and t and o.get("version") == t.get("version"):
            merged, clashes = merge_campaigns(base and campaign(base) or {}, o, t)
            return json.dumps(merged, ensure_ascii=False, indent=1).encode("utf-8", "surrogatepass"), bool(clashes)   # laid out as campaign.js does
    if path.endswith(".md"):   # lists of one entry to a line
        b, o, t = ((x or b"").splitlines() for x in (base, ours, theirs))
        return b"\n".join([l for l in o if not l.strip() or l in t or l not in b] + [l for l in t if l.strip() and l not in o and l not in b]) + b"\n", False
    return ours, True

# ---- the repository ----

class Trouble(Exception):
    pass

class Sync:
    def __init__(self, folder, lock):
        self.folder, self.lock, self.wake, self.done = folder, lock, threading.Event(), threading.Condition()
        self.state, self.problem, self.at, self.tried, self.rounds = "waiting", None, None, 0, 0
        self.first = self.last = None   # when the oldest and newest save not yet synced were made
        self.busy = threading.Lock()
        self.notes = os.path.join(folder, ".git", "johnson-seen.json")
        try:
            with open(self.notes, encoding="utf-8") as f:
                self.seen = json.load(f)
        except (OSError, ValueError):
            self.seen = {}

    def git(self, *args, data=None, wait=30, ok=(0,)):
        env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_ASKPASS": "", "SSH_ASKPASS": "", "LC_ALL": "C"}
        try:
            p = subprocess.run(["git", "-C", self.folder, "-c", "core.quotePath=false", *args], input=data, stdin=None if data is not None else subprocess.DEVNULL,
                               capture_output=True, timeout=wait, env=env, start_new_session=True)
        except subprocess.TimeoutExpired:
            raise Trouble("timed out") from None
        except OSError:
            raise Trouble("git is not installed, or the folder is gone") from None
        if p.returncode not in ok:
            raise Trouble(p.stderr.decode(errors="replace").strip() or "git " + args[0])
        return p.stdout

    def line(self, *args):
        return self.git(*args).decode().strip()

    # -- what the editors have --

    def path(self, store, name):
        """A file of a store, as the repository calls it."""
        found = store.find(name)
        return found and os.path.relpath(found, self.folder).replace(os.sep, "/")

    def note(self, path, data):
        """An editor has this version of a file now."""
        self.seen[path] = self.git("hash-object", "-w", "--stdin", data=data).decode().strip()
        self.keep()

    def keep(self):
        try:
            mapfiles.whole(self.notes, json.dumps(self.seen).encode())
        except OSError:
            pass   # only for as long as the server runs, then

    def reading(self, store, name, data):
        try:
            self.note(self.path(store, name), data)
        except Trouble:
            pass

    def saving(self, store, name, data):
        """An editor wants to save this. Gives what to write, with what came in since it read the file."""
        path = self.path(store, name)
        if not path or path not in self.seen:
            return data
        now = self.read(path)
        if now is None or self.sha(now) == self.seen[path]:
            return data
        try:
            base = self.git("cat-file", "blob", self.seen[path])
        except Trouble:
            base = None
        merged, clash = merge(path, base, data, now)
        if clash:
            self.copy(path, now)
        return merged

    def moved(self, store, name, to, folder):
        """A dialogue or folder has another path now."""
        top = os.path.relpath(store.user, self.folder).replace(os.sep, "/") + "/"
        old, new = top + name, top + to
        self.seen = {(new + p[len(old):] if (p.startswith(old + "/") if folder else p == old + store.ending) else p): sha for p, sha in self.seen.items()}
        self.keep()

    @staticmethod
    def sha(data):
        return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()

    def status(self):
        """stale: files that are newer than what an editor has."""
        with self.lock:
            stale = [p for p, sha in self.seen.items() if (now := self.read(p)) is not None and self.sha(now) != sha]
            copies = sorted(f for top in ("campaigns", "dialogues") for _, _, files in os.walk(os.path.join(self.folder, top)) for f in files if " conflict " in f)
        return {"linked": True, "state": self.state, "problem": self.problem, "at": self.at, "stale": stale, "conflicts": copies}

    # -- files --

    def full(self, path):
        return os.path.join(self.folder, *path.split("/"))

    def read(self, path):
        try:
            with open(self.full(path), "rb") as f:
                return f.read()
        except OSError:
            return None

    def copy(self, path, data):
        """Keep the other version of a file beside it, under a name the editors can open."""
        stem, ending = os.path.splitext(path)
        folder, _, name = stem.rpartition("/")
        at = time.time()
        while True:
            other = (folder + "/" if folder else "") + name[:34].rstrip() + time.strftime(" conflict %Y%m%d-%H%M%S", time.localtime(at)) + ending
            if self.read(other) is None:
                return mapfiles.whole(self.full(other), data)
            at += 1

    def tree(self, commit):
        """{path: blob} of a commit. Only plain files in ordinary places."""
        out = {}
        for entry in self.git("ls-tree", "-r", "-z", commit).split(b"\0") if commit else ():
            if entry:
                about, _, path = entry.partition(b"\t")
                mode, _, sha = about.decode().split()
                path = path.decode()
                if mode in ("100644", "100755") and not any(p in ("", ".", "..") or p.lower() == ".git" or "\\" in p for p in path.split("/")):
                    out[path] = sha
        return out

    # -- syncing --

    def commit(self):
        self.git("add", "-A")
        names = [n for n in self.git("diff", "--cached", "--name-only", "-z").decode().split("\0") if n]
        if names:
            short = [os.path.splitext(n.rpartition("/")[2])[0] for n in names]
            self.git("commit", "-q", "-m", "Desktop: " + ", ".join(short[:4]) + (f" and {len(short) - 4} more" if len(short) > 4 else ""))

    def take(self):
        """Bring in what other devices have pushed."""
        head, remote = self.line("rev-parse", BRANCH), self.line("rev-parse", REMOTE)
        base = self.git("merge-base", head, remote, ok=(0, 1)).decode().strip() or None
        if base == remote:
            return
        trees = [self.tree(c) for c in (base, head, remote)]
        blob = lambda sha: sha and self.git("cat-file", "blob", sha)
        for path in sorted({*trees[1], *trees[2]}):
            b, o, t = (tree.get(path) for tree in trees)
            if o == t or t == b:
                continue
            theirs = blob(t)
            data, clash = (theirs, False) if o == b else merge(path, blob(b), blob(o), theirs)
            if clash:
                self.copy(path, theirs)
            if data is None:
                os.remove(self.full(path))
            else:
                mapfiles.whole(self.full(path), data)
        self.git("add", "-A")
        tree = self.line("write-tree")
        new = remote if base == head and tree == self.line("rev-parse", remote + "^{tree}") else self.line("commit-tree", tree, "-p", head, "-p", remote, "-m", "Desktop: merge changes from another device")
        self.git("update-ref", BRANCH, new, head)

    def once(self, wait=30):
        """One round: commit, fetch, merge, push."""
        with self.busy:
            self.state, first = "syncing", self.first
            try:
                with self.lock:
                    self.first = self.last = None
                    self.commit()
                for go in range(3):
                    self.git("fetch", "-q", "origin", "main:" + REMOTE, wait=wait)
                    with self.lock:
                        self.commit()
                        self.take()
                        head = self.line("rev-parse", BRANCH)
                    if head == self.line("rev-parse", REMOTE):
                        break
                    try:
                        self.git("push", "-q", "origin", head + ":" + BRANCH, wait=wait)
                        break
                    except Trouble as e:
                        if go == 2 or "rejected" not in str(e):   # otherwise another device was quicker
                            raise
                self.state, self.problem, self.at = "synced", None, time.time()
            except (Trouble, OSError, ValueError) as e:
                away = any(w in str(e).lower() for w in ("could not resolve", "timed out", "failed to connect", "couldn't connect", "network is unreachable", "connection"))
                self.state, self.problem = "offline" if away else "failed", str(e)
                self.first = self.first or first or time.time()
                self.last = self.last or time.time() + AGAIN - QUIET
            finally:
                self.tried = time.time()
                with self.done:
                    self.rounds += 1
                    self.done.notify_all()

    asked = False   # is someone waiting for a sync?

    def start(self):
        threading.Thread(target=self.run, daemon=True).start()
        return self

    def run(self):
        self.once()
        while True:
            first, last = self.first, self.last
            due = None if last is None else max(0, (last + QUIET if self.state in ("offline", "failed") else min(last + QUIET, (first or last) + MOST)) - time.time())
            if self.wake.wait(due):
                self.wake.clear()
                if not self.asked:
                    continue   # a save only sets the time anew
            self.asked = False
            self.once()

    def touched(self):
        """Something was saved."""
        self.last = time.time()
        self.first = self.first or self.last
        self.wake.set()

    def now(self, wait):
        """Sync at once, and wait that long at most for it to end."""
        with self.done:
            want = self.rounds + (2 if self.busy.locked() else 1)   # one that has begun may have missed the latest
            self.asked = True
            self.wake.set()
            self.done.wait_for(lambda: self.rounds >= want, wait)

    def fresh(self, wait=3):
        """Before something is opened: see to it that the last sync was not long ago."""
        if time.time() - self.tried > FRESH:
            self.now(wait)

    def finish(self):
        """The server ends."""
        if self.first:
            self.once(wait=10)
