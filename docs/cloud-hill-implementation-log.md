# Nhật ký triển khai Đồi Mây

## 2026-12-16

- Tạo bản đồ Đồi Mây với ba tầng cố định, chuyển cảnh qua màn trắng và quay về đảo chính.
- Thêm các đảo nổi, cầu treo, thác nước, cối xay gió, đài quan sát, khinh khí cầu và cảnh thời tiết riêng cho từng tầng.
- Thêm câu đố ba đài gió, luật liên kết khó dần và giới hạn 12 / 10 / 8 lượt xoay.
- Thêm vé riêng cho từng tầng. Vé được lưu theo người chơi trong trình duyệt và bị trừ khi bắt đầu lại hoặc đi vào tầng.
- Tạo registry TypeScript cho 34 chất khí quyển, gồm công thức, nhóm chất, độ hiếm, thời tiết, vai trò tự nhiên, ứng dụng và manh mối.
- Gắn chất với từng tầng. Đồi Mây dùng mây và thực vật, Đảo Sấm Sét dùng giông, Vùng Cực Quang dùng đêm và lạnh sâu.
- Thêm lượt săn chất hiếm bổ sung sau khi thu phục quái tầng. Tỉ lệ hiện tại là 10% / 20% / 35%.
- Thêm thẻ khám phá chất hiếm có animation lật, công thức, độ hiếm, vai trò tự nhiên và ứng dụng thực tiễn.
- Thêm Sổ Khí Quyển. Mục đã tìm thấy hiện công thức và thông tin, mục khóa hiện manh mối. Bộ sưu tập được lưu trong localStorage theo người chơi.
- Sửa chuyến bay về đảo chính để đợi thêm các frame render của cảnh đích trước khi mở màn trắng.

## Kiểm tra

- TypeScript đã qua sau mỗi đợt thay đổi.
- Test logic Đồi Mây và registry hiện đạt 13/13.
- Test trình duyệt Đồi Mây đạt 2/2 sau khi thay đổi thời gian chờ cảnh đích.
- Production build trước đó đã đạt. Các cảnh CloudMap được tách thành chunk tải theo yêu cầu.

## Phần còn lại

- Đồng bộ bộ sưu tập và vé lên backend tài khoản thay vì chỉ lưu trong trình duyệt.
- Nối vé với Xu trong ví game và thêm giao dịch mua vé có kiểm soát ở server.
- Tích hợp thanh toán thật sau khi có nhà cung cấp, môi trường sandbox và quy trình xác minh giao dịch.
- Bổ sung test API cho vé, bộ sưu tập và giao dịch.

Các phần thanh toán thật được để sau vì repo hiện chưa có nhà cung cấp hoặc hợp đồng thanh toán để tích hợp an toàn.

## Kế hoạch tiếp theo

- Đã tạo [cloud-hill-events-plan.md](cloud-hill-events-plan.md) cho chuỗi Sự kiện Khí Quyển toàn game.
- Event được tách khỏi Đồi Mây và không trùng với chức năng lai tạo trong phòng thí nghiệm.
- Kế hoạch gồm 15 event, hệ thống điểm, bảng xếp hạng, phần thưởng và 5 giai đoạn triển khai.

## Bản luyện tập Mưa Đá Toàn Cầu

- Nhánh codex/atmosphere-events tách từ 3807db9. Đã đối chiếu sản phẩm lai tạo và chuyển phần độc quyền sang thẻ có nguồn gốc sự kiện.
- Đảo chính mở bảng 12 ô. Mỗi đợt hiện ba lõi trong 2,2 giây rồi cho 5 giây để chọn. Sau mỗi ba mẫu đúng liên tiếp, hệ số tăng 0,5 đến tối đa 2,5. Điểm từng mẫu làm tròn xuống.
- Kỷ lục sau sáu đợt lưu theo người chơi trong trình duyệt. Lượt luyện tập miễn phí, điểm chỉ có giá trị tại máy.
- Đã kiểm tra TypeScript, 8 bài kiểm tra logic và dữ liệu, cùng một luồng Chromium từ đảo chính qua đợt hai và đóng bằng Esc.
- Tiếp theo là lịch sự kiện, xác nhận lượt thi, xếp hạng và cấp thẻ phía máy chủ.

