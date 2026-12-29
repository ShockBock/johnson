import test from "node:test";
import assert from "node:assert/strict";
import { qrot } from "../engine/math.js";
import { World } from "../engine/world.js";
import { Particles } from "../engine/particles.js";
import { Character } from "../game/character.js";
import { Sheet } from "../game/rules.js";
import { person } from "../game/people.js";
import { weapon } from "../game/weapons.js";
import { ANKLE, THIGH, SHIN, joints, turnOf } from "../game/poses.js";

const C = { skin: [1, 1, 1], joint: [0, 0, 0], pad: [1, 1, 1] };
const ARMS = [null, "Knife", "Club", "Sledgehammer", "Spear", "10mm Pistol", "10mm SMG", "Hunting Rifle", "Flamer", "Minigun", "Rocket Launcher"];
const world = new World(20, 20);
world.build();
const make = (sex, arm, manner = 0.3) => {
  const c = new Character(10, 10, 0, C, { sheet: new Sheet({ sex }) });
  c.manner = manner;
  if (arm) c.arm(weapon(arm));
  for (let k = 0; k < 60; k++) c.update(1 / 30, world);
  return c;
};
const flat = (p, what) => { const j = joints(p); for (const s of ["L", "R"]) { assert.ok(Math.abs(j["ankle" + s][2] - ANKLE) < 0.006, `${what}: ankle at ${j["ankle" + s][2]}`); assert.ok(qrot(turnOf(p, "foot" + s), [0, 0, 1])[2] > 0.999, what + ": sole on the ground"); } return j; };
const roll = p => Math.abs(Math.asin(qrot(turnOf(p, "pelvis"), [0, 1, 0])[2])) * 180 / Math.PI;

test("at rest both feet are flat on the ground, a man's farther apart and his hips level", () => {
  for (const arm of ARMS) for (const manner of [0, 0.3, 0.49, 0.5, 0.8, 0.99]) {
    const [m, f] = ["Male", "Female"].map(sex => {
      const p = make(sex, arm, manner).anim.pose, j = flat(p, `${sex} ${arm} ${manner}`);
      for (const s of ["L", "R"]) for (const [a, b, l] of [["hip", "knee", THIGH], ["knee", "ankle", SHIN]]) assert.ok(Math.abs(Math.hypot(...j[a + s].map((v, i) => v - j[b + s][i])) - l) < 0.005);
      // The weight is over the feet
      assert.ok(j.waist[0] > Math.min(j.ankleL[0], j.ankleR[0]) - 0.1 && j.waist[0] < Math.max(j.ankleL[0], j.ankleR[0]) + 0.2 && j.waist[1] < j.ankleL[1] && j.waist[1] > j.ankleR[1]);
      return { wide: j.ankleL[1] - j.ankleR[1], roll: roll(p) };
    });
    assert.ok(m.wide > 0.31 && f.wide > 0.17 && m.wide > f.wide + 0.1, `${arm}: ${m.wide} ${f.wide}`);
    assert.ok(m.roll < 2 && f.roll < 6, `${arm}: ${m.roll} ${f.roll}`);
  }
});

test("feet stay where they are while someone shifts about, and are flat when aiming", () => {
  for (const sex of ["Male", "Female"]) for (const arm of ARMS) {
    const c = make(sex, arm), was = joints(c.anim.pose);
    c.anim.fidget();
    for (let k = 0; k < 90; k++) { c.update(1 / 30, world); const j = flat(c.anim.pose, arm); for (const s of ["L", "R"]) assert.ok(Math.hypot(...j["ankle" + s].map((v, i) => v - was["ankle" + s][i])) < 0.01, `${sex} ${arm} slides`); }
    c.aimAt([15, 10, 1.4], 9);
    for (let k = 0; k < 60; k++) c.update(1 / 30, world);
    flat(c.anim.pose, `${sex} ${arm} aiming`);
  }
});

test("a man's hips swing less when he walks", () => {
  const swing = sex => { const c = make(sex, null); let most = 0; c.follow([c.pos, [14, 10]]); for (let k = 0; k < 60; k++) { c.update(1 / 30, world); if (c.moving === 1) most = Math.max(most, roll(c.anim.pose)); } return most; };
  assert.ok(swing("Male") < swing("Female") * 0.6);
});

test("people are of either sex", () => {
  const n = Array.from({ length: 200 }, () => person("townsperson").sheet.sex);
  assert.ok(n.filter(s => s === "Male").length > 50 && n.filter(s => s === "Female").length > 50);
});

