# CHEMIMON · Phòng Bắn Nguyên Tử

**Đề xuất thiết kế · 12/12/2026**

Người chơi chọn một mẫu hiếm, đọc manh mối trên lọ và thử các tổ hợp bia, hạt, xung. Mỗi lần máy bắt đúng tín hiệu, người chơi thu được mẫu hoặc tiến thêm một bước tới lần thu mẫu bảo đảm. Ba biến thể đầu tiên chỉ xuất hiện ở phòng này.

## 1. Lượt chơi đầu tiên

Từ **Menu → Thí nghiệm → Phòng Bắn Nguyên Tử**, người chơi thấy ba lọ trên một thanh đỡ. Lọ đầu tiên, **Neon Tím**, đang được chọn. Trong lọ là bóng một quái ôm vòng sáng.

1. Chạm vào lọ để đọc ghi chú *“Quầng tím xuất hiện khi Neon gặp ánh lam. Máy đã ghi hai đỉnh sát nhau.”*
2. Chọn bia **Neon**, hạt **Lam** và xung **Kép**. Mỗi lựa chọn làm một bộ phận tương ứng trên máy đổi trạng thái.
3. Bấm **Khai hỏa**. Hai vệt sáng hội tụ ở tinh thể giữa vòng máy. Trong lúc máy quét phổ, các nút tạm khóa.
4. Nếu đúng tổ hợp mà chưa thu được mẫu, kệ sáng thêm một vạch và máy báo *“Bắt được tín hiệu hiếm. +1 dữ liệu nghiên cứu.”* Người chơi có thể thử tiếp ngay với tổ hợp vừa dùng.
5. Khi thu được mẫu, quái hiện ra giữa vòng máy rồi chuyển về lọ. Lọ sáng đèn xanh bạc hà, hiện tên và dấu đã khám phá. Mở lại lọ sẽ thấy tổ hợp đã thành công.

## 2. Không gian và thao tác

Phòng dùng quy ước khoa học viễn tưởng của CHEMIMON, với màu chàm lạnh của khu thí nghiệm. Phía sau là sảnh máy có chiều sâu. Bệ kim loại, buồng kính và các lọ mẫu là những điểm người chơi nhìn thấy trước tiên. [Quy ước giao diện các phòng, mục 3b và 5.4](2026-11-26-ui-rooms-design.md)

| Khu vực trên màn hình máy tính | Người chơi nhìn thấy và thao tác |
| --- | --- |
| Đầu phòng | Biển tên cùng kiểu với Phòng thí nghiệm. Nút đóng hoặc Escape đưa người chơi về khu thiết bị. |
| Bên trái, khoảng 60% chiều rộng | Vòng máy lớn đặt trên bệ, viền đồng, dải đèn xanh ngọc và tinh thể treo giữa hai quỹ đạo. Một dòng trên mặt kính ngay dưới bệ báo trạng thái hoặc kết quả. |
| Bên phải | Tên mẫu và manh mối ở trên cùng. Bên dưới là ba hàng nút **Bia**, **Hạt bắn**, **Chế độ xung**. Mỗi hàng hiện đủ ba lựa chọn. Nút đang chọn có đèn vuông và mặt sáng. |
| Chân bảng điều khiển | Tiến độ của đúng mẫu đang chọn, số lượt đúng còn lại để bảo đảm thu mẫu và nút **Khai hỏa**. |
| Kệ ngang dưới máy | Ba lọ dùng chung kiểu bình mẫu với kệ xúc tác. Bấm trực tiếp vào lọ để đổi mục tiêu. Viền sáng đánh dấu lọ đang xem, đèn và nhãn ghi trạng thái sở hữu. |

Dùng chữ và màu của bộ giao diện chung. Các dòng cần đọc nằm trên kính tối có góc cắt. Màu xanh chanh dành cho Xu và thao tác mua. Khi người chơi bật giảm chuyển động, máy chuyển trạng thái bằng đèn, chữ và hình mẫu đứng yên. Giữ vị trí nút khai hỏa ổn định khi thay đổi kết quả.

## 3. Bộ sưu tập đầu tiên

Các mẫu dưới đây là biến thể hư cấu của quái trong game. Neon, Sắt và Argon thông thường vẫn có nguồn thu như các hoạt động hiện có. Mỗi biến thể hiếm có hình riêng và một ô khám phá riêng.

| Mẫu | Dấu hiệu nhận ra | Manh mối trên lọ |
| --- | --- | --- |
| **Neon Tím** | Quái Neon màu tím, ôm vòng sáng xanh lam | Quầng tím xuất hiện khi Neon gặp ánh lam. Máy đã ghi hai đỉnh sát nhau. |
| **Sắt Sao** | Quái Sắt đeo ngôi sao vàng trên trán | Mạt sắt xếp thành một ngôi sao. Dưới ánh hổ phách chỉ còn một đỉnh sáng. |
| **Argon Vương Miện** | Quái Argon đội vương miện ngọc xanh | Trong bóng đèn Argon, một vệt trắng khép kín ôm lấy vương miện. |

