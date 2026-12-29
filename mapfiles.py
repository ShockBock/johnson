"""Maps, prefabs and campaigns made with the mod tools: folders of .json files. See game/maps.js and mod_tools/campaign_designer/campaign.js for what is in them."""
import json, os, re, tempfile

NAME = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9 _-]{0,58}[A-Za-z0-9_-])?")
RESERVED = re.compile(r"(?:con|prn|aux|nul|com[0-9]|lpt[0-9])", re.I)   # names Windows keeps for itself
LARGEST = 64 << 20

class Maps:
    """Files of the player's own, and those that come with the game. Only the first are ever written; where both have a name, the player's counts."""
    def __init__(self, user, official=None, what="map"):
        self.user, self.official, self.what = user, official, what

    def path(self, name):
        if not NAME.fullmatch(name) or RESERVED.fullmatch(name):
            raise ValueError("Use letters, digits, spaces, - and _ for the name.")
        return os.path.join(self.user, name + ".json")

    @staticmethod
    def files(folder):
        try:
            return [f for f in os.listdir(folder) if f.endswith(".json") and NAME.fullmatch(f[:-5])]
        except (FileNotFoundError, TypeError):
            return []

    def find(self, name, folders=None):
        """The file of that name, whatever its case, or None. Some systems tell upper from lower case, others don't."""
        self.path(name)
        for folder in folders or (self.user, self.official):
            for f in self.files(folder) if folder else []:
                if f.lower() == name.lower() + ".json":
                    return os.path.join(folder, f)

    def list(self):
        """[{name, changed: seconds since 1970, official}], the latest first."""
        found = {}
        for folder in (self.official, self.user):
            for f in self.files(folder) if folder else []:
                found[f.lower()] = {"name": f[:-5], "changed": os.path.getmtime(os.path.join(folder, f)), "official": folder == self.official}
        return sorted(found.values(), key=lambda m: -m["changed"])

    def read(self, name):
        path = self.find(name)
        if not path:
            raise ValueError("There is none by that name.")
        with open(path, "rb") as f:
            return f.read()

    def save(self, name, data, replace):
        """Write one. Returns False if there is one by that name and it isn't to be replaced."""
        path = self.path(name)
        if not replace and self.find(name):
            return False
        old = self.find(name, [self.user])
        if json.loads(data).get("format") != "johnson-" + self.what:
            raise ValueError(f"That is not a {self.what}.")
        os.makedirs(self.user, exist_ok=True)
        fd, part = tempfile.mkstemp(dir=self.user, suffix=".part")   # whole or not at all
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
        return True

def stores(root):
    """All kinds there are, by the name the page asks for them."""
    at = lambda *parts: os.path.join(root, *parts)
    campaigns = lambda kind: at("mod_tools", "campaign_designer", "campaigns", kind)   # each mod tool keeps its files in its own folder
    return {"maps": Maps(at("maps", "user"), at("maps", "official")), "prefabs": Maps(at("prefabs", "user"), at("prefabs", "official")), "autosave": Maps(at("maps", "autosave")),
            "campaigns": Maps(campaigns("user"), campaigns("official"), "campaign"), "campaign_backups": Maps(campaigns("backup"), what="campaign")}
