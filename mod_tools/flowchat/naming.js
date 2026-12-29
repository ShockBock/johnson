// Names of nodes, with the "Group node rename" rules of CLAUDE.md
import { targets } from "./script.js";

/** A name that is safe as the id of a node in the script: no spaces or punctuation. */
export const clean = name => name.trim().replace(/['"’‘“”]/g, "").replace(/[^\p{L}\p{N}_.-]+/gu, "_").replace(/^_+|_+$/g, "");

/** a, b, ... z, aa, ab, ... */
export const letter = i => (i >= 26 ? letter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(97 + i % 26);

/**
 * A Map of id to new name for the nodes of one group, which should be in reading order.
 *
 *     one response        Greeting_1    -> Greeting_2
 *                         Greeting_2a   -> Greeting_2a_1
 *     several responses   Greeting_1    -> Greeting_2a, Greeting_2b
 *                         Greeting_3b   -> Greeting_3b_4a, Greeting_3b_4b
 *
 * Only responses that lead to a node count, for both the rule and the letter. A skill check counts as two: success, then failure.
 * A node that can be reached in several ways is named by the shortest. Links that leave the group count, but the nodes they lead to are not renamed.
 */
export function groupNames(title, nodes) {
  const ids = nodes.map(n => n.id), after = new Map(nodes.map(n => [n.id, targets(n)]));
  const ledTo = new Set([...after].flatMap(([id, to]) => to.filter(t => t !== id)));
  const places = new Map();   // id: {path before it, number, fork}
  // The first node opens the group even if something loops back to it
  for (const root of [...ids.slice(0, 1), ...ids.filter(id => !ledTo.has(id)), ...ids]) {
    if (places.has(root)) continue;
    places.set(root, { path: [], number: 1 + Math.max(0, ...[...places.values()].filter(p => !p.path.length).map(p => p.number)), fork: "" });
    const queue = [root];
    for (let k = 0; k < queue.length; k++) {
      let { path, number, fork } = places.get(queue[k]);
      const to = after.get(queue[k]), forks = to.length > 1;
      if (fork) { path = [...path, number + fork]; number = forks ? number : 0; }
      to.forEach((t, i) => { if (after.has(t) && !places.has(t)) { places.set(t, { path, number: number + 1, fork: forks ? letter(i) : "" }); queue.push(t); } });
    }
  }
  return new Map([...places].map(([id, { path, number, fork }]) => [id, title ? [title, ...path, number + fork].join("_") : ""]));
}