## Bản đồ sự kiện

- [x] Dựng 15 cảnh 3D theo danh sách sự kiện. Có thể chọn bản đồ từ cửa sổ Mưa đá trên đảo chính trước khi bắt đầu lượt.
- [x] Đặt 12 điểm bấm lên các tảng băng theo phép chiếu của camera. Đã xem ảnh 15 cảnh và kiểm tra bằng Chromium qua đợt hai.
- [ ] Bổ sung cơ chế tương tác riêng cho 6 cảnh còn ở chế độ xem trước.

## Bản luyện tập Siêu Bão Điện

- [x] Mở thẳng từ đảo chính bằng nút Siêu bão điện hoặc chọn trong danh sách 15 bản đồ.
- [x] Dựng ba trạm thu sét trên vách đá ven biển, cầu treo, hải đăng, trạm quan sát và bến thuyền. Hiệu ứng sóng, mưa và đèn quét có chế độ giảm chuyển động.
- [x] Mỗi lượt có 9 đợt. Trạm vàng báo sắp có sét. Sau khi sét đánh, bấm trạm xanh bằng chuột hoặc phím 1, 2, 3. Thời gian thu mẫu giảm dần từ 2,2 xuống 1,4 giây.
- [x] Mỗi lượt xáo trộn 5 mẫu NO, 3 mẫu NO₂ và 1 mẫu O₃, tương ứng 1, 10 và 100 điểm cơ bản. Cứ hai lần thu đúng, hệ số lượt kế tiếp tăng 0,5 đến tối đa 2,5. Điểm mỗi mẫu làm tròn xuống.
- [x] Bấm sớm, chọn nhầm hoặc để mẫu tan sẽ ngắt chuỗi. Kỷ lục lưu theo người chơi trên trình duyệt.
- [x] TypeScript và 7 bài kiểm tra logic của hai bản luyện tập đều đạt. Chromium đã chạy cả hai luồng, gồm đủ 9 đợt Siêu Bão Điện với chuột và bàn phím, chơi lại và trở về đảo. Đã xem ảnh ở 1280 × 720 và 1680 × 800.
- [ ] Lượt thi chính thức, điểm xác nhận trên máy chủ và thẻ chất độc quyền.

## Bản luyện tập Mưa Lưu Huỳnh

- [x] Vào từ nút Mưa lưu huỳnh trên đảo chính hoặc chọn trong danh sách 15 bản đồ.
- [x] Dựng miệng núi lửa, các dòng nham thạch, cáp chở quặng, đường ray và 5 trạm lấy mẫu. Mái chắn mở và thu ngay trên mô hình trạm.
- [x] Mỗi lượt có 6 đợt. Hai đợt đầu mưa rơi thẳng. Bốn đợt sau gió đẩy mưa sang trái hoặc phải một trạm. Thời gian chuẩn bị giảm từ 8,5 xuống 4,5 giây.
- [x] Dùng chuột hoặc phím 1–5 để đặt hai mái. Bấm lại để thu mái và chuyển sang trạm khác. Có thể bấm Đón mưa khi đã đặt đủ mái hoặc đợi hết giờ.
- [x] Mỗi lượt có 7 mẫu SO₂, 4 mẫu H₂S và 1 mẫu H₂SO₄. Hai trạm được bảo vệ đúng sẽ tăng hệ số cho đợt sau thêm 0,5 đến tối đa 2,5. Nếu che đúng một trạm, mẫu ở đó vẫn tính điểm nhưng chuỗi bị ngắt.
- [x] Lưu kỷ lục theo người chơi trong trình duyệt. Đã kiểm tra TypeScript, 11 bài kiểm tra logic và 3 luồng Chromium. Đã xem ảnh 1280 × 720 và 1680 × 800, thử che sai, đổi mái, hết giờ, chơi lại, giảm chuyển động và thoát bằng Esc.
- [x] Sửa gàu quặng xuyên vách đá và tinh thể trên hai tuyến cáp. Dời quặng ra sau cáp, chỉnh điểm quay đầu và thêm bệ chân trụ. Đã kiểm tra va chạm dọc đường chạy của cả 4 gàu và xem ảnh hai đầu mỗi tuyến trong Chromium.
- [ ] Lịch thi tháng, bảng xếp hạng và cấp thẻ mùa trên máy chủ.