test("mist is carried off by the air, gently, and other particles are not", () => {
  const P = new Particles(), add = more => P.add({ pos: [5, 5, 1], vel: [0, 0, 0], size: 0.1, life: 9, drag: 3, ...more });
  add({ look: "puff", drift: 1 }); add({ look: "puff" });
  for (let k = 0; k < 120; k++) { P.update(1 / 60); assert.ok(Math.hypot(...P.list[0].vel) < 0.7); }
  const gone = p => Math.hypot(p.pos[0] - 5, p.pos[1] - 5, p.pos[2] - 1);
  assert.ok(gone(P.list[0]) > 0.15 && gone(P.list[0]) < 1.4, String(gone(P.list[0])));
  assert.equal(gone(P.list[1]), 0);
});

const walker = (st, load, arm = null, sex = "Male") => {
  const c = new Character(3, 10, 0, C, { sheet: new Sheet({ sex, base: [st, 5, 5, 5, 5, 5, 5] }) });
  if (arm) c.arm(weapon(arm));
  if (load) c.bag.add(weapon("Minigun"), 12);
  return c;
};

test("with too much to carry people bend over, stagger, and can't run", () => {
  for (const sex of ["Male", "Female"]) for (const arm of [null, "Hunting Rifle", "10mm Pistol"]) {
    const free = walker(5, false, arm, sex), laden = walker(5, true, arm, sex), low = { f: [], l: [] }, side = [];
    for (const c of [free, laden]) { for (let k = 0; k < 30; k++) c.update(1 / 30, world); c.follow([c.pos, [17, 10]], true); }
    assert.ok(free.running && !laden.running && laden.laden);
    for (let k = 0; k < 200; k++) {
      laden.update(1 / 30, world);
      const p = laden.anim.pose, j = joints(p);
      assert.ok(p.every(Number.isFinite));
      for (const [joint, at] of Object.entries(j)) assert.ok(at[2] > 0.02, `${joint} at ${at[2]}`);
      if (k > 40) { low.l.push(j.head[2]); side.push(j.head[1]); assert.ok(j.head[0] - j.pelvis[0] > 0.2, "bent forward"); }
    }
    for (let k = 0; k < 30; k++) free.update(1 / 30, world);
    assert.ok(laden.speed < 1.8 && free.pos[0] - 3 > 3);
    assert.ok(Math.max(...low.l) < joints(walker(5, false).anim.pose ?? make(sex, null).anim.pose).head[2] - 0.08, "head low");
    assert.ok(Math.max(...side) - Math.min(...side) > 0.12, "reeling");
    laden.bag.remove(laden.bag.entries.find(e => e.item === weapon("Minigun")));
    for (let n = laden.bag.entries.length; n--;) if (laden.bag.entries[n].item === weapon("Minigun")) laden.bag.remove(laden.bag.entries[n]);
    for (let k = 0; k < 60; k++) laden.update(1 / 30, world);
    assert.ok(!laden.laden && laden.load === 0);
  }
});

test("the stronger someone is, the more their shoulders roll", () => {
  const roll = st => {
    const c = walker(st, false), out = [];
    c.manner = 0.3; c.follow([c.pos, [17, 10]], false);
    for (let k = 0; k < 150; k++) { c.update(1 / 30, world); if (k > 30) { const j = joints(c.anim.pose); out.push(j.shoulderL[0] - j.shoulderR[0]); for (const s of ["L", "R"]) assert.ok(j["ankle" + s][2] > ANKLE - 0.04); } }
    return Math.max(...out) - Math.min(...out);
  };
  const [weak, five, eight, ten] = [2, 5, 8, 10].map(roll);
  assert.ok(Math.abs(weak - five) < 0.02 && eight > five + 0.05 && ten > eight + 0.03, [weak, five, eight, ten].join(" "));
});

test("one of a group sets off and changes stance later than the next, but not when walking already, nor in turns", () => {
  const [a, b, c] = [0, 0.5, 1].map(lag => { const w = walker(5, false); w.follow([w.pos, [17, 10]], false, lag); return w; });
  const went = () => [a, b, c].map(w => w.pos[0] > 3.01), run = n => { for (let k = 0; k < n; k++) for (const w of [a, b, c]) w.update(1 / 60, world); };
  run(20); assert.deepEqual(went(), [true, false, false]);
  c.follow([c.pos, [16, 10]], false, 1);       // another click doesn't put it off
  run(24); assert.deepEqual(went(), [true, true, false]);
  run(30); assert.deepEqual(went(), [true, true, true]);
  const x = b.pos[0]; b.follow([b.pos, [17, 10]], false, 0.5); b.update(1 / 60, world); assert.ok(b.pos[0] > x);
  const d = walker(5, false); d.follow([d.pos, [17, 10]], false, 5); d.update(1 / 60, world, true); assert.ok(d.pos[0] > 3);
  const e = walker(5, false); e.setStance(1, 0.3); for (let k = 0; k < 12; k++) e.update(1 / 60, world); assert.equal(e.stance, 0); for (let k = 0; k < 30; k++) e.update(1 / 60, world); assert.ok(e.stance > 0.5);
});
