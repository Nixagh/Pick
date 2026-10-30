# Kế hoạch: Tier toàn cục và xem chi tiết người chơi trong phòng

- Ngày lập: 2026-10-30
- Nhánh: `feat/room-tier-player-details` (đã merge và xóa)
- Trạng thái: **Đã merge vào master và push (`5f6a4c7`)**
- Phạm vi: sửa cách tính/hiển thị Tier trong phòng, thêm modal chi tiết người chơi, thu gọn badge Tier ở màn chọn người

## 1. Hiện trạng

- `PlayerTierBadge` tự gọi `splitPlayersByScoreTier` trên mảng được truyền vào; hầu hết màn trong phòng truyền `room.allPlayers`, tức **toàn bộ người có mặt trong phòng**.
- Server chọn captain và chia đội chỉ tính Tier trên **người được chọn tham gia quay** hoặc **Top N sau khi quay** (`spinResultPlayerIds`). Vì vậy Tier hiển thị có thể lệch Tier server dùng thật.
- Lookup Tier đang theo `displayName`; hai người trùng tên trong phòng sẽ dùng chung một Tier.
- Badge Tier đang hiển thị đầy đủ chữ "Tier 1"/"Tier 2", dễ làm vỡ layout thẻ người chơi ở màn chọn người.
- Đã có `AccountStatsModal` (userId → điểm, huy hiệu, trận gần đây) dùng ở Leaderboard/Cheat Sheet/Account; có thể tái sử dụng cho người chơi trong phòng.

## 2. Quyết định đã chốt

1. Tier do **server** tính và trả trong `RoomState.tierByPlayerId` (không để client tự tính), luôn dựa trên **toàn bộ người dùng trong hệ thống** (cùng nguồn và cách tính với bảng xếp hạng: `avgPoints` 5 trận):
   - Người trong phòng nhận Tier toàn cục theo `userId`; người ngoài phòng vẫn ảnh hưởng Tier.
   - Chọn/bỏ chọn người tham gia quay, Top N hay roster phòng không làm thay đổi Tier.
2. Nút xem chi tiết có ở **mọi màn trong phòng**: Lobby/chọn người, Spin, Captain, Draft, Summary.
3. Bỏ hoàn toàn tính năng thêm người chơi thủ công; phòng chỉ nhận người đã đăng nhập và vào phòng bằng mã phòng. `Player.isManual` vẫn giữ để đọc dữ liệu lịch sử/trận nhập tay cũ.
4. Badge Tier ở màn chọn người thu gọn còn **số 1/2**, có `title`/`aria-label` "Tier 1/2"; các bảng Leaderboard/Cheat Sheet giữ nhãn đầy đủ.

## 3. Thiết kế

### 3.1 Server tính Tier toàn cục

`apps/server/src/services/leaderboard/globalTiers.ts`:

- Build tier map từ **toàn bộ leaderboard entries** (tất cả tài khoản, không giới hạn limit), dùng `avgPoints` 5 trận giống cột Tier ở bảng xếp hạng.
- Cache theo `source.version`; nạp lúc server start, refresh khi có `DATA_CHANGED` scope `leaderboard`/`account`.
- `refreshRoomTiers(room, globalTierMap)`: map `userId → tier` sang `player.id → tier` cho `room.allPlayers`; không tính theo score trong phòng.
- Khi global tier đổi, server cập nhật mọi phòng đang hoạt động và phát `ROOM_STATE_UPDATE`.
- `RoomState` thêm `tierByPlayerId?: Record<string, PlayerTier>`; `PlayerTier` chuyển sang shared.

### 3.2 Badge Tier

- `PlayerTierBadge` chỉ nhận `tier` từ `room.tierByPlayerId`, không còn tự tính hay lookup theo tên.
- `TierBadge` thêm prop `compact`:
  - compact: pill nhỏ chỉ số `1`/`2`, `title`/`aria-label` đầy đủ, màu xám (Tier 1) / xanh (Tier 2); dùng ở tất cả màn trong phòng.
  - không compact: giữ "Tier 1"/"Tier 2" cho Leaderboard/Cheat Sheet.

### 3.3 Modal chi tiết người chơi

`apps/web/src/components/room/RoomPlayerInfoButton.tsx`:

- Nhận `player` (cần `userId`, `displayName`).
- Trả `null` nếu không có `userId`.
- Nút icon nhỏ, `stopPropagation` cả click và keydown để không kích hoạt chọn người/xóa/captain.
- Mở `AccountStatsModal` với `userId`; modal tự fetch, hiển thị huy hiệu và các trận gần đây; link mã phòng trong modal điều hướng sang chi tiết lịch sử.

### 3.4 Màn hình

| Màn | Tập tính Tier | Nút chi tiết |
|---|---|---|
| Lobby/chọn người | Toàn bộ người dùng (global) | Cạnh tên/thẻ |
| Spin | Toàn bộ người dùng (global) | Trên từng thẻ, kể cả người bị BENCH nếu có userId |
| Captain | Toàn bộ người dùng (global) | Trên từng card Top |
| Draft | Toàn bộ người dùng (global) | Trong cột đội và danh sách có thể pick |
| Summary | Toàn bộ người dùng (global) | Trong danh sách thành viên đội |
| Lịch sử — modal chi tiết trận | Không hiển thị Tier | Trong danh sách theo đội và "Tất cả người chơi trong phòng" |

