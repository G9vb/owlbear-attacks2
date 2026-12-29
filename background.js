import OBR, { buildImage, buildCurve } from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import { END, HIT, POWER, pref, RELEASE, urlFor } from "./catalog.js?v=11.3.0";
import { startRoom } from "./room.js?v=11.3.0";
import { pullPosition, tonguePaths } from "./toad.js?v=11.3.0";

// Стоп-кадр: время замирает в момент попадания.
const warp = (t, hit, stop) => !hit || t < hit ? t : Math.max(hit, t - stop);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const close = (a, b) => a && b && Math.hypot(b.x - a.x, b.y - a.y) < .15;
let shaking = false;
async function shake(strength, signal) {
  if (shaking || signal.aborted || pref("shake", "on") === "off") return;
  shaking = true;
  let home, last;
  try {
    home = await OBR.viewport.getPosition();
    // Больше кадров и амплитуда — удар ощущается сильнее на heavy/crit.
    const steps = strength >= 18 ? 10 : strength >= 9 ? 8 : 6;
    for (let i = 0; i < steps && !signal.aborted; i++) {
      if (last && !close(await OBR.viewport.getPosition(), last)) return;
      const k = strength * .78 * (1 - i / steps);
      const offset = {
        x: home.x + Math.cos(i * 2.6 + .4) * k,
        y: home.y + Math.sin(i * 1.85 + .2) * k * .58,
      };
      await OBR.viewport.setPosition(offset);
      last = offset;
      await wait(22);
    }
  } finally {
    shaking = false;
    if (!signal.aborted && last && close(await OBR.viewport.getPosition(), last)) await OBR.viewport.setPosition(home);
  }
}

const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => 1 - (1 - clamp(x)) ** 3;
const part = (ms, from, to) => clamp((ms - from) / (to - from));
const polar = (o, a, r) => ({ x: o.x + Math.cos(a) * r, y: o.y + Math.sin(a) * r });
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const item = (file, mime, w, h, offset) => buildImage(
  { url: urlFor(file).href, width: w, height: h, mime }, { dpi: 200, offset }
).scale({ x: 0, y: 0 }).layer("POINTER").locked(true).disableHit(true).disableAutoZIndex(true).zIndex(Date.now()).build();
const png = name => item(name + ".png", "image/png", 256, 256, { x: 128, y: 128 });
// Анимации JB2A: в ближней атакующий стоит в точке (200,300), в дальней полёт идёт от x=200 до x=1400.
const video = (name, w, h) => item(name + ".webm", "video/webm", w, h, { x: 200, y: h / 2 });
const curve = (color, tension = 0) => buildCurve().points([{ x: 0, y: 0 }, { x: 0, y: 0 }]).tension(tension).closed(false)
  .strokeColor(color).strokeWidth(5).strokeOpacity(1).fillOpacity(0).layer("POINTER").locked(true)
  .disableHit(true).disableAutoZIndex(true).build();

const impactMedia = {
  flame: [416, 700], radiant: [384, 830], steel: [320, 500], dust: [336, 700],
  venom: [384, 930], thunder: [384, 730], wet: [320, 600],
};
const warmMedia = ["slash.webm", "charge.webm", "dark.webm", "hadar.webm", "toad-jaw.webm",
  "flame-flight.webm", "radiant-flight.webm", "bow-drawn.png", "arrow-flight.png",
  ...Object.keys(impactMedia).map(name => "impact-" + name + ".webm")];

