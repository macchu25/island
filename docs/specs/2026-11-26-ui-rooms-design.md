# CHEMIMON: giao diện "mỗi phần một căn phòng" (thiết kế)

Ngày: 2026-11-26 · Trạng thái: ĐANG LÀM, phong cách số 4 cho Chợ; (anh đã chọn hướng B; đã qua builder check, 5 câu hỏi đã tự quyết)

## 1. Ý định

Các bảng trong game (Phòng lai tạo, Chợ, Bến khai thác, Xưởng chế tạo, Phòng thí nghiệm, Codex) hiện dùng chung một cửa sổ xám đen chứa danh sách. Đảo thì pastel, quái hình em bé. Bảng và đảo trông như 2 game khác nhau.

Lời anh: "dựng giao diện cho các phần kia đi, đừng chỉ mở cửa sổ đơn giản như vậy."

Mục tiêu: bấm vào một công trình thì người chơi "bước vào" một căn phòng có cảnh riêng, đồ vật riêng, và thao tác bằng chính các đồ vật đó.

## 2. Goals / Non-goals / Anti-goals

### Goals
1. Mỗi phần trong 6 phần có một cảnh riêng toàn màn hình, nhận ra ngay là phần nào mà không cần đọc tiêu đề.
2. Một bộ quy ước chung (màu, chữ, thẻ, nút, chuyển động) để 6 phòng thuộc về cùng một game với hòn đảo.
3. Dùng tốt trên điện thoại rộng 390 px và trên máy tính.
4. Mọi chức năng hiện có giữ nguyên. Không đổi API, không đổi luật chơi, không đổi câu chữ đã duyệt.
5. Anh xem phòng mẫu (Chợ) trước khi làm 5 phòng còn lại.

### Non-goals (để sau)
- Vào trong công trình bằng 3D thật (hướng C).
- Hoạt cảnh nhân vật (người mua đi lại, nói chuyện).
- Chế độ sáng và tối, đổi giao diện theo mùa.
- Đổi nội dung game (giá, đơn, công thức).

### Anti-goals (vi phạm là thất bại)
- Phòng đẹp nhưng thao tác chậm hơn bây giờ (nhiều lần bấm hơn cho cùng một việc).
- Chữ đè lên hình nền khó đọc. Độ tương phản chữ dưới 4,5:1.
- Trang nặng: mở một phòng lần đầu phải chờ hơn 1 giây trên mạng thường vì ảnh.
- Giao diện vỡ hoặc phải cuộn ngang trên điện thoại 390 px.
- Hình ảnh lệch phong cách đảo: nét thật, đáng sợ, tối, góc cạnh.

## 3. Ràng buộc

- Stack giữ nguyên: React 19, Tailwind 4, r3f. Không thêm thư viện giao diện lớn.
- Hình ảnh dựng bằng Blender theo quy ước `docs/specs/2026-11-20-island-and-models.md` mục 2 (pastel, bo tròn, thân thiện), cùng quy trình render với ảnh quái và ảnh sản phẩm.
- Tổng ảnh mới ≤ 3 MB. Ảnh nền mỗi phòng ≤ 250 KB (WebP). Ảnh của phòng nào chỉ tải khi mở phòng đó.
- Phông chữ tự lưu trong game (không gọi CDN), có đủ dấu tiếng Việt.
- Tên nút, nhãn trợ năng (role, aria-label) và câu chữ hiện có giữ nguyên, để test trình duyệt hiện tại vẫn tìm thấy. Chỗ nào bố cục buộc phải đổi thì sửa test tương ứng.
- Tôn trọng "giảm chuyển động" của hệ điều hành: khi bật, không có hiệu ứng trượt hay nảy.
- Nhánh âm thanh (`sound`) sẽ gắn tiếng vào các bảng này. Thứ tự: giao diện phòng ghép vào `main` trước, âm thanh gắn sau, để không sửa chồng lên nhau.

## 3b. Đổi phong cách (anh quyết định 2026-11-26)

Anh xem phòng Chợ pastel và đảo hiện tại: "con nít và girl quá, cải tổ lại". Anh xem trang mẫu 4 phong cách và chọn: **"sửa giao diện chợ 4"** = phong cách số 4 "Khoa học viễn tưởng", trước mắt áp dụng cho giao diện Chợ. Đảo và các phòng khác quyết sau.

