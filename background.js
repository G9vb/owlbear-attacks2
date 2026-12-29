import OBR, { buildImage, buildCurve } from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import { END, HIT, POWER, pref, RELEASE, urlFor } from "./catalog.js?v=11.1.0";
import { startRoom } from "./room.js?v=11.1.0";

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
    for (let i = 0; i < 6 && !signal.aborted; i++) {
      if (last && !close(await OBR.viewport.getPosition(), last)) return;
      const k = strength * .64 * (1 - i / 6);
      const offset = { x: home.x + Math.cos(i * 2.8) * k, y: home.y + Math.sin(i * 1.9) * k * .54 };
      await OBR.viewport.setPosition(offset);
      last = offset;
      await wait(24);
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
const curve = color => buildCurve().points([{ x: 0, y: 0 }, { x: 0, y: 0 }]).tension(0).closed(false)
  .strokeColor(color).strokeWidth(5).strokeOpacity(1).fillOpacity(0).layer("POINTER").locked(true).disableHit(true).build();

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
  if (kind === "bow") return [[0,0,0,0], [300,-.3*s,.8*s,-14], [600,-.7*s,-.3*s,10], [900,-.6*s,0,-8],
    [rel,-.8*s,0,-18], [rel+150,-1.3*s,0,14], [2500,-1.1*s,0,0], [end,0,0,0]];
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
  return {
    a: { shift: v(1), side: v(2), tilt: v(3), hop: ["sword", "goblin"].includes(kind) && ms < hit && q[1] !== p[1] ? Math.sin(Math.PI * x) : 0 },
    b: { shift: s * 0.7 * shock + (shock ? Math.sin(h * 45) * s * 0.08 * (1 - h) : 0), side: 0,
         tilt: (Math.cos(dir) >= 0 ? 32 : -32) * shock * Math.cos(h * 14) }
  };
}
const moved = (o, dir, m) => polar(polar(o, dir, m.shift), dir + Math.PI / 2, m.side);
const reachOf = (a, b, s, actorSize) => Math.max(0, Math.hypot(b.x - a.x, b.y - a.y) - s * .50 - actorSize * .40);