// Движение атакующего: [время, вперёд, вбок, наклон]. Всё в пикселях сцены.
function frames(kind, r, s) {
  const end = Math.min(END[kind], 4800), rel = RELEASE[kind] ?? 800;
  if (kind === "sword") {
    const h = HIT.sword; // отошёл, прыжок, прыжок, удар
    return [[0,0,0,0], [h*.2,-.6*s,0,-10], [h*.3,-.6*s,0,-6], [h*.5,.35*r,0,6], [h*.58,.35*r,0,0], [h*.76,.68*r,0,8],
      [h*.84,.68*r,0,-26], [h,r,0,30], [h+350,r*.95,0,10], [end,0,0,0]];
  }
  if (kind === "mace") {
    const h = HIT[kind], t = x => h * x;
    return [[0,0,0,0], [t(.16),-.7*s,0,-12], [t(.32),.35*r,.5*s,14], [t(.45),.3*r,-.5*s,-10], [t(.6),.65*r,.35*s,16],
      [t(.74),.45*r,-.15*s,-8], [t(.86),.4*r,0,-28], [h,r,0,30], [h+350,r*.95,0,12], [end,0,0,0]];
  }
  if (kind === "goblin") return [[0,0,0,0], [135,-.12*s,-.08*s,-7], [325,.25*r,.11*s,9],
    [545,.54*r,-.12*s,-10], [rel-28,.69*r,.19*s,20], [rel+103,.65*r,.1*s,-15],
    [HIT.goblin,r,0,18], [HIT.goblin+180,.9*r,.08*s,7], [end,0,0,0]];
  if (kind === "zombie") return [[0,0,0,0], [315,.1*r,-.09*s,-8], [540,.14*r,-.1*s,-10],
    [850,.34*r,.13*s,9], [rel-126,.52*r,.11*s,7], [rel+160,.58*r,-.1*s,-12],
    [HIT.zombie-116,.65*r,-.08*s,-15], [HIT.zombie,r,.01*s,18],
    [HIT.zombie+290,.94*r,.03*s,8], [end,0,0,0]];
  if (kind === "bow") return [[0,0,0,0], [240,-.06*s,0,-3], [rel-95,-.16*s,0,-6],
    [rel,-.16*s,0,-6], [rel+85,-.21*s,0,3], [HIT.bow+200,0,0,0], [end,0,0,0]];
  if (kind === "toadBite") return [[0,0,0,0], [250,-.14*s,0,-4], [520,-.22*s,0,-6], [650,0,0,0],
    [810,.63*r,0,6], [HIT.toadBite,r,0,0], [1030,.95*r,0,3], [1160,.69*r,0,-2], [end,0,0,0]];
  if (kind === "toadTongue") return [[0,0,0,0], [280,-.10*s,0,-3], [rel,-.03*s,0,2],
    [HIT.toadTongue,.075*s,0,1], [1040,-.07*s,0,-2], [1570,-.045*s,0,-1], [end,0,0,0]];
  // Заклинатели: медленный замах, плавный выпад, без прыжков по сторонам.
  if (["fire", "orb", "guide", "dragon", "hex"].includes(kind)) return [[0,0,0,0], [rel-150,-.35*s,0,-9], [rel+150,.3*s,0,10], [rel+600,.05*s,0,0], [end,0,0,0]];
  if (["hadar", "surge", "wind"].includes(kind)) {
    const t = rel > 1000 ? rel : 800;
    return [[0,0,0,0], [t,-.12*s,0,-7], [t+350,.2*s,0,9], [t+1100,0,0,0], [end,0,0,0]];
  }
  return [[0,0,0,0], [250,-.25*s,0,-10], [600,.45*s,0,14], [1000,.3*s,0,0], [end,0,0,0]];
}
function motion(kind, ms, dir, s, reach) {
  const list = frames(kind, reach, s);
  let n = list.findIndex(f => f[0] > ms);
  if (n < 0) n = list.length - 1;
  const p = list[Math.max(0, n - 1)], q = list[n];
  const x = part(ms, p[0], q[0] || 1), k = x * x * (3 - 2 * x), v = i => p[i] + (q[i] - p[i]) * k;
  const hit = HIT[kind] ?? 1e9, h = part(ms, hit, hit + 800), shock = ms < hit ? 0 : (1 - h) ** 2;
  const gentle = kind === "bow" || kind === "toadBite";
  const crouch = kind === "toadBite" || kind === "toadTongue" ?
    Math.sin(Math.PI * part(ms, 0, RELEASE[kind] + 70)) : 0;
  return {
    a: { shift: v(1), side: v(2), tilt: v(3), crouch,
      hop: ["sword", "goblin"].includes(kind) && ms < hit && q[1] !== p[1] ? Math.sin(Math.PI * x) : 0 },
    b: { shift: s * (gentle ? .18 : .7) * shock + (shock ? Math.sin(h * 45) * s * (gentle ? .018 : .08) * (1 - h) : 0),
      side: 0, tilt: (Math.cos(dir) >= 0 ? 1 : -1) * (gentle ? 8 : 32) * shock * Math.cos(h * 14) }
  };
}
const moved = (o, dir, m) => polar(polar(o, dir, m.shift), dir + Math.PI / 2, m.side);
const reachOf = (a, b, s, actorSize) => Math.max(0, Math.hypot(b.x - a.x, b.y - a.y) - s * .50 - actorSize * .40);

