# Kế hoạch: thể thức chia đội Đơn / Đôi / Đội + thể thức Ngẫu nhiên (tất cả 8 người)

- Ngày: 2026-12-02
- Nhánh: `docs/team-format-plan`
- Trạng thái: **ĐÃ TRIỂN KHAI + KIỂM CHỨNG** (kết quả mục 9)
- Phạm vi: thay khối "Thể thức chia đội (N đội)" ở Lobby bằng 3 cách chia **8 người**: Đơn (8 đội × 1), Đôi (4 đội × 2), Đội (2 đội × 4) + lựa chọn **Ngẫu nhiên**; khi Ngẫu nhiên thì cố định chia tự động + captain ngẫu nhiên và ẩn các khối Ban/Pick; Đôi/Đội vẫn cho chọn `CAPTAIN_DRAFT`; kết quả hiển thị được tới 8 đội.

---

## 0. Hiện trạng (đã kiểm chứng bằng code)

| Ý | Hiện trạng | Bằng chứng |
| --- | --- | --- |
| Khối thể thức là 2/3/4 đội | `teamCount = max(2, numCaptains)`, nút "2/3/4 Đội", `applyTeamPreset` nới `maxPlayers` | `apps/web/src/components/lobby/LobbyConfigPanel.tsx:276,376-378,470-492` |
| Top N gắn số đội | `draftSizeOptions` chỉ size chia hết `teamCount`, `>= teamCount*2` | `LobbyConfigPanel.tsx:384-390` |
| Hai kiểu chia đội | `CAPTAIN_DRAFT` / `AUTO_TIER` | `packages/shared/src/types.ts:15-16` |
| AUTO_TIER chốt trận ngay | `completeSpin` → `autoAssignTeamsAndFinish` → chia đội, FINISHED, bỏ Captain/Draft | `apps/server/src/services/roomService.ts:785-810` |
| Chia tự động T1/T2 đều | `buildBalancedTeamSlots`: tách Tier, xáo từng tier, rải vào đội ít người nhất; captain = điểm thấp nhất mỗi đội | `apps/server/src/services/room/autoTeams.ts:15-58,60-100` |
| Engine đã hỗ trợ N đội tới 10 | `numCaptains` 1..10; palette 10 màu | `types.ts:88`; `draftEngine.ts:155-166` |
| Callback lịch sử/ranking hỗ trợ N đội | ranking `teamResults`…; nhưng Summary/history đang bố cục 2–4 thẻ | `SummaryView.tsx:311`; `HistoryView.tsx:195-199` |
| Preset lưu toàn bộ RoomConfig | rev 3 — cần thêm key mới vào whitelist + form admin | `docs/room-poster-presets-plan.md` mục 10 |

---

## 1. Mô hình mới

### 1.1 Bốn lựa chọn thể thức — cả 3 đều đúng **8 người**

| Thể thức | Chia đội | Đội | Captain | Tên đội | Ban/Pick |
| --- | --- | --- | --- | --- | --- |
| Đơn | 8 đội × 1 người | 8 | 8 người chơi chính là captain | ẩn (tên theo màu) | **ẩn toàn bộ** |
| Đôi | 4 đội × 2 người | 4 | chọn được: host chỉ định / ngẫu nhiên | hiện (đặt tên tối đa 4 đội) | hiện (CAPTAIN_DRAFT khả dụng) |
| Đội | 2 đội × 4 người | 2 | như hiện tại | hiện (2 tên) | hiện (chuẩn cũ) |
| Ngẫu nhiên | ngẫu nhiên 1/2/4 người mỗi đội | 8/4/2 | cố định ngẫu nhiên | ẩn | **ẩn** (cố định tự động) |

- **Top N cố định = 8** cho mọi thể thức (bỏ select Top N; hiển thị 8 người).
- Host vẫn có thể chọn tập người tham gia quay, nhưng nút "Bắt đầu Quay Danh Sách" chỉ bật khi đủ **8 người hợp lệ**; thiếu người → khóa kèm hint "Cần đủ 8 người".
- Khi Ngẫu nhiên: `Cách chia đội = Tự động chia đội` và `Hình thức chọn Captains = Ngẫu nhiên` cố định (hiển thị khóa), ẩn 4 khối: **Cách Ban/Pick, Cấu hình Tên 2 Đội, Đội trưởng nào được quyền Pick trước, Quy tắc Snake Draft**.
- Đơn: ẩn thêm 3 khối draft còn lại; tên đội cũng ẩn (D4).

