import OBR, { buildImage, buildCurve, buildEffect, buildShape } from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import { audio, play, preload } from "./sound.js";
import { STYLES, SKSL } from "./impact.js";

// Уровни удара: размер, стоп-кадр (мс), тряска камеры (пиксели экрана), отброс.
// Одна анимация для разных существ.
const ALIAS = { sbow: "mbow", gbow: "mbow", rbow: "mbow", ssword: "cut", rsword: "cut" };
const STATUS = "com.vadim.fx/status";
const POINT = ["hand", "burning", "faerie"];
const ANY = ["heal", "bless", "hword", "sfaith", "ward"];
const ICON = { mark: "reticle", charm: "love", sfaith: "shield" };
const SELF = ["hadar", "wind", "surge", "falselife", "light"];
const LIGHT = "com.vadim.fx/light", HAND = "com.vadim.fx/hand";
// После этих атак токен остаётся там, где ударил.
const MELEE = ["sword", "mace", "dagger", "bite", "zombie", "goblin", "claws", "wclaws", "wolfbite", "pounce", "club", "cut"];
const POWER = { normal: { size: 1, stop: 40, shake: 4, push: 0.8 }, heavy: { size: 1.45, stop: 100, shake: 11, push: 1.2 },
  crit: { size: 2, stop: 190, shake: 22, push: 1.7 } };
const SCHOOL = { sword: "steel", mace: "steel", bow: "steel", fire: "fire", orb_fire: "fire", orb_lightning: "lightning",
  orb_cold: "ice", orb_acid: "nature", orb_poison: "nature", mark: "nature", orb_thunder: "arcane", charm: "arcane",
  hadar: "necro", whisper: "necro",
  dagger: "steel", bite: "nature", tongue: "nature", zombie: "necro", goblin: "steel", missiles: "arcane",
  claws: "necro", wclaws: "steel", wolfbite: "nature", pounce: "nature", club: "steel", ray: "ice", burning: "fire", faerie: "arcane",
  mbow: "steel", cut: "steel", falselife: "necro", light: "holy", truestrike: "arcane", hand: "arcane" };
// Стоп-кадр: время замирает в момент попадания.
const warp = (t, hit, stop) => !hit || t < hit ? t : Math.max(hit, t - stop);
let shaking = false;
async function shake(strength) {
  if (shaking || localStorage.getItem("vadim-shake") === "off") return;
  shaking = true;
  const home = await OBR.viewport.getPosition();
  try {
    for (let i = 0; i < 9; i++) {
      const k = strength * (1 - i / 9);
      await OBR.viewport.setPosition({ x: home.x + (Math.random() - 0.5) * 2 * k, y: home.y + (Math.random() - 0.5) * 2 * k });
      await new Promise(r => setTimeout(r, 28));
    }
  } finally {
    await OBR.viewport.setPosition(home);
    shaking = false;
  }
}
const PLAY = "com.vadim.fx/play", TOOL = "com.vadim.fx/tool", MODE = "com.vadim.fx/aim-mode";
const path = name => new URL(name, location.href).pathname;
// Заранее подгружаем анимации, чтобы первый удар не запаздывал.
["slash", "bolt", "charge", "hadar", "mark", "markloop", "heal", "dark", "mace", "bless", "charm", "whisper", "wind", "circle", "static", "arc", "frost", "splash", "explosion", "jaws", "guidehit", "claws"].forEach(n => fetch(n + ".webm").catch(() => {}));
const local = new BroadcastChannel("vadim-fx");
let popupAt = 0, aim = null, line = null, busy = false;
local.onmessage = () => { popupAt = Date.now(); };

const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => 1 - (1 - clamp(x)) ** 3;
const part = (ms, from, to) => clamp((ms - from) / (to - from));
const polar = (o, a, r) => ({ x: o.x + Math.cos(a) * r, y: o.y + Math.sin(a) * r });
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const item = (file, mime, w, h, offset) => buildImage(
  { url: new URL(file, location.href).href, width: w, height: h, mime }, { dpi: 200, offset }
).scale({ x: 0, y: 0 }).layer("POINTER").locked(true).disableHit(true).disableAutoZIndex(true).zIndex(Date.now()).build();
const png = name => item(name + ".png", "image/png", 256, 256, { x: 128, y: 128 });
// Анимации JB2A: в ближней атакующий стоит в точке (200,300), в дальней полёт идёт от x=200 до x=1400.
const video = (name, w, h) => item(name + ".webm", "video/webm", w, h, { x: 200, y: h / 2 });
const curve = color => buildCurve().points([{ x: 0, y: 0 }, { x: 0, y: 0 }]).tension(0).closed(false)
  .strokeColor(color).strokeWidth(5).strokeOpacity(1).fillOpacity(0).layer("POINTER").locked(true).disableHit(true).build();

// Миллисекунды подобраны по громкости звуковых файлов.
const END = { sword: 2600, bow: 3200, fire: 2900, hadar: 6200, mark: 5000, heal: 2600,
  orb: 3400, guide: 3300, mace: 2200, bless: 3500, charm: 3600, whisper: 2200, wind: 1700, surge: 2500,
  dagger: 1600, bite: 2000, tongue: 2600, zombie: 4400, goblin: 3100, missiles: 2500,
  claws: 2700, wclaws: 1600, wolfbite: 1900, pounce: 2300, club: 2600, ray: 2400,
  mbow: 1800, cut: 1800, dawn: 3600, ward: 1500, burning: 2200, faerie: 1800, hword: 2000, sfaith: 2400, falselife: 2800, light: 1800, truestrike: 2200, hand: 1400 };
const HIT = { sword: 1700, bow: 2400, fire: 2100, hadar: 3850, orb: 1500, guide: 1600, mace: 1450, whisper: 500,
  dagger: 450, bite: 900, tongue: 1100, zombie: 2900, goblin: 2100, missiles: 1350,
  claws: 1850, wclaws: 650, wolfbite: 1000, pounce: 1000, club: 1500, ray: 1000,
  mbow: 950, cut: 800, dawn: 1700, ward: 350, burning: 900 };
const RELEASE = { sword: 1450, bow: 1300, fire: 1550, hadar: 2800, orb: 1100, guide: 1200, mace: 1250, whisper: 100, mbow: 700 };

