import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import { audio, play } from "./sound.js";
const local = new BroadcastChannel("vadim-fx");
let unlocked = false;
document.getElementById("on").onclick = async () => { await audio().resume(); unlocked = true; play("sword"); };
OBR.onReady(() => {
  OBR.broadcast.onMessage("com.vadim.fx/play", ({ data }) => {
    if (unlocked) { local.postMessage("mine"); play(data.kind, data.power); }
  });
});
const flash = document.getElementById("flash");
flash.checked = localStorage.getItem("vadim-flash") !== "off";
flash.onchange = () => localStorage.setItem("vadim-flash", flash.checked ? "on" : "off");
for (const [id, fallback] of [["master", 0.7], ["impact", 1]]) {
  const input = document.getElementById(id);
  input.value = localStorage.getItem("vadim-vol-" + id) ?? fallback;
  input.oninput = () => localStorage.setItem("vadim-vol-" + id, input.value);
}
const shaking = document.getElementById("shake");
shaking.checked = localStorage.getItem("vadim-shake") !== "off";
shaking.onchange = () => localStorage.setItem("vadim-shake", shaking.checked ? "on" : "off");