async function effect(kind, a, b, s, actorSize, dpi, around, element, power, startAt, signal) {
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
  const sprite = (from, to, make, update) => sprites.push({ from, to, make, update });
  const spray = at => sprite(HIT[kind], HIT[kind] + 1100, () => png("blood"), (it, ms) => {
    const t = ms - HIT[kind], size = s * 1.9 * ease(t / 160) * (1 - part(t, 750, 1100));
    place(it, polar(at, dir, s * 0.25 * ease(t / 300)), sq(size, 256), undefined, dir);
  });
  const glint = (from, at) => sprite(from, from + 260, () => png("glint"), (it, ms) => {
    const g = part(ms, from, from + 260);
    place(it, at, sq(s * 1.2 * Math.sin(Math.PI * g), 256), undefined, g * 1.5);
  });
  const sparks = (name, at, position, count, spread, lifetime) => {
    for (let n = 0; n < count; n++) {
      const from = at + n * 13;
      const to = from + lifetime;
      const angle = dir + (n / Math.max(1, count - 1) - .5) * spread;
      sprite(from, to, () => png(name), (it, ms) => {
        const t = part(ms, from, to);
        const p = polar(position, angle, s * (.35 + (1.12 + n % 3 * .19) * ease(t)));
        p.y += s * t * t * .19;
        place(it, p, sq(s * (.21 + n % 3 * .062) * (1 - t) ** 2, 256), undefined, angle);
      });
    }
  };
  if (["sword", "mace", "surge"].includes(kind)) {
    for (let i = 1; i <= 6; i++) {
      const at = i * (HIT[kind] ?? 1500) / 7;
      sprite(at, at + 320, () => png("glint"), (it, ms) =>
        place(it, here(at), sq(s * 0.9 * (1 - part(ms, at, at + 320)), 256), undefined, i));
    }
  }
  if (kind === "sword") {
    sprite(0, 2400, () => video("slash", 800, 600), (it, ms) => place(it, here(ms), actorSize / dpi * 1.15, undefined, dir));
    glint(1420, polar(here(1420), dir - 1.4, actorSize));
    sparks("glint", HIT.sword, polar(b, dir + Math.PI, s * .30), 7, 1.8, 350);
  } else if (kind === "bow") {
    const rel = RELEASE.bow, front = ms => polar(here(Math.min(ms, rel)), dir, actorSize * .55);
    const launch = polar(front(rel), dir, actorSize * .45);
    const land = polar(b, dir + Math.PI, Math.min(dist * .19, s * .29));
    const arc = Math.min(actorSize * .44, dist * .13);
    const nock = ms => polar(front(ms), dir, -actorSize * .1 - (ms < rel ? actorSize * .65 * ease(part(ms, 250, 1150)) : 0));
    const arrowAt = ms => {
      if (ms < rel) return polar(nock(ms), dir, actorSize * .65);
      const p = part(ms, rel, HIT.bow);
      const point = mix(launch, land, p);
      point.y -= 4 * arc * p * (1 - p);
      return point;
    };
    const arrowAngle = ms => {
      if (ms < rel) return dir;
      const p = part(ms, rel, HIT.bow);
      return Math.atan2(land.y - launch.y - 4 * arc * (1 - 2 * p), land.x - launch.x);
    };
    sprite(0, rel + 350, () => png("bow"), (it, ms) => place(it, front(ms), sq(actorSize * 1.6, 256), undefined, dir));
    sprite(0, rel + 350, () => curve("#fff3d0"), (it, ms) => {
      it.points = [polar(front(ms), dir - 2.05, actorSize * .66), nock(ms), polar(front(ms), dir + 2.05, actorSize * .66)];
    });
    sprite(0, HIT.bow + 700, () => png("arrow"), (it, ms) => {
      const size = actorSize * 1.40 * (1 - part(ms, HIT.bow + 320, HIT.bow + 700));
      place(it, arrowAt(ms), sq(size, 256), undefined, arrowAngle(ms));
    });
    sprite(rel, HIT.bow, () => curve("#e8e0ca"), (it, ms) => {
      it.style.strokeWidth = Math.max(2, dpi * .018);
      it.style.strokeOpacity = .61;
      it.points = [arrowAt(Math.max(rel, ms - 160)), arrowAt(Math.max(rel, ms - 70)), arrowAt(ms)];
    });
    glint(1000, polar(front(1000), dir, actorSize * .4));
    spray(land);
    sparks("glint", HIT.bow, land, 4, 1.35, 260);
  } else if (kind === "fire") {
    const hand = polar(here(RELEASE.fire), dir - 1.2, actorSize * .75);
    for (let n = 0; n < 16; n++) {
      sprite(n * 80, n * 80 + 450, () => png("orb_fire"), (it, ms) => {
        const t = part(ms, n * 80, n * 80 + 450);
        place(it, polar(hand, n * 2.4 + t * 2, actorSize * 1.1 * (1 - t)), sq(actorSize * .28 * (1 - t * .5), 256));
      });
    }
    const rel = 1550, hit = HIT.fire, at = ms => mix(hand, b, part(ms, rel, hit) ** 1.6);
    sprite(0, hit, () => center("charge", 800), (it, ms) => {
      const size = actorSize * (.4 + 1.03 * ease(part(ms, 0, 1300))) * (1 + .04 * Math.sin(ms / 90));
      const speed = part(ms, rel, hit);
      place(it, at(ms), sq(size * (1 + .38 * speed), 800), sq(size * (1 - .17 * speed), 800), ms < rel ? ms / 200 : dir);
    });
    for (let n = 1; n <= 10; n++) sprite(rel + n * 25, hit + n * 25, () => png("orb_fire"), (it, ms) =>
      place(it, at(ms - n * 45), sq(s * (0.85 - n * 0.07), 256)));
    glint(1250, hand);
    // Огонь расходится от точки попадания.
    sprite(hit, hit + 760, () => center("explosion", 800), (it, ms) =>
      place(it, b, sq(s * (1.25 + 2.1 * ease(part(ms, hit, hit + 430))) * (1 - part(ms, hit + 530, hit + 760)), 800)));
    for (let n = 0; n < 9; n++) sprite(hit, hit + 750, () => png("orb_fire"), (it, ms) => {
      const t = ease(part(ms, hit, hit + 750));
      place(it, polar(b, n * .698, s * (.4 + 1.6 * t) * (n % 2 ? 1 : .7)), sq(s * .39 * (1 - t), 256));
    });
    sparks("orb_fire", hit + 30, b, 7, 2.85, 520);
  } else if (kind === "hadar") {
    // Подготовка: под заклинателем сгущается тьма. Потом выползают щупальца.
    const under = (name, w) => () => { const it = center(name, w); it.layer = "DRAWING"; return it; };
    sprite(0, END.hadar - 150, under("dark", 600), (it, ms) => {
      const size = Math.min(dpi * 5.15, s * (1 + 3.5 * ease(ms / 2600))) * (1 - part(ms, 5300, 6000));
      place(it, a, sq(size, 600), undefined, ms / 1500);
    });
    for (const t of [300, 1000, 1800]) glint(t, polar(a, t, s * 0.8));
    sprite(2700, END.hadar, under("hadar", 500), (it, ms) =>
      place(it, a, sq(Math.min(dpi * 5.55, s * (1.5 + 4 * ease(part(ms, 2700, HIT.hadar)))) *
        (1 - part(ms, END.hadar - 900, END.hadar) ** 2), 500), undefined, -part(ms, END.hadar - 900, END.hadar)));
    around.forEach(spray);
  } else if (kind === "orb") {
    const rel = RELEASE.orb, hit = HIT.orb, hand = polar(a, dir - 1.2, s * 0.75);
    const at = ms => ms < rel ? hand : mix(hand, b, part(ms, rel, hit));
    const long = (name, w, h) => () => item(name + ".webm", "video/webm", w, h, { x: 160, y: h / 2 });
    const along = it => { it.position = hand; it.rotation = Math.atan2(b.y - hand.y, b.x - hand.x) * 180 / Math.PI;
      it.scale = { x: Math.hypot(b.x - hand.x, b.y - hand.y) / (4.8 * dpi), y: s / dpi * 1.8 }; };
    const boom = (name, width, size) => sprite(hit, END.orb, () => center(name, width), it => place(it, b, sq(s * size, width)));
    const trail = element === "cold" ? 1 : element === "poison" ? 0 : 7;
    for (let i = trail - 1; i >= 0; i--) {
      sprite(i * 25, element === "cold" ? rel : hit + i * 25, () => png("orb_" + element), (it, ms) => {
        const size = s * (0.3 + 1.1 * ease(part(ms, 0, 900))) * (1 - i * 0.11) * (1 + 0.1 * Math.sin(ms / 40));
        const wobble = element === "acid" ? Math.sin(ms / 60 + i) * s * 0.12 : 0;
        const p = at(ms - i * 35);
        place(it, { x: p.x, y: p.y + wobble }, sq(size, 256), undefined, ms / 150);
      });
    }
    if (element === "lightning") {
      for (let i = 0; i < 4; i++) {
        sprite(0, hit, () => curve(i % 2 ? "#ffffff" : "#8fd0ff"), (it, ms) => {
          const c = at(ms), angle = i * 1.57 + Math.floor(ms / 78) * .46;
          it.points = [0, .4, .7, 1.1].map(k => polar(c, angle + .34 * Math.sin(ms / 42 + i + 9 * k), s * k));
        });
      }
      sprite(rel, hit + 500, long("arc", 1280, 400), along);
      boom("static", 400, 3);
    } else if (element === "cold") {
      sprite(rel - 150, END.orb, long("frost", 1280, 320), along);
    } else if (element === "fire") {
      boom("explosion", 800, 5.5);
    } else if (element === "acid") {
      boom("splash", 400, 3.2);
    } else if (element === "poison") {
      // Плавный ядовитый туман вместо рваной анимации.
      for (let n = 0; n < 12; n++) sprite(n * 60, hit + n * 30, () => png("puff_poison"), (it, ms) => {
        const p = at(ms - n * 40), grow = ease(part(ms, n * 60, n * 60 + 500));
        place(it, p, sq(s * (1.2 - n * 0.05) * grow, 256), undefined, ms / 700 + n);
      });
      for (let n = 0; n < 9; n++) sprite(hit, END.orb, () => png("puff_poison"), (it, ms) => {
        const t = ease(part(ms, hit, END.orb));
        place(it, polar(b, n * 0.7, s * 1.1 * t * (n ? 1 : 0)), sq(s * (1 + 1.4 * t) * (1 - part(ms, END.orb - 250, END.orb)), 256), undefined, t + n);
      });
    } else {
      // Ударные волны расходятся из центра цели.
      for (const d of [0, 130, 260]) sprite(hit + d, hit + d + 450, () => png("ring_thunder"), (it, ms) => {
        const t = part(ms, hit + d, hit + d + 450);
        place(it, b, sq(s * (0.5 + 5 * ease(t)) * (1 - t ** 4), 256));
      });
    }
    glint(850, hand);
  } else if (kind === "guide") {
    sprite(0, END.guide, () => video("guide", 1280, 320), it => place(it, a, dist / (4.8 * dpi), s / dpi * 2.4, dir));
  } else if (kind === "mace") {
    sprite(0, END.mace, () => video("mace", 800, 600), (it, ms) => place(it, here(ms), actorSize / dpi * 1.15, undefined, dir));
    sparks("puff_gold", HIT.mace, b, 7, 4.5, 410);
  } else if (kind === "goblin" || kind === "zombie") {
    const hit = HIT[kind];
    for (const t of kind === "goblin" ? [185, 357, 563, 740, 955] : [345, 770, 1250]) {
      const foot = polar(here(t), dir + Math.PI, actorSize * .27);
      sprite(t, t + 330, () => png(kind === "goblin" ? "puff_gold" : "puff_poison"), (it, ms) => {
        const p = part(ms, t, t + 330);
        place(it, foot, sq(actorSize * (.2 + .5 * p) * (1 - p), 256), undefined, -dir);
      });
    }
    if (kind === "goblin") {
      // Skip the embedded wind-up in slash.webm: the token supplies the stumble and recovery.
      sprite(hit - 90, hit + 235, () => png("glint"), (it, ms) => {
        const t = part(ms, hit - 90, hit + 235);
        place(it, polar(here(ms), dir - .9 + 1.8 * t, actorSize * .57),
          sq(actorSize * .9 * Math.sin(Math.PI * t), 256), undefined, dir + t);
      });
      sparks("glint", hit, polar(b, dir + Math.PI, s * .31), 6, 2.15, 320);
    } else {
      spray(b);
      sparks("puff_poison", hit, b, 6, 2.83, 420);
    }
  } else if (kind === "dragon") {
    const release = RELEASE.dragon, hit = HIT.dragon;
    const hand = polar(here(release), dir, actorSize * .42);
    glint(release - 175, hand);
    for (let n = 0; n < 12; n++) {
      const t = release + n * 27;
      const to = hit + 190 + n * 22;
      sprite(t, to, () => png("orb_fire"), (it, ms) => {
        const p = part(ms, t, to);
        const spot = polar(mix(hand, b, ease(p)), dir + Math.PI / 2, actorSize * (n % 3 - 1) * p * .57);
        const size = actorSize * (.25 + .64 * p) * (1 - part(ms, hit + 90, to));
        place(it, spot, sq(size * 1.65, 256), sq(size, 256), dir);
      });
    }
    sprite(hit, hit + 700, () => center("explosion", 800), (it, ms) =>
      place(it, b, sq(s * 3.2 * (1 - part(ms, hit + 440, hit + 700)), 800)));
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
    // Золотая аура: искры поднимаются вверх, затем волна силы.
    for (let n = 0; n < 16; n++) sprite(n * 90, n * 90 + 800, () => png("puff_gold"), (it, ms) => {
      const t = part(ms, n * 90, n * 90 + 800), c = here(ms);
      place(it, { x: c.x + Math.sin(n * 2.4) * s * 0.5, y: c.y + s * (0.5 - 1.4 * t) }, sq(s * 0.8 * Math.sin(Math.PI * t), 256), undefined, n);
    });
    for (const t of [800, 1000]) sprite(t, t + 600, () => png("ring_gold"), (it, ms) =>
      place(it, here(ms), sq(s * (0.6 + 3 * ease(part(ms, t, t + 600))) * (1 - part(ms, t + 350, t + 600)), 256)));
  } else if (kind === "mark") {
    // Прицел из стрел сжимается на цели.
    for (let i = 0; i < 4; i++) {
      sprite(0, 1300, () => png("arrow"), (it, ms) => {
        const angle = i * 1.5708 + ease(part(ms, 0, 1000)) * 3.14;
        place(it, polar(b, angle, s * (3 - 2.2 * ease(part(ms, 200, 1000)))), sq(s * 1.1, 256), undefined, angle + 3.14159);
      });
    }
    for (const t of [1000, 1200]) sprite(t, t + 400, () => png("impact"), (it, ms) =>
      place(it, b, sq(s * (3 - 2 * ease(part(ms, t, t + 400))), 256)));
    sprite(0, 1500, () => center("mark", 200), it => place(it, b, sq(s * 2, 200)));
    sprite(1400, END.mark, () => center("markloop", 200), (it, ms) => place(it, b, sq(s * 1.3 * (1 - part(ms, 4600, 5000)), 200)));
  } else {
    sprite(0, 1700, () => center("heal", 400), it => place(it, b, sq(s * 2.6, 400)));
    sprite(100, 2000, () => png("glint"), (it, ms) => {
      const p = part(ms, 100, 2000);
      place(it, { x: b.x + Math.sin(p * 9) * s * 0.35, y: b.y + s * (0.4 - p) }, sq(s * 0.9 * Math.sin(Math.PI * p), 256), undefined, p * 3);
    });
  }
  if (HIT[kind]) {
    const at = HIT[kind];
    for (const victim of kind === "hadar" ? around : [b]) {
      sprite(at, at + 240, () => png("impact"), (it, ms) =>
        place(it, victim, sq(s * (1.2 + 1.6 * ease(part(ms, at, at + 240))), 256), undefined, 0.2));
    }
    if (power !== "normal" && pref("flash", "on") !== "off") glint(at + 30, b);
  }
  try {
    const start = performance.now() + startAt - Date.now();
    let ms = 0;
    while (!signal.aborted && ms < END[kind]) {
      ms = warp(performance.now() - start, HIT[kind], level.stop);
      const born = sprites.filter(p => !p.id && ms >= p.from && ms < p.to);
      const made = born.map(p => { const it = p.make(); p.id = it.id; p.update(it, ms); return it; });
      if (made.length) await OBR.scene.local.addItems(made);
      if (signal.aborted) break;
      const dead = sprites.filter(p => p.id && !p.gone && ms >= p.to);
      if (dead.length) await OBR.scene.local.deleteItems(dead.map(p => p.id));
      dead.forEach(p => { p.gone = true; });
      if (signal.aborted) break;
      const justAdded = new Set(made.map(item => item.id));
      const live = new Map(sprites.filter(p => p.id && !p.gone && !justAdded.has(p.id)).map(p => [p.id, p]));
      if (live.size) await OBR.scene.local.updateItems([...live.keys()], list => list.forEach(it => live.get(it.id)?.update(it, ms)));
      await wait(23);
    }
  } finally {
    const ids = sprites.filter(p => p.id && !p.gone).map(p => p.id);
    if (ids.length) await OBR.scene.local.deleteItems(ids).catch(error => console.warn("Атаки: очистка кадров", error));
  }
}