// Движение атакующего: [время, вперёд, вбок, наклон]. Всё в пикселях сцены.
function route(kind, r, s) {
  const end = Math.min(END[kind], 4800), rel = RELEASE[kind] ?? 800;
  if (kind === "sword") {
    const h = HIT.sword; // отошёл, прыжок, прыжок, удар
    return [[0,0,0,0], [h*.2,-.6*s,0,-10], [h*.3,-.6*s,0,-6], [h*.5,.35*r,0,6], [h*.58,.35*r,0,0], [h*.76,.68*r,0,8],
      [h*.84,.68*r,0,-26], [h,r,0,30], [h+350,r*.95,0,10], [end,0,0,0]];
  }
  if (kind === "mace") {
    const h = HIT.mace;
    return [[0,0,0,0], [h*.5,-.4*s,0,-10], [h*.82,-.5*s,0,-30], [h,r,0,34], [h+350,r*.95,0,10], [end,0,0,0]];
  }
  if (kind === "dagger") return [[0,0,0,0], [250,-.25*s,.2*s,-12], [450,r,0,18], [560,.75*r,0,-8], [650,r,0,22], [820,.75*r,0,0], [end,0,0,0]];
  if (kind === "bite") return [[0,0,0,0], [350,-.35*s,0,-14], [600,-.45*s,0,-10], [900,r,0,14], [1200,r,0,-8], [end,0,0,0]];
  if (kind === "tongue") return [[0,0,0,0], [500,-.3*s,0,-16], [850,-.38*s,0,-18], [1000,.25*s,0,12], [1400,0,0,0], [end,0,0,0]];
  if (kind === "zombie") return [[0,0,0,0], [350,.1*r,.12*s,18], [650,.12*r,.12*s,14], [1000,.3*r,-.14*s,-20], [1350,.32*r,-.14*s,-14],
    [1750,.52*r,.12*s,20], [2100,.55*r,.1*s,12], [2600,.65*r,0,-28], [2900,r,0,32], [3400,r,0,12], [end,0,0,0]];
  if (kind === "goblin") return [[0,0,0,0], [250,-.3*s,0,-15], [650,.55*r,0,20], [850,.72*r,0,95], [1400,.74*r,0,95],
    [1650,.74*r,0,-15], [1850,.76*r,0,-20], [2100,r,0,40], [2500,r,0,0], [end,0,0,0]];
  if (kind === "cut") return [[0,0,0,0], [300,.3*r,-.5*s,-10], [620,.75*r,.7*s,-30], [800,r,0,32], [1100,r,-.3*s,12], [end,r,0,0]];
  if (kind === "mbow") return [[0,0,0,0], [350,-.25*s,0,-8], [rel,-.3*s,0,-12], [rel+150,-.55*s,0,8], [end,0,0,0]];
  if (kind === "claws") return [[0,0,0,0], [600,.3*r,.12*s,16], [1200,.55*r,-.12*s,-16], [1600,.6*r,0,-30], [1850,r,0,30], [2150,r,0,-25], [end,r,0,0]];
  if (kind === "wclaws") return [[0,0,0,0], [350,-.4*s,0,-12], [650,r,.3*s,22], [900,r,-.25*s,-22], [end,r,0,0]];
  if (kind === "wolfbite") return [[0,0,0,0], [500,-.9*s,.2*s,-10], [750,-.95*s,0,-18], [1000,r,0,22], [end,r,0,0]];
  if (kind === "pounce") return [[0,0,0,0], [500,-.9*s,-.2*s,-10], [750,-.95*s,0,-18], [1000,r+.23*s,0,35], [1300,r+.23*s,0,-10], [end,r+.23*s,0,0]];
  if (kind === "club") return [[0,0,0,0], [700,-.6*s,0,-14], [1150,-.65*s,0,-40], [1350,.7*r,0,-22], [1500,r,0,45], [1900,r,0,30], [end,r,0,0]];
  if (kind === "bow") return [[0,0,0,0], [300,-.3*s,.8*s,-14], [600,-.7*s,-.3*s,10], [900,-.6*s,0,-8],
    [rel,-.8*s,0,-18], [rel+150,-1.3*s,0,14], [2500,-1.1*s,0,0], [end,0,0,0]];
  // Заклинатели: медленный замах, плавный выпад, без прыжков по сторонам.
  if (["fire", "orb", "guide", "missiles", "ray"].includes(kind)) return [[0,0,0,0], [rel-150,-.35*s,0,-9], [rel+150,.3*s,0,10], [rel+600,.05*s,0,0], [end,0,0,0]];
  if (["hadar", "surge", "wind", "falselife", "light", "truestrike", "hand", "dawn", "ward", "burning", "faerie", "hword", "sfaith"].includes(kind)) {
    const t = rel > 1000 ? rel : 800;
    return [[0,0,0,0], [t,-.12*s,0,-7], [t+350,.2*s,0,9], [t+1100,0,0,0], [end,0,0,0]];
  }
  return [[0,0,0,0], [250,-.25*s,0,-10], [600,.45*s,0,14], [1000,.3*s,0,0], [end,0,0,0]];
}
function frames(kind, r, s) {
  const list = route(kind, r, s);
  if (MELEE.includes(kind)) {
    const last = list[list.length - 1], before = list[list.length - 2];
    list[list.length - 1] = [last[0], kind === "pounce" ? before[1] : r, 0, 0];
  }
  return list;
}
function motion(kind, ms, dir, s, reach) {
  const list = frames(kind, reach, s);
  let n = list.findIndex(f => f[0] > ms);
  if (n < 0) n = list.length - 1;
  const p = list[Math.max(0, n - 1)], q = list[n];
  const x = part(ms, p[0], q[0] || 1), k = x * x * (3 - 2 * x), v = i => p[i] + (q[i] - p[i]) * k;
  const hit = HIT[kind] ?? 1e9, h = part(ms, hit, hit + 800), shock = ms < hit ? 0 : (1 - h) ** 2;
  return {
    a: { shift: v(1), side: v(2), tilt: v(3), hop: kind === "sword" && ms < hit && q[1] !== p[1] ? Math.sin(Math.PI * x)
      : kind === "bite" ? 1.3 * Math.sin(Math.PI * part(ms, 600, 900))
      : kind === "goblin" ? 1.5 * Math.sin(Math.PI * part(ms, 1750, 2100))
      : kind === "wolfbite" || kind === "pounce" ? 1.6 * Math.sin(Math.PI * part(ms, 750, 1000))
      : kind === "club" ? 1.8 * Math.sin(Math.PI * part(ms, 1150, 1500))
      : kind === "tongue" ? -0.8 * Math.sin(Math.PI * part(ms, 100, 1000)) : 0 },
    b: kind === "pounce" ? { shift: 0, side: 0, tilt: (Math.cos(dir) >= 0 ? 90 : -90) * ease(part(ms, 1000, 1250)) } : kind === "tongue" ? { shift: -reach * ease(part(ms, 1500, 2250)), side: 0, tilt: 12 * Math.sin(part(ms, 1100, 2300) * 16) } : { shift: s * 0.7 * shock + (shock ? Math.sin(h * 45) * s * 0.08 * (1 - h) : 0), side: 0,
         tilt: (Math.cos(dir) >= 0 ? 32 : -32) * shock * Math.cos(h * 14) }
  };
}
const moved = (o, dir, m) => polar(polar(o, dir, m.shift), dir + Math.PI / 2, m.side);
const reachOf = (a, b, s) => Math.max(0, Math.hypot(b.x - a.x, b.y - a.y) - s * 0.9);

