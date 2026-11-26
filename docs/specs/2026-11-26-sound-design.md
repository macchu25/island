# CHEMIMON: âm thanh (thiết kế)

Ngày: 2026-11-26 · Trạng thái: CHỜ ANH DUYỆT (cách A)

## 1. Ý định

Game chưa có âm thanh nào (0 file, 0 dòng code phát tiếng). Anh muốn âm thanh **chuẩn như game thật**: file do người làm nghề thu, hoặc do công cụ chuyên tạo âm thanh làm ra. Không dùng tiếng bíp do code tự tổng hợp (loại tiếng mà dự án video trước đã dùng).

Anh xác nhận cần đủ 3 phần: hiệu ứng (sfx), tiếng nền của đảo (ambience), nhạc nền.

## 2. Goals / Non-goals / Anti-goals

### Goals
1. Mỗi sự kiện trong bảng ở mục 5 có một tiếng riêng, đúng tinh thần hành động.
2. Một phong cách chung: "phòng thí nghiệm dễ thương" (mục 4).
3. Anh nghe và chọn từng tiếng trước khi tiếng đó vào game.
4. Người chơi tắt được tiếng và chỉnh âm lượng 3 nhóm: Nhạc, Tiếng nền, Hiệu ứng. Lựa chọn được nhớ trên máy.
5. Mỗi file có nguồn và giấy phép ghi rõ.

### Non-goals (để sau)
- Tiếng kêu riêng cho từng con quái (46 con).
- Âm thanh 3D theo vị trí trên đảo.
- Nhạc thay đổi theo tình huống (nhiều lớp nhạc).
- Lồng tiếng.

### Anti-goals (vi phạm là thất bại)
- Bất kỳ tiếng nào do code tự tạo bằng bộ dao động (oscillator, Web Audio synth).
- Tiếng phát lên trước khi người chơi chạm vào trang (trình duyệt chặn, gây lỗi), hoặc báo lỗi autoplay trong console.
- Tiếng chồng lên nhau thành tiếng ồn khi một hành động lặp nhanh (ví dụ bấm 10 lần trong 1 giây).
- Một tiếng to vọt hẳn so với các tiếng khác.
- Dùng file mà giấy phép không cho dùng thương mại.

## 3. Ràng buộc

- Tôi (AI) không nghe được âm thanh. Tôi chỉ đo được: độ to (LUFS, đỉnh dBFS), độ dài, khoảng lặng đầu và cuối, vỡ tiếng (clipping). Chất lượng do tai anh quyết.
- Nguồn được phép (cách A): Kenney (CC0, 9 gói âm thanh: Interface Sounds, UI Audio, Casino Audio, Impact Sounds, Music Jingles, RPG Audio, Sci-fi Sounds, Digital Audio, Voiceover) và OpenGameArt. Cả 2 tải được từ máy này, không cần tài khoản. Freesound cần khóa API, Pixabay chặn tải tự động: không dùng ở lần này.
- Giấy phép chấp nhận: CC0 (ưu tiên), CC-BY 3.0 hoặc 4.0 (phải ghi tên tác giả trong `CREDITS` và trong mục "Âm thanh" của game). Không dùng CC-BY-SA, NC, ND, hoặc file không ghi rõ giấy phép.
- Máy chưa có ffmpeg. Builder dùng gói npm `ffmpeg-static` (devDependency) để cắt, chuẩn hóa độ to và chuyển định dạng.
- ElevenLabs (cách C) để sau, khi có gói trả phí. Danh sách tiếng ghi nguồn cho từng tiếng, nên đổi một tiếng sang ElevenLabs sau này chỉ là sửa danh sách và tạo lại.
- Tổng dung lượng âm thanh tải về ≤ 6 MB. Nhạc và tiếng nền tải sau khi game đã hiện, không chặn màn hình đầu.
- Stack giữ nguyên: React 19, Vite 7. Không thêm thư viện phát âm thanh lớn khi Web Audio API làm được.

## 4. Phong cách (đề xuất của tôi; anh chưa sửa)

"Phòng thí nghiệm dễ thương": quái hình em bé, đảo màu pastel.
- Nhạc: nhẹ, vui, nhịp vừa (khoảng 90 đến 105 BPM), chuông gỗ (marimba, glockenspiel), đàn ukulele hoặc đàn tay, không lời. Lặp lại được, không có đoạn cao trào làm mệt tai.
- Tiếng nền: sóng biển nhỏ, chim, gió nhẹ. Rất nhỏ, gần như nền.
- Hiệu ứng: chất hóa học và đồ chơi: bọt sôi trong bình, sủi bọt, thủy tinh chạm nhau, "pop" mềm. Không có tiếng nổ thật, không có tiếng dọa.

## 5. Bảng sự kiện (25 tiếng)

