import { strict as assert } from "node:assert";
import { readdirSync } from "node:fs";
import test from "node:test";
import {
  ATTACKS, flight, isSelf, makeFrame, makeMotion, parseCommand, parsePlayback,
  POWER, poseTime, realCueTime, seedOf,
} from "../combat.js";
import { cameraTrack, planEffects } from "../effects.js";
import { scoreOf } from "../sound.js";

function token(id, x, y, width, height = width) {
  return {
    item: { id, rotation: 0, visible: true },
    bounds: { center: { x, y }, width, height },
  };
}

const source = token("caster", 100, 250, 109, 155);
const target = token("target", 610, 410, 221, 189);
const now = 123456;
const request = { request: "request", kind: "sword", from: "caster", to: "target", power: "crit" };
const packet = { ...request, v: 11, id: "attack-12", at: now + 300, targets: ["target"], movement: true };

test("blocks corrupt, stale, unsupported and duplicate target lists", () => {
  assert.ok(parseCommand(request));
  for (const change of [{ from: null }, { kind: "orb" }, { to: [] }, { power: "constructor" }]) {
    assert.equal(parseCommand({ ...request, ...change }), null);
  }
  assert.ok(parsePlayback(packet, now));
  for (const change of [
    { v: 10 }, { at: now - 6000 }, { at: now + 9000 }, { to: "caster", targets: ["caster"] },
    { kind: "surge" }, { kind: "bless", targets: [] }, { kind: "hadar", to: "caster", targets: ["caster"] },
    { kind: "bless", targets: ["target", "target"] },
  ]) assert.equal(parsePlayback({ ...packet, ...change }, now), null);
  assert.ok(parsePlayback({ ...packet, kind: "heal", to: "caster", targets: ["caster"] }, now));
  assert.ok(parsePlayback({ ...packet, kind: "hadar", to: "caster", targets: [] }, now));
  assert.ok(parsePlayback({ ...packet, kind: "bless", targets: ["target", "caster", "ally"] }, now));
});

test("contact, audio and actor recover on the same timeline", () => {
  const attack = ATTACKS.sword;
  const level = POWER.crit;
  const frame = makeFrame(attack, source.bounds, target.bounds, 150);
  const motion = makeMotion(attack, frame, level);
  assert.deepEqual(motion.actor(0).center, frame.a);
  assert.deepEqual(motion.actor(attack.hit + level.stop).center, motion.actor(attack.hit).center);
  assert.deepEqual(motion.actor(attack.length + level.stop).center, frame.a);
  assert.equal(poseTime(attack.hit + level.stop + 10, attack, level), attack.hit + 10);
  assert.equal(realCueTime(attack.hit, attack, level), attack.hit);
  assert.equal(realCueTime(attack.hit + 10, attack, level), attack.hit + 10 + level.stop);
  assert.equal(scoreOf("sword", "crit").find(cue => cue.impact).time, attack.hit);
  assert.equal(cameraTrack(packet, attack, frame.view, true, true).from, attack.hit);
  assert.equal(cameraTrack(packet, attack, frame.view, false, false), null);
});

test("projectile approaches the target surface with separate token scales", () => {
  const attack = ATTACKS.bow;
  for (const near of [target, token("adjacent", 110, 249, 60)]) {
    const frame = makeFrame(attack, source.bounds, near.bounds, 140);
    const motion = makeMotion(attack, frame, POWER.normal);
    const first = flight(frame, attack, motion, attack.release);
    const last = flight(frame, attack, motion, attack.hit);
    assert.equal(first.progress, 0);
    assert.equal(last.progress, 1);
    assert.ok(Math.hypot(last.center.x - frame.contact.x, last.center.y - frame.contact.y) < .000001);
    assert.ok(Number.isFinite(last.view.x) && Number.isFinite(last.view.y));
    if (near === target) assert.ok(frame.sourceSize < frame.targetSize);
  }
});

test("all presets have valid timeline windows, shader uniforms and bundled audio", () => {
  const samples = new Set(readdirSync(new URL("../audio/", import.meta.url)));
  for (const [kind, attack] of Object.entries(ATTACKS)) {
    const recipient = isSelf(attack) ? source : target;
    const victims = attack.mode === "area" ? [target] : [recipient];
    const plan = planEffects({ ...packet, kind }, attack, source, recipient, victims, 150);
    assert.ok(plan.tracks.length >= 2, kind);
    for (const track of plan.tracks) {
      assert.ok(track.from >= 0 && track.to > track.from && track.to <= plan.end, kind);
      for (const t of [track.from, (track.from + track.to) / 2, track.to]) {
        const state = track.frame(t);
        assert.ok(state.width > 0 && state.height > 0, kind);
        assert.ok(state.uniforms.every(({ value }) => typeof value === "number" ? Number.isFinite(value) :
          Object.values(value).every(Number.isFinite)), kind);
      }
    }
    const cues = scoreOf(kind, "crit");
    assert.ok(cues.some(cue => cue.time === attack.hit), kind);
    for (const cue of cues) {
      assert.ok(cue.time >= 0 && cue.time <= plan.end, kind);
      if (cue.sample) assert.ok(samples.has(cue.sample[0]), cue.sample[0]);
    }
  }
  assert.equal(seedOf(packet.id), seedOf(packet.id));
  assert.notEqual(seedOf(packet.id), seedOf("another"));
});

test("movement fallback keeps the effect anchored to a stationary token", () => {
  const plan = planEffects({ ...packet, movement: false }, ATTACKS.sword, source, target, [target], 150);
  assert.deepEqual(plan.motion.actor(ATTACKS.sword.hit).center, source.bounds.center);
});
