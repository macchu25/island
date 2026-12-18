# Plan Sự kiện Khí Quyển

## Mục tiêu

Tạo các event toàn game để người chơi săn những chất độc quyền theo thời gian. Event dùng khám phá, di chuyển, xử lý chướng ngại và cạnh tranh điểm. Chức năng lai tạo phản ứng tiếp tục nằm trong phòng thí nghiệm và không bị lặp lại ở event.

## Quy tắc chung

- Mỗi event có bản đồ và thời tiết riêng.
- Mỗi sự kiện cấp thẻ mẫu riêng theo nguồn gốc và mùa. Một chất có thể xuất hiện trong nhiều sự kiện với các thẻ khác nhau.
- Event không tạo trực tiếp công thức lai tạo.
- Mỗi lượt có thời gian, năng lượng và số lần dùng thiết bị giới hạn.
- Người chơi có thể nhận phần thưởng mốc cá nhân dù không vào bảng xếp hạng.
- Điểm được chốt khi event kết thúc. Kết quả hòa phân định bằng thời gian hoàn thành.
- Dữ liệu sự kiện, bảng xếp hạng và phần thưởng phải do server xác nhận.

## Đối chiếu với lai tạo

Trong danh mục chính, H₂O, CO và HCl đã có trong đầu ra của reactions.yaml. He và Ne cũng có trong chemicals.yaml. Giữ nguyên các đường sở hữu hiện có. Ví dụ người chơi có H₂O từ lai tạo vẫn cần hoàn thành Mưa Đá để lấy thẻ mẫu băng của mùa đó. Các chất đã có trong Sổ Khí Quyển cũng dùng quy tắc này.

Ghi riêng độ hiếm trong game, nguồn tự nhiên và cách tạo mẫu. Khí hiếm nguyên tố được tách từ nguồn có sẵn. Băng là trạng thái rắn của nước. N₂* là trạng thái kích thích, N₂⁺ là ion. Màu của biến thể O₃ là thuộc tính mỹ thuật. Với mẫu sulfate cần xác định thành phần trước khi cấp mã chất.

## Danh sách event

| Mã | Event | Mẫu cho thẻ độc quyền | Luật chính | Chu kỳ |
|---|---|---|---|---|
| hail-global | Mưa Đá Toàn Cầu | H₂O tinh thể, H₂O₂ | Phá lõi băng trước khi tan, tránh vùng cảnh báo | Hàng tuần |
| super-storm | Siêu Bão Điện | NO, NO₂, O₃ | Thu mẫu sau tia sét, giữ chuỗi không bị đánh trúng | Hàng tuần |
| sulfur-rain | Mưa Lưu Huỳnh | SO₂, H₂S, H₂SO₄ | Dựng mái chắn và bảo vệ trạm lấy mẫu | Hàng tháng |
| red-aurora | Đêm Cực Quang Đỏ | O, N₂*, N₂⁺ | Quét đúng dải cực quang đang di chuyển | Theo mùa |
| deep-sea-wind | Gió Biển Sâu | OCS, DMS, CS₂ | Đón các luồng gió biển hiếm | Hàng tháng |
| iodine-mist | Sương Iodine | CH₃I | Tìm cột sương trong vùng biển | Hàng tháng |
| algae-bloom | Mùa Tảo Nở Hoa | CHBr₃, CH₂Br₂ | Lấy mẫu quanh vùng biển sinh học | Theo mùa |
| stratosphere-cloud | Mây Tầng Bình Lưu | HNO₃·3H₂O, HNO₃ | Bay qua lớp mây lạnh đúng độ cao | Hàng tháng |
| moonless-night | Đêm Không Trăng | NO₃•, N₂O₅ | Săn trong cửa sổ thời gian không có ánh sáng | Theo mùa |
| breathing-forest | Rừng Hô Hấp | Isoprene, α-pinene, methanol | Theo dõi vùng cây phát thải mạnh | Hàng tuần |
| noble-gas-week | Tuần Lễ Khí Hiếm | Ne, He, Kr, Xe | Dùng máy quang phổ ở các điểm mở ngắn | Hàng tháng |
| cloud-eruption | Vụ Phun Trào Trên Mây | HCl, HF, sulfate aerosol | Lấy mẫu trước khi tro tan, tránh vùng khí nóng | Theo mùa |
| carbon-rain | Mưa Carbon | CO, N₂O, CH₄ | Tìm túi khí trong đầm lầy và hang sâu | Hàng tuần |
| ozone-dawn | Bình Minh Ozone | O₃ biến thể xanh | Đo các vùng sáng đầu ngày | Hàng tuần |
| extreme-hunt | Săn Chất Cực Hiếm | Xe, OCS, CH₃I, HNO₃·3H₂O | Event nhiều chặng với tỉ lệ xuất hiện thấp | Event huyền thoại |

## Hệ thống điểm

- Chất thường trong event: 1 điểm.
- Chất hiếm: 10 điểm.
- Chất Cực Hiếm: 100 điểm.
- Hoàn thành mục tiêu phụ: 25 điểm.
- Giữ chuỗi không sai: cộng hệ số tối đa 2.5 lần.
- Thời gian hoàn thành chỉ dùng để phá hòa.
- Mẫu bị hỏng, đi sai vùng hoặc bỏ trạm làm mất chuỗi hiện tại.

