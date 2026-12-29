import OBR, { buildImage, buildCurve, buildEffect } from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import { audio, play, preload } from "./sound.js";
const PLAY = "com.vadim.fx/play", TOOL = "com.vadim.fx/tool", MODE = "com.vadim.fx/aim-mode";
const path = name => new URL(name, location.href).pathname;
// Заранее подгружаем анимации, чтобы первый удар не запаздывал.
["slash", "bolt", "charge", "hadar", "mark", "markloop", "heal"].forEach(n => fetch(n + ".webm").catch(() => {}));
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

const END = { sword: 2500, bow: 2500, fire: 2900, hadar: 1800, mark: 5000, heal: 2600 };
const HIT = { sword: 1650, bow: 1380, fire: 1950, hadar: 350 };
const RELEASE = { sword: 1400, bow: 1200, fire: 1350, hadar: 150 };

// Где и как стоят атакующий и цель в момент ms (сдвиг и наклон).
function motion(kind, ms, dir, s) {
  const hit = HIT[kind] ?? 1e9, release = RELEASE[kind] ?? 1e9;
  const back = ease(part(ms, 0, 600)) * (1 - part(ms, release, release + 80));
  const lunge = part(ms, release, release + 120) * (1 - ease(part(ms, release + 250, release + 600)));
  const forward = kind === "sword" ? 0.55 : kind === "fire" ? 0.3 : kind === "hadar" ? 0 : -0.12;
  const k = part(ms, hit, hit + 700), shock = ms < hit ? 0 : (1 - k) ** 2;
  return {
    a: { shift: s * (-0.22 * back + forward * lunge), tilt: -18 * back + (kind === "bow" ? -10 : 18) * lunge },
    b: { shift: s * 0.5 * shock + (shock ? Math.sin(k * 45) * s * 0.06 * (1 - k) : 0),
         tilt: (Math.cos(dir) >= 0 ? 28 : -28) * shock * Math.cos(k * 14) }
  };
}

