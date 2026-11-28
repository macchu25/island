const params = (search: string) => new URLSearchParams(search);

export function islandVariant(search: string): 'classic' | 'c' {
  return params(search).get('island') === 'c' ? 'c' : 'classic';
}

export function rehearsalEnabled(search: string): boolean {
  const p = params(search);
  return p.get('island') === 'c' && p.get('rehearsal') === '1';
}

/** `&stats=1`: the development readout on the normal island C page (rehearsal mode always shows it). */
export function statsEnabled(search: string): boolean {
  const p = params(search);
  return p.get('island') === 'c' && (p.get('rehearsal') === '1' || p.get('stats') === '1');
}

/** `&water=1`: the detailed water from base.glb (vertex colours, foam, sky reflection) instead of the flat sea. */
export function detailedWater(search: string): boolean {
  return params(search).get('water') === '1';
}
