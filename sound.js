import { allowedAttack, END, HIT, pref, RELEASE, urlFor } from "./catalog.js?v=11.2.3";
import { PULL_START } from "./toad.js?v=11.2.3";

let context, output, grain;
const cache = new Map();
const playing = new Map();
const originals = [
  "sword.mp3", "bow.mp3", "fire.mp3", "hadar.mp3",
  "roar.ogg", "smite.ogg", "harp.ogg", "focus.ogg", "bless.ogg",
  "blunt.ogg", "whisper.ogg", "creak_1.ogg",
  "e_acid.ogg", "e_cold.ogg", "e_lightning.ogg", "e_poison.ogg", "e_thunder.ogg",
];
const orbCues = {
  acid:      { cue: -110, offset: .07, length: .65, level: 1.03, fade: .14 },
  cold:      { cue: -425, offset: .09, length: .84, level: 1.11, fade: .19 },
  lightning: { cue: -190, offset: .71, length: .66, level: .81, fade: .13 },
  poison:    { cue: -365, offset: .35, length: .89, level: .90, fade: .21 },
  thunder:   { cue: -50, offset: .19, length: .81, level: .89, fade: .23 },
};
const volume = (name, fallback, limit) => {
  const n = Number(pref("vol-" + name, fallback));
  return Number.isFinite(n) ? Math.min(limit, Math.max(0, n)) : fallback;
};

export function audio() {
  if (!context) {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    context = new Audio();
    output = context.createGain();
    const compressor = context.createDynamicsCompressor();
    output.connect(compressor).connect(context.destination);
  }
  return context;
}

export const audioReady = () => context?.state === "running";

function load(name) {
  if (!cache.has(name)) {
    const decode = fetch(urlFor(name), { signal: globalThis.AbortSignal?.timeout?.(7500) })
      .then(response => {
        if (!response.ok) throw new Error(name + " " + response.status);
        return response.arrayBuffer();
      })
      .then(bytes => audio().decodeAudioData(bytes))
      .catch(error => {
        cache.delete(name);
        throw error;
      });
    cache.set(name, decode);
  }
  return cache.get(name);
}

export function preload() {
  for (const name of originals) void load(name).catch(error => console.warn("Атаки: загрузка звука", error));
}

function tracked(job, source) {
  job.nodes.add(source);
  source.onended = () => job.nodes.delete(source);
  return source;
}

async function sample(job, name, rate = 1, amount = 1, offset = 0, length, fadeOut = 0) {
  const requested = performance.now();
  try {
    const buffer = await load(name);
    if (job.closed || !audioReady()) return;
    const playback = name.endsWith(".mp3") ? rate : rate * (.96 + Math.random() * .08);
    const missed = Math.max(0, performance.now() - requested - 28) * playback / 1000;
    const remaining = Math.min(buffer.duration - offset - missed, (length ?? buffer.duration) - missed);
    if (remaining <= 0) return;
    const c = audio();
    const source = tracked(job, c.createBufferSource());
    const gain = c.createGain();
    source.buffer = buffer;
    source.playbackRate.value = playback;
    gain.gain.value = amount;
    if (fadeOut > 0 && amount > 0) {
      const end = c.currentTime + remaining / playback;
      gain.gain.setValueAtTime(amount, Math.max(c.currentTime, end - fadeOut));
      gain.gain.exponentialRampToValueAtTime(.001, end);
    }
    source.connect(gain).connect(job.bus);
    source.start(0, offset + missed, remaining);
  } catch (error) {
    console.warn("Атаки: не удалось воспроизвести", name, error);
  }
}

function tone(job, length, from, to, amount, type = "sine") {
  if (amount <= 0) return;
  const c = audio(), t = c.currentTime;
  const osc = tracked(job, c.createOscillator()), gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.setValueAtTime(amount, t);
  gain.gain.exponentialRampToValueAtTime(.001, t + length);
  osc.connect(gain).connect(job.bus);
  osc.start(t);
  osc.stop(t + length);
}

