// The universal context: a list for all dialogues, kept in dialogues/CONTEXT.md. One entry to a line. "- " before it may be left out; lines that start with # are headings or notes.

export const STARTER = "# One per line\n\n- Idle\n- Player near\n- Combat\n- Hit\n- Fleeing\n- Death\n";
export const parse = text => [...new Set(text.split("\n").map(l => l.trim().replace(/^[-*](?=\s|$)/, "").trim()).filter(l => l && !l.startsWith("#")))];
