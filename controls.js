import OBR from "./sdk.js";
import { CHANNEL, getPreference, HEROES, tokenName } from "./combat.js";

export const $ = id => document.getElementById(id);

export function button(label, onClick, current) {
  const control = document.createElement("button");
  control.type = "button";
  control.textContent = label;
  control.addEventListener("click", onClick);
  if (current !== undefined) control.setAttribute("aria-pressed", String(current));
  return control;
}

export function status(target, text, error = false) {
  target.textContent = text;
  target.dataset.error = String(error);
}

export function replaceButtons(group, controls) {
  const focused = [...group.children].indexOf(document.activeElement);
  group.replaceChildren(...controls);
  if (focused >= 0) group.children[focused]?.focus({ preventScroll: true });
}

export function profileFor(item) {
  const name = tokenName(item).toLocaleLowerCase("ru");
  const matches = Object.keys(HEROES).find(hero => name.includes(hero.slice(0, 4).toLocaleLowerCase("ru")));
  const recent = getPreference("hero", "");
  return matches ?? (Object.hasOwn(HEROES, recent) ? recent : Object.keys(HEROES)[0]);
}

export function selectOptions(select, values, placeholder, desired = select.value) {
  const options = values.map(([value, label]) => new Option(label, value));
  if (placeholder) options.unshift(new Option(placeholder, ""));
  select.replaceChildren(...options);
  if (values.some(([value]) => value === desired)) select.value = desired;
  else if (placeholder) select.value = "";
}

export async function createCommandClient() {
  const own = await OBR.player.getConnectionId();
  const pending = new Map();
  OBR.broadcast.onMessage(CHANNEL.result, ({ data, connectionId }) => {
    if (connectionId !== own || !data?.request || !pending.has(data.request)) return;
    pending.get(data.request)(data);
  });
  return async function send(command) {
    const request = crypto.randomUUID();
    return new Promise(resolve => {
      const complete = response => {
        clearTimeout(timer);
        pending.delete(request);
        resolve(response);
      };
      const timer = setTimeout(() => complete({ ok: false, message: "Расширение не ответило. Повторите попытку." }), 4400);
      pending.set(request, complete);
      void OBR.broadcast.sendMessage(CHANNEL.command, { ...command, request }, { destination: "LOCAL" })
        .catch(() => complete({ ok: false, message: "Комнату сейчас не удалось связать с расширением." }));
    });
  };
}
