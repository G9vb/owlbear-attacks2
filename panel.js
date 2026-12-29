import OBR from "./sdk.js";
import {
  ATTACKS, canSee, CHANNEL, ELEMENTS, getAttack, getPreference, HEROES, isSelf,
  parsePlayback, POWER, setPreference, tokenName,
} from "./combat.js";
import { $, button, createCommandClient, profileFor, replaceButtons, selectOptions, status } from "./controls.js";
import { SoundEngine } from "./sound.js?v=11.0.0";

const audio = new SoundEngine();
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const groups = { physical: "Физические атаки", magic: "Магические атаки" };
const notes = {
  monster_goblin: "Рывок со спотыканием",
  monster_zombie: "Волочащиеся шаги и бросок",
  monster_ember: "Поток пламени",
  monster_hex: "Теневая связь и порча",
};
let sceneReady = false;
let gm = false;
let ownerOnly = false;
let connection;
let send;
let tab = "heroes";
let profile = profileFor();
let power = "normal";
let group = "physical";
let monster = "";
let tokens = [];
let selection;
let snapshot = "";
let sceneRun = 0;
let commandPending = false;
let audioBackground = false;

function showTab(name) {
  if (!$(name)) return;
  tab = name;
  for (const item of document.querySelectorAll("[data-tab]")) {
    const selected = item.dataset.tab === name;
    item.setAttribute("aria-selected", String(selected));
    item.tabIndex = selected ? 0 : -1;
    $(item.dataset.tab).hidden = !selected;
  }
}

document.querySelector(".tabs").addEventListener("click", event => {
  const control = event.target.closest("[data-tab]");
  if (control) showTab(control.dataset.tab);
});

