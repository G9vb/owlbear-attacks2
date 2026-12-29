// Часть звуков берётся из библиотеки PSFX (Peri Eskell), только для некоммерческой игры.
const PSFX = "https://raw.githubusercontent.com/JimHPerry/psfx/main/library/";
let ctx;
const cache = {};
export const audio = () => (ctx ??= new AudioContext());
const load = name => (cache[name] ??= fetch(name.includes("/") ? PSFX + name + ".ogg" : "./" + name)
  .then(r => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); })
  .then(b => audio().decodeAudioData(b)));
async function sample(name, rate = 1, volume = 1, offset = 0) {
  const source = audio().createBufferSource(), gain = audio().createGain();
  source.buffer = await load(name);
  source.playbackRate.value = rate;
  gain.gain.value = volume;
  source.connect(gain).connect(audio().destination);
  source.start(0, offset);
}
const BOW = "ranged-weapons/longbow/v1/longbow-003-30ft", HADAR = "1st-level-spells/arms-of-hadar/v1/arms-of-hadar-00";
const CURE = "1st-level-spells/cure-wounds/v1/cure-wounds-00", FIRE = "cantrips/fire-bolt/v1/fire-bolt-001-30ft";
// Грузим звуки заранее, чтобы они не запаздывали.
export function preload() {
  const hits = [0, 1].map(n => "impacts/slashing/v1/meleeattack-impacts-slashing-0" + n);
  [BOW, HADAR, CURE, FIRE, ...hits, "knife_slice.ogg", "creak_1.ogg"].forEach(n => load(n).catch(() => {}));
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
const glint = () => { tone(0.45, 2600, 3300, 0.1); tone(0.45, 3900, 4400, 0.05); };
const HIT = "impacts/slashing/v1/meleeattack-impacts-slashing-0";
export function play(kind) {
  const at = (ms, f) => setTimeout(f, ms);
  if (kind === "sword") {
    at(1100, glint);
    at(1400, () => sample("knife_slice.ogg", 0.55));
    at(1620, () => { sample(HIT + "0", 1, 1.4); tone(0.35, 140, 35, 0.8); });
  } else if (kind === "bow") {
    sample("creak_1.ogg", 1.3); at(650, glint);
    at(1180, () => sample(BOW, 1, 1.4, 0.44));
    at(1380, () => { sample(HIT + "1"); tone(0.2, 180, 45, 0.7); });
  } else if (kind === "fire") {
    tone(1.2, 60, 380, 0.25, "sawtooth"); tone(1.2, 90, 520, 0.12, "triangle"); at(940, glint);
    at(1200, () => sample("cantrips/fire-bolt/v1/fire-bolt-001-30ft", 1, 1.4));
  } else if (kind === "hadar") {
    sample(HADAR, 1.35, 1.3); at(350, () => tone(0.6, 90, 25, 0.8));
  } else if (kind === "mark") {
    // Свой файл mark.mp3 в папке заменяет этот звук.
    sample("mark.mp3", 1, 1.2).catch(() => {
      tone(0.35, 180, 900, 0.18, "sawtooth");
      at(280, () => { [523, 784, 1046, 1568].forEach((f, i) => tone(1.4 - i * 0.2, f, f * 0.995, 0.16)); tone(0.5, 110, 40, 0.6); });
    });
  } else {
    sample("1st-level-spells/cure-wounds/v1/cure-wounds-00", 1, 1.3);
  }
}
