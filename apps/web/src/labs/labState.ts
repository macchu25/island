import type { DevicePower } from '../ui';

/** What the player can do with a lab item: owned ("Đã có"), buy it ("Mua"), or not usable yet ("Chưa dùng được"). */
export type LabState = 'owned' | 'buy' | 'off';

/** Owned wins; an item no reaction uses yet cannot be bought. */
export const labState = (i: { owned: boolean; useful: boolean }): LabState => (i.owned ? 'owned' : i.useful ? 'buy' : 'off');

/** How a machine or a tank looks in each state: lit, on standby, powered down. */
export const POWER: Record<LabState, DevicePower> = { owned: 'on', buy: 'standby', off: 'off' };