async function effect(kind, a, b, s, dpi, around, element, power) {
  const level = POWER[power] ?? POWER.normal;
  const home = a, reach = reachOf(home, b, s);
  const here = ms => moved(home, Math.atan2(b.y - home.y, b.x - home.x), motion(kind, ms, 0, s, reach).a);
  const dir = Math.atan2(b.y - a.y, b.x - a.x), dist = Math.hypot(b.x - a.x, b.y - a.y);
  const place = (it, at, x, y = x, angle = 0) => {
    it.position = at; it.scale = { x, y }; it.rotation = angle * 180 / Math.PI;
  };
  const sq = (size, width) => size * 1.4 * 200 / (width * dpi);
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
  if (["sword", "surge"].includes(kind)) {
    for (let i = 1; i <= 6; i++) {
      const at = i * (HIT[kind] ?? 1500) / 7;
      sprite(at, at + 320, () => png("glint"), (it, ms) =>
        place(it, here(at), sq(s * 0.9 * (1 - part(ms, at, at + 320)), 256), undefined, i));
    }
  }
  if (kind === "sword") {
    sprite(0, 2400, () => video("slash", 800, 600), (it, ms) => place(it, here(ms), s / dpi * 1.15, undefined, dir));
    glint(1420, polar(here(1420), dir - 1.4, s));
  } else if (kind === "bow") {
    const rel = RELEASE.bow, front = ms => polar(here(Math.min(ms, rel)), dir, s * 0.55);
    const nock = ms => polar(front(ms), dir, -s * 0.22 - (ms < rel ? s * 0.65 * ease(part(ms, 250, 1150)) : 0));
    const arrowAt = ms => {
      if (ms < rel) return polar(nock(ms), dir, s * 0.9);
      const p = part(ms, rel, HIT.bow);
      return mix(polar(front(rel), dir, s * 0.5), b, p + 0.12 * Math.sin(2 * Math.PI * p));
    };
    sprite(0, rel + 350, () => png("bow"), (it, ms) => place(it, front(ms), sq(s * 1.6, 256), undefined, dir));
    sprite(0, rel + 350, () => curve("#fff3d0"), (it, ms) => {
      const root = polar(front(ms), dir, -s * 0.215);
      it.points = [polar(root, dir - 1.5708, s * 1.03), nock(ms), polar(root, dir + 1.5708, s * 1.03)];
    });
    sprite(0, HIT.bow + 700, () => png("arrow"), (it, ms) => place(it, arrowAt(ms), sq(s * 1.4, 256), undefined, dir));
    for (const off of [-0.18, 0, 0.18]) {
      sprite(rel, HIT.bow + 120, () => curve(off ? "#9fd8ff" : "#ffffff"), (it, ms) => {
        it.points = [polar(polar(arrowAt(ms), dir, -s * (off ? 1.2 : 2)), dir + 1.57, off * s), polar(arrowAt(ms), dir + 1.57, off * s)];
      });
    }
    glint(1000, polar(front(1000), dir, s * 0.4));
    spray(b);
  } else if (kind === "fire") {
    const hand = polar(a, dir - 1.2, s * 0.75);
    for (let n = 0; n < 16; n++) {
      sprite(n * 80, n * 80 + 450, () => png("orb_fire"), (it, ms) => {
        const t = part(ms, n * 80, n * 80 + 450);
        place(it, polar(hand, n * 2.4 + t * 2, s * 1.1 * (1 - t)), sq(s * 0.28 * (1 - t * 0.5), 256));
      });
    }
    const rel = 1550, hit = HIT.fire, at = ms => mix(hand, b, part(ms, rel, hit) ** 1.6);
    sprite(0, hit, () => center("charge", 800), (it, ms) => {
      const size = s * (0.3 + 0.55 * ease(part(ms, 0, 1300))) * (1 + 0.04 * Math.sin(ms / 90));
      place(it, at(ms), sq(size, 800), undefined, ms / 200);
    });
    for (let n = 1; n <= 10; n++) sprite(rel + n * 25, hit + n * 25, () => png("orb_fire"), (it, ms) =>
      place(it, at(ms - n * 45), sq(s * (0.6 - n * 0.048), 256)));
    glint(1250, hand);
    // Огонь расходится от точки попадания.
    sprite(hit, hit + 700, () => center("charge", 800), (it, ms) =>
      place(it, b, sq(s * (0.6 + 1.2 * ease(part(ms, hit, hit + 450))) * (1 - part(ms, hit + 350, hit + 700)), 800)));
    for (let n = 0; n < 14; n++) sprite(hit, hit + 750, () => png("orb_fire"), (it, ms) => {
      const t = ease(part(ms, hit, hit + 750));
      place(it, polar(b, n * 0.449, s * (0.4 + 1.6 * t) * (n % 2 ? 1 : 0.7)), sq(s * 0.55 * (1 - t), 256));
    });
  } else if (kind === "hadar") {
    // Подготовка: под заклинателем сгущается тьма. Потом выползают щупальца.
    const under = (name, w) => () => { const it = center(name, w); it.layer = "DRAWING"; return it; };
    sprite(0, END.hadar - 150, under("dark", 600), (it, ms) => {
      const size = 0.8 * s * (1 + 3.5 * ease(ms / 2600)) * (1 - part(ms, 5300, 6000));
      place(it, a, sq(size, 600), undefined, ms / 1500);
    });
    for (const t of [300, 1000, 1800]) glint(t, polar(a, t, s * 0.8));
    sprite(2700, END.hadar, under("hadar", 500), (it, ms) =>
      place(it, a, (s * 0.6 + (s * 0.4 + dpi * 6) * ease(part(ms, 2700, HIT.hadar))) * (1 - part(ms, END.hadar - 900, END.hadar) ** 2) * 200 / (500 * dpi) * 1.25, undefined, -part(ms, END.hadar - 900, END.hadar)));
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
          const c = at(ms), angle = Math.random() * 6.28;
          it.points = [0, 0.4, 0.7, 1.1].map(k => polar(c, angle + (Math.random() - 0.5), s * k));
        });
      }
      sprite(rel, hit + 500, long("arc", 1280, 400), along);
      boom("static", 400, 3);
    } else if (element === "cold") {
      sprite(850, 2700, long("frost", 1280, 320), along);
    } else if (element === "fire") {
      boom("explosion", 800, 1.7);
    } else if (element === "acid") {
      boom("splash", 400, 2);
    } else if (element === "poison") {
      // Плавный ядовитый туман вместо рваной анимации.
      for (let n = 0; n < 12; n++) sprite(n * 60, hit + n * 30, () => png("puff_poison"), (it, ms) => {
        const p = at(ms - n * 40), grow = ease(part(ms, n * 60, n * 60 + 500));
        place(it, p, sq(s * (1.2 - n * 0.05) * grow, 256), undefined, ms / 700 + n);
      });
      for (let n = 0; n < 9; n++) sprite(hit, END.orb, () => png("puff_poison"), (it, ms) => {
        const t = ease(part(ms, hit, END.orb));
        place(it, polar(b, n * 0.7, s * 0.7 * t * (n ? 1 : 0)), sq(s * (0.6 + 0.8 * t) * (1 - part(ms, END.orb - 250, END.orb)), 256), undefined, t + n);
      });
    } else {
      // Ударные волны расходятся из центра цели.
      for (const d of [0, 130, 260]) sprite(hit + d, hit + d + 450, () => png("ring_thunder"), (it, ms) => {
        const t = part(ms, hit + d, hit + d + 450);
        place(it, b, sq(s * (0.25 + 2.5 * ease(t)) * (1 - t ** 4), 256));
      });
    }
    glint(850, hand);
  } else if (kind === "guide") {
    sprite(HIT.guide, END.guide, () => center("guidehit", 320), it => place(it, b, sq(s * 2.6, 320)));
    for (let i = 6; i >= 0; i--) sprite(350 + i * 30, HIT.guide + i * 30, () => png(i ? "puff_gold" : "glint"), (it, ms) => {
      const p = mix(polar(here(ms), dir, s * 0.6), b, part(ms - i * 40, RELEASE.guide, HIT.guide));
      place(it, p, sq(s * (i ? 1.5 - i * 0.16 : 1.9) * ease(part(ms, 350, 1000)), 256), undefined, ms / 200);
    });
  } else if (kind === "mace") {
    sprite(0, END.mace, () => video("mace", 800, 600), (it, ms) => place(it, here(ms), s / dpi * 1.15, undefined, dir));
  } else if (["bless", "charm", "whisper", "wind"].includes(kind)) {
    const width = { bless: 400, charm: 500, whisper: 400, wind: 400 }[kind];
    for (const spot of kind === "bless" ? around : [b]) {
      sprite(0, END[kind], () => center(kind, width), it => place(it, spot, sq(s * (kind === "charm" ? 1.5 : 2.4), width)));
    }
  } else if (kind === "dagger") {
    for (const [t, turn] of [[420, -0.7], [630, 0.7]]) {
      sprite(t, t + 260, () => curve("#ffffff"), (it, ms) => {
        const p = ease(part(ms, t, t + 140));
        it.points = [polar(b, dir + 1.57 + turn, s * 0.7), polar(b, dir - 1.57 + turn, -s * 0.7 + s * 1.4 * p)];
        it.style.strokeWidth = s * 0.09 * (1 - part(ms, t + 120, t + 260));
      });
      spray(b);
    }
  } else if (kind === "bite" || kind === "zombie" || kind === "goblin") {
    const t = HIT[kind] - 220;
    if (kind !== "goblin") sprite(t, t + 1000, () => center("jaws", 400), it => place(it, b, sq(s * 2.2, 400)));
    else {
      sprite(t, HIT.goblin + 350, () => video("slash", 800, 600), it => place(it, here(HIT.goblin), s / dpi * 1.2, undefined, dir));
      // Пыль, когда гоблин шлёпается.
      for (let n = 0; n < 7; n++) sprite(850, 1500, () => png("puff_gold"), (it, ms) => {
        const p = part(ms, 850, 1500);
        place(it, polar(here(900), n * 0.9, s * 0.9 * ease(p)), sq(s * 0.7 * (1 - p), 256));
      });
    }
    spray(b);
  } else if (kind === "tongue") {
    const mouth = ms => polar(here(ms), dir, s * 0.3);
    const prey = ms => moved(b, dir, motion(kind, ms, dir, s, reach).b);
    const out = ms => ease(part(ms, 920, 1100)) * (1 - part(ms, 2300, 2500));
    for (const [color, width] of [["#6e1230", 0.24], ["#f0607e", 0.15]]) {
      sprite(920, 2500, () => curve(color), (it, ms) => {
        const from = mouth(ms), to = mix(from, prey(ms), out(ms));
        const wave = s * 0.35 * (1 - part(ms, 1100, 1500));
        it.points = Array.from({ length: 9 }, (_, i) => {
          const p = mix(from, to, i / 8);
          return polar(p, dir + 1.57, Math.sin(Math.PI * i / 8) * Math.sin(ms / 40 + i) * wave * 0.4);
        });
        it.style.strokeWidth = s * width;
      });
      // Петля вокруг добычи.
      sprite(1100, 2350, () => curve(color), (it, ms) => {
        const c = prey(ms), turns = ease(part(ms, 1100, 1450)) * 13.2;
        it.points = Array.from({ length: 30 }, (_, i) => {
          const angle = dir + 3.14 + turns * i / 29;
          return { x: c.x + Math.cos(angle) * s * 0.58, y: c.y + Math.sin(angle) * s * 0.4 + s * 0.2 * (i / 29 - 0.5) };
        });
        it.style.strokeWidth = s * width * 0.75;
      });
    }
  } else if (kind === "missiles") {
    [-1, 0, 1].forEach((side, n) => {
      const start = 900 + n * 200, land = HIT.missiles + n * 200;
      const hand = polar(a, dir + side * 1.3, s * 0.9);
      const at = ms => {
        const p = part(ms, start, land) ** 1.4;
        return polar(mix(hand, b, p), dir + 1.57, Math.sin(Math.PI * p) * side * s * 1.4);
      };
      for (let i = 5; i >= 0; i--) sprite(250 + n * 150 + i * 25, land + i * 25, () => png("orb_arcane"), (it, ms) =>
        place(it, at(ms - i * 40), sq(s * (0.85 - i * 0.11), 256)));
      sprite(land, land + 300, () => png("impact"), (it, ms) => place(it, b, sq(s * (1 + 2 * ease(part(ms, land, land + 300))), 256), undefined, n));
    });
  } else if (kind === "claws" || kind === "wclaws") {
    for (const [i, t] of [[0, HIT[kind] - 150], [1, HIT[kind] + 150]])
      sprite(t, t + 700, () => center("claws", 400), it => place(it, b, sq(s * 2.1, 400), undefined, dir + 1.57 + (i ? 0.7 : -0.7)));
    spray(b);
  } else if (kind === "wolfbite" || kind === "pounce") {
    sprite(HIT[kind] - 220, HIT[kind] + 800, () => center("jaws", 400), it => place(it, b, sq(s * 2.3, 400), undefined, dir));
    spray(b);
  } else if (kind === "club") {
    sprite(0, 2000, () => png("club"), (it, ms) => {
      const angle = dir - 0.4 - 2.3 * ease(part(ms, 100, 1100)) + 3.2 * part(ms, 1350, 1500) ** 2;
      place(it, polar(here(ms), angle, s * 0.9), sq(s * 2.1 * (1 - part(ms, 1800, 2000)), 256), undefined, angle);
    });
    for (const d of [0, 140]) sprite(HIT.club + d, HIT.club + d + 500, () => png("ring_thunder"), (it, ms) => {
      const t = part(ms, HIT.club + d, HIT.club + d + 500);
      place(it, b, sq(s * (0.5 + 4 * ease(t)) * (1 - t ** 3), 256));
    });
    for (let n = 0; n < 10; n++) sprite(HIT.club, HIT.club + 900, () => png("puff_gold"), (it, ms) => {
      const p = part(ms, HIT.club, HIT.club + 900);
      place(it, polar(b, n * 0.63, s * 1.8 * ease(p)), sq(s * 0.9 * (1 - p), 256));
    });
    spray(b);
  } else if (kind === "ray") {
    sprite(850, 2300, () => item("frost.webm", "video/webm", 1280, 320, { x: 160, y: 160 }),
      it => place(it, a, dist / (4.8 * dpi), s / dpi * 2, dir));
    glint(700, polar(a, dir, s * 0.6));
  } else if (kind === "mbow") {
    const rel = RELEASE.mbow, front = polar(a, dir, s * 0.5);
    const nock = ms => polar(front, dir, -s * 0.2 - (ms < rel ? s * 0.4 * ease(part(ms, 100, 600)) : 0));
    const arrow = ms => { const p = part(ms, rel, HIT.mbow);
      return ms < rel ? polar(nock(ms), dir, s * 0.6) : polar(mix(front, b, p), dir + 1.5708, -Math.sin(Math.PI * p) * s * 0.5); };
    sprite(0, rel + 250, () => png("bow2"), it => place(it, front, sq(s * 1.15, 256), undefined, dir));
    sprite(0, rel + 250, () => curve("#8d8270"), (it, ms) => {
      const root = polar(front, dir, -s * 0.15);
      it.points = [polar(root, dir - 1.5708, s * 0.74), nock(ms), polar(root, dir + 1.5708, s * 0.74)];
    });
    sprite(0, HIT.mbow + 500, () => png("arrow2"), (it, ms) => place(it, arrow(ms), sq(s, 256), undefined, dir));
    spray(b);
  } else if (kind === "cut") {
    const angle = ms => dir + 1.9 - 3.1 * part(ms, 640, 820) ** 2 + 0.5 * ease(part(ms, 0, 600));
    sprite(0, 1300, () => png("cleaver"), (it, ms) =>
      place(it, polar(here(ms), angle(ms), s * 0.65), sq(s * 1.1 * (1 - part(ms, 1100, 1300)), 256), undefined, angle(ms)));
    sprite(660, 1100, () => curve("#e8d8c8"), (it, ms) => {
      const end = Math.min(ms, 820), c = here(ms);
      it.points = Array.from({ length: 10 }, (_, i) => polar(c, angle(660 + (end - 660) * i / 9), s * 1.15));
      it.style.strokeWidth = s * 0.14 * (1 - part(ms, 850, 1100));
    });
    spray(b);
  } else if (kind === "falselife") {
    // Кости слетаются, складываются в сердце и впитываются.
    for (let n = 0; n < 12; n++) sprite(n * 60, 1300, () => png("bone"), (it, ms) => {
      const p = ease(part(ms, n * 60, 1250)), angle = n * 0.5236 + p * 3;
      place(it, polar(a, angle, s * 2.2 * (1 - p)), sq(s * 0.7 * (1 - p * 0.6), 256), undefined, angle * 2);
    });
    sprite(1100, END.falselife, () => png("heart"), (it, ms) => {
      const beat = 1 + 0.18 * Math.max(0, Math.sin((ms - 1100) / 90)) ** 6;
      const size = s * 1.5 * ease(part(ms, 1100, 1500)) * (1 - ease(part(ms, 2300, 2800)));
      place(it, { x: a.x, y: a.y - s * 0.9 * (1 - ease(part(ms, 2200, 2800))) }, sq(size * beat, 256));
    });
  } else if (kind === "light") {
    sprite(0, END.light, () => png("glint"), (it, ms) => place(it, a, sq(s * 1.2 * Math.sin(Math.PI * part(ms, 0, 500)), 256), undefined, ms / 200));
    sprite(400, END.light, () => png("glow"), (it, ms) => place(it, a, sq(s * 3 * ease(part(ms, 400, 1100)) * (1 - part(ms, 1500, 1800)), 256)));
  } else if (kind === "truestrike") {
    const above = { x: a.x, y: a.y - s };
    sprite(0, 1100, () => png("eye"), (it, ms) => place(it, above, sq(s * 1.3 * ease(part(ms, 0, 350)) * (1 - part(ms, 900, 1100)), 256)));
    sprite(700, 1500, () => curve("#a8e4ff"), (it, ms) => {
      it.points = [above, mix(above, b, ease(part(ms, 700, 1000)))];
      it.style.strokeWidth = s * 0.07 * (1 - part(ms, 1200, 1500));
    });
    sprite(1000, END.truestrike, () => png("glint"), (it, ms) => place(it, b, sq(s * (1.8 - 1.2 * ease(part(ms, 1000, 1700))) * (1 - part(ms, 1900, 2200)), 256), undefined, 0.785));
  } else if (kind === "hand") {
    for (let n = 0; n < 8; n++) sprite(0, 900, () => png("orb_cold"), (it, ms) => {
      const p = ease(part(ms, 0, 900));
      place(it, polar(a, n * 0.785 + p * 4, s * 1.4 * (1 - p)), sq(s * 0.45 * (1 - p), 256));
    });
    sprite(600, END.hand, () => png("ring_thunder"), (it, ms) => place(it, a, sq(s * 2.2 * ease(part(ms, 600, 1400)) * (1 - part(ms, 1100, 1400)), 256)));
  } else if (kind === "dawn" || kind === "sfaith") {
    // Луч с неба.
    const spot = kind === "dawn" ? a : b;
    sprite(0, kind === "dawn" ? 1900 : 1500, () => png("beam"), (it, ms) => {
      const k = ease(part(ms, 0, 400)) * (1 - part(ms, kind === "dawn" ? 1500 : 1100, kind === "dawn" ? 1900 : 1500));
      place(it, { x: spot.x, y: spot.y - s * 4 }, sq(s * 2.6 * k, 256), sq(s * 6.6, 256));
    });
    glint(350, spot);
    if (kind === "dawn") {
      // Волна света на 9 метров (6 клеток во все стороны).
      for (const d of [0, 180, 360]) sprite(1400 + d, 2800 + d, () => png("ring_gold"), (it, ms) => {
        const t = part(ms, 1400 + d, 2800 + d);
        place(it, a, sq(dpi * 13 * ease(t) * (1 - t ** 5) / 1.4, 256));
      });
      sprite(1400, 2800, () => png("glow"), (it, ms) => { const t = part(ms, 1400, 2800);
        place(it, a, sq(dpi * 12 * ease(t) * (1 - t) / 0.9, 256)); });
    } else {
      sprite(700, END.sfaith, () => png("shield"), (it, ms) =>
        place(it, { x: b.x, y: b.y - s * 1.5 * (1 - ease(part(ms, 700, 1500))) }, sq(s * 1.5 * ease(part(ms, 700, 1100)) * (1 - part(ms, 2100, 2400)), 256)));
    }
  } else if (kind === "ward") {
    sprite(0, 900, () => png("glint"), (it, ms) => place(it, b, sq(s * 4 * Math.sin(Math.PI * part(ms, 0, 900)), 256), undefined, ms / 600));
    sprite(100, 1100, () => png("glow"), (it, ms) => place(it, b, sq(s * 3 * Math.sin(Math.PI * part(ms, 100, 1100)), 256)));
  } else if (kind === "burning") {
    // Конус 15 футов: три клетки, расширяется от рук.
    for (let n = 0; n < 42; n++) {
      const start = 250 + n * 22, turn = ((n * 0.618) % 1 - 0.5) * 0.93, far = dpi * (2.3 + ((n * 0.37) % 1) * 0.8);
      sprite(start, start + 700, () => png("orb_fire"), (it, ms) => {
        const t = part(ms, start, start + 700);
        place(it, polar(a, dir + turn, s * 0.45 + far * ease(t)), sq((s * 0.3 + dpi * 1.1 * t) * (1 - t ** 3), 256), undefined, n);
      });
    }
  } else if (kind === "faerie") {
    sprite(0, END.faerie, () => png("orb_arcane"), (it, ms) => place(it, mix(a, b, ease(part(ms, 0, 700))), sq(s * 0.7 * (1 - part(ms, 700, 900)), 256)));
    sprite(700, END.faerie, () => png("faerie"), (it, ms) => place(it, b, sq(dpi * 4 * ease(part(ms, 700, 1400)) / 1.4, 256)));
  } else if (kind === "hword") {
    for (let i = 5; i >= 0; i--) sprite(150 + i * 30, 950 + i * 30, () => png(i ? "puff_gold" : "glint"), (it, ms) => {
      const p = part(ms - i * 40, 150, 950);
      place(it, polar(mix(a, b, p), dir + 1.5708, Math.sin(Math.PI * p) * s), sq(s * (1.1 - i * 0.13), 256), undefined, ms / 150);
    });
    sprite(900, END.hword, () => center("heal", 400), it => place(it, b, sq(s * 2.4, 400)));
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
    for (const victim of kind === "hadar" || kind === "dawn" ? around : kind === "burning" || kind === "ward" ? [] : [b]) {
      sprite(at, at + 240, () => png("impact"), (it, ms) =>
        place(it, victim, sq(s * (1.6 + 2 * ease(part(ms, at, at + 240))), 256), undefined, 0.2));
    }
    // Чёрно-белый «кадр удара», как в аниме.
    if (localStorage.getItem("vadim-flash") !== "off") {
      const screen = (mode, alpha) => () => buildEffect().effectType("VIEWPORT")
        .sksl(`half4 main(float2 p) { return half4(0.0, 0.0, 0.0, ${alpha}); }`)
        .blendMode(mode).layer("POINTER").disableHit(true).locked(true).build();
      sprite(at, at + 160, screen("SATURATION", "1.0"), () => {});
      sprite(at, at + 90, screen("OVERLAY", "0.6"), () => {});
    }
  }
  // Многослойный удар на GPU в стиле школы урона.
  const [style, ...color] = STYLES[SCHOOL[element ? "orb_" + element : kind] ?? "holy"];
  const burst = (spot, from, length, width) => sprite(from, from + length, () => buildEffect().effectType("STANDALONE")
      .width(width).height(width).position({ x: spot.x - width / 2, y: spot.y - width / 2 }).sksl(SKSL)
      .uniforms([{ name: "t", value: 0.03 }, { name: "half_", value: width / 2 }, { name: "style", value: style },
        { name: "power", value: 1 }, { name: "color", value: { x: color[0], y: color[1], z: color[2] } }])
      .layer("POINTER").locked(true).disableHit(true).build(),
    (it, ms) => { it.uniforms[0].value = Math.max(0.03, part(ms, from, from + length)); });
  const moment = HIT[kind] ?? 500, strong = power === "crit";
  for (const spot of kind === "hadar" || kind === "bless" || kind === "dawn" ? around : ["burning", "faerie"].includes(kind) ? [] : [b]) {
    const shrink = ["fire", "charm"].includes(kind) || ["fire", "thunder", "acid", "poison"].includes(element) ? 0.4 : 1;
    burst(spot, moment, kind === "orb" ? 1500 : strong ? 900 : 700, s * 4.6 * level.size * shrink);
    if (strong) burst(spot, moment + 140, 800, s * 9 * shrink);
  }
  try {
    const start = performance.now();
    let ms = 0;
    while (ms < END[kind]) {
      ms = warp(performance.now() - start, HIT[kind], level.stop);
      const born = sprites.filter(p => !p.id && ms >= p.from && ms < p.to);
      const made = born.map(p => { const it = p.make(); p.id = it.id; p.update(it, ms); return it; });
      if (made.length) await OBR.scene.local.addItems(made);
      const dead = sprites.filter(p => p.id && !p.gone && ms >= p.to);
      dead.forEach(p => { p.gone = true; });
      if (dead.length) await OBR.scene.local.deleteItems(dead.map(p => p.id));
      const live = new Map(sprites.filter(p => p.id && !p.gone).map(p => [p.id, p]));
      if (live.size) await OBR.scene.local.updateItems([...live.keys()], list => list.forEach(it => live.get(it.id).update(it, ms)));
      await new Promise(r => setTimeout(r, 16));
    }
  } finally {
    await OBR.scene.local.deleteItems(sprites.filter(p => p.id && !p.gone).map(p => p.id));
  }
}

