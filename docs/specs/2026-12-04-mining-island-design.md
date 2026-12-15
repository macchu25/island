# CHEMIMON: đảo khai thác và luật riêng của từng mỏ (thiết kế)

Ngày: 2026-12-04 · Trạng thái: CHỜ ANH DUYỆT (đã qua builder check; 4 câu hỏi đã tự quyết, đánh dấu "quyết định của tôi")
Nền: `main` tại `2823d06`. Tài liệu trước: `docs/specs/2026-11-25-economy-expeditions-design.md` (khai thác, mục 7), `docs/specs/2026-11-27-island-c-design.md` (đảo chính kiểu C, mục 6.7 nói về đảo riêng), `docs/specs/2026-11-26-ui-rooms-design.md` (quy ước các phòng).

---

## 1. Ý định

Khai thác hiện nay là một bảng danh sách 8 nơi. 8 nơi chỉ khác nhau ở con số (thứ mang về, thời gian, phí).

Anh muốn (lời anh, 2026-12-04): "thiết kế hòn đảo khai thác đi, nhớ các mỏ phải có đặc điểm riêng". Khi được hỏi "riêng về hình hay cả luật chơi", anh chọn **cả hình và luật riêng**. Khi được hỏi cách dựng hệ luật, anh nói "cách nào ok", nên cách dựng là quyết định của tôi (mục 4).

Trước đó (2026-11-26) anh đã muốn Bến khai thác thành một chuyến thuyền tới nơi có mỏ.

Kết quả mong muốn: khai thác là một **nơi chốn**. Người chơi đi thuyền tới một hòn đảo 3D, nhìn là biết mỏ nào là mỏ nào, và mỗi mỏ đòi một cách chơi khác.

## 2. Goals / Non-goals / Anti-goals

### Goals
1. Mỗi mỏ trong 8 mỏ có một luật riêng, hiện rõ bằng một câu trên thẻ mỏ.
2. Mỗi mỏ có hình dáng, màu chính và một thứ chuyển động riêng. Nhìn từ góc toàn đảo vẫn phân biệt được 8 mỏ.
3. Luật của mỏ thấy được trong cảnh (ví dụ Mỏ sắt có vỉa đỏ và vỉa đen).
4. Đảo khai thác là một cảnh 3D riêng, cùng phong cách C với đảo chính, tới bằng thuyền từ Bến khai thác.
5. Quái được gửi đi hiện ra đang làm việc tại mỏ của nó.
6. Mọi luật, số và câu chữ nằm trong dữ liệu nội dung. Thêm một mỏ mới dùng loại luật đã có thì không sửa code luật.
7. Lần tải đầu của đảo chính không nặng thêm: tệp của đảo khai thác chỉ tải khi người chơi ra khơi lần đầu.

### Non-goals
- Mỏ mới, chất mới, phản ứng mới. Vẫn 8 nơi và các món mang về như hiện nay.
- Gửi nhiều quái một chuyến. Mỏ cạn dần hay thời gian hồi. Hai thứ này cần bảng dữ liệu mới.
- Thuộc tính hóa học mới cho quái (ví dụ "chịu nhiệt"). Luật chỉ dùng dữ liệu đã có.
- Nhiệm vụ mới. Chỉ sửa câu gợi ý nếu luật làm nó sai.
- Điện thoại (game chỉ cho máy tính).
- Ngày đêm, thời tiết, mô phỏng nước.
- Âm thanh.

### Anti-goals (vi phạm là thất bại, dù code chạy đúng)
- Sản lượng có yếu tố ngẫu nhiên, hoặc phụ thuộc lúc bấm Nhận.
- Người mới bị kẹt: bộ khởi đầu (H₂, O₂, C, N₂, Na, Cl₂ và 200 Xu) không làm được nhiệm vụ "Gửi quái đi khai thác lần đầu" và "Tinh luyện sắt từ quặng".
- Người chơi cũ bị thiệt: một con quái được phép vào mỏ mà mang về ít hơn hiện nay, hoặc giấy phép đã mua mất hiệu lực. Ngoại lệ duy nhất, có chủ ý: luật "chỉ nhận" ở Miệng núi lửa chặn 14 trên 46 loài (thể khí và thể lỏng) mà hiện nay vẫn vào được (quyết định của tôi sau builder check; anh có thể bác ở cổng nội dung Lát A, khi đó loại luật `gate` bị bỏ hẳn).
- Câu "lý do ngoài đời" trở thành hướng dẫn thực hành, hoặc vào game khi anh chưa duyệt.
- Hiệu ứng lấp lánh (anh đã bác ở quái; áp dụng cả cho sông vàng).
- Quái đang làm việc bị cảnh vật che, hoặc đổi màu tới mức không nhận ra chất.
- Người chơi thấy một hòn đảo dở dang: nửa mỏ thật, nửa khối tạm.

## 3. Ràng buộc

- Giữ nguyên stack và quy ước của hai bản thiết kế trước: nội dung YAML trong `packages/content`, mọi thay đổi Xu và kho đồ chạy trong transaction có khóa người chơi, model dựng bằng Blender có kịch bản, `.glb` là sản phẩm build được commit.
- Kết quả một chuyến được tính và lưu lúc gửi (cột `expeditions.result`). Nhận hai lần trả cùng kết quả. Giữ nguyên.
- Tối đa 2 chuyến cùng lúc. Giữ nguyên.
- Bài kiểm tra nội dung "giá sàn không vượt chi phí làm ra rẻ nhất" phải tiếp tục đúng với luật mới.
- Nhánh `hud-menu` (màn hình tiêu đề, nút lệnh, bảng cài đặt) chưa ghép vào `main` và sửa khung màn hình game. Xem mục 9.
- Có một phiên làm việc khác đang dùng cổng kiểm thử 3111 và 5183. Không chạy hai bộ e2e cùng lúc.

## 4. Approaches

### 4.1 Cách dựng hệ luật