async function effect(kind, a, b, s, dpi, around) {
  const dir = Math.atan2(b.y - a.y, b.x - a.x), dist = Math.hypot(b.x - a.x, b.y - a.y);
  const place = (it, at, x, y = x, angle = 0) => {
    it.position = at; it.scale = { x, y }; it.rotation = angle * 180 / Math.PI;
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
  if (kind === "sword") {
    sprite(0, 2400, () => video("slash", 800, 600), it => place(it, a, s / dpi * 1.15, undefined, dir));
    glint(1100, polar(a, dir - 1.4, s));
  } else if (kind === "bow") {
    const front = polar(a, dir, s * 0.55);
    const nockAt = ms => polar(front, dir, -s * 0.1 - (ms < 1200 ? s * 0.6 * ease(part(ms, 100, 800)) : 0));
    sprite(0, 1600, () => png("bow"), it => place(it, front, sq(s * 1.5, 256), undefined, dir));
    sprite(0, 1600, () => curve("#fff3d0"), (it, ms) => {
      it.points = [polar(front, dir - 2.05, s * 0.62), nockAt(ms), polar(front, dir + 2.05, s * 0.62)];
    });
    // Своя стрела: лежит на тетиве всё натяжение и летит ровно со звуком.
    const arrowAt = ms => ms < 1200 ? polar(nockAt(ms), dir, s * 0.65) : mix(polar(front, dir, s * 0.5), b, part(ms, 1200, HIT.bow));
    sprite(0, HIT.bow + 700, () => png("arrow"), (it, ms) => place(it, arrowAt(ms), sq(s * 1.35, 256), undefined, dir));
    sprite(1200, HIT.bow + 120, () => curve("#fff3d0"), (it, ms) => {
      it.points = [polar(arrowAt(ms), dir, -s * 1.6 * (1 - part(ms, HIT.bow, HIT.bow + 120))), arrowAt(ms)];
    });
    glint(650, polar(front, dir, s * 0.4));
    spray(b);
  } else if (kind === "fire") {
    const hand = polar(a, dir - 1.2, s * 0.75);
    sprite(0, 1200, () => center("charge", 800), (it, ms) => {
      const size = s * (0.5 + 2 * ease(part(ms, 0, 1000))) * (1 + 0.08 * Math.sin(ms / 45));
      place(it, hand, sq(size, 800), undefined, ms / 250);
    });
    glint(940, hand);
    sprite(1200, 2750, () => video("bolt", 1600, 400), it => place(it, a, dist / (6 * dpi), s / dpi * 1.9, dir));
  } else if (kind === "hadar") {
    // Под токенами (слой DRAWING), резко расползается в стороны.
    sprite(0, END.hadar, () => { const it = center("hadar", 500); it.layer = "DRAWING"; return it; },
      (it, ms) => place(it, a, sq(s * (1 + 4.5 * ease(ms / 280)), 500)));
    around.forEach(spray);
  } else if (kind === "mark") {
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
    // Чёрно-белый «кадр удара», как в аниме.
    if (localStorage.getItem("vadim-flash") !== "off") {
      const screen = (mode, alpha) => () => buildEffect().effectType("VIEWPORT")
        .sksl(`half4 main(float2 p) { return half4(0.0, 0.0, 0.0, ${alpha}); }`)
        .blendMode(mode).layer("POINTER").disableHit(true).locked(true).build();
      sprite(at, at + 160, screen("SATURATION", "1.0"), () => {});
      sprite(at, at + 90, screen("OVERLAY", "0.6"), () => {});
    }
  }
  try {
    const start = performance.now();
    let ms = 0;
    while (ms < END[kind]) {
      ms = performance.now() - start;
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
async function moveTokens(kind, tokens, centers, s) {
  const [update, stop] = await OBR.interaction.startItemInteraction(tokens);
  try {
    const start = performance.now();
    let ms = 0;
    while (ms < Math.min(END[kind], 2900)) {
      ms = performance.now() - start;
      update(list => list.forEach((token, i) => {
        const dir = Math.atan2(centers[i || 1].y - centers[0].y, centers[i || 1].x - centers[0].x);
        const m = motion(kind, ms, dir, s), p = i ? m.b : m.a;
        token.position = polar(tokens[i].position, dir, p.shift);
        token.rotation = tokens[i].rotation + p.tilt;
      }));
      await new Promise(r => setTimeout(r, 30));
    }
  } finally {
    stop();
  }
}

const boundsOf = id => OBR.scene.items.getItemBounds([id]);
const characters = () => OBR.scene.items.getItems(i => i.type === "IMAGE" && ["CHARACTER", "MOUNT"].includes(i.layer));
async function receive({ kind, from, to, by }) {
  const all = await characters();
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
      if (Math.hypot(box.center.x - a.center.x, box.center.y - a.center.y) <= dpi * 2.5) { victims.push(t); centers.push(box.center); }
    }
  }
  const heard = Date.now();
  setTimeout(async () => {
    if (popupAt >= heard - 100) return;
    await audio().resume().catch(() => {});
    if (audio().state === "running") play(kind);
  }, 40);
  if (by === OBR.player.id && HIT[kind]) {
    const fallback = { x: a.center.x + 1, y: a.center.y };
    moveTokens(kind, [caster, ...victims], [a.center, ...(centers.length ? centers : [fallback])], s).catch(console.error);
  }
  await effect(kind, a.center, b.center, s, dpi, centers);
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
async function shoot(event) {
  if (!aim || busy) return;
  busy = true;
  const target = await tokenAt(event.pointerPosition);
  if (target && (aim.kind === "heal" || target.id !== aim.from)) {
    const message = { ...aim, to: target.id, by: OBR.player.id };
    aim = null;
    await drawing;
    await clearLine();
    await OBR.broadcast.sendMessage(PLAY, message, { destination: "ALL" });
    await OBR.tool.activateTool("rodeo.owlbear.tool/move");
  }
  busy = false;
}

OBR.onReady(async () => {
  preload();
  OBR.broadcast.onMessage(PLAY, ({ data }) => { receive(data).catch(console.error); });
  await OBR.tool.create({ id: TOOL, icons: [{ icon: path("icon.svg"), label: "Атака" }], defaultMode: MODE });
  await OBR.tool.createMode({
    id: MODE, icons: [{ icon: path("icon.svg"), label: "Выбор цели", filter: { activeTools: [TOOL] } }],
    onToolMove: (_, e) => drawLine(e.pointerPosition),
    onToolDragStart: (_, e) => drawLine(e.pointerPosition),
    onToolDragMove: (_, e) => drawLine(e.pointerPosition),
    onToolDragEnd: (_, e) => { shoot(e); },
    onToolClick: (_, e) => { shoot(e); },
    onDeactivate: () => { aim = null; drawing.then(clearLine); }
  });
  OBR.broadcast.onMessage("com.vadim.fx/aim", async ({ data }) => {
    if (data.kind === "hadar") {
      await OBR.player.deselect();
      return OBR.broadcast.sendMessage(PLAY, { ...data, to: data.from, by: OBR.player.id }, { destination: "ALL" });
    }
    await OBR.tool.activateTool(TOOL);
    aim = data;
    await OBR.player.deselect();
    OBR.notification.show("Потяните стрелку на цель и отпустите.");
  });
  OBR.contextMenu.create({
    id: "com.vadim.fx/menu",
    icons: [{ icon: path("icon.svg"), label: "Атаковать",
      filter: { max: 1, every: [{ key: "type", value: "IMAGE" }, { key: "layer", value: "CHARACTER" }] } }],
    embed: { url: path("menu.html"), height: 100 }
  });
});