### 1.2 Quy tắc chia đội

- **Đôi/Đội + Tự động**: dùng nguyên `buildBalancedTeamSlots(participants, numTeams)` (T1/T2 xáo đều, captain điểm thấp nhất), chốt trận ngay như AUTO_TIER hiện tại.
- **Đôi/Đội + CAPTAIN_DRAFT**: luồng hiện tại — bốc `numCaptains` (4 hoặc 2), Captain Pick trên DraftArena (đã hỗ trợ 3/4 đội; kiểm thêm 4 đội × 2 người), các pattern Snake áp theo N đội như cũ.
- **Đơn**: 8 đội 1 người; không có draft; sau quay chia ngay và FINISHED (mỗi người một đội, captain chính họ).
- **Ngẫu nhiên**: sau khi quay đủ 8 người, server chọn **ngẫu nhiên đều** một trong 3 cách chia (`8×1`, `4×2`, `2×4`) rồi chia T1/T2 tự động, FINISHED ngay. Ghi thể thức đã chọn vào room để Summary/lịch sử hiển thị đúng.

### 1.3 Dữ liệu

```ts
teamFormat?: 'SOLO' | 'DUO' | 'SQUAD' | 'RANDOM'; // RoomConfig
```

- Mapping: `SOLO → numCaptains=8, maxPlayers=8`; `DUO → 4, 8`; `SQUAD → 2, 8`; `RANDOM → numCaptains=2 mặc định, maxPlayers=8`, sau khi chốt thì server set `numCaptains` đúng cách chia và thay `teamFormat` bằng giá trị cụ thể? — KHÔNG: giữ `RANDOM` + thêm `resolvedTeamFormat?: 'SOLO'|'DUO'|'SQUAD'` để lịch sử biết kết quả random.
- Phòng cũ/preset cũ không có `teamFormat` → giữ hành vi cũ (suy từ `numCaptains/maxPlayers`), không đổi.
- `captainSelectionMethod`: Đơn/Ngẫu nhiên = RANDOM bắt buộc; Đôi/Đội theo host như hiện tại.
- `teamColors`: palette 10 màu đã đủ 8 đội; `teamNames` ẩn với SOLO/RANDOM.

---

## 2. UI Lobby

- Hàng "Thể thức chia đội": 4 nút — `Đơn · 8×1` / `Đôi · 4×2` / `Đội · 2×4` / `Ngẫu nhiên`; mô tả ngắn dưới mỗi nút.
- Bỏ select "Số người lấy vào vòng Draft (Top N)"; thay bằng dòng tĩnh "8 người tham gia" + đếm người hợp lệ hiện tại.
- Khi Đơn: ẩn Cách chia đội, chọn Captains, Ban/Pick, pick trước, snake, tên đội.
- Khi Ngẫu nhiên: hiện 2 khối Cách chia đội + Captains ở dạng khóa (disabled) giá trị cố định; ẩn 4 khối đã nêu.
- Khi Đôi/Đội: giữ nguyên các khối hiện có (host chọn được Auto/Captain, snake, tên đội ≤4).
- Nút quay: disabled + hint khi < 8 người hợp lệ; khối sticky cập nhật "Thể thức: … · 8 người · …".
- Phần "các nút 3/4 đội cũ" ẩn khỏi UI nhưng code giữ (xem 6).

---

## 3. Server / engine

| Việc | Điểm sửa |
| --- | --- |
| `teamFormat` + `resolvedTeamFormat` vào config/model/DTO fallback/preset whitelist | `types.ts`, `Room.model.ts`, `dtos/room.ts`, `roomPresetService.ts`, `AdminPresetsTab` |
| Chuẩn hóa patch: `teamFormat` ghi đè `numCaptains/maxPlayers/captainSelectionMethod/teamAssignmentMode`; SOLO/RANDOM ép RANDOM+auto; chặn patch lái quy tắc | `roomService.updateConfig`, `mergeConfig` |
| Đủ 8 người | `startSpin`: yêu cầu `eligibleCount === 8` (hoặc `>=8` rồi Top 8), lỗi thân thiện; `buildInitialConfig` maxPlayers=8 |
| Ngẫu nhiên: chọn 1 trong 3 cách chia sau khi có 8 người, set `resolvedTeamFormat` + `numCaptains`, rồi `autoAssignTeamsAndFinish` | helper `resolveRandomFormat()` + `roomService.completeSpin/startSpin` |
| Đơn: 8 đội, captain mỗi người; dùng lại `applyAutoAssignedTeams` với `numTeams=8` | `autoTeams.ts` (đã generic), không cần code mới |
| CAPTAIN_DRAFT 4 đội ×2 | kiểm `pickCaptainIds`/`assignCaptainTeams` + DraftArenaView 4 đội; bổ sung test nếu thiếu |
| 8 đội ở Summary/lịch sử/ranking | `SummaryView` lưới đội co giãn (grid-cols tới 4 + cuộn), `HistoryView` card hiển thị 8 chip, `RankingPanel`/bet theo N đội — mở rộng layout, giữ engine |

