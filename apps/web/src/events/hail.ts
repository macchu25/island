export const WAVES = 6;
export const SITES = 12;
export const SCAN_MS = 2200;
export const SAMPLE_MS = 5000;

export function forecast(random = Math.random) {
  const sites = Array.from({ length: SITES }, (_, i) => i);
  return Array.from({ length: 3 }, () => sites.splice(Math.floor(random() * sites.length), 1)[0]!);
}

export function startWave(wave = 1, score = 0, streak = 0, samples = 0) {
  return {
    wave, score, streak, samples, targets: forecast(), hits: [] as number[],
    phase: 'scan' as 'scan' | 'collect' | 'clear' | 'storm' | 'timeout',
  };
}

export type Round = ReturnType<typeof startWave>;

export function sample(round: Round, site: number): Round {
  if (round.phase !== 'collect' || round.hits.includes(site) ||
      !Number.isInteger(site) || site < 0 || site >= SITES) return round;
  if (!round.targets.includes(site)) return { ...round, phase: 'storm', streak: 0 };
  const hits = [...round.hits, site];
  const rare = round.targets[0] === site;
  const streak = round.streak + 1;
  const base = rare ? 10 : 1;
  const score = round.score + Math.floor(base * Math.min(2.5, 1 + Math.floor((streak - 1) / 3) * 0.5));
  return { ...round, hits, streak, score, samples: round.samples + Number(rare),
    phase: hits.length === round.targets.length ? 'clear' : 'collect' };
}
