// Часть звуков берётся из библиотеки PSFX (Peri Eskell), только для некоммерческой игры.
const PSFX = "https://raw.githubusercontent.com/JimHPerry/psfx/main/library/";
let ctx;
const cache = {};
export const audio = () => (ctx ??= new AudioContext());
const load = name => (cache[name] ??= fetch(name.includes("/") ? PSFX + name + ".ogg" : "./" + name)
  .then(r => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); })
  .then(b => audio().decodeAudioData(b)));
async function sample(name, rate = 1, volume = 1, offset = 0, length) {
  const source = audio().createBufferSource(), gain = audio().createGain();
  source.buffer = await load(name);
  source.playbackRate.value = rate;
  gain.gain.value = volume;
  source.connect(gain).connect(audio().destination);
  source.start(0, offset, length);
}
const BOW = "ranged-weapons/longbow/v1/longbow-003-30ft", HADAR = "1st-level-spells/arms-of-hadar/v1/arms-of-hadar-00";
const CURE = "1st-level-spells/cure-wounds/v1/cure-wounds-00", FIRE = "cantrips/fire-bolt/v1/fire-bolt-001-30ft";
// Грузим звуки заранее, чтобы они не запаздывали.
export function preload() {
  const hits = [0, 1].map(n => "impacts/slashing/v1/meleeattack-impacts-slashing-0" + n);
  ["sword.mp3", "bow.mp3", "fire.mp3", "hadar.mp3", CURE, "bless.ogg", "blunt.ogg", "whisper.ogg", ...hits, "creak_1.ogg"].forEach(n => load(n).catch(() => {}));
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
export function play(full) {
  const [kind, element] = full.split("_");
  const at = (ms, f) => setTimeout(f, ms);
  if (kind === "sword") {
    sample("sword.mp3", 1, 1.3);
    at(1180, glint);
  } else if (kind === "bow") {
    // Файл разрезан на две части: спуск тетивы и попадание.
    sample("creak_1.ogg", 1.3); at(720, glint);
    at(1000, () => sample("bow.mp3", 1, 1.3, 1.28, 0.8));
    at(1220, () => sample("bow.mp3", 1, 1.3, 2.38));
  } else if (kind === "fire") {
    // Заряд, пуск и взрыв из одного файла.
    sample("fire.mp3", 1, 1.3, 0.35, 1.55); at(1250, glint);
    at(1550, () => sample("fire.mp3", 1, 1.3, 2.05, 0.6));
    at(2100, () => sample("fire.mp3", 1, 1.4, 3.27));
  } else if (kind === "hadar") {
    sample("hadar.mp3", 1, 1.3, 1.05);
  } else if (kind === "orb") {
    const pitch = { acid: 260, cold: 900, fire: 180, lightning: 1300, poison: 220, thunder: 90 }[element];
    tone(1.1, pitch, pitch * 2, 0.2, "triangle"); at(850, glint);
    at(1100, () => tone(0.4, pitch * 3, pitch, 0.3, "sawtooth"));
    at(1500, () => { sample(HIT + "1"); tone(0.7, pitch, 30, 0.7, element === "lightning" ? "square" : "sine"); });
  } else if (kind === "guide") {
    tone(1.2, 400, 1200, 0.15, "triangle"); at(1200, glint);
    at(1600, () => { sample(HIT + "1"); [392, 587, 784].forEach(f => tone(1.2, f, f, 0.2)); });
  } else if (kind === "mace") {
    at(1180, () => tone(0.3, 500, 120, 0.15, "sawtooth"));
    at(1450, () => { sample("blunt.ogg", 1, 1.5); tone(0.4, 110, 30, 0.8); });
  } else if (kind === "bless" || kind === "whisper") {
    sample(kind + ".ogg", 1, 1.3);
  } else if (kind === "charm") {
    [660, 880, 1109, 1320].forEach((f, i) => at(i * 220, () => tone(1.4, f, f * 1.02, 0.14)));
  } else if (kind === "wind") {
    sample(CURE, 1.3, 1.1);
  } else if (kind === "surge") {
    tone(0.7, 90, 700, 0.3, "sawtooth"); at(600, () => { glint(); tone(0.6, 130, 50, 0.6); });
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