| | 1. Một loại luật | 2. Bốn loại luật, mỗi mỏ một loại (ĐÃ CHỌN) | 3. Tám cơ chế riêng |
|---|---|---|---|
| Cách | mỏ nào cũng "quái hợp thì +50%", chỉ đổi điều kiện | 4 loại luật cố định; mỗi mỏ lấy 1 loại và có số riêng trong dữ liệu | mỗi mỏ một cơ chế viết riêng |
| Ưu | rẻ nhất | mỏ khác nhau thật; mỏ mới chỉ sửa dữ liệu | khác nhau nhiều nhất |
| Nhược | 8 mỏ chơi giống nhau | phải cân lại vài giá sàn | 8 nhánh máy chủ, 8 trạng thái giao diện, 8 bộ kiểm thử |

Chọn 2 (quyết định của tôi, anh giao). Lý do: cách 1 không đạt Goal 1; cách 3 tốn gấp nhiều lần mà người chơi chỉ thấy khác ở câu chữ.

### 4.2 Số đảo

| | A. Một đảo chứa 8 mỏ (ĐÃ CHỌN) | B. Quần đảo 8 đảo nhỏ, mỗi mỏ một màn hình |
|---|---|---|
| Ưu | một cảnh, một lần tải; thấy cả 8 mỏ cùng lúc để so sánh; dùng lại toàn bộ máy dựng cảnh của đảo chính | mỗi mỏ có nhiều chỗ cho chi tiết |
| Nhược | mỗi mỏ nhỏ hơn | 8 cảnh, 8 lần chuyển cảnh, gấp nhiều lần công dựng |

Chọn A (quyết định của tôi; anh viết "hòn đảo khai thác", số ít). Bản vẽ nền 2D cho từng mỏ (Batch 2 trong `docs/art-requests.md`) bị bỏ, vì camera xoay và phóng được nên cảnh phải là hình khối thật.

### 4.3 Thứ tự xây

Hai lát, mỗi lát chơi được và có cổng duyệt riêng:

```
Lát A  Luật riêng của 8 mỏ (dữ liệu, máy chủ, thẻ mỏ trong bảng hiện có)
Lát B  Đảo khai thác 3D + chuyến thuyền (cảnh, 8 mỏ, quái làm việc tại mỏ)
```

A trước B (quyết định của tôi). Lý do: luật chơi thử và chỉnh số được ngay trong bảng hiện có, và luật quyết định mỗi mỏ phải có hình gì.

## 5. Lát A: luật riêng của từng mỏ

### 5.1 Bốn loại luật

| Loại | Tên trong dữ liệu | Nội dung |
|---|---|---|
| Không luật | `none` | mỏ chạy như hiện nay |
| Chọn chuyến | `choice` | lúc gửi, người chơi chọn 1 trong 2 phương án; mỗi phương án có món mang về, thời gian và phí riêng |
| Theo thiết bị | `lab` | nếu người chơi đã mua một thiết bị ở Phòng thí nghiệm, món mang về tăng |
| Theo quái | `sender` | quái gửi đi khớp điều kiện thì +50% |
| Chỉ nhận | `gate` | chỉ quái khớp điều kiện mới được gửi |

(4 loại có luật, cộng "không luật".)

Điều kiện của `sender` và `gate` chỉ dùng trường đã có của mọi chất: thể ở 25 °C (rắn, lỏng, khí), họ chất, loại (nguyên tố hay hợp chất), nhóm trên đảo, hoặc một danh sách chất nêu tên.

### 5.2 Bảng luật (số khởi điểm, anh duyệt)

| Mỏ | Loại | Luật riêng | Câu lý do (anh duyệt từng dòng) |
|---|---|---|---|
| Bãi cát | none | không phí, 10 phút, quái nào cũng đi: 4 SiO₂ | "Cát thạch anh nằm sẵn trên bãi." |
| Hồ muối | choice | Phơi ngắn 10 phút: 4 NaCl. Phơi dài 60 phút: 12 NaCl. Cả hai không phí | "Nước bay hơi thì muối ở lại. Phơi lâu được nhiều." |
| Mỏ sắt | choice | Vỉa đỏ: 5 Fe₂O₃. Vỉa đen: 5 Fe₃O₄. Cả hai 15 phút, phí 10 | "Sắt có hai loại quặng: quặng đỏ và quặng đen." |
| Mỏ đồng | choice | Hầm nông: 15 phút, phí 10, 4 CuO. Hầm sâu: 30 phút, phí 25, 10 CuO | "Càng vào sâu trong hầm, quặng càng nhiều." |
| Tháp tách khí | lab | Có Phòng lạnh: Ar và Ne từ 1 lên 2 mỗi loại. N₂, O₂ giữ 2 | "Không khí được làm lạnh để tách ra từng khí." |
| Giếng khí tự nhiên | lab | Có Buồng áp suất: 5 He thay vì 3 | "Khí được nén lại để mang về nhiều hơn." |
| Sông đãi vàng | sender | Gửi quái Nước (H₂O): +50% | "Đãi vàng cần nước để rửa trôi cát." |
| Miệng núi lửa | gate | Chỉ quái thể rắn được vào | "Miệng núi lửa rất nóng. Chỉ quái thể rắn chịu được." |

Thời gian, phí, giấy phép và nhóm được thưởng của các mỏ không nêu ở trên giữ như hiện nay.

> Bổ sung sau duyệt code (2026-12-04): một thiết bị được một mỏ nhắc tên trong luật `lab` được tính là "dùng được", nên mua được ở Phòng thí nghiệm. Trước đó Phòng lạnh bị khóa mua vì chưa phản ứng nào cần −78 °C, và luật của Tháp tách khí không bao giờ chạy. Phép kiểm giá sàn tính cả chuyến không có thiết bị lẫn chuyến có thiết bị.

### 5.3 Cách các luật ghép với nhau (thứ tự tính, tất định)

