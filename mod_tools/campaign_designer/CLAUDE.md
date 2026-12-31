**Campaign designer.** A design document builder: a hub where a designer maps out a Fallout campaign, under Main menu > Settings > Mod tools. The layout follows the Tibbets Prison design document for *Van Buren* (https://fallout.fandom.com/wiki/Tibbets_Prison_design_document).

It is not a project tracker. Nothing in it tracks how far along the work is.

**How to read this file**

- `#` is a page of an area. `##` is a significant sub-section of that page.
- Text in "quotes" is a writing prompt, shown faintly in the empty box.
- *Pick* means a drop-down or picker. *Auto* means the designer fills it in by itself.

**Layout**

1. Same style as the map editor. Titles are always in `fonts/gothic_condensed.TTF`, and so are tabs and buttons. All other text is in the system's default sans serif. `fonts/r_fallouty.ttf` is only used for the names of areas on the world map. Text is in the yellow of the titles, never green, and prompts in a dimmer shade of it.
2. Areas (settlements, dungeons and so on) are folder-like tabs across the top. The first tab is always Campaign.
3. An open area lists its pages down the left, with the open page beside the list.
4. Area tabs can be reordered, colored, duplicated and archived.

**Cards**

Most entries are cards, not loose text: Area, Location, Character, Faction, Creature, Item, Quest, Flag, Front, Sound and Ending. A card is written once and picked everywhere else.

- **Picker:** type to search. "+ New" makes a card without leaving the page.
- **Used in:** every card lists where it is used, with links. A new name shows everywhere at once. Deleting a card that is in use asks first and lists the uses.
- **Notes:** every card has a free text box and can link to files.

**Everywhere**

- Autosave, undo and redo, duplicate, drag to reorder, collapse.
- Search across all areas.
- Formatting in all text boxes. The bar is only there inside the box that is being edited, and pushes its text down, never covering it: headers (1 to 3), bold, italic, underline, strikethrough, bulleted and numbered lists, URL, clear formatting. One-line boxes, such as names, have none.
- Warnings are shown beside the entry and never stop the designer from saving.
- Lists of items, skills, stats, traits, music and assets come from the game's own code, so that they never differ from it.
- Skills are Johnson's 18, not those of *Van Buren*. For quest writing the combat skills are combined into Combat.

**New areas**

Every new area has the same design: all pages and sections below. There are no templates or kinds of area. What doesn't apply is left empty.

**The Campaign tab**

- Title, summary, start date (Beyond Vault 30: Saturday, June 28, 2132).
- Fronts and Grim Portents, a page of its own right under Campaign. It holds the grander arcs of the campaign; there are no acts.
  - A front is an antagonist force, and what it will do if the player doesn't step in. One card each: name, the front, its goal and three grim portents.
  - Fronts are numbered, and each follows the one before it in time. Drag to reorder.
- World map: an image (.png, .jpg, .gif, .webp, .avif or .bmp) with areas on it.
  - Click the map to place an area: a new one, which gets its own tab like any other, or one that isn't on the map yet.
  - Each placed area has a green circle, as on the classic games' world map (29, 20 or 12 pixels wide). Click it to open the area, drag it to move it.
  - Circles are large, medium or small, each area its own. Large unless changed.
  - Not every area needs a circle. Taking one off the map keeps the area.
- Factions: name, goals, attitude to each other faction, areas they hold.
- Quest flags: name, what it stands for, stages. *Auto:* where each is set and checked. Warns of flags that are set but never checked, or checked but never set.
- Creatures: the campaign's own list, for every Monster Roster. *Pick* whether one can be an NPC; those are offered as a character's species, next to Human.
- All quests and all characters, with filters.

**Limits for now**

- Every page of an area is there in its first version. Still to come: thumbnails of assets, play buttons for sounds and music, "Open in map editor", pins on saved maps (pins need an image), teams as a picker, and a shared tie that shows in both areas.
- Planning only. The game has no creatures, experience, karma, reputation or quests yet, so it does nothing with those entries.
- Dialogue stays in Flowchat (`mod_tools/flowchat/`). This tool links to its files.

# Overview and history
- *Pick:* controlling faction, level range, main tile set.
- Overview. "What is this place, in a few sentences? Why will the player remember it?"
- Maps in the area: number, name, *pick* size. *Auto:* from Locations.
## Area background
- "How does the area tie into the overall game? Is anything foreshadowed here?"
- "What history would other designers, artists or audio want to build on?"
## Critical path
- Steps in order, each with *pick* location and quest. Several paths are possible.
## Economy
- "How does the area stay afloat in the wasteland?"
## Ties to other areas
- *Pick* area, kind of tie (trade, family, feud, quest, faction) and a note. *Auto:* the tie also shows in the other area.

# Art requirements
- "Is there one brand-new visual here that gives the player a jolt?"
- Town map picture for the Pip-Boy. "A travel guide? A cave pamphlet? A photo of a chain-link fence?"
## Tile sets
"Tells the artists what tile set will be used (if appropriate)."
- *Pick* from the game's own assets, with thumbnails. Several can be added.
- Several text boxes, each with an optional link to a file or folder.
- "Needs making" tag.
## Scenery objects
"Tells the artists any special scenery objects that will be used for the area (i.e., cots, freestanding floor safe with an open and close animation, a turkey roasting on a spit, a special flashing neon sign, and so on)."
- *Pick* from the game's own assets, or describe a new one.
- *Pick:* location, animated or not.
- "Needs making" tag, as above.

# Locations
"List of locations in the area"
- One card each. Cards can sit inside one another, such as a room in a building.
- *Pick:* map size (small, medium, large), indoor or outdoor, tile set, how it is reached.
- *Pick* a saved map. "Open in map editor" button.
- Physical aspects, for artists. Feel and tone, for audio.
- *Auto:* characters, creatures, quests, items and sounds found here.

# Cast of Characters
"The Cast of Characters section describes the major NPCs found in the location."
- One card each, under the sub-section it belongs to. There is no drop-down for the kind of character.
- Portrait: a square image, to the left of the name. It is cropped when it is added, and can be cropped anew.
- *Pick:* role, faction, location by day and by night, sex, species, attitude to the player.
- Random name button, from the game's own names.
- Voiced or not. "What do they sound like? Name an actor to compare them with."
- Dialogue: *pick* a Flowchat file, from all of its folders. The link is its path there. If it has been moved, it is found by its name, unless several have that name.
- *Auto:* quests they start or are part of.
- Hero's journey worksheet, for significant NPCs and companions. Under the description, folded up until it is used:
  - Ordinary world. "Who is your hero? What is their normal life like?"
  - The call to adventure. "What happens to interrupt their normal life? What problem do they have to solve?"
  - Meeting the mentor. "Who helps your hero? What help do they offer?"
  - Crossing the threshold. "What makes your hero finally set off on their adventure?"
  - Tests, allies and enemies. "What difficulties does your hero face as they try and solve their problem? Who do they meet?"
  - The ordeal. "What is the final challenge they must face? How do they overcome the odds?"
  - The reward. "What does your hero get for overcoming the ordeal? How does it help them?"
  - The return home. "What does your hero’s ordinary life look like now? How have they changed?"
## Significant NPCs
- *Pick* significance: major (default), moderate, minor. Major ones are always listed first, then moderate, then minor. Dragging sorts within each of these.
## Generic NPCs
"Describes their background, personality, their function, any ties to quests in the area."
- One card can stand for many: number, *pick* locations.
## Companions
"Be sure to include potential companions here, too. Make a note of what they're good at, their stats, and so on, along with any things that would prevent them from joining the party (the player's Karma is too high or too low, his Reputation isn't high enough, the player needs to complete a quest first, and so on)."
- Stats, *pick* tag skills, traits, weapons, armor and items they come with.
- "Make a quest of it" button: a quest for getting them to join. What they ask for goes there; the card has no conditions of its own.

# Scripting
- Rows of **When** (trigger), **If** (conditions), **Then** (results), each from drop-downs, with a text box for anything that doesn't fit.
- *Pick* triggers: enters, talks, attacks, steals, opens, uses skill, uses item, dies, time of day, flag changes.
- *Pick* results: set flag, spawn, remove, open, change attitude, start quest, play cut-scene, change map.
- *Pick* flags from the campaign's list.
## General
1. "Are there any wacky scripting things you'll need the programmers to be aware of?"
2. "Are there any cut-scenes in the location?" One card each: characters, camera, what happens.
3. "Do any creatures in town spawn or respawn?" *Pick* what it depends on.
4. "Are there any changes that occur on the map in terms of spawning, creature difficulty, or otherwise, that vary according to the difficulty level of the game, or the level of the player and/or the party?"
## Town-Specific
1. "What happens when the player attacks someone in the area?"
2. "What happens when the player breaks into one of the houses in the town?"
3. "Are any of the town inhabitants organized into teams? Do they call for help? Will any of them fight each other if they spot a rival group of townsfolk?" *Pick* teams, who helps whom, who fights whom.
## Dungeon-Specific
1. "Are any of the monsters listed in the Monster Roster organized into teams? Do they call for help? Will any of them fight each other if they spot an enemy critter?" *Pick* as above.

# Monster Roster
"The Monster Roster section indicates what monsters are found in the location. If you can, list the numbers of critters present, their approximate XP award, and if they are intended to respawn in a location or not."
- A table. *Pick:* creature, location, weapons, team, respawn (never, on return, after some days).
- Number from and to, XP each, changes by difficulty.
- *Auto:* total XP for the area.
## Random encounters
- *Pick* creature or group, how often, day or night.
- "What should never turn up near here?"

# Cool Stuff
Four text boxes and nothing else.
1. "Can the player get any merit badges in the area?"
2. "What skills are especially useful in this area?"
3. "What would keep the player coming back to this area?"
4. "Is there an interesting gaming technique, quest, or RPG element about the location?"

# Quests
- One card each, under the sub-section it belongs to. There is no drop-down for the kind of quest.
- Filters for importance, scope and skill.
## Main Quests
1. *Pick* the initiator of the quest, and the location.
2. *Pick* importance:
   - Critical quests are ones that the player has to do to advance the game.
   - Major quests are ones that could span an area or two and involve a lot of steps.
   - Minor quests are ones that could be solved on the same map or by walking to an adjacent map, or may involve only one step to solve.
3. *Pick* scope:
   - Small (same map).
   - Medium (a map or two away).
   - Large (crosses several maps, takes a long time to complete).
4. A description of the quest.
5. *Pick* what comes before it: quests, flags, level, karma, reputation.
6. Resolutions. Several can be added, each tagged with one or more skills to show which character archetypes it suits. Combat skills are combined into Combat. Each can have its own rewards and flags.
7. Quest flags, and what stage each flag represents.
8. Rewards:
   - Experience points.
   - Items gained. *Pick.*
   - Reputation. *Pick* the area or faction.
   - Karma.
   - Quest items gained. *Pick.*
- *Auto:* warns of a quest with no initiator, no resolution or no reward, of prerequisites that go in a circle, and of a critical quest with only one way through.
## Merchant Quests
"For some locations, there will be a merchant caravan that travels to and from the city. Describe what caravan missions are available in the location, and a note of who the caravan master(s) are for the location and where they can be found."
- A description only, for now.
## Floating Quests
Small random jobs, as on a notice board.
- A description only, for now.

# Sound Requirements
- *Pick* the location for every entry, or the whole area.
## Music
- *Pick* from Fallout 2's tracks, with a play button. The designer can also link to a file.
- "What should the music feel like?"
## Basic SFX
- *Pick* kind: environment, item, wildlife, business, daily life.
- *Pick:* distance (near, middling, far), time of day, once or over and over.
- Link to a sound file, with a play button.

# Map and Map Key
- A saved map or a picture. Several maps in one area.
- Click to drop a numbered pin, then *pick* or make its location.
- *Auto:* the key, from the pins. Moving a pin up or down the key renumbers the map.
- Warns of locations without a pin.

# Location Checklist
- A table: attribute, challenge, reward.
- Each kind of character should have something to do here. Gaps are fine if another area makes up for them, except in early areas.
- *Auto:* filled in from the skill tags on Quests. The designer can add to it.
- *Auto:* shows in how many other areas each attribute is used.
## Character types
- Good, evil, low Intelligence, high reputation, low reputation, male, female, ghoul, super mutant, human.
## Stats
- Strength, Perception, Endurance, Charisma, Intelligence, Agility, Luck.
## Skills
- Combat: Small Guns, Big Guns, Energy Weapons, Unarmed, Melee Weapons, Throwing.
- Speech: Speech, Barter.
- Science: Science, Repair, First Aid, Doctor.
- Stealth: Sneak, Lockpick, Steal, Traps.
- General: Outdoorsman, Gambling.
## Easter eggs
- *Pick:* easy, medium, hard. Where it is and what it holds.
## The world
- *Auto:* economy and ties to other areas, from Overview.
- "How does the area react once the player has won the game?"
- *Auto:* endings, from End Movies.

# End Movies
- One card per ending: name, condition, narration, suggested picture.
- Conditions are built from flags, quests, karma and reputation, joined by "and" or "or".
- Endings are checked from the top down and the first that fits is shown. Drag to reorder.
- One can be the ending for when nothing else fits.
- Narration. "Write it as the classic games' narrator would read it." *Auto:* time to read it aloud.
- *Auto:* warns if there is no ending for when nothing else fits, or if one can never be reached because another above it always fits first.
