import type { Rarity } from '@chemimon/shared';
import type { CatKind } from './catRig';

/** The cats that have a card: those on the walking skeleton, and the pilot that flies over Đồi Mây (cloud/pilot.ts). */
export type CardCat = CatKind | 'pilot';

/** What a cat's card tells about it. */
export interface CatCardInfo {
  name: string;
  /** The kind of worker it is. */
  type: string;
  /** What it does for the player, in one sentence. */
  job: string;
  rarity: Rarity;
}

/**
 * The cats' cards. The cats are samples: they do not change a trip yet, so a card says what a cat is for and gives
 * no number. The texts and rarities are listed in docs/ui-rooms-new-copy.md for the owner's approval.
 */
export const CAT_CARDS: Record<CardCat, CatCardInfo> = {
  engineer: { name: 'Mèo Kĩ Sư', type: 'Thợ máy', job: 'Sửa máy ở mỏ, để chuyến khai thác xong sớm hơn.', rarity: 'rare' },
  thief: { name: 'Mèo Siêu Trộm', type: 'Săn kho báu', job: 'Lẻn vào hầm sâu, đôi khi mang về thêm một thùng quặng.', rarity: 'epic' },
  gentleman: { name: 'Mèo Quý Ông', type: 'Nhà ảo thuật', job: 'Rút một lá bài trước mỗi chuyến đi, đôi khi đổi vận cho cả đoàn.', rarity: 'legendary' },
  miner: { name: 'Mèo Thợ Mỏ', type: 'Thợ mỏ', job: 'Đào quặng cùng đoàn, để mỗi chuyến mang về nhiều hơn.', rarity: 'uncommon' },
  merchant: { name: 'Mèo Thương Lái', type: 'Chủ quầy', job: 'Trông quầy ở Chợ và mặc cả giúp bạn.', rarity: 'rare' },
  pilot: { name: 'Mèo Phi Công', type: 'Phi công', job: 'Lượn quanh Đồi Mây và báo hướng gió cho bạn.', rarity: 'rare' },
  chemist: { name: 'Mèo Hóa Học', type: 'Nhà hóa học', job: 'Đứng máy ở Buồng nguyên tử và ghi lại từng lượt thử.', rarity: 'epic' },
};

/** The game's rarity scale (the monsters' own), as a card names it. */
export const RARITY_LABEL: Record<Rarity, string> = {
  common: 'Thường',
  uncommon: 'Khá hiếm',
  rare: 'Hiếm',
  epic: 'Sử thi',
  legendary: 'Huyền thoại',
  mythic: 'Thần thoại',
};
