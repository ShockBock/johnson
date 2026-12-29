import { SKILLS, STATS, TRAITS, MAX_TAGS, MAX_TRAITS } from "../../game/rules.js";

/**
 * What every kind of card holds. A field is {key, label, kind, ...}:
 *   line: one line of text (suggest: ideas)      text: more of it (prompt: shown while it is empty)      number      check
 *   choose: one of options, [[value, words]] or a function (row, look) that gives them      tags: any of options (most: how many)
 *   pick: a link to another card, or many of them (types: what may be linked, role: what the link means, see campaign.js)
 *   list: rows with fields of their own (add: what the button says, fresh(rows): a new one)      stats: the seven of them
 * show(row): whether it applies. {head, fields} is a sub-section. Everything here is plain data, so that a page more is mostly a table more.
 */
const line = (key, label, more) => ({ key, label, kind: "line", ...more }), text = (key, label, prompt, more) => ({ key, label, kind: "text", prompt, ...more });
const number = (key, label, more) => ({ key, label, kind: "number", ...more }), choose = (key, label, options, more) => ({ key, label, kind: "choose", options, ...more });
const pick = (key, label, types, more) => ({ key, label, kind: "pick", types: [].concat(types), ...more }), tags = (key, label, options, more) => ({ key, label, kind: "tags", options, ...more });
const list = (key, label, add, fields, more) => ({ key, label, kind: "list", add, fields, ...more }), head = (head, ...fields) => ({ head, fields }), shut = (...what) => ({ ...head(...what), shut: true });   // shut: folded up while it is empty

export const COLORS = ["", "#8a3b2a", "#8a6a24", "#4e6b2c", "#2c6b62", "#34567e", "#6a4478"];
/** For writing quests, the combat skills are one. */
export const QUEST_SKILLS = ["Combat", ...SKILLS.slice(6).map(s => s.name)];
const skills = SKILLS.map(s => s.name);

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

const PERSON = [
  line("role", "Role", { suggest: ["Mayor", "Overseer", "Sheriff", "Guard", "Merchant", "Caravan master", "Doctor", "Bartender", "Mechanic", "Scientist", "Farmer", "Raider", "Gambler", "Prisoner", "Drifter"] }), pick("faction", "Faction", "faction"),
  choose("sex", "Sex", ["Female", "Male", "None"]), choose("species", "Species", ["Human", "Ghoul", "Super mutant", "Robot", "Animal", "Other"]), choose("attitude", "Attitude", ["Friendly", "Neutral", "Hostile"]),
  pick("day", "By day", "location"), pick("night", "By night", "location"),
  text("about", "Description", "Their background, personality, function, and any ties to quests in the area.")
];
const VOICE = shut("Voice and dialogue", { key: "voiced", label: "Voiced", kind: "check" }, line("voice", "Sounds like", { prompt: "Name an actor to compare them with" }), line("dialogue", "Flowchat file"));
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
const PEOPLE = {
  major: [...PERSON, JOURNEY, VOICE],
  generic: [number("count", "Number"), ...PERSON, VOICE],
  companion: [...PERSON, JOURNEY, VOICE,
    head("Character sheet", { key: "stats", label: "Stats", kind: "stats" }, tags("tagSkills", "Tag skills", skills, { most: MAX_TAGS }), tags("traits", "Traits", TRAITS, { most: MAX_TRAITS }), gains("gear", "Brings along", "Item")),
    conditions("join", "Joins only if")]
};