async function effect(kind, a, b, s, actorSize, dpi, around, element, power, startAt, signal, tonguePlan) {
  const level = POWER[power] ?? POWER.normal;
  const reach = reachOf(a, b, s, actorSize);
  const here = ms => moved(a, Math.atan2(b.y - a.y, b.x - a.x), motion(kind, ms, 0, actorSize, reach).a);
  const dir = Math.atan2(b.y - a.y, b.x - a.x), dist = Math.hypot(b.x - a.x, b.y - a.y);
  const place = (it, at, x, y = x, angle = 0) => {
    it.position = at; it.scale = { x: Math.max(.0001, x), y: Math.max(.0001, y) }; it.rotation = angle * 180 / Math.PI;
  };
  const sq = (size, width) => size * 200 / (width * dpi);
  const center = (name, w) => item(name + ".webm", "video/webm", w, w, { x: w / 2, y: w / 2 });
  const sprites = [];
  // Предмет живёт с from до to; update задаёт его положение.
  const sprite = (from, to, make, update, fixed = false) => sprites.push({ from, to, make, update, fixed });
  const hitSize = (size, normal, max) => Math.min(dpi * max * 1.15, size * normal * 1.3 * Math.sqrt(level.size));
  // Импакт с плавным появлением и затуханием по scale (не обрывается резко).
  const burst = (name, at, location, size, angle = dir) => {
    const [width, mediaDur] = impactMedia[name];
    const duration = Math.max(mediaDur, 900); // хвост дольше файла, scale гасит картинку
    sprite(at, at + duration, () => center("impact-" + name, width), (it, ms) => {
      const t = ms - at;
      const fadeIn = ease(Math.min(1, t / 80));
      const fadeOut = 1 - part(t, duration * .55, duration);
      const k = size * fadeIn * fadeOut;
      place(it, location, sq(Math.max(k, size * .02), width), undefined, angle);
    }, true);
  };
  const glint = (from, at, size = .73) => sprite(from, from + 320, () => png("glint"), (it, ms) => {
    const g = part(ms, from, from + 320);
    const k = Math.sin(Math.PI * g);
    place(it, at, sq(s * size * 1.2 * k, 256), undefined, g * 1.8);
  });
  // Слоёный импакт: основной + эхо + glint.
  const impact = (name, at, location, size, angle = dir) => {
    burst(name, at, location, size, angle);
    burst(name, at + 110, polar(location, angle + .35, size * .12), size * .55, angle + .4);
    glint(at + 10, location, 1.05);
  };
  const shockwave = (at, location, size, ring = "gold") => {
    if (power === "normal") return;
    const ringFrom = at + 10, ringTo = at + (power === "crit" ? 560 : 420);
    const file = ring === "thunder" ? "ring_thunder" : "ring_gold";
    sprite(ringFrom, ringTo, () => png(file), (it, ms) => {
      const p = part(ms, ringFrom, ringTo);
      const grow = size * (1.0 + 2.1 * ease(p)) * (power === "crit" ? 1.2 : 1);
      const fade = 1 - part(p, .55, 1);
      place(it, location, sq(grow * fade, 256), undefined, ms / 160);
    });
  };
  const projectile = (name, w, h, from, to, path, size, angle, stretch = 1) => {
    // +180 мс хвост: снаряд гаснет после попадания, не исчезает в ноль.
    sprite(from, to + 180, () => item(name + "-flight.webm", "video/webm", w, h, { x: .69 * w, y: h / 2 }),
      (it, ms) => {
        if (ms > to) {
          const fade = 1 - part(ms, to, to + 180);
          place(it, path(to), sq(size * stretch * fade, w), sq(size * fade, w), angle);
          return;
        }
        const p = part(ms, from, to);
        const pulse = 1 + .18 * Math.sin(Math.PI * p);
        place(it, path(ms), sq(size * stretch * pulse, w), sq(size * pulse, w), angle);
      });
  };
  const trail = (from, to, path, color, width = 1) => {
    sprite(from, to + 200, () => curve(color, .45), (it, ms) => {
      const t0 = Math.max(from, ms - 150);
      const t1 = Math.max(from, ms - 75);
      const t2 = Math.min(Math.max(from, ms), to);
      it.points = [path(t0), path(t1), path(t2)];
      it.style.strokeWidth = Math.max(1.4, dpi * .016 * width);
      it.style.strokeOpacity = .65 * (1 - part(ms, to, to + 200));
    });
  };
  // Кровь: всегда крупная, веер капель, долгое затухание. Не зависит от power для видимости.
  const spray = at => {
    const hitAt = HIT[kind] ?? 0;
    const count = power === "crit" ? 7 : power === "heavy" ? 6 : 5;
    for (let i = 0; i < count; i++) {
      const ang = dir + (i - (count - 1) / 2) * .48 + (i % 2 ? .12 : -.08);
      const delay = i * 32;
      const life = 1600;
      sprite(hitAt + delay, hitAt + delay + life, () => png("blood"), (it, ms) => {
        const t = ms - hitAt - delay;
        const base = Math.min(dpi * 2.8, s * 2.6) * (power === "crit" ? 1.3 : power === "heavy" ? 1.15 : 1);
        const grow = ease(Math.min(1, t / 70));
        const fade = 1 - part(t, life * .4, life);
        const size = Math.max(base * grow * fade, dpi * .45 * fade);
        const distOut = s * (0.12 + 0.7 * ease(Math.min(1, t / 380)));
        place(it, polar(at, ang, distOut), sq(size, 256), undefined, ang + t / 350);
      });
    }
  };
  if (kind === "sword") {
    sprite(0, 2500, () => video("slash", 800, 600), (it, ms) => {
      const fade = 1 - part(ms, 2200, 2500);
      place(it, here(ms), actorSize / dpi * 1.25 * Math.max(fade, .02), undefined, dir);
    });
    glint(1420, polar(here(1420), dir - 1.4, actorSize));
    const land = polar(b, dir + Math.PI, s * .29);
    impact("steel", HIT.sword, land, hitSize(s, 2.6, 3.5));
    shockwave(HIT.sword, land, hitSize(s, 2.2, 3.0));
    spray(b);
  } else if (kind === "bow") {
    const rel = RELEASE.bow, hit = HIT.bow;
    const bowAt = ms => polar(here(ms), dir, Math.min(actorSize * .46, dist * .29));
    const draw = ms => ease(part(ms, 230, rel - 30)) * (1 - ease(part(ms, rel, rel + 65)));
    const bowScale = ms => actorSize / 320 * (.97 - .065 * draw(ms));
    const limbs = (ms, sign) => polar(polar(bowAt(ms), dir, -53 * bowScale(ms)), dir + sign * Math.PI / 2, 138 * bowScale(ms));
    const nock = ms => polar(bowAt(ms), dir, -53 * bowScale(ms) - actorSize * (.017 + .29 * draw(ms)));
    const arrowSize = Math.min(actorSize * .66, dist * .52 + actorSize * .13);
    const loaded = ms => polar(nock(ms), dir, arrowSize * .91);
    const launch = loaded(rel);
    const land = polar(b, dir + Math.PI, Math.min(dist * .19, s * .28));
    const arc = Math.min(actorSize * .23, dist * .075);
    const arrowAt = ms => {
      if (ms < rel) return loaded(ms);
      if (ms > hit) return polar(land, dir, motion(kind, ms, dir, s, reach).b.shift * level.push);
      const p = part(ms, rel, hit);
      const point = mix(launch, land, p);
      point.y -= 4 * arc * p * (1 - p);
      return point;
    };
    const arrowAngle = ms => {
      if (ms < rel) return dir;
      const p = part(ms, rel, hit);
      return Math.atan2(land.y - launch.y - 4 * arc * (1 - 2 * p), land.x - launch.x);
    };
    sprite(70, rel + 235, () => item("bow-drawn.png", "image/png", 200, 320, { x: 114, y: 160 }), (it, ms) => {
      const k = Math.max(.03, ease(part(ms, 70, 230)) * (1 - part(ms, rel + 145, rel + 235)));
      place(it, bowAt(ms), bowScale(ms) * 200 / dpi * k, undefined, dir);
    });
    sprite(190, rel + 150, () => curve("#dcc6a0"), (it, ms) => {
      it.points = [limbs(ms, -1), nock(ms), limbs(ms, 1)];
      it.style.strokeWidth = Math.max(1.1, actorSize * .014);
      it.style.strokeOpacity = .87 * (1 - part(ms, rel + 75, rel + 150));
    });
    sprite(190, hit + 320, () => item("arrow-flight.png", "image/png", 320, 80, { x: 311, y: 40 }), (it, ms) => {
      const size = arrowSize * ease(part(ms, 190, 265)) * (1 - part(ms, hit + 40, hit + 320));
      place(it, arrowAt(ms), sq(Math.max(size, arrowSize * .02), 320), undefined, arrowAngle(ms));
    });
    sprite(rel + 22, hit + 80, () => curve("#e8dbc8"), (it, ms) => {
      it.style.strokeWidth = Math.max(1.4, dpi * .016);
      it.style.strokeOpacity = .55 * (1 - part(ms, hit, hit + 80));
      it.points = [arrowAt(Math.max(rel, ms - 70)), arrowAt(Math.max(rel, ms - 35)), arrowAt(Math.min(ms, hit))];
    });
    impact("steel", hit, land, hitSize(s, 2.1, 2.9));
    shockwave(hit, land, hitSize(s, 1.7, 2.4));
    spray(land);
  } else if (kind === "fire") {
    const rel = RELEASE.fire, hit = HIT.fire;
    const hand = ms => polar(here(ms), dir - .85, actorSize * .64);
    const launch = hand(rel), land = polar(b, dir + Math.PI, Math.min(s * .19, dist * .12));
    const aim = Math.atan2(land.y - launch.y, land.x - launch.x);
    const path = ms => mix(launch, land, part(ms, rel, hit) ** 1.25);
    sprite(0, rel, () => center("charge", 800), (it, ms) => {
      const size = actorSize * (.38 + .82 * ease(part(ms, 0, rel - 150))) * (1 + .05 * Math.sin(ms / 70));
      place(it, hand(ms), sq(size, 800), undefined, ms / 250);
    });
    trail(rel, hit, path, "#ff6a2a", 1.6);
    trail(rel, hit, path, "#ffd27a", .7);
    projectile("flame", 448, 224, rel, hit, path, Math.min(dpi * 4.4, actorSize * 3.5), aim, 1.4);
    impact("flame", hit, land, hitSize(s, 3.6, 4.8), aim);
    shockwave(hit, land, hitSize(s, 2.8, 3.8), "thunder");
  } else if (kind === "hadar") {
    const under = (name, w) => () => { const it = center(name, w); it.layer = "DRAWING"; return it; };
    const diameter = Math.min(dpi * 8.2, Math.max(dpi * 7.0, actorSize * 7.1));
    sprite(0, END.hadar - 150, under("dark", 600), (it, ms) => {
      const size = diameter * (.18 + .72 * ease(ms / 2600)) * (1 - part(ms, 5300, 6000));
      place(it, a, sq(size, 600), undefined, ms / 1500);
    });
    sprite(2700, END.hadar, under("hadar", 500), (it, ms) =>
      place(it, a, sq(diameter * (.31 + .69 * ease(part(ms, 2700, HIT.hadar))) *
        (1 - part(ms, END.hadar - 900, END.hadar) ** 2), 500), undefined, -part(ms, END.hadar - 900, END.hadar)));
    shockwave(HIT.hadar, a, diameter * .55, "thunder");
    around.forEach(spray);
  } else if (kind === "orb") {
    const rel = RELEASE.orb, hit = HIT.orb, hand = polar(here(rel), dir - .95, actorSize * .68);
    const land = polar(b, dir + Math.PI, Math.min(s * .16, dist * .11));
    const aim = Math.atan2(land.y - hand.y, land.x - hand.x);
    const at = ms => ms < rel ? hand : mix(hand, land, part(ms, rel, hit));
    const long = (name, w, h) => () => item(name + ".webm", "video/webm", w, h, { x: 160, y: h / 2 });
    const along = it => place(it, hand, Math.hypot(land.x - hand.x, land.y - hand.y) / (4.8 * dpi), s / dpi * 1.02, aim);
    const orbTravel = ["acid", "poison", "thunder"].includes(element);
    sprite(220, orbTravel ? hit : rel, () => png("orb_" + element), (it, ms) => {
      const size = actorSize * (.21 + .56 * ease(part(ms, 140, 890))) * (1 + .038 * Math.sin(ms / 58));
      place(it, at(ms), sq(size, 256), undefined, ms / 280);
    });
    if (element === "lightning") {
      for (let i = 0; i < 2; i++) {
        sprite(0, hit, () => curve(i % 2 ? "#ffffff" : "#8fd0ff"), (it, ms) => {
          const c = at(ms), angle = i * 1.57 + Math.floor(ms / 78) * .46;
          it.points = [.15, .27, .41, .55].map(k => polar(c, angle + .34 * Math.sin(ms / 42 + i + 9 * k), actorSize * k));
          it.style.strokeWidth = Math.max(1.5, actorSize * .02);
          it.style.strokeOpacity = .66;
        });
      }
      sprite(rel, hit + 290, long("arc", 1280, 400), along, true);
      sprite(hit, hit + 520, () => center("static", 400), it => place(it, land, sq(hitSize(s, 1.75, 2.4), 400)), true);
    } else if (element === "cold") {
      sprite(rel - 100, hit + 580, long("frost", 1280, 320), along, true);
    } else if (element === "fire") {
      trail(rel, hit, at, "#ff6a2a", 1.4);
      projectile("flame", 448, 224, rel, hit, at, Math.min(dpi * 3.8, actorSize * 3.0), aim, 1.3);
      impact("flame", hit, land, hitSize(s, 3.3, 4.4), aim);
      shockwave(hit, land, hitSize(s, 2.6, 3.5), "thunder");
    } else if (element === "acid") {
      sprite(hit, hit + 590, () => center("splash", 400), it => place(it, land, sq(hitSize(s, 2.2, 3.0), 400), undefined, aim), true);
      shockwave(hit, land, hitSize(s, 1.8, 2.5));
    } else if (element === "poison") {
      impact("venom", hit, land, hitSize(s, 2.5, 3.5), aim);
      shockwave(hit, land, hitSize(s, 2.0, 2.8));
    } else {
      impact("thunder", hit, land, hitSize(s, 3.2, 4.2), aim);
      shockwave(hit, land, hitSize(s, 2.6, 3.6), "thunder");
    }
  } else if (kind === "guide") {
    const rel = RELEASE.guide, hit = HIT.guide;
    const hand = ms => polar(here(ms), dir - .65, actorSize * .58);
    const launch = hand(rel), land = polar(b, dir + Math.PI, Math.min(s * .2, dist * .13));
    const aim = Math.atan2(land.y - launch.y, land.x - launch.x);
    const path = ms => mix(launch, land, part(ms, rel, hit) ** 1.20);
    sprite(260, rel, () => png("glint"), (it, ms) =>
      place(it, hand(ms), sq(actorSize * (.25 + .5 * ease(part(ms, 260, rel))), 256), undefined, ms / 290));
    trail(rel, hit, path, "#ffe9a0", 1.3);
    trail(rel, hit, path, "#fff8d6", .55);
    projectile("radiant", 384, 192, rel, hit, path, Math.min(dpi * 3.1, actorSize * 2.5), aim, 1.25);
    impact("radiant", hit, land, hitSize(s, 2.6, 3.6), aim);
    shockwave(hit, land, hitSize(s, 2.1, 3.0));
  } else if (kind === "mace") {
    sprite(0, END.mace, () => video("mace", 800, 600), (it, ms) => {
      const fade = 1 - part(ms, END.mace - 280, END.mace);
      place(it, here(ms), actorSize / dpi * 1.25 * Math.max(fade, .02), undefined, dir);
    });
    const land = polar(b, dir, s * .06);
    impact("dust", HIT.mace, land, hitSize(s, 2.5, 3.4));
    shockwave(HIT.mace, land, hitSize(s, 2.1, 3.0));
    spray(b);
  } else if (kind === "goblin" || kind === "zombie") {
    const hit = HIT[kind];
    for (const t of kind === "goblin" ? [185, 357, 563, 740, 955] : [345, 770, 1250]) {
      const foot = polar(here(t), dir + Math.PI, actorSize * .27);
      sprite(t, t + 255, () => png("puff_gold"), (it, ms) => {
        const p = part(ms, t, t + 255);
        place(it, foot, sq(actorSize * .24 * Math.sin(Math.PI * p), 256), undefined, -dir);
      });
    }
    if (kind === "goblin") {
      sprite(hit - 90, hit + 235, () => png("glint"), (it, ms) => {
        const t = part(ms, hit - 90, hit + 235);
        place(it, polar(here(ms), dir - .9 + 1.8 * t, actorSize * .57),
          sq(actorSize * .9 * Math.sin(Math.PI * t), 256), undefined, dir + t);
      });
      impact("steel", hit, polar(b, dir + Math.PI, s * .31), hitSize(s, 2.0, 2.9));
      shockwave(hit, polar(b, dir + Math.PI, s * .31), hitSize(s, 1.6, 2.3));
      spray(b);
    } else {
      spray(b);
      impact("dust", hit, b, hitSize(s, 2.2, 3.1));
      shockwave(hit, b, hitSize(s, 1.8, 2.6));
    }
  } else if (kind === "toadBite") {
    const hit = HIT.toadBite, open = hit - 400;
    const mouth = ms => polar(here(ms), dir, Math.min(actorSize * .44, dist * .63));
    const size = Math.min(dpi * 3.9, actorSize * 2.52);
    sprite(open, open + 860, () => item("toad-jaw.webm", "video/webm", 448, 320, { x: 347, y: 161 }),
      (it, ms) => {
        const fade = 1 - part(ms, open + 700, open + 860);
        place(it, mouth(ms), sq(size * Math.max(fade, .02), 448), undefined, dir);
      });
    impact("wet", hit, mouth(hit), hitSize(s, 1.9, 2.5));
    shockwave(hit, mouth(hit), hitSize(s, 1.5, 2.1));
    spray(b);
  } else if (kind === "toadTongue") {
    const rel = RELEASE.toadTongue, hit = HIT.toadTongue;
    let tongueFrame, cached;
    const paths = ms => {
      if (tongueFrame !== ms) {
        tongueFrame = ms;
        const mouth = polar(here(ms), dir, Math.min(actorSize * .37, dist * .39));
        cached = tonguePaths(tonguePlan, mouth, ms);
      }
      return cached;
    };
    const width = Math.min(dpi * .21, Math.max(dpi * .055, actorSize * .12));
    const base = Date.now();
    const strand = (from, to, key, color, thickness, opacity, depth) => {
      sprite(from, to, () => curve(color, .32), (it, ms) => {
        const path = paths(ms);
        it.points = path[key];
        it.zIndex = base + depth;
        const fade = key === "stem" ? 1 - part(ms, 1880, 1930) : path.coilOpacity;
        it.style.strokeWidth = width * thickness;
        it.style.strokeOpacity = fade * opacity;
      });
    };
    strand(rel, 1930, "stem", "#401c24", 1.07, .95, 0);
    strand(rel, 1930, "stem", "#ad5862", .75, .97, 1);
    strand(rel, 1930, "stem", "#e9aaa4", .19, .82, 2);
    strand(hit, 1960, "coil", "#481e28", .95, .96, 3);
    strand(hit, 1960, "coil", "#c1727a", .67, .98, 4);
    strand(hit, 1960, "coil", "#f3bcb0", .14, .77, 5);
    const grasp = paths(hit).stem.at(-1);
    burst("wet", hit, grasp, hitSize(s, 1.35, 1.85));
  } else if (kind === "dragon") {
    const release = RELEASE.dragon, hit = HIT.dragon;
    const hand = polar(here(release), dir, actorSize * .42);
    const width = Math.min(dpi * 2.9, actorSize * 2.3);
    for (const [delay, drift] of [[0, 0], [76, .28], [150, -.32]]) {
      projectile("flame", 448, 224, release + delay, hit + delay, ms => {
        const p = part(ms, release + delay, hit + delay);
        return polar(mix(hand, b, p), dir + Math.PI / 2, drift * s * p);
      }, width * (delay ? .76 : 1), dir, delay ? 1.28 : 1.54);
    }
    const land = polar(b, dir, s * .09);
    impact("flame", hit, land, hitSize(s, 3.6, 4.8));
    shockwave(hit, land, hitSize(s, 2.8, 3.8), "thunder");
  } else if (kind === "hex") {
    const rel = RELEASE.hex, hit = HIT.hex;
    sprite(0, rel, () => center("dark", 600), (it, ms) => place(it, a, sq(actorSize * (.54 + 1.30 * ease(ms / rel)), 600)));
    sprite(rel, hit + 180, () => curve("#ba9bdf"), (it, ms) => {
      const p = part(ms, rel, hit);
      it.points = [0, .27, .55, .77, 1].map(f =>
        polar(mix(a, b, p * f), dir + Math.PI / 2, s * .24 * Math.sin(f * 13 + ms / 62) * f));
      it.style.strokeOpacity = .64 * (1 - part(ms, hit + 35, hit + 180));
    });
    sprite(hit, END.hex, () => center("dark", 600), (it, ms) =>
      place(it, b, sq(s * 2.24 * (1 - part(ms, END.hex - 390, END.hex)), 600)));
    sprite(hit + 140, hit + 1110, () => center("whisper", 400), (it, ms) =>
      place(it, b, sq(s * 1.7 * (1 - part(ms, hit + 790, hit + 1110)), 400), undefined, dir));
  } else if (["bless", "charm", "whisper", "wind"].includes(kind)) {
    const width = { bless: 400, charm: 500, whisper: 400, wind: 400 }[kind];
    for (const spot of kind === "bless" ? around : [b]) {
      sprite(0, END[kind], () => center(kind, width), it => place(it, spot, sq(s * (kind === "charm" ? 3 : 2.4), width)));
    }
  } else if (kind === "surge") {
    glint(370, polar(a, -Math.PI / 2, s * .31), .62);
    burst("radiant", 650, here(650), hitSize(s, 2.73, 3.45), -Math.PI / 2);
    sprite(650, 1320, () => png("ring_gold"), (it, ms) =>
      place(it, here(ms), sq(s * (.44 + 1.96 * ease(part(ms, 650, 1320))) * (1 - part(ms, 1000, 1320)), 256)));
  } else if (kind === "mark") {
    // Прицел из стрел сжимается на цели.
    for (let i = 0; i < 4; i++) {
      sprite(0, 1300, () => png("arrow"), (it, ms) => {
        const angle = i * 1.5708 + ease(part(ms, 0, 1000)) * 3.14;
        place(it, polar(b, angle, s * (3 - 2.2 * ease(part(ms, 200, 1000)))), sq(s * 1.1, 256), undefined, angle + 3.14159);
      });
    }
    burst("radiant", 1000, b, hitSize(s, 1.55, 2.25));
    sprite(0, 1500, () => center("mark", 200), it => place(it, b, sq(s * 2, 200)));
    sprite(1400, END.mark, () => center("markloop", 200), (it, ms) => place(it, b, sq(s * 1.3 * (1 - part(ms, 4600, 5000)), 200)));
  } else {
    sprite(0, 1700, () => center("heal", 400), it => place(it, b, sq(s * 2.6, 400)));
    sprite(100, 2000, () => png("glint"), (it, ms) => {
      const p = part(ms, 100, 2000);
      place(it, { x: b.x + Math.sin(p * 9) * s * 0.35, y: b.y + s * (0.4 - p) }, sq(s * 0.9 * Math.sin(Math.PI * p), 256), undefined, p * 3);
    });
  }
  if (HIT[kind] && power !== "normal" && pref("flash", "on") !== "off") {
    glint(HIT[kind] + 25, polar(b, dir + Math.PI, s * .21), .49);
  }
  try {
    const start = performance.now() + startAt - Date.now();
    // Крутим до конца всех спрайтов (кровь/импакт), а не только END — иначе хвост срезается.
    const runUntil = Math.max(END[kind] || 0, ...sprites.map(p => p.to || 0), 0) + 80;
    let ms = 0;
    while (!signal.aborted && ms < runUntil) {
      ms = warp(performance.now() - start, HIT[kind], level.stop);
      if (ms < 0) { await wait(Math.min(30, -ms)); continue; }
      try {
        const born = sprites.filter(p => !p.id && !p.failed && ms >= p.from && ms < p.to);
        const made = [];
        for (const p of born) {
          try {
            const it = p.make();
            p.id = it.id;
            p.update(it, ms);
            made.push(it);
          } catch (error) {
            p.failed = true;
            console.warn("Атаки: спрайт не создан", error);
          }
        }
        if (made.length) await OBR.scene.local.addItems(made);
        if (signal.aborted) break;
        const dead = sprites.filter(p => p.id && !p.gone && ms >= p.to);
        if (dead.length) await OBR.scene.local.deleteItems(dead.map(p => p.id)).catch(() => {});
        dead.forEach(p => { p.gone = true; });
        if (signal.aborted) break;
        const justAdded = new Set(made.map(item => item.id));
        const live = new Map(sprites.filter(p => p.id && !p.gone && !p.fixed && !justAdded.has(p.id)).map(p => [p.id, p]));
        if (live.size) {
          await OBR.scene.local.updateItems([...live.keys()], list => {
            list.forEach(it => {
              try { live.get(it.id)?.update(it, ms); } catch {}
            });
          }).catch(() => {});
        }
      } catch (error) {
        console.warn("Атаки: кадр эффекта", error);
      }
      await wait(23);
    }
  } finally {
    const ids = sprites.filter(p => p.id && !p.gone).map(p => p.id);
    if (ids.length) await OBR.scene.local.deleteItems(ids).catch(error => console.warn("Атаки: очистка кадров", error));
  }
}

