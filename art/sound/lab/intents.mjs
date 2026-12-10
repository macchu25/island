// Vietnamese intent per sound id (spec section 5): when it plays, and what it should sound like.
export const GROUPS = [
  { key: 'ui', title: 'Giao diện', ids: ['ui-click', 'panel-open', 'panel-close', 'tab-switch', 'error', 'camera-whoosh'] },
  { key: 'action', title: 'Hành động', ids: ['monster-tap', 'extractor-claim', 'breed-start', 'breed-no-reaction', 'breed-ready', 'breed-collect', 'discovery-new', 'discovery-first', 'coins-gain', 'coins-spend', 'order-deliver', 'expedition-send', 'expedition-return', 'craft-start', 'craft-done', 'lab-buy', 'quest-complete'] },
  { key: 'bg', title: 'Nền', ids: ['ambience-island', 'music-main'] },
];

export const INTENTS = {
  'ui-click': ['bấm bất kỳ nút nào', 'click mềm'],
  'panel-open': ['mở một bảng (Chợ, Xưởng, Codex, ...)', 'trượt lên nhẹ'],
  'panel-close': ['đóng bảng', 'trượt xuống nhẹ'],
  'tab-switch': ['đổi tab', 'tick nhỏ'],
  'error': ['server từ chối (thiếu Xu, thiếu hàng, ...)', '"bụp" trầm, không gắt'],
  'monster-tap': ['bấm một con quái trên đảo', '"boop" dễ thương'],
  'extractor-claim': ['Máy chiết cho một nguyên tố', 'lấp lánh, kết tinh'],
  'breed-start': ['bắt đầu lai tạo', 'bình thủy tinh, bọt bắt đầu sôi'],
  'breed-no-reaction': ['không có phản ứng', 'xì hơi nhỏ, "phụt"'],
  'breed-ready': ['đồng hồ đếm ngược của việc chờ (lai tạo, chuyến khai thác, chế tạo) về 0', 'chuông nhỏ "ting"'],
  'breed-collect': ['thu hoạch quái mới', '"pop" + lấp lánh'],
  'discovery-new': ['khám phá chất mới lần đầu', 'đoạn nhạc ngắn vui (1 đến 2 giây)'],
  'discovery-first': ['người đầu tiên của cả server khám phá', 'đoạn nhạc lớn hơn (2 đến 3 giây)'],
  'coins-gain': ['nhận Xu (bán, giao đơn)', 'đồng xu leng keng'],
  'coins-spend': ['tiêu Xu (phí, bản vẽ, giấy phép)', 'đồng xu rơi nhẹ'],
  'order-deliver': ['giao đơn hàng', 'chuông cửa hàng + vui'],
  'expedition-send': ['gửi quái đi khai thác', 'còi tàu nhỏ, sóng'],
  'expedition-return': ['bấm Nhận chuyến khai thác', 'chuông tàu'],
  'craft-start': ['bắt đầu chế tạo', 'búa gõ đe nhẹ, bánh răng'],
  'craft-done': ['bấm Nhận sản phẩm ở Xưởng', '"ting" kim loại'],
  'lab-buy': ['mua phòng thí nghiệm hoặc xúc tác', 'máy khởi động, "vù" lên'],
  'quest-complete': ['hoàn thành nhiệm vụ', 'đoạn nhạc ngắn (1 giây)'],
  'camera-whoosh': ['camera bay tới một công trình khi bấm', 'gió lướt nhẹ'],
  'ambience-island': ['luôn chạy khi ở đảo', 'sóng, chim, gió; vòng lặp 60 giây liền mạch'],
  'music-main': ['luôn chạy khi ở đảo', 'nhạc nền 2 đến 3 phút, lặp liền mạch'],
};
