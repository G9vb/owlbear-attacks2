import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import { allowedAttack, AUDIO, pref, savePref } from "./catalog.js?v=11.2.3";
import { audio, audioReady, play, preload, stopAllSounds, stopSound } from "./sound.js?v=11.2.3";

const status = document.getElementById("audio-status");
document.getElementById("on").onclick = async () => {
  try {
    await Promise.race([audio().resume(), new Promise(resolve => setTimeout(resolve, 1200))]);
    if (!audioReady()) {
      status.textContent = "Нажмите кнопку в активной вкладке комнаты.";
      return;
    }
    preload();
    status.textContent = "Звук включён. Оставьте панель открытой, если браузер блокирует фоновое аудио.";
    play("sword");
  } catch (error) {
    status.textContent = "Не удалось включить звук.";
    console.warn("Атаки: звук", error);
  }
};
OBR.onReady(() => {
  const own = OBR.player.getConnectionId().catch(() => undefined);
  OBR.broadcast.onMessage(AUDIO, async ({ data, connectionId }) => {
    const self = await own;
    if (!data || (self && connectionId && connectionId !== self)) return;
    if (data.type === "stop") {
      stopSound(data.id);
    } else if (data.type === "play" && audioReady() && allowedAttack(data.event?.kind)) {
      const { id, kind, power, startAt } = data.event;
      play(kind, power, startAt, id);
    }
  });
  OBR.scene.onReadyChange(ready => { if (!ready) stopAllSounds(); });
});
window.addEventListener("pagehide", stopAllSounds);
const flash = document.getElementById("flash");
flash.checked = pref("flash", "on") !== "off";
flash.onchange = () => savePref("flash", flash.checked ? "on" : "off");
for (const [id, fallback] of [["master", 0.7], ["impact", 1]]) {
  const input = document.getElementById(id);
  input.value = pref("vol-" + id, fallback);
  input.oninput = () => savePref("vol-" + id, input.value);
}
const shaking = document.getElementById("shake");
shaking.checked = pref("shake", "on") !== "off";
shaking.onchange = () => savePref("shake", shaking.checked ? "on" : "off");
