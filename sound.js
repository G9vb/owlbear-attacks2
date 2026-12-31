// Часть звуков берётся из библиотеки PSFX (Peri Eskell), только для некоммерческой игры.
const PSFX = "https://raw.githubusercontent.com/JimHPerry/psfx/main/library/";
let ctx, master;
// Общая громкость: всё звучит мягче.
const volume = (name, fallback) => Number(localStorage.getItem("vadim-vol-" + name) ?? fallback);
const out = () => { if (!master) { master = audio().createGain();  const c = audio().createDynamicsCompressor(); master.connect(c); c.connect(audio().destination); } master.gain.value = volume("master", 0.7); return master; };
const cache = {};
export const audio = () => (ctx ??= new AudioContext());
const load = name => (cache[name] ??= fetch(name.includes("/") ? PSFX + name + ".ogg" : "./" + name)
  .then(r => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); })
  .then(b => audio().decodeAudioData(b)));
async function sample(name, rate = 1, volume = 1, offset = 0, length) {
  const buffer = await load(name);
  const source = audio().createBufferSource(), gain = audio().createGain();
  source.buffer = buffer;
  // Лёгкий разброс высоты, кроме ваших точно размеченных файлов.
  source.playbackRate.value = name.endsWith(".mp3") ? rate : rate * (0.96 + Math.random() * 0.08);
  gain.gain.value = volume;
  source.connect(gain).connect(out());
  source.start(0, offset, length);
}
const BOW = "ranged-weapons/longbow/v1/longbow-003-30ft", HADAR = "1st-level-spells/arms-of-hadar/v1/arms-of-hadar-00";
const CURE = "1st-level-spells/cure-wounds/v1/cure-wounds-00", FIRE = "cantrips/fire-bolt/v1/fire-bolt-001-30ft";
// Грузим звуки заранее, чтобы они не запаздывали.
export function preload() {
  const hits = [0, 1].map(n => "impacts/slashing/v1/meleeattack-impacts-slashing-0" + n);
  ["sword.mp3", "bow.mp3", "fire.mp3", "hadar.mp3", CURE, "roar.ogg", "smite.ogg", "harp.ogg", "focus.ogg", ...["acid", "cold", "lightning", "poison", "thunder"].map(e => `e_${e}.ogg`), "chomp.ogg", "missile.ogg", "bless.ogg", "blunt.ogg", "whisper.ogg", ...hits, "creak_1.ogg"].forEach(n => load(n).catch(() => {}));
}
function tone(length, from, to, volume, type = "sine") {
  const t = audio().currentTime, osc = audio().createOscillator(), gain = audio().createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + length);
  osc.connect(gain).connect(out());
  osc.start(t);
  osc.stop(t + length);
}
const glint = () => { tone(0.45, 2600, 3300, 0.1); tone(0.45, 3900, 4400, 0.05); };
const HIT = "impacts/slashing/v1/meleeattack-impacts-slashing-0";
function crack(length, frequency, gainValue) {
  const c = audio(), buffer = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate);
  buffer.getChannelData(0).forEach((_, i, d) => { d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; });
  const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
  source.buffer = buffer;
  filter.type = "bandpass";
  filter.frequency.value = frequency;
  gain.gain.value = gainValue;
  source.connect(filter).connect(gain).connect(out());
  source.start();
}
// Слои удара поверх основного звука: саб-бас, щелчок, осколки.
function layers(power) {
  const v = volume("impact", 1) * { normal: 0.35, heavy: 0.75, crit: 1.1 }[power];
  if (!v) return;
  tone(power === "crit" ? 1.3 : 0.6, 85, 26, v);
  crack(0.09, 2600, v * 0.9);
  if (power === "normal") return;
  for (let i = 0; i < (power === "crit" ? 9 : 4); i++)
    setTimeout(() => crack(0.07, 600 + Math.random() * 3000, v * 0.35), 90 + i * 55 + Math.random() * 40);
  if (power === "crit") setTimeout(() => tone(1.1, 55, 22, v * 0.8), 140);
}
const MOMENT = { sword: 1700, mace: 1450, bow: 2400, fire: 2100, hadar: 3850, orb: 1500, guide: 1600, whisper: 500, dagger: 450, bite: 900, tongue: 1100, zombie: 2900, goblin: 2100, missiles: 1350, claws: 1850, wclaws: 650, wolfbite: 1000, pounce: 1000, club: 1500, ray: 1000, mbow: 950, cut: 800, dawn: 1700, burning: 900 };
export function play(full, power = "normal") {
  out().gain.value = volume("master", 0.7);
  const id = full.split("_")[0];
  const moment = MOMENT[{ sbow: "mbow", gbow: "mbow", rbow: "mbow", ssword: "cut", rsword: "cut" }[id] ?? id];
  if (moment) setTimeout(() => layers(power), moment);
  const [raw, element] = full.split("_");
  const kind = { sbow: "mbow", gbow: "mbow", rbow: "mbow", ssword: "cut", rsword: "cut" }[raw] ?? raw;
  // Стук костей у скелетов.
  if (raw === "sbow" || raw === "ssword") for (let i = 0; i < 7; i++) setTimeout(() => crack(0.05, 1300 + Math.random() * 900, 0.8), i * 75);
  const at = (ms, f) => setTimeout(f, ms);
  if (kind === "sword") {
    sample("sword.mp3", 1, 1.3);
    at(1180, glint);
  } else if (kind === "bow") {
    // Ваш файл целиком: спуск на 1,3 с, попадание на 2,4 с.
    sample("bow.mp3", 1, 1.3);
  } else if (kind === "fire") {
    // Заряд, пуск и взрыв из одного файла.
    sample("fire.mp3", 1, 1.3, 0.35, 1.55); at(1250, glint);
    at(1550, () => sample("fire.mp3", 1, 1.3, 2.05, 0.6));
    at(2100, () => sample("fire.mp3", 1, 1.4, 3.27));
  } else if (kind === "hadar") {
    sample("hadar.mp3", 1, 1.3, 1.05);
  } else if (kind === "orb") {
    at(850, glint);
    if (element === "fire") {
      sample("fire.mp3", 1, 1.2, 0.35, 0.9);
      at(1000, () => sample("fire.mp3", 1, 1.2, 2.05, 0.6));
      at(1500, () => sample("fire.mp3", 1, 1.3, 3.27));
    } else {
      at({ lightning: 850, cold: 850, poison: 250 }[element] ?? 1100, () => sample(`e_${element}.ogg`, 1, element === "poison" ? 0.9 : 1.3));
      if (element === "lightning") for (let i = 0; i < 14; i++) at(i * 70, () => tone(0.04, 1800 + Math.random() * 3000, 200, 0.12, "square"));
      at(1500, () => tone(0.5, 110, 30, 0.6));
    }
  } else if (kind === "guide") {
    sample("focus.ogg", 1.3, 0.45); at(1200, () => sample("whisper.ogg", 1.6, 0.5));
    at(1600, () => { sample(HIT + "1"); sample("smite.ogg", 1, 1.2); });
  } else if (kind === "mace") {
    at(1180, () => tone(0.3, 500, 120, 0.15, "sawtooth"));
    at(1450, () => { sample("blunt.ogg", 1, 1.5); tone(0.4, 110, 30, 0.8); });
  } else if (kind === "bless" || kind === "whisper") {
    sample(kind + ".ogg", 1, 1.3);
  } else if (kind === "charm") {
    sample("harp.ogg", 1, 1.3);
  } else if (kind === "wind") {
    sample(CURE, 1.3, 1.1);
  } else if (kind === "dagger") {
    for (const t of [420, 630]) at(t, () => { crack(0.14, 4200, 0.9); sample(HIT + "1", 1.35, 1.1); });
  } else if (kind === "bite") {
    tone(0.5, 140, 90, 0.35, "square"); at(880, () => { sample("chomp.ogg", 0.8, 1.6); sample("blunt.ogg", 1.1, 1.1); });
  } else if (kind === "tongue") {
    for (const t of [0, 260]) at(t, () => tone(0.22, 130, 80, 0.4, "square"));
    at(920, () => { crack(0.2, 900, 1.2); tone(0.2, 200, 900, 0.35, "sawtooth"); });
    at(1100, () => sample("e_acid.ogg", 1.2, 1)); at(1500, () => tone(0.75, 320, 90, 0.3, "triangle"));
  } else if (kind === "zombie") {
    sample("roar.ogg", 0.55, 1.1); at(1600, () => sample("roar.ogg", 0.5, 0.8));
    at(2880, () => sample("chomp.ogg", 0.65, 1.6));
  } else if (kind === "goblin") {
    [0, 110, 220, 330].forEach((t, i) => at(t, () => tone(0.09, 750 + i * 90, 520, 0.2, "square")));
    at(850, () => { sample("blunt.ogg", 1.3, 1.2); tone(0.45, 600, 140, 0.25, "triangle"); });
    at(1750, () => tone(0.3, 300, 1100, 0.2, "square"));
    at(2080, () => sample(HIT + "0", 1.1, 1.3));
  } else if (kind === "missiles") {
    at(880, () => sample("missile.ogg", 0.95, 1.3));
    for (const t of [1350, 1550, 1750]) at(t, () => tone(0.25, 900, 200, 0.3));
  } else if (kind === "claws" || kind === "wclaws") {
    if (kind === "claws") sample("roar.ogg", 0.6, 0.9); else sample("roar.ogg", 1.5, 0.7);
    for (const t of [-150, 150]) at(MOMENT[kind] + t, () => { crack(0.2, 3200, 1.1); sample(HIT + "1", 1.15, 1.1); });
  } else if (kind === "wolfbite" || kind === "pounce") {
    sample("roar.ogg", 1.35, 1); at(760, () => crack(0.25, 700, 0.9));
    at(980, () => { sample("chomp.ogg", 0.7, 1.7); sample("blunt.ogg", 0.9, 1.3); });
    if (kind === "pounce") at(1220, () => { tone(0.5, 90, 30, 0.9); crack(0.3, 400, 1); });
  } else if (kind === "club") {
    sample("roar.ogg", 0.75, 0.8); at(1150, () => tone(0.35, 300, 60, 0.3, "sawtooth"));
    at(1490, () => { sample("blunt.ogg", 0.65, 1.8); tone(1.4, 70, 22, 1.1); crack(0.45, 250, 1.4); });
  } else if (kind === "ray") {
    at(850, () => sample("e_cold.ogg", 1, 1.3));
  } else if (kind === "mbow") {
    sample("creak_1.ogg", 0.85, 1); at(700, () => { crack(0.12, 1100, 1.3); tone(0.12, 160, 70, 0.5, "triangle"); });
    at(940, () => { sample("blunt.ogg", 1.7, 0.9); crack(0.08, 2400, 0.9); });
  } else if (kind === "cut") {
    at(620, () => crack(0.22, 1700, 1.1)); at(790, () => { sample(HIT + "0", 0.85, 1.3); tone(0.25, 130, 50, 0.5); });
  } else if (kind === "falselife") {
    for (let i = 0; i < 10; i++) at(i * 100, () => crack(0.05, 1200 + i * 120, 0.6));
    for (const t of [1300, 1560, 1900, 2160]) at(t, () => tone(0.18, 75, 40, 0.9));
  } else if (kind === "light") {
    sample(CURE, 1.5, 0.7); at(400, glint);
  } else if (kind === "truestrike") {
    sample("focus.ogg", 1.5, 0.7); at(1000, () => { tone(0.8, 1760, 1760, 0.18); tone(0.8, 2637, 2637, 0.1); });
  } else if (kind === "hand") {
    sample("harp.ogg", 1.5, 0.9); at(600, glint);
  } else if (kind === "dawn") {
    sample("focus.ogg", 0.9, 1); at(300, glint);
    at(1400, () => { sample("smite.ogg", 0.85, 1.4); tone(1.6, 110, 28, 0.9); });
  } else if (kind === "ward") {
    glint(); sample("smite.ogg", 1.8, 0.7);
  } else if (kind === "burning") {
    sample("fire.mp3", 1, 1.3, 2.05, 0.6); at(350, () => sample("fire.mp3", 0.9, 1.3, 3.27));
  } else if (kind === "faerie") {
    sample("harp.ogg", 1.25, 1); at(700, glint);
  } else if (kind === "hword") {
    sample("harp.ogg", 1.8, 0.6); at(850, () => sample(CURE, 1.25, 1));
  } else if (kind === "sfaith") {
    sample("smite.ogg", 0.7, 0.8); at(750, () => { sample("bless.ogg", 1.2, 0.8); tone(0.8, 330, 330, 0.2, "triangle"); });
  } else if (kind === "surge") {
    sample("roar.ogg", 1.15, 0.9); at(650, () => { sample("smite.ogg", 0.9, 1); tone(0.6, 110, 40, 0.6); });
  } else if (kind === "mark") {
    sample("mark.mp3", 1, 1.2).catch(() => {
      sample("focus.ogg", 1.2, 1.2);
      at(1000, () => tone(0.25, 90, 45, 0.9));
      at(1220, () => tone(0.3, 90, 40, 0.9));
    });
  } else {
    sample("1st-level-spells/cure-wounds/v1/cure-wounds-00", 1, 1.3);
  }
}