document.querySelector(".tabs").addEventListener("keydown", event => {
  const tabs = [...document.querySelectorAll("[data-tab]")];
  const current = tabs.findIndex(control => control.dataset.tab === tab);
  const next = { ArrowRight: (current + 1) % tabs.length, ArrowLeft: (current + tabs.length - 1) % tabs.length,
    Home: 0, End: tabs.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  showTab(tabs[next].dataset.tab);
  tabs[next].focus();
});

function renderHero() {
  replaceButtons($("profiles"), Object.keys(HEROES).map(name => button(name, () => {
    profile = name;
    setPreference("hero", name);
    renderHero();
  }, name === profile)));
  const attacks = HEROES[profile].flatMap(id => id === "orb" ? ELEMENTS : [id]);
  selectOptions($("hero-attack"), attacks.map(id => [id, ATTACKS[id].label]));
  replaceButtons($("power"), Object.entries(POWER).map(([id, level]) => button(level.label, () => {
    power = id;
    renderHero();
  }, id === power)));
  playable();
}

function renderMonsters() {
  if (!$("monsters")) return;
  replaceButtons($("monster-groups"), Object.entries(groups).map(([id, label]) => button(label, () => {
    group = id;
    monster = "";
    renderMonsters();
  }, id === group)));
  replaceButtons($("monster-attacks"), Object.entries(ATTACKS).filter(([, a]) => a.group === group).map(([id, a]) => {
    const control = button(a.label, () => {
      monster = id;
      renderMonsters();
    }, id === monster);
    const name = document.createElement("strong");
    name.textContent = a.label;
    const note = document.createElement("small");
    note.textContent = notes[id] ?? "";
    control.replaceChildren(name, note);
    return control;
  }));
  playable();
}

function setRole(value) {
  gm = value === "GM";
  if (gm && !$("monsters")) {
    const control = document.createElement("button");
    control.type = "button";
    control.textContent = "Удары монстров";
    control.id = "tab-monsters";
    control.dataset.tab = "monsters";
    control.setAttribute("role", "tab");
    control.setAttribute("aria-controls", "monsters");
    control.setAttribute("aria-selected", "false");
    control.tabIndex = -1;
    $("tab-sound").before(control);
    $("panels").append($("monsters-template").content.cloneNode(true));
    $("monster-source").addEventListener("change", () => renderTargets());
    $("monster-target").addEventListener("change", playable);
    $("monster-play").addEventListener("click", () => void submit(true));
    renderMonsters();
  } else if (!gm && $("monsters")) {
    $("tab-monsters").remove();
    $("monsters").remove();
    if (tab === "monsters") showTab("heroes");
  }
}

function tokenOptions(items) {
  const names = new Map();
  return items.map(item => {
    const name = tokenName(item);
    const count = (names.get(name) ?? 0) + 1;
    names.set(name, count);
    return [item.id, name + (count > 1 ? " · " + count : "") + (item.visible === false ? " (скрыт)" : "")];
  });
}

function renderTargets() {
  if (!$("monsters")) return;
  const from = $("monster-source").value;
  const target = $("monster-target");
  selectOptions(target, tokenOptions(from ? tokens.filter(item => item.id !== from) : []), "Выберите цель");
  target.disabled = !sceneReady || !from || !tokens.some(item => item.id !== from);
  playable();
}

function renderTokens() {
  const cast = tokens.filter(item => gm || !ownerOnly || item.layer !== "CHARACTER" || item.createdUserId === OBR.player.id);
  const opts = tokenOptions(cast);
  const hero = $("hero-source");
  const desired = hero.value || selection;
  const changed = hero.value !== desired;
  selectOptions(hero, opts, sceneReady && !cast.length ? "Нет подходящих токенов" : "Выберите токен", desired);
  hero.disabled = !sceneReady || !cast.length;
  if (changed && hero.value) profile = profileFor(cast.find(item => item.id === hero.value));
  if ($("monsters")) {
    const from = $("monster-source");
    selectOptions(from, tokenOptions(tokens), "Выберите токен", from.value);
    from.disabled = !sceneReady || !tokens.length;
    renderTargets();
  }
  renderHero();
}

function playable() {
  const attack = getAttack($("hero-attack").value);
  const hero = $("hero-play");
  hero.disabled = !send || !sceneReady || !$("hero-source").value || !attack || commandPending;
  hero.textContent = attack && isSelf(attack) ? "Воспроизвести" : "Выбрать цель на карте";
  if ($("monster-play")) $("monster-play").disabled = !send || !sceneReady || !gm || !monster || commandPending ||
    !$("monster-source").value || !$("monster-target").value;
}

async function submit(isMonster) {
  const play = $(isMonster ? "monster-play" : "hero-play");
  const message = $(isMonster ? "monster-status" : "hero-status");
  if (!play || play.disabled || commandPending) return;
  const from = $(isMonster ? "monster-source" : "hero-source").value;
  const kind = isMonster ? monster : $("hero-attack").value;
  const to = isMonster ? $("monster-target").value : null;
  commandPending = true;
  playable();
  status(message, "Запуск…");
  if (!audioBackground) {
    void audio.unlock().then(unlocked => {
      if (unlocked) audio.preload();
    }).catch(() => {});
  }
  try {
    const result = await send({ kind, from, to, power: isMonster ? "normal" : power });
    status(message, result.message, !result.ok);
  } finally {
    commandPending = false;
    playable();
  }
}

function updateItems(items) {
  if (!sceneReady) return;
  const available = items.filter(item => canSee(item, gm)).sort((a, b) => tokenName(a).localeCompare(tokenName(b), "ru"));
  const key = JSON.stringify(available.map(item => [item.id, tokenName(item), item.visible, item.createdUserId, item.layer]));
  if (key === snapshot) return;
  snapshot = key;
  tokens = available;
  renderTokens();
}

async function onScene(ready) {
  const run = ++sceneRun;
  sceneReady = ready;
  $("scene-state").textContent = ready ? "Сцена готова" : "Нет сцены";
  $("scene-state").dataset.ready = String(ready);
  snapshot = "";
  if (!ready) {
    tokens = [];
    audio.stopAll();
    renderTokens();
    return;
  }
  const items = await OBR.scene.items.getItems();
  if (run === sceneRun) updateItems(items);
}

function audioState() {
  status($("sound-state"), audioBackground ? "Фоновый звук активен у вас." : audio.running ?
    "Звук активен, пока эта панель открыта." : "Нажмите кнопку, если в комнате тихо.");
}

async function enableAudio() {
  const control = $("sound-test");
  status($("sound-state"), "Проверка звука…");
  control.disabled = true;
  try {
    const result = await Promise.race([audio.unlock(), new Promise(resolve => setTimeout(() => resolve(false), 1500))]);
    if (!result) {
      status($("sound-state"), "Браузер заблокировал аудио. Нажмите кнопку в активной вкладке комнаты.", true);
      return;
    }
    audio.preload();
    audio.play({ kind: "sword", power: "normal", id: crypto.randomUUID(), at: Date.now() + 60 });
    audioState();
  } catch {
    status($("sound-state"), "Аудио недоступно в этом браузере.", true);
  } finally {
    control.disabled = false;
  }
}

for (const [id, fallback] of [["master", ".7"], ["impact", "1"]]) {
  const input = $(id);
  input.value = getPreference("vol-" + id, fallback);
  const update = () => { $(id + "-value").value = Math.round(Number(input.value) * 100) + "%"; };
  update();
  input.addEventListener("input", () => {
    setPreference("vol-" + id, input.value);
    update();
  });
}
for (const id of ["shake", "flash"]) {
  const input = $(id);
  input.checked = getPreference(id, reduced ? "off" : "on") !== "off";
  input.addEventListener("change", () => setPreference(id, input.checked ? "on" : "off"));
}
$("hero-source").addEventListener("change", () => {
  const token = tokens.find(item => item.id === $("hero-source").value);
  if (token) profile = profileFor(token);
  renderHero();
});
$("hero-attack").addEventListener("change", playable);
$("hero-play").addEventListener("click", () => void submit(false));
$("sound-test").addEventListener("click", () => void enableAudio());
renderHero();

async function init() {
  const [id, role, ready, current, client] = await Promise.all([
    OBR.player.getConnectionId(), OBR.player.getRole(), OBR.scene.isReady(),
    OBR.player.getSelection(), createCommandClient(),
  ]);
  connection = id;
  selection = current?.length === 1 ? current[0] : undefined;
  ownerOnly = role !== "GM" && await OBR.player.hasPermission("CHARACTER_OWNER_ONLY");
  setRole(role);
  send = client;
  OBR.scene.onReadyChange(ready => { void onScene(ready).catch(showFailure); });
  OBR.scene.items.onChange(updateItems);
  OBR.player.onChange(player => {
    if (gm !== (player.role === "GM")) {
      setRole(player.role);
      void OBR.player.hasPermission("CHARACTER_OWNER_ONLY").then(permission => {
        ownerOnly = permission;
        return onScene(sceneReady);
      }).catch(showFailure);
    }
    if (player.selection?.length === 1 && player.selection[0] !== selection) {
      selection = player.selection[0];
      const item = tokens.find(token => token.id === selection);
      if (item && [...$("hero-source").options].some(option => option.value === selection)) {
        $("hero-source").value = selection;
        profile = profileFor(item);
        renderHero();
      }
    }
  });
  OBR.broadcast.onMessage(CHANNEL.audio, ({ connectionId, data }) => {
    if (connectionId !== connection || !data) return;
    if (data.action === "state") {
      audioBackground = data.running === true;
      audioState();
    } else if (data.action === "stop") {
      audio.stop(data.id);
    } else if (data.action === "play" && audio.running && sceneReady) {
      const event = parsePlayback(data.event);
      if (event) audio.play(event);
    }
  });
  $("sound-test").disabled = false;
  audioState();
  void OBR.broadcast.sendMessage(CHANNEL.audio, { action: "status" }, { destination: "LOCAL" }).catch(() => {});
  await onScene(ready);
}

function showFailure(error) {
  console.error("Атаки: панель", error);
  status($("hero-status"), "Данные комнаты сейчас недоступны.", true);
}

if (window.parent === window) {
  $("scene-state").textContent = "Вне комнаты";
  status($("hero-status"), "Откройте расширение в комнате Owlbear Rodeo.");
}
OBR.onReady(() => { void init().catch(showFailure); });
