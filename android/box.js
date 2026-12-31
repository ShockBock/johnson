// The browser's database, IndexedDB, as a simple box: get, put, has, delete and keys of a kind.
const KINDS = ["state", "blobs"];
let open = null;
const db = () => open ??= new Promise((done, no) => {
  const ask = indexedDB.open("johnson-android", 1);
  ask.onupgradeneeded = () => { for (const k of KINDS) ask.result.createObjectStore(k); };
  ask.onsuccess = () => { ask.result.onclose = ask.result.onversionchange = () => { ask.result.close(); open = null; }; done(ask.result); };
  ask.onerror = () => { open = null; no(ask.error); };
});
async function run(kind, how, act) {
  const on = (await db()).transaction(kind, how, { durability: "strict" });
  return new Promise((done, no) => { const ask = act(on.objectStore(kind)); on.oncomplete = () => done(ask.result); on.onerror = on.onabort = () => no(on.error ?? ask.error); });
}
export const box = {
  get: (kind, key) => run(kind, "readonly", s => s.get(key)),
  has: async (kind, key) => await run(kind, "readonly", s => s.count(key)) > 0,
  put: (kind, key, value) => run(kind, "readwrite", s => s.put(value, key)),
  delete: (kind, key) => run(kind, "readwrite", s => s.delete(key)),
  keys: kind => run(kind, "readonly", s => s.getAllKeys())
};