// Токены двигаются временно и сами возвращаются на место.
async function moveTokens(kind, tokens, centers, s, actorSize, power, startAt, signal) {
  if (signal.aborted) return;
  const level = POWER[power] ?? POWER.normal;
  const [update, stop] = await OBR.interaction.startItemInteraction(tokens);
  try {
    const start = performance.now() + startAt - Date.now(), reach = reachOf(centers[0], centers[1], s, actorSize);
    let ms = 0;
    while (!signal.aborted && ms < Math.min(END[kind], 6000)) {
      ms = warp(performance.now() - start, HIT[kind], level.stop);
      if (ms < 0) { await wait(Math.min(30, -ms)); continue; }
      update(list => list.forEach((token, i) => {
        const to = centers[i || 1];
        const dir = Math.atan2(to.y - centers[0].y, to.x - centers[0].x);
        const m = motion(kind, ms, dir, i ? s : actorSize, reach), p = i ? m.b : m.a;
        token.position = moved(tokens[i].position, dir, i ? { ...p, shift: p.shift * level.push } : p);
        token.rotation = tokens[i].rotation + p.tilt;
        const k = 1 + (kind === "goblin" ? .09 : .20) * (p.hop ?? 0);
        token.scale = { x: tokens[i].scale.x * k, y: tokens[i].scale.y * k };
      }));
      await wait(29);
    }
  } finally {
    stop();
  }
}


OBR.onReady(() => startRoom({ effect, moveTokens, shake }));