// Токены двигаются временно и сами возвращаются на место.
async function moveTokens(kind, tokens, centers, s, power, lane = 0) {
  const level = POWER[power] ?? POWER.normal;
  const [update, stop] = await OBR.interaction.startItemInteraction(tokens);
  try {
    const start = performance.now(), reach = reachOf(centers[0], centers[1], s);
    let ms = 0;
    while (ms < Math.min(END[kind], 6000)) {
      ms = warp(performance.now() - start, HIT[kind], level.stop);
      update(list => list.forEach((token, i) => {
        const to = centers[i || 1];
        const dir = Math.atan2(to.y - centers[0].y, to.x - centers[0].x);
        const m = motion(kind, ms, dir, s, reach), p = i ? m.b : m.a;
        if (!i && MELEE.includes(kind)) m.a.side += lane * ease(part(ms, 0, HIT[kind]));
        token.position = moved(tokens[i].position, dir, i ? kind === "tongue" || kind === "pounce" ? p : { ...p, shift: p.shift * (kind === "club" ? 1.9 : level.push) } : p);
        token.rotation = tokens[i].rotation + p.tilt;
        const k = 1 + 0.2 * (p.hop ?? 0);
        token.scale = { x: tokens[i].scale.x * k, y: tokens[i].scale.y * k };
      }));
      await new Promise(r => setTimeout(r, 30));
    }
    // Язык действительно перетаскивает цель: сохраняем новое место.
    if (kind === "tongue" && tokens[1]) {
      const dir = Math.atan2(centers[1].y - centers[0].y, centers[1].x - centers[0].x);
      await OBR.scene.items.updateItems([tokens[1].id], list => { list[0].position = polar(tokens[1].position, dir, -reach); });
    } else if (MELEE.includes(kind)) {
      const dir = Math.atan2(centers[1].y - centers[0].y, centers[1].x - centers[0].x);
      const last = frames(kind, reach, s).at(-1);
      await OBR.scene.items.updateItems([tokens[0].id], list => {
        list[0].position = moved(tokens[0].position, dir, { shift: last[1], side: lane });
        if (kind === "pounce") list[0].zIndex = Date.now();
      });
      // Прыжок волка: цель остаётся лежать.
      if (kind === "pounce" && tokens[1]) await OBR.scene.items.updateItems([tokens[1].id], list => { list[0].rotation = tokens[1].rotation + (Math.cos(dir) >= 0 ? 90 : -90); });
    }
  } finally {
    stop();
  }
}

