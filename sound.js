import { clamp, getAttack, getPreference, POWER, realCueTime, seedOf } from "./combat.js";

// Each voice describes a transient, a moving noise band and optional resonances.
const VOICES = {
  cloth:   { length: .22, grain: [1280, 275, .22], attack: .035 },
  step:    { length: .18, grain: [880, 330, .28], body: [135, 59, .30] },
  scuff:   { length: .34, grain: [2600, 470, .31], body: [72, 48, .22], attack: .036 },
  drag:    { length: .57, grain: [1740, 330, .41], body: [75, 39, .18], attack: .066 },
  gasp:    { length: .43, grain: [790, 430, .22], body: [123, 72, .19], attack: .057 },
  flick:   { length: .22, grain: [2480, 960, .36], body: [213, 111, .12], attack: .027 },
  steel:   { length: .34, grain: [3950, 1070, .34], body: [137, 47, .52], rings: [874, 1949, 2790] },
  wood:    { length: .21, grain: [1830, 560, .44], body: [299, 121, .25], rings: [449] },
  thud:    { length: .39, grain: [860, 225, .42], body: [121, 41, .64], attack: .004 },
  crack:   { length: .78, grain: [2280, 287, .53], body: [109, 29, .65], attack: .013 },
  bone:    { length: .31, grain: [1540, 323, .46], body: [113, 51, .44], rings: [233, 419] },
  ignition:{ length: .48, grain: [390, 2460, .29], body: [96, 163, .17], attack: .12 },
  fire:    { length: .72, grain: [3050, 271, .53], body: [104, 32, .65], attack: .008 },
  cinder:  { length: .45, grain: [3500, 1820, .19], attack: .055 },
  cold:    { length: .61, grain: [5250, 1730, .40], body: [175, 90, .24], rings: [1390, 2471, 3730] },
  static:  { length: .37, grain: [4700, 510, .51], body: [174, 67, .32], rings: [711, 3290] },
  liquid:  { length: .60, grain: [510, 1920, .46], body: [209, 67, .40], attack: .017 },
  toxin:   { length: .84, grain: [1160, 204, .37], body: [126, 61, .30], attack: .072 },
  air:     { length: .67, grain: [1360, 289, .39], body: [75, 38, .22], attack: .077 },
  thunder: { length: .93, grain: [1630, 140, .59], body: [86, 24, .78], attack: .007 },
  glint:   { length: .51, grain: [3700, 3050, .12], rings: [731, 1241, 2053], attack: .024 },
  veil:    { length: .68, grain: [1010, 516, .14], rings: [443, 925, 1780], attack: .091 },
  whisper: { length: .68, grain: [2180, 385, .37], body: [163, 83, .15], attack: .091 },
  dark:    { length: .91, grain: [460, 103, .42], body: [89, 30, .61], attack: .065 },
  mark:    { length: .38, grain: [2380, 712, .22], body: [170, 91, .16], rings: [586, 1109] },
  mend:    { length: .83, grain: [2290, 549, .21], rings: [499, 996, 1508], attack: .084 },
  ward:    { length: .95, grain: [726, 253, .21], rings: [346, 842, 1220], attack: .112 },
};

