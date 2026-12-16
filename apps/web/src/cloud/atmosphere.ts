export type AtmosphereCategory = 'gas' | 'compound' | 'radical' | 'ion' | 'crystal';
export type AtmosphereRarity = 'common' | 'rare' | 'extreme';
export type CloudWeather = 'clear' | 'storm' | 'night' | 'sea-wind' | 'cold';

export type AtmosphereEntry = {
  id: string;
  formula: string;
  vietnameseName: string;
  category: AtmosphereCategory;
  rarity: AtmosphereRarity;
  cloudLayer: 'h2' | 'n2' | 'o2';
  weather: CloudWeather;
  naturalRole: string;
  practicalUse: string;
  clue: string;
};

export const ATMOSPHERE_ENTRIES: readonly AtmosphereEntry[] = [
  {
    id: 'xenon', formula: 'Xe', vietnameseName: 'Xenon', category: 'gas', rarity: 'extreme',
    cloudLayer: 'o2', weather: 'night',
    naturalRole: 'Khí hiếm tự nhiên trong không khí khô, khoảng 0,09 ppm.',
    practicalUse: 'Đèn công suất cao, laser, thiết bị y tế và động cơ ion vệ tinh.',
    clue: 'Tìm trong Vùng Cực Quang khi bầu trời chuyển sang đêm.',
  },
  {
    id: 'carbonyl-sulfide', formula: 'OCS', vietnameseName: 'Carbonyl sulfide', category: 'compound', rarity: 'extreme',
    cloudLayer: 'h2', weather: 'sea-wind',
    naturalRole: 'Khí lưu huỳnh có nguồn tự nhiên từ đại dương, khoảng 500 ppt trong tầng đối lưu.',
    practicalUse: 'Chỉ dấu nghiên cứu chu trình lưu huỳnh và vận chuyển khí lên tầng bình lưu.',
    clue: 'Đợi gió biển mạnh đi qua đảo nổi.',
  },
  {
    id: 'methyl-iodide', formula: 'CH₃I', vietnameseName: 'Methyl iodide', category: 'compound', rarity: 'extreme',
    cloudLayer: 'h2', weather: 'sea-wind',
    naturalRole: 'Hợp chất iodine tự nhiên trong lớp không khí sát biển, ở mức ppt.',
    practicalUse: 'Nghiên cứu chu trình iodine và hóa học khí quyển biển.',
    clue: 'Khảo sát cây cầu phía biển khi hướng gió đổi.',
  },
  {
    id: 'nitric-acid-trihydrate', formula: 'HNO₃·3H₂O', vietnameseName: 'Axit nitric trihydrat', category: 'crystal', rarity: 'extreme',
    cloudLayer: 'o2', weather: 'cold',
    naturalRole: 'Tinh thể trong mây tầng bình lưu vùng cực, góp phần vào hóa học ozone.',
    practicalUse: 'Đối tượng nghiên cứu mây tầng bình lưu, ozone và khí hậu.',
    clue: 'Bay lên tầng cao trong sự kiện lạnh sâu.',
  },
  {
    id: 'hydrogen-peroxide', formula: 'H₂O₂', vietnameseName: 'Hydro peroxide', category: 'compound', rarity: 'rare',
    cloudLayer: 'h2', weather: 'clear',
    naturalRole: 'Chất oxy hóa được đo trong giọt nước mây và nước mưa.',
    practicalUse: 'Xử lý nước, khử clo, tẩy giấy và dệt may, khử khuẩn.',
    clue: 'Tìm ở mép đảo khi mây thấp tràn qua.',
  },
  {
    id: 'nitrogen-dioxide', formula: 'NO₂', vietnameseName: 'Nitơ đioxit', category: 'compound', rarity: 'rare',
    cloudLayer: 'n2', weather: 'storm',
    naturalRole: 'Oxit nitơ có thể hình thành trong vùng sét và tham gia chuỗi tạo ozone.',
    practicalUse: 'Cảm biến môi trường và nghiên cứu hóa học khí quyển.',
    clue: 'Đến đài gió ngay sau tia chớp.',
  },
  {
    id: 'nitrogen-pentoxide', formula: 'N₂O₅', vietnameseName: 'Đinitơ pentoxit', category: 'compound', rarity: 'rare',
    cloudLayer: 'o2', weather: 'night',
    naturalRole: 'Chất dự trữ của phản ứng nitrogen oxide trong khí quyển ban đêm.',
    practicalUse: 'Nghiên cứu phản ứng đêm và sự hình thành aerosol nitrate.',
    clue: 'Khảo sát đài quan sát sau khi trời tối.',
  },
  {
    id: 'ozone', formula: 'O₃', vietnameseName: 'Ozone', category: 'compound', rarity: 'rare',
    cloudLayer: 'n2', weather: 'storm',
    naturalRole: 'Chất oxy hóa trong khí quyển, hình thành qua phản ứng quang hóa và sét.',
    practicalUse: 'Khử khuẩn nước uống và nước thải, oxy hóa mùi và chất ô nhiễm.',
    clue: 'Theo dõi vòng sáng xanh sau một cơn giông.',
  },
];

export const entriesForLayer = (layer: AtmosphereEntry['cloudLayer']) =>
  ATMOSPHERE_ENTRIES.filter(entry => entry.cloudLayer === layer);

export const entryById = (id: string) => ATMOSPHERE_ENTRIES.find(entry => entry.id === id);