const boundsOf = id => OBR.scene.items.getItemBounds([id]);
const characters = () => OBR.scene.items.getItems(i => i.type === "IMAGE" && ["CHARACTER", "MOUNT"].includes(i.layer));
let recent = "";
async function receive({ kind: full, from, to, by, more, power = "normal", follow = false, lane = 0 }) {
  // Защита от двойного запуска.
  const key = full + from + to;
  if (key === recent) return;
  recent = key;
  setTimeout(() => { recent = ""; }, 400);
  const [raw, element] = full.split("_");
  const kind = ALIAS[raw] ?? raw;
  const all = await characters();
  if (kind === "hand") {
    const dpi = await OBR.scene.grid.getDpi();
    setTimeout(async () => { if (popupAt < Date.now() - 200) { await audio().resume().catch(() => {}); if (audio().state === "running") play(full); } }, 40);
    return effect(kind, more, more, dpi, dpi, [], undefined, "normal");
  }
  const caster = all.find(t => t.id === from), target = all.find(t => t.id === to);
  if (!caster || !target) return;
  const gm = (await OBR.player.getRole()) === "GM";
  if (!gm && (!caster.visible || !target.visible)) return;
  const a = await boundsOf(from), b = await boundsOf(to);
  const s = Math.max(b.width, b.height), dpi = await OBR.scene.grid.getDpi();
  let victims = from === to ? [] : [target], centers = [b.center];
  if (kind === "hadar") {
    victims = []; centers = [];
    for (const t of all) {
      if (t.id === from || !t.visible) continue;
      const box = await boundsOf(t.id);
      const gap = Math.max(Math.abs(box.center.x - a.center.x) - (box.width + a.width) / 2,
        Math.abs(box.center.y - a.center.y) - (box.height + a.height) / 2);
      if (gap <= dpi * 2.25) { victims.push(t); centers.push(box.center); }
    }
  }
  if (kind === "bless" || kind === "dawn") {
    victims = []; centers = [];
    for (const id of more) {
      const t = all.find(x => x.id === id);
      if (t) { centers.push((await boundsOf(id)).center); if (kind === "dawn") victims.push(t); }
    }
  }
  // Для огненных ладоней и волшебного огня цель — точка на карте.
  if (POINT.includes(kind)) { b.center = more; victims = []; centers = [more]; }
  const heard = Date.now();
  setTimeout(async () => {
    if (follow || popupAt >= heard - 100) return;
    await audio().resume().catch(() => {});
    if (audio().state === "running") play(full, power);
  }, 40);
  if (by === OBR.player.id) {
    const fallback = { x: a.center.x + 1, y: a.center.y };
    moveTokens(kind, follow ? [caster] : [caster, ...victims], [a.center, ...(centers.length ? centers : [fallback])], s, power, lane).catch(console.error);
  }
  if (HIT[kind]) setTimeout(() => shake((POWER[power] ?? POWER.normal).shake).catch(console.error), HIT[kind] + 40);
  await effect(kind, a.center, b.center, s, dpi, centers, element, power);
}

