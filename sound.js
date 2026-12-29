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
const glint = () => { tone(0.45, 2600, 3300, 0.1); tone(0.45, 3900, 4400, 0.05); };
const HIT = "impacts/slashing/v1/meleeattack-impacts-slashing-0";
export function play(kind) {
  const at = (ms, f) => setTimeout(f, ms);
  if (kind === "sword") {
    at(1100, glint);
    at(1400, () => sample("knife_slice", 0.55));
    at(1620, () => { sample(HIT + "0", 1, 1.4); tone(0.35, 140, 35, 0.8); });
  } else if (kind === "bow") {
    sample("creak_1", 1.3); at(650, glint);
    at(900, () => sample("ranged-weapons/longbow/v1/longbow-003-30ft", 1, 1.3));
    at(1550, () => { sample(HIT + "1"); tone(0.2, 180, 45, 0.7); });
  } else if (kind === "fire") {
    tone(1.2, 60, 380, 0.25, "sawtooth"); tone(1.2, 90, 520, 0.12, "triangle"); at(940, glint);
    at(1200, () => sample("cantrips/fire-bolt/v1/fire-bolt-001-30ft", 1, 1.4));
  } else if (kind === "hadar") {
    sample("1st-level-spells/arms-of-hadar/v1/arms-of-hadar-00", 1, 1.3);
  } else if (kind === "mark") {
    tone(0.5, 300, 900, 0.2, "triangle"); at(350, () => { glint(); tone(0.7, 220, 110, 0.3); });
  } else {
    sample("1st-level-spells/cure-wounds/v1/cure-wounds-00", 1, 1.3);
  }
}