## Bản luyện tập Đêm Cực Quang Đỏ

- [x] Vào từ nút Cực quang đỏ trên đảo chính hoặc chọn trong danh sách 15 bản đồ.
- [x] Dựng đài thiên văn trên vách đá, mái vòm, kính xoay, nhà gỗ, rừng thông và cầu treo. Dải cực quang chuyển động trên vịnh và phản chiếu xuống nước.
- [x] Rê chuột ngang hoặc dùng phím ← và → để bám theo sao vàng. Cần giữ tâm sao trong vòng ngắm khoảng 0,84 giây. Tiến độ giảm khi lệch khỏi sao. Nếu hết thời gian thì mất chuỗi.
- [x] Có 7 lượt quét. Mục tiêu di chuyển nhanh dần, vòng ngắm hẹp dần và thời gian giảm từ 9,2 xuống 6,08 giây. Chế độ giảm chuyển động giữ nền trời tĩnh và giảm tốc độ mục tiêu.
- [x] Mỗi ván có 4 tín hiệu O, 2 tín hiệu N₂* và 1 tín hiệu N₂⁺ với điểm cơ bản lần lượt là 1, 10 và 100. Cứ hai lần quét thành công liên tiếp, hệ số cho lượt sau tăng 0,5 đến tối đa 2,5. Kỷ lục lưu theo người chơi trên trình duyệt.
- [x] TypeScript, 17 bài kiểm tra logic và 4 luồng Chromium của nhóm sự kiện đều đạt. Đã xem ảnh 1280 × 720 và 1680 × 800, kiểm tra vòng ngắm, mất tín hiệu, chơi lại, thoát bằng Esc và mở lại kỷ lục từ danh sách bản đồ.
- [x] Chuyển kính ra sàn gỗ, đặt trục xoay trên hai gối đỡ, giới hạn tốc độ quay và giảm tốc khi đến điểm ngắm. Kính không tự phát sáng. Thêm bậc cửa và đèn có giá treo ở hai lối vào, thay dây bóng bằng năm đèn trên trụ cầu.
- [x] Đã sửa điểm vướng mái hiên phát hiện ở 174°. Kiểm tra khoảng hở ở 91 góc từ 0° đến 180°, xem ảnh ngắm trái, phải và thẳng lên. TypeScript, 20 bài kiểm tra của nhóm sự kiện và hai lượt kiểm tra Chromium cho đài thiên văn đều đạt.
- [ ] Lịch thi theo mùa, xếp hạng và cấp thẻ mẫu trên máy chủ.

## Bản luyện tập Gió Biển Sâu