| id | Khi nào phát | Ý tiếng | Nguồn |
|---|---|---|---|
| ui-click | bấm bất kỳ nút nào | click mềm | Kenney |
| panel-open | mở một bảng (Chợ, Xưởng, Codex, ...) | trượt lên nhẹ | Kenney |
| panel-close | đóng bảng | trượt xuống nhẹ | Kenney |
| tab-switch | đổi tab | tick nhỏ | Kenney |
| error | server từ chối (thiếu Xu, thiếu hàng, ...) | "bụp" trầm, không gắt | Kenney |
| monster-tap | bấm một con quái trên đảo | "boop" dễ thương | Thư viện |
| extractor-claim | Máy chiết cho một nguyên tố | lấp lánh, kết tinh | Thư viện |
| breed-start | bắt đầu lai tạo | bình thủy tinh, bọt bắt đầu sôi | Thư viện |
| breed-no-reaction | không có phản ứng | xì hơi nhỏ, "phụt" | Thư viện |
| breed-ready | đồng hồ đếm ngược của bất kỳ việc chờ nào (lai tạo, chuyến khai thác, chế tạo) về 0 trong lúc người chơi đang ở trong game | chuông nhỏ "ting" | Thư viện |
| breed-collect | thu hoạch quái mới | "pop" + lấp lánh | Thư viện |
| discovery-new | khám phá chất mới lần đầu | đoạn nhạc ngắn vui (1 đến 2 giây) | Thư viện |
| discovery-first | người đầu tiên của cả server khám phá | đoạn nhạc lớn hơn (2 đến 3 giây) | Thư viện |
| coins-gain | nhận Xu (bán, giao đơn) | đồng xu leng keng | Kenney |
| coins-spend | tiêu Xu (phí, bản vẽ, giấy phép) | đồng xu rơi nhẹ | Kenney |
| order-deliver | giao đơn hàng | chuông cửa hàng + vui | Thư viện |
| expedition-send | gửi quái đi khai thác | còi tàu nhỏ, sóng | Thư viện |
| expedition-return | bấm Nhận chuyến khai thác | chuông tàu | Thư viện |
| craft-start | bắt đầu chế tạo | búa gõ đe nhẹ, bánh răng | Thư viện |
| craft-done | bấm Nhận sản phẩm ở Xưởng | "ting" kim loại | Thư viện |
| lab-buy | mua phòng thí nghiệm hoặc xúc tác | máy khởi động, "vù" lên | Thư viện |
| quest-complete | hoàn thành nhiệm vụ | đoạn nhạc ngắn (1 giây) | Thư viện |
| camera-whoosh | camera bay tới một công trình khi bấm | gió lướt nhẹ | Kenney |
| ambience-island | luôn chạy khi ở đảo | sóng, chim, gió; vòng lặp 60 giây liền mạch | Thư viện |
| music-main | luôn chạy khi ở đảo | nhạc nền 2 đến 3 phút, lặp liền mạch | Thư viện (nhạc) |

Quy tắc phát (quyết định của tôi sau builder check):
- **Một hành động, một tiếng chính.** Các tiếng cùng phát trong vòng 150 ms được gom lại; chỉ tiếng có ưu tiên cao nhất được phát. Thứ tự ưu tiên: discovery-first > discovery-new > quest-complete > tiếng của hành động (breed-collect, order-deliver, lab-buy, craft-done, expedition-return, breed-start, craft-start, expedition-send, extractor-claim, breed-no-reaction, error) > coins-gain / coins-spend > camera-whoosh > panel-open / panel-close / tab-switch > ui-click. Ví dụ: giao đơn kèm hoàn thành nhiệm vụ chỉ phát quest-complete.
- ui-click chỉ phát cho nút không có tiếng hành động riêng.
- breed-ready phát khi đồng hồ về 0 trong lúc trang đang mở, kể cả khi bảng đang đóng. Việc đã xong từ trước khi mở trang thì không phát. Nhiều việc xong cùng lúc chỉ phát 1 lần.
- Một tiếng giống nhau không phát lại trong vòng 80 ms (chống ồn khi bấm nhanh).
- Tiếng nhận Xu khi nhiều khoản đến cùng lúc chỉ phát 1 lần.
- Khi một đoạn nhạc ngắn (discovery, quest) phát, nhạc nền nhỏ xuống (ducking) trong lúc đó rồi lên lại.
- Tab trình duyệt bị ẩn: nhạc và tiếng nền tạm dừng; quay lại thì phát tiếp.
- Âm thanh chỉ bắt đầu sau lần chạm đầu tiên của người chơi (luật autoplay của trình duyệt).

Thiết bị (quyết định của tôi sau builder check): chạy trên máy tính và điện thoại. Trên điện thoại, âm thanh mở khóa ở lần chạm đầu; thanh âm lượng mở bằng một lần chạm vào mũi tên cạnh nút loa (không dùng giữ lâu). Nút gạt im lặng của iPhone sẽ tắt tiếng game; chấp nhận. Không có test trên máy thật; test trình duyệt chạy bằng Chromium.