// Clock anchors are shared with the motion and shader tracks.
// Sample entries are trim windows of the sounds supplied with version 10.
const SCORES = {
  sword: [
    ["start", 55, "cloth", .63], ["release", 0, "flick", .82],
    ["hit", 0, "steel", 1, ["sword.mp3", 1.66, .52, 1, .56]], ["hit", 162, "cinder", .34],
  ],
  mace: [
    ["start", 202, "step", .43], ["release", 46, "air", .49],
    ["hit", 0, "crack", 1, ["blunt.ogg", 0, .67, .94, .65]], ["hit", 135, "scuff", .35],
  ],
  bow: [
    ["start", 84, "cloth", .51, ["creak_1.ogg", 0, .30, .86, .43]],
    ["release", 0, "wood", .91, ["bow.mp3", 1.27, .34, 1, .42]], ["release", 90, "flick", .32],
    ["hit", 0, "thud", .52, ["bow.mp3", 2.37, .44, 1, .52]],
  ],
  fire: [
    ["start", 95, "ignition", .69, ["fire.mp3", .44, .48, 1.08, .39]],
    ["release", 0, "flick", .79, ["fire.mp3", 2.05, .49, 1.10, .54]],
    ["hit", 0, "fire", 1, ["fire.mp3", 3.27, .80, 1.08, .48]], ["hit", 265, "cinder", .56],
  ],
  hadar: [
    ["start", 115, "dark", .62, ["hadar.mp3", 1.05, .95, 1, .46]],
    ["release", 0, "gasp", .65], ["hit", 0, "dark", 1.18, ["hadar.mp3", 4.88, 1.14, 1, .44]],
    ["hit", 290, "drag", .45], ["hit", 615, "whisper", .23],
  ],
  charm: [
    ["start", 150, "veil", .51, ["harp.ogg", .04, .68, 1, .46]],
    ["release", 43, "whisper", .26], ["hit", 0, "veil", .75], ["hit", 290, "glint", .30],
  ],
  whisper: [
    ["start", 140, "whisper", .37, ["whisper.ogg", 0, .72, 1, .43]],
    ["release", 0, "whisper", .73], ["hit", 0, "dark", .61], ["hit", 135, "gasp", .32],
  ],
  mark: [
    ["start", 170, "cloth", .36, ["focus.ogg", .21, .76, 1.17, .43]],
    ["release", 73, "veil", .25], ["hit", 0, "mark", .90, ["creak_1.ogg", .06, .30, 1.13, .24]],
  ],
  heal: [["start", 100, "veil", .35], ["release", 0, "mend", .63], ["hit", 0, "mend", .83]],
  guide: [
    ["start", 120, "ward", .49], ["release", 0, "flick", .60],
    ["hit", 0, "glint", 1, ["smite.ogg", .14, .77, 1.08, .63]], ["hit", 25, "thud", .45],
  ],
  bless: [
    ["start", 84, "ward", .53, ["bless.ogg", .16, 1.03, 1, .36]],
    ["release", 0, "veil", .35], ["hit", 0, "ward", .81], ["hit", 268, "glint", .22],
  ],
  wind: [["start", 108, "gasp", .42], ["release", 0, "air", .68], ["hit", 0, "air", .80]],
  surge: [
    ["start", 75, "ward", .61, ["roar.ogg", .26, .66, 1.12, .35]], ["release", 0, "gasp", .41],
    ["hit", 0, "ward", .79, ["smite.ogg", .04, .70, .89, .44]], ["hit", 45, "thud", .42],
  ],
  orb_acid: [
    ["start", 105, "liquid", .43], ["release", 0, "flick", .45],
    ["hit", 0, "liquid", .96, ["e_acid.ogg", .08, .85, 1.10, .47]], ["hit", 182, "toxin", .32],
  ],
  orb_cold: [
    ["start", 165, "glint", .52], ["release", 0, "air", .56],
    ["hit", 0, "cold", .98, ["e_cold.ogg", .16, .79, 1.12, .50]], ["hit", 203, "cold", .28],
  ],
  orb_fire: [
    ["start", 125, "ignition", .94, ["fire.mp3", .45, .64, .87, .46]], ["release", 0, "air", .66],
    ["hit", 0, "fire", 1.23, ["fire.mp3", 3.27, 1.02, .87, .58]], ["hit", 243, "cinder", .66],
  ],
  orb_lightning: [
    ["start", 194, "static", .45], ["release", 0, "static", .85],
    ["hit", 0, "static", 1.15, ["e_lightning.ogg", .06, .63, 1.16, .55]], ["hit", 56, "thud", .43],
  ],
  orb_poison: [
    ["start", 150, "toxin", .52], ["release", 0, "liquid", .51],
    ["hit", 0, "toxin", .84, ["e_poison.ogg", .13, .91, .98, .51]], ["hit", 200, "whisper", .39],
  ],
  orb_thunder: [
    ["start", 180, "air", .55], ["release", 0, "flick", .62],
    ["hit", 0, "thunder", 1.07, ["e_thunder.ogg", .12, .86, .99, .50]],
  ],
  monster_goblin: [
    ["start", 151, "step", .62], ["start", 326, "step", .70], ["start", 539, "step", .77],
    ["release", -83, "scuff", .79], ["release", 40, "cloth", .62], ["release", 213, "step", .55],
    ["hit", -115, "flick", .66], ["hit", 0, "steel", .95],
    ["hit", 153, "scuff", .36], ["hit", 474, "step", .38],
  ],
  monster_zombie: [
    ["start", 126, "gasp", .54], ["start", 317, "drag", .69], ["start", 829, "drag", .70],
    ["release", 28, "gasp", .68], ["hit", -101, "flick", .64],
    ["hit", 0, "bone", 1.05, ["blunt.ogg", .01, .39, .69, .37]], ["hit", 204, "drag", .57],
  ],
  monster_ember: [
    ["start", 149, "gasp", .67], ["start", 385, "ignition", .86], ["release", 0, "fire", .89],
    ["hit", 0, "fire", 1.06], ["hit", 167, "cinder", .69], ["hit", 447, "cinder", .34],
  ],
  monster_hex: [
    ["start", 124, "dark", .62], ["release", 0, "whisper", .68],
    ["hit", 0, "dark", 1.07], ["hit", 152, "veil", .48], ["hit", 344, "whisper", .35],
  ],
};