- [x] Vào từ nút Gió biển sâu trên đảo chính hoặc chọn trong danh sách 15 bản đồ. Khi đang lái thuyền, người chơi có thể thoát bằng Esc.
- [x] Dựng vịnh đá vôi toàn màn hình lúc hoàng hôn, nhà sàn, bến gỗ và thuyền buồm nan tre. Mặt nước phản chiếu bờ đá, có bọt sóng quanh đảo và vệt sóng theo hướng thuyền.
- [x] Lái thuyền bằng chuột, các phím 1, 2, 3 hoặc ← và →. Đón luồng có cùng công thức với mẫu cần lấy khi thanh thời gian cạn. Hai đợt đầu gió thổi thẳng. Từ đợt ba, hai luồng đổi chỗ trong nửa đầu đợt. Thời gian mỗi đợt giảm dần từ 7,1 xuống 4,72 giây.
- [x] Mỗi ván có 5 mẫu DMS, 2 mẫu CS₂ và 1 mẫu OCS. Điểm cơ bản tương ứng là 1, 10 và 100 trong bản luyện tập. Mỗi hai lần đón đúng liên tiếp tăng hệ số của đợt sau thêm 0,5 đến tối đa 2,5. Tính theo vị trí thực tế của thuyền lúc hết giờ. Đón hụt làm mất chuỗi.
- [x] Lùi cầu tàu và hai mỏm đá tiền cảnh, nối lối đi tới căn nhà sau bến. Kiểm tra khoảng trống dọc đường thuyền chạy, kể cả khi quay đầu từ luồng ngoài cùng trong đợt nhanh nhất.
- [x] Lưu kỷ lục riêng cho từng người chơi trên trình duyệt. Khi bật giảm chuyển động, giữ mặt nước và chim biển đứng yên, tắt hiệu ứng rung và bọt sáng khi nhận mẫu.
- [x] TypeScript, 25 bài Vitest và 5 kịch bản Chromium của nhóm sự kiện đều đạt. Đã xem ảnh ở 1280 × 720 và 1680 × 800, kiểm tra hai luồng sát bờ, đổi hướng, mất chuỗi, chơi lại, thoát bằng Esc và mở lại kỷ lục.
- [ ] Lịch thi tháng, lượt thi, xếp hạng và thẻ mẫu do máy chủ cấp.

## Bản luyện tập Sương Iodine

- [x] Vào từ nút Sương Iodine ở đảo chính hoặc chọn trong danh sách 15 bản đồ.
- [x] Dựng vịnh đêm toàn màn hình với tháp ba tầng, cầu cong, đèn trụ, cổng đỏ, rừng thông, cây hoa, mặt nước phản chiếu và sương trôi qua chân cổng. Khi bật giảm chuyển động, cảnh và các cột sương đứng yên.
- [x] Rê chuột để soi từng cột rồi bấm chọn. Có thể dùng số thứ tự hoặc phím ← và → để soi rồi nhấn Enter. Mỗi đợt được chọn một lần. Hình và vòng sáng là gợi ý của trò chơi.
- [x] Qua 7 đợt, số cột tăng từ 3 lên 5 rồi 7 và thời gian giảm từ 12 xuống 6,6 giây. Từ đợt ba luôn có một cột cùng hình với mục tiêu nhưng khác số vòng. Chọn sai hoặc hết giờ làm đứt chuỗi và hiện đáp án.
- [x] Mỗi mẫu CH₃I có giá trị cơ bản 100 điểm trong bản luyện tập. Sau mỗi hai lần đúng liên tiếp, hệ số tăng thêm 0,5 đến tối đa 2,5. Tổng điểm tối đa là 1.150. Kỷ lục lưu riêng cho mỗi người chơi trên trình duyệt.
- [x] Kiểm tra vùng bấm ở 5 kích thước màn hình và đường nhìn từ camera tới 7 cột sương. Đã sửa lỗi không hiện dấu khi con trỏ ở nguyên một vị trí qua hai đợt.
- [x] TypeScript và 30 bài Vitest đều đạt. Lần chạy Chromium đầu đạt 5/6 kịch bản. Mưa Lưu Huỳnh từng hiện kỷ lục 0 khi ván đã đạt 81 điểm. Sau khi sửa, chạy lại hai kịch bản Sương Iodine và Mưa Lưu Huỳnh đều đạt, kể cả khi tải lại trang. Đã xem ảnh ở 1280 × 720 và 1680 × 800.
- [ ] Lịch thi tháng, lượt thi, xếp hạng và thẻ mẫu do máy chủ cấp.

