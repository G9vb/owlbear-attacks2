import { HIT, RELEASE } from "./catalog.js?v=11.2.2";

export const GRAPPLE = "com.vadim.fx/toad-grapple";
export const PULL_START = 810;
export const PULL_END = 1540;
const RETRACT = 1630;

const progress = (time, start, end) => Math.min(1, Math.max(0, (time - start) / (end - start)));
const ease = x => x * x * (3 - 2 * x);
const lerp = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
const add = (point, vector, f = 1) => ({ x: point.x + vector.x * f, y: point.y + vector.y * f });
const dot = (a, b) => a.x * b.x + a.y * b.y;

export function planTongue(caster, target, dpi) {
  const dx = target.center.x - caster.center.x;
  const dy = target.center.y - caster.center.y;
  const distance = Math.hypot(dx, dy);
  const direction = distance > .01 ? { x: dx / distance, y: dy / distance } : { x: 1, y: 0 };
  const half = { x: target.width / 2, y: target.height / 2 };
  // The projected separating distance of the two rectangles prevents overlap with the toad.
  const minGap = Math.min(
    (caster.width / 2 + half.x) / Math.abs(direction.x),
    (caster.height / 2 + half.y) / Math.abs(direction.y),
  ) + dpi * .08;
  const travel = Math.max(0, Math.min(2 * dpi, distance - minGap));
  return { target: target.center, half, direction, travel,
    offset: { x: -direction.x * travel, y: -direction.y * travel } };
}

export function pullPosition(position, plan, ms) {
  return add(position, plan.offset, ease(progress(ms, PULL_START, PULL_END)));
}

export function tonguePaths(plan, origin, ms) {
  const hit = HIT.toadTongue;
  const center = pullPosition(plan.target, plan, ms);
  const { direction, half } = plan;
  const side = { x: -direction.y, y: direction.x };
  const border = Math.min(half.x / Math.abs(direction.x), half.y / Math.abs(direction.y));
  const near = add(center, direction, -Math.min(border * .86, Math.max(0, dot({
    x: center.x - origin.x, y: center.y - origin.y,
  }, direction)) * .72));
  const flight = progress(ms, RELEASE.toadTongue, hit);
  const retract = ease(progress(ms, RETRACT, 1930));
  const tip = lerp(origin, near, (1 - (1 - flight) ** 2) * (1 - retract));
  const length = Math.hypot(tip.x - origin.x, tip.y - origin.y);
  const slack = ms < hit ? Math.sin(Math.PI * flight) : 1 - ease(progress(ms, hit, PULL_START + 85));
  const bend = Math.min(border * .95, length * .24) * slack;
  const stem = [0, .25, .5, .75, 1].map(f => add(lerp(origin, tip, f), side,
    Math.sin(f * Math.PI) * Math.sin(f * 4.8 - flight * 3.9) * bend));

  const wrap = progress(ms, hit, PULL_START + 20);
  const peel = ease(progress(ms, RETRACT + 30, 1960));
  const angle = Math.atan2(-direction.y / half.y, -direction.x / half.x);
  const coil = Array.from({ length: 22 }, (_, i) => {
    const f = i / 21;
    const theta = angle + (wrap * f + peel * (1 - f)) * Math.PI * 2.26;
    const radius = .87 - f * .17;
    return { x: center.x + Math.cos(theta) * half.x * radius,
      y: center.y + Math.sin(theta) * half.y * radius };
  });
  return { stem, coil: [near, ...coil], coilOpacity: wrap * (1 - peel) ** 2 };
}

export const toadGrapple = item => item?.metadata?.[GRAPPLE];

export function sameTransform(item, reference) {
  return item && item.position.x === reference.position.x && item.position.y === reference.position.y &&
    item.rotation === reference.rotation && item.scale.x === reference.scale.x && item.scale.y === reference.scale.y &&
    item.attachedTo === reference.attachedTo;
}
