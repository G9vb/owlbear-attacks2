const namespace = "com.vadim.fx";
export const CHANNEL = Object.freeze({
  command: namespace + "/command-v11",
  play: namespace + "/play-v11",
  result: namespace + "/result-v11",
  audio: namespace + "/audio-v11",
});

const define = (label, family, length, release, hit, options = {}) =>
  Object.freeze({ label, family, length, release, hit, mode: "target", damage: true, ...options });

export const ATTACKS = Object.freeze({
  sword: define("Меч", "blade", 1580, 485, 710, { melee: true }),
  mace: define("Булава", "crush", 1880, 625, 920, { melee: true }),
  bow: define("Лук", "arrow", 1580, 635, 1095, { projectile: true }),
  fire: define("Огненный болт", "fire", 2240, 615, 1135, { projectile: true }),
  hadar: define("Руки Хадара", "void", 2920, 680, 1250, { mode: "area" }),
  charm: define("Очарование", "veil", 2160, 450, 1030, { damage: false, projectile: true }),
  whisper: define("Диссонирующий шёпот", "whisper", 1750, 420, 920, { projectile: true }),
  mark: define("Метка охотника", "mark", 3500, 435, 930, { damage: false }),
  heal: define("Лечение", "heal", 2140, 475, 930, { mode: "either", damage: false }),
  guide: define("Направляющий снаряд", "guide", 1950, 555, 1000, { projectile: true }),
  bless: define("Благословение", "bless", 2450, 440, 935, { mode: "multi", damage: false }),
  wind: define("Дыхание", "wind", 1680, 395, 770, { mode: "self", damage: false }),
  surge: define("Всплеск действий", "surge", 1880, 460, 780, { mode: "self", damage: false }),
  orb_acid: define("Сфера кислоты", "acid", 2190, 565, 1050, { projectile: true }),
  orb_cold: define("Сфера холода", "ice", 2290, 585, 1080, { projectile: true }),
  orb_fire: define("Сфера огня", "fireball", 2430, 670, 1200, { projectile: true }),
  orb_lightning: define("Сфера молнии", "lightning", 1820, 660, 790, { projectile: true }),
  orb_poison: define("Сфера яда", "poison", 2640, 665, 1240, { projectile: true }),
  orb_thunder: define("Сфера грома", "thunder", 1950, 650, 955, { projectile: true }),
  monster_goblin: define("Гоблин", "goblin", 2330, 780, 1230, { group: "physical", melee: true }),
  monster_zombie: define("Зомби", "zombie", 3100, 1240, 1690, { group: "physical", melee: true }),
  monster_ember: define("Огненное дыхание", "breath", 2370, 710, 1040, { group: "magic", projectile: true }),
  monster_hex: define("Проклятие тени", "hex", 2570, 665, 1190, { group: "magic", projectile: true }),
});

export const HEROES = Object.freeze({
  "Валентин": ["sword", "surge", "wind"],
  "Мердок": ["fire", "hadar", "charm", "orb", "whisper"],
  "Элария": ["bow", "mark", "heal"],
  "Люциан": ["heal", "guide", "mace", "bless"],
});
export const ELEMENTS = Object.keys(ATTACKS).filter(id => id.startsWith("orb_"));
export const POWER = Object.freeze({
  normal: { label: "Обычный", size: 1, force: 1, stop: 26, push: .82, shake: 1.35 },
  heavy: { label: "Сильный", size: 1.13, force: 1.24, stop: 57, push: 1.13, shake: 2.5 },
  crit: { label: "Крит", size: 1.30, force: 1.46, stop: 88, push: 1.42, shake: 4 },
});
export const MAX_TARGETS = 12;
export const SIMULTANEOUS = 4;
export const LEAD_MS = 300;

export const isToken = item => item?.type === "IMAGE" && (item.layer === "CHARACTER" || item.layer === "MOUNT");
export const canSee = (item, gm) => isToken(item) && (gm || item.visible !== false);
export const tokenName = item => item?.text?.plainText?.trim() || item?.name?.trim() || "Без имени";
export const isSelf = attack => attack.mode === "self" || attack.mode === "area";
export const allowsSelf = attack => attack.mode !== "target";
export const getAttack = id => Object.hasOwn(ATTACKS, id) ? ATTACKS[id] : undefined;
export const isId = id => typeof id === "string" && id.length > 0 && id.length <= 128;
export const isPower = id => typeof id === "string" && Object.hasOwn(POWER, id);
export const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
export const phase = (t, from, to) => clamp((t - from) / Math.max(1, to - from));
export const smooth = t => t * t * (3 - 2 * t);
export const easeOut = t => 1 - (1 - t) ** 3;
const lerp = (a, b, t) => a + (b - a) * t;
export const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