---

## 4. Kiểm thử

1. Mapping thể thức: SOLO/DUO/SQUAD → numCaptains 8/4/2, maxPlayers 8; RANDOM ép RANDOM+auto; patch trái ràng buộc bị từ chối; host không patch `teamFormat` qua DTO strict.
2. Đủ 8 người: `<8` → startSpin lỗi "Cần đủ 8 người"; `>8` → chỉ Top 8 vào trận; đúng 8 chạy.
3. Đơn: 8 đội ×1, 8 captain, FINISHED ngay sau quay, không draftState.
4. Đôi + Auto: 4 đội ×2, T1/T2 xáo đều, captain điểm thấp nhất; Đôi + CAPTAIN_DRAFT: 4 captain, draft 2 vòng đủ 8 người.
5. Đội: 2 đội ×4 như hành vi cũ (regression).
6. Ngẫu nhiên: nhiều lần chạy ra đủ 3 cách chia (mulberry harness); `resolvedTeamFormat` lưu đúng; T1/T2 chia đều.
7. Regression: phòng cũ không có `teamFormat`, preset cũ 3/4 đội vẫn chạy.
8. UI: ẩn/hiện đúng khối theo thể thức; nút quay khóa khi thiếu người; preset admin có select thể thức.

---

## 5. Deploy

- Field mới optional → không migration; phòng/preset cũ chạy như trước.
- PROD cần `restart` (shared + server dist đổi).

---

## 6. "Phần cũ ẩn đi nhưng vẫn giữ"

- Không xóa `applyTeamPreset(3/4)`, nút 3/4 đội, hay nhánh `numCaptains>2` trong engine/UI.
- UI mới không render các nút đó; lịch sử/preset cũ vẫn hiển thị và chạy đúng với 3/4 đội.
- Ghi chú trong code (một dòng) rằng 3/4 đội là legacy path còn dùng cho preset/lịch sử cũ.

---

## 7. Quyết định đã chốt

| Mã | Chốt |
| --- | --- |
| D1 | Đơn = 8 đội ×1; Đôi = 4 đội ×2; Đội = 2 đội ×4; **cả 3 đều đúng 8 người** |
| D2 | Đôi/Đội vẫn cho chọn `CAPTAIN_DRAFT`; Đơn không có draft |
| D3 | Ngẫu nhiên chọn 1 trong 3 cách chia sau khi đủ 8 người; không có người dư; thiếu 8 thì không cho quay |
| D4 | Ẩn "Cấu hình Tên 2 Đội" với Đơn và Ngẫu nhiên; giữ với Đôi/Đội |
| D5 | Kết quả: Summary/lịch sử/ranking mở rộng hiển thị đủ 8 đội (lưới nhiều cột + cuộn) |

---

## 8. Ước tính

| Phần | Khối lượng |
| --- | --- |
| Config/DTO/preset + chuẩn hóa + đủ 8 người | ~0.5 ngày |
| Ngẫu nhiên resolver + Đơn 8 đội + kiểm CAPTAIN_DRAFT 4 đội | ~0.5 ngày |
| UI Lobby (4 nút + ẩn/hiện khối + hint) | ~0.5 ngày |
| Summary/lịch sử/ranking 8 đội | ~0.5–1 ngày |
| Test + verify browser + docs | ~0.5 ngày |

Tổng ~2.5–3 ngày. Rủi ro chính: bố cục 8 đội ở Summary/lịch sử và kiểm tra draft 4 đội ×2.

---

## 9. Kết quả triển khai (2026-12-02)

### 9.1 Đã làm

