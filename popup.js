import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
import { audio, play } from "./sound.js";
const local = new BroadcastChannel("vadim-fx");
let unlocked = false;
document.getElementById("on").onclick = async () => { await audio().resume(); unlocked = true; play("sword"); };
OBR.onReady(() => {
  OBR.broadcast.onMessage("com.vadim.fx/play", ({ data }) => {
    if (unlocked) { local.postMessage("mine"); play(data.kind); }
  });
});
const flash = document.getElementById("flash");
flash.checked = localStorage.getItem("vadim-flash") !== "off";
flash.onchange = () => localStorage.setItem("vadim-flash", flash.checked ? "on" : "off");