function crack(job, length, frequency, amount, attack = .003) {
  if (amount <= 0) return;
  const c = audio(), start = c.currentTime;
  if (!grain) {
    grain = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const channel = grain.getChannelData(0);
    for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
  }
  const noise = tracked(job, c.createBufferSource()), filter = c.createBiquadFilter(), gain = c.createGain();
  noise.buffer = grain;
  filter.type = "bandpass";
  filter.frequency.value = frequency;
  gain.gain.setValueAtTime(.001, start);
  gain.gain.linearRampToValueAtTime(amount, start + attack);
  gain.gain.exponentialRampToValueAtTime(.001, start + length);
  noise.connect(filter).connect(gain).connect(job.bus);
  noise.start(start, Math.random(), length);
}

function glint(job) {
  tone(job, .45, 2600, 3300, .10);
  tone(job, .45, 3900, 4400, .05);
}

function later(job, ms, run) {
  const delay = job.at + ms - Date.now();
  if (!Number.isFinite(delay) || delay < -220) return;
  const timer = setTimeout(() => {
    job.timers.delete(timer);
    if (!job.closed && audioReady()) run();
  }, Math.max(0, delay));
  job.timers.add(timer);
}

function impact(job, power, hit) {
  const amount = volume("impact", 1, 1.5) * { normal: .35, heavy: .75, crit: 1.1 }[power];
  if (!amount) return;
  tone(job, power === "crit" ? 1.3 : .6, 85, 26, amount);
  crack(job, .09, 2600, amount * .9);
  if (power === "normal") return;
  for (let i = 0; i < (power === "crit" ? 9 : 4); i++) {
    later(job, hit + 90 + i * 55 + Math.random() * 40, () => crack(job, .07, 600 + Math.random() * 3000, amount * .35));
  }
  if (power === "crit") later(job, hit + 140, () => tone(job, 1.1, 55, 22, amount * .8));
}

export function stopSound(id) {
  const job = playing.get(id);
  if (!job) return;
  playing.delete(id);
  job.closed = true;
  clearTimeout(job.cleanup);
  for (const timer of job.timers) clearTimeout(timer);
  for (const node of job.nodes) {
    try { node.stop(); } catch {}
  }
  job.bus.disconnect();
}

export function stopAllSounds() {
  for (const id of playing.keys()) stopSound(id);
}

