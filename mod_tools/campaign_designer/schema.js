import { ALL_SETS, ASSETS } from "../../game/assets.js";
import { TRACKS } from "../../game/music.js";
import { SKILLS, STATS, TRAITS, MAX_TAGS, MAX_TRAITS } from "../../game/rules.js";

/**
 * What every kind of card holds. A field is {key, label, kind, ...}:
 *   line: one line of text (suggest: ideas)      text: more of it (prompt: shown while it is empty)      number      check
 *   choose: one of options, [[value, words]] or a function (row, look) that gives them (must: never empty, the first if nothing is said)      tags: any of options (most: how many)
 *   pick: a link to another card, or many of them (types: what may be linked, role: what the link means, see campaign.js)
 *   list: rows with fields of their own (add: what the button says, fresh(rows): a new one)      stats: the seven of them
 *   image: a picture (pins: the list whose rows are places on it, each with an x and a y)
 * show(row): whether it applies. numbered: the rows of a list have numbers. {head, fields} is a sub-section. Everything here is plain data, so that a page more is mostly a table more.
 */
const line = (key, label, more) => ({ key, label, kind: "line", ...more }), text = (key, label, prompt, more) => ({ key, label, kind: "text", prompt, ...more });
const number = (key, label, more) => ({ key, label, kind: "number", ...more }), choose = (key, label, options, more) => ({ key, label, kind: "choose", options, ...more });
const pick = (key, label, types, more) => ({ key, label, kind: "pick", types: [].concat(types), ...more }), tags = (key, label, options, more) => ({ key, label, kind: "tags", options, ...more });
const list = (key, label, add, fields, more) => ({ key, label, kind: "list", add, fields, ...more }), head = (head, ...fields) => ({ head, fields }), shut = (...what) => ({ ...head(...what), shut: true });   // shut: folded up while it is empty
const image = (key, label, more) => ({ key, label, kind: "image", ...more }), hidden = key => number(key, key, { show: () => false });   // hidden: checked when a file is read, but not shown
const titled = s => { const t = s.replace(/_/g, " "); return t[0].toUpperCase() + t.slice(1); };

export const COLORS = ["", "#8a3b2a", "#8a6a24", "#4e6b2c", "#2c6b62", "#34567e", "#6a4478"];
/** For writing quests, the combat skills are one. */
export const QUEST_SKILLS = ["Combat", ...SKILLS.slice(6).map(s => s.name)];
const skills = SKILLS.map(s => s.name);
/** What an area can have something to do for. */
export const ATTRIBUTES = [["Character types", ["Good", "Evil", "Low Intelligence", "High reputation", "Low reputation", "Male", "Female", "Ghoul", "Super mutant", "Human"]], ["Stats", STATS], ["Skills", QUEST_SKILLS]];

/* ---- parts that several cards share ---- */