async function tokenAt(point) {
  const tokens = await characters();
  for (const t of tokens) {
    const box = await boundsOf(t.id);
    if (point.x >= box.min.x && point.x <= box.max.x && point.y >= box.min.y && point.y <= box.max.y) return t;
  }
}
async function clearLine() {
  const id = line;
  line = null;
  if (id) await OBR.scene.local.deleteItems([id]);
}
let drawing = Promise.resolve();
function drawLine(to) {
  drawing = drawing.then(async () => {
    if (!aim) return;
    const a = (await boundsOf(aim.from)).center, d = Math.atan2(to.y - a.y, to.x - a.x);
    const points = [a, to, polar(to, d + 2.6, 35), to, polar(to, d - 2.6, 35)];
    if (!line) {
      const item = curve("#ff3b30");
      item.points = points;
      line = item.id;
      await OBR.scene.local.addItems([item]);
    } else await OBR.scene.local.updateItems([line], list => { list[0].points = points; });
  }).catch(console.error);
}
// Несколько атакующих: каждый получает свою полосу подхода.
async function launch(message) {
  if (ICON[message.kind]) {
    const { kind, to } = message;
    setTimeout(() => editStatus(st => { st.tokens[to] = [...new Set([...(st.tokens[to] ?? []), kind])]; }), 1800);
  }
  const froms = message.froms;
  const s = froms.length > 1 ? (await boundsOf(message.to)).width : 0;
  for (const [i, from] of froms.entries()) {
    await OBR.broadcast.sendMessage(PLAY, { ...message, from, follow: i > 0, lane: (i - (froms.length - 1) / 2) * s * 1.05 }, { destination: "ALL" });
    if (i < froms.length - 1) await new Promise(r => setTimeout(r, 160));
  }
}
// Волшебная рука: настоящий токен, которым владеет призвавший.
async function summon(point) {
  const spot = await OBR.scene.grid.snapPosition(point, 1, false, true);
  const dpi = await OBR.scene.grid.getDpi(), me = OBR.player.id;
  const old = await OBR.scene.items.getItems(i => i.metadata[HAND] === me);
  if (old.length) await OBR.scene.items.updateItems(old.map(i => i.id), list => { list[0].position = spot; });
  else await OBR.scene.items.addItems([buildImage(
    { url: new URL("hand.png", location.href).href, width: 256, height: 256, mime: "image/png" },
    { dpi: 256, offset: { x: 128, y: 128 } }
  ).position(spot).layer("CHARACTER").name("Волшебная рука").metadata({ [HAND]: me }).build()]);
  await OBR.broadcast.sendMessage(PLAY, { kind: "hand", from: "hand", to: "hand", more: spot }, { destination: "ALL" });
}
// Свет остаётся на токене, пока его не применят повторно.
async function syncLights() {
  if (!(await OBR.scene.isReady())) return;
  const lit = await OBR.scene.items.getItems(i => i.metadata[LIGHT] && i.visible);
  const drawn = await OBR.scene.local.getItems(i => i.metadata[LIGHT]);
  const stale = drawn.filter(d => !lit.some(t => t.id === d.attachedTo));
  if (stale.length) await OBR.scene.local.deleteItems(stale.map(i => i.id));
  const dpi = await OBR.scene.grid.getDpi();
  const fresh = lit.filter(t => !drawn.some(d => d.attachedTo === t.id)).map(t => buildImage(
    { url: new URL("glow.png", location.href).href, width: 256, height: 256, mime: "image/png" },
    { dpi: 256, offset: { x: 128, y: 128 } }
  ).position(t.position).scale({ x: 4, y: 4 }).attachedTo(t.id).disableAttachmentBehavior(["SCALE", "ROTATION"])
    .layer("DRAWING").locked(true).disableHit(true).metadata({ [LIGHT]: true }).build());
  if (fresh.length) await OBR.scene.local.addItems(fresh);
}
// Постоянные эффекты лежат в данных сцены, чтобы их видели все.
const readStatus = async () => (await OBR.scene.getMetadata())[STATUS] ?? { tokens: {}, zones: [] };
async function editStatus(change) {
  const status = await readStatus();
  change(status);
  await OBR.scene.setMetadata({ [STATUS]: status });
}
let zoneTimer = null, flying = [], drawnKey = "";
async function syncStatus() {
  if (!(await OBR.scene.isReady())) return;
  const status = await readStatus(), dpi = await OBR.scene.grid.getDpi();
  const tokens = await OBR.scene.items.getItems(i => status.tokens[i.id]?.length && i.visible);
  const key = JSON.stringify([tokens.map(t => [t.id, status.tokens[t.id], t.scale]), status.zones]);
  if (key === drawnKey) return;
  drawnKey = key;
  clearInterval(zoneTimer);
  const old = await OBR.scene.local.getItems(i => i.metadata[STATUS]);
  if (old.length) await OBR.scene.local.deleteItems(old.map(i => i.id));
  const make = (name, at, scale) => buildImage(
    { url: new URL(name + ".png", location.href).href, width: 256, height: 256, mime: "image/png" },
    { dpi: 256, offset: { x: 128, y: 128 } }
  ).position(at).scale({ x: scale, y: scale }).locked(true).disableHit(true).metadata({ [STATUS]: true });
  const items = [];
  for (const token of tokens) {
    const box = await OBR.scene.items.getItemBounds([token.id]);
    status.tokens[token.id].forEach((flag, i, list) => {
      // Маленький значок над токеном, сам токен не закрывает.
      const at = { x: box.center.x + (i - (list.length - 1) / 2) * box.width * 0.4, y: box.min.y };
      items.push(make(ICON[flag], at, box.width / dpi * 0.42).attachedTo(token.id)
        .disableAttachmentBehavior(["SCALE", "ROTATION"]).layer("ATTACHMENT").build());
    });
  }
  flying = [];
  for (const zone of status.zones) {
    items.push(make("faerie", zone, 4).layer("DRAWING").build());
    for (let n = 0; n < 7; n++) {
      const item = make("butterfly", zone, 0.3).layer("ATTACHMENT").build();
      flying.push({ id: item.id, zone, n });
      items.push(item);
    }
  }
  if (items.length) await OBR.scene.local.addItems(items);
  if (flying.length) zoneTimer = setInterval(() => {
    const t = Date.now() / 1000;
    OBR.scene.local.updateItems(flying.map(f => f.id), list => list.forEach(item => {
      const f = flying.find(x => x.id === item.id);
      if (!f) return;
      const a = t * (0.4 + f.n * 0.07) + f.n * 0.9, r = dpi * (0.5 + (f.n % 4) * 0.4);
      item.position = { x: f.zone.x + Math.cos(a) * r, y: f.zone.y + Math.sin(a * 1.3) * r };
      item.scale = { x: 0.3 * (0.35 + 0.65 * Math.abs(Math.sin(t * 9 + f.n))), y: 0.3 };
    })).catch(() => {});
  }, 90);
}
let statuses = Promise.resolve();
const refreshStatus = () => { statuses = statuses.then(syncStatus).catch(console.error); };
// Выбор целей Сияния рассвета с кнопкой подтверждения.
const CONFIRM = "com.vadim.fx/confirm";
let rings = [];
async function clearRings() {
  await OBR.popover.close(CONFIRM);
  if (rings.length) await OBR.scene.local.deleteItems(rings.map(r => r.id));
  rings = [];
}
async function pick(target) {
  const found = rings.find(r => r.target === target.id);
  if (found) {
    rings = rings.filter(r => r !== found);
    return OBR.scene.local.deleteItems([found.id]);
  }
  const box = await boundsOf(target.id);
  const ring = buildShape().shapeType("CIRCLE").position(box.center).width(box.width * 1.3).height(box.width * 1.3)
    .fillColor("#ffd45e").fillOpacity(0.25).strokeColor("#ffd45e").strokeWidth(6).layer("POINTER").locked(true).disableHit(true).build();
  rings.push({ id: ring.id, target: target.id });
  await OBR.scene.local.addItems([ring]);
}
let lights = Promise.resolve();
const refreshLights = () => { lights = lights.then(syncLights).catch(console.error); };