export function play(full, power = "normal", startAt = Date.now(), id = crypto.randomUUID()) {
  if (!allowedAttack(full) || !Number.isFinite(startAt) || !audioReady() || playing.has(id)) return;
  const c = audio();
  output.gain.value = volume("master", .7, 1);
  const bus = c.createGain();
  bus.connect(output);
  const job = { at: startAt, bus, timers: new Set(), nodes: new Set(), closed: false };
  playing.set(id, job);
  const [kind, element] = full.split("_");
  const hit = HIT[kind];
  const release = RELEASE[kind];
  const at = (ms, run) => later(job, ms, run);
  const clip = (ms, ...args) => at(ms, () => { void sample(job, ...args); });
  job.cleanup = setTimeout(() => stopSound(id), Math.max(0, startAt - Date.now()) + END[kind] + 1800);
  if (hit && !["orb", "toadBite", "toadTongue"].includes(kind)) at(hit, () => impact(job, power, hit));

  switch (kind) {
    case "sword":
      clip(0, "sword.mp3", 1, 1.3);
      at(1180, () => glint(job));
      break;
    case "bow":
      // Полный цикл лука: натяжение → выстрел → попадание (файлу 4.2 с).
      clip(0, "bow.mp3", 1, 1.25, 0, 1.35, .04);
      clip(release, "bow.mp3", 1, 1.35, 1.32, .38, .05);
      clip(hit, "bow.mp3", 1, 1.25, 2.30, .75, .1);
      break;
    case "fire":
      clip(0, "fire.mp3", 1, 1.3, .35, 1.55);
      at(1250, () => glint(job));
      clip(release, "fire.mp3", 1, 1.3, 2.05, .6);
      clip(hit, "fire.mp3", 1, 1.4, 3.27);
      break;
    case "hadar":
      clip(0, "hadar.mp3", 1, 1.3, 1.05);
      break;
    case "orb":
      if (element === "fire") {
        clip(release - 430, "fire.mp3", 1, .71, .58, .39, .13);
        clip(release, "fire.mp3", 1, .90, 2.05, .28, .07);
        clip(hit, "fire.mp3", 1, 1.03, 3.27, .73, .18);
      } else {
        const cue = orbCues[element];
        clip(hit + cue.cue, "e_" + element + ".ogg", 1, cue.level, cue.offset, cue.length, cue.fade);
        at(hit, () => tone(job, .20, 104, 35, volume("impact", 1, 1.5) * { normal: .19, heavy: .27, crit: .36 }[power]));
      }
      break;
    case "guide":
      at(0, () => tone(job, 1.2, 400, 1200, .15, "triangle"));
      at(release, () => glint(job));
      clip(hit, "smite.ogg", 1, 1.2);
      at(hit, () => crack(job, .12, 1640, .28));
      break;
    case "mace":
      at(1180, () => tone(job, .3, 500, 120, .15, "sawtooth"));
      clip(hit, "blunt.ogg", 1, 1.5);
      at(hit, () => tone(job, .4, 110, 30, .8));
      break;
    case "bless":
    case "whisper":
      clip(0, kind + ".ogg", 1, 1.3);
      break;
    case "charm":
      clip(0, "harp.ogg", 1, 1.3);
      break;
    case "heal":
      clip(80, "harp.ogg", 1.12, .68, .22, 1.15);
      at(480, () => glint(job));
      break;
    case "wind":
      at(60, () => crack(job, .73, 460, .27, .17));
      at(release, () => crack(job, .58, 1120, .22, .085));
      break;
    case "surge":
      clip(0, "roar.ogg", 1.15, .9);
      clip(650, "smite.ogg", .9, 1);
      at(650, () => tone(job, .6, 110, 40, .6));
      break;
    case "mark":
      clip(0, "focus.ogg", 1.2, 1.2);
      clip(1000, "creak_1.ogg", .8, 1);
      at(1000, () => tone(job, .25, 90, 45, .9));
      at(1220, () => tone(job, .3, 90, 40, .9));
      break;
    case "goblin":
      for (const t of [155, 340, 560, 913]) at(t, () => crack(job, .12, 530, .29));
      clip(release, "creak_1.ogg", 1.26, .61, 0, .25);
      clip(hit, "sword.mp3", 1.17, .83, 1.67, .52);
      break;
    case "zombie":
      for (const t of [290, 710, 1180]) at(t, () => crack(job, .38, 445, .31, .054));
      clip(release, "roar.ogg", .8, .49, .23, .45);
      clip(hit, "blunt.ogg", .73, 1.08, 0, .55);
      break;
    case "toadBite":
      at(105, () => tone(job, .29, 73, 48, .18, "triangle"));
      at(release, () => crack(job, .18, 440, .31, .085));
      clip(hit, "blunt.ogg", .83, .75, 0, .25, .105);
      at(hit, () => {
        crack(job, .15, 1440, .49);
        tone(job, .24, 126, 41, .41);
      });
      at(hit + 112, () => crack(job, .13, 617, .16, .028));
      break;
    case "toadTongue":
      at(126, () => tone(job, .28, 80, 53, .16, "triangle"));
      at(release, () => {
        crack(job, .23, 1580, .36, .072);
        tone(job, .21, 310, 128, .18, "triangle");
      });
      at(hit, () => {
        crack(job, .13, 970, .47);
        tone(job, .14, 168, 72, .33);
      });
      at(PULL_START, () => crack(job, .48, 286, .25, .055));
      at(PULL_START + 430, () => crack(job, .21, 580, .17, .055));
      break;
    case "dragon":
      clip(140, "roar.ogg", .76, .63, .18, .75);
      clip(release, "fire.mp3", .81, 1, 2.05, .65);
      clip(hit, "fire.mp3", .88, 1.18, 3.27, 1.15);
      break;
    case "hex":
      clip(120, "whisper.ogg", .8, .78, .2, 1.32);
      clip(hit, "hadar.mp3", .78, .67, 4.88, .9);
      break;
  }
}