Phong cách số 4 thay cho mục 4 bên dưới ở các điểm sau:
- **Màu:** nền đá phiến tối `#1B2330`, biển sâu `#0E1622`, xanh lơ neon `#22E3F5` (viền, nút chính, vòng tiến độ), xanh chanh `#B6F23A` (Xu, nút mua, con số tốt), hồng tím `#F52E9C` chỉ dùng rất ít cho báo lỗi. Chữ sáng trên nền tối, tương phản ≥ 4,5:1.
- **Chữ:** Chakra Petch (có dấu tiếng Việt), tự lưu trong game.
- **Tấm và thẻ:** kính tối, góc cắt xiên, viền mảnh phát sáng nhẹ, góc ngắm ở 4 góc thẻ. Không còn giấy kem, gỗ, mái bạt, đèn lồng.
- **Nút:** nút chính xanh lơ, nút mua xanh chanh, góc cắt xiên; nút bị khóa có sọc chéo mờ và ghi lý do.
- **Xu:** hình lục giác xanh chanh + số.
- **Cảnh nền Chợ:** khu chợ ban đêm: trời sao, đường chân trời thành phố, sàn có lưới phát sáng. 4 gian là 4 khoang trưng bày có khung phát sáng; chủ gian là quái (giữ nguyên quái) đứng trên bệ sáng.
- Giữ nguyên: full screen, không thêm lần bấm, câu chữ cũ, tên trợ năng, giảm chuyển động, ngân sách dung lượng.

## 4. Bộ quy ước chung (đề xuất của tôi)

- **Khung phòng (anh quyết định 2026-11-26: "full screen"):** phòng phủ kín màn hình trên mọi thiết bị, không chừa viền đảo. Đóng bằng nút đóng tròn hoặc Escape. Trên cùng là biển tên phòng (kiểu biển gỗ như biển trên đảo). Mở phòng: cảnh trượt lên 200 ms. Trên màn hình rộng, nội dung tận dụng chiều ngang (ví dụ Chợ xếp 4 quầy một hàng) để hạn chế cuộn.
- **Cảnh trên điện thoại (quyết định của tôi sau builder check):** ảnh nền ngang không hiện đủ trên màn hình dọc. Mỗi phòng có thêm một **dải cảnh** (phần trên của cảnh: mái bạt, mép hải đồ, ...) cao khoảng 160 px, luôn hiện ở đầu phòng trên điện thoại. Phần thân bên dưới là nền giấy kem có hoa văn mờ. Vậy trên điện thoại vẫn nhận ra phòng mà không cần đọc tiêu đề.
- **Màu:** lấy từ bảng màu của đảo. Nền giấy kem `#FFF6E3`, cát `#EFCB94`, cỏ `#9EDB7B`, nước `#5CC8F5`, hồng `#FFA6CF`, tím `#B79CFF`, vàng Xu `#FFC93C`, chữ nâu đậm `#4A3728`. Mỗi phòng có 1 màu nhấn riêng.
- **Chữ:** tiêu đề dùng phông tròn đậm (Baloo 2), nội dung dùng Nunito. Cả 2 có dấu tiếng Việt.
- **Thẻ:** nền kem, bo góc 20 px, viền 2 px, bóng mềm. Không dùng thẻ xám đen nữa.
- **Nút:** nút chính dày, có "đáy" 4 px lún xuống khi bấm. Nút mua có màu vàng và hình đồng Xu. Nút bị khóa ghi rõ lý do ngay dưới.
- **Xu:** hiện bằng hình đồng Xu + số. Tên đọc được của nút giữ nguyên câu cũ (ví dụ nút hiện "Mua" + đồng Xu + 150, tên trợ năng vẫn là "Mua (150 Xu)").
- **Câu chữ (quyết định của tôi sau builder check):** câu đã có giữ nguyên từng chữ, kể cả công thức trong "Cần 2 Cl₂ (bạn có 4)". Câu mới nào hiện cho người chơi đều được liệt kê để anh duyệt ở cổng xem Chợ, và ở cuối mỗi phòng sau đó.
- **Số lần bấm (quyết định của tôi sau builder check):** luật "không thêm lần bấm" thắng hình thức. Luồng thao tác giữ như hiện nay; chỉ đổi cách trình bày.
- **Trạng thái:** đang chờ có vòng tiến độ; xong có dấu nảy nhẹ; lỗi là một dải thông báo màu san hô ở đầu phòng.
- **Điện thoại:** một cột, vùng chạm ≥ 48 px, thanh hành động dính ở đáy.