async function shoot(event) {
  if (!aim || busy) return;
  busy = true;
  if (aim.kind === "burning" || aim.kind === "faerie") {
    const message = { ...aim, to: aim.from, more: event.pointerPosition, by: OBR.player.id };
    aim = null;
    await drawing;
    await clearLine();
    await OBR.broadcast.sendMessage(PLAY, message, { destination: "ALL" });
    if (message.kind === "faerie") setTimeout(() => editStatus(st => { st.zones.push(message.more); }), 1700);
    await OBR.tool.activateTool("rodeo.owlbear.tool/move");
    busy = false;
    return;
  }
  if (aim.kind === "dawn") {
    const target = await tokenAt(event.pointerPosition);
    if (target && target.id !== aim.from) await pick(target);
    busy = false;
    return;
  }
  if (aim.kind === "hand") {
    aim = null;
    await summon(event.pointerPosition).catch(() => OBR.notification.show("Нет прав на создание токена.", "ERROR"));
    await drawing;
    await clearLine();
    await OBR.tool.activateTool("rodeo.owlbear.tool/move");
    busy = false;
    return;
  }
  const target = await tokenAt(event.pointerPosition);
  let ready = target && (ANY.includes(aim.kind) || !aim.froms.includes(target.id));
  if (ready && aim.kind === "bless") {
    // До трёх целей; повторный щелчок по выбранной — наложить на меньшее число.
    const more = (aim.more ??= []);
    const again = more.includes(target.id);
    if (!again) more.push(target.id);
    ready = again || more.length === 3;
    if (!ready) OBR.notification.show(`Выбрано ${more.length} из 3. Повторный щелчок по выбранному накладывает сразу.`);
  }
  if (ready) {
    const message = { ...aim, to: target.id, by: OBR.player.id };
    aim = null;
    await drawing;
    await clearLine();
    await launch(message);
    await OBR.tool.activateTool("rodeo.owlbear.tool/move");
  }
  if (!target) {
    aim = null;
    await drawing;
    await clearLine();
    await OBR.tool.activateTool("rodeo.owlbear.tool/move");
  }
  busy = false;
}

