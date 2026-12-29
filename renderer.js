import OBR, { buildEffect } from "./sdk.js";
import { canSee, direction, getPreference, onAxis, SIMULTANEOUS, tokenSize } from "./combat.js";
import { cameraTrack, planEffects } from "./effects.js";

export const TEMPORARY = "com.vadim.fx/temporary-v11";
const FRAME_MS = 28;
const metadata = { [TEMPORARY]: true };

function applyPose(item, snapshot, center, turn, scale) {
  const { position, rotation, scale: base } = snapshot.item;
  const origin = snapshot.bounds.center;
  const angle = turn * Math.PI / 180;
  const x = (origin.x - position.x) * scale;
  const y = (origin.y - position.y) * scale;
  item.position = {
    x: center.x - (x * Math.cos(angle) - y * Math.sin(angle)),
    y: center.y - (x * Math.sin(angle) + y * Math.cos(angle)),
  };
  item.rotation = rotation + turn;
  item.scale = { x: base.x * scale, y: base.y * scale };
}

function updateMotion(job, ms) {
  if (!job.interaction || ms < 0) return;
  const { plan, event, moving, shot } = job;
  const { actor, victim } = plan.motion;
  const { a, view } = plan.frame;
  job.interaction[0](items => {
    for (const item of items) {
      const entry = moving.get(item.id);
      if (!entry) continue;
      if (item.id === event.from) {
        const pose = actor(ms);
        applyPose(item, entry, pose.center, pose.tilt, pose.scale);
      } else {
        const axis = job.attack.mode === "area" ? direction(a, entry.bounds.center) : view;
        const pose = victim(ms, axis, tokenSize(entry.bounds, shot.dpi));
        applyPose(item, entry, onAxis(entry.bounds.center, axis, pose.push), pose.tilt, pose.scale);
      }
    }
  });
}

function createItem(track, state) {
  const common = buildEffect().effectType(track.viewport ? "VIEWPORT" : "STANDALONE")
    .sksl(track.shader).uniforms(state.uniforms).layer(track.layer).locked(true).disableHit(true);
  const item = track.viewport ? common.build() :
    common.width(state.width).height(state.height).position(state.position).build();
  item.metadata = metadata;
  return item;
}

export class CombatRenderer {
  jobs = new Map();
  pendingDeletes = new Set();
  inFlight = false;
  timer = null;
  last = 0;
  cancellations = () => {};

  get full() { return this.jobs.size >= SIMULTANEOUS; }

  hasActor(id) {
    return [...this.jobs.values()].some(job => job.event.from === id);
  }

  add(event, attack, shot, moving) {
    if (this.full || this.jobs.has(event.id)) return false;
    const plan = planEffects(event, attack, shot.source, shot.target, shot.victims, shot.dpi);
    const reserved = new Set([...this.jobs.values()].flatMap(job => [...job.moving.keys()]));
    const moves = new Map(moving.filter(entry => !reserved.has(entry.item.id)).map(entry => [entry.item.id, entry]));
    const defaultMotion = matchMedia("(prefers-reduced-motion: reduce)").matches ? "off" : "on";
    const camera = cameraTrack(event, attack, plan.frame.view,
      getPreference("shake", defaultMotion) !== "off", getPreference("flash", defaultMotion) !== "off");
    const job = {
      event, attack, shot, plan, moving: moves, interaction: null, camera,
      tracks: plan.tracks.map(spec => ({ spec, item: null, done: false })),
      start: performance.now() + (event.at - Date.now()),
    };
    this.jobs.set(event.id, job);
    if (moves.size) {
      void this.startMotion(job);
    }
    this.queue();
    return true;
  }

  async startMotion(job) {
    try {
      const interaction = await OBR.interaction.startItemInteraction([...job.moving.values()].map(entry => entry.item));
      if (this.jobs.get(job.event.id) !== job) interaction[1]();
      else job.interaction = interaction;
    } catch (error) {
      console.warn("Атаки: временное движение недоступно", error);
    }
  }

  finish(job, interrupted) {
    if (this.jobs.get(job.event.id) !== job) return;
    this.jobs.delete(job.event.id);
    for (const track of job.tracks) {
      if (track.item && !track.done) this.pendingDeletes.add(track.item.id);
    }
    try { job.interaction?.[1](); } catch (error) { console.warn("Атаки: остановка движения", error); }
    if (interrupted) this.cancellations(job.event.id);
    this.queue();
  }

  invalidate(items, gm) {
    if (!this.jobs.size) return;
    const visible = new Set(items.filter(item => canSee(item, gm)).map(item => item.id));
    for (const job of this.jobs.values()) {
      if (!visible.has(job.event.from) || !visible.has(job.event.to) ||
          job.shot.victims.some(victim => !visible.has(victim.item.id))) this.finish(job, true);
    }
  }

  clear() {
    for (const job of this.jobs.values()) this.finish(job, true);
  }

  queue() {
    if (this.inFlight || this.timer !== null || !this.jobs.size && !this.pendingDeletes.size) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, Math.max(0, FRAME_MS - (performance.now() - this.last)));
  }

  async drain() {
    if (!this.pendingDeletes.size) return;
    const ids = [...this.pendingDeletes];
    try {
      await OBR.scene.local.deleteItems(ids);
    } catch (error) {
      if (await OBR.scene.isReady().catch(() => false)) {
        try { await OBR.scene.local.deleteItems(ids); }
        catch (again) { console.warn("Атаки: не удалось удалить временный эффект", again); }
      }
    } finally {
      for (const id of ids) this.pendingDeletes.delete(id);
    }
  }

  async tick() {
    this.inFlight = true;
    const now = this.last = performance.now();
    const born = [];
    const changes = new Map();
    const retired = [];
    let cameraUsed = [...this.jobs.values()].some(job =>
      job.tracks.some(track => track.spec.viewport && track.item && !track.done && now - job.start < track.spec.to));
    try {
      for (const job of this.jobs.values()) {
        const ms = now - job.start;
        if (ms >= job.plan.end) {
          this.finish(job, false);
          continue;
        }
        updateMotion(job, ms);
        if (job.camera && ms >= job.camera.from) {
          if (!cameraUsed && ms < job.camera.to) {
            job.tracks.push({ spec: job.camera, item: null, done: false });
            cameraUsed = true;
          }
          job.camera = null;
        }
        for (const track of job.tracks) {
          const { spec } = track;
          if (track.done || ms < spec.from) continue;
          if (ms >= spec.to) {
            track.done = true;
            if (track.item) this.pendingDeletes.add(track.item.id);
            retired.push(track);
            continue;
          }
          const state = spec.frame(ms);
          if (track.item) changes.set(track.item.id, state);
          else {
            track.item = createItem(spec, state);
            born.push(track.item);
          }
        }
      }
      await this.drain();
      if (born.length) await OBR.scene.local.addItems(born);
      if (changes.size) await OBR.scene.local.updateItems([...changes.keys()], items => {
        for (const item of items) {
          const state = changes.get(item.id);
          item.uniforms = state.uniforms;
          if (state.position) item.position = state.position;
        }
      });
    } catch (error) {
      console.error("Атаки: сбой воспроизведения", error);
      this.clear();
    } finally {
      // Scene teardown may arrive while addItems is awaiting the host response.
      for (const track of retired) track.item = null;
      this.inFlight = false;
      this.queue();
    }
  }
}