1. Lấy món gốc: của mỏ, hoặc của phương án đã chọn (`choice`).
2. Nếu mỏ có luật `lab` và người chơi đã có thiết bị đó lúc gửi: thay bằng danh sách món của luật.
3. Thưởng +50% (làm tròn xuống, từng món) nếu quái thuộc nhóm được thưởng của mỏ (luật hiện có, giữ ở cả 8 mỏ), **hoặc** khớp luật `sender`. Không cộng dồn: tối đa một lần +50%.
4. Thời gian và phí: của mỏ, hoặc của phương án đã chọn.

Luật `gate` được kiểm tra trước khi tính: quái không khớp thì chuyến bị từ chối, không mất gì.

Một hàm thuần duy nhất trong `packages/shared` tính bước 1 đến 4. Ba nơi dùng chung hàm này: máy chủ lúc gửi, thẻ mỏ trên giao diện (xem trước kết quả), và bài kiểm tra chi phí trong `packages/content`.

Ví dụ kiểm chứng: Giếng khí, đã có Buồng áp suất, gửi quái nhóm khí hiếm: 5 He × 1,5 = 7 He. Tháp tách khí, đã có Phòng lạnh, gửi quái nhóm Đồi mây: N₂ 3, O₂ 3, Ar 3, Ne 3.

### 5.4 Người chơi thấy (trong bảng Bến khai thác hiện có)

- Mỗi thẻ mỏ có thêm: tên loại luật, câu luật, câu lý do.
- Mỏ `choice`: hai nút phương án, mỗi nút ghi món mang về, thời gian, phí. Phải chọn rồi mới mở khay quái. Phương án đầu được chọn sẵn.
- Mỏ `lab`: chưa có thiết bị thì hiện "Có [tên thiết bị] sẽ mang về nhiều hơn". Có rồi thì hiện "Đang dùng [tên thiết bị]".
- Trong khay quái: quái được +50% có nhãn "+50%". Quái bị `gate` chặn thì mờ, không bấm được, có dòng "Chỉ quái thể rắn".
- Trước khi gửi, thẻ hiện đúng món sẽ mang về với con quái đang trỏ vào (tính bằng hàm chung).
- Chuyến đang chạy ghi tên phương án đã chọn (ví dụ "Mỏ sắt · Vỉa đen").

Phần ruột của thẻ mỏ (luật, phương án, khay quái, xem trước) được viết thành một khối dùng lại được. Lát B đặt chính khối đó vào thẻ mỏ trên đảo.

### 5.5 Dữ liệu

- `economy.yaml`, mỗi `place` thêm:
  - `rule`: một trong `{ kind: none }`, `{ kind: choice, options: [{ id, label, drops, durationS, fee }, { ... }] }`, `{ kind: lab, labId, drops }`, `{ kind: sender, match }`, `{ kind: gate, match }`.
  - `ruleText` (câu luật) và `reason` (câu lý do), tiếng Việt.
  - `match`: một trong `{ phase }`, `{ family }`, `{ kind }`, `{ habitat }`, `{ chemicalIds: [...] }`.
  - Với mỏ `choice`, `drops`, `durationS`, `fee` ở cấp mỏ phải bằng phương án đầu (kiểm tra nội dung báo lỗi nếu lệch).
- Bảng `expeditions` thêm cột `option_id` (text, cho phép rỗng). Dòng cũ để rỗng. Migration chỉ thêm, không sửa dòng cũ.
- Kiểm tra nội dung mới: `labId` phải là thiết bị có thật; `chemicalIds` phải có trong danh mục; mỏ `gate` phải nhận ít nhất một chất trong bộ khởi đầu hoặc Máy chiết (để không ai bị khóa ngoài); mỏ không cần giấy phép không được dùng `gate`.

### 5.6 API

- `GET /api/expeditions`: mỗi nơi thêm `rule`, `ruleText`, `reason`. Mỗi chuyến thêm `optionId` (có thể rỗng).
- `POST /api/expeditions { placeId, chemicalId, optionId? }`:
  - Mỏ `choice` mà thiếu `optionId`: dùng phương án đầu (tab cũ chưa tải lại vẫn chạy).
  - Lỗi mới: `400 UNKNOWN_OPTION`, `409 SENDER_NOT_ALLOWED`.
  - Thứ tự kiểm tra: nơi có thật → đã mở → phương án hợp lệ → có quái → quái qua `gate` → còn ô → đủ Xu cho phí của phương án → trừ quái, trừ Xu, ghi sổ, tạo chuyến.
  - Thiết bị đã mua được đọc trong cùng transaction, sau khi khóa người chơi.
- `POST /api/expeditions/:id/collect` và `POST /api/permits`: không đổi.

### 5.7 Giá phải cân lại

Luật mới làm chi phí làm ra rẻ nhất của vài chất giảm. Ví dụ He: hiện 20 Xu / 4 con = 5; sau luật 20 / 7 = 2,86, trong khi giá sàn He là 3.

- Bài kiểm tra chi phí lấy trường hợp tốt nhất của mỗi mỏ: mọi phương án, đã có thiết bị, có +50%.
- Giá sàn nào vượt chi phí mới thì hạ xuống đúng mức bài kiểm tra cho phép. Tính tay (builder check): He 3 xuống 2, Ar 2 xuống 1, Ne 2 xuống 1. Không giá sàn nào khác bị lệch. Builder chạy bài kiểm tra, lập danh sách thay đổi, anh duyệt danh sách đó ở cổng Lát A.
- Thưởng đơn hàng ghi cứng trong `buyers.yaml` và phải ≥ 1,5 lần chi phí. Chi phí giảm nên các đơn vẫn đạt. Không sửa đơn.

### 5.8 Kiểm thử Lát A

