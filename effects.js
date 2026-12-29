import {
  POWER, direction, distance, flight, isSelf, makeFrame, makeMotion, muzzle,
  onAxis, phase, seedOf, stopTime, tokenSize,
} from "./combat.js";
import { CAMERA, SHADERS } from "./shaders.js";

const FLAVOR = {
  blade: 1, crush: 2, arrow: 3, fire: 4, fireball: 5, acid: 6, ice: 7,
  lightning: 8, poison: 9, thunder: 10, guide: 11, veil: 12, whisper: 13,
  mark: 14, heal: 15, bless: 16, surge: 17, wind: 18, void: 19,
  goblin: 20, zombie: 21, breath: 22, hex: 23,
};

function uniform(name, value) {
  return { name, value };
}

function track(shader, from, to, flavor, salt, at, layer = "ATTACHMENT") {
  return {
    shader: SHADERS[shader], from, to, layer,
    frame(ms) {
      const state = at(ms);
      const { center, axis, width, height, scale, strength, progress, opacity = 1 } = state;
      return {
        position: { x: center.x - width / 2, y: center.y - height / 2 },
        width, height,
        uniforms: [
          uniform("extent", { x: width, y: height }), uniform("axis", axis),
          uniform("scale", scale), uniform("elapsed", Math.max(0, ms - from) / 1000),
          uniform("strength", strength), uniform("salt", salt),
          uniform("flavor", flavor), uniform("progress", progress), uniform("opacity", opacity),
        ],
      };
    },
  };
}

function point(center, axis, scale, strength, progress, margin = 2.15) {
  return { center, axis, scale, width: scale * margin, height: scale * margin, strength, progress };
}

function line(a, b, scale, progress) {
  const axis = direction(a, b);
  const span = Math.max(scale * .2, distance(a, b));
  return {
    center: onAxis(a, axis, span * .5), axis, scale, progress, strength: span / 2,
    width: Math.abs(axis.x) * span * 1.1 + Math.abs(axis.y) * scale * 2.1 + 4,
    height: Math.abs(axis.y) * span * 1.1 + Math.abs(axis.x) * scale * 2.1 + 4,
  };
}

const CONTACT_SCALE = {
  blade: .70, crush: .91, arrow: .51, fire: .83, fireball: 1.05, acid: .87,
  ice: .84, lightning: .83, poison: .89, thunder: 1.02, guide: .70,
  veil: .72, whisper: .64, mark: .76, heal: .82, bless: .86, surge: .84,
  wind: .96, void: .62, goblin: .61, zombie: .74, breath: .92, hex: .84,
};

export function planEffects(event, attack, source, target, victims, dpi) {
  const salt = seedOf(event.id);
  const level = POWER[event.power];
  const frame = makeFrame(attack, source.bounds, target.bounds, dpi, source.item.rotation * Math.PI / 180 || 0);
  const motion = makeMotion(attack, frame, level);
  if (event.movement === false) motion.actor = () => ({ center: frame.a, tilt: 0, scale: 1 });
  const { sourceSize: s, targetSize, view, a, b, contact } = frame;
  const { hit, release, length, family } = attack;
  const stretch = stopTime(attack, level);
  const end = length + stretch;
  const flavor = FLAVOR[family];
  const size = Math.min(s, dpi * 2.6);
  const tracks = [];
  const add = (shader, from, to, at, layer) => tracks.push(track(shader, from, to, flavor, salt, at, layer));

  if (attack.mode === "area") {
    add("area", 0, end, ms => point(a, view, dpi * 2.05, level.force, phase(ms, 0, end), 3.05), "DRAWING");
  } else if (isSelf(attack)) {
    add("area", 0, hit + 470, ms => point(a, view, size * .99, level.force, phase(ms, 0, hit + 470), 2.92), "DRAWING");
  } else {
    const prepEnd = attack.melee ? hit : release + 45;
    add("source", 0, prepEnd, ms => {
      const actor = motion.actor(ms).center;
      const pos = attack.melee ? onAxis(actor, view, .16 * s) : muzzle(frame, attack, motion, ms);
      return point(pos, view, size * (family === "arrow" ? .91 : .64), level.force, phase(ms, 0, prepEnd), 2.94);
    });
  }

  if (family === "goblin") {
    const scuff = onAxis(motion.actor(release - 35).center, view, -.21 * s, .13 * s);
    add("source", 555, 985, ms => point(scuff, view, size * .42, level.force, phase(ms, 555, 985), 2.65), "DRAWING");
  }
  if (attack.projectile) {
    if (["lightning", "breath", "whisper", "hex"].includes(family)) {
      const beamEnd = hit + (family === "breath" ? 260 : 135);
      add("beam", release, beamEnd, ms => ({
        ...line(muzzle(frame, attack, motion, release), contact, size * (family === "breath" ? .92 : .62), phase(ms, release, hit)),
        opacity: 1 - phase(ms, hit + 38, beamEnd),
      }));
    } else {
      const sizeMultiplier = family === "arrow" ? .62 : family === "fireball" ? .77 : .59;
      add("projectile", release, hit, ms => {
        const pose = flight(frame, attack, motion, ms);
        return point(pose.center, pose.view, size * sizeMultiplier * level.size, level.force, pose.progress, 3.15);
      });
    }
  }
  if (family === "mark" || family === "bless") {
    for (const victim of victims) {
      const small = Math.min(tokenSize(victim.bounds, dpi), dpi * 2.6);
      add("area", release, hit + 110, ms =>
        point(victim.bounds.center, view, small * .84, level.force, phase(ms, release, hit + 110), 2.92));
    }
  }

  const receivers = attack.mode === "area" || attack.mode === "multi" ? victims : [target];
  for (const victim of receivers) {
    const center = victim.bounds.center;
    const axis = attack.mode === "area" ? direction(a, center) : view;
    const pos = attack.mode === "area" || attack.mode === "multi" ? center : contact;
    const unit = victim === target ? targetSize : tokenSize(victim.bounds, dpi);
    const effectSize = Math.min(unit, dpi * 2.65) * CONTACT_SCALE[family] * level.size;
    const burstEnd = attack.melee || family === "arrow" || family === "lightning" ?
      Math.min(end, hit + 850 + stretch) : end;
    add("contact", hit, burstEnd, ms =>
      point(pos, axis, effectSize, level.force, phase(ms, hit, burstEnd), 3.65));
  }
  if (attack.mode === "area" && !victims.length) {
    add("contact", hit, end, ms => point(b, view, size * .78, level.force, phase(ms, hit, end), 3.1));
  }
  return { tracks, frame, motion, end };
}

export function cameraTrack(event, attack, axis, shake, flash) {
  const level = POWER[event.power];
  if (!attack.damage || (!shake && (!flash || event.power === "normal"))) return null;
  const from = attack.hit;
  return {
    from,
    to: from + 265,
    shader: CAMERA,
    layer: "POST_PROCESS",
    viewport: true,
    frame: ms => ({
      uniforms: [
        uniform("axis", axis), uniform("elapsed", (ms - from) / 1000),
        uniform("offset", shake ? level.shake : 0),
        uniform("flash", flash && event.power !== "normal" ? .72 : 0),
      ],
    }),
  };
}
