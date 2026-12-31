# Flowchat

A node-based editor for branching dialogue between a player and an NPC, in the style of
Fallout 1, 2 and New Vegas. Each node is one NPC line plus the player's possible responses.
Dialogues are saved as readable `.txt` scripts.

Flowchat is the dialogue editor of [Project Johnson](../../README.md). In the game: Settings > Mod tools >
Dialogue editor. It runs in the browser, like the rest of the game, so there is nothing to install.

## Files

Dialogues are kept in `mod_tools/flowchat/dialogues/`. Git leaves yours out. They can also be in a private repository; see Private files in the game's README.

* **New** (Alt+N), **Open** (Ctrl+O), **Save** (Ctrl+S) and **Save as** (Ctrl+Shift+S) are in the File menu.
* A `*` before the name means there are changes you have not saved. Nothing is saved by itself; you are asked
  before anything is lost.
* The dialogue you had open last opens again the next time.

Names of dialogues and folders may have letters, digits, spaces, `-` and `_`. To bring in a script from elsewhere, copy
its `.txt` into the dialogues folder.

### Folders

Open and Save as show a file browser. Folders can hold other folders, for example one for each area.

| Action | How |
|---|---|
| Make a folder | NEW FOLDER, in the folder you are looking at |
| Go into one, or back out | Click it; click the path above the list, or Backspace |
| Move a dialogue or folder | Drag it onto a folder or onto the path, or ⋯ > Move to |
| Rename | ⋯ > Rename, or F2 |
| Remove a folder | ⋯ > Remove. Only empty ones can be |

Folders come first, then dialogues, the last changed on top. If the open dialogue is moved, it goes on being saved where it now is.
In the Campaign designer, a character's Dialogue is picked from all of these folders.

On a Mac, use Cmd where this page says Ctrl.

## Use

| Action | How |
|---|---|
| Open a node | Click its body |
| Select a node | Click its name bar |
| Rename a node | Double-click its name bar |
| Close it | Esc, its ▾ button, or click outside it, on empty space or a group |
| Next / new response | Enter in a response |
| Move nodes | Drag; the top left corner snaps to the dots |
| Reorder responses or situations | Drag the number; Esc puts it back |
| Link a response | Drag its socket (right) onto another node |
| Follow-up node | Drag its socket to empty space |
| End the dialogue | Tick END beside the response |
| Limit who gets a response | Context, under the response |
| Notes for scripting | Scripting notes, under the NPC's line |
| Resize a node, open or closed | Drag its bottom right corner |
| Unlink | Drag the wire off its input socket, or right-click the wire |
| Add node | Shift+A, or right-click empty space |
| Duplicate selected nodes or groups | Shift+D, or right-click. Wires between the copies are copied too; other wires out of them still lead to the same nodes |
| Delete | Delete key, for whatever is selected |
| Test-run from here | Right-click a node |
| Select several | Drag a box, or Shift+click; Ctrl+A for all |
| Undo / redo | Edit menu, or Ctrl+Z / Ctrl+Y |
| Pan and zoom | Middle-drag or Space+drag; wheel or the Zoom slider zooms; Home shows everything |

The wheel zooms everything, including an open node. A node's open and closed sizes are separate, and it is never smaller than its contents need. Response boxes grow with their text. The toolbar
counts responses that lead nowhere yet. A small map appears when part of the dialogue is out
of view; click it to jump.

Use `<PC>` in dialogue if you want the NPC to refer to the player character by name.
Test-run shows the name typed in its PC box instead.

Node names have no spaces or punctuation, because other tools read them from the script:
"Bob's tree" becomes `Bobs_tree`.

## START

Every dialogue has one START node. It has no NPC line. Instead it lists situations, such as "First
meeting" or "Player is armed", each with its own context and a wire to the NPC node that opens the
conversation. The first situation whose context is met is used, so put the most particular ones first.

START cannot be deleted, and nothing leads back to it. Dialogues from before START worked this way
are given one when opened, leading to the old first node; it is kept when you save.