- Hàm chung: bảng ca cho từng loại luật, từng cách ghép ở 5.3, và "không bao giờ ít hơn hiện nay": với mỗi mỏ và mỗi loài trong 46 loài được phép vào mỏ đó, kết quả với phương án đầu và chưa có thiết bị ≥ kết quả hiện nay (riêng Mỏ sắt so tổng số quặng). Loài bị `gate` chặn không nằm trong phép so.
- API trên DB thật: gửi với từng phương án; thiếu `optionId`; phương án lạ; quái bị chặn không mất Xu, không mất quái; có và không có thiết bị; phí của phương án; hai yêu cầu cùng lúc; nhận hai lần.
- Đường người mới: tài khoản mới làm được hai nhiệm vụ khai thác và tinh luyện sắt.
- Nội dung: các kiểm tra ở 5.5, và giá sàn không vượt chi phí.
- Trình duyệt: một vòng đầy đủ ở một mỏ `choice` và ở Miệng núi lửa (quái bị chặn rồi quái được nhận).

## 6. Lát B: đảo khai thác 3D

### 6.1 Người chơi thấy

1. Bấm **Bến khai thác** trên đảo chính. Một chiếc thuyền rời bến, màn hình mờ dần, rồi hiện đảo khai thác. Cả đoạn chuyển dài tối đa 2 giây và bấm để bỏ qua được. Khi hệ điều hành bật "giảm chuyển động" thì chỉ mờ dần.
2. Đảo khai thác dùng cùng cách điều khiển camera với đảo chính (kéo, xoay, phóng).
3. Mỗi mỏ có một tấm biển: tên mỏ và trạng thái.
   - Chưa có giấy phép: mỏ phủ sương mù, biển ghi giá giấy phép.
   - Mở: biển ghi tên.
   - Có chuyến đang chạy: con quái được gửi đứng làm việc tại mỏ, biển có đồng hồ đếm ngược.
   - Chuyến xong: đống thùng hàng hiện cạnh mỏ, biển ghi "Nhận".
4. Bấm một mỏ thì mở **thẻ mỏ**: khối dùng lại từ Lát A (luật, phương án, khay quái, xem trước), cộng nút mua giấy phép hoặc nút Nhận. Thẻ theo quy ước hình thức của các phòng (kiểu 4).
5. Khung màn hình (thanh trên, nhiệm vụ, các nút phòng, danh sách chuyến) giữ nguyên đầy đủ trên cả hai đảo. Danh sách chuyến trong khung giữ nút "Nhận" như hiện nay: nhận hàng vẫn là 1 lần bấm từ bất kỳ đảo nào. Trên đảo khai thác, bấm vào dòng chuyến còn làm camera bay tới mỏ đó (quyết định của tôi sau builder check).
6. Nút **Về đảo** đưa người chơi về đảo chính, cùng kiểu chuyển cảnh.
7. Trên đảo chính, biển Bến khai thác có chấm báo khi có chuyến đã xong.
8. Tải lại trang khi đang ở đảo khai thác thì vẫn ở đảo khai thác (quyết định của tôi sau builder check).

Bảng danh sách cũ bị gỡ khi Lát B được duyệt.

### 6.2 Bố cục đảo

Đảo có độ cao (đảo chính thì phẳng). Bến thuyền ở bờ gần camera. Đất cao dần về phía sau.

```
                    (xa camera)
                 ▲  Miệng núi lửa        cao nhất
      Mỏ đồng ◖      ╲
                      ╲ dòng sông
 Tháp tách khí ▮       ╲      ◗ Mỏ sắt   tầng đá giữa
     Giếng khí ●        ≈ Sông đãi vàng
   Hồ muối ▦                  ░ Bãi cát  bờ thấp
                 ═╦═ Bến thuyền
                    (gần camera)
```

- Dòng sông chảy từ chân núi lửa xuống biển, qua chỗ đãi vàng. Nó là nước chảy duy nhất trên đảo.
- Hồ muối và Bãi cát nằm ở bờ thấp hai bên bến: hai mỏ không phí mà người mới dùng đầu tiên ở gần nhất.
- Bốn mỏ cần giấy phép nằm xa hơn và cao hơn.
- Vị trí, bán kính và độ cao chính xác nằm trong một tệp bố cục riêng của đảo khai thác. Builder chọn số, miễn giữ quan hệ trên và các mỏ không chồng nhau.

### 6.3 Tám mỏ: hình riêng và chỗ luật hiện ra

| Mỏ | Dấu hiệu nhận ra (hình bóng) | Màu chính | Chuyển động | Luật hiện trong cảnh |
|---|---|---|---|---|
| Bãi cát | cồn cát thấp, máy cào, đống cát trắng | trắng kem | băng tải cát | không |
| Hồ muối | lưới ô phơi vuông, đống muối hình nón | trắng, hồng nhạt | bơm gió quay chậm | chuyến dài: các ô phơi cạn nước, lộ muối |
| Mỏ sắt | hố lộ thiên bậc thang | đỏ gỉ, đen | xe goòng trên ray | hai vỉa rõ: vách đỏ và vách đen; quái đứng ở vỉa đã chọn |
| Mỏ đồng | hai cửa hầm vào vách đá, một cao một thấp | đá sẫm, vân xanh lục | đèn lồng lắc trong hầm | quái đứng ở cửa hầm đã chọn; hầm sâu sáng đèn khi có chuyến |
| Tháp tách khí | cột cao nhất trong các công trình, ống xoắn | đồng thau, trắng | hơi lạnh rơi xuống | có Phòng lạnh: ống phủ sương giá; chưa có: ống trơn |
| Giếng khí tự nhiên | đầu giếng thấp có van, bóng bay buộc dây | xanh thép | bóng bay đung đưa | có Buồng áp suất: thêm dãy bình nén |
| Sông đãi vàng | máng đãi gỗ bắc qua dòng nước | xanh nước, vàng đất | nước chảy qua máng | không (nhãn +50% nằm ở thẻ) |
| Miệng núi lửa | nón núi, vành lưu huỳnh vàng quanh miệng | vàng, cam | hơi nóng bốc lên, ánh cam | không (quái bị chặn nằm ở thẻ) |

8 hình bóng khác loại nhau: phẳng, lưới, hố, hầm, cột, giếng có bóng bay, dòng nước, nón núi. Đây là thứ giữ cho mỏ nhận ra được từ góc toàn đảo.