## Bản luyện tập Mùa Tảo Nở Hoa

- [x] Mở từ nút Mùa tảo nở hoa ở đảo chính hoặc chọn trong danh sách 15 bản đồ. Đây là bản luyện tập thứ bảy.
- [x] Dựng đầm san hô toàn màn hình với tia nắng dưới nước, vòm đá, san hô nhánh và san hô quạt, bọt biển, rong, sao biển, rùa và hai đàn cá. Chế độ giảm chuyển động giữ cảnh và cụm tảo đứng yên, kim đo vẫn chạy để canh lúc thả.
- [x] Giữ chuột trên cụm tảo hoặc giữ phím cách để hút mẫu. Thả khi kim đi qua cung xanh. Sau khi bắt đầu hút có thể di chuột ra ngoài cụm tảo. Thả sớm, tràn bình hoặc để tảo trôi qua đều mất chuỗi.
- [x] Mỗi ván có 8 đợt. Thời gian bắt đầu hút giảm từ 6,62 còn 4,03 giây. Cửa sổ thả đúng lúc thu hẹp từ khoảng 1,10 xuống 0,55 giây. Khi bắt đầu hút, đồng hồ chuyển sang đo thời gian bơm, kể cả nếu người chơi vừa kịp chạm cụm tảo.
- [x] Dùng 5 mẫu CHBr₃ và 3 mẫu CH₂Br₂ trong bản luyện tập, lần lượt 10 và 100 điểm cơ bản. Hệ số tăng 0,5 sau mỗi hai lần thành công liên tiếp, tối đa 2,5. Kỷ lục lưu riêng theo người chơi trên trình duyệt.
- [x] Kiểm tra biên của cung xanh, đếm mẫu, ngắt chuỗi, vùng di chuyển của đồng hồ và khoảng cách giữa hai đàn cá với địa hình qua một vòng bơi.
- [x] TypeScript, 36 bài Vitest và 7 kịch bản Chromium của nhóm sự kiện đều đạt. Đã xem ảnh 1280 × 720 và 1680 × 800. Thử cả chuột và phím cách, kéo ra ngoài cụm tảo, chơi lại, thoát bằng Esc khi đang hút, tải lại trang và mở lại kỷ lục.
- [ ] Lịch thi theo mùa, lượt thi, xếp hạng và thẻ mẫu do máy chủ cấp.

## Bản luyện tập Mây Tầng Bình Lưu

- [x] Mở toàn màn hình từ nút Mây Tầng Bình Lưu trên đảo chính. Đây là bản luyện tập thứ tám.
- [x] Dựng tầng mây 3D nhiều lớp giữa bình minh lạnh, dải mây xa, biển mây và tinh thể mục tiêu trôi ngang. Máy bay khảo sát hai tầng cánh có cánh chống, càng đáp, buồng lái, động cơ xuyên tâm và cánh quạt quay.
- [x] Rê chuột lên hoặc xuống để chỉnh cao độ; phím ↑ / ↓ hoặc W / S cũng điều khiển được. Đồng hồ cao độ và dải mây sáng cho biết vị trí máy bay so với vùng lấy mẫu.
- [x] Mỗi chuyến có 8 chặng, 5 mẫu HNO₃ và 3 mẫu HNO₃·3H₂O. Cần ở trong dải mây ít nhất 60% thời gian lấy mẫu. Mỗi chặng ngắn dần; hụt mẫu làm đứt chuỗi.
- [x] HNO₃ được 10 điểm và HNO₃·3H₂O được 100 điểm trong bản luyện tập. Cứ hai mẫu liên tiếp được cộng 0,5 hệ số, tối đa 2,5. Kỷ lục lưu riêng trên trình duyệt theo người chơi.
- [x] Đã mở trực tiếp trên preview, xem cảnh chờ và HUD khi bay, chỉnh cao độ bằng chuột và xem các chặng tự chuyển. Làm mềm hình khối mây, xoay máy bay để thấy rõ sải cánh và giữ HUD không che đường bay.
- [ ] Lịch thi tháng, lượt thi, xếp hạng và thẻ mẫu do máy chủ cấp.
- Lần dựng đầu chưa chạy kiểm tra tự động.