## 6. Độ to và định dạng

- Định dạng: MP3 44,1 kHz (chạy trên mọi trình duyệt). Hiệu ứng 128 kbps, nhạc và tiếng nền 160 kbps.
- Hiệu ứng: đỉnh ≤ −3 dBFS, độ to khoảng −18 LUFS (đo ngắn). Cắt khoảng lặng đầu xuống < 10 ms.
- Nhạc: −20 LUFS tích hợp. Tiếng nền: −28 LUFS tích hợp.
- Vòng lặp nhạc và tiếng nền: điểm nối không có tiếng "tách" (crossfade ở điểm nối, hoặc cắt tại điểm 0).
- Âm lượng mặc định: Nhạc 50 %, Tiếng nền 40 %, Hiệu ứng 80 %.

## 7. Approaches (anh chọn C, rồi "trước mắt cứ A" khi chưa rõ gói ElevenLabs, 2026-11-26)

| | A. Thư viện (ĐANG LÀM) | B. ElevenLabs tạo riêng | C. Kết hợp (để sau) |
|---|---|---|---|
| Nguồn | Kenney, Sonniss GDC, Freesound CC0; nhạc CC0 | ElevenLabs cho mọi tiếng | Kenney cho tiếng giao diện; ElevenLabs cho tiếng hóa học, tiếng nền, nhạc |
| Ưu | Miễn phí, người thật thu | Khớp đúng sự kiện, một phong cách | Tiếng giao diện chuẩn và quen; tiếng hóa học làm riêng |
| Nhược | Khó có tiếng "bình sủi bọt"; lệch phong cách | Tốn credit, cần gói trả phí | Cần khóa ElevenLabs |

Hệ quả của A: tiếng hóa học (bọt sôi, sủi bọt) lấy từ bản thu có sẵn, có thể không khớp hoàn toàn với từng hành động; phong cách giữa các nguồn có thể lệch. Anh nghe và loại bản lệch ở bước nghe thử. Tiếng nào không có bản đạt sau 3 vòng thì để trống (không phát), ghi vào danh sách chờ cách C.

## 8. Quy trình chọn tiếng

1. File danh sách tiếng (id, nguồn, mô tả gửi ElevenLabs hoặc tên file Kenney, độ dài, có lặp hay không) là nguồn duy nhất.
2. Builder chọn 3 bản ứng viên cho mỗi tiếng từ các gói được phép (theo tên file, mô tả, thẻ), script xử lý độ to theo mục 6, đo và loại bản lỗi (vỡ tiếng, quá ngắn, lặng). Nhạc nền: 3 bản nhạc lặp được, hợp mục 4.
3. Trang nghe thử trên link Tailscale: mỗi sự kiện một hàng, 3 nút nghe, anh chọn 1 bản hoặc "làm lại". Lựa chọn của anh được lưu lại để agent đọc (builder chọn cách lưu).
4. Tiếng "làm lại" có 3 ứng viên mới theo ghi chú của anh. Tối đa 3 vòng cho mỗi tiếng; sau 3 vòng tôi báo anh.
5. Bản đã chọn được chép vào `apps/web/public/assets/sound/<id>.mp3`. File `CREDITS` ghi nguồn và giấy phép từng tiếng. Bản chưa chọn không vào repo.

## 9. Trong game

- Nút loa trên thanh trên cùng: bấm để tắt hoặc bật hết. Bấm mũi tên cạnh nút loa để mở 3 thanh âm lượng: Nhạc, Tiếng nền, Hiệu ứng.
- Lựa chọn lưu trong trình duyệt của người chơi.
- Mỗi sự kiện ở mục 5 nối vào đúng chỗ code đang xử lý kết quả thành công hoặc lỗi của hành động đó.

## 10. Kiểm thử

- Test đơn vị: bộ phát âm thanh chống phát lặp trong 80 ms, gộp tiếng nhận Xu, ducking, tạm dừng khi ẩn tab, nhớ âm lượng, không phát trước lần chạm đầu.
- Test nội dung: mọi id trong bảng mục 5 có file trong `assets/sound`, có dòng trong `CREDITS`, độ to đúng mục 6 (đo bằng ffmpeg).
- Test trình duyệt: một vòng chơi chạy không có lỗi âm thanh trong console; nút loa tắt và bật được.

## 11. Để builder tự quyết

- File cụ thể cho từng tiếng (theo ý tiếng ở mục 5 và phong cách mục 4).
- Cách lưu lựa chọn từ trang nghe thử.
- Cấu trúc code của bộ phát âm thanh.

## 12. Cổng duyệt của anh

| Cổng | Khi nào | Anh duyệt gì |
|---|---|---|
| Thiết kế này | trước khi làm | phong cách, bảng sự kiện, quy tắc phát |
| Nghe thử | sau khi tạo bản | chọn bản cho từng tiếng |
| Trong game | sau khi gắn vào | độ to tương đối, cảm giác chung |
