import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import { AIM, ELEMENTS, HEROES, isToken, MONSTERS, POWER, pref, savePref } from "./catalog.js?v=11.1.0";

const $ = id => document.getElementById(id);
const monsterMenu = document.body.hasAttribute("data-monsters");
let from, profile;
let power = "normal";
let sending = false;

function button(label, action, active) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.addEventListener("click", action);
  if (active !== undefined) {
    b.classList.toggle("on", active);
    b.setAttribute("aria-pressed", String(active));
  }
  return b;
}

function replace(id, buttons) {
  const group = $(id);
  const focus = [...group.children].indexOf(document.activeElement);
  group.replaceChildren(...buttons);
  if (focus >= 0) group.children[Math.min(focus, buttons.length - 1)]?.focus();
}

function levels() {
  replace("power", Object.entries(POWER).map(([id, setting]) =>
    button(setting.label, () => { power = id; levels(); }, power === id)));
}

async function use(kind) {
  if (sending) return;
  sending = true;
  try {
    const selected = await OBR.player.getSelection();
    if (selected?.length !== 1 || selected[0] !== from) {
      $("status").textContent = "Выберите атакующего ещё раз.";
      return;
    }
    await OBR.broadcast.sendMessage(AIM, { kind, from, power }, { destination: "LOCAL" });
  } catch (error) {
    $("status").textContent = "Комната сейчас не отвечает.";
    console.warn("Атаки: меню", error);
  } finally {
    sending = false;
  }
}

function attacks(list, back = false) {
  const buttons = list.map(([kind, label]) => button(label, () => {
    if (kind === "orb") attacks(ELEMENTS, true);
    else void use(kind);
  }));
  if (back) buttons.push(button("← Назад", () => show(profile)));
  replace("acts", buttons);
}

function show(name) {
  profile = name;
  const choices = monsterMenu ? MONSTERS : HEROES;
  if (!monsterMenu) savePref("hero", name);
  replace("tabs", Object.keys(choices).map(id => button(id, () => show(id), id === name)));
  attacks(choices[name]);
}

OBR.onReady(() => {
  void (async () => {
    if (monsterMenu && await OBR.player.getRole() !== "GM") return;
    const selected = await OBR.player.getSelection();
    const [token] = selected?.length === 1 ? await OBR.scene.items.getItems(selected) : [];
    if (!isToken(token)) {
      $("status").textContent = "Выберите один токен.";
      return;
    }
    from = token.id;
    if (monsterMenu) {
      show("Физические");
      return;
    }
    const name = (token.text?.plainText || token.name || "").toLowerCase();
    const own = Object.keys(HEROES).find(hero => name.includes(hero.slice(0, 4).toLowerCase()));
    const last = pref("hero", "");
    levels();
    show(own ?? (Object.hasOwn(HEROES, last) ? last : "Валентин"));
  })().catch(error => {
    $("status").textContent = "Не удалось прочитать токен.";
    console.warn("Атаки: выбор персонажа", error);
  });
});