export function getPreference(key, fallback) {
  try {
    return localStorage.getItem("vadim-" + key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function setPreference(key, value) {
  try {
    localStorage.setItem("vadim-" + key, value);
  } catch {
    // Storage can be unavailable inside an embedded private browsing session.
  }
}

export function parseCommand(data) {
  if (!data || !isId(data.request) || !isId(data.from) || !getAttack(data.kind)) return null;
  const power = data.power ?? "normal";
  if (!isPower(power) || (data.to != null && !isId(data.to))) return null;
  return { request: data.request, kind: data.kind, from: data.from, to: data.to ?? null, power };
}

export function parsePlayback(data, now = Date.now()) {
  const attack = data && getAttack(data.kind);
  if (!attack || data.v !== 11 || !isId(data.id) || !isId(data.from) || !isId(data.to) || !isPower(data.power)) return null;
  if (!Number.isFinite(data.at) || data.at > now + 1500 || data.at < now - attack.length - POWER[data.power].stop) return null;
  const { targets, to, from } = data;
  if (!Array.isArray(targets) || targets.length > MAX_TARGETS || !targets.every(isId)) return null;
  if (new Set(targets).size !== targets.length) return null;
  if (isSelf(attack) ? to !== from : !allowsSelf(attack) && to === from) return null;
  if (attack.mode === "multi") {
    if (!targets.includes(to) || targets.length > 3) return null;
  } else if (attack.mode === "area") {
    if (targets.includes(from)) return null;
  } else if (targets.length !== 1 || targets[0] !== to) {
    return null;
  }
  return { id: data.id, kind: data.kind, from, to, targets, power: data.power, at: data.at, movement: data.movement !== false };
}

export function seedOf(id) {
  let state = 2166136261;
  for (let i = 0; i < id.length; i++) state = Math.imul(state ^ id.charCodeAt(i), 16777619);
  return (state >>> 0) / 4294967296;
}

export function onAxis(p, axis, along, side = 0) {
  return { x: p.x + axis.x * along - axis.y * side, y: p.y + axis.y * along + axis.x * side };
}

export function direction(a, b) {
  const d = distance(a, b);
  return d > .01 ? { x: (b.x - a.x) / d, y: (b.y - a.y) / d } : { x: 1, y: 0 };
}

export function tokenSize(bounds, dpi) {
  return clamp(Math.sqrt(Math.max(1, bounds.width * bounds.height)), dpi * .35, dpi * 5);
}

function radius(bounds, axis) {
  return Math.min(bounds.width * .5 / Math.max(.01, Math.abs(axis.x)), bounds.height * .5 / Math.max(.01, Math.abs(axis.y)));
}

export function makeFrame(attack, source, target, dpi, angle = 0) {
  const a = source.center;
  const b = target.center;
  const span = distance(a, b);
  const view = span < .01 ? { x: Math.cos(angle), y: Math.sin(angle) } : direction(a, b);
  const sourceSize = tokenSize(source, dpi);
  const targetSize = tokenSize(target, dpi);
  const between = Math.min(span * .38, radius(target, view) * .74, targetSize * .61);
  const contact = attack.damage ? onAxis(b, view, -between) : b;
  const reach = Math.max(0, span - radius(target, view) * .79 - radius(source, view) * .78);
  return { a, b, view, contact, reach, span, sourceSize, targetSize, dpi };
}

export const stopTime = (attack, level) => attack.damage ? level.stop : 0;
export const realCueTime = (t, attack, level) => t > attack.hit ? t + stopTime(attack, level) : t;
export const poseTime = (ms, attack, level) => ms < attack.hit ? ms : Math.max(attack.hit, ms - stopTime(attack, level));

function keyPose(frames, t) {
  const next = frames.findIndex(frame => frame[0] >= t);
  if (next === 0) return frames[0].slice(1);
  if (next < 0) return frames[frames.length - 1].slice(1);
  const [a, forward, side, roll] = frames[next - 1];
  const [b, forward2, side2, roll2] = frames[next];
  const p = smooth(phase(t, a, b));
  return [lerp(forward, forward2, p), lerp(side, side2, p), lerp(roll, roll2, p)];
}

export function makeMotion(attack, frame, level) {
  const { hit, release, length, family } = attack;
  const { a, view, reach, sourceSize: s } = frame;
  const recoilTime = Math.min(830, length - hit);
  const travel = phase(reach, s * .04, s * .6);
  let keys;
  switch (family) {
    case "blade":
      keys = [[0, 0, 0, 0], [330, -.21*s, -.12*s, -12], [release, reach*.19, -.07*s, -17],
        [hit, reach, .04*s, 12], [hit+145, reach*.96, .10*s, 9], [length-130, 0, 0, 0]];
      break;
    case "crush":
      keys = [[0, 0, 0, 0], [390, -.25*s, .06*s, -7], [release, reach*.26, -.06*s, -22],
        [hit-108, reach*.68, -.05*s, -14], [hit, reach, .05*s, 15], [hit+180, reach*.93, .04*s, 7], [length-160, 0, 0, 0]];
      break;
    case "goblin":
      keys = [[0, 0, 0, 0], [145, -.15*s, -.06*s, -8], [350, reach*.28, .14*s*travel, 9],
        [555, reach*.58, -.16*s*travel, -10], [release-35, reach*.70, .23*s*travel, 21],
        [release+115, reach*.69, .13*s*travel, -17], [hit-95, reach*.92, -.05*s*travel, -14],
        [hit, reach, 0, 14], [hit+240, reach*.83, .12*s*travel, 9], [length-150, 0, 0, 0]];
      break;
    case "zombie":
      keys = [[0, 0, 0, 0], [320, reach*.10, -.11*s*travel, -7], [535, reach*.16, -.12*s*travel, -9],
        [865, reach*.38, .12*s*travel, 8], [release-120, reach*.50, .10*s*travel, 5],
        [release+130, reach*.59, -.12*s*travel, -11], [hit-135, reach*.69, -.13*s*travel, -15],
        [hit, reach, .05*s, 19], [hit+290, reach*.96, .02*s, 9], [length-210, 0, 0, 0]];
      break;
    case "arrow":
      keys = [[0, 0, 0, 0], [release-75, -.19*s, -.04*s, -8], [release+84, .04*s, -.01*s, 4], [hit+90, 0, 0, 0]];
      break;
    default:
      keys = [[0, 0, 0, 0], [release-70, -.14*s, .035*s, -6], [release+115, .16*s, 0, 8], [hit+180, 0, 0, 0]];
  }
  const sign = view.x < 0 ? -1 : 1;
  const actor = ms => {
    const t = poseTime(ms, attack, level);
    const [forward, side, roll] = keyPose(keys, t);
    const sprint = smooth(phase(t, 140, 230)) * (1 - smooth(phase(t, 720, 845))) * travel;
    const step = family === "goblin" ? .058 * sprint * Math.abs(Math.sin(t / 60)) : 0;
    const stumble = family === "goblin" ? .06 * Math.sin(Math.PI * phase(t, 628, 915)) : 0;
    const drag = family === "zombie" ? .027 * travel * Math.sin(t / 115) * Math.sin(Math.PI * phase(t, 200, hit)) : 0;
    return { center: onAxis(a, view, forward, side), tilt: roll * sign, scale: 1 + step - stumble + drag };
  };
  const victim = (ms, bearing, size) => {
    const t = poseTime(ms, attack, level) - hit;
    if (!attack.damage || t <= 0 || t >= recoilTime) return { push: 0, tilt: 0, scale: 1 };
    const p = phase(t, 0, recoilTime);
    const decay = (1 - p) ** 2;
    const weight = Math.min(1.25, Math.sqrt(s / size));
    const jolt = Math.sin(Math.PI * Math.min(1, t / 310)) + .26 * Math.sin(t / 63);
    return {
      push: size * .37 * weight * level.push * jolt * decay,
      tilt: 15 * level.push * weight * jolt * decay * (bearing.x < 0 ? -1 : 1),
      scale: 1 - .059 * level.push * Math.sin(Math.PI * phase(t, 0, 250)),
    };
  };
  return { actor, victim };
}

export function muzzle(frame, attack, motion, ms) {
  const { sourceSize: s, view, span } = frame;
  const side = attack.family === "arrow" ? -.085 : -.26;
  return onAxis(motion.actor(Math.min(ms, attack.release)).center, view, Math.min(span * .23, s * .32), s * side);
}

export function flight(frame, attack, motion, ms) {
  const { sourceSize: s, view, contact } = frame;
  const start = muzzle(frame, attack, motion, attack.release);
  const p = phase(ms, attack.release, attack.hit);
  const t = attack.family === "arrow" ? p * (.94 + .06 * p) : p ** 1.23;
  const arc = Math.min(s * .46, distance(start, contact) * .17);
  const offset = attack.family === "arrow" ? -4 * arc * p * (1 - p) :
    Math.sin(Math.PI * p) * (attack.family === "guide" ? -arc : arc * .31);
  const center = onAxis({ x: lerp(start.x, contact.x, t), y: lerp(start.y, contact.y, t) }, view, 0, offset);
  const tangent = onAxis(contact, view, 0, attack.family === "arrow" ? 4 * arc * (2 * p - 1) : 0);
  return { center, view: direction(start, tangent), progress: p };
}