## 4. Tối ưu kèm theo

- Tier là một nguồn dữ liệu server duy nhất, client chỉ render; tính trên toàn bộ người dùng nên ổn định khi chọn/bỏ chọn người hoặc quay số.
- Tier trong phòng khớp cột Tier của bảng xếp hạng vì dùng cùng entries/`avgPoints`.
- Global tier cache theo version nguồn leaderboard; refresh lúc start và khi có dữ liệu xếp hạng/tài khoản thay đổi, sau đó broadcast lại các phòng.
- Tái sử dụng `RoomPlayerInfoButton` + `AccountStatsModal` và cache `accountStats` sẵn có, không tạo API mới.

## 5. Kiểm thử

- Type/build: shared/server/web; `npm test`; lint.
- Lobby: bỏ chọn một người → `tierByPlayerId` và badge của mọi người (kể cả người bỏ chọn) giữ nguyên.
- Tier trong phòng của QA Thắng khớp cột Tier ở bảng xếp hạng (Tier 1).
- Nút chi tiết: người có tài khoản mở modal đúng hồ sơ; click nút không toggle chọn/xóa/captain.
- Modal hiển thị điểm, huy hiệu, trận gần đây; link mã phòng mở chi tiết lịch sử.
- Modal lịch sử: nút chi tiết có trong cả danh sách đội và danh sách tất cả người chơi; người cũ không có `userId` thì ẩn.
- Badge compact hiển thị `1`/`2`, không làm vỡ layout ở card hẹp; Leaderboard/Cheat Sheet vẫn hiện "Tier 1/2".

## 6. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Tier Lobby là preview, khác Top N sau quay | Chấp nhận theo quyết định "theo giai đoạn"; ghi chú rõ trong UI nếu cần |
| Người trùng tên | Lookup theo `player.id` |
| Nút chi tiết cạnh nút xóa/chọn | `stopPropagation` click + keydown; icon nhỏ, có tooltip |
| Người thủ công không có lịch sử | Đã bỏ tính năng thêm người thủ công |
| Modal lồng trong màn có timer | Modal dùng portal, `useModalA11y`; timer vẫn chạy độc lập |

## 7. Kết quả triển khai và kiểm chứng (2026-10-30)

Đã triển khai:

- Server: `globalTiers` build tier map từ toàn bộ leaderboard entries (`avgPoints`), cache theo source version; `refreshRoomTiers` map `userId → tier` cho `room.allPlayers`; refresh lúc start, khi data xếp hạng/tài khoản đổi và broadcast lại các phòng. `PlayerTier` và `tierByPlayerId` nằm trong shared.
- Client: `PlayerTierBadge` chỉ nhận `tier` từ `room.tierByPlayerId`; `TierBadge` compact chỉ số 1/2 với tooltip/aria-label.
- `RoomPlayerInfoButton`: mở `AccountStatsModal`, ẩn khi không có `userId`, chặn click/keydown lan sang card.
- Đã gắn vào Lobby/chọn người, Spin, Captain, Draft, Summary và modal chi tiết trận ở Lịch sử (danh sách theo đội + tất cả người chơi).

Kiểm chứng:

- Build 3 package thành công; `npm test` 174/174 pass (3 test server cho Tier toàn cục); lint 0 error (16 warning cũ).
- Lobby thật với 3 tài khoản: server trả tier 1/1/2; bỏ chọn một người → tier vẫn 1/1/2 cho cả 3 người, badge không đổi.
- Không còn form thêm người thủ công; người vào phòng đều là tài khoản thật.
- Bấm nút chi tiết mở đúng `AccountStatsModal` (điểm TB, huy hiệu, trận gần đây), không làm thay đổi trạng thái chọn của host.
- Modal lịch sử QABET01: có 16 nút chi tiết (8 người × 2 danh sách); mở modal người chơi lồng đúng, không đóng modal trận.
- Captain screen hiển thị badge compact và nút chi tiết trên Top; không kết thúc trận nên không tạo dữ liệu lịch sử mới.
- Draft/Summary dùng cùng dữ liệu server, đã build/type-check; chưa chạy hết Draft để tránh tạo trận thật.

## 8. Bỏ người chơi thủ công (2026-10-30)

Theo yêu cầu "chỉ dùng cho người thật":

- Xóa form thêm người thủ công và nhập hàng loạt khỏi Lobby.
- Xóa socket events `ADD_MANUAL_PLAYER`, `ADD_MANUAL_PLAYERS_BULK`; xóa `addManualPlayer`, `addManualPlayersBulk` và parser bulk ở server.
- `detachPlayer` không còn bỏ qua người thủ công; chuyển host cho người kế tiếp bình thường.
- Bỏ nhãn "Thủ công" trong Lobby và bộ chọn hồ sơ.
- Giữ `Player.isManual` trong type/schema và xử lý `isManual` ở offline match/lịch sử để đọc dữ liệu cũ; không có đường tạo người thủ công mới.
- Lobby hiển thị ghi chú: chỉ người đã đăng nhập và vào phòng bằng mã phòng mới tham gia.
- Kiểm chứng: build 3 package, 174/174 test pass (đã xóa 7 test của luồng thủ công, thêm 3 test Tier toàn cục), lint 0 error; phòng mới không còn form thủ công và hiển thị đúng ghi chú.