## Context

The Context button under a response opens what the player needs in order to get it. All of it must
be met. A summary shows beside the button.

| Setting | Meaning |
|---|---|
| DUMB | Low intelligence only; see below. Brown wire |
| Gender | Both, male (blue wire) or female (pink wire) |
| Has item | Name, and how many |
| Minimum skill | A Fallout 2 skill and the lowest value that will do |
| Minimum SPECIAL | An attribute and the lowest value that will do |
| Has trait | A Fallout 2 trait |
| Has tagged skill | A skill the player has tagged |
| Mood | The NPC's mood must be below, or at least, a number; see below |
| Skill check | Rolled when the response is chosen; see below. Green and red wires |
| Other | Anything else, typed in, or picked with ▾ from what is already written under Other in this dialogue, and from the universal context |
| Fade-and-back | Not a requirement: the screen fades out and back when the response is chosen, and the game clock advances by the hours and minutes picked |

Gender affects only that response. Unlike DUMB, it is not passed on to the nodes that follow. A
response that is both DUMB and for one gender has a wire striped in both colors.

### Skill checks

A response with a skill check has two sockets: green for success, red for failure. Each leads to its
own node, or ends the dialogue with its own END.

The roll is d100 plus the modifier. The player's skill or less is a success, so a plus makes it
harder and a minus makes it easier.

### Mood

Mood is the NPC's opinion of the player. It begins at the START node's "Mood at start of game", and each node
adds its own Mood when the NPC says its line. Both are 0 unless you change them.

### Male and female players

⚤ before Mood means the NPC says the same line to everyone. Click it to split the line in two: ♂ is said
to male players, ♀ to female ones. Click again to go back to one line, which is the male one unless it is empty.
The female line is kept until you close the file, in case you split them again.

### DUMB responses

A character is dumb or not for the whole dialogue. Dumb characters get only DUMB responses;
everyone else gets only the others. In a node that only DUMB responses lead to, new and
still-empty responses start with DUMB ticked. If START has no DUMB situation, its situations serve everyone. Anything already written is left alone.

## Groups

| Action | How |
|---|---|
| Group nodes | Select them, then Ctrl+J |
| Add to a group | Drag a node in, or select nodes and one group, then Ctrl+J |
| Remove from a group | Drag the node out |
| Edit the title | Double-click it |
| Color the nodes' title bars | The square by the title: 24 colors, or RGB… for any other |
| Write notes | Notes, at the bottom of the pane |
| Collapse, expand | The triangle by the title |
| Move | Drag the pane; its nodes come along |
| Ungroup, or delete with nodes | Right-click the pane |

The middle of the node decides whether it is in or out. A group disappears with its last
node. The Delete key takes away the group but keeps its nodes. The START node cannot be in a group.

## Float speech

Float speech (barks) is what the NPC says over their head, outside the dialogue. The Float
speech tab has it. Both tabs are saved in the same file, and each has its own zoom.

| Action | How |
|---|---|
| Add a set | + Float speech set |
| Open a set | Click it |
| Close it | Esc, or click outside it |
| Next / new string | Enter |
| Add many strings | Paste a list; each line becomes a string |
| Add context | + Context, then New… for a one-off, or a universal one |
| Reorder sets | Drag the title bar |
| Reorder strings | Drag the number |
| Collapse, expand | The triangle by the title |
| Find | Ctrl+F; it searches titles, strings and context |
| Delete a set | Delete set; Ctrl+Z brings it back |

A set is used when all its context is met, and any one of its strings may be shown.
Empty lines are not saved.

Its Tools menu has:

* **Sort by context** puts sets in the order of their first context entry: universal ones in
  their own order, then others A to Z, then sets with none.
* **Collapse all** and **Expand all**.
* **Debug** finds sets with no strings or no context, repeated strings, strings over 80
  characters, and sets with the same context as another.

### Universal context