Mỗi mỏ có một **sân làm việc**: mặt phẳng nhỏ, không vật cản cao hơn 0,1 trong vùng quái đứng, hướng về phía camera mặc định. Quái được gửi đứng ở đó với đúng model và hiệu ứng của nó trên đảo chính. Mỏ `choice` có hai sân, mỗi phương án một sân.

Máy chủ cho phép cả 2 ô chuyến cùng tới một mỏ và cùng một phương án. Vì vậy mỗi sân đủ chỗ cho 2 quái đứng cạnh nhau. Khi một mỏ có 2 chuyến, biển ưu tiên hiện "Nhận" nếu có chuyến đã xong; nếu không thì hiện đồng hồ của chuyến về sớm hơn (quyết định của tôi sau builder check).

### 6.4 Kỹ thuật cảnh

- Đảo khai thác là một cảnh riêng theo đúng quy tắc mục 6.7 của bản thiết kế đảo C: tệp bố cục riêng, nền riêng, mỗi mỏ một mô-đun, dùng lại thư viện vật liệu, cây cỏ rải, ánh sáng, thang chất lượng 5 mức, điều khiển camera và cách tải theo thứ tự của đảo chính.
- Việc phải làm trước khi dùng lại được: bộ dựng cảnh của đảo chính đang đọc bố cục đảo chính như một hằng số cố định ở 4 chỗ (giới hạn camera, tâm ánh sáng, đặt mô-đun, đặt quái). 4 chỗ đó phải được sửa để nhận một bố cục truyền vào. Đây là sửa code đang chạy của đảo chính, và `hud-menu` cũng đụng vào vùng đó. Nó là việc đầu tiên của bước 1 ở 6.6, và bộ kiểm thử của đảo chính phải đạt nguyên vẹn sau khi sửa.
- Mỗi lúc chỉ một đảo được dựng. Khi ra khơi, cảnh đảo chính được gỡ; khi về thì dựng lại. Thư viện vật liệu được giữ giữa hai cảnh.
- Tệp dưới `apps/web/public/assets/mining/`: nền, 8 mô-đun mỏ, 1 mô-đun bến thuyền, bảng kê. Nguồn là kịch bản Blender dưới `art/blender/`.
- Nền có độ cao: máy sinh nền của đảo chính chỉ làm đất phẳng, nên đảo khai thác cần một máy sinh nền có bản đồ độ cao (núi, tầng đá, lòng sông). Sinh từ tệp bố cục, không có chi tiết đặt tay.
- Vật liệu mới: tối đa 4 loại thêm vào 10 loại hiện có (dự kiến: cát trắng, vỏ muối, đá bazan sẫm, lưu huỳnh). Đá đỏ của Mỏ sắt và vân xanh của Mỏ đồng dùng lại loại "rock" với màu đỉnh, không thêm loại. Ảnh tạm do kịch bản sinh; ảnh thật xin qua `docs/art-requests.md` sau.
- Nước sông, sương mù che mỏ khóa, hơi lạnh, hơi nóng và ánh cam là vật liệu viết bằng code hoặc các tấm phát sáng cộng màu như đèn lồng của đảo chính. Không có lớp hậu kỳ toàn màn hình.
- Quái làm việc dùng lại bộ dựng quái và lô hiệu ứng của đảo chính (tối đa 2 con cùng lúc).

### 6.5 Ngân sách (khởi điểm, đo lại ở bước 1)

| Hạng mục | Giới hạn |
|---|---|
| Mỗi mô-đun mỏ | ≤ 20.000 tam giác, ≤ 500 KB, ≤ 6 lệnh vẽ |
| Nền có độ cao | ≤ 40.000 tam giác, ≤ 1,5 MB |
| Cả đảo, tam giác được vẽ ở mức chất lượng cao nhất | ≤ 300.000 |
| Lệnh vẽ của đảo (không tính quái) | ≤ 120 |
| Tải thêm khi ra khơi lần đầu | ≤ 8 MB |
| Tải đầu của đảo chính | không tăng |
| Tốc độ khung trên máy tính có GPU | ≥ 55 khung/giây trung bình |

**Số đo ngày 2026-12-04 (bước 2 của 6.6).**

- Mỏ sắt mẫu, tệp đã nén: 9.444 tam giác, 5 lệnh vẽ, 123.344 byte. Nằm trong giới hạn mô-đun mỏ.
- Nền có độ cao, đo bằng `art/blender/mining/terrain_probe.py` (lưới đều trên cả đảo, độ cao thử cho từng mỏ, chưa đưa tệp nào vào game):

| Bước lưới | Tam giác | Byte chưa nén | Sai số độ cao lớn nhất so với lưới 0,25 |
|---|---|---|---|
| 1,0 | 4.528 | 390.528 | 0,505 |
| 0,75 | 8.040 | 692.568 | 0,333 |
| 0,5 | 18.088 | 1.556.696 | 0,208 |

- Kết luận: giới hạn 40.000 tam giác đủ cho lưới đều bước khoảng 0,34. Tệp Mỏ sắt nén được 3,1 lần (377.776 xuống 123.344 byte); nếu nền nén cùng tỉ lệ thì bước 0,5 còn khoảng 0,5 MB, dưới giới hạn 1,5 MB. Tỉ lệ nén của nền chưa được đo.
- Chưa biết: sai số 0,208 ở bước 0,5 nằm ở đâu trên đảo. Bên trong bán kính mỏ nền phẳng tuyệt đối, nên sai số nằm ngoài chỗ quái đứng.
- Mỗi tệp mỏ khai báo một điểm đặt thùng hàng của chuyến đã xong. Bước đóng gói từ chối tệp nếu mô hình cao hơn 0,1 trong ô 1,5 x 0,9 quanh điểm đó. Mỏ sắt: (0; 4,2) trong hệ tọa độ của mỏ.
- Bước 2: đảo khai thác luôn dùng bộ ảnh vật liệu đầy đủ (ảnh 1024 và ảnh pháp tuyến). Thang chất lượng 5 mức của 6.4 chưa gắn vào đảo này.
- Bước 2 đặt Mỏ sắt trên nền tạm phẳng, không phải trên mảnh nền có độ cao như câu ở 6.6. Nền có độ cao thuộc bước 3.