// Токены двигаются временно и сами возвращаются на место.
// Для языка взаимодействие заканчивается сразу после подтягивания, чтобы стол не «замирал».
async function moveTokens(kind, tokens, centers, s, actorSize, power, startAt, signal, tonguePlan) {
  if (signal.aborted) return;
  const level = POWER[power] ?? POWER.normal;
  let update, stop;
  try {
    [update, stop] = await OBR.interaction.startItemInteraction(tokens);
  } catch (error) {
    console.warn("Атаки: не удалось начать взаимодействие с токенами", error);
    return;
  }
  try {
    const start = performance.now() + startAt - Date.now(), reach = reachOf(centers[0], centers[1], s, actorSize);
    // Язык: крутим анимацию только до конца подтягивания, иначе interaction держит весь стол.
    const limit = tonguePlan ? Math.min(END[kind], 1700) : Math.min(END[kind], 6000);
    let ms = 0;
    while (!signal.aborted && ms < limit) {
      ms = warp(performance.now() - start, HIT[kind], level.stop);
      if (ms < 0) { await wait(Math.min(30, -ms)); continue; }
      try {
        update(list => list.forEach((token, i) => {
          if (i && tonguePlan) {
            token.position = pullPosition(tokens[i].position, tonguePlan, ms);
            return;
          }
          const to = centers[i || 1];
          const dir = Math.atan2(to.y - centers[0].y, to.x - centers[0].x);
          const m = motion(kind, ms, dir, i ? s : actorSize, reach), p = i ? m.b : m.a;
          token.position = moved(tokens[i].position, dir, i ? { ...p, shift: p.shift * level.push } : p);
          token.rotation = tokens[i].rotation + p.tilt;
          const k = 1 + (kind === "goblin" ? .09 : .20) * (p.hop ?? 0);
          token.scale = { x: tokens[i].scale.x * (k + .025 * (p.crouch ?? 0)), y: tokens[i].scale.y * (k - .10 * (p.crouch ?? 0)) };
        }));
      } catch (error) {
        console.warn("Атаки: обновление токенов прервано", error);
        break;
      }
      await wait(29);
    }
  } finally {
    try { stop(); } catch (error) { console.warn("Атаки: stop interaction", error); }
  }
}


OBR.onReady(() => startRoom({ effect, moveTokens, shake, warmMedia }));
