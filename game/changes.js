/** The kinds of change, in the order they are shown. */
export const KINDS = ["UI", "Gameplay", "Graphics", "Sound effects", "Music", "Other"];

const FO2 = "Black Isle Studios, 1998", MORGAN = "Morgan, 1998", CE = "Batalov, 2022", GOATBOY = "GoatBoy, 2026", INGSOC = "INGSOC1984, 2026", BLENDER = "Blender Foundation, 2026", VAN_BUREN = "Abdurakhman, no date", TACTICS = "Micro Forté, 2001";

/**
 * What changed in each commit, newest first: {commit, date, title, and a list for each kind}. A change is its text, or [text, citation]
 * when it leans on someone else's work; the full references are in ATTRIBUTIONS.md. A commit can't hold its own number, so the newest
 * has none until the one after it fills that in.
 */
export const CHANGES = [
  {
    commit: null, date: "2026-12-31", title: "Android app",
    Other: [
      "The campaign designer and dialogue editor as an app for Android, which works offline and syncs with a private repository"
    ]
  },
  {
    commit: "4c45c77", date: "2026-12-31", title: "Context for dialogues, portraits and private files",
    UI: [
      "Dialogue editor: Other context offers what is already written in the dialogue, and has a universal list apart from float speech",
      "Dialogue editor: Preferences in the Edit menu; clicking a group closes the open node",
      "Campaign designer: square portraits for characters, which you crop when you add them",
      "Campaign designer: companions no longer have conditions for joining",
      "Campaign designer: creatures that can be NPCs are offered as a character's species; without any, there are only humans",
      "Campaign designer and dialogue editor: files can be kept in a private git repository, which syncs by itself"
    ]
  },
  {
    commit: "aaad102", date: "2026-12-29", title: "Folders for dialogues",
    UI: [
      "Dialogue editor: Open and Save as show a file browser, with folders you can make, rename and drag dialogues into",
      "Dialogue editor: Import is gone",
      "Campaign designer: a character's dialogue is picked from the dialogue editor's folders"
    ]
  },
  {
    commit: "4fa4b03", date: "2026-12-29", title: "World map in the Campaign designer",
    UI: [
      ["Campaign designer: a world map with your own image, and green circles in three sizes for its areas", FO2],
      ["Campaign designer: pages for art, scripting, monsters, cool stuff, sound, maps, the checklist and end movies", "Avellone, no date"],
      "Campaign designer: significant NPCs are major, moderate or minor, and are listed in that order",
      "Dialogue editor in Mod tools: Flowchat, for conversations with NPCs and what they say in passing",
      "Campaign designer: the formatting bar opens inside the text box you are writing in"
    ]
  },
  {
    commit: "d015d37", date: "2026-12-29", title: "Companions",
    UI: [
      "After making a character, choose companions from six ready-made ones",
      ["New interface bar: a tab with a health bar for each of the squad, both hands, and buttons for stances", TACTICS],
      "Pip Boy: date, time, how everyone is, and rest",
      "Settings: Mod tools, with a map editor. It can also generate a town or a vault to start from",
      "Map editor: draw roads and buildings, paint floors and walls, save prefabs, undo, and play the map from the cursor",
      "Dev override: New location can load a map from the editor",
      "Dev override: New location has a derelict police station",
      ["Campaign designer in Mod tools: plan areas, characters and quests as linked cards, with warnings for loose ends", "Avellone, no date"],
      ["Campaign designer: fronts and grim portents for the grander arcs", "Shea, 2018"],
      ["Campaign designer: hero's journey worksheet for major characters and companions", "Vogler, 1998"],
      "Campaign designer: headers, bold, italic, underline, lists and links in all text boxes"
    ],
    Gameplay: [
      ["Control up to six characters: 1 to 6 selects one, A all, Shift adds to the selection", TACTICS],
      ["Half your Charisma, rounded down, is how many companions may come along", "GameBanshee, no date"],
      "In turn-based combat everyone in the squad has a turn of their own",
      ["Companions have colonial American names", "see Names in ATTRIBUTIONS.md"],
      "Everyone starts with a 10mm pistol, 20 rounds and 5 Stimpaks",
      "Boxes and low walls no longer come 1.5 m high, only 0.5 m and 1 m",
      "Doorways are a full 1 m wide between their frames, and high enough for everyone",
      ["Things have weight. With too much to carry, people stagger along bent over and can't run", FO2],
      "Companions set off, attack and change stance one after the other in real time",
      "A selects all of the squad, and F starts combat",
      "First Aid and Doctor work on others nearby, and the inventory can give them things"
    ],
    Graphics: [
      ["Wooden fences around some lots in towns, also in the map editor", FO2],
      ["Map editor: walls of a derelict police station, for above ground and below", FO2],
      "Blood no longer runs over the edges of upper floors",
      "Buildings are gray boxes again, built to a new plan: 1.9 m walls round the outside of whole floor tiles, with caps and trims on top",
      "Curbs are solid gray blocks for now, and all other ground bends down to the road beside it",
      "Map editor: lower a piece of ground by 0.1 m, and the ground around it bends down to it",
      "Map editor: Page Up and Page Down move what is selected",
      "Strong characters swagger"
    ],
    Other: [
      "Floors on the ground and upstairs now work the same way, ready for holes in them"
    ]
  },
  {
    commit: "eddf2d5", date: "2026-12-26", title: "Upper storeys, blood and explosions",
    UI: [
      "Click on stairs to go up or down, or on a floor to walk there by the stairs",
      "Options: Audio, with the volumes of sound effects and music",
      "New location and the grid have moved to the Dev override",
      "Frame rate in the bottom left corner, which the Dev override can turn off"
    ],
    Graphics: [
      "Storeys above you, and those of buildings in front of you, fade out of the way",
      "Buildings shade the rooms below their upper floors",
      ["Floors of wooden boards and cement tiles in town buildings", FO2],
      "Yellow lines on roads wear off in places, and fade out where the asphalt is broken",
      "Upper floors run on over the walls below, without their tops showing",
      "Concrete buildings have the same ornament on every corner and storey",
      "Outlines in combat no longer flicker when you zoom",
      "Upper storeys of red brick buildings are brick all the way down, with a gray rail",
      "Broken red brick walls have whole bricks knocked out, and no iron bars",
      ["Blood splatters are glossy when fresh, mirror the sun and nearby blasts, and dry to a dull brown within an hour", "Walter et al., 2007; Schlick, 1994"],
      "Blood flies in drops and sheets, splashes, and trickles down walls",
      "New explosions: fireball, smoke, dust, sparks, embers, a shock wave and glowing scorch marks",
      "New fire and smoke for flamers, rockets, guns and burning people",
      "Plasma burns green and pulse grenades blue"
    ],
    Gameplay: [
      "Buildings in towns have up to three storeys, joined by stairs",
      "People and raiders live upstairs too, and enemies follow you up and down",
      "Floors stop shots, sight and blasts"
    ]
  },
  {
    commit: "fec2b3f", date: "2026-12-25", title: "Textured towns, vault elevators, stances and music",
    UI: ["Dev override: jukebox", "Music volume in the settings", "The grid is off at first", "Ctrl+click is a right click on a Mac"],
    Graphics: [
      ["Full-height walls of buildings in towns are textured: dark concrete or red brick outside, stained plaster and wallpaper inside", FO2],
      ["Those walls are as bright and of the same colors by day as the classic ones", FO2],
      "Full-height walls next to lower ones have crumbled ends",
      ["Art deco corner ornaments, old and new", `${FO2}; ${INGSOC}`],
      ["Textured desert, roads, sidewalks and curbs in towns, some of them broken", FO2],
      "Lines on vault walls run straight on from one wall to the next",
      ["Vault elevators have a shaft with machinery, a car and doors of their own", FO2],
      ["Doors of rooms in vaults go up, like those of Vault 13", FO2],
      ["Vaults are brighter and greener, closer to those of Fallout 2", FO2],
      "Blood, scorch marks and rings follow slopes and curbs, and bodies lie along slopes",
      "Men and women stand differently, men with a broader stance, and men's hips swing less when they walk",
      "Feet are flat on the ground at rest and when aiming",
      "Blood mist is smaller and thinner, and drifts off on the air as it fades"
    ],
    Gameplay: [
      "Corner ornaments and round windows stick out and stop shots",
      "Open ground slopes down to the road where there is no curb",
      "Townspeople, raiders and vault dwellers are men or women"
    ],
    "Sound effects": [["Women have their own voice when hurt or killed, where there is one", FO2]],
    Music: [["Desert Wind on the title page and City of Lost Angels in towns", MORGAN]],
    Other: ["Starters for Windows and Mac: play.bat and play.command"]
  },
  {
    commit: "ee7ac89", date: "2026-12-24", title: "Vaults, and walls on single tiles",
    UI: ["New location in the options: urban or vault"],
    Gameplay: [
      ["Vaults of one level, made anew each time by the rules of the classic ones", FO2],
      "Vault dwellers and vault security, none of them hostile",
      "Vault doors that open for whoever goes through"
    ],
    "Sound effects": [["Vault, armored and elevator doors opening and closing", FO2]],
    Graphics: [
      ["Textured cave tiles", FO2],
      ["Textured vault walls, doors, windows and floor", `${VAN_BUREN}; ${FO2}`],
      "Lamplight underground, the same at any hour",
      "Each wall stands on one tile, along the side nearest the camera"
    ],
    Other: ["Collision meshes for the vault and cave tiles"]
  },
  {
    commit: "607310f", date: "2026-12-23", title: "Classic animations, messy deaths, roads, ammo and looting",
    UI: [
      "Change log on the title page",
      "Categories in the inventory",
      "Aimed shots on a wire figure of the target",
      "Dev override: date and time, the Chadificator, and items",
      "The chance to hit shows with the aiming cursor only"
    ],
    Gameplay: [
      "Roads and sidewalks: arterial roads 7 meters wide, local ones 4, sidewalks 3",
      ["A weapon in each hand, and ammo to count and reload", FO2],
      ["Armor, healing items, and what people carry", FO2],
      ["Going through the dead, the unconscious and dropped weapons", CE],
      "In a turn, a click out of range walks as far as action points last"
    ],
    Graphics: [
      ["New moves for everything people do", GOATBOY],
      ["Eight over-the-top deaths after those of the classic games", FO2],
      "Blood mist as big as the damage, and blood on floors and walls after a critical death",
      "Body parts that end up inside walls or crates are removed, and the rest stay where they came to lie",
      "Shadows that follow the sun through the day",
      ["Matcap shading, cavity and object outlines", BLENDER]
    ],
    "Sound effects": [
      ["Cries when hurt, and one for each death", FO2],
      ["Fidgeting is heard, louder near the middle of the view", FO2 + "; " + CE]
    ]
  },
  {
    commit: "328f9ef", date: "2026-12-23", title: "Link to Fallout 2, its sound effects, settings, walls on the grid line",
    UI: [
      "Settings",
      "Folder browser to link your own copy of Fallout 2",
      ["Walls in front of you open in a soft round window", CE]
    ],
    Gameplay: ["Swapping weapons during an attack waits until it ends"],
    Graphics: ["Walls centered on the grid line, with posts where they meet"],
    "Sound effects": [
      ["Weapon and interface sounds, played from your copy", FO2],
      ["Reader for the game's sound format", "Kreen, 2004"]
    ],
    Other: ["List of sources"]
  },
  {
    commit: "c9ac824", date: "2026-12-22", title: "Title page, character creation and Fallout 2 combat rules",
    UI: [
      "Title page",
      ["Character creation in the classic layout", CE],
      "To-hit chance colored from red to green",
      ["Fonts", "Bitstream Inc., 1993; Caisse, 2002; Hatagaya, 2002; The Michroma Project Authors, 2011"]
    ],
    Gameplay: [
      ["Stats, skills, traits and criticals", FO2],
      "Turn-based combat, or real time with pause",
      ["Called shots", FO2],
      "Townsfolk: friendly, neutral and hostile",
      ["Classic controls", CE]
    ],
    Graphics: ["Melee moves", ["Outlines by attitude in combat", CE]]
  },
  { commit: "c25c783", date: "2026-12-22", title: "MIT license", Other: ["License changed to MIT, which asks for attribution"] },
  { commit: "64736dc", date: "2026-12-22", title: "Public domain", Other: ["Released under the Unlicense"] },
  {
    commit: "069885c", date: "2026-12-22", title: "Grey-box prototype on its own engine",
    Gameplay: ["Generated towns", "Standing, crouching and lying prone, with cover by wall height", "Five weapons, with grenades and rockets"],
    Graphics: [
      "Engine of its own, on WebGL2",
      ["Camera at the angle of the classic games", "Fallout Mods Wiki, no date"],
      "Crash-test dummies, and particle explosions"
    ]
  }
];
