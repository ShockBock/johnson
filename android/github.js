// A private repository, by way of GitHub's API. Only the main branch, and only what is in campaigns/ and dialogues/.

/** Something that is not going to work until the user does something about it. */
export class Refused extends Error {}
/** No connection, or GitHub is having trouble. */
export class Away extends Error {}
/** Another device was quicker. */
export class Late extends Error {}

export const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const OURS = /^(campaigns|dialogues)\//;
const base64 = data => { let s = ""; for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000)); return btoa(s); };

export class GitHub {
  constructor({ repo, token }, { fetch: get = (...a) => fetch(...a), api = "https://api.github.com" } = {}) { this.repo = repo; this.token = token; this.get = get; this.api = api; }

  async #ask(path, body, method = body ? "POST" : "GET", raw = false) {
    let reply;
    try {
      reply = await this.get(`${this.api}/repos/${this.repo}/git/${path}`, {
        method, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(60000), body: body && JSON.stringify(body),
        headers: { Authorization: "Bearer " + this.token, Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(body && { "Content-Type": "application/json" }) }
      });
      if (reply.ok) return raw ? new Uint8Array(await reply.arrayBuffer()) : await reply.json();
    } catch { throw new Away("No connection to GitHub."); }
    const { status, headers } = reply;
    if (status >= 500) throw new Away("GitHub is having trouble.");
    if (status === 429 || (status === 403 && (headers.get("x-ratelimit-remaining") === "0" || headers.get("retry-after")))) throw new Away("GitHub wants a pause. Try again later.");
    if (status === 401) throw new Refused("The token is wrong or has expired.");
    if (status === 403) throw new Refused("The token needs Contents: Read and write.");
    if (status === 404) throw new Refused(method === "GET" ? "Not found. Check the repository, and that the token is for it." : "The token needs Contents: Read and write.");
    if (method === "PATCH" && (status === 409 || status === 422)) throw new Late("Another device was quicker.");
    throw new Refused(`GitHub refused (${status}).`);
  }

  /** The newest commit. */
  async head() { return (await this.#ask("ref/heads/main")).object.sha; }
  /** What is in a commit: {root, files: {path: sha}}. */
  async tree(commit) {
    const root = (await this.#ask("commits/" + commit)).tree.sha, all = await this.#ask(`trees/${root}?recursive=1`);
    if (all.truncated) throw new Refused("The repository is too large.");
    return { root, files: Object.fromEntries(all.tree.filter(e => e.type === "blob" && e.mode.startsWith("100") && OURS.test(e.path)).map(e => [e.path, e.sha])) };
  }
  blob(sha) { return this.#ask("blobs/" + sha, null, "GET", true); }
  async upload(data) { return (await this.#ask("blobs", { content: base64(data), encoding: "base64" })).sha; }
  /** Commit changes, {path: sha, or null to delete}, on top of a commit, and make it the newest. Gives {commit, root}. */
  async commit(parent, root, changes, message) {
    const tree = (await this.#ask("trees", { base_tree: root, tree: Object.entries(changes).map(([path, sha]) => ({ path, mode: "100644", type: "blob", sha })) })).sha;
    const { sha } = await this.#ask("commits", { message, tree, parents: [parent] });
    await this.#ask("refs/heads/main", { sha, force: false }, "PATCH");
    return { commit: sha, root: tree };
  }
}