Số tham chiếu: đảo chính, bản diễn tập, vẽ 354.902 tam giác đảo và 46 quái. Đảo khai thác có 9 mô-đun thay vì 13 và tối đa 2 quái, nên nhẹ hơn.

### 6.6 Thứ tự làm (mỗi bước kết thúc bằng thứ anh xem được)

1. **Khung chơi được:** chuyển cảnh bằng thuyền, tệp bố cục, nền tạm phẳng, 8 mỏ là khối tạm có biển, thẻ mỏ, quái đứng làm việc, nút Về đảo. Sau công tắc URL. Chơi được trọn vòng trên đảo tạm.
2. **Một mỏ mẫu trong game:** Mỏ sắt dựng đầy đủ (hai vỉa, xe goòng), đặt trên một mảnh nền có độ cao. Anh duyệt hình trong game, không phải trong ảnh Blender. Mỏ sắt được chọn vì luật của nó hiện rõ nhất trong cảnh.
3. **Nền thật:** độ cao, bờ, sông, bến thuyền, cây cỏ rải.
4. **7 mỏ còn lại**, hai đợt: (Bãi cát, Hồ muối, Mỏ đồng, Sông đãi vàng) rồi (Tháp tách khí, Giếng khí, Miệng núi lửa).
5. **Duyệt toàn đảo**, bật mặc định, gỡ bảng danh sách cũ.

Trong lúc xây, người chơi vẫn dùng bảng danh sách (đã có luật từ Lát A). Đảo khai thác chỉ hiện với công tắc URL cho tới bước 5.

### 6.8 Ngoại cảnh nối các khu (bổ sung 2026-12-06)

Phản hồi của anh sau khi xem Mỏ sắt trong game: "nó chưa tự nhiên lắm và có vẻ đảo hơi nhỏ, ngoài ra tôi muốn tập trung ngoại cảnh hơn nữa dù các khu khác nhau nhưng cũng mix nhau tự nhiên nhờ phần ngoại cảnh". Hình Mỏ sắt chưa được duyệt. Cổng trước 7 mỏ còn lại vẫn đóng.

Yêu cầu của anh:

- Đảo trông tự nhiên.
- Đảo rộng hơn.
- Ngoại cảnh là thứ nối các khu: mỗi khu khác nhau, nhưng chuyển sang nhau tự nhiên.

Quyết định của builder (không phải của anh, đổi được):

- **Kích thước là một con số.** Tệp bố cục có `scale`. Bán kính đảo, bến thuyền và vị trí các mỏ nhân với số đó; bán kính mỏ và bãi đứng giữ nguyên. Giá trị đầu: 1,5 (đảo 45 x 36, trước là 30 x 24). Đổi số này chỉ tốn một lần dựng lại nền.
- **Mỏ không nhỏ đi trên màn hình.** Khung nhìn đầu chỉ lấy phần đảo gần bến; mỏ ở khung nhìn đầu phải rộng ít nhất bằng trước (mốc: Mỏ sắt rộng 205 điểm ảnh trên màn 1600). Thu nhỏ hết cỡ thì thấy cả đảo.
- **Một nền liền, không còn đĩa tròn.** Nền là một lưới độ cao phủ cả đảo. Ba loại mặt đất có sẵn (cỏ, đá, cát) được trộn theo trọng số ở từng đỉnh, nên ranh giới giữa hai loại là một dải chuyển, không phải một đường. Mỗi mỏ nhuộm màu đất của nó ra nền xung quanh, mép loang không đều. Đĩa nền của khối tạm và đĩa bụi quặng của Mỏ sắt bị bỏ.
- **Độ cao.** Bờ gần bến thấp, đất cao dần về phía sau, sau cùng là vách. Mỗi mỏ là một khoảng phẳng. Mỏ có phần núi (Mỏ sắt) được nền nâng lên ở phía sau, để trông như khoét vào sườn đồi.
- **Bờ.** Đường bờ không đều. Bãi cát ở bờ thấp, đá ở bờ cao.
- **Thứ nối các khu.** Đường mòn từ bến tới từng mỏ, dòng sông của 6.2, và cây cỏ đá rải với mật độ theo loại đất, nên rừng thưa dần khi sang vùng đá hay cát.
- **Thứ tự.** (a) bố cục mới và độ cao; (b) nền trong game với Mỏ sắt đặt vào sườn đồi, chụp ảnh gửi anh; (c) sông, đường mòn, đá bờ, bến thuyền; (d) cây cỏ rải. Tới (b) là có thứ để anh xem; (c) và (d) làm tiếp, không chờ.
- **Đã làm khác kế hoạch:** bờ không có dãy khối đá xếp như đảo chính; vách sau là sườn đá liền, đá tảng do phần rải cây đá đặt. Camera nhìn vào mặt đất tại chỗ nó đang nhìn (lưới độ cao thưa, bước 2, nằm trong bảng kê), nên phóng gần ở vùng cao không chui vào đất.
- **Chưa làm ở lát này:** thang chất lượng 5 mức trên đảo mỏ (vẫn một mức cố định), 7 mô hình mỏ còn lại.

### 6.9 Độ nét và chi tiết (bổ sung 2026-12-09)

Phản hồi của anh sau khi xem cảnh quan: "khá ok nhma chưa đc nét và chi tiết lắm". Kích thước 1,5 và hướng cảnh quan được giữ. Hình Mỏ sắt chưa được duyệt riêng; cổng trước 7 mỏ còn lại vẫn đóng cho tới khi anh xem mức chi tiết mới.

Đo được trước khi sửa (cùng một màn hình mật độ 2, khung 960 x 540): đảo chính vẽ 1.680 điểm ảnh ngang (tỉ lệ 1,75), đảo mỏ vẽ 960 (tỉ lệ khóa ở 1) rồi bị phóng to. Đảo chính có đường lát đá, đèn, thùng, hàng rào; đảo mỏ chỉ có nền, cây và đá.