const stage = choose("stage", "Stage", (row, look) => (look(row.flag)?.stages ?? []).map(s => [s.n, `${s.n}: ${s.means}`]), { number: true, show: row => !!row.flag });
const setFlags = more => list("flags", "Quest flags", "Flag", [pick("flag", "Flag", "flag", { role: "sets" }), stage, ...more], { inline: true });
const HOLDS = { Quest: "quest", Flag: "flag", Reputation: "with", Stat: "stat", Skill: "skill", Item: "item", Other: "other" }, only = (...what) => row => what.includes(row.what);
/** Something that must be so first. */
export const CONDITIONS = [
  choose("what", "What", ["Quest", "Flag", "Level", "Karma", "Reputation", "Stat", "Skill", "Item", "Other"]),
  pick("quest", "Quest", "quest", { show: only("Quest"), role: "before" }), choose("ends", "Is", ["Done", "Started", "Failed"], { show: only("Quest") }),
  pick("flag", "Flag", "flag", { show: only("Flag"), role: "checks" }), { ...stage, show: row => row.what === "Flag" && !!row.flag },
  pick("with", "With", ["faction", "area"], { show: only("Reputation") }), choose("stat", "Stat", STATS, { show: only("Stat") }), choose("skill", "Skill", skills, { show: only("Skill") }),
  choose("than", "Is", ["At least", "At most"], { show: only("Level", "Karma", "Reputation", "Stat", "Skill") }), number("amount", "Number", { show: only("Level", "Karma", "Reputation", "Stat", "Skill") }),
  pick("item", "Item", "item", { show: only("Item") }), line("other", "Other", { show: only("Other") })
];
/** Is this row filled in as far as it matters? */
export const conditionMet = row => { const key = HOLDS[row.what]; return !!row.what && (!key || !!row[key]) && (!only("Level", "Karma", "Reputation", "Stat", "Skill")(row) || row.amount != null); };
const conditions = (key, label) => list(key, label, "Condition", CONDITIONS, { inline: true, fresh: () => ({ what: "Quest", ends: "Done", than: "At least" }) });
const gains = (key, label, add) => list(key, label, add, [pick("item", "Item", "item"), number("count", "Number")], { inline: true, fresh: () => ({ count: 1 }) });
const rewards = [number("xp", "Experience points"), number("caps", "Caps"), number("karma", "Karma"), gains("items", "Items gained", "Item"),
  list("reputation", "Reputation", "Reputation", [pick("with", "With", ["faction", "area"]), number("points", "Points")], { inline: true }), gains("questItems", "Quest items gained", "Quest item")];

const WHERE = [pick("location", "Location", "location")];
export const IMPORTANCE = [["Critical", "Critical: must be done to advance the game"], ["Major", "Major: may span an area or two, with many steps"], ["Minor", "Minor: solved on the same map or the next, or in one step"]];
export const SCOPE = [["Small", "Small: same map"], ["Medium", "Medium: a map or two away"], ["Large", "Large: crosses several maps, takes a long time"]];

const making = { key: "making", label: "Needs making", kind: "check" };
const TRIGGERS = ["Enters", "Talks", "Attacks", "Steals", "Opens", "Uses a skill", "Uses an item", "Dies", "Time of day", "Flag changes"];
const RESULTS = [
  choose("what", "Result", ["Set flag", "Spawn", "Remove", "Open", "Change attitude", "Start quest", "Play cut-scene", "Change map", "Other"]),
  pick("flag", "Flag", "flag", { show: only("Set flag"), role: "sets" }), { ...stage, show: row => row.what === "Set flag" && !!row.flag }, pick("who", "Who or what", ["character", "creature", "item"], { show: only("Spawn", "Remove", "Change attitude") }),
  pick("location", "Location", "location", { show: only("Spawn", "Open", "Change map") }), pick("quest", "Quest", "quest", { show: only("Start quest"), role: "starts" }), choose("attitude", "Attitude", ["Friendly", "Neutral", "Hostile"], { show: only("Change attitude") }), line("note", "Note")
];

const QUESTS = {
  main: [
    choose("importance", "Importance", IMPORTANCE), choose("scope", "Scope", SCOPE), pick("initiator", "Initiator", "character", { role: "starts" }), ...WHERE,
    text("about", "Description", "What is the quest about?"),
    conditions("before", "What comes before it"),
    list("ways", "Resolutions", "Resolution", [line("name", "Name"), text("how", "How", "How is it solved this way, and what follows?"), tags("skills", "Suits", QUEST_SKILLS), shut("Its own rewards and flags", ...rewards, setFlags([]))], { fresh: () => ({ name: "", skills: [] }) }),
    setFlags([choose("when", "Set", ["When it starts", "On the way", "When it is done", "When it fails"])]),
    head("Rewards", ...rewards)
  ],
  merchant: [text("about", "Description", "What caravan missions are there? Who are the caravan masters, and where are they found?")],
  floating: [text("about", "Description", "What small jobs might turn up here, as on a notice board?")]
};

