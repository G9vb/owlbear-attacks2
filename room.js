import OBR, { buildCurve } from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import {
  acceptsSelf, AIM, allowedAttack, AUDIO, END, HIT, isMonster, isToken, MONSTER_PLAY, PLAY, POWER, selfCast, urlFor,
} from "./catalog.js?v=11.2.0";
import { audio, audioReady, play, preload, stopAllSounds, stopSound } from "./sound.js?v=11.2.0";
import { GRAPPLE, PULL_END, planTongue, sameTransform, toadGrapple } from "./toad.js?v=11.2.0";

const TOOL = "com.vadim.fx/tool";
const MODE = "com.vadim.fx/aim-mode";
const MOVE = "rodeo.owlbear.tool/move";
const icon = urlFor("icon.svg").pathname;
const local = (channel, data) => OBR.broadcast.sendMessage(channel, data, { destination: "LOCAL" });
const log = error => console.warn("Атаки:", error);
const notice = text => { void Promise.resolve(OBR.notification.show(text)).catch(log); };
const isId = value => typeof value === "string" && value.length > 0 && value.length <= 128;
const isVisible = (item, gm) => isToken(item) && (gm || item.visible !== false);
const scale = (bounds, dpi) => Math.min(dpi * 5, Math.max(dpi * .30, Math.max(bounds.width, bounds.height)));

function waitUntil(at, signal) {
  return new Promise(resolve => {
    if (signal.aborted) { resolve(); return; }
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, Math.max(0, at - Date.now()));
    signal.addEventListener("abort", finish, { once: true });
  });
}

function registerMenu(monster = false) {
  const every = [{ key: "type", value: "IMAGE" }, { key: "layer", value: "CHARACTER" }];
  const filter = monster ? { max: 1, every, roles: ["GM"] } : { max: 1, every };
  const label = monster ? "Удары монстров" : "Атаковать";
  const url = urlFor(monster ? "monsters.html" : "menu.html");
  return OBR.contextMenu.create({
    id: monster ? "com.vadim.fx/monsters-menu" : "com.vadim.fx/menu",
    icons: [{ icon, label, filter }],
    embed: { url: url.pathname + url.search, height: monster ? 127 : 175 },
  });
}

async function boundsOf(id) {
  const b = await OBR.scene.items.getItemBounds([id]);
  if (!b || !Number.isFinite(b.center?.x) || !Number.isFinite(b.center?.y) ||
      !Number.isFinite(b.width) || !Number.isFinite(b.height) || b.width <= 0 || b.height <= 0) {
    throw new Error("Границы токена недоступны.");
  }
  return b;
}

async function targetAt(event, gm, exclude) {
  if (isVisible(event.target, gm) && event.target.id !== exclude) {
    const [current] = await OBR.scene.items.getItems([event.target.id]);
    if (isVisible(current, gm) && await boundsOf(current.id).catch(() => null)) return current;
  }
  const p = event.pointerPosition;
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
  const candidates = await OBR.scene.items.getItems(item => isVisible(item, gm) && item.id !== exclude);
  candidates.sort((a, b) => (a.layer === "MOUNT") - (b.layer === "MOUNT") || b.zIndex - a.zIndex);
  const boxes = await Promise.allSettled(candidates.map(item => boundsOf(item.id)));
  return candidates.find((_, i) => {
    const b = boxes[i]?.value;
    return b && p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y;
  });
}

function arrow(from, to, size) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const wing = sign => ({ x: to.x + Math.cos(angle + sign * 2.6) * size, y: to.y + Math.sin(angle + sign * 2.6) * size });
  return [from, to, wing(-1), to, wing(1)];
}

function cancelOnScene(job) {
  job.controller.abort();
  clearTimeout(job.shake);
  stopSound(job.id);
  void local(AUDIO, { type: "stop", id: job.id }).catch(log);
}

