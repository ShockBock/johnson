/** The kinds of change, in the order they are shown. */
export const KINDS = ["UI", "Gameplay", "Graphics", "Sound effects", "Other"];

const FO2 = "Black Isle Studios, 1998", CE = "Batalov, 2022", GOATBOY = "GoatBoy, 2026", BLENDER = "Blender Foundation, 2026", VAN_BUREN = "Abdurakhman, no date";

/**
 * What changed in each commit, newest first: {commit, date, title, and a list for each kind}. A change is its text, or [text, citation]
 * when it leans on someone else's work; the full references are in ATTRIBUTIONS.md. A commit can't hold its own number, so the newest
 * has none until the one after it fills that in.
 */
export const CHANGES = [
  {
    commit: null, date: "2026-12-24", title: "Vaults, and walls on single tiles",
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
