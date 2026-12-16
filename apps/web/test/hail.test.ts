import { expect, it } from 'vitest';
import { forecast, sample, startWave, type Round } from '../src/events/hail';

it('draws distinct sites even at the edges of the random range', () => {
  expect(forecast(() => 0)).toEqual([0, 1, 2]);
  expect(forecast(() => 0.999)).toEqual([11, 10, 9]);
});

it('only scores each site once while collecting and closes the wave', () => {
  const scan = startWave();
  expect(sample(scan, 0)).toBe(scan);
  const round: Round = { ...scan, phase: 'collect', targets: [0, 1, 2] };
  const first = sample(round, 0);
  expect(sample(first, 0)).toBe(first);
  const done = sample(sample(first, 1), 2);
  expect(done).toMatchObject({ score: 12, samples: 1, streak: 3, phase: 'clear' });
  expect(sample(done, 3)).toBe(done);
});

it('caps the bonus and breaks the streak on a wrong tile', () => {
  const round: Round = { ...startWave(6, 100, 15), phase: 'collect', targets: [1, 2, 3] };
  expect(sample(sample(round, 1), 0)).toMatchObject({ score: 125, streak: 0, phase: 'storm' });
});
