"""Maps, prefabs, campaigns and dialogues made with the mod tools: folders of .json and .txt files, and pictures for campaigns. See game/maps.js, mod_tools/campaign_designer/campaign.js and mod_tools/flowchat/script.js for what is in them."""
import hashlib, json, os, re, tempfile

NAME = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9 _-]{0,58}[A-Za-z0-9_-])?")
RESERVED = re.compile(r"(?:con|prn|aux|nul|com[0-9]|lpt[0-9])", re.I)   # names Windows keeps for itself
LARGEST = 64 << 20

def whole(path, data, old=None):
    """Write a file whole or not at all. old: what it was called before, if not the same."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, part = tempfile.mkstemp(dir=os.path.dirname(path), suffix=".part")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.chmod(part, 0o644)
        if old and old != path:
            os.replace(old, path)
        os.replace(part, path)
    except BaseException:
        os.unlink(part)
        raise

class Maps:
    """Files of the player's own, and those that come with the game. Only the first are ever written; where both have a name, the player's counts."""
    ending = ".json"

    def __init__(self, user, official=None, what="map"):
        self.user, self.official, self.what = user, official, what

    def kind(self, name):
        return "application/json"

    def path(self, name):
        if not NAME.fullmatch(name) or RESERVED.fullmatch(name):
            raise ValueError("Use letters, digits, spaces, - and _ for the name.")
        return os.path.join(self.user, name + self.ending)

    def files(self, folder):
        try:
            return [f for f in os.listdir(folder) if f.endswith(self.ending) and NAME.fullmatch(f[:-len(self.ending)])]
        except (FileNotFoundError, TypeError):
            return []

    def find(self, name, folders=None):
        """The file of that name, whatever its case, or None. Some systems tell upper from lower case, others don't."""
        self.path(name)
        for folder in folders or (self.user, self.official):
            for f in self.files(folder) if folder else []:
                if f.lower() == name.lower() + self.ending:
                    return os.path.join(folder, f)

    def list(self):
        """[{name, changed: seconds since 1970, official}], the latest first."""
        found = {}
        for folder in (self.official, self.user):
            for f in self.files(folder) if folder else []:
                found[f.lower()] = {"name": f[:-len(self.ending)], "changed": os.path.getmtime(os.path.join(folder, f)), "official": folder == self.official}
        return sorted(found.values(), key=lambda m: -m["changed"])

    def read(self, name):
        path = self.find(name)
        if not path:
            raise ValueError("There is none by that name.")
        with open(path, "rb") as f:
            return f.read()

    def check(self, data):
        """Raises ValueError if this isn't what belongs here."""
        if json.loads(data).get("format") != "johnson-" + self.what:
            raise ValueError(f"That is not a {self.what}.")

    def save(self, name, data, replace):
        """Write one. Returns False if there is one by that name and it isn't to be replaced."""
        path = self.path(name)
        if not replace and self.find(name):
            return False
        old = self.find(name, [self.user])
        self.check(data)
        whole(path, data, old)
        return True

class Texts(Maps):
    """The same for plain text."""
    def __init__(self, folder, begins="", ending=".txt"):
        super().__init__(folder)
        self.begins, self.ending = begins, ending

    def kind(self, name):
        return "text/plain; charset=utf-8"

    def check(self, data):
        try:
            text = data.decode()
        except UnicodeDecodeError:
            raise ValueError("That is not text.") from None
        if not text.startswith(self.begins):
            raise ValueError("That is not a dialogue script.")

class Images:
    """Pictures, each named after what is in it. So the same one is only kept once, and none is ever overwritten."""
    NAME = re.compile(r"[0-9a-f]{32}\.(png|jpg|gif|webp|avif|bmp)")

    def __init__(self, folder):
        self.folder = folder

    @staticmethod
    def ending(data):
        """What kind of picture it is, going by how it begins, or None."""
        if data[4:8] == b"ftyp":
            size = min(int.from_bytes(data[:4], "big"), 256)
            return "avif" if any(data[i:i + 4] in (b"avif", b"avis") for i in range(8, size, 4)) else None
        for start, ending in ((b"\x89PNG\r\n\x1a\n", "png"), (b"\xff\xd8\xff", "jpg"), (b"GIF87a", "gif"), (b"GIF89a", "gif"), (b"BM", "bmp")):
            if data.startswith(start):
                return ending
        return "webp" if data[:4] == b"RIFF" and data[8:12] == b"WEBP" else None

    def list(self):
        return []

    def kind(self, name):
        return "image/" + name.rpartition(".")[2].replace("jpg", "jpeg")

    def read(self, name):
        if not self.NAME.fullmatch(name):
            raise ValueError("There is none by that name.")
        try:
            with open(os.path.join(self.folder, name), "rb") as f:
                return f.read()
        except FileNotFoundError:
            raise ValueError("There is none by that name.") from None

    def save(self, name, data, replace):
        """Keep a picture. Returns the name it got, whatever it was to be called."""
        ending = self.ending(data)
        if not ending:
            raise ValueError("Use a .png, .jpg, .gif, .webp, .avif or .bmp.")
        name = hashlib.sha256(data).hexdigest()[:32] + "." + ending
        path = os.path.join(self.folder, name)
        if not os.path.exists(path):
            whole(path, data)
        return name

def stores(root):
    """All kinds there are, by the name the page asks for them."""
    at = lambda *parts: os.path.join(root, *parts)
    # Each mod tool keeps its files in its own folder
    made = lambda what, kind: at("mod_tools", "map_editor", what, kind)
    dialogues = at("mod_tools", "flowchat", "dialogues")
    campaigns = lambda kind: at("mod_tools", "campaign_designer", "campaigns", kind)
    return {"maps": Maps(made("maps", "user"), made("maps", "official")), "prefabs": Maps(made("prefabs", "user"), made("prefabs", "official")), "autosave": Maps(made("maps", "autosave")),
            "campaigns": Maps(campaigns("user"), campaigns("official"), "campaign"), "campaign_backups": Maps(campaigns("backup"), what="campaign"),
            "campaign_images": Images(os.path.join(campaigns("user"), "images")),
            "dialogues": Texts(dialogues, "# DIALOGUE SCRIPT v1\n"), "dialogue_context": Texts(dialogues, ending=".md")}