Quyết định của builder (đổi được):

- **Thang chất lượng của đảo chính chạy trên đảo mỏ** (món nợ của 6.4). Cùng một bộ đo, cùng mức lưu trên máy. Mức quyết định: tỉ lệ điểm ảnh (trần 1,0 tới 1,75), kích thước bản đồ bóng, phần cây cỏ được vẽ. Bộ ảnh vật liệu trên đảo mỏ vẫn luôn là bộ đầy đủ (quyết định của lát Mỏ sắt).
- **Bóng.** Hộp bóng của đảo mỏ rộng gấp 1,5 hộp đảo chính, nên bản đồ bóng lấy gấp đôi kích thước của mức (tối đa 4096 và không quá giới hạn của GPU).
- **Nền nổi khối.** Shader nền đọc thêm ảnh pháp tuyến của ba loại đất. Mép giữa hai loại đất theo vân của chính ảnh đất (height blending), không còn là dải mờ đều. Thêm biến thiên sáng tối ở tỉ lệ lớn.
- **Màu.** Cỏ, cát và đường mòn đậm hơn; hiện nhạt hơn đảo chính.
- **Vật trang trí cảnh quan**, dùng lại bộ dựng của đảo chính: đá viền đường mòn, cột đèn dọc đường, biển chỉ đường ở ngã ba, lan can cầu, thùng và thuyền ở bến, khúc gỗ và gốc cây ở bìa rừng, lau sậy và đá ở bờ sông, cụm đá bờ biển. Không có hiệu ứng lấp lánh.
- **Ngân sách.** Thông nhẹ hơn (ít tầng lá) để trả cho vật trang trí và 7 mỏ sắp tới. Trần cả đảo vẫn 300.000 tam giác.
- **Mỏ sắt** nhận thêm vật nhỏ (đống quặng, đường ray, dụng cụ) nếu ảnh cận cảnh ở tỉ lệ mới vẫn thiếu.

**Bổ sung cùng ngày, sau khi chủ dự án xem:** "nhin ok roi ma may cay cau hoi gia" (nhìn ok rồi mà mấy cây cầu hơi giả). Người dựng đọc là: hình Mỏ sắt được duyệt, hai cây cầu phải làm lại. Cầu cũ là một tấm phẳng với bốn trụ góc và lan can không trụ giữa. Cầu mới: mặt cầu vồng nhẹ (0,26) bằng ván rời đặt trên hai dầm, trụ lan can cách nhau 1,2, lan can cao bằng hàng rào (0,34 và 0,62), cọc cắm xuống lòng sông dưới các trụ giữa, móng đá ở hai bờ. Kịch bản dựng tự báo số ván, trụ, cọc, móng, độ vồng, khe hở ở đầu cầu và khoảng cách tới mặt nước; nó từ chối đầu cầu hở quá 0,12.

### 6.10 Bảy mỏ còn lại (bổ sung 2026-12-09)

Cổng "mỏ mẫu" mở. Lời của anh ngày 2026-12-09, sau khi xem mức chi tiết mới: "nhin ok roi ma may cay cau hoi gia" (ở phiên làm cảnh quan) và "thiet ke luon cac mo trong phan khai thac luon di". Phần "hơi giả" thuộc cảnh quan và được sửa ở nhánh `mining-detail`. Bảy mỏ được dựng ở nhánh `mining-mines`, rẽ từ `mining-detail`.

Quyết định của builder (đổi được):

- **Chuyển động và trạng thái nằm trong bảng kê, không nằm trong code của từng mỏ.** Mỗi tệp mỏ khai báo: phần chuyển động (trượt qua lại, chạy vòng, quay, lắc), phần chỉ hiện theo trạng thái, điểm phát sáng, điểm bốc hơi. Game áp dụng chung cho mọi mỏ. Thêm một mỏ không cần thêm code web.
- **Ba trạng thái luật:** `lab` (người chơi có thiết bị mà luật của mỏ nêu), `trip` (mỏ có chuyến chưa nhận), `trip:<phương án>` (có chuyến chưa nhận với phương án đó). Hồ muối dùng `trip:long`, Mỏ đồng dùng `trip:deep`, Tháp tách khí và Giếng khí dùng `lab`.
- **Giới hạn lệnh vẽ mỗi mỏ: 10** (trước là 6). Mỗi phần chuyển động hay phần theo trạng thái là một lệnh vẽ riêng. Trần cả đảo vẫn là 120.
- **Không thêm loại vật liệu.** Cát trắng, vỏ muối, bazan và lưu huỳnh là màu nhuộm trên các loại có sẵn. Thư viện vật liệu của đảo chính không đổi.
- **Mỏ dựa vào địa hình tự dựng phần đất của mình trong bán kính mỏ** (vách đá của Mỏ đồng, nón của Miệng núi lửa, máng dẫn nước của Sông đãi vàng). Tệp nền đang do nhánh `mining-detail` sửa; yêu cầu đổi nền được ghi lại để làm sau.
- **Hơi lạnh và hơi nóng** là một hiệu ứng viết bằng code (các tấm mờ hướng về camera), không phải hình khối trong tệp.
- **Thứ tự:** Hồ muối trước (mỏ này dùng nhiều phần của quy ước nhất), rồi Bãi cát, Mỏ đồng, Sông đãi vàng; đợt hai: Tháp tách khí, Giếng khí, Miệng núi lửa.

Kế hoạch: `docs/superpowers/plans/2026-12-09-mining-seven-mines.md`.

Trên preview Windows ngày 2026-12-11, cả tám mô hình đã tải, các mỏ đều mở và sân trống. Ở góc nhìn đầu đảo, mức chất lượng 4, WebGL ghi nhận 254.836 tam giác và 108 lệnh vẽ trong một khung hình. Với tài khoản mới ở bài kiểm thử Chromium (800 × 450 pixel CSS, DPR 2), cùng mức chất lượng 4, phép đo là 248.122 tam giác và 101 lệnh vẽ. Tổng theo manifest là 73 lệnh vẽ cho mô hình mỏ, nền và scatter. Các tệp mỏ, nền và scatter chiếm 2.094.992 byte.