// Humans, and the campaign's own creatures that can be NPCs. One that no longer can stays with whoever has it
const species = (row, look) => ["Human", ...look.creatures().filter(c => c.npc || c.id === row.species).map(c => [c.id, (c.name || "Unnamed") + (c.npc ? "" : " (can't be NPC)")])];
const PERSON = [
  { key: "portrait", label: "Portrait", kind: "portrait", show: () => false },   // shown by portrait.js, beside the rest
  line("role", "Role", { suggest: ["Mayor", "Overseer", "Sheriff", "Guard", "Merchant", "Caravan master", "Doctor", "Bartender", "Mechanic", "Scientist", "Farmer", "Raider", "Gambler", "Prisoner", "Drifter"] }), pick("faction", "Faction", "faction"),
  choose("sex", "Sex", ["Female", "Male", "None"]), choose("species", "Species", species, { link: true }), choose("attitude", "Attitude", ["Friendly", "Neutral", "Hostile"]),
  pick("day", "By day", "location"), pick("night", "By night", "location"),
  text("about", "Description", "Their background, personality, function, and any ties to quests in the area.")
];
const VOICE = shut("Voice and dialogue", { key: "voiced", label: "Voiced", kind: "check" }, line("voice", "Sounds like", { prompt: "Name an actor to compare them with" }), { key: "dialogue", label: "Dialogue", kind: "dialogue" });
// A worksheet for those who have a story of their own
const JOURNEY = shut("Hero's journey",
  text("heroWorld", "Ordinary world", "Who is your hero? What is their normal life like?"),
  text("heroCall", "The call to adventure", "What happens to interrupt their normal life? What problem do they have to solve?"),
  text("heroMentor", "Meeting the mentor", "Who helps your hero? What help do they offer?"),
  text("heroThreshold", "Crossing the threshold", "What makes your hero finally set off on their adventure?"),
  text("heroTests", "Tests, allies and enemies", "What difficulties does your hero face as they try and solve their problem? Who do they meet?"),
  text("heroOrdeal", "The ordeal", "What is the final challenge they must face? How do they overcome the odds?"),
  text("heroReward", "The reward", "What does your hero get for overcoming the ordeal? How does it help them?"),
  text("heroReturn", "The return home", "What does your hero’s ordinary life look like now? How have they changed?")
);
/** How much a significant NPC matters, in the order they are listed. Nothing said is the first. */
export const SIGNIFICANCE = ["Major", "Moderate", "Minor"];
const PEOPLE = {
  major: [choose("significance", "Significance", SIGNIFICANCE, { must: true }), ...PERSON, JOURNEY, VOICE],
  generic: [number("count", "Number"), ...PERSON, VOICE],
  companion: [...PERSON, JOURNEY, VOICE,
    head("Character sheet", { key: "stats", label: "Stats", kind: "stats" }, tags("tagSkills", "Tag skills", skills, { most: MAX_TAGS }), tags("traits", "Traits", TRAITS, { most: MAX_TRAITS }), gains("gear", "Brings along", "Item"))]
};