Standard context entries for the whole project. There are two lists, one for the responses in dialogues, in
`dialogues/DIALOGUE_CONTEXT.md`, and one for float speech, in `dialogues/CONTEXT.md`. The Universal context button edits the one of
the tab you are on: one entry per line; lines starting with `#` are notes. The one for float speech starts out with a few entries.

Dialogues store the entry's text, so changing a list does
not change anything that already uses it.

## Preferences

Edit > Preferences has the color of each kind of socket and wire, and the length of the dashes on
wires with more than one color. The browser remembers them; they are not in the dialogue.

## Tools

* **Arrange** lays everything out in columns from the start node, keeping groups together.
* **Group node rename** names the nodes in the selected groups after the group, by the rules
  in `CLAUDE.md`. A node reached by several routes is named by the shortest one.
  The success and failure of a skill check count as two responses.
* **Debug** lists problems beside the dialogue and updates as you edit; click one to go to it. It finds unlinked and empty
  responses, empty NPC lines, nodes that cannot be reached, loops with no way out, nodes with
  no responses, nodes where every response depends on context, and places where a dumb, normal,
  male or female character would be left with nothing to say.

## Test-run

Plays the dialogue as the Fallout games show it: NPC above, responses below. Click a response
or press its number; Backspace goes back. Tick the context the player
meets. If anything depends on gender there is a MALE / FEMALE button.
Skill checks are rolled against the skill values you enter, and the Mood box shows
the NPC's current mood. Change it at any point to try another: Back undoes a change made later on, Restart
keeps the one made at the first node. It begins with the situations. If START, or a node it leads to, has something DUMB there is a DUMB button, which goes back to
START and plays as a dumb character. Restart picks up edits made since. If no response is available it shows
`[Done]`, as the games do.

## File format

Every saved file starts with comments describing the format. In short:

```
start: start

node start:
    pos: -280, 80
    choice: "Player walks up"
        goto: node_1
endnode

node node_1:
    pos: 80, 80
    npc: "Well, well. Another wastelander come to gawk at the old ghoul?"
    choice: "[Speech] You look like a man who knows things."
        condition: "speech >= 50"
        goto: node_3
    choice: "I'll be going."
        goto: END
endnode
```

Text values are JSON strings. Other context is saved as `dumb:`, `gender:`,
`has_item:`, `min_skill:`, `min_special:`, `trait:`, `tagged_skill:`, `mood_min:`, `mood_below:` and
`skill_check:` and `fade_and_back:` lines, explained at the top of
any file that uses them. `goto` is a node id, `END`, or `NONE` (not linked yet). A skill check also has a `fail_goto`.
Float speech sets are saved as `float:` blocks at the end.
Groups are saved as `group:` blocks at the end, which
other tools can ignore. `condition` is free text (Other); the editor does not check them. Comments you add by hand are not
kept when the editor saves.

`script.js` reads and writes the format and needs no browser:

```js
import { read } from "./mod_tools/flowchat/script.js";
const { dialogue, warnings } = read(fs.readFileSync("mod_tools/flowchat/dialogues/harold.txt", "utf8"));
```

## Code

* `flowchat.js`, `flowchat.css`: the screen, with its toolbar, menus, windows and keys
* `script.js`: file format
* `model.js`: document, undo, arrange
* `naming.js`: node names and the group rename rules
* `check.js`: the problem scanner
* `render.js`: closed nodes and wires
* `panel.js`, `widgets.js`: the open node and its controls
* `canvas.js`: view, mouse and keyboard
* `floats.js`, `reorder.js`: float speech, and dragging things into another order
* `context.js`: the universal context files, and context written before
* `fallout.js`: skill, SPECIAL and trait names, and context summaries
* `preferences.js`: what the browser remembers
* `play.js`: Test-run
* `browser.js`: the file browser
* `files.js`: opening, saving and folders, through the game's server (`mapfiles.py`)

## Tests

From the game's folder:

```bash
node --test tests/flowchat.test.js
```

## License

[MIT](../../LICENSE), as the rest of Project Johnson
