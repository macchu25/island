export const LEVELS = [
  { name: 'Đồi Mây', sky: 'Nắng sớm', altitude: '850 m', id: 'h2', rare: 'Hydrollo Nắng Mai', tint: '#ffce57', goal: [1, 0, 3], start: [0, 3, 1], turnLimit: 12, rareChance: 0.10, weather: 'clear', atmosphereIds: ['hydrogen-peroxide', 'isoprene'] },
  { name: 'Đảo Sấm Sét', sky: 'Giông chiều', altitude: '1.650 m', id: 'n2', rare: 'Nitrolo Chớp Tím', tint: '#df9bff', goal: [0, 3, 2], start: [3, 1, 0], turnLimit: 10, rareChance: 0.20, weather: 'storm', atmosphereIds: ['nitrogen-dioxide', 'ozone'] },
  { name: 'Vùng Cực Quang', sky: 'Đêm cực quang', altitude: '2.800 m', id: 'o2', rare: 'Oxybree Ánh Sao', tint: '#58ffd6', goal: [3, 2, 0], start: [1, 0, 2], turnLimit: 8, rareChance: 0.35, weather: 'night', atmosphereIds: ['xenon', 'nitrogen-pentoxide', 'nitric-acid-trihydrate'] },
] as const;

export type Wind = { level: number; vanes: readonly number[]; collected: number; turnsLeft: number };
export const aligned = ({ level, vanes }: Wind) => LEVELS[level]!.goal.every((d, i) => d === vanes[i]);
export const visited = ({ level, collected }: Wind) => level < collected;
export const unlocked = (count: number, level: number) => Number.isInteger(level) && level >= 0 && level < LEVELS.length && level <= count;

export function atLevel(collected: number, level: number): Wind {
  const stage = LEVELS[level]!;
  return { level, collected, vanes: level < collected ? stage.goal : stage.start, turnsLeft: stage.turnLimit };
}

export function initialWind(value: string | null) {
  const n = Number(value);
  const collected = Number.isInteger(n) && n >= 0 && n <= LEVELS.length ? n : 0;
  return atLevel(collected, Math.min(collected, LEVELS.length - 1));
}

export function rotate(w: Wind, i: number): Wind {
  if (aligned(w) || w.turnsLeft <= 0 || !Number.isInteger(i) || i < 0 || i > 2) return w;
  // Higher winds also turn the next vane. At the summit a gust wraps around to the first.
  const vanes = w.vanes.map((d, j) => {
    const linked = (w.level > 0 && j === i + 1) || (w.level === 2 && i === 2 && j === 0);
    return i === j || linked ? (d + 1) % 4 : d;
  });
  return { ...w, vanes, turnsLeft: w.turnsLeft - 1 };
}

export function collect(w: Wind): Wind {
  if (!aligned(w) || visited(w)) return w;
  return { ...w, collected: w.level + 1 };
}

export function rollRareEncounter(chance: number, random = Math.random) {
  return random() < Math.max(0, Math.min(1, chance));
}
