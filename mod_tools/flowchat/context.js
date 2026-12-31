// The universal context: a list for all dialogues, kept in dialogues/DIALOGUE_CONTEXT.md, and one for all float speech, in dialogues/CONTEXT.md. One entry to a line. "- " before it may be left out; lines that start with # are headings or notes.

/** What each begins with. */
export const STARTERS = { dialogue: "# One per line\n\n", floats: "# One per line\n\n- Idle\n- Player near\n- Combat\n- Hit\n- Fleeing\n- Death\n" };
export const parse = text => [...new Set(text.split("\n").map(l => l.trim().replace(/^[-*](?=\s|$)/, "").trim()).filter(l => l && !l.startsWith("#")))];
/** What was written under Other in the responses of a dialogue: each once, in the order of its nodes. */
export const writtenContext = d => [...new Set(d.nodes.flatMap(n => n.choices.map(c => c.condition.trim())).filter(Boolean))];