### Chỉnh cảnh bay và đồng hồ ngày 18/12/2026

- [x] Thay các khối cầu bằng hai tầng mây. Khi mở cảnh, game tính độ che sáng của mây theo hướng mặt trời rồi lưu màu và độ trong của từng lớp. Khi bay, mây gần trôi nhanh hơn mây xa. Khung hẹp cắt bớt hai bên để giữ dáng mây.
- [x] Tạo dải lấy mẫu có rìa trong mờ, đặt nhãn phía trên tinh thể, nối càng đáp với trục bánh và thêm vây đuôi máy bay.
- [x] Đồng bộ độ cao, vùng mục tiêu, thời gian và tỉ lệ thu mẫu với chuyến bay. Thanh tiến độ có vạch ở ngưỡng 60%.
- [x] Xem trực tiếp ở 1280 × 720, 1680 × 800 và khung xem trước hẹp. Lái máy bay bằng chuột, thu HNO₃ với 68% thời gian trong dải, được 10 điểm khi chuyển chặng và thoát bằng Esc.
- [x] TypeScript và 4 bài kiểm thử Mây Tầng Bình Lưu đạt. Kiểm tra vị trí mẫu, thời điểm vào và ra khỏi dải, ngưỡng 60% và chuyến bay đủ 8 chặng.

## Bản luyện tập Đêm Không Trăng

- [x] Vào từ nút Đêm không trăng trên đảo chính hoặc trong danh sách sự kiện. Hiện có 9 bản luyện tập và 6 bản đồ xem trước.
- [x] Dựng hồ đêm toàn màn hình với dải Ngân Hà, rừng thông, vòm đá, nhà gác, cầu tàu và thuyền. Đèn hải đăng quét qua ba phao rồi chạm mặt nước. Mặt hồ phản chiếu ánh đèn và bờ đá.
- [x] Bấm vào phao hoặc dùng phím 1–3 khi vòng chuyển xanh sau khi ánh đèn rời đi. Có 5 lượt quét luân phiên hai chiều. Thời gian thu mỗi mẫu giảm từ 1,54 xuống 0,82 giây. Đồng hồ tạm dừng khi ẩn thẻ trình duyệt.
- [x] Mỗi lượt có hai mẫu N₂O₅ và một mẫu NO₃•, lần lượt 10 và 100 điểm cơ bản. Mẫu hiếm đổi phao qua mỗi lượt. Hệ số tăng 0,5 sau mỗi hai mẫu liên tiếp, tối đa 2,5. Bấm sớm, bấm lúc đang chiếu hoặc bỏ lỡ sẽ mất chuỗi.
- [x] Xem cảnh trên desktop và khung hẹp. Đã sửa khe sáng trên dãy núi và dịch thuyền ra khỏi phần cầu tàu che khuất. Đã chơi hết 5 lượt, thu 2 N₂O₅ và 1 NO₃•, kiểm tra kỷ lục 170 điểm sau khi tải lại và chuyển sang Mây Tầng Bình Lưu.
- [x] TypeScript và 44 bài Vitest trong 9 tệp sự kiện đạt. Bốn bài mới cho hồ đêm kiểm tra hướng quét, thời điểm lấy mẫu, ngăn bấm lặp, xử lý trễ khung hình và tổng kết 15 mẫu.
- [ ] Lịch thi theo mùa, lượt thi, xếp hạng và thẻ mẫu do máy chủ cấp.