/** An area is one card, but each page of it only shows some of its fields. */
const AREA = {
  overview: [
    pick("faction", "Held by", "faction"), number("levelFrom", "Player level from"), number("levelTo", "to"),
    text("about", "Overview", "What is this place, in a few sentences? Why will the player remember it?"),
    head("Area background", text("ties", "Story", "How does the area tie into the overall game? Is anything foreshadowed here?"), text("history", "History", "What history would other designers, artists or audio want to build on?")),
    head("Critical path", list("path", "Steps, in order", "Step", [...WHERE, pick("quest", "Quest", "quest"), line("what", "What happens")], { inline: true })),
    head("Economy", text("economy", "Economy", "How does the area stay afloat in the wasteland?")),
    head("Ties to other areas", list("links", "Ties", "Tie", [pick("area", "Area", "area"), choose("tie", "Tie", ["Trade", "Family", "Feud", "Quest", "Faction"]), line("note", "Note")], { inline: true }))
  ],
  art: [
    text("jolt", "First impression", "Is there one brand-new visual here that gives the player a jolt?"),
    head("Tile sets", tags("tiles", "From the game", ALL_SETS.map(s => [s, titled(s)])), list("tileNotes", "Others", "Tile set", [text("what", "Description", "Tells the artists what tile set will be used, if appropriate."), line("path", "File or folder"), making])),
    head("Scenery objects", list("scenery", "Objects", "Object", [line("what", "Object", { suggest: Object.values(ASSETS).filter(a => a.role === "thing").map(a => a.label) }), choose("moves", "Animated", ["Animated", "Still"]), pick("location", "Location", "location"), making,
      text("about", "Description", "Any special scenery for the area: a floor safe that opens and closes, a turkey roasting on a spit, a flashing neon sign, and so on.")])),
    head("Town map for the Pip-Boy", text("pipboy", "What it looks like", "A travel guide? A cave pamphlet? A photo of a chain-link fence?"), image("pipboyImage", "Image"))
  ],
  scripting: [
    list("scripts", "When, if, then", "Script", [
      choose("when", "When", TRIGGERS), pick("who", "Who or what", ["character", "creature", "location", "item"], { show: row => !["Time of day", "Flag changes"].includes(row.when) }), choose("skill", "Skill", skills, { show: row => row.when === "Uses a skill" }),
      line("time", "Time", { show: row => row.when === "Time of day" }), pick("flag", "Flag", "flag", { show: row => row.when === "Flag changes", role: "checks" }),
      conditions("if", "If"), list("then", "Then", "Result", RESULTS, { inline: true }), text("other", "Anything else", "")
    ]),
    head("General",
      text("wacky", "Special scripting", "Are there any wacky scripting things you'll need the programmers to be aware of?"),
      list("scenes", "Cut-scenes", "Cut-scene", [line("name", "Name"), pick("cast", "Characters", "character", { many: true }), pick("location", "Location", "location"), text("camera", "Camera", "What does the camera show?"), text("what", "What happens", "")]),
      text("spawns", "Spawning", "Do any creatures in town spawn or respawn? What does it depend on?"),
      text("varies", "Changes by difficulty and level", "Are there any changes on the map in terms of spawning, creature difficulty, or otherwise, that vary with the difficulty of the game, or the level of the player or the party?")),
    head("Town-Specific",
      text("attacked", "Attacks", "What happens when the player attacks someone in the area?"), text("burgled", "Break-ins", "What happens when the player breaks into one of the houses in the town?"),
      text("townTeams", "Teams", "Are any of the town inhabitants organized into teams? Do they call for help? Will any of them fight each other if they spot a rival group of townsfolk?")),
    head("Dungeon-Specific", text("monsterTeams", "Teams", "Are any of the monsters in the Monster Roster organized into teams? Do they call for help? Will any of them fight each other if they spot an enemy critter?"))
  ],
  monsters: [
    list("roster", "What is found here", "Creature", [pick("creature", "Creature", "creature"), number("from", "From"), number("to", "To"), pick("location", "Location", "location"), number("xp", "XP each"), line("team", "Team"), choose("respawn", "Respawn", ["Never", "On return", "After some days"]), pick("weapons", "Weapons", "item", { many: true }), line("harder", "Changes by difficulty")], { inline: true }),
    head("Random encounters", list("encounters", "Encounters", "Encounter", [pick("creature", "Creature", "creature"), line("group", "Or a group"), choose("often", "How often", ["Rare", "Sometimes", "Often"]), choose("time", "Time", ["Day", "Night", "Any time"])], { inline: true }), text("neverNear", "Never", "What should never turn up near here?"))
  ],
  cool: [
    text("badges", "Merit badges", "Can the player get any merit badges in the area?"), text("useful", "Useful skills", "What skills are especially useful in this area?"),
    text("comeBack", "Coming back", "What would keep the player coming back to this area?"), text("technique", "Something different", "Is there an interesting gaming technique, quest, or RPG element about the location?")
  ],
  checklist: [
    list("checklist", "Challenges and rewards", "Entry", [choose("what", "Attribute", ATTRIBUTES.flatMap(([, all]) => all)), line("challenge", "Challenge"), line("reward", "Reward"), pick("location", "Location", "location")], { inline: true }),
    head("Easter eggs", list("eggs", "Easter eggs", "Easter egg", [choose("level", "Level", ["Easy", "Medium", "Hard"]), line("what", "What it holds"), pick("location", "Location", "location")], { inline: true })),
    head("The world", text("won", "Once the game is won", "How does the area react once the player has won the game?"))
  ]
};