- **Shared**: `teamFormat`/`resolvedTeamFormat` + `TEAM_FORMAT_SPECS` (SOLO 8×1, DUO 4×2, SQUAD 2×4) + `TEAM_FORMAT_OPTIONS`. `DEFAULT_ROOM_CONFIG` giữ **legacy** (không teamFormat) để phòng cũ/preset cũ chạy như trước; **web gửi `config.teamFormat='SQUAD'` khi tạo phòng** nên phòng mới mặc định Đội 2×4.
- **Server**: `applyTeamFormatConstraints` ép ràng buộc (SOLO khóa auto+random; RANDOM khóa auto+random, max 8; mọi thể thức tắt minigame khi ≠2 đội); gọi trong `buildInitialConfig`, `updateConfig`, `applyPreset`; DTO nhận `teamFormat`; preset whitelist + schema có `teamFormat`.
- **Đủ 8 người**: `startSpin` chặn khi candidate < 8 và chặn nếu Top chọn ra ≠ 8; **RANDOM** chọn ngẫu nhiên 1 trong 3 cách chia ngay sau khi có 8 người, lưu `resolvedTeamFormat` + số đội, rồi chia T1/T2 tự động và FINISHED như AUTO_TIER cũ.
- **Legacy preset**: preset không có `teamFormat` khi áp sẽ gỡ `teamFormat/resolvedTeamFormat` của phòng — tái hiện đúng cấu hình 2/3/4 đội cũ.
- **Lobby UI**: 4 nút Đơn/Đôi/Đội/Ngẫu nhiên (3/4 đội ẩn nhưng code giữ); Top N đổi thành dòng tĩnh "8 người cố định"; SOLO ẩn Cách chia đội/Captains/Ban-Pick/pick trước/snake/tên đội; RANDOM hiện 2 hàng khóa + ẩn 4 khối; Đôi/Đội hiện đầy đủ (Đôi có 4 ô tên đội, sau khi rời RANDOM tự trả `CAPTAIN_DRAFT`). Nút quay khóa + hint "Cần đủ 8 người…" khi thiếu.
- **Kết quả 8 đội**: Summary lưới 4 cột khi ≥8 đội, lịch sử chip 2→4 cột, modal chi tiết lưới 4 cột; ranking/bet dùng engine `teamResults` N đội sẵn có.
- **Admin preset**: select "Thể thức 8 người" (tự set số đội/Top N) và hiển thị thể thức trong danh sách preset.

### 9.2 Kiểm chứng

- `teamFormats.test.cjs` (11 ca): chuẩn hóa SOLO/DUO/RANDOM/legacy, updateConfig ép lại field xung đột, chặn <8 người, SOLO 8 đội ×1 hoàn tất sau quay, DUO auto 4 đội ×2 chia đủ 8, RANDOM 30 vòng ra đủ 3 cách chia và `numCaptains` đúng.
- Toàn bộ suite **301/301 pass**; lint 0 error.
- Browser (Playwright, `tmp/qa-team-format-20261202/`): ảnh 60-squad / 61-random + report — SQUAD hiện đủ control 2 ô tên; SOLO ẩn sạch; RANDOM khóa 2 hàng + ẩn 4 khối; Đôi 4 ô tên và draft quay lại sau khi rời RANDOM; nút quay khóa kèm hint khi 1 người.

### 9.3 Ghi chú / rủi ro còn lại

- Chưa chạy full trận 8 người thật trên browser (tránh ghi lịch sử QA); engine đã được test end-to-end ở mức service (spin → chia đội → FINISHED).
- Ranking/bet N đội dùng lại component hiện có; nếu bố cục 2 cột lộ vấn đề với 8 đội thì chỉnh tiếp khi test thật.
- PROD cần `restart` (shared + server dist đổi).

### 9.4 Quyết định đã chốt

| Mã | Chốt |
| --- | --- |
| D1 | Đơn 8 đội ×1; Đôi 4 đội ×2; Đội 2 đội ×4 — tất cả đúng 8 người |
| D2 | Đôi/Đội cho CAPTAIN_DRAFT; Đơn không draft |
| D3 | Ngẫu nhiên chọn sau khi đủ 8; thiếu 8 khóa quay; không dư người |
| D4 | Ẩn tên 2 đội với Đơn và Ngẫu nhiên |
| D5 | Kết quả mở rộng đủ 8 đội |
| D6 | Phòng mới mặc định SQUAD (do web gửi khi tạo), phòng cũ/legacy giữ nguyên |
