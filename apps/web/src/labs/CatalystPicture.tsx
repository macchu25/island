import type { MonsterDef } from '@chemimon/shared';
import type { ReactElement } from 'react';
import { MonsterThumb } from '../monsters/MonsterThumb';
import { SwayThumb } from '../sway/SwayThumb';
import { Silhouette } from '../ui';

/** The catalyst's code from its item id: "catalyst:V2O5" → "V2O5". */
export const catalystCode = (itemId: string) => itemId.replace(/^catalyst:/, '');

/**
 * Liquid colour of a catalyst's tank when the catalog has no monster for it (the monster's own colour wins):
 * platinum grey, vanadium pentoxide orange, manganese dioxide brown-black.
 */
export const CATALYST_TINT: Record<string, string> = {
  Fe: '#b4552f',
  Pt: '#c9d1dc',
  V2O5: '#e3962c',
  MnO2: '#5a463b',
};

/* Drawn samples for catalysts the catalog has no monster for, viewBox 64 × 64. Decorative. */
const SAMPLES: Record<string, ReactElement> = {
  // Platinum gauze: a woven square of fine wire, rolled at one corner.
  Pt: (
    <>
      <path d="M14 18L46 12L52 44L20 52Z" fill="#8f99a6" stroke="#e8edf3" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M18 26L48 20M19 34L49 28M21 42L51 36M22 17L28 51M30 15.5L36 49.5M38 14L44 47.5" stroke="#dfe5ec" strokeWidth="0.9" />
      <path d="M46 12Q56 14 52 24" fill="none" stroke="#f4f7fa" strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
  // Vanadium pentoxide: a cluster of orange crystals on a small heap.
  V2O5: (
    <>
      <path d="M14 52Q32 44 50 52Z" fill="#9a5a14" />
      <path d="M20 50L17 30L25 16L31 30L28 50Z" fill="#d9821c" stroke="#ffd38a" strokeWidth="1" strokeLinejoin="round" />
      <path d="M29 51L31 24L39 10L44 26L38 51Z" fill="#f0a63a" stroke="#ffe1a6" strokeWidth="1" strokeLinejoin="round" />
      <path d="M38 51L43 34L50 31L49 51Z" fill="#c8741a" stroke="#ffd38a" strokeWidth="1" strokeLinejoin="round" />
      <path d="M25 18L27 46M39 12L36 48" stroke="#fff1cc" strokeWidth="0.8" strokeOpacity="0.7" />
    </>
  ),
  // Manganese dioxide: a heap of dark granules with dull highlights.
  MnO2: (
    <>
      <path d="M10 52Q32 30 54 52Z" fill="#3a2e28" stroke="#8c766a" strokeWidth="1" />
      {[[22, 44, 4], [30, 40, 4.5], [38, 44, 4], [26, 48, 3.5], [34, 48, 3.8], [42, 49, 3], [18, 50, 3], [32, 34, 3.4]].map(([cx, cy, r]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill="#4b3b33" stroke="#a48d80" strokeWidth="0.9" />
      ))}
    </>
  ),
};

/* An unknown catalyst: a plain crystal. */
const CRYSTAL = (
  <path d="M32 10L46 26L40 54H24L18 26Z M18 26H46M32 10L28 26L32 54L36 26Z" fill="#7d8796" stroke="#e1e7ee" strokeWidth="1.2" strokeLinejoin="round" />
);

/**
 * What floats in a catalyst's tank. A catalyst whose chemical has a monster in the catalog (Fe) shows that monster, swaying
 * when its sheet exists; the others (Pt, V2O5, MnO2 have no monster yet) show a drawn sample of the material.
 * Locked (`off`): the static picture darkened under the Silhouette's scan lines and lock badge, never the sway.
 */
export function CatalystPicture({ code, monster, size, off }: { code: string; monster?: MonsterDef; size: number; off: boolean }) {
  if (monster) {
    const still = <MonsterThumb assetKey={monster.assetKey} color={monster.color} formula={code} size={size} />;
    if (off) return <Silhouette>{still}</Silhouette>;
    return <SwayThumb kind="monsters" assetKey={monster.assetKey} size={size}>{still}</SwayThumb>;
  }
  const sample = (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false" data-sample={code in SAMPLES ? code : 'crystal'}>
      {SAMPLES[code] ?? CRYSTAL}
    </svg>
  );
  return off ? <Silhouette>{sample}</Silhouette> : sample;
}
