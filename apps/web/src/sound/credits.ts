export interface SoundCredit { id: string; title: string; author: string; license: string; url: string }

const isCredit = (v: unknown): v is SoundCredit => {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return ['id', 'title', 'author', 'license', 'url'].every((k) => typeof o[k] === 'string');
};

/** Reads the credits list; returns [] when the file is missing or invalid. */
export async function loadCredits(url = '/assets/sound/credits.json'): Promise<SoundCredit[]> {
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const data: unknown = await res.json();
    return Array.isArray(data) && data.every(isCredit) ? data : [];
  } catch {
    return [];
  }
}