## Bảng xếp hạng

Mỗi event có ba bảng:

1. Cá nhân theo tổng điểm.
2. Bang hội theo tổng điểm của thành viên.
3. Tốc độ theo thời gian hoàn thành mục tiêu chính.

Server ghi nhận lượt chơi, điểm, mẫu đã lấy và thời điểm kết thúc. Client chỉ hiển thị kết quả đã được server xác nhận.

## Phần thưởng

- Mốc cá nhân: Xu, vé event, nguyên liệu trang trí và thẻ chất.
- Top phần trăm: khung hồ sơ, hiệu ứng tên và huy hiệu event.
- Top bảng: skin quái event, hiệu ứng đảo và tượng trưng event.
- Hoàn thành toàn bộ event trong một mùa: danh hiệu mùa và một mục Cực Hiếm bổ sung.

## Thứ tự triển khai

### Giai đoạn 1 — Nền tảng event

- [ ] Tạo schema event, lịch mở và trạng thái đang diễn ra.
- [ ] Tạo kho chất độc quyền theo event.
- [ ] Tạo lượt chơi có seed server, thời gian và điểm.
- [ ] Tạo bảng xếp hạng cá nhân.
- [ ] Tạo phần thưởng mốc cá nhân.

### Giai đoạn 2 — Ba event đầu

- [x] Mưa Đá Toàn Cầu có bản luyện tập trên đảo chính.
- [ ] Mưa Đá Toàn Cầu có lượt thi chính thức và thẻ mẫu do máy chủ cấp.
- [x] Siêu Bão Điện có bản luyện tập trên đảo chính, gồm 9 đợt thu mẫu tại ba trạm.
- [ ] Siêu Bão Điện có lượt thi chính thức, bảng xếp hạng và thẻ mẫu do máy chủ cấp.
- [ ] Rừng Hô Hấp.
- [ ] Mưa Carbon và Bình Minh Ozone.
- [ ] Thẻ chất và quái độc quyền cho ba event.

### Giai đoạn 3 — Event môi trường đặc biệt

- [x] Mưa Lưu Huỳnh có bản luyện tập 6 đợt bảo vệ trạm trên đảo chính.
- [ ] Mưa Lưu Huỳnh có lịch thi tháng, lượt thi và thẻ mẫu do máy chủ cấp.
- [x] Gió Biển Sâu có bản luyện tập lái thuyền qua 8 đợt gió trên đảo chính.
- [ ] Gió Biển Sâu có lịch thi tháng, lượt thi, xếp hạng và thẻ mẫu do máy chủ cấp.
- [x] Sương Iodine có bản luyện tập tìm CH₃I qua 7 đợt sương ở vịnh đêm.
- [ ] Sương Iodine có lịch thi tháng, lượt thi, xếp hạng và thẻ mẫu do máy chủ cấp.
- [x] Mây Tầng Bình Lưu có bản luyện tập bay qua 8 dải mây lấy HNO₃ và HNO₃·3H₂O.
- [ ] Mây Tầng Bình Lưu có lịch thi tháng, lượt thi, xếp hạng và thẻ mẫu do máy chủ cấp.
- [ ] Tuần Lễ Khí Hiếm.

### Giai đoạn 4 — Event mùa và huyền thoại

- [x] Đêm Cực Quang Đỏ có bản luyện tập quét tín hiệu ở đài thiên văn.
- [ ] Đêm Cực Quang Đỏ có lịch theo mùa, lượt thi và thẻ mẫu do máy chủ cấp.
- [x] Đêm Không Trăng có bản luyện tập thu N₂O₅ và NO₃• tại ba phao sau mỗi lượt quét của hải đăng.
- [ ] Đêm Không Trăng có lịch thi theo mùa, lượt thi, xếp hạng và thẻ mẫu do máy chủ cấp.
- [x] Mùa Tảo Nở Hoa có bản luyện tập lấy mẫu từ 8 cụm tảo trôi trong đầm san hô.
- [ ] Mùa Tảo Nở Hoa có lịch thi theo mùa, lượt thi, xếp hạng và thẻ mẫu do máy chủ cấp.
- [ ] Vụ Phun Trào Trên Mây.
- [ ] Săn Chất Cực Hiếm.

### Giai đoạn 5 — Cạnh tranh cộng đồng

- [ ] Bảng xếp hạng bang hội.
- [ ] Bảng xếp hạng tốc độ.
- [ ] Phần thưởng top phần trăm.
- [ ] Lịch sử thành tích và huy hiệu mùa.

## Test bắt buộc

- [ ] Không thể chơi event trước giờ mở hoặc sau giờ đóng.
- [ ] Không thể gửi lại cùng một lượt chơi.
- [ ] Điểm và chất độc quyền được server tính lại.
- [ ] Mất mạng giữa lượt chơi không nhân đôi vé hoặc phần thưởng.
- [ ] Bảng xếp hạng xử lý đúng hòa điểm.
- [ ] Mục chất chỉ mở sau khi server xác nhận lượt chơi.
- [ ] Lai tạo trong phòng thí nghiệm không bị thay đổi bởi event.
