const params = (search: string) => new URLSearchParams(search);

/** Island C is the map; `island=classic` is the only way to the old island (no UI for it). `island=c` still works. */
export function islandVariant(search: string): 'classic' | 'c' {
  return params(search).get('island') === 'classic' ? 'classic' : 'c';
}

/**
 * Stand-ins (on by default): until every plot is modelled, each unbuilt building plot shows the breeding place file,
 * each unbuilt habitat plot except Cloud Hill the metal place file. `standins=0` shows only the files that are really built.
 */
export function standinsEnabled(search: string): boolean {
  return islandVariant(search) === 'c' && params(search).get('standins') !== '0';
}

/** `&stats=1` (alias `&rehearsal=1`): the development readout over island C. */
export function statsEnabled(search: string): boolean {
  const p = params(search);
  return islandVariant(search) === 'c' && (p.get('stats') === '1' || p.get('rehearsal') === '1');
}