const FILES = [...new Set(Object.values(SCORES).flatMap(score => score.flatMap(cue => cue[4] ? [cue[4][0]] : [])))];
const prefVolume = (key, fallback, max = 1) => {
  const n = Number(getPreference("vol-" + key, fallback));
  return Number.isFinite(n) ? clamp(n, 0, max) : fallback;
};

export function scoreOf(kind, power) {
  const a = getAttack(kind);
  const level = POWER[power];
  if (!a || !level) return [];
  return SCORES[kind].map(([key, offset, voice, gain, sample]) => {
    const t = key === "hit" ? a.hit + offset : key === "release" ? a.release + offset : offset;
    return { time: realCueTime(t, a, level), voice, gain, sample, impact: a.damage && key === "hit" && offset >= 0 };
  });
}

export class SoundEngine {
  context;
  master;
  noise;
  samples = new Map();
  loading = new Map();
  errors = new Set();
  jobs = new Map();

  get running() {
    return this.context?.state === "running";
  }

  open() {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio || this.context) return this.context;
    const ctx = this.context = new Audio();
    this.master = ctx.createGain();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 20;
    compressor.ratio.value = 4;
    compressor.attack.value = .004;
    compressor.release.value = .20;
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = Float32Array.from({ length: 1025 }, (_, i) => {
      const x = i / 512 - 1;
      const a = Math.abs(x);
      return a <= .78 ? x : Math.sign(x) * (.78 + .17 * (1 - Math.exp(-(a - .78) / .15)));
    });
    ceiling.oversample = "2x";
    this.master.connect(compressor).connect(ceiling).connect(ctx.destination);
    return ctx;
  }

  async unlock() {
    const ctx = this.open();
    if (ctx && ctx.state !== "running") await ctx.resume();
    return this.running;
  }

  // Failed optional samples fall back to the synthesized cue.
  // Leave a cooldown so a transient HTTP error can recover without spamming requests.
  async load(name) {
    if (this.samples.has(name) || this.loading.has(name) || this.errors.has(name) || !this.context) return;
    this.loading.set(name, true);
    try {
      const response = await fetch(new URL("./audio/" + name, import.meta.url), {
        signal: globalThis.AbortSignal?.timeout?.(6500),
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      this.samples.set(name, await this.context.decodeAudioData(await response.arrayBuffer()));
    } catch (error) {
      this.errors.add(name);
      console.warn("Атаки: звуковой слой пропущен", name, error);
      setTimeout(() => this.errors.delete(name), 15000);
    } finally {
      this.loading.delete(name);
    }
  }

  preload() {
    if (this.context) for (const name of FILES) void this.load(name);
  }

  makeNoise() {
    if (this.noise) return this.noise;
    const ctx = this.context;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const frames = buffer.getChannelData(0);
    let state = 725921;
    let low = 0;
    for (let i = 0; i < frames.length; i++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      const white = 2 * state / 4294967296 - 1;
      low = .74 * low + .26 * white;
      frames[i] = .67 * white + .33 * low;
    }
    this.noise = buffer;
    return buffer;
  }

  envelope(destination, when, length, peak, attack) {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(.0001, when);
    gain.gain.exponentialRampToValueAtTime(Math.max(peak, .0002), when + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, when + length);
    gain.connect(destination);
    return gain;
  }

  synth(job, cue, when, gain, seed) {
    const ctx = this.context;
    const voice = VOICES[cue];
    const attack = voice.attack ?? .008;
    if (voice.grain) {
      const [from, to, volume] = voice.grain;
      const grain = ctx.createBufferSource();
      grain.buffer = this.makeNoise();
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.Q.value = cue === "whisper" ? 1.7 : cue === "thunder" ? .58 : .88;
      band.frequency.setValueAtTime(from * (.96 + .08 * seed), when);
      band.frequency.exponentialRampToValueAtTime(to, when + voice.length * .65);
      grain.connect(band).connect(this.envelope(job.bus, when, voice.length, volume * gain, attack));
      grain.start(when, seed * .78, voice.length);
      job.nodes.push(grain);
    }
    if (voice.body) {
      const [from, to, volume] = voice.body;
      const oscillator = ctx.createOscillator();
      oscillator.type = cue === "bone" || cue === "gasp" || cue === "liquid" ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(from * (.94 + seed * .1), when);
      oscillator.frequency.exponentialRampToValueAtTime(to, when + voice.length * .62);
      oscillator.connect(this.envelope(job.bus, when, voice.length, volume * gain * .67, attack));
      oscillator.start(when);
      oscillator.stop(when + voice.length);
      job.nodes.push(oscillator);
    }
    for (const [i, r] of (voice.rings ?? []).entries()) {
      const oscillator = ctx.createOscillator();
      const tail = voice.length * (i === 0 ? .98 : .67);
      oscillator.frequency.setValueAtTime(r * (.97 + .05 * seed), when);
      oscillator.frequency.exponentialRampToValueAtTime(r * (i === 0 ? 1.044 : .978), when + tail);
      oscillator.connect(this.envelope(job.bus, when, tail, gain * .088 / (i + 1), attack));
      oscillator.start(when);
      oscillator.stop(when + tail);
      job.nodes.push(oscillator);
    }
  }

  play(event) {
    if (!this.running || this.jobs.has(event.id)) return;
    const score = scoreOf(event.kind, event.power);
    if (!score.length) return;
    const ctx = this.context;
    const master = prefVolume("master", .70);
    if (master === 0) return;
    const impact = prefVolume("impact", 1, 1.5);
    const start = ctx.currentTime + (event.at - Date.now()) / 1000;
    const bus = ctx.createGain();
    bus.connect(this.master);
    this.master.gain.setTargetAtTime(master, ctx.currentTime, .022);
    const job = { bus, nodes: [] };
    this.jobs.set(event.id, job);
    let end = ctx.currentTime;
    for (const [i, cue] of score.entries()) {
      const time = start + cue.time / 1000;
      if (time < ctx.currentTime - .075) continue;
      const when = Math.max(ctx.currentTime + .005, time);
      const gain = cue.gain * (cue.impact ? POWER[event.power].force * impact : .88);
      if (gain <= 0) continue;
      this.synth(job, cue.voice, when, gain, seedOf(event.id + i));
      end = Math.max(end, when + VOICES[cue.voice].length);
      if (cue.sample) {
        const [name, offset, duration, rate, volume] = cue.sample;
        const buffer = this.samples.get(name);
        if (!buffer) {
          void this.load(name);
          continue;
        }
        const sample = ctx.createBufferSource();
        sample.buffer = buffer;
        sample.playbackRate.value = rate;
        const clipped = Math.min(duration, buffer.duration - offset);
        if (clipped <= .025) continue;
        const sampleLength = clipped / rate;
        const amp = ctx.createGain();
        amp.gain.setValueAtTime(0, when);
        amp.gain.linearRampToValueAtTime(volume * gain, when + .011);
        amp.gain.setValueAtTime(volume * gain, when + sampleLength - .014);
        amp.gain.linearRampToValueAtTime(0, when + sampleLength);
        sample.connect(amp).connect(bus);
        sample.start(when, offset, clipped);
        job.nodes.push(sample);
        end = Math.max(end, when + sampleLength);
      }
    }
    job.timer = setTimeout(() => {
      bus.disconnect();
      this.jobs.delete(event.id);
    }, Math.max(30, (end - ctx.currentTime) * 1000 + 140));
  }

  stop(id) {
    const job = this.jobs.get(id);
    if (!job) return;
    clearTimeout(job.timer);
    const when = this.context.currentTime + .025;
    job.bus.gain.setTargetAtTime(0, this.context.currentTime, .006);
    for (const node of job.nodes) node.stop(when);
    setTimeout(() => job.bus.disconnect(), 40);
    this.jobs.delete(id);
  }

  stopAll() {
    for (const id of this.jobs.keys()) this.stop(id);
  }
}
