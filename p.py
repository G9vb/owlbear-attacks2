import json,math,re
from PIL import Image,ImageDraw,ImageFilter
def rd(f): return open(f,encoding="utf-8").read()
def wr(f,s): open(f,"w",encoding="utf-8").write(s)
def sub(s,a,b):
    assert s.count(a)==1,(a,s.count(a)); return s.replace(a,b)
def art(name,draw,glow,size=512):
    im=Image.new("RGBA",(size,size)); draw(ImageDraw.Draw(im))
    g=Image.new("RGBA",im.size,glow+(0,)); g.putalpha(im.getchannel("A").filter(ImageFilter.GaussianBlur(20))); g.alpha_composite(im)
    g.resize((256,256),Image.LANCZOS).save(name+".png",optimize=True)
def beam(d):
    for w,a in ((150,60),(100,120),(56,220),(22,255)): d.rectangle((256-w//2,20,256+w//2,470),fill=(255,236,160,a) if w>30 else (255,255,255,a))
art("beam",beam,(255,200,60))
def shield(d):
    p=[(120,100),(256,70),(392,100),(380,290),(256,450),(132,290)]
    d.polygon(p,fill=(70,110,200,225)); d.line(p+p[:2],fill=(255,215,110,255),width=26,joint="curve")
    d.rectangle((240,130,272,360),fill=(255,236,170)); d.rectangle((170,200,342,232),fill=(255,236,170))
art("shield",shield,(255,215,100))
def butterfly(d):
    for s in (-1,1):
        d.ellipse((min(256,256+s*190),110,max(256,256+s*190),280),fill=(255,110,200,235))
        d.ellipse((min(256,256+s*140),250,max(256,256+s*140),390),fill=(230,80,220,235))
    d.rounded_rectangle((244,160,268,370),12,fill=(255,230,250))
art("butterfly",butterfly,(255,120,220))
art("faerie",lambda d:d.ellipse((60,60,452,452),fill=(255,120,215,70),outline=(255,170,235,170),width=10),(255,110,210))
def reticle(d):
    d.ellipse((110,110,402,402),outline=(120,255,110,255),width=30)
    for a in range(4):
        x,y=math.cos(a*1.5708),math.sin(a*1.5708); d.line([(256+x*100,256+y*100),(256+x*215,256+y*215)],fill=(120,255,110),width=30)
art("reticle",reticle,(40,200,60))
def love(d):
    pts=[(256+11*16*math.sin(t/40)**3, 250-11*(13*math.cos(t/40)-5*math.cos(t/20)-2*math.cos(3*t/40)-math.cos(t/10))) for t in range(0,252)]
    d.polygon(pts,fill=(255,90,170,245))
art("love",love,(255,100,200))
wr("confirm.html",'<!doctype html><meta charset="utf-8"><style>body{margin:0;display:flex;gap:8px;padding:10px;background:#222533;font:14px system-ui}button{flex:1;border:0;border-radius:6px;padding:10px;background:#4a4f6a;color:#fff;cursor:pointer}#ok{background:#c9972f;color:#111}</style><button id="ok">✔ Применить</button><button id="no">✖ Отмена</button><script type="module" src="confirm.js"></script>')
ver=re.search(r'"(https[^"]+)"',rd("popup.js")).group(1)
wr("confirm.js",f'''import OBR from "{ver}";
OBR.onReady(() => {{
  for (const id of ["ok", "no"]) document.getElementById(id).onclick = () =>
    OBR.broadcast.sendMessage("com.vadim.fx/confirm", {{ ok: id === "ok" }}, {{ destination: "LOCAL" }});
}});
''')

s=rd("background.js")
s=sub(s,'const SELF = [','''const STATUS = "com.vadim.fx/status";
const POINT = ["hand", "burning", "faerie"];
const ANY = ["heal", "bless", "hword", "sfaith", "ward"];
const ICON = { mark: "reticle", charm: "love", sfaith: "shield" };
const SELF = [''')
s=sub(s,"mbow: 1800, cut: 1800,","mbow: 1800, cut: 1800, dawn: 3600, ward: 1500, burning: 2200, faerie: 1800, hword: 2000, sfaith: 2400,")
s=sub(s,"mbow: 950, cut: 800 };","mbow: 950, cut: 800, dawn: 1700, ward: 350, burning: 900 };")
s=sub(s,'"falselife", "light", "truestrike", "hand"].includes(kind)) {','"falselife", "light", "truestrike", "hand", "dawn", "ward", "burning", "faerie", "hword", "sfaith"].includes(kind)) {')
s=sub(s,'  } else if (kind === "surge") {\n','''  } else if (kind === "dawn" || kind === "sfaith") {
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
''')
s=sub(s,'ray: "ice",\n  mbow','ray: "ice", burning: "fire", faerie: "arcane",\n  mbow')
s=sub(s,'if (kind === "bless") {\n    victims = []; centers = [];\n    for (const id of more) centers.push((await boundsOf(id)).center);\n  }',
'''if (kind === "bless" || kind === "dawn") {
    victims = []; centers = [];
    for (const id of more) {
      const t = all.find(x => x.id === id);
      if (t) { centers.push((await boundsOf(id)).center); if (kind === "dawn") victims.push(t); }
    }
  }
  // Для огненных ладоней и волшебного огня цель — точка на карте.
  if (POINT.includes(kind)) { b.center = more; victims = []; centers = [more]; }''')
s=sub(s,'for (const spot of kind === "hadar" || kind === "bless" ? around : [b]) {\n    burst','for (const spot of kind === "hadar" || kind === "bless" || kind === "dawn" ? around : ["burning", "faerie"].includes(kind) ? [] : [b]) {\n    burst')
s=sub(s,'for (const victim of kind === "hadar" ? around : [b]) {','for (const victim of kind === "hadar" || kind === "dawn" ? around : kind === "burning" || kind === "ward" ? [] : [b]) {')
s=sub(s,"async function launch(message) {\n",'''async function launch(message) {
  if (ICON[message.kind]) {
    const { kind, to } = message;
    setTimeout(() => editStatus(st => { st.tokens[to] = [...new Set([...(st.tokens[to] ?? []), kind])]; }), 1800);
  }
''')
s=sub(s,"let lights = Promise.resolve();",'''// Постоянные эффекты лежат в данных сцены, чтобы их видели все.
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
let lights = Promise.resolve();''')
s=sub(s,"{ buildImage, buildCurve, buildEffect }","{ buildImage, buildCurve, buildEffect, buildShape }")
s=sub(s,'  if (aim.kind === "hand") {','''  if (aim.kind === "burning" || aim.kind === "faerie") {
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
  if (aim.kind === "hand") {''')
s=sub(s,'["heal", "bless"].includes(aim.kind) || !','ANY.includes(aim.kind) || !')
s=sub(s,'onDeactivate: () => { aim = null;','onDeactivate: () => { aim = null; clearRings();')
s=sub(s,"    await OBR.tool.activateTool(TOOL);\n    aim = data;",'''    if (data.kind.startsWith("off-")) {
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
    }''')
s=sub(s,"OBR.onReady(async () => {\n  preload();\n",'''OBR.onReady(async () => {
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
''')
wr("background.js",s)

s=rd("sound.js")
s=sub(s,"mbow: 950, cut: 800 };","mbow: 950, cut: 800, dawn: 1700, burning: 900 };")
s=sub(s,'  } else if (kind === "surge") {\n','''  } else if (kind === "dawn") {
    sample("focus.ogg", 0.9, 1); at(300, glint);
    at(1400, () => { sample("smite.ogg", 0.85, 1.4); tone(1.6, 110, 28, 0.9); });
  } else if (kind === "ward") {
    glint(); sample("smite.ogg", 1.8, 0.7);
  } else if (kind === "burning") {
    sample("fire.mp3", 1, 1.3, 2.05, 0.6); at(350, () => sample("fire.mp3", 0.9, 1.3, 3.27));
  } else if (kind === "faerie") {
    sample("harp.ogg", 1.25, 1); at(700, glint);
  } else if (kind === "hword") {
    sample("harp.ogg", 1.8, 0.6); at(850, () => sample(CURE, 1.25, 1));
  } else if (kind === "sfaith") {
    sample("smite.ogg", 0.7, 0.8); at(750, () => { sample("bless.ogg", 1.2, 0.8); tone(0.8, 330, 330, 0.2, "triangle"); });
  } else if (kind === "surge") {
''')
wr("sound.js",s)

s=rd("menu.html")
s=sub(s,'["mace", "🔨 Булава"], ["bless", "🙏 Bless"]]','''["mace", "🔨 Булава"], ["bless", "🙏 Bless"],
    ["dawn", "🌅 Сияние рассвета"], ["ward", "⚡ Защитная вспышка"], ["burning", "🔥 Ладони"], ["faerie", "🦋 Волш. огонь"],
    ["hword", "💬 Лечащее слово"], ["sfaith", "🛡 Щит веры"], ["off-sfaith", "✖ Снять щит"], ["off-faerie", "✖ Снять огонь"]]''')
s=sub(s,'["mark", "🎯 Метка"], ["heal", "✨ Лечение"]]','["mark", "🎯 Метка"], ["heal", "✨ Лечение"], ["off-mark", "✖ Снять метку"]]')
s=sub(s,'["hand", "✋ Волш. рука"]],','["hand", "✋ Волш. рука"], ["off-charm", "✖ Снять очарование"]],')
wr("menu.html",s)
s=rd("background.js"); wr("background.js",sub(s,"height: 270 }","height: 340 }"))
m=json.loads(rd("manifest.json")); m["version"]="16.0.0"; wr("manifest.json",json.dumps(m,ensure_ascii=False,indent=1))
