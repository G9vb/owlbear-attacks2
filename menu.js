import OBR from "./sdk.js";
import { ATTACKS, ELEMENTS, HEROES, isToken, POWER, setPreference } from "./combat.js";
import { $, button, createCommandClient, profileFor, replaceButtons, status } from "./controls.js";

let profile;
let power = "normal";
let source;
let send;
let pending = false;
let elements = false;

function render() {
  replaceButtons($("profiles"), Object.keys(HEROES).map(name => button(name, () => {
    profile = name;
    elements = false;
    setPreference("hero", name);
    render();
  }, name === profile)));
  replaceButtons($("power"), Object.entries(POWER).map(([id, level]) => button(level.label, () => {
    power = id;
    render();
  }, id === power)));
  const list = elements ? ELEMENTS : HEROES[profile];
  const attacks = list.map(id => {
    const control = button(id === "orb" ? "Хроматическая сфера" : ATTACKS[id].label, () => {
      if (id === "orb") {
        elements = true;
        render();
      } else {
        void use(id);
      }
    });
    control.disabled = !source || !send || pending;
    return control;
  });
  if (elements) attacks.push(button("К атакам", () => { elements = false; render(); }));
  $("attacks").replaceChildren(...attacks);
}

async function use(kind) {
  if (!source || pending) return;
  pending = true;
  render();
  try {
    const result = await send({ kind, from: source, power });
    status($("menu-status"), result.message, !result.ok);
  } finally {
    pending = false;
    render();
  }
}

OBR.onReady(() => {
  void (async () => {
    const [selection, client] = await Promise.all([OBR.player.getSelection(), createCommandClient()]);
    if (selection?.length === 1) {
      const [item] = await OBR.scene.items.getItems(selection);
      if (isToken(item)) {
        source = item.id;
        profile = profileFor(item);
      }
    }
    send = client;
    profile ??= profileFor();
    status($("menu-status"), source ? "" : "Выберите один токен.");
    render();
  })().catch(() => status($("menu-status"), "Не удалось получить токен из сцены.", true));
});