const CARDS = {
  area: () => [
    pick("faction", "Held by", "faction"), number("levelFrom", "Player level from"), number("levelTo", "to"),
    text("about", "Overview", "What is this place, in a few sentences? Why will the player remember it?"),
    head("Area background", text("ties", "Story", "How does the area tie into the overall game? Is anything foreshadowed here?"), text("history", "History", "What history would other designers, artists or audio want to build on?")),
    head("Critical path", list("path", "Steps, in order", "Step", [...WHERE, pick("quest", "Quest", "quest"), line("what", "What happens")], { inline: true })),
    head("Economy", text("economy", "Economy", "How does the area stay afloat in the wasteland?")),
    head("Ties to other areas", list("links", "Ties", "Tie", [pick("area", "Area", "area"), choose("tie", "Tie", ["Trade", "Family", "Feud", "Quest", "Faction"]), line("note", "Note")], { inline: true }))
  ],
  location: () => [
    pick("inside", "Inside of", "location"), choose("size", "Map size", ["Small", "Medium", "Large"]), choose("cover", "Indoors", ["Indoor", "Outdoor", "Both"]),
    tags("purpose", "Purpose", ["Shop", "Doctor", "Lodging", "Home", "Quest", "Combat", "Secret"]), tags("mood", "Mood", ["Safe", "Tense", "Eerie", "Lively", "Abandoned", "Grand", "Squalid", "Funny"]),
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
  creature: () => [text("about", "Description", "What is it, and how does it fight?"), number("xp", "Experience points"), number("hp", "Hit points")],
  item: () => [{ key: "forQuest", label: "Quest item", kind: "check" }, text("about", "Description", "What is it, and what is it for?")]
};
/** The fields of a card, by its type and kind. All cards also have a name, and most have notes and files. */
export const fieldsOf = card => card.type === "quest" && ["merchant", "floating"].includes(card.kind) ? QUESTS[card.kind] : [...CARDS[card.type](card), shut("Notes", text("notes", "Notes", ""), list("files", "Files and links", "File", [line("path", "File or address")], { inline: true }))];

/** What a card is called when it is new, what a few of them are called, and the kinds there are. */
export const TYPES = {
  area: { name: "Area", plural: "Areas" }, location: { name: "Location", plural: "Locations", local: true },
  character: { name: "Character", plural: "Characters", local: true, kinds: [["major", "Major NPC", "Major NPCs"], ["generic", "Minor NPC", "Minor NPCs"], ["companion", "Companion", "Companions"]] },
  quest: { name: "Quest", plural: "Quests", local: true, kinds: [["main", "Main quest", "Main Quests"], ["merchant", "Merchant quest", "Merchant Quests"], ["floating", "Floating quest", "Floating Quests"]] },
  front: { name: "Front", plural: "Fronts" }, faction: { name: "Faction", plural: "Factions" }, flag: { name: "Flag", plural: "Quest flags" }, creature: { name: "Creature", plural: "Creatures" }, item: { name: "Item", plural: "Own items" }
};
/** What a new one starts with. */
export const FRESH = {
  flag: { stages: [{ n: 0, means: "Not started" }, { n: 1, means: "Started" }, { n: 2, means: "Done" }] }, character: { kind: "major" }, quest: { kind: "main" }
};

/** The pages, as in CLAUDE.md: {key, title, type: the cards on it}. Those without a type or form are still to be made. */
export const CAMPAIGN_PAGES = [
  { key: "campaign", title: "Campaign", form: "info" }, { key: "fronts", title: "Fronts and Grim Portents", type: "front", prompt: "Who is against the player, and what they do if nobody stops them. Each front follows the one before it." }, { key: "factions", title: "Factions", type: "faction" }, { key: "flags", title: "Quest flags", type: "flag" }, { key: "creatures", title: "Creatures", type: "creature" }, { key: "items", title: "Own items", type: "item" },
  { key: "allQuests", title: "All quests", type: "quest" }, { key: "allCharacters", title: "All characters", type: "character" }, { key: "world", title: "World map" }, { key: "grid", title: "Checklist grid" }
];
export const AREA_PAGES = [
  { key: "overview", title: "Overview and history", form: "area" }, { key: "art", title: "Art requirements" }, { key: "locations", title: "Locations", type: "location" }, { key: "cast", title: "Cast of Characters", type: "character" }, { key: "scripting", title: "Scripting" },
  { key: "monsters", title: "Monster Roster" }, { key: "cool", title: "Cool Stuff" }, { key: "quests", title: "Quests", type: "quest" }, { key: "sound", title: "Sound Requirements" }, { key: "map", title: "Map and Map Key" },
  { key: "checklist", title: "Location Checklist" }, { key: "endings", title: "End Movies" }
];
/** The fields of the campaign itself. */
export const INFO = [line("title", "Title"), { key: "start", label: "Start date", kind: "date" }, text("summary", "Summary", "What is the campaign about, in a few sentences?")];
