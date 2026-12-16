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
    id: 'isoprene', formula: 'C₅H₈', vietnameseName: 'Isoprene', category: 'compound', rarity: 'rare',
    cloudLayer: 'h2', weather: 'clear',
    naturalRole: 'Hợp chất hữu cơ dễ bay hơi do nhiều loài cây phát thải vào không khí.',
    practicalUse: 'Nguyên liệu nghiên cứu polymer, mùi tự nhiên và aerosol sinh học.',
    clue: 'Khảo sát rừng cây ở mặt đảo có nắng.',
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
  ...[
    ['neon', 'Ne', 'Neon', 'gas', 'common', 'o2', 'night', 'Khí hiếm tự nhiên trong không khí.', 'Đèn phóng điện và laser.', 'Quét các đảo sáng.'],
    ['helium', 'He', 'Heli', 'gas', 'common', 'o2', 'clear', 'Khí nhẹ có trong khí quyển và thoát dần lên cao.', 'Khí nâng và nghiên cứu lạnh sâu.', 'Theo dõi khinh khí cầu.'],
    ['krypton', 'Kr', 'Krypton', 'gas', 'rare', 'n2', 'storm', 'Khí hiếm trong không khí khô.', 'Đèn hiệu suất cao và laser.', 'Tìm trong vùng chớp tím.'],
    ['hydrogen', 'H₂', 'Hydro', 'gas', 'common', 'o2', 'clear', 'Khí vết trong khí quyển cao.', 'Nhiên liệu và sản xuất hóa chất.', 'Bay lên vùng gió nhẹ.'],
    ['nitrous-oxide', 'N₂O', 'Đinitơ monoxit', 'compound', 'rare', 'h2', 'clear', 'Khí nhà kính có nguồn tự nhiên từ đất và đại dương.', 'Y tế và công nghiệp hóa chất.', 'Tìm trên đảo có đồng cỏ.'],
    ['carbon-monoxide', 'CO', 'Carbon monoxit', 'compound', 'rare', 'n2', 'storm', 'Sản phẩm của cháy và phản ứng hóa học tự nhiên.', 'Luyện kim và tổng hợp hóa chất.', 'Khảo sát sau vùng khói.'],
    ['carbon-disulfide', 'CS₂', 'Carbon disulfide', 'compound', 'rare', 'h2', 'sea-wind', 'Khí lưu huỳnh phát thải tự nhiên từ đại dương.', 'Dung môi và sản xuất sợi cellulose.', 'Đợi gió biển.'],
    ['dimethyl-sulfide', '(CH₃)₂S', 'Dimethyl sulfide', 'compound', 'rare', 'h2', 'sea-wind', 'Hợp chất sulfur do sinh vật biển phát thải.', 'Nghiên cứu chu trình lưu huỳnh và aerosol.', 'Tìm gần thác đổ ra mây.'],
    ['bromoform', 'CHBr₃', 'Bromoform', 'compound', 'extreme', 'h2', 'sea-wind', 'Hợp chất bromine do hoạt động sinh học biển.', 'Nghiên cứu halogen khí quyển.', 'Săn lúc gió biển mạnh.'],
    ['dibromomethane', 'CH₂Br₂', 'Dibromomethane', 'compound', 'extreme', 'h2', 'sea-wind', 'Khí chứa bromine từ đại dương.', 'Nghiên cứu hóa học tầng bình lưu.', 'Tìm ở rìa đảo biển.'],
    ['nitric-oxide', 'NO', 'Nitơ monoxit', 'compound', 'rare', 'n2', 'storm', 'Có thể hình thành trong vùng sét.', 'Cảm biến và nghiên cứu khí quyển.', 'Đến đài gió sau chớp.'],
    ['nitrate-radical', 'NO₃•', 'Gốc nitrate', 'radical', 'extreme', 'o2', 'night', 'Chất oxy hóa quan trọng của khí quyển ban đêm.', 'Nghiên cứu phản ứng oxy hóa đêm.', 'Chỉ xuất hiện sau khi trời tối.'],
    ['nitric-acid', 'HNO₃', 'Axit nitric', 'compound', 'rare', 'o2', 'cold', 'Sản phẩm của chu trình nitrogen oxide.', 'Phân bón và tổng hợp hóa chất.', 'Tìm ở mây lạnh tầng cao.'],
    ['sulfur-dioxide', 'SO₂', 'Lưu huỳnh đioxit', 'compound', 'rare', 'n2', 'storm', 'Khí núi lửa và tiền chất của aerosol sulfate.', 'Sản xuất axit sulfuric và bảo quản thực phẩm.', 'Theo dõi cột khói tím.'],
    ['hydrogen-sulfide', 'H₂S', 'Hydro sulfide', 'compound', 'rare', 'n2', 'storm', 'Khí núi lửa và vùng địa nhiệt.', 'Sản xuất lưu huỳnh và nghiên cứu địa nhiệt.', 'Tìm gần đảo núi lửa.'],
    ['hydrogen-chloride', 'HCl', 'Hydro chloride', 'compound', 'extreme', 'n2', 'storm', 'Có thể phát ra trong khí núi lửa.', 'Sản xuất hóa chất và xử lý kim loại.', 'Săn trong mù núi lửa.'],
    ['hydrogen-fluoride', 'HF', 'Hydro fluoride', 'compound', 'extreme', 'n2', 'storm', 'Halide vết trong khí núi lửa.', 'Khắc kính và sản xuất fluoride.', 'Chỉ xuất hiện trong đợt phun mạnh.'],
    ['sulfuric-acid', 'H₂SO₄', 'Axit sulfuric', 'compound', 'rare', 'n2', 'storm', 'Hình thành từ SO₂, oxygen, ánh sáng và hơi nước.', 'Phân bón, luyện kim và lọc dầu.', 'Tìm trong đám mù sau mưa.'],
    ['water-ice', 'H₂O', 'Băng nước khí quyển cao', 'crystal', 'rare', 'o2', 'cold', 'Tinh thể băng trong mây dạ quang.', 'Nghiên cứu mây và khí hậu.', 'Bay qua tầng lạnh nhất.'],
    ['atomic-oxygen', 'O', 'Oxy nguyên tử', 'radical', 'extreme', 'o2', 'night', 'Nguyên tử phản ứng mạnh trong tầng điện ly.', 'Nghiên cứu vật liệu và khí quyển cao.', 'Canh cực quang đỏ.'],
    ['excited-nitrogen', 'N₂*', 'Nitơ kích thích', 'radical', 'extreme', 'o2', 'night', 'Trạng thái kích thích tạo ánh sáng cực quang.', 'Quang phổ và nghiên cứu plasma.', 'Tìm trong dải cực quang xanh.'],
    ['nitrogen-ion', 'N₂⁺', 'Ion nitơ phân tử', 'ion', 'extreme', 'o2', 'night', 'Ion trong tầng điện ly bị kích thích bởi hạt năng lượng.', 'Nghiên cứu plasma và tầng điện ly.', 'Săn khi sao băng đi qua.'],
    ['methanol', 'CH₃OH', 'Methanol tự nhiên', 'compound', 'common', 'h2', 'clear', 'Phát thải sinh học từ thực vật.', 'Dung môi và nguyên liệu hóa chất.', 'Tìm trong rừng nắng.'],
    ['acetone', 'C₃H₆O', 'Acetone tự nhiên', 'compound', 'common', 'h2', 'clear', 'Hợp chất hữu cơ bay hơi trong khí quyển.', 'Dung môi và sản xuất hóa chất.', 'Khảo sát bãi cỏ.'],
    ['alpha-pinene', 'C₁₀H₁₆', 'Alpha-pinene', 'compound', 'rare', 'h2', 'clear', 'Terpene do cây lá kim phát thải.', 'Hương liệu, dung môi và nghiên cứu aerosol.', 'Tìm trong cụm thông.'],
  ].map(([id, formula, vietnameseName, category, rarity, cloudLayer, weather, naturalRole, practicalUse, clue]) => ({
    id, formula, vietnameseName, category, rarity, cloudLayer, weather, naturalRole, practicalUse, clue,
  } as AtmosphereEntry)),
];

export const entriesForLayer = (layer: AtmosphereEntry['cloudLayer']) =>
  ATMOSPHERE_ENTRIES.filter(entry => entry.cloudLayer === layer);

export const entryById = (id: string) => ATMOSPHERE_ENTRIES.find(entry => entry.id === id);