OBR.onReady(async () => {
  preload();
  OBR.scene.onMetadataChange(refreshStatus);
  OBR.scene.items.onChange(refreshStatus);
  OBR.scene.onReadyChange(ready => { if (ready) { drawnKey = ""; refreshStatus(); } });
  refreshStatus();
  OBR.broadcast.onMessage(CONFIRM, async ({ data }) => {
    const more = rings.map(r => r.target);
    if (!aim || aim.kind !== "dawn") return;
    if (data.ok && !more.length) return OBR.notification.show("Сначала отметьте цели щелчком.", "WARNING");
    const message = { ...aim, to: more[0], more, froms: [aim.from], by: OBR.player.id };
    aim = null;
    await clearRings();
    await drawing;
    await clearLine();
    if (data.ok) await launch(message);
    await OBR.tool.activateTool("rodeo.owlbear.tool/move");
  });
  OBR.scene.items.onChange(refreshLights);
  OBR.scene.onReadyChange(ready => { if (ready) refreshLights(); });
  refreshLights();
  OBR.broadcast.onMessage(PLAY, ({ data }) => { receive(data).catch(console.error); });
  await OBR.tool.create({ id: TOOL, icons: [{ icon: path("icon.svg"), label: "Атака" }], defaultMode: MODE });
  await OBR.tool.createMode({
    id: MODE, icons: [{ icon: path("icon.svg"), label: "Выбор цели", filter: { activeTools: [TOOL] } }],
    onToolMove: (_, e) => drawLine(e.pointerPosition),
    onToolDragStart: (_, e) => drawLine(e.pointerPosition),
    onToolDragMove: (_, e) => drawLine(e.pointerPosition),
    onToolDragEnd: (_, e) => { shoot(e); },
    onToolClick: (_, e) => { shoot(e); },
    onDeactivate: () => { aim = null; clearRings(); drawing.then(clearLine); }
  });
  OBR.broadcast.onMessage("com.vadim.fx/aim", async ({ data }) => {
    if (data.kind === "light") {
      await OBR.scene.items.updateItems([data.from], list => { list[0].metadata[LIGHT] = !list[0].metadata[LIGHT]; });
    }
    if (SELF.includes(data.kind)) {
      await OBR.player.deselect();
      for (const [i, from] of data.froms.entries()) await OBR.broadcast.sendMessage(PLAY, { ...data, from, to: from, by: OBR.player.id, follow: i > 0 }, { destination: "ALL" });
      return;
    }
    if (data.kind.startsWith("off-")) {
      const flag = data.kind.slice(4);
      return editStatus(st => {
        if (flag === "faerie") st.zones = [];
        else for (const id in st.tokens) st.tokens[id] = st.tokens[id].filter(x => x !== flag);
      });
    }
    await OBR.tool.activateTool(TOOL);
    aim = data;
    if (data.kind === "dawn") {
      await clearRings();
      await OBR.popover.open({ id: CONFIRM, url: path("confirm.html"), width: 280, height: 62, disableClickAway: true,
        anchorReference: "POSITION", anchorPosition: { left: (await OBR.viewport.getWidth()) / 2, top: 70 },
        transformOrigin: { horizontal: "CENTER", vertical: "TOP" } });
    }
    await OBR.player.deselect();
    OBR.notification.show("Потяните стрелку на цель и отпустите.");
  });
  OBR.contextMenu.create({
    id: "com.vadim.fx/menu",
    icons: [{ icon: path("icon.svg"), label: "Атаковать",
      filter: { every: [{ key: "type", value: "IMAGE" }, { key: "layer", value: "CHARACTER" }] } }],
    embed: { url: path("menu.html"), height: 340 }
  });
});
