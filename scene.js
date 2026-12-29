import OBR from "./sdk.js";
import { canSee, distance, isSelf, MAX_TARGETS } from "./combat.js";

export class SceneError extends Error {}

export async function boundsOf(id) {
  const bounds = await OBR.scene.items.getItemBounds([id]);
  if (!bounds || !Number.isFinite(bounds.center?.x) || !Number.isFinite(bounds.center?.y) ||
      !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height) ||
      bounds.width <= 0 || bounds.height <= 0) throw new SceneError("Размер токена недоступен.");
  return bounds;
}

async function entry(item) {
  return item && { item, bounds: await boundsOf(item.id) };
}

export async function dimensions(ids, gm) {
  const [items, dpi] = await Promise.all([OBR.scene.items.getItems(ids), OBR.scene.grid.getDpi()]);
  const visible = new Map(items.filter(item => canSee(item, gm)).map(item => [item.id, item]));
  const results = await Promise.allSettled(ids.map(id => entry(visible.get(id))));
  const tokens = new Map();
  results.forEach((result, i) => {
    if (result.status === "fulfilled" && result.value) tokens.set(ids[i], result.value);
  });
  return { tokens, dpi: Number.isFinite(dpi) && dpi > 0 ? dpi : 150 };
}

export async function areaTargets(source, dpi) {
  const tokens = await OBR.scene.items.getItems(item => canSee(item, false) && item.id !== source.item.id);
  const after = await Promise.allSettled(tokens.map(entry));
  return after.flatMap(result => result.status === "fulfilled" && result.value ? [result.value] : [])
    .map(token => ({ token, distance: distance(source.bounds.center, token.bounds.center) }))
    .filter(match => match.distance <= dpi * 2.5)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MAX_TARGETS)
    .map(match => match.token);
}

export async function targetAt(event, gm, exclude) {
  if (canSee(event.target, gm) && event.target.id !== exclude) {
    const [item] = await OBR.scene.items.getItems([event.target.id]);
    if (canSee(item, gm)) return item;
  }
  const point = event.pointerPosition;
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  const candidates = await OBR.scene.items.getItems(item => canSee(item, gm) && item.id !== exclude);
  candidates.sort((a, b) => (a.layer === "MOUNT") - (b.layer === "MOUNT") || b.zIndex - a.zIndex);
  const measurements = await Promise.allSettled(candidates.map(entry));
  for (const result of measurements) {
    if (result.status !== "fulfilled" || !result.value) continue;
    const { item, bounds } = result.value;
    if (point.x >= bounds.min.x && point.y >= bounds.min.y && point.x <= bounds.max.x && point.y <= bounds.max.y) return item;
  }
  return null;
}

export async function localShot(command, attack, chosen, gm) {
  const to = isSelf(attack) ? command.from : command.to;
  const targets = attack.mode === "multi" ? [...new Set(chosen)].slice(0, 3) : [to];
  const ids = [...new Set([command.from, to, ...targets])];
  const { tokens, dpi } = await dimensions(ids, gm);
  const source = tokens.get(command.from);
  const target = tokens.get(to);
  if (!source || !target || targets.some(id => !tokens.has(id))) {
    throw new SceneError("Атакующий или цель больше недоступны.");
  }
  const victims = attack.mode === "area" ? await areaTargets(source, dpi) : targets.map(id => tokens.get(id));
  return { source, target, victims, dpi };
}

export async function remoteShot(event, gm) {
  const { tokens, dpi } = await dimensions([...new Set([event.from, event.to, ...event.targets])], gm);
  const source = tokens.get(event.from);
  const target = tokens.get(event.to);
  if (!source || !target) return null;
  const victims = event.targets.flatMap(id => tokens.has(id) ? [tokens.get(id)] : []);
  return { source, target, victims, dpi };
}

export async function movableTokens(shot, attack, gm) {
  const { source, victims } = shot;
  const others = attack.damage ? victims.filter(victim => victim.item.id !== source.item.id) : [];
  const tracks = [source, ...others].filter(token => token.item.visible !== false);
  if (gm) return tracks;
  const [character, mount, ownerOnly] = await Promise.all([
    OBR.player.hasPermission("CHARACTER_UPDATE"),
    OBR.player.hasPermission("MOUNT_UPDATE"),
    OBR.player.hasPermission("CHARACTER_OWNER_ONLY"),
  ]);
  return tracks.filter(({ item }) => !item.locked &&
    (item.layer === "MOUNT" ? mount : character && (!ownerOnly || item.createdUserId === OBR.player.id)));
}
