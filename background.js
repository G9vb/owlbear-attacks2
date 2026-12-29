import OBR from "./sdk.js";
import {
  allowsSelf, CHANNEL, getAttack, isSelf, LEAD_MS, parseCommand, parsePlayback,
} from "./combat.js";
import { Aim } from "./aim.js";
import { CombatRenderer, TEMPORARY } from "./renderer.js";
import { dimensions, localShot, movableTokens, remoteShot, SceneError } from "./scene.js";
import { SoundEngine } from "./sound.js?v=11.0.0";

const audio = new SoundEngine();
const renderer = new CombatRenderer();
const PARTY_TTL = 12000;
const remoteEvents = new Map();
const commands = new Map();
let party = new Map();
let connection;
let sceneEpoch = 0;
let gm = false;
let serialized = Promise.resolve();

const notify = message => { void OBR.notification.show(message).catch(() => {}); };
const local = (channel, data) => OBR.broadcast.sendMessage(channel, data, { destination: "LOCAL" });
const aim = new Aim(dispatch, notify);

function dispatch(command, chosen = [], epoch = sceneEpoch) {
  const turn = serialized.then(() => handle(command, chosen, epoch));
  serialized = turn.catch(error => console.error("Атаки: команда", error));
  return serialized;
}

function once(cache, id, now) {
  for (const [k, until] of cache) {
    if (until < now) cache.delete(k);
    else break;
  }
  if (cache.has(id)) return false;
  cache.set(id, now + PARTY_TTL);
  if (cache.size > 128) cache.delete(cache.keys().next().value);
  return true;
}

function playAudio(event) {
  if (audio.running) {
    audio.play(event);
  } else {
    void local(CHANNEL.audio, { action: "play", event }).catch(() => {});
    void audio.unlock().catch(() => {});
  }
}

renderer.cancellations = id => {
  audio.stop(id);
  void local(CHANNEL.audio, { action: "stop", id }).catch(() => {});
};

async function ready(epoch = sceneEpoch) {
  if (!await OBR.scene.isReady() || epoch !== sceneEpoch) throw new SceneError("Откройте сцену.");
}

async function authorise(command, attack, role) {
  if (attack.group && role !== "GM") throw new SceneError("Удары монстров доступны мастеру.");
  if (attack.group && !command.to) throw new SceneError("Укажите цель.");
  if (command.to === command.from && !allowsSelf(attack)) throw new SceneError("Выберите другой токен для цели.");
  if (role === "GM") return;
  if (!await OBR.player.hasPermission("CHARACTER_OWNER_ONLY")) return;
  const [source] = await OBR.scene.items.getItems([command.from]);
  if (source?.layer === "CHARACTER" && source.createdUserId !== OBR.player.id) {
    throw new SceneError("Укажите персонажа, которым вы управляете.");
  }
}

async function launch(command, attack, chosen, role, epoch) {
  if (renderer.full) throw new SceneError("Подождите завершения текущих атак.");
  if (renderer.hasActor(command.from)) throw new SceneError("Этот атакующий ещё завершает предыдущую атаку.");
  const shot = await localShot(command, attack, chosen.length ? chosen : [command.to], role === "GM");
  const privateShot = [shot.source, shot.target, ...shot.victims].some(entry => entry.item.visible === false);
  const moving = privateShot ? [] : await movableTokens(shot, attack, role === "GM");
  await ready(epoch);
  if (await OBR.player.getRole() !== role) throw new SceneError("Роль изменилась. Выберите токены заново.");
  if (epoch !== sceneEpoch) throw new SceneError("Сцена сменилась. Выберите токены заново.");
  const event = {
    v: 11,
    id: crypto.randomUUID(),
    from: command.from,
    to: shot.target.item.id,
    kind: command.kind,
    power: command.power,
    targets: shot.victims.map(entry => entry.item.id),
    movement: moving.some(entry => entry.item.id === command.from),
    at: Date.now() + LEAD_MS,
  };
  if (!renderer.add(event, attack, shot, moving)) throw new SceneError("Подождите завершения текущих атак.");
  playAudio(event);
  if (privateShot) return "Эффект виден мастеру, поскольку в атаке участвует скрытый токен.";
  try {
    await OBR.broadcast.sendMessage(CHANNEL.play, event, { destination: "REMOTE" });
  } catch (error) {
    console.error("Атаки: рассылка по комнате", error);
    notify("Атака запущена локально. Рассылка в комнату недоступна.");
    return "Атака запущена локально. Рассылка в комнату недоступна.";
  }
  return "Запущено. " + attack.label;
}

