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
- [ ] Bổ sung cơ chế tương tác riêng cho 14 cảnh xem trước. Các cảnh đang dùng góc nhìn cố định và chỉ vẽ lại khi chuyển bản đồ.
