const params = (search: string) => new URLSearchParams(search);

/** Island C is the map; `island=classic` is the only way to the old island (no UI for it). `island=c` still works. */
export function islandVariant(search: string): 'classic' | 'c' {
  return params(search).get('island') === 'classic' ? 'classic' : 'c';
}

/**
 * Stand-ins (on by default): until every plot is modelled, each unbuilt building plot shows the breeding place file,
 * unbuilt habitats except Cloud Hill use the metal place file, and the base and scatter are repeated around the island.
 * `standins=0` shows only the files that are really built (the corner).
 */
export function standinsEnabled(search: string): boolean {
  return islandVariant(search) === 'c' && params(search).get('standins') !== '0';
}

/** `&stats=1` (alias `&rehearsal=1`): the development readout over island C. */
export function statsEnabled(search: string): boolean {
  const p = params(search);
  return islandVariant(search) === 'c' && (p.get('stats') === '1' || p.get('rehearsal') === '1');
}

/** `&water=1`: the detailed water from base.glb (vertex colours, foam, sky reflection) instead of the flat sea. */
export function detailedWater(search: string): boolean {
  return params(search).get('water') === '1';
}
