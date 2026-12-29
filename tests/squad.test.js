import test from "node:test";
import assert from "node:assert/strict";
import { rng, dist2d } from "../engine/math.js";
import { World } from "../engine/world.js";
import { Particles } from "../engine/particles.js";
import { Character } from "../game/character.js";
import { Combat } from "../game/combat.js";
import { Battle } from "../game/battle.js";
import { Sheet, MAX_TAGS, MAX_TRAITS } from "../game/rules.js";
import { recruits, LETTERS } from "../game/recruits.js";
import { FORENAMES, SURNAMES } from "../game/names.js";
import { weapon } from "../game/weapons.js";
import { formation } from "../game/squad.js";

const C = { skin: [1, 1, 1], joint: [0, 0, 0], pad: [1, 1, 1] };

test("the name lists are complete and clean", () => {
  assert.deepEqual([FORENAMES.Female.length, FORENAMES.Male.length, SURNAMES.length], [244, 303, 811]);
  for (const n of [...FORENAMES.Female, ...FORENAMES.Male, ...SURNAMES]) assert.match(n, /^[A-Z][A-Za-z' -]+$/);
});

test("companions allowed are half the Charisma, rounded down", () => {
  const most = ch => new Sheet({ base: [5, 5, 5, ch, 5, 5, 5] }).maxCompanions;
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(most), [0, 1, 1, 2, 2, 3, 3, 4, 4, 5]);
});

test("recruits are legal characters, good at what they tag, with names that fit", () => {
  const sexes = new Set(), tagged = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const six = recruits(rng(seed));
    assert.deepEqual(six.map(r => r.letter), LETTERS);
    const words = six.flatMap(r => r.sheet.name.split(" "));
    assert.equal(new Set(words).size, words.length, "no name twice");
    for (const { sheet: s } of six) {
      const surname = s.name.slice(s.forename.length + 1);
      assert.ok(FORENAMES[s.sex].includes(s.forename) && SURNAMES.includes(surname), s.name);
      assert.equal(s.tags.size, MAX_TAGS);
      assert.ok(s.traits.size <= MAX_TRAITS);
      assert.equal(s.problem ?? null, null, s.name);
      assert.equal(s.base.reduce((a, b) => a + b), 40);
      const own = [...s.tags].map(i => s.skill(i)), others = Array.from({ length: 18 }, (_, i) => i).filter(i => !s.tags.has(i)).map(i => s.skill(i));
      assert.ok(Math.min(...own) >= 35 && own.reduce((a, b) => a + b) / 3 > 1.4 * others.reduce((a, b) => a + b) / 15, `${s.name}: ${own}`);
      sexes.add(s.sex); for (const i of s.tags) tagged.add(i);
    }
  }
  assert.equal(sexes.size, 2);
  assert.equal(tagged.size, 18, "any skill may be tagged");
});

test("a group sent to a point spreads out on its side of the wall", () => {
  const world = new World(20, 20);
  for (let j = 0; j < 20; j++) world.setEdge("v", 10, j, {});
  world.build();
  const group = Array.from({ length: 6 }, (_, i) => new Character(2 + i * 0.8, 3, 0, C)), at = [...formation(world, [9.5, 10.5, 0], group).values()];
  assert.equal(at.length, 6);
  at.forEach((a, i) => { assert.ok(a[0] < 10); for (const b of at.slice(i + 1)) assert.ok(dist2d(a, b) > 0.9); });
});

function fight() {
  const world = new World(24, 12); world.build();
  const make = (x, y, side, name) => new Character(x, y, 0, C, { side, sheet: new Sheet({ name, hpBonus: 500 }) });
  const squad = [make(3, 3, "player", "Lead"), make(3, 5, "player", "Two"), make(3, 7, "player", "Three")], foe = make(12, 5, "hostile", "Foe");
  const game = { world, everyone: [...squad, foe], squad, leader: squad[0], player: squad[0], particles: new Particles(), time: 0, lines: [], log(s) { this.lines.push(s); }, fightChanged() {}, select(c) { this.player = c; } };
  game.battle = new Battle(game); game.combat = new Combat(game); game.combat.random = rng(3);
  game.step = (dt = 1 / 60) => { game.time += dt; game.battle.update(dt); for (const c of game.everyone) c.update(dt, world, !!game.battle.current); game.combat.update(dt); };
  return { game, squad, foe };
}

test("each of the squad has a turn, and is the one controlled in it", () => {
  const { game, squad } = fight(), { battle } = game, seen = new Set();
  battle.start(squad[0], true);
  for (let i = 0; i < 60 * 120 && seen.size < 3; i++) {
    game.step();
    if (battle.current?.side === "player") { assert.equal(game.player, battle.current); seen.add(battle.current); battle.endPlayerTurn(); }
  }
  assert.equal(seen.size, 3);
  assert.ok(game.lines.includes("Your turn.") && game.lines.includes("Two's turn."));
});

test("a hostile notices any of the squad, and shooting a companion doesn't turn them", () => {
  const { game, squad, foe } = fight();
  squad[0].pos = [1, 11, 0]; squad[2].pos = [2, 11, 0]; squad[1].pos = [9, 5, 0]; foe.yaw = Math.PI;
  for (let i = 0; i < 60 && !game.battle.active; i++) game.step();
  assert.ok(foe.aware && game.battle.active);
  game.battle.provoke(squad[0], squad[1]); game.battle.wounded(squad[0], squad[1]);
  assert.equal(squad[1].side, "player");
});

test("in real time nobody of the squad acts unasked", () => {
  const { game, squad, foe } = fight();
  game.battle.setTurns(false);
  game.battle.start(foe); foe.aware = true;
  for (let i = 0; i < 300; i++) { game.step(); assert.ok(squad.every(c => !c.action && !c.path.length)); }
});

test("the squad shoot past each other up close, and seldom hit a mate farther off", () => {
  for (const [x, most] of [[5, 0], [8, 0.3]]) {
    const { game, squad, foe } = fight(), [who, mate] = squad;
    who.pos = [3, 5, 0]; mate.pos = [x, 5, 0]; squad[2].pos = [1, 1, 0]; foe.pos = [14, 5, 0];
    who.arm(weapon("Hunting Rifle"));
    let hits = 0; const full = mate.hp;
    for (let i = 0; i < 60; i++) {
      who.ap = 20; who.bag.held.loaded = 5; mate.hp = full;
      const info = game.combat.judge(who, { body: foe });
      assert.ok(info.ok, info.reason);
      game.combat.attack(who, { body: foe }, info);
      for (let k = 0; k < 200 && who.action; k++) { who.update(1 / 60, game.world); game.combat.update(1 / 60); }
      if (mate.hp < full) hits++;
    }
    assert.ok(hits / 60 <= most, `${hits} of 60 at ${x - 3} m`);
  }
});