### Tỉ lệ đề xuất để chơi thử

Bảng này dành cho người thiết kế cân bằng. Người chơi khám phá tổ hợp qua manh mối và sổ thí nghiệm.

| Mẫu | Bia | Hạt | Xung | Xác suất mỗi lượt đúng trước mốc | Muộn nhất thu được ở lượt đúng thứ |
| --- | --- | --- | --- | ---: | ---: |
| Neon Tím | Neon | Lam | Kép | 25% | 4 |
| Sắt Sao | Sắt | Hổ phách | Đơn | 18% | 5 |
| Argon Vương Miện | Argon | Trắng | Vòng | 12% | 6 |

- **Sai tổ hợp.** Máy trả phổ nền và nhắc xem lại một lựa chọn còn sai. Số dữ liệu tích lũy được giữ nguyên.
- **Đúng tổ hợp.** Máy thử tỉ lệ của mẫu đang theo dõi. Nếu chưa thu được mẫu, cộng một dữ liệu cho chính mẫu ấy.
- **Đạt mốc.** Lần đúng tiếp theo sau khi tích đủ dữ liệu chắc chắn trả mẫu. Ví dụ sau ba lần đúng chưa ra Neon Tím, máy hiển thị *“Lượt đúng tiếp theo chắc chắn thu mẫu.”*
- **Đổi mục tiêu.** Mỗi lọ có tiến độ độc lập. Sổ giữ lịch sử cấu hình, kết quả và số dữ liệu của từng mẫu qua các lần rời phòng.
- **Đã khám phá.** Lọ chuyển sang chế độ trưng bày. Lượt chơi thử lại có thể phát lại hiệu ứng. Mỗi mẫu chỉ tính một lần vào bộ sưu tập.

## 4. Nhịp phản hồi của máy

| Thời điểm | Phản hồi |
| --- | --- |
| Chọn bia | Biểu tượng nguyên tố hiện trên bệ. |
| Chọn hạt | Hai dải đèn cạnh vòng máy đổi màu theo hạt đã chọn. |
| Chọn xung | Màn hình phổ minh họa một đỉnh, hai đỉnh hoặc một vòng khép kín. |
| Bắt đầu lượt | Máy giữ tổ hợp hiện tại, khóa nút và báo đang quét. Một lượt thử kéo dài khoảng 1,25 giây. |
| Trả kết quả | Máy hiện phổ nền, thêm một vạch dữ liệu hoặc hé lộ quái. Người chơi có thể đọc kết quả đến khi bắt đầu thao tác tiếp theo. |

## 5. Tiến độ dự kiến

Bản thử cho dùng miễn phí cả ba bia, một buồng máy và ba mẫu để kiểm tra độ dễ hiểu của manh mối. Tiến độ được lưu riêng theo người chơi trên trình duyệt. Khi đưa phần thưởng vào kho chung, máy chủ quyết định kết quả, lưu lượt đang chạy và ghi nhận khám phá một lần dù người chơi tải lại trang.

| Cấp phòng | Chức năng đề xuất cho bản có tiến trình |
| --- | --- |
| 1 · Buồng thử nghiệm | Chọn tổ hợp, chạy máy và xem lịch sử thử. |
| 2 · Máy phân tích phổ | So sánh hai lượt và đánh dấu phần tín hiệu trùng với manh mối. |
| 3 · Buồng ổn định | Theo dõi tiến độ bảo đảm thu mẫu trên từng lọ. |
| 4 · Buồng thử xung | Mở nhánh chế tạo thiết bị xung hư cấu tại Xưởng. Dùng thiết bị trong thử thách phá lớp tinh thể để mở khoang mẫu tiếp theo. |

## 6. Điều cần kiểm tra khi chơi thử

- Ở 1280 × 720, người chơi nhìn thấy đủ ba lọ, các lựa chọn và nút khai hỏa. Chọn một lọ đổi được mục tiêu bằng một lần bấm.
- Người chơi nhìn vào phổ và giải thích được nên thay đổi lựa chọn nào sau một lần sai.
- Lượt sai xen giữa hai lượt đúng, đổi lọ rồi quay lại, hoặc rời phòng đều giữ đúng số dữ liệu đã tích.
- Ba mẫu lần lượt được bảo đảm ở lượt đúng thứ 4, 5 và 6 nếu các lượt trước đều trượt.
- Bấm nhanh hai lần chỉ chạy một lượt. Tải lại và mở lại phòng hiển thị đúng bộ sưu tập của tài khoản hiện tại.
- Người dùng bàn phím có thể chọn mẫu, đổi cấu hình, chạy máy và quay về. Chế độ giảm chuyển động vẫn cho biết đầy đủ trạng thái và kết quả.