## 5. Từng phòng

### 5.1 Chợ (phòng mẫu)
- Nền: phố chợ, mái bạt sọc, đèn lồng.
- 2 tab giữ nguyên tên: "Thu mua", "Đơn hàng".
- **Đơn hàng:** 4 gian là 4 quầy có mái bạt màu riêng và biển tên gian. Sau quầy có một **chủ gian là quái** (không có người trong thế giới này): hình quái có sẵn, đội thêm một món đồ nghề (tạp dề, mũ bảo hộ, ...). Đơn hiện như một tờ phiếu ghim trên quầy: tên người mua, hình món hàng cần + "Cần 3 (bạn có 4)", câu ứng dụng, túi Xu thưởng, đồng hồ cát thời gian còn lại, nút "Giao". Gian đang chờ: quầy kéo rèm, biển "Đơn mới sau 30 phút". Gian chưa có đơn: quầy trống, biển "Chưa có đơn. Khám phá thêm chất nhé."
- **Thu mua:** hàng của người chơi bày trong các sọt trên kệ, mỗi sọt có thẻ giá sàn, ô chọn số lượng và nút "Bán" ngay trên sọt (1 lần bấm để bán, như hiện nay).

### 5.2 Bến khai thác
- Nền: tấm hải đồ. 8 nơi là 8 điểm trên bản đồ, mỗi nơi một hình nhỏ (bãi cát, hồ muối, mỏ sắt, mỏ đồng, tháp tách khí, giếng khí, sông đãi vàng, núi lửa).
- Nơi chưa có giấy phép: phủ mây, có thẻ giá giấy phép.
- Mỗi nơi có thẻ: thứ mang về, thời gian, phí, nhóm quái được thưởng 50 %, nút "Gửi quái". Bấm "Gửi quái" mở khay quái; bấm một quái là gửi ngay (2 lần bấm, như hiện nay). Trên máy tính, thẻ nối với điểm của nó trên bản đồ; trên điện thoại, các thẻ xếp thành danh sách dưới dải cảnh.
- Chuyến đang đi: một chiếc thuyền nhỏ trên đường chấm từ bến tới nơi đó, kèm đồng hồ. Về tới thì thuyền đậu ở bến với nút "Nhận". 2 ô chuyến hiện rõ ở mép bến.

### 5.3 Xưởng chế tạo
- Nền: trong xưởng, bàn thợ, bánh răng.
- Trên cùng là 2 máy (2 ô việc): trống, đang chạy (vòng tiến độ + hình sản phẩm), xong (sản phẩm nảy lên + nút "Nhận").
- Bên dưới là "sổ công thức": mỗi sản phẩm một thẻ có ảnh, nguyên liệu hiện bằng hình quái nhỏ kèm "có/cần" (ví dụ 1/2 màu đỏ khi thiếu), thời gian, giá sàn. Công thức chưa mở là cuộn bản vẽ buộc dây, có thẻ giá "Mua bản vẽ".
- Dòng "Công thức chế tạo: ..." giữ nguyên (không viết dạng phương trình).

### 5.4 Phòng thí nghiệm
- Nền: sảnh phòng thí nghiệm.
- 4 thiết bị là 4 cỗ máy vẽ riêng: Lò cao, Buồng áp suất, Phòng lạnh, Buồng điện phân. Đã có: máy sáng đèn, nhãn "Đã có". Mua được: thẻ giá + nút "Mua". Chưa dùng được: máy phủ bạt, nhãn "Chưa dùng được".
- Kệ xúc tác: 4 lọ (Fe, Pt, V2O5, MnO2) với 3 trạng thái như trên.

### 5.5 Phòng lai tạo
- Nền: buồng lai tạo.
- Giữa phòng là máy lai với 2 khoang A và B. Thả quái vào khoang bằng cách bấm quái ở khay dưới (như hiện nay).
- Điều kiện là các dụng cụ: nhiệt kế (nhiệt độ), đồng hồ áp suất, lọ xúc tác, vòm môi trường, công tắc kích hoạt. Giá trị bị khóa có ổ khóa và "Cần Lò cao" như hiện nay.
- Phí hiện trên một thẻ giá cạnh cần gạt "Bắt đầu". Phiên đang chạy là các lồng ấp có đồng hồ; xong thì "Thu hoạch".

