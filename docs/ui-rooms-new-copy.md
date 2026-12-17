# UI rooms: new player-facing strings

Every string a room shows that the game did not show before. Existing copy stays word for word and is not listed.

| Room | String | Where shown |
|---|---|---|
| Chợ | (none) | The room reuses existing copy only. The stall names now also appear on a small holo name plate over each display bay; they are the existing names. |
| Xưởng chế tạo | `1/2` (have/need of one ingredient: count the player has, slash, count the recipe needs) | Under each ingredient's monster picture on a recipe card; read aloud as "Al 1/2". Numbers only, no new words. A short ingredient adds a "!" mark. |
| Xưởng chế tạo | `01`, `02` (bay number) | Small, in the corner of each fabricator bay; decorative, hidden from assistive tech. An idle bay shows no text. |
| Phòng thí nghiệm | (none) | The room reuses existing copy only: item names, "Mở …", "Đã có", "Mua (N Xu)", "Chưa dùng được", the loading and failed lines and the buy errors. Machine blueprints, status lights and catalyst samples are pictures without text, hidden from assistive tech. |
| Phòng lai tạo | (none) | The room reuses existing copy only: the pod letters "A" and "B" (the old slots showed them; they now also sit on a filled pod's tank and, hidden from assistive tech, on the picked tray card), "Chọn quái bên dưới", "(không bắt buộc)", "Quái của bạn (N)", the condition labels and values with "🔒" and "Cần …", "Chi phí: N Xu", "Thiếu N Xu", "Bắt đầu", the session line, "mm:ss" / "Xong", "Thu hoạch" and the result badges. The "+" between the pods is now inside the output port. Instrument pictures, status lights and the conduit are pictures without text, hidden from assistive tech. |
| Codex, Bảng tuần hoàn, chi tiết quái | (none) | The rooms reuse existing copy only: "Codex", "Bảng tuần hoàn", "Tất cả", "Nguyên tố", "Hợp chất", the chemical names and formulas, "×N", "???", the element symbols of an unknown compound, "chưa lai tạo", "Khám phá bởi …", "Xem", the cell symbols and counts, and the detail's name, formula line, blurb, "Độ hiếm: …" and discoverer line. The block colours of the periodic table have no legend (no new words); the dashed ring before "chưa lai tạo", the silhouettes and the lock badges are marks without text, hidden from assistive tech. |
| HUD trên đảo (thẻ người chơi, nút lệnh và quạt, máy chiết, nhiệm vụ, danh sách đang chạy) | (none) | Since the menu redesign the HUD shows no game name and no top bar. It reuses existing copy only: the player name, "N Xu", the 7 room labels, "Nguyên tố" and the element options, "Nhận" / "Chờ Ns" / "Đã đủ 12", the extractor errors, "Nhiệm vụ", "N/M", the quest titles, hints and "Hoàn thành: …", "Bạn đã xong mọi nhiệm vụ!", the session, job and trip lines, "Xong", "Thu hoạch", "Nhận", "Nhận về: …", "Khám phá mới: …" and their errors. The initials on the emblem (letters of the player name), the pips (digits only, also in each button's accessible description), the icons, the chevrons, the clocks and the status lights are not new words. |

## Game-style menu: command fan, settings, title screen

The owner approved this list. Every other string on these screens is existing copy.

| String | Where shown |
|---|---|
| `Mở menu` | Accessible name of the round command button, bottom right of the island, while the fan is closed. Not drawn (the button shows a flask). |
| `Đóng menu` | Accessible name of the same button while the fan is open. Not drawn (the button shows an X). |
| `Cài đặt` | The last button of the fan (label plate beside it), and the title of the settings panel. |
| `Âm lượng` | Section heading in the settings panel, above the three volume sliders. |
| `Tổng` | Label of the master volume slider (settings panel). |
| `Nhạc` | Label of the music volume slider (settings panel). |
| `Hiệu ứng` | Label of the effects volume slider (settings panel; it sets the sound effects and the island's ambience together). |
| `Chất lượng hình ảnh` | Section heading (the group's name) of the graphics quality control in the settings panel. |
| `Tự động` | First option of the quality control: the automatic quality. |
| `Tối thiểu` | Quality option, level 0. Also the level name in "Đang dùng: …". |
| `Thấp` | Quality option, level 1. Also the level name in "Đang dùng: …". |
| `Vừa` | Quality option, level 2. Also the level name in "Đang dùng: …". |
| `Cao` | Quality option, level 3. Also the level name in "Đang dùng: …". |
| `Rất cao` | Quality option, level 4. Also the level name in "Đang dùng: …". |
| `Đang dùng: <tên mức>` | Muted line under the quality control: the level the island is really drawn at (one of the five level names above). Hidden on the classic island. |
| `Đóng` (existing) | Close button of the settings panel. |
| `Đăng xuất` (existing) | Full-width quiet button at the foot of the settings panel; it moved there from the old top bar. |
| `CHEMIMON` (existing) | The wordmark on the title screen (log in, register). It is no longer shown in the island HUD. |

The settings panel also shows the slider values as `N%` (digits and a percent sign, no words).
| Đảo khai thác: thẻ mèo | `Mèo Kĩ Sư`, `Mèo Siêu Trộm` (names, from the owner) | The card's title. The card opens on a click on a cat of the mining island. |
| Đảo khai thác: thẻ mèo | `Loại mèo`, `Chức năng` (labels), `Độ hiếm: ` (read aloud only, before the rarity) | The left side of a cat's card. |
| Đảo khai thác: thẻ mèo | `Thợ máy` · `Sửa máy ở mỏ, để chuyến khai thác xong sớm hơn.` (Mèo Kĩ Sư); `Săn kho báu` · `Lẻn vào hầm sâu, đôi khi mang về thêm một thùng quặng.` (Mèo Siêu Trộm) | Type and function of each cat. WAITING FOR THE OWNER: written by the assistant as placeholders; the cats do not change a trip yet, so no number is shown. |
| Đảo khai thác: thẻ mèo | `Thường`, `Khá hiếm`, `Hiếm`, `Sử thi`, `Huyền thoại`, `Thần thoại` (the six rarities of the game's own scale; Mèo Kĩ Sư is `Hiếm`, Mèo Siêu Trộm is `Sử thi`) | The rarity tag at the top of the left side. WAITING FOR THE OWNER: the names and which cat has which rarity are the assistant's placeholders. |
| Đảo khai thác: thẻ mèo | `Mèo Quý Ông` · `Nhà ảo thuật` · `Rút một lá bài trước mỗi chuyến đi, đôi khi đổi vận cho cả đoàn.` · `Huyền thoại` (the third cat, from the owner's second model) | Name, type, function and rarity of the third cat. WAITING FOR THE OWNER: every one of the four is the assistant's placeholder; the owner has not named this cat or said what it does. |
| Đảo khai thác: thẻ mèo | `Mèo Thợ Mỏ` · `Thợ mỏ` · `Đào quặng cùng đoàn, để mỗi chuyến mang về nhiều hơn.` · `Khá hiếm` (the miner cat, from the owner's model, 2026-12-13) | A card as above. Placeholder text written by the assistant: WAITING FOR THE OWNER. The cat does nothing to an expedition yet. |
| Thẻ mèo (chưa mở được trong trò chơi) | `Mèo Thương Lái` · `Chủ quầy` · `Trông quầy ở Chợ và mặc cả giúp bạn.` · `Hiếm`; `Mèo Hóa Học` · `Nhà hóa học` · `Đứng máy ở Buồng nguyên tử và ghi lại từng lượt thử.` · `Sử thi` (the two room cats, from the owner's models, 2026-12-13) | Card texts held in the card table only: the merchant in Chợ is decorative and opens no card, the chemist has no place yet. Placeholder text written by the assistant: WAITING FOR THE OWNER. |
| Đồi Mây: thẻ mèo | `Mèo Phi Công` · `Phi công` · `Lượn quanh Đồi Mây và báo hướng gió cho bạn.` · `Hiếm` (the flying cat, from the owner's model, 2026-12-16) | Opens on a click on the cat in the clouds. Placeholder text written by the assistant: WAITING FOR THE OWNER. The cat does not tell the wind's direction yet. |