### 6.7 Kiểm thử Lát B

- Đơn vị: tệp bố cục (mỏ không chồng nhau, sân làm việc nằm trong mỏ), bảng kê và ngân sách, sân làm việc phẳng (kiểm tra từ tệp xuất), trạng thái biển theo dữ liệu chuyến, chọn sân theo phương án.
- Trình duyệt: ra khơi, mở thẻ, gửi quái, thấy quái tại mỏ, chờ xong (thời gian rút ngắn như các bài hiện có), Nhận, về đảo; mỏ khóa có sương và mua giấy phép thì sương tan; tải lại trang khi đang ở đảo khai thác; "giảm chuyển động".
- Tải: tải đảo chính không yêu cầu tệp nào dưới `assets/mining/`.
- Cả bộ kiểm thử hiện có vẫn đạt.

## 7. Rủi ro

- **Dùng lại bộ dựng cảnh đòi sửa đảo chính.** Xem 6.4. Sửa sai thì hỏng màn hình người chơi dùng nhiều nhất. Chặn bằng cách làm việc này riêng một bước, không đổi hành vi, với bộ kiểm thử đảo chính làm lưới an toàn.
- **Nền có độ cao là thứ mới.** Đảo chính phẳng nên camera, bóng đổ và cách đặt biển đều giả định đất phẳng. Bước 2 đặt mỏ mẫu trên nền dốc để lộ vấn đề sớm.
- **Hai cảnh đổi qua lại có thể rò bộ nhớ GPU.** Kiểm thử đổi cảnh 10 lần và so số hình khối, ảnh còn giữ.
- **Hai hòn đảo dở dang cùng lúc.** Đảo chính mới có 2 trên 13 khu thật. Lát B thêm 9 mô-đun nữa vào hàng chờ dựng hình. Anh quyết định thứ tự ưu tiên ở cổng Lát A.
- **Cân bằng.** Chuyến dài ở Hồ muối và Mỏ đồng cho nhiều hàng hơn mỗi lần bấm. Thu nhập từ cát vốn đã bị nghi là nhanh (144 Xu mỗi giờ). Cổng Lát A là chỗ chỉnh số.
- **Ảnh vật liệu tạm** giới hạn chất lượng hình cho tới khi có ảnh thật.

## 8. Để builder tự quyết

- Tên tệp, tên hàm, cách chia mô-đun code.
- Số chính xác trong tệp bố cục của đảo khai thác, trong các quan hệ ở 6.2.
- Hình dạng chi tiết của từng mỏ, trong bảng 6.3 và ngân sách 6.5.
- Kích thước tấm phát sáng, mật độ cây cỏ, độ dài đoạn chuyển cảnh trong giới hạn 2 giây.
- Tên công tắc URL.
- Cách vẽ thuyền (model nhỏ hay hình phẳng), miễn nó cùng phong cách C.

## 9. Phụ thuộc vào nhánh `hud-menu`

`hud-menu` sửa khung màn hình game và cách mở các phòng (nút lệnh), và đổi cả các bài kiểm thử trình duyệt mở phòng.

- Lát A đụng ít vào phần đó. Nó rẽ nhánh từ `main`. Nếu `hud-menu` được ghép trước khi Lát A xong, Lát A rebase rồi mới chạy cổng kiểm thử.
- Lát B thêm nút Về đảo và hai ô chuyến vào khung màn hình. Nó chỉ bắt đầu sau khi anh quyết định số phận của `hud-menu` (ghép hay bỏ), để không dựng trên khung sắp bị thay.

## 10. Quyết định do tôi lấy (không phải anh)

- Cách dựng hệ luật số 2 (anh nói "cách nào ok").
- Toàn bộ bảng luật 5.2: loại luật, con số và câu chữ của từng mỏ. Anh chưa sửa dòng nào, nhưng cũng chưa duyệt từng dòng.
- Luật "chỉ nhận" ở Miệng núi lửa là ngoại lệ của quy tắc "người chơi cũ không thiệt" (14 loài khí và lỏng không vào được nữa).
- Nút "Nhận" trong khung màn hình giữ nguyên trên cả hai đảo; khung màn hình đầy đủ trên đảo khai thác.
- Mỗi sân làm việc chứa 2 quái; biển ưu tiên "Nhận", rồi tới đồng hồ ngắn nhất.
- Tải lại trang thì ở lại đảo đang đứng.
- Thưởng +50% theo nhóm giữ ở cả 8 mỏ; không cộng dồn với luật `sender`.
- Thiếu `optionId` thì dùng phương án đầu.
- Một đảo chứa 8 mỏ, không phải quần đảo. Bỏ Batch 2 của `docs/art-requests.md`.
- Lát A trước Lát B.
- Bố cục 6.2 và bảng hình 6.3.
- Mỗi lúc chỉ dựng một đảo; tệp đảo khai thác tải khi ra khơi lần đầu.
- Mỏ mẫu là Mỏ sắt.
- Không thêm nhiệm vụ, không thêm âm thanh.

## 11. Cổng duyệt của anh

| Cổng | Khi nào | Anh duyệt gì |
|---|---|---|
| Bản thiết kế này | trước khi lập kế hoạch | cả tài liệu, nhất là bảng luật 5.2 và mục 10 |
| Nội dung Lát A | trước khi code Lát A | từng câu luật và câu lý do ở 5.2 |
| Sau Lát A | chơi thử trên link Tailscale | con số, danh sách giá sàn bị hạ, ghép vào `main`, thứ tự ưu tiên giữa đảo chính và đảo khai thác |
| Mỏ mẫu (Lát B bước 2) | khi Mỏ sắt hiện trong game | hình và phong cách, trước khi dựng 7 mỏ còn lại |
| Sau Lát B | chơi thử toàn đảo | bật mặc định, gỡ bảng cũ, ghép vào `main` |