### 5.6 Codex và Bảng tuần hoàn
- Vẫn là 3 bảng riêng như hiện nay (Codex, Bảng tuần hoàn, chi tiết quái), cùng 2 nút trên thanh trên cùng và cùng tên. Codex và Bảng tuần hoàn dùng chung một ảnh nền thư viện. Chi tiết quái là một thẻ nổi, không có ảnh nền riêng (quyết định của tôi sau builder check).
- Codex: một cuốn sách mở. Mỗi chất một thẻ trên trang; chất chưa biết là bóng đen "???"; hợp chất chưa lai có nhãn "chưa lai tạo" như hiện nay.
- Bảng tuần hoàn: một tấm áp phích treo tường, ô theo màu nhóm.
- Thẻ chi tiết quái (có mô hình 3D) dùng khung thẻ mới.

### 5.7 Thanh trên cùng và các ô nổi
- Thanh trên: các nút thành nút tròn có hình + chữ nhỏ; ô Xu là viên thuốc vàng; trên điện thoại tự xuống dòng.
- Bảng nhiệm vụ: tờ ghi chú kẹp giấy. Máy chiết: một ô máy nhỏ thay cho ô chọn trần.

## 6. Hình ảnh cần dựng (Blender)

| Loại | Số lượng | Ghi chú |
|---|---|---|
| Ảnh nền phòng | 6 | 1600 × 900, phần giữa trống cho nội dung. Kèm 6 dải cảnh cho điện thoại (cắt từ cùng cảnh, ≤ 60 KB mỗi dải) |
| Chủ gian (quái + đồ nghề) | 4 | nền trong suốt |
| Hình nơi khai thác | 8 | nền trong suốt |
| Thiết bị phòng thí nghiệm | 4 máy + 4 lọ | trạng thái "phủ bạt" và "tắt đèn" làm bằng lớp phủ, không dựng riêng |
| Đồ vật nhỏ | theo nhu cầu | thuyền, cuộn bản vẽ, sọt hàng, đồng Xu, đồng hồ cát |

## 7. Approaches (anh chọn B, 2026-11-26)

| | A. Thay da | B. Mỗi phần một căn phòng (ĐÃ CHỌN) | C. Vào hẳn trong 3D |
|---|---|---|---|
| Cách | Giữ bố cục, đổi màu và bo tròn | Mỗi công trình mở ra một cảnh riêng có hình nền Blender | Camera bay vào trong công trình |
| Ưu | Nhanh | Mỗi phần có cá tính, vẫn dễ bấm trên điện thoại | Ấn tượng nhất |
| Nhược | Vẫn là danh sách | Phải dựng 6 cảnh và nhiều hình nhỏ | Nặng máy, khó dùng trên điện thoại |

## 8. Thứ tự làm và cổng duyệt

1. Bộ quy ước chung + **Chợ** (phòng mẫu). Chạy trên link Tailscale riêng.
2. **Anh xem Chợ** trên máy tính và điện thoại. Sửa theo ý anh tới khi đạt. Kết quả này là chuẩn cho 5 phòng sau.
3. 5 phòng còn lại, làm song song.
4. Thanh trên cùng, bảng nhiệm vụ, Máy chiết.
5. Anh chơi thử cả game, rồi quyết ghép vào `main`.

## 9. Kiểm thử

- Mọi test đơn vị và test trình duyệt hiện có vẫn qua (sửa bộ chọn khi bố cục đổi, không bỏ kiểm tra nào).
- Mỗi phòng có ảnh chụp tự động ở 2 khổ: 1280 × 720 và 390 × 844. Tôi mở từng ảnh để kiểm tra (khác âm thanh, hình thì tôi xem được).
- Test không cuộn ngang ở 390 px cho mọi phòng.
- Test dung lượng: tổng ảnh mới ≤ 3 MB, mỗi ảnh nền ≤ 250 KB.
- Test trợ năng cơ bản: mỗi phòng là một dialog có tên, Escape đóng được, nút có tên đọc được.

## 10. Để builder tự quyết

- Bố cục chi tiết từng thẻ, kích thước, khoảng cách.
- Quái nào làm chủ gian nào và đội đồ nghề gì.
- Tên lớp CSS, cấu trúc component.
- Hình các đồ vật nhỏ.
