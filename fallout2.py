"""The player's own copy of Fallout 2: where it is, and the files in it. Everything is read in place and never written to."""
import json, os, re, string, struct, sys, zlib

PROOF = "sound/sfx/ib1p1xx1.acm", "maps/artemple.map"   # in every Fallout 2 master.dat


def config_file():
    if sys.platform == "win32":
        base = os.environ.get("APPDATA") or os.path.expanduser("~")
    else:
        base = os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config")
    return os.path.join(base, "project-johnson", "settings.json")


def child(folder, name):
    """A file or folder by name, whatever its case, or None. The game was written for Windows."""
    path = os.path.join(folder, name)
    if os.path.exists(path):
        return path
    try:
        return next((os.path.join(folder, n) for n in os.listdir(folder) if n.lower() == name.lower()), None)
    except OSError:
        return None


class Dat:
    """A Fallout 2 .dat archive: files, then u32 count and the directory, then u32 directory size and u32 archive size.
    A directory entry is u32 name length, name, u8 zlib-packed, u32 size, u32 packed size, u32 offset."""

    def __init__(self, path):
        self.path, self.files = path, {}
        size = os.path.getsize(path)
        with open(path, "rb") as f:
            f.seek(max(0, size - 8))
            tree_size, total = struct.unpack("<II", f.read(8))
            if total != size or not 4 <= tree_size <= size - 8:
                raise ValueError("not a Fallout 2 archive")
            f.seek(size - 8 - tree_size)
            tree = f.read(tree_size)
        count, pos = struct.unpack_from("<I", tree)[0], 4
        for _ in range(count):
            n = struct.unpack_from("<I", tree, pos)[0]
            name = tree[pos + 4:pos + 4 + n].decode("latin-1").replace("\\", "/").lower()
            self.files[name] = struct.unpack_from("<BIII", tree, pos + 4 + n)
            pos += 17 + n

    def read(self, name):
        packed, size, stored, offset = self.files[name]
        with open(self.path, "rb") as f:
            f.seek(offset)
            data = f.read(stored)
        return zlib.decompress(data) if packed else data


class Fallout2:
    """An install folder. Files come from data/ first, then the patch archives, then the main ones, as in the game."""

    def __init__(self, folder):
        self.folder = folder
        master = child(folder, "master.dat")
        if not master or not child(folder, "critter.dat"):
            raise ValueError("No Fallout 2 in this folder. Pick the one with master.dat in it.")
        try:
            main = Dat(master)
        except (ValueError, struct.error, OSError):
            raise ValueError("The master.dat in this folder is not Fallout 2's.") from None
        if any(name not in main.files for name in PROOF):
            raise ValueError("The master.dat in this folder is not Fallout 2's.")
        self.archives = []
        for name in sorted((n for n in os.listdir(folder) if re.fullmatch(r"patch\d{3}\.dat", n.lower())), reverse=True):
            try:
                self.archives.append(Dat(os.path.join(folder, name)))
            except (ValueError, struct.error, OSError):
                pass   # a mod's own idea of a patch file
        self.archives.append(main)
        self.sounds = self.find("sfx", ["data", "sound", "sfx"])
        # Music is outside the archives, in one of two places depending on the edition and patches
        self.music = self.find("music", ["sound", "music"], ["data", "sound", "music"])

    def find(self, kind, *loose):
        """{name: (archive or None, path)} of the ACM files of a kind. Later places win."""
        found, start = {}, f"sound/{kind}/"
        for dat in reversed(self.archives):
            found.update({n[len(start):-4]: (dat, n) for n in dat.files if re.fullmatch(start + r"[^/]+\.acm", n)})
        for names in loose:
            at = self.folder
            for name in names:
                at = at and child(at, name)
            for name in os.listdir(at) if at else ():
                if name.lower().endswith(".acm"):
                    found[name.lower()[:-4]] = (None, os.path.join(at, name))
        return found

    @staticmethod
    def read(files, name):
        """One of self.sounds or self.music as stored, in Interplay's ACM format, or None."""
        dat, where = files.get(name, (None, None))
        if dat:
            return dat.read(where)
        if where:
            with open(where, "rb") as f:
                return f.read()


class Link:
    """The linked folder, remembered between runs."""

    def __init__(self):
        self.game, self.path = None, None
        try:
            with open(config_file(), encoding="utf-8") as f:
                self.path = json.load(f).get("fallout2")
        except (OSError, ValueError, AttributeError):
            pass

    def status(self):
        problem = None
        if self.path and not (self.game and os.path.exists(self.game.archives[-1].path)):
            self.game = None
            try:
                self.game = Fallout2(self.path)
            except (ValueError, OSError) as e:
                problem = str(e) if os.path.isdir(self.path) else "The linked folder is gone. Is its drive connected?"
        return {"linked": bool(self.game), "path": self.path, "problem": problem}

    def set(self, path):
        game = Fallout2(path)   # raises when it isn't one
        os.makedirs(os.path.dirname(config_file()), exist_ok=True)
        try:
            with open(config_file(), encoding="utf-8") as f:
                kept = dict(json.load(f))   # other settings stay
        except (OSError, ValueError, TypeError):
            kept = {}
        with open(config_file(), "w", encoding="utf-8") as f:
            json.dump({**kept, "fallout2": path}, f)
        self.game, self.path = game, path


def places():
    """Where to start looking: home, and every drive."""
    out = [os.path.expanduser("~")]
    if sys.platform == "win32":
        return out + [d + ":\\" for d in string.ascii_uppercase if os.path.exists(d + ":\\")]
    user = os.path.basename(out[0])
    for base in f"/media/{user}", f"/run/media/{user}", "/mnt", "/Volumes":
        try:
            out += sorted(e.path for e in os.scandir(base) if e.is_dir())
        except OSError:
            pass
    return out + (["/Applications"] if sys.platform == "darwin" else []) + ["/"]


def browse(path):
    """The folders in a folder."""
    path = os.path.abspath(os.path.expanduser(path or "~"))
    try:
        found = [e for e in os.scandir(path)]
    except OSError:
        raise ValueError("Can't open that folder.") from None
    folders = []
    for e in found:
        try:
            if e.is_dir() and not e.name.startswith((".", "$")):
                folders.append({"name": e.name, "path": e.path, "game": any(os.path.exists(os.path.join(e.path, n)) for n in ("master.dat", "MASTER.DAT"))})
        except OSError:
            pass
    folders.sort(key=lambda f: f["name"].lower())
    up = os.path.dirname(path)
    return {"path": path, "up": up if up != path else None, "folders": folders, "places": places(), "game": any(e.name.lower() == "master.dat" for e in found)}
