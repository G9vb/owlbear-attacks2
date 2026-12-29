import OBR, { buildImage, buildCurve } from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import { audio, play } from "./sound.js";
const PLAY = "com.vadim.fx/play", TOOL = "com.vadim.fx/tool", MODE = "com.vadim.fx/aim-mode";
const path = name => new URL(name, location.href).pathname;
// Заранее подгружаем анимации, чтобы первый удар не запаздывал.
["slash", "shot", "bolt"].forEach(n => fetch(n + ".webm").catch(() => {}));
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

const END = { sword: 2500, bow: 2800, fire: 2600 }, HIT = { sword: 1500, bow: 1500, fire: 1650 };
const RELEASE = { sword: 1300, bow: 1200, fire: 1150 }, START = { sword: 0, bow: 850, fire: 900 };
const GLINT = { sword: 1000, bow: 620, fire: 650 };

// Где и как стоят атакующий и цель в момент ms (сдвиг и наклон).
function motion(kind, ms, dir, s) {
  const hit = HIT[kind], release = RELEASE[kind];
  const back = ease(part(ms, 0, 600)) * (1 - part(ms, release, release + 80));
  const lunge = part(ms, release, release + 120) * (1 - ease(part(ms, release + 250, release + 600)));
  const forward = kind === "sword" ? 0.55 : kind === "fire" ? 0.3 : -0.12;
  const k = part(ms, hit, hit + 700), shock = ms < hit ? 0 : (1 - k) ** 2;
  return {
    a: { shift: s * (-0.22 * back + forward * lunge), tilt: -18 * back + (kind === "bow" ? -10 : 18) * lunge },
    b: { shift: s * 0.5 * shock + (shock ? Math.sin(k * 45) * s * 0.06 * (1 - k) : 0),
         tilt: (Math.cos(dir) >= 0 ? 28 : -28) * shock * Math.cos(k * 14) }
  };
}

async function effect(kind, a, b, s, dpi) {
  const dir = Math.atan2(b.y - a.y, b.x - a.x), dist = Math.hypot(b.x - a.x, b.y - a.y);
  const place = (it, at, x, y = x, angle = 0) => {
    it.position = at; it.scale = { x, y }; it.rotation = angle * 180 / Math.PI;
  };
  const added = [];
  const add = async it => { added.push(it.id); await OBR.scene.local.addItems([it]); return it.id; };
  const glint = await add(png("glint"));
  const bow = kind === "bow" ? await add(png("bow")) : null;
  const string = kind === "bow" ? await add(curve("#f4ead0")) : null;
  const orb = kind === "fire" ? await add(png("fire")) : null;
  let clip = null;
  try {
    const start = performance.now();
    let ms = 0;
    while (ms < END[kind]) {
      ms = performance.now() - start;
      if (!clip && ms >= START[kind]) {
        const it = kind === "sword" ? video("slash", 800, 600) : video(kind === "bow" ? "shot" : "bolt", 1600, 400);
        if (kind === "sword") place(it, a, s / dpi * 1.15, s / dpi * 1.15, dir);
        else place(it, a, dist / (6 * dpi), s / dpi * 1.7, dir);
        clip = await add(it);
      }
      const front = polar(a, dir, s * 0.55), pull = s * 0.55 * ease(part(ms, 100, 750));
      const nock = polar(front, dir, -s * 0.1 - (ms < RELEASE.bow ? pull : 0));
      const ready = polar(a, dir - 1.6 + 0.5 * Math.sin(ms / 160), s * 0.85);
      const spark = kind === "sword" ? polar(a, dir - 1.4, s) : kind === "bow" ? polar(nock, dir, s) : ready;
      const g = part(ms, GLINT[kind], GLINT[kind] + 260);
      await OBR.scene.local.updateItems(added, list => list.forEach(it => {
        if (it.id === glint) place(it, spark, s * 1.2 * Math.sin(Math.PI * g) / dpi * 0.78, undefined, g * 1.5);
        if (it.id === bow) place(it, front, ms < 1500 ? s * 1.4 / dpi * 0.78 : 0, undefined, dir);
        if (it.id === string) {
          it.points = [polar(front, dir - 2.05, s * 0.55), nock, polar(front, dir + 2.05, s * 0.55)];
          it.style.strokeOpacity = ms < 1500 ? 1 : 0;
        }
        if (it.id === orb) {
          const size = ms < START.fire ? s * (0.25 + 0.6 * ease(part(ms, 0, 800))) * (1 + 0.1 * Math.sin(ms / 40)) : 0;
          place(it, ready, size / dpi * 0.78, undefined, ms / 120);
        }
      }));
      await new Promise(r => setTimeout(r, 16));
    }
  } finally {
    await OBR.scene.local.deleteItems(added);
  }
}

// Токены двигаются временно и сами возвращаются на место.
async function moveTokens(kind, tokens, a, b, s) {
  const dir = Math.atan2(b.y - a.y, b.x - a.x);
  const [update, stop] = await OBR.interaction.startItemInteraction(tokens);
  try {
    const start = performance.now();
    let ms = 0;
    while (ms < END[kind]) {
      ms = performance.now() - start;
      const m = motion(kind, ms, dir, s);
      update(list => [m.a, m.b].forEach((p, i) => {
        list[i].position = polar(tokens[i].position, dir, p.shift);
        list[i].rotation = tokens[i].rotation + p.tilt;
      }));
      await new Promise(r => setTimeout(r, 30));
    }
  } finally {
    stop();
  }
}

const boundsOf = id => OBR.scene.items.getItemBounds([id]);
async function receive({ kind, from, to, by }) {
  const tokens = await OBR.scene.items.getItems([from, to]);
  if (tokens.length < 2) return;
  if ((await OBR.player.getRole()) !== "GM" && tokens.some(t => !t.visible)) return;
  const ordered = [from, to].map(id => tokens.find(t => t.id === id));
  const [a, b] = await Promise.all([boundsOf(from), boundsOf(to)]);
  const s = Math.max(b.width, b.height), dpi = await OBR.scene.grid.getDpi();
  const heard = Date.now();
  setTimeout(async () => {
    if (popupAt >= heard - 100) return;
    await audio().resume().catch(() => {});
    if (audio().state === "running") play(kind);
  }, 40);
  if (by === OBR.player.id) moveTokens(kind, ordered, a.center, b.center, s).catch(console.error);
  await effect(kind, a.center, b.center, s, dpi);
}

async function tokenAt(point) {
  const tokens = await OBR.scene.items.getItems(i => i.type === "IMAGE" && ["CHARACTER", "MOUNT"].includes(i.layer));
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
  if (target && target.id !== aim.from) {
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
    await OBR.tool.activateTool(TOOL);
    aim = data;
    await OBR.player.deselect();
    OBR.notification.show("Потяните стрелку на цель и отпустите.");
  });
  OBR.contextMenu.create({
    id: "com.vadim.fx/menu",
    icons: [{ icon: path("icon.svg"), label: "Атаковать",
      filter: { max: 1, every: [{ key: "type", value: "IMAGE" }, { key: "layer", value: "CHARACTER" }] } }],
    embed: { url: path("menu.html"), height: 48 }
  });
});
