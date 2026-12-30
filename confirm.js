import OBR from "https://cdn.jsdelivr.net/npm/@owlbear-rodeo/sdk@3.1.0/+esm";
OBR.onReady(() => {
  for (const id of ["ok", "no"]) document.getElementById(id).onclick = () =>
    OBR.broadcast.sendMessage("com.vadim.fx/confirm", { ok: id === "ok" }, { destination: "LOCAL" });
});