const FROM = pick("location", "Location", "location"), DISTANCE = choose("distance", "Distance", ["Near", "Middling", "Far"]), TIME = choose("time", "Time of day", ["Day", "Night", "Any time"]), FILE = line("path", "File or address");
const SOUNDS = {
  music: [choose("track", "From Fallout 2", Object.entries(TRACKS)), FROM, FILE, text("about", "Feel", "What should the music feel like?")],
  sfx: [choose("sort", "Kind", ["Environment", "Item", "Wildlife", "Business", "Daily life"]), DISTANCE, TIME, choose("again", "Plays", ["Once", "Over and over"]), FROM, FILE, text("about", "Description", "What is heard?")]
};

const CARDS = {
  area: () => Object.values(AREA).flat(),
  location: () => [
    pick("inside", "Inside of", "location"), choose("size", "Map size", ["Small", "Medium", "Large"]), choose("cover", "Indoors", ["Indoor", "Outdoor", "Both"]),
    line("reached", "How it is reached"), choose("map", "Saved map", (row, look) => look.maps),
    text("looks", "Physical aspects", "What does it look like? Written for artists."), text("feel", "Feel and tone", "What does it sound and feel like? Written for audio.")
  ],
  character: c => PEOPLE[c.kind] ?? PEOPLE.major,
  quest: c => QUESTS[c.kind] ?? QUESTS.main,
  faction: () => [text("about", "Goals", "What do they want, and what will they do to get it?"), list("toward", "Attitude to others", "Attitude", [pick("faction", "Faction", "faction"), choose("attitude", "Attitude", ["Allied", "Friendly", "Neutral", "Wary", "At war"]), line("note", "Note")], { inline: true })],
  flag: () => [text("about", "What it stands for", "What does the game remember with it?"), list("stages", "Stages", "Stage", [number("n", "Number"), line("means", "Means")], { inline: true, fresh: rows => ({ n: Math.max(-1, ...rows.map(r => r.n ?? 0)) + 1, means: "" }) })],
  front: () => [
    text("about", "The front", "Who or what stands against the player?"),
    text("goal", "Goal", "What are they after, and where will it lead? Do they believe they are in the right? Are they?"),
    head("Grim portents", text("portent1", "First", "What is the first sign, plain to see, that they are getting their way?"), text("portent2", "Second", "If nobody steps in, what happens next?"), text("portent3", "Third", "What is the last sign before they reach their goal?"))
  ],
  sound: c => SOUNDS[c.kind] ?? SOUNDS.sfx,
  map: () => [choose("saved", "Saved map", (row, look) => look.maps), image("image", "Map", { pins: "pins" }), list("pins", "Map key", "Pin", [pick("location", "Location", "location"), line("note", "Note"), hidden("x"), hidden("y")], { inline: true, numbered: true, fresh: () => ({ x: 0.5, y: 0.5 }) })],
  ending: () => [
    { key: "otherwise", label: "When nothing else fits", kind: "check" }, choose("match", "Shown if", ["All of these are so", "Any of these is so"], { show: row => !row.otherwise }), { ...conditions("when", "Conditions"), show: row => !row.otherwise },
    text("narration", "Narration", "Write it as the classic games' narrator would read it."), text("scene", "Picture", "What is shown while it is read?"), image("image", "Image")
  ],
  creature: () => [text("about", "Description", "What is it, and how does it fight?"), number("xp", "Experience points"), number("hp", "Hit points"), { key: "npc", label: "Can be NPC", kind: "check" }],
  item: () => [{ key: "forQuest", label: "Quest item", kind: "check" }, text("about", "Description", "What is it, and what is it for?")]
};
/** The fields of a card, by its type and kind. All cards also have a name, and most have notes and files. */
export const fieldsOf = card => card.type === "quest" && ["merchant", "floating"].includes(card.kind) ? QUESTS[card.kind] : [...CARDS[card.type](card), shut("Notes", text("notes", "Notes", ""), list("files", "Files and links", "File", [line("path", "File or address")], { inline: true }))];

