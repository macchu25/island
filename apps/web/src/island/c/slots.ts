export const SLOTS = ['cobblestone', 'stone-slabs', 'grass', 'rock', 'brick', 'sandstone', 'brass', 'timber', 'plaster', 'slate-roof'] as const;
export type Slot = (typeof SLOTS)[number];
export type Tier = 'high' | 'low';