export function startRoom({ effect, moveTokens, shake, warmMedia }) {
  // The native right-click menu is registered independently of sound, the tool and scene readiness.
  void Promise.resolve(registerMenu()).catch(log);
  void Promise.resolve(registerMenu(true)).catch(log);

  const own = OBR.player.getConnectionId().catch(() => undefined);
  const active = new Map();
  const recent = new Map();
  let sceneEpoch = 0;
  let order = 0;
  let aim;
  let unlocking;

  async function releaseTongue(items) {
    const epoch = sceneEpoch;
    const selected = items[0];
    const held = toadGrapple(selected);
    if (!held?.id || !await OBR.scene.isReady() || await OBR.player.getRole() !== "GM" || epoch !== sceneEpoch) return;
    let released = false;
    await OBR.scene.items.updateItems([selected.id], ([target]) => {
      const grip = toadGrapple(target);
      if (epoch !== sceneEpoch || !isToken(target) || grip?.id !== held.id) return;
      target.locked = grip.wasLocked === true;
      delete target.metadata[GRAPPLE];
      released = true;
    });
    if (released) notice("Цель освобождена от языка жабы.");
  }

  void OBR.contextMenu.create({
    id: "com.vadim.fx/release-toad-grapple",
    icons: [{ icon, label: "Освободить от языка", filter: { max: 1, roles: ["GM"], every: [
      { key: "type", value: "IMAGE" }, { key: ["metadata", GRAPPLE, "held"], value: true },
    ] } }],
    onClick: ({ items }) => {
      void releaseTongue(items).catch(error => { log(error); notice("Не удалось освободить цель. Попробуйте ещё раз."); });
    },
  }).catch(log);

  async function applyTongue(job, epoch, caster, target, plan, at) {
    const { signal } = job.controller;
    await waitUntil(at, signal);
    if (signal.aborted || epoch !== sceneEpoch || !await OBR.scene.isReady() ||
        await OBR.player.getRole() !== "GM" || signal.aborted || epoch !== sceneEpoch) return;
    let applied = false;
    await OBR.scene.items.updateItems([caster.id, target.id], items => {
      const actor = items.find(item => item.id === caster.id);
      const victim = items.find(item => item.id === target.id);
      if (signal.aborted || epoch !== sceneEpoch || !isToken(actor) || !isToken(victim) ||
          !sameTransform(actor, caster) || !sameTransform(victim, target) || toadGrapple(victim)?.held) return;
      if (plan.travel > .01) victim.position = { x: target.position.x + plan.offset.x, y: target.position.y + plan.offset.y };
      victim.metadata[GRAPPLE] = { id: job.id, held: true, wasLocked: victim.locked === true };
      victim.locked = true;
      applied = true;
    });
    if (!signal.aborted && epoch === sceneEpoch) notice(applied ?
      (plan.travel > .01 ? "Жаба притянула и удерживает цель." : "Жаба удерживает цель рядом.") :
      "Захват сорвался. Жаба или цель уже сместилась, исчезла или находится в захвате.");
  }

  function tryAudio() {
    if (audioReady()) return Promise.resolve(true);
    if (!unlocking) {
      unlocking = Promise.resolve().then(() => audio().resume()).then(audioReady, () => false)
        .finally(() => { unlocking = null; });
    }
    return unlocking;
  }

  async function cueAudio(event, signal) {
    await Promise.race([tryAudio(), new Promise(resolve => setTimeout(resolve, 55))]);
    if (signal.aborted) return;
    if (audioReady()) play(event.kind, event.power, event.startAt, event.id);
    else await local(AUDIO, { type: "play", event });
  }

  async function receive(data, sender, monsterChannel = false) {
    if (!data || !allowedAttack(data.kind) || !isId(data.from) || !isId(data.to)) return;
    const monster = isMonster(data.kind);
    if (monster !== monsterChannel || (!acceptsSelf(data.kind) && data.from === data.to)) return;
    const epoch = sceneEpoch;
    if (!await OBR.scene.isReady() || epoch !== sceneEpoch) return;
    const ownId = await own;
    const here = Boolean(sender && sender === ownId);
    const gm = await OBR.player.getRole() === "GM";
    if (monster) {
      const permitted = here ? gm : (await OBR.party.getPlayers()).some(player => player.connectionId === sender && player.role === "GM");
      if (!permitted) return;
    }
    const id = isId(data.id) ? data.id : [sender, data.kind, data.from, data.to].join("/");
    const now = Date.now();
    for (const [key, until] of recent) if (until < now) recent.delete(key);
    if (recent.has(id) || active.size >= 4) return;
    recent.set(id, now + (data.id ? 9000 : 430));
    const power = Object.hasOwn(POWER, data.power) ? data.power : "normal";
    const [kind, element] = data.kind.split("_");
    const [all, rawDpi] = await Promise.all([OBR.scene.items.getItems(isToken), OBR.scene.grid.getDpi()]);
    const dpi = Number.isFinite(rawDpi) && rawDpi > 0 ? rawDpi : 150;
    const caster = all.find(item => item.id === data.from), target = all.find(item => item.id === data.to);
    if (!isVisible(caster, gm) || !isVisible(target, gm)) return;
    const [a, b] = await Promise.all([boundsOf(data.from), boundsOf(data.to)]);
    const tonguePlan = kind === "toadTongue" ? planTongue(a, b, dpi) : null;
    if (tonguePlan && here && toadGrapple(target)?.held) {
      notice("Цель уже удерживается языком.");
      return;
    }
    let victims = data.from === data.to ? [] : [target];
    let centers = [b.center];
    if (kind === "hadar" || kind === "bless") {
      const more = Array.isArray(data.more) ? [...new Set(data.more.filter(isId))].slice(0, 3) : [target.id];
      const targets = kind === "hadar" ? all.filter(t => t.id !== caster.id && t.visible !== false) :
        more.flatMap(id => all.filter(t => t.id === id && isVisible(t, gm)));
      const positions = await Promise.allSettled(targets.map(t => boundsOf(t.id)));
      const matched = targets.flatMap((t, i) => {
        const center = positions[i]?.value?.center;
        if (!center || (kind === "hadar" && Math.hypot(center.x - a.center.x, center.y - a.center.y) > dpi * 2.5)) return [];
        return [{ t, center }];
      });
      victims = kind === "hadar" ? matched.map(({ t }) => t) : [];
      centers = matched.map(({ center }) => center);
    }
    if (epoch !== sceneEpoch || active.size >= 4) return;
    const moving = [caster, ...victims];
    if (here && [...active.values()].some(job => job.from === caster.id ||
        (tonguePlan || job.tongue) && moving.some(item => job.movingIds.has(item.id)))) {
      notice("Атакующий или цель ещё участвует в предыдущей атаке.");
      return;
    }
    const sync = data.startAt - Date.now();
    const startAt = Number.isFinite(sync) && sync > -350 && sync < 1400 ? data.startAt : Date.now() + 80;
    const job = { id, from: caster.id, tongue: Boolean(tonguePlan),
      movingIds: new Set(moving.map(item => item.id)), controller: new AbortController() };
    const { signal } = job.controller;
    active.set(id, job);
    const aSize = scale(a, dpi), s = scale(b, dpi);
    const positions = [a.center, ...(centers.length ? centers : [{ x: a.center.x + 1, y: a.center.y }])];
    const privateShot = gm && moving.some(item => item.visible === false) || target.visible === false;
    const movements = here && !privateShot ?
      moveTokens(kind, moving, positions, s, aSize, power, startAt, signal, tonguePlan).catch(log) : Promise.resolve();
    // The interaction only previews the slide. The initiating GM commits the shared token once.
    const pulled = tonguePlan && here ?
      applyTongue(job, epoch, caster, target, tonguePlan, startAt + PULL_END + POWER[power].stop)
        .catch(error => { log(error); if (!signal.aborted) notice("Не удалось переместить цель. Повторите захват."); }) :
      Promise.resolve();
    void cueAudio({ id, kind: data.kind, power, startAt }, signal).catch(log);
    if (HIT[kind]) job.shake = setTimeout(() => { void shake(POWER[power].shake, signal).catch(log); },
      Math.max(0, startAt + HIT[kind] - Date.now()));
    try {
      await effect(kind, a.center, b.center, s, aSize, dpi, centers, element, power, startAt, signal, tonguePlan);
    } catch (error) {
      if (!tonguePlan) cancelOnScene(job);
      log(error);
    } finally {
      await pulled;
      job.controller.abort();
      clearTimeout(job.shake);
      await movements;
      if (active.get(id) === job) active.delete(id);
    }
  }

  async function publish(command, to, chosen = []) {
    if ([...active.values()].some(job => job.from === command.from)) {
      notice("Этот токен ещё завершает предыдущую атаку.");
      return;
    }
    const channel = isMonster(command.kind) ? MONSTER_PLAY : PLAY;
    const caller = await own;
    const role = await OBR.player.getRole();
    if (channel === MONSTER_PLAY && role !== "GM") return;
    const event = { id: crypto.randomUUID(), kind: command.kind, from: command.from, to, power: command.power,
      more: chosen, by: OBR.player.id, startAt: Date.now() + 260 };
    const ids = [...new Set([event.from, event.to, ...chosen])];
    const items = await OBR.scene.items.getItems(ids);
    if (!ids.every(id => items.some(item => item.id === id && isVisible(item, role === "GM")))) {
      notice("Атакующий или цель больше недоступны.");
      return;
    }
    if (command.epoch !== sceneEpoch || !await OBR.scene.isReady() || command.epoch !== sceneEpoch) return;
    event.startAt = Date.now() + 260;
    const privateShot = items.some(item => item.visible === false);
    try {
      await OBR.broadcast.sendMessage(channel, event, { destination: privateShot ? "LOCAL" : "ALL" });
    } catch (error) {
      log(error);
      notice("Рассылка в комнату прервалась. Атака запускается локально.");
      await receive(event, caller, channel === MONSTER_PLAY);
    }
  }

  async function clearAim(restore) {
    const state = aim;
    if (!state) return;
    aim = null;
    clearTimeout(state.paintTimer);
    await state.paint;
    if (state.line) await OBR.scene.local.deleteItems([state.line]).catch(log);
    if (restore && !aim && await OBR.tool.getActiveTool() === TOOL && !aim) {
      await OBR.tool.activateTool(state.previous && state.previous !== TOOL ? state.previous : MOVE);
    }
  }

  function point(p) {
    const state = aim;
    if (!state || !p) return;
    state.point = p;
    if (state.paintTimer || state.paint) return;
    state.paintTimer = setTimeout(() => {
      state.paintTimer = null;
      const last = state.point;
      state.point = null;
      if (aim !== state) return;
      const points = arrow(state.center, last, Math.max(11, Math.min(39, state.dpi * .22)));
      state.paint = (async () => {
        if (state.line) {
          await OBR.scene.local.updateItems([state.line], items => { if (items[0]) items[0].points = points; });
        } else {
          const line = buildCurve().points(points).tension(0).closed(false).strokeColor("#ff3b30").strokeWidth(5)
            .strokeOpacity(1).fillOpacity(0).layer("POINTER").locked(true).disableHit(true).build();
          state.line = line.id;
          try {
            await OBR.scene.local.addItems([line]);
          } catch (error) {
            try {
              await OBR.scene.local.deleteItems([line.id]);
              state.line = null;
            } catch (cleanup) { log(cleanup); }
            throw error;
          }
        }
      })().catch(log).finally(() => {
        state.paint = null;
        if (aim === state && state.point) point(state.point);
      });
    }, 27);
  }

  async function pick(event) {
    const state = aim;
    if (!state || state.busy) return;
    state.busy = true;
    try {
      const target = await targetAt(event, state.gm, acceptsSelf(state.kind) ? undefined : state.from);
      if (aim !== state) return;
      if (!target) {
        notice("Кликните по доступному токену на карте.");
        return;
      }
      if (state.kind === "bless" && !state.chosen.includes(target.id)) {
        state.chosen.push(target.id);
        if (state.chosen.length < 3) {
          notice("Целей выбрано " + state.chosen.length + " из 3. Повторный клик подтверждает.");
          return;
        }
      }
      await clearAim(true);
      await publish(state, target.id, state.chosen);
    } catch (error) {
      log(error);
      notice("Цель недоступна. Выберите токен ещё раз.");
    } finally {
      state.busy = false;
    }
  }

  const tool = (async () => {
    await OBR.tool.create({ id: TOOL, icons: [{ icon, label: "Атака" }], defaultMode: MODE });
    await OBR.tool.createMode({
      id: MODE, icons: [{ icon, label: "Выбор цели", filter: { activeTools: [TOOL] } }],
      onToolMove: (_, e) => point(e.pointerPosition),
      onToolDragStart: (_, e) => point(e.pointerPosition),
      onToolDragMove: (_, e) => point(e.pointerPosition),
      onToolDragEnd: (_, e) => { void pick(e); },
      onToolClick: (_, e) => { void pick(e); },
      onToolDragCancel: () => { void clearAim(true).catch(log); },
      onKeyDown: (_, e) => { if (e.key === "Escape") void clearAim(true).catch(log); },
      onDeactivate: () => { void clearAim(false).catch(log); },
    });
  })();
  void tool.catch(log);

  async function arm({ connectionId, data }) {
    if (!data || !isId(data.from) || !allowedAttack(data.kind)) return;
    const mine = await own;
    if (mine && connectionId && connectionId !== mine) return;
    const requested = ++order;
    const epoch = sceneEpoch;
    const command = { kind: data.kind, from: data.from, power: Object.hasOwn(POWER, data.power) ? data.power : "normal", epoch };
    const [role, ready, tokens, dpi] = await Promise.all([
      OBR.player.getRole(), OBR.scene.isReady(), OBR.scene.items.getItems([data.from]), OBR.scene.grid.getDpi(),
    ]);
    const gm = role === "GM";
    if (!ready || !isVisible(tokens[0], gm) || (isMonster(data.kind) && !gm) || requested !== order || epoch !== sceneEpoch) return;
    if (selfCast(data.kind)) {
      await clearAim(true);
      await OBR.player.deselect();
      await publish(command, data.from);
      return;
    }
    await tool;
    const bounds = await boundsOf(data.from);
    const current = await OBR.tool.getActiveTool();
    const previous = aim?.previous ?? current;
    await clearAim(false);
    if (requested !== order || epoch !== sceneEpoch) return;
    if (current !== TOOL) await OBR.tool.activateTool(TOOL);
    if (requested !== order || epoch !== sceneEpoch) return;
    aim = { ...command, chosen: [], previous, gm, center: bounds.center, dpi: dpi || 150 };
    await OBR.player.deselect();
    notice(data.kind === "bless" ? "Кликните по целям на карте. Повторный клик подтверждает." :
      "Кликните по цели на карте. Можно также протянуть стрелку.");
  }

  OBR.broadcast.onMessage(AIM, event => {
    void arm(event).catch(error => { log(error); notice("Выбор атаки не открылся. Попробуйте ещё раз."); });
  });
  OBR.broadcast.onMessage(PLAY, ({ data, connectionId }) => { void receive(data, connectionId).catch(log); });
  OBR.broadcast.onMessage(MONSTER_PLAY, ({ data, connectionId }) => { void receive(data, connectionId, true).catch(log); });
  OBR.scene.onReadyChange(ready => {
    sceneEpoch++;
    if (!ready) {
      order++;
      void clearAim(false).catch(log);
      for (const job of active.values()) cancelOnScene(job);
      active.clear();
      stopAllSounds();
    }
  });
  void tryAudio();
  preload();
  for (const asset of warmMedia) {
    void fetch(urlFor(asset)).then(reply => reply.ok ? reply.blob() : undefined).catch(log);
  }
}
