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
  normal: { label: "Обычный", size: 1.05, stop: 45, shake: 5, push: .85 },
  heavy: { label: "Сильный", size: 1.4, stop: 90, shake: 12, push: 1.2 },
  // stop не раздуваем: слишком длинный hit-stop обрывал хвост анимации и звука.
  crit: { label: "Крит", size: 1.75, stop: 110, shake: 18, push: 1.55 },
};

// Each contact marker is shared by the scene, the token motion and the audio.
// END включает хвост после HIT (кровь, импакт, затухание) — иначе спрайты срезаются.
export const END = {
  sword: 3400, bow: 3400, fire: 3400, hadar: 6200, mark: 5000, heal: 2800,
  orb: 3000, guide: 3000, mace: 3000, bless: 3600, charm: 3600, whisper: 2400, wind: 2000, surge: 2800,
  goblin: 3000, zombie: 3600, dragon: 3000, hex: 3000, toadBite: 2600, toadTongue: 2200,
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
  url.searchParams.set("v", "11.3.0");
  return url;
}

export function pref(key, fallback) {
  try { return localStorage.getItem("vadim-" + key) ?? fallback; }
  catch { return fallback; }
}

export function savePref(key, value) {
  try { localStorage.setItem("vadim-" + key, value); } catch {}
}
