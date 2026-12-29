export const HEROES = {
  "Валентин": [["sword", "⚔ Меч"], ["surge", "⚡ Всплеск"], ["wind", "💨 Дыхание"]],
  "Мердок": [["fire", "🔥 Огонь"], ["hadar", "🐙 Хадар"], ["charm", "💗 Очарование"], ["orb", "🔮 Сфера"], ["whisper", "👂 Шёпот"]],
  "Элария": [["bow", "🏹 Лук"], ["mark", "🎯 Метка"], ["heal", "✨ Лечение"]],
  "Люциан": [["heal", "✨ Лечение"], ["guide", "🌟 Снаряд"], ["mace", "🔨 Булава"], ["bless", "🙏 Bless"]],
};
export const ELEMENTS = [
  ["orb_acid", "Кислота"], ["orb_cold", "Холод"], ["orb_fire", "Огонь"],
  ["orb_lightning", "Молния"], ["orb_poison", "Яд"], ["orb_thunder", "Гром"],
];
export const MONSTERS = {
  "Физические": [["goblin", "Гоблин"], ["zombie", "Зомби"], ["toadBite", "Жаба · укус"], ["toadTongue", "Жаба · язык"]],
  "Магические": [["dragon", "Огненное дыхание"], ["hex", "Проклятие тени"]],
};
export const POWER = {
  normal: { label: "Обычный", size: 1.08, stop: 55, shake: 6, push: .9 },
  heavy: { label: "Сильный", size: 1.55, stop: 130, shake: 15, push: 1.35 },
  crit: { label: "Крит", size: 2.15, stop: 240, shake: 28, push: 1.9 },
};

// Each contact marker is shared by the scene, the token motion and the audio.
export const END = {
  sword: 2600, bow: 2490, fire: 2900, hadar: 6200, mark: 5000, heal: 2600,
  orb: 2460, guide: 2470, mace: 2200, bless: 3500, charm: 3600, whisper: 2200, wind: 1700, surge: 2500,
  goblin: 2340, zombie: 3150, dragon: 2410, hex: 2710, toadBite: 1610, toadTongue: 2050,
};
export const HIT = {
  sword: 1700, bow: 1670, fire: 2100, hadar: 3850, orb: 1500, guide: 1600, mace: 1450, whisper: 500,
  goblin: 1200, zombie: 1650, dragon: 1210, hex: 1320, toadBite: 950, toadTongue: 660,
};
export const RELEASE = {
  sword: 1450, bow: 1340, fire: 1550, hadar: 2800, orb: 1100, guide: 1200, mace: 1250, whisper: 100, wind: 460,
  goblin: 735, zombie: 1270, dragon: 720, hex: 790, toadBite: 550, toadTongue: 440,
};
export const isMonster = full => Object.values(MONSTERS).some(group => group.some(([id]) => id === full));
export const allowedAttack = full => typeof full === "string" && full !== "orb" &&
  (Object.hasOwn(END, full) || ELEMENTS.some(([id]) => id === full));
export const selfCast = kind => kind === "hadar" || kind === "wind" || kind === "surge";
export const acceptsSelf = kind => selfCast(kind) || kind === "heal" || kind === "bless";
export const isToken = item => item?.type === "IMAGE" && (item.layer === "CHARACTER" || item.layer === "MOUNT");

export const AIM = "com.vadim.fx/aim";
export const PLAY = "com.vadim.fx/play";
export const MONSTER_PLAY = "com.vadim.fx/monster-play-v11.1";
export const AUDIO = "com.vadim.fx/audio-v11.1";

export function urlFor(name) {
  const url = new URL(name, import.meta.url);
  url.searchParams.set("v", "11.2.3");
  return url;
}

export function pref(key, fallback) {
  try { return localStorage.getItem("vadim-" + key) ?? fallback; }
  catch { return fallback; }
}

export function savePref(key, value) {
  try { localStorage.setItem("vadim-" + key, value); } catch {}
}
