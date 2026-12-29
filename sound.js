// Часть звуков берётся из библиотеки PSFX (Peri Eskell), только для некоммерческой игры.
const PSFX = "https://raw.githubusercontent.com/JimHPerry/psfx/main/library/";
let ctx;
const cache = {};
export const audio = () => (ctx ??= new AudioContext());
async function sample(name, rate = 1, volume = 1) {
  cache[name] ??= fetch(name.includes("/") ? PSFX + name + ".ogg" : `./${name}.ogg`).then(r => r.arrayBuffer()).then(b => audio().decodeAudioData(b));
  const source = audio().createBufferSource(), gain = audio().createGain();
  source.buffer = await cache[name];
  source.playbackRate.value = rate;
  gain.gain.value = volume;
  source.connect(gain).connect(audio().destination);
  source.start();
}
function tone(length, from, to, volume, type = "sine") {
  const t = audio().currentTime, osc = audio().createOscillator(), gain = audio().createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + length);
  osc.connect(gain).connect(audio().destination);
  osc.start(t);
  osc.stop(t + length);
}
const glint = () => { tone(0.45, 2600, 3300, 0.12); tone(0.45, 3900, 4400, 0.06); };
const HIT = "impacts/slashing/v1/meleeattack-impacts-slashing-0";
export function play(kind) {
  const at = (ms, f) => setTimeout(f, ms);
  if (kind === "sword") {
    at(1000, glint);
    at(1250, () => sample("knife_slice", 0.55));
    at(1450, () => { sample(HIT + "0", 1, 1.4); tone(0.35, 140, 35, 0.8); });
  } else if (kind === "bow") {
    sample("creak_1", 1.4); at(620, glint);
    at(1200, () => { sample("cloth_1", 2); tone(0.2, 260, 80, 0.4, "sawtooth"); });
    at(1480, () => { sample(HIT + "1"); tone(0.2, 180, 45, 0.7); });
  } else {
    tone(0.9, 80, 420, 0.15, "sawtooth"); at(650, glint);
    at(900, () => sample("cantrips/fire-bolt/v1/fire-bolt-001-30ft", 1, 1.3));
  }
}