/** The fields that a page of an area shows. Only the first has its notes. */
export const pageFields = (key, area) => key === "overview" ? [...AREA.overview, fieldsOf(area).at(-1)] : AREA[key];
/** What a card is called when it is new, what a few of them are called, and the kinds there are. */
export const TYPES = {
  area: { name: "Area", plural: "Areas" }, location: { name: "Location", plural: "Locations", local: true },
  character: { name: "Character", plural: "Characters", local: true, kinds: [["major", "Significant NPC", "Significant NPCs"], ["generic", "Generic NPC", "Generic NPCs"], ["companion", "Companion", "Companions"]] },
  quest: { name: "Quest", plural: "Quests", local: true, kinds: [["main", "Main quest", "Main Quests"], ["merchant", "Merchant quest", "Merchant Quests"], ["floating", "Floating quest", "Floating Quests"]] },
  sound: { name: "Sound", plural: "Sounds", local: true, kinds: [["music", "Music", "Music"], ["sfx", "Sound effect", "Basic SFX"]] },
  map: { name: "Map", plural: "Maps", local: true }, ending: { name: "Ending", plural: "Endings", local: true },
  front: { name: "Front", plural: "Fronts" }, faction: { name: "Faction", plural: "Factions" }, flag: { name: "Flag", plural: "Quest flags" }, creature: { name: "Creature", plural: "Creatures" }, item: { name: "Item", plural: "Own items" }
};
/** What a new one starts with. */
export const FRESH = {
  flag: { stages: [{ n: 0, means: "Not started" }, { n: 1, means: "Started" }, { n: 2, means: "Done" }] }, character: { kind: "major" }, quest: { kind: "main" }, sound: { kind: "sfx" }
};

/** The pages, as in CLAUDE.md: {key, title, type: the cards on it, or form: what is filled in there, prompt}. */
export const CAMPAIGN_PAGES = [
  { key: "campaign", title: "Campaign", form: "info" }, { key: "fronts", title: "Fronts and Grim Portents", type: "front", prompt: "Who is against the player, and what they do if nobody stops them. Each front follows the one before it." }, { key: "factions", title: "Factions", type: "faction" }, { key: "flags", title: "Quest flags", type: "flag" }, { key: "creatures", title: "Creatures", type: "creature" }, { key: "items", title: "Own items", type: "item" },
  { key: "allQuests", title: "All quests", type: "quest" }, { key: "allCharacters", title: "All characters", type: "character" }, { key: "world", title: "World map", form: "world" }
];
export const AREA_PAGES = [
  { key: "overview", title: "Overview and history", form: "area" }, { key: "art", title: "Art requirements", form: "area" }, { key: "locations", title: "Locations", type: "location" }, { key: "cast", title: "Cast of Characters", type: "character" }, { key: "scripting", title: "Scripting", form: "area" },
  { key: "monsters", title: "Monster Roster", form: "area", prompt: "What monsters are found here, how many, what they are worth, and whether they come back." }, { key: "cool", title: "Cool Stuff", form: "area" }, { key: "quests", title: "Quests", type: "quest" }, { key: "sound", title: "Sound Requirements", type: "sound" }, { key: "map", title: "Map and Map Key", type: "map", prompt: "The key follows the pins. Drag a row to give it another number." },
  { key: "checklist", title: "Location Checklist", form: "area", prompt: "Each kind of character should have something to do. Gaps are fine if another area makes up for them, except early on." }, { key: "endings", title: "End Movies", type: "ending", prompt: "Checked from the top down. The first that fits is shown. Drag to reorder." }
];
/** Sizes of the circles on the world map. The first is what they have if nothing else is said. */
export const CIRCLES = ["large", "medium", "small"];
/** The fields of the campaign itself. */
export const INFO = [line("title", "Title"), { key: "start", label: "Start date", kind: "date" }, text("summary", "Summary", "What is the campaign about, in a few sentences?")];