async function handle(command, chosen, epoch) {
  const attack = getAttack(command.kind);
  let message;
  let ok = false;
  try {
    await ready(epoch);
    const role = await OBR.player.getRole();
    await authorise(command, attack, role);
    if (!command.to && !isSelf(attack)) {
      const { tokens, dpi } = await dimensions([command.from], role === "GM");
      const source = tokens.get(command.from);
      if (!source) throw new SceneError("Атакующий недоступен.");
      await ready(epoch);
      await aim.arm(command, attack, source, role === "GM", dpi, epoch);
      message = "Выберите цель на карте.";
    } else {
      message = await launch(command, attack, chosen, role, epoch);
    }
    ok = true;
  } catch (error) {
    message = error instanceof SceneError ? error.message : "Сцена сейчас не отвечает. Повторите попытку.";
    if (!(error instanceof SceneError)) console.error("Атаки: запуск", error);
    notify(message);
  }
  await local(CHANNEL.result, { request: command.request, ok, message }).catch(() => {});
}

async function receive({ connectionId, data }) {
  if (!connectionId || connectionId === connection) return;
  const event = parsePlayback(data);
  if (!event || renderer.full || !once(remoteEvents, connectionId + "/" + event.id, Date.now())) return;
  const attack = getAttack(event.kind);
  const epoch = sceneEpoch;
  if (!party.has(connectionId)) {
    party = new Map((await OBR.party.getPlayers()).map(player => [player.connectionId, player.role]));
  }
  const role = party.get(connectionId);
  if (!role || (attack.group && role !== "GM") || !await OBR.scene.isReady() || epoch !== sceneEpoch) return;
  const shot = await remoteShot(event, gm);
  if (!shot || epoch !== sceneEpoch || !parsePlayback(data)) return;
  if (renderer.add(event, attack, shot, [])) playAudio(event);
}

async function prune() {
  const items = await OBR.scene.local.getItems(item => item.metadata?.[TEMPORARY] === true);
  if (items.length) await OBR.scene.local.deleteItems(items.map(item => item.id));
}

function onScene(ready) {
  sceneEpoch++;
  if (ready) {
    void prune().catch(error => console.warn("Атаки: очистка сцены", error));
  } else {
    renderer.clear();
    audio.stopAll();
    void aim.cancel(false);
  }
}

async function init() {
  const [id, role, sceneReady, players] = await Promise.all([
    OBR.player.getConnectionId(), OBR.player.getRole(), OBR.scene.isReady(), OBR.party.getPlayers(),
  ]);
  connection = id;
  gm = role === "GM";
  party = new Map(players.map(player => [player.connectionId, player.role]));
  if (sceneReady) await prune().catch(error => console.warn("Атаки: начальная очистка", error));
  try {
    audio.open();
    audio.preload();
    void audio.unlock().catch(() => {});
  } catch (error) { console.warn("Атаки: Web Audio недоступен", error); }

  await aim.register().catch(error => console.error("Атаки: инструмент наведения", error));
  OBR.broadcast.onMessage(CHANNEL.command, ({ data, connectionId }) => {
    const command = connectionId === connection && parseCommand(data);
    if (!command || !once(commands, command.request, Date.now())) return;
    void dispatch(command);
  });
  OBR.broadcast.onMessage(CHANNEL.play, event => { void receive(event).catch(error => console.warn("Атаки: воспроизведение", error)); });
  OBR.broadcast.onMessage(CHANNEL.audio, ({ data, connectionId }) => {
    if (connectionId !== connection || data?.action !== "status") return;
    void local(CHANNEL.audio, { action: "state", running: audio.running }).catch(() => {});
  });
  audio.context?.addEventListener("statechange", () => {
    void local(CHANNEL.audio, { action: "state", running: audio.running }).catch(() => {});
  });
  OBR.party.onChange(players => { party = new Map(players.map(player => [player.connectionId, player.role])); });
  OBR.player.onChange(player => {
    if (gm === (player.role === "GM")) return;
    gm = player.role === "GM";
    if (!gm) {
      renderer.clear();
      void aim.cancel(true);
    }
  });
  OBR.scene.onReadyChange(onScene);
  OBR.scene.items.onChange(items => renderer.invalidate(items, gm));
  await OBR.contextMenu.create({
    id: "com.vadim.fx/menu",
    icons: [{
      icon: new URL("./icon.svg", import.meta.url).pathname,
      label: "Атаковать",
      filter: {
        min: 1, max: 1,
        every: [{ key: "type", value: "IMAGE" }],
        some: [{ key: "layer", value: "CHARACTER" }, { key: "layer", value: "MOUNT" }],
      },
    }],
    embed: { url: new URL("./menu.html", import.meta.url).pathname + "?v=11.0.0", height: 250 },
  });
}

OBR.onReady(() => { void init().catch(error => console.error("Атаки: инициализация", error)); });
