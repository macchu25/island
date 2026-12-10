export const SOUND_IDS = [
  'ui-click', 'panel-open', 'panel-close', 'tab-switch', 'error', 'monster-tap', 'extractor-claim',
  'breed-start', 'breed-no-reaction', 'breed-ready', 'breed-collect', 'discovery-new', 'discovery-first',
  'coins-gain', 'coins-spend', 'order-deliver', 'expedition-send', 'expedition-return', 'craft-start',
  'craft-done', 'lab-buy', 'quest-complete', 'camera-whoosh', 'ambience-island', 'music-main',
] as const;
export type SoundId = (typeof SOUND_IDS)[number];
export type Bus = 'music' | 'ambience' | 'sfx';

export const SOUND_BUS: Record<SoundId, Bus> = Object.fromEntries(
  SOUND_IDS.map((id) => [id, id === 'music-main' ? 'music' : id === 'ambience-island' ? 'ambience' : 'sfx']),
) as Record<SoundId, Bus>;

const ACTION: SoundId[] = [
  'breed-collect', 'order-deliver', 'lab-buy', 'craft-done', 'expedition-return', 'breed-start', 'craft-start',
  'expedition-send', 'extractor-claim', 'breed-no-reaction', 'error', 'breed-ready', 'monster-tap',
];
/** Higher number wins inside one grouping window. Action sounds keep their listed order. */
export const SOUND_PRIORITY: Record<SoundId, number> = (() => {
  const p = {} as Record<SoundId, number>;
  for (const id of SOUND_IDS) p[id] = 0;
  p['ui-click'] = 1;
  p['panel-open'] = p['panel-close'] = p['tab-switch'] = 2;
  p['camera-whoosh'] = 3;
  p['coins-gain'] = p['coins-spend'] = 4;
  ACTION.forEach((id, i) => { p[id] = 30 - i; });
  p['quest-complete'] = 50;
  p['discovery-new'] = 60;
  p['discovery-first'] = 70;
  return p;
})();

/** While one of these plays, the music bus ducks. */
export const DUCK_IDS: ReadonlySet<SoundId> = new Set<SoundId>(['discovery-new', 'discovery-first', 'quest-complete']);
export const LOOP_IDS: readonly SoundId[] = ['ambience-island', 'music-main'];
