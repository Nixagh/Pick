# Kế hoạch: poster nền cho phòng + preset cấu hình phòng nhanh

- Ngày: 2026-12-02
- Nhánh: `feat/room-poster-presets`
- Trạng thái: rev 1 **đã triển khai + kiểm chứng** (mục 8); rev 2 **đã triển khai + kiểm chứng** (mục 9); rev 3 **đã triển khai + kiểm chứng** (mục 10) — preset full-config, bỏ mặc định
- Phạm vi: hai tính năng độc lập nhưng ship chung một đợt được:
  1. **Poster phòng**: host gắn ảnh nền lúc cấu hình phòng, ảnh lưu dạng data URL base64 trên phòng, hiển thị nền cho toàn bộ người trong phòng ở mọi phase và ở lịch sử trận.
  2. **Preset cấu hình nhanh**: vài bộ cấu hình dựng sẵn, admin quản lý; host áp một chạm trong Lobby.

---

## 0. Hiện trạng (đã kiểm chứng bằng code)

| Ý | Hiện trạng | Bằng chứng |
| --- | --- | --- |
| Tạo phòng nhận config override | `POST /api/rooms` nhận `config` đã validate qua `RoomConfigPatchSchema` (zod `.strict()`) rồi `roomService.createRoom(host, overrides)` | `apps/server/src/routes/roomRoutes.ts:25-40`; `apps/server/src/services/roomService.ts:84-94` |
| Config mặc định + snapshot admin | `buildInitialConfig` trộn `DEFAULT_ROOM_CONFIG` với default SpinConfig (spin mode/theme/event %, N trọng số...) | `apps/server/src/services/room/config.ts:23-38` |
| Đổi config khi chờ | `updateConfig` chỉ cho host, chỉ `WAITING`, merge patch; socket `UPDATE_CONFIG` dùng chung `RoomConfigPatchSchema` (strict) | `apps/server/src/services/roomService.ts:321-331`; `apps/server/src/socket/socketHandler.ts:237-249` |
| Mọi cập nhật đều broadcast **toàn bộ** state | `io.to(code).emit('ROOM_STATE_UPDATE', { state })` ở mọi hành động (join, config, pick...) | `apps/server/src/socket/socketHandler.ts:40,66,194-195,211,230,243` |
| `RoomState` là blob lớn | Chứa `config`, `allPlayers`, `bets`..., không có poster | `packages/shared/src/types.ts:374-419` |
| Ảnh base64 đã có tiền lệ an toàn | Avatar: regex `data:image/(jpeg\|png\|webp);base64,...`, giới hạn **200.000 ký tự**; client resize canvas 160×160 JPEG q0.78 | `apps/server/src/services/authService.ts:20-21`; `apps/server/src/services/room/players.ts:11-23`; `apps/web/src/components/PlayerAvatar.tsx:122-150` |
| Payload HTTP chặn 1MB, có bắt 413 | `express.json({ limit: '1mb' })` + handler `Dữ liệu gửi lên quá lớn` | `apps/server/src/index.ts:95,170` |
| Nền phòng hiện dùng một wrapper chung | `min-h-screen bg-slate-950` bọc mọi phase (Lobby/Spin/Captain/Minigame/Draft/Summary) | `apps/web/src/App.tsx:388-398` |
| Lịch sử list là bản format riêng, không có config/poster | `/api/rooms/history` map từng phòng: id, code, teams, ranking, betCount... thiếu poster | `apps/server/src/routes/roomRoutes.ts:44-131` |
| Lịch sử detail lấy **toàn bộ** room | `getFinishedRoomById` → `mapToRoomState(doc)` (nên field mới trên Room tự có mặt nếu thêm vào mapper) | `apps/server/src/repositories/RoomRepository.ts:161-193`; `roomRoutes.ts:133-145` |
| Model Room phẳng, config nhúng | Field top-level (`bets`, `matchSummary`...) là nơi hợp lý để thêm poster | `apps/server/src/models/Room.model.ts:19-69` |
| Admin tab có registry rõ ràng | `AdminTab` union + `TAB_LABEL`/`TAB_ICON`/`TABS` | `apps/web/src/views/AdminView.tsx:18-42` |
| Admin config dùng token header | `GET/POST /api/admin/spin-config` với `x-admin-token`, `requireAdmin` | `apps/server/src/routes/adminRoutes.ts`; `middleware/adminAuth.ts` |
| Lobby config UI lớn, một panel | 1095 dòng, đã có khối "Nâng cao" ẩn/hiện | `apps/web/src/components/lobby/LobbyConfigPanel.tsx` |

**Kết luận quan trọng:** KHÔNG được nhét ảnh base64 vào `RoomState`. Mỗi pick/cập nhật đều broadcast full state (`socketHandler.ts:243` v.v.); poster ~450KB sẽ làm mỗi gói tin phình lên hàng trăm KB × mọi client × mọi thao tác. Thiết kế dưới đây tách ảnh khỏi state, chỉ truyền "version" và tải ảnh một lần qua HTTP.

---

## 1. Poster phòng

### 1.1 Dữ liệu

```ts
// Room (Mongo, top-level — tự lưu theo phòng, tự có trong lịch sử)
posterUrl?: string;        // data:image/(jpeg|webp|png);base64,...
posterThumbUrl?: string;   // bản thu nhỏ ~240×135 cho danh sách lịch sử
posterVersion?: number;    // Date.now() mỗi lần đổi, client dùng để biết khi nào tải lại
```

- `RoomState` **chỉ thêm** `posterVersion?: number` (vài byte), không thêm ảnh.
- Lịch sử: `/api/rooms/history` thêm `hasPoster: boolean` + `posterThumbUrl` (thumb nhỏ ~10–20KB, 8 phòng/trang ≈ ≤160KB — chấp nhận được); `/api/rooms/history/:id` (đã trả full room) tự có `posterUrl` khi thêm vào `mapToRoomState`.
- Phòng RAM sống trong `RoomStore` nhưng `saveRoom` persist xuống Mongo nên poster sống sót restart như config hiện tại.

### 1.2 Kích thước & validate (D1)

- Client: user chọn JPG/PNG/WebP ≤ 8MB → canvas crop **cover 16:9**, resize **1280×720**, encode JPEG quality giảm dần 0.75 → 0.6 tới khi chuỗi ≤ **450.000 ký tự** (≈330KB nhị phân); nếu vẫn lớn → báo lỗi yêu cầu ảnh nhỏ hơn.
- Tạo kèm thumb: 240×135 JPEG q0.6, yêu cầu ≤ 40.000 ký tự.
- Server: regex `^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$`, `posterUrl` ≤ **600.000** ký tự, thumb ≤ 60.000; sai → `HttpError` 400 tiếng Việt: "Poster không hợp lệ hoặc vượt quá dung lượng cho phép".
- Body HTTP 1MB đủ cho 600KB poster; nếu gửi qua socket thì socket.io mặc định buffer 1MB — chi tiết gửi qua **REST** để tách khỏi channel realtime (xem 1.3).

### 1.3 Đường truyền & sự kiện

| Việc | Cách làm |
| --- | --- |
| Host gắn/đổi/xóa poster | `PUT /api/rooms/:code/poster` (requireAuth + host + `WAITING`) body `{ posterUrl, posterThumbUrl }` hoặc `{ posterUrl: '' }` để xóa. Server set `posterVersion = Date.now()`, persist, rồi `emit ROOM_POSTER_UPDATED { code, posterVersion }`. |
| Client tải ảnh | `GET /api/rooms/:code/poster` → `{ posterUrl, posterVersion }` (404 nếu chưa có). Đặt trong Zustand room store; chỉ fetch khi (a) vào phòng, (b) nhận `ROOM_POSTER_UPDATED` với version khác. |
| Lịch sử | Detail modal dùng `posterUrl` từ `/api/rooms/history/:id`; list dùng `posterThumbUrl`. |
| Cache | Server đặt `Cache-Control: private, max-age=300` + `ETag: posterVersion`; client tự dedupe theo version nên không cần cache phức tạp. |

Lý do không dùng `UPDATE_CONFIG`: poster không phải "config vòng đấu" (không snapshot lúc tạo, không nằm trong `RoomConfigPatchSchema` để tránh host patch kèm 600KB qua socket), và cần REST cho ảnh; tách route giúp validate/giới hạn riêng.

### 1.4 Hiển thị (đề xuất — chờ chốt D2/D3)

- **Trong phòng, mọi phase:** component mới `RoomBackdrop` gắn trong wrapper `App.tsx:388-398` (dưới nội dung, `fixed inset-0 -z-10`):
  - Ảnh `object-cover` + `scale-105` + `blur(14px)` + overlay gradient `slate-950/85 → slate-950/70` để chữ/panel vẫn tương phản tốt (nền hiện tại `bg-slate-950`).
  - Không poster → không render gì (giữ nguyên giao diện cũ, không layout shift).
  - Tôn trọng `prefers-reduced-motion`: không animation.
- **Lobby:** host thấy khối "Poster phòng" trong panel cấu hình: preview 16:9, nút chọn ảnh / xóa, ghi chú "Ảnh nền hiển thị cho mọi người trong phòng". Host đổi được khi `WAITING`; vào trận thì chỉ hiển thị.
- **Lịch sử:** card trong danh sách có thumb 48×27 góc phải (hoặc chip "Poster"); modal chi tiết có hero 16:9 mờ dần xuống nền thay vì nền trơn hiện tại. Không có poster → giữ layout cũ.

### 1.5 Những gì không đụng

- Không đổi luồng tạo phòng/nhận phòng; poster không thuộc `RoomConfig`.
- Không nén ảnh phía server (không thêm dependency sharp); toàn bộ resize ở trình duyệt, server chỉ validate.
- Poster không xuất hiện trong `ROOM_STATE_UPDATE`.
- Trận admin nhập offline: không có poster (không cần).

---

## 2. Preset cấu hình nhanh

### 2.1 Dữ liệu

```ts
// Mongo collection room_presets
interface RoomPreset {
  _id: string;
  name: string;            // ≤ 40 ký tự
  description?: string;    // ≤ 120
  order: number;           // thứ tự hiển thị
  config: RoomPresetConfig; // whitelist (2.2)
  createdAt/updatedAt
}
```

- Nếu collection **trống** → API trả 3 preset mặc định từ code (không cần migration/seed; admin sửa lần nào thì collection có dữ liệu và bản code không chen vào nữa).
- Preset mặc định gợi ý: `2v2 nhanh (2 đội, Top 4, 20s)`, `4 đội 8 người`, `Giao lưu 2 đội 12 người` — chỉnh khi triển khai.

### 2.2 Field được phép trong preset (whitelist server-side)

Chỉ các field **host đang được patch** qua `RoomConfigPatchSchema` (`apps/server/src/dtos/room.ts:8-39`):

`maxPlayers, numCaptains, captainSelectionMethod, captainTierPickMode, teamAssignmentMode, playerSelectionMode, minigameEnabled, minigameMode, clanPickMode, clanPickAllowDuplicates, draftPattern, turnTimeout, firstPickCaptainIndex, team1Name, team2Name, teamNames, teamColors, spinMode, spinTheme`

**Tuyệt đối không** cho preset động vào: `eventProbabilities` (admin), `playerSelectionWindowSize/FullWindowPolicy/Weights/ZeroGuarantee` (admin), poster.

- Validate zod chặt giống patch schema; server **sanitize lại** khi apply (không tin config đã lưu) — phòng thủ với dữ liệu admin cũ/hỏng.
- Sau khi merge phải kiểm ràng buộc tổng thể (vd `numCaptains ≤ maxPlayers`, `draftPattern` hợp lệ) — dùng lại các guard hiện có của `mergeConfig/validateDto`; nếu preset tạo combo không hợp lệ thì API admin từ chối lưu.

### 2.3 Áp preset

- Socket mới `APPLY_ROOM_PRESET { roomCode, presetId }` (host + `WAITING`) → server đọc preset (DB hoặc mặc định), sanitize, `mergeConfig(room.config, presetConfig)`, cập nhật tên đội như `updateConfig` đang làm, persist, broadcast state như bình thường, callback `{ success, name }`.
- Vì preset chỉ chứa field host được phép, snapshot admin của phòng (trọng số, event %) **không bị ghi đè**.
- Host vẫn sửa tiếp từng field sau khi áp preset (preset chỉ là điểm khởi đầu).

### 2.4 UI

- **Lobby (host, WAITING):** hàng "Preset nhanh" đầu khối cấu hình: các chip tên preset (kèm tooltip tóm tắt: "2 đội · Top 4 · 20s"), bấm → confirm nhẹ nếu đang có người đã cấu hình tay? Đề xuất: áp ngay + toast "Đã áp preset X", có nút "Hoàn tác" trong toast (giữ config trước 10s phía client để revert bằng 1 lần `UPDATE_CONFIG`). Nếu không muốn phức tạp: chỉ toast, không undo (D5).
- **Admin:** tab mới `PRESETS` — "Preset phòng" trong `AdminView` (`TABS` thêm `'PRESETS'`): danh sách (kéo thứ tự hoặc nút lên/xuống), form sửa các field whitelist (dùng select/number giống LobbyConfigPanel thu gọn), tạo/xóa, nút "Khôi phục mặc định" (xóa hết bản ghi DB để quay về 3 preset code).
- API: `GET /api/room-presets` (public, dùng cho lobby, cache 60s), `POST/PUT/DELETE /api/admin/room-presets` (`requireAdmin` + zod).

### 2.5 Bảo mật

- Chỉ host áp preset, chỉ `WAITING` (cùng quy tắc `updateConfig`).
- Preset áp không thể nâng quyền (không chứa field admin) — có test khẳng định.
- Xóa/sửa preset đang được phòng dùng không ảnh hưởng phòng đó (đã merge vào config phòng).

---

## 3. Danh sách file phải đụng

| Lớp | File | Việc |
| --- | --- | --- |
| shared | `packages/shared/src/types.ts` | `RoomState.posterVersion?`; type `RoomPreset`, `RoomPresetConfig` |
| server | `apps/server/src/models/Room.model.ts` | `posterUrl`, `posterThumbUrl`, `posterVersion` (top-level, optional) |
| server | `apps/server/src/models/RoomPreset.model.ts` (mới) | schema preset |
| server | `apps/server/src/services/room/poster.ts` (mới) | validate data URL + size, đặt/xóa poster |
| server | `apps/server/src/services/roomService.ts` | `updatePoster` (host+WAITING), emit `ROOM_POSTER_UPDATED`; `applyPreset` |
| server | `apps/server/src/routes/roomRoutes.ts` | `PUT /:code/poster`, `GET /:code/poster`; thêm `hasPoster/posterThumbUrl` vào list, poster vào detail |
| server | `apps/server/src/repositories/RoomRepository.ts` | `mapToRoomState` thêm `posterVersion` |
| server | `apps/server/src/dtos/roomPreset.ts` (mới) | zod whitelist config preset |
| server | `apps/server/src/services/roomPresetService.ts` (mới) | CRUD, fallback mặc định, sanitize apply |
| server | `apps/server/src/routes/roomPresetRoutes.ts` (mới) + `index.ts` | mount `GET /api/room-presets`; admin routes |
| server | `apps/server/src/socket/socketHandler.ts` | event `APPLY_ROOM_PRESET`, emit `ROOM_POSTER_UPDATED` |
| web | `apps/web/src/lib/roomPoster.ts` (mới) | compressor 1280×720 + thumb (dựa trên `PlayerAvatar.tsx:122-150`) |
| web | `apps/web/src/store` (room store) | giữ `posterUrl`, fetch theo version, dedupe |
| web | `apps/web/src/components/RoomBackdrop.tsx` (mới) | nền blur + overlay |
| web | `apps/web/src/App.tsx` | gắn `RoomBackdrop` trong wrapper phase |
| web | `apps/web/src/components/lobby/LobbyConfigPanel.tsx` | khối poster (host) + hàng preset nhanh |
| web | `apps/web/src/views/HistoryView.tsx`, `components/RoomDetailModal.tsx` | thumb trong card, hero trong modal |
| web | `apps/web/src/views/admin/AdminPresetsTab.tsx` (mới) + `AdminView.tsx` | tab quản lý preset |
| test | `apps/server/test/roomPoster.test.cjs`, `roomPresets.test.cjs` (mới) | mục 4 |

Không đụng: spin engine, minigame, draft, ranking.

---

## 4. Kiểm thử

Server (node:test, chạy trên dist như suite hiện tại):
1. Poster: validate loại MIME lạ, chuỗi > 600k, chuỗi không phải base64 → 400 tiếng Việt.
2. Poster: non-host và phòng ≠ WAITING → lỗi; xóa bằng chuỗi rỗng chạy đúng (field bị gỡ, version vẫn tăng).
3. **Không có posterUrl trong payload `ROOM_STATE_UPDATE`** (assert state keys; chỉ `posterVersion`).
4. `GET /api/rooms/:code/poster` trả đúng ảnh/version, 404 khi chưa có; detail lịch sử có poster, list có `hasPoster` + thumb.
5. Preset: CRUD admin; cấu hình chứa field admin (`eventProbabilities`, `playerSelectionWeights`) → 400.
6. Apply preset: host+WAITING thành công, merge đúng subset, **snapshot admin của phòng không đổi**; non-host → lỗi; phòng đang chạy → lỗi.
7. Preset collection trống → GET trả 3 mặc định; có bản ghi → chỉ trả bản ghi.
8. Merge preset gây vi phạm ràng buộc (`numCaptains > maxPlayers`) → từ chối lưu admin.

Browser (Playwright, ảnh thật):
- Host upload ảnh → mọi client khác (socket harness 1 account) thấy nền đổi sau event; reload vẫn còn; đổi/xóa khi WAITING.
- Vào Draft/Summary: nền vẫn hiển thị, không che nội dung (chụp ảnh từng phase).
- Lịch sử: card có thumb, modal có hero; phòng không poster giữ giao diện cũ.
- Lobby host áp preset → các field đổi đúng, khách thấy cùng config; admin sửa preset → lobby tải danh sách mới.

---

## 5. Deploy

- Field mới optional → **không migration**; phòng/lịch sử cũ đọc bình thường (không poster).
- Không seed bắt buộc (preset fallback nằm trong code); nếu muốn preset mặc định thành dữ liệu DB thì dùng script admin sau, không tự chạy.
- `apps/server/dist` + `packages/shared/dist` đổi → PROD phải `restart`; web chỉ cần đẩy dist.
- Kích thước Mongo mỗi phòng tăng tối đa ~450KB + thumb; lịch sử list chỉ tải thumb nên không phình.

---

## 6. Quyết định — ĐÃ CHỐT (2026-12-02)

| Mã | Câu hỏi | Chốt |
| --- | --- | --- |
| D1 | Giới hạn poster | **1280×720 JPEG ≤ 450k ký tự (~330KB)**; chọn ảnh gốc ≤ 8MB |
| D2 | Cách hiển thị trong phòng | **Nền blur 14px toàn màn + overlay tối** — nội dung luôn rõ |
| D3 | Hiển thị ở lịch sử | **Thumb trong card + hero trong modal chi tiết** |
| D4 | Preset lưu/ai quản | **Collection DB + tab Admin "Preset phòng"**, 3 preset mặc định từ code khi DB trống |
| D5 | Undo sau khi áp preset | Chỉ toast, không undo (đơn giản); có thể nâng cấp sau |
| D6 | Poster đổi được lúc nào | Chỉ host, chỉ `WAITING` (đồng bộ quy tắc config) |

---

## 7. Ước tính

| Phần | Khối lượng |
| --- | --- |
| Poster: server (model, validate, route, event) | ~0.4 ngày |
| Poster: web (compressor, backdrop, lobby UI, lịch sử) | ~0.6 ngày |
| Preset: server (model, service, routes, socket) | ~0.5 ngày |
| Preset: web (lobby chips, admin tab) | ~0.5 ngày |
| Test + verify browser + docs | ~0.5 ngày |

Tổng ~2.5 ngày; có thể ship poster trước (ưu tiên cảm giác "phòng có cá tính"), preset sau.

---

## 8. Kết quả triển khai (2026-12-02)

### 8.1 Khác biệt so với bản nháp

| Điểm | Bản nháp | Đã làm | Lý do |
| --- | --- | --- | --- |
| Poster trên room object | field thường, chỉ tách khỏi `RoomState` broadcast | field `posterUrl/posterThumbUrl` gắn bằng `Object.defineProperty(enumerable:false)` | Room object **chính là** payload `ROOM_STATE_UPDATE`; JSON.stringify bỏ qua non-enumerable nên không phải sửa 20+ điểm emit, vẫn đọc được trực tiếp để ghi Mongo khi trận kết thúc. `RoomState` chỉ khai báo `posterVersion`. |
| Lấy poster | `GET /api/rooms/:code/poster` | Giữ nguyên + fallback Mongo cho phòng FINISHED | Ảnh chỉ nằm RAM khi phòng sống; lịch sử đọc từ Mongo. |
| Preset lưu | collection DB | `room_presets` (name/description/order/config Mixed, validate DTO) | — |
| Endpoint admin | `/api/admin/room-presets` | GET list, POST, PUT `/:id`, DELETE `/:id`, DELETE tất cả (khôi phục mặc định) | Nút "Khôi phục mặc định" xoá hết bản ghi → API trả 3 preset code. |
| 3 preset mặc định | gợi ý | `default:2v2-nhanh` (Top 4, 20s), `default:4-doi-8-nguoi` (Top 8, 4 đội, minigame), `default:giao-luu-12` (12 người, AUTO_TIER, spin V2 NIGHT) | — |
| Lịch sử list | `hasPoster` + thumb | giữ nguyên; detail có `posterUrl` qua `mapToRoomState` | List 8 phòng chỉ tải thumb ~5KB mỗi cái. |
| Nhãn admin | — | select preset dùng nhãn tiếng Việt (`Đội trưởng chọn người`, `Ngẫu nhiên đều`...) | Đồng bộ ngôn ngữ UI. |

### 8.2 Test tự động

- `apps/server/test/roomPoster.test.cjs` (6 ca): đặt/đọc/xoá poster, version tăng, **assert JSON của room không chứa posterUrl/ảnh**, regex MIME, giới hạn 600k/60k, chỉ host + chỉ WAITING.
- `apps/server/test/roomPresets.test.cjs` (8 ca): fallback 3 presets khi DB trống; DB có bản ghi thì chỉ trả bản ghi; sanitize bỏ field admin; DTO strict từ chối `eventProbabilities`/`playerSelectionWeights`; `numCaptains > maxPlayers` bị chặn; áp preset mặc định đổi field host và **giữ nguyên event %/trọng số/N**; preset lạ/non-host/đã chạy bị từ chối; preset 4 đội ghi đúng `teamNames/teamColors`.
- Toàn bộ suite: **291/291 pass**; lint 0 error (16 warning cũ có sẵn).

### 8.3 Kiểm chứng browser (Playwright, ảnh thật, DB QA)

- **Lobby host** (`tmp/qa-poster-presets-20261202/01-host-lobby-poster.png`): dải chip preset hiển thị 3 preset; bấm "2v2 nhanh" → toast "Đã áp preset 2v2 nhanh", Top N đổi thành 4; upload ảnh webp → preview hiện, ảnh nén còn ~31–71KB, nền blur phủ toàn sảnh.
- **Người chơi thứ hai** (`02-partner-backdrop.png`): join bằng mã thấy cùng nền blur; phần poster ghi "Ảnh nền do Host đặt cho phòng."
- **Reload + rejoin host**: bấm "Gia Nhập Phòng Đấu" → poster vẫn còn (RAM room giữ poster, JOIN trả `posterVersion`).
- **Xoá poster**: cả host và partner mất nền ngay sau event, preview về ô "16:9", toast "Đã xoá poster phòng".
- **Lịch sử** (`04-history-card-thumb.png`, `05-history-detail-hero.png`, room giả lập QAPOSTER đã xoá sau test): card có thumb 48×27 cạnh giờ; modal chi tiết có hero 16:9 mờ dần xuống nội dung.
- **Admin** (`03-admin-presets.png`): tab "Preset phòng" liệt kê 3 preset mặc định (badge "mặc định", chỉ đọc), tạo "QA Preset 6" thành công, xoá sạch sau test; lobby tải lại danh sách qua `invalidatePresetCache`.
- API lịch sử: list trả `hasPoster=true` + thumb, **không kèm posterUrl đầy đủ**; detail trả `posterUrl`; `GET /api/rooms/QAPOSTER/poster` fallback Mongo trả 200. 0 lỗi console (ngoài 2 fetch 404 hợp lệ khi phòng chưa có poster).

### 8.4 Vận hành

- Không migration/seed; preset fallback trong code; xoá hết bản ghi preset = quay về mặc định.
- Poster chỉ nằm RAM khi phòng đang chạy (mất nếu restart giữa trận — cùng mức với toàn bộ state phòng), ghi Mongo một lần khi trận FINISHED.
- PROD cần `restart` vì `apps/server/dist` + `packages/shared/dist` đổi.

---

## 9. Bản cập nhật rev 2 (2026-12-02): poster phải rõ — UI chuyển "glass liquid"

Ảnh tham chiếu: `tmp/tos_common_ticket_2026_11_22_1795340851_219913.jpg` (poster anime sáng, nhiều chi tiết xanh/trắng). Rev 1 làm nền **blur 14px + overlay 85–90%** nên poster gần như biến mất — trái với mục tiêu "phòng có cá tính". Rev 2 đảo ngược tỷ lệ: **poster rõ, panel là kính mờ**.

### 9.1 Nguyên tắc thị giác

1. **Poster là nhân vật chính**: nền hiển thị gần nguyên bản — bỏ blur toàn màn hình, chỉ phủ các dải gradient cục bộ (dưới header, sau thanh quay) để chrome đọc được.
2. **Panel = kính liquid**: nền tối bán trong suốt + `backdrop-filter: blur + saturate`, viền sáng mảnh, sheen góc trên trái; poster nhìn xuyên qua nhưng chữ vẫn đủ tương phản.
3. **Không có poster → giữ UI đặc như hiện tại** (không bắt buộc glass khi nền trơn, tránh "kính trên không khí" vô nghĩa và tốn GPU).
4. Poster **rất sáng** không được làm chữ mất đọc: hệ thống tự đo độ sáng trung bình của ảnh và tăng alpha nền panel (xem 9.3).

### 9.2 Token glass (đề xuất)

```css
/* index.css — dùng CSS vars để đổi alpha theo tone poster */
:root {
  --glass-panel-bg: rgba(15, 23, 42, 0.42);   /* slate-950 @ 42% */
  --glass-card-bg: rgba(2, 6, 23, 0.35);      /* card lồng trong panel */
  --glass-chrome-bg: rgba(15, 23, 42, 0.60);  /* header / thanh sticky */
  --glass-border: rgba(255, 255, 255, 0.12);
  --glass-sheen: linear-gradient(135deg, rgba(255,255,255,0.10), rgba(255,255,255,0) 42%);
  --glass-blur: 18px;
}
/* Poster sáng: data-poster-tone="light" trên wrapper phòng → tăng alpha */
[data-poster-tone="light"] {
  --glass-panel-bg: rgba(15, 23, 42, 0.52);
  --glass-card-bg: rgba(2, 6, 23, 0.45);
  --glass-chrome-bg: rgba(15, 23, 42, 0.68);
}
```

Ba cấp:
- **Chrome** (header, sticky thanh quay, chat dock): alpha cao hơn, blur 12px — nơi có nút hành động.
- **Panel** (khung lớn Lobby/Draft/Summary): alpha vừa, blur 18px, viền + sheen.
- **Card** (card người chơi, option button, ô số): alpha thấp hơn, **không thêm `backdrop-filter` lần hai** để tránh blur lồng blur (GPU đắt); chỉ kế thừa độ mờ của panel.
- Input/select và modal xác nhận: giữ nền đặc (alpha ≥ 0.75) để chữ và trạng thái lỗi không bị nền phá.

### 9.3 Backdrop mới + tự điều chỉnh theo độ sáng poster

- `RoomBackdrop.tsx`:
  - `img` **không blur** (hoặc `blur(2px)` tối đa), `object-cover`, không scale.
  - Thay overlay toàn màn bằng 2 dải: `linear-gradient(slate-950/55 → transparent)` cao ~140px dưới header, và một dải mờ nhẹ ở đáy cho sticky bar; vùng giữa để trống cho poster.
  - Đo tone: vẽ ảnh vào canvas 1×1 (downscale) → luminance trung bình; `> 0.6` ⇒ `data-poster-tone="light"` gắn lên wrapper phòng; client-side, chạy một lần mỗi posterVersion.
  - Nút nhỏ "Xem poster" (icon Maximize) ở header hoặc góc phải dưới thanh quay: mở **lightbox** toàn màn hình (ảnh gốc, nền đen 90%, Esc/click để đóng). Poster luôn xem được trọn vẹn dù panel che.
- Lobby: khối "Poster nền phòng" tăng preview lên full-width 16:9 (cao ~140px trong panel cấu hình) thay vì thumb 96×54.

### 9.4 Danh sách bề mặt chuyển glass (chỉ khi phòng có poster)

| Màn | Thành phần | Hiện tại | Rev 2 |
| --- | --- | --- | --- |
| Header phòng | `Header.tsx:58` | `bg-slate-900/80 backdrop-blur-md` | `glass-chrome` + viền dưới trắng 8% |
| Lobby – Người chơi | `LobbyPlayersPanel.tsx:80` | `bg-slate-900 border-slate-800` | `glass-panel`; card người chơi → `glass-card` |
| Lobby – Cấu hình | `LobbyConfigPanel.tsx:447` | `bg-slate-900` | `glass-panel`; các khối con `bg-slate-950/40` → `glass-card` |
| Lobby – Thanh quay sticky | `LobbyConfigPanel.tsx:1054` | `bg-slate-900/95` | `glass-chrome` |
| Draft | khung chọn/turn, cột đội, pool | `bg-slate-900`/`bg-slate-950` | `glass-panel` + `glass-card` |
| Captain / Minigame | card gán đội trưởng, HUD tiến độ | nền đặc | `glass-panel`/`glass-card` |
| Summary | card kết quả, bảng ranking, thẻ kết án | nền đặc | `glass-panel`, hàng bảng giữ alpha ≥ 0.5 |
| Spin V2 | chỉ HUD/chip/panel phụ | nền đặc | glass nhẹ; **sân khấu 3D giữ nguyên** |
| Chat dock / toast | panel chat | nền đặc | `glass-chrome`; toast giữ nguyên (đã nổi) |
| Modal xác nhận / nhập liệu | — | nền đặc | **giữ đặc** (an toàn thao tác) |
| Trang Lịch sử / Admin | — | — | **không đổi** (ngoài phòng, không có poster) |

Không đổi: màu nhấn brand/emerald/rose của nút, trạng thái disabled, badge tier, icon.

### 9.5 Cách triển khai

1. `index.css`: thêm biến + utility `.glass-panel`, `.glass-card`, `.glass-chrome` (Tailwind `@layer components`), kèm `@supports not (backdrop-filter: blur(1px))` fallback `background: rgba(2,6,23,.92)`.
2. `RoomBackdrop.tsx`: bỏ blur/overlay cũ, thêm scrim cục bộ + đo tone + expose `posterTone` qua store (cùng chỗ `posterVersion`).
3. Thay class ở các file trong bảng 9.4 — **chỉ render glass khi `posterUrl` tồn tại** (component đọc store); không poster thì giữ class cũ, tránh regression giao diện thường.
4. Lightbox `PosterLightbox.tsx` + nút mở; đóng bằng Esc/click, khóa scroll (dùng pattern modal sẵn có).
5. QA bằng 3 ảnh: poster sáng (ảnh tham chiếu), poster tối (accessory webp), không poster; đo tương phản chữ panel ≥ 4.5:1 bằng script; chụp ảnh từng phase.

### 9.6 Rủi ro & cách chặn

- **Chữ mờ trên poster sáng** → alpha theo tone + test contrast tự động; panel nhỏ (option button) alpha tối thiểu 0.35.
- **GPU nặng do blur lồng** → chỉ blur ở cấp panel/chrome; card dùng nền alpha, không `backdrop-filter`.
- **Rối thị giác khi poster nhiều chi tiết** → sheen thấp (10%), viền 1px trắng/12, bo góc 2xl; không thêm animation nền.
- **Screenshot/regression test cũ** tham chiếu class `blur-` của backdrop → cập nhật QA script tương ứng (backdrop giờ chỉ có `data-poster-tone`).
- Poster rất tối → `data-poster-tone="dark"` giữ alpha gốc; không cần tăng.

### 9.7 Quyết định chờ chốt khi triển khai rev 2

| Mã | Câu hỏi | Đề xuất |
| --- | --- | --- |
| D7 | Blur nền poster | 0–2px (gần như rõ hoàn toàn); không blur toàn màn |
| D8 | Alpha panel | 0.42 / sáng +0.10 tự động; card 0.35 |
| D9 | Lightbox xem poster | Có, nút ở header + Esc/click đóng |
| D10 | Phạm vi glass | Toàn bộ phase trong phòng (trừ modal nhập liệu/confirm), không đổi Lịch sử/Admin |

### 9.8 Kết quả triển khai rev 2 (2026-12-02)

- **Backdrop**: bỏ blur 14px/overlay 85–90%; ảnh `blur(2px)` + 2 dải scrim trên/dưới; thêm scrim radial ở `main` (0.62 tâm → 0.06 mép) để chữ trần vẫn đọc được mà poster lộ rõ ở mép.
- **Token glass** (`index.css`): `--glass-panel-bg 0.46`, `--glass-card-bg 0.38`, `--glass-chrome-bg 0.62`, tone sáng tự tăng lên 0.56/0.48/0.70 qua `[data-poster-tone="light"]`; blur 18px/saturate 1.4 chỉ ở panel/chrome, card không blur lồng; fallback `@supports` nền đặc 0.92.
- **Đo tone**: canvas 16×16 lấy trung bình (không phải 1 pixel — bản 1 pixel đo sai ảnh tham chiếu), ngưỡng `>= 0.5` ⇒ `light`; cache theo URL. Ảnh tham chiếu avg 0.50 → light đúng.
- **Bề mặt glass đã gắn**: Header, Lobby 2 panel + card người chơi + box chọn/sắp xếp + poster/preset box, sticky thanh quay, Draft (khung chọn/cột đội/pool/option), Captain (panel + card), Minigame (panel/card), Summary (team card, thẻ kết án, timeline, nav), Chat dock. Modal nhập liệu/confirm và trang Lịch sử/Admin giữ nền đặc.
- **Lightbox**: nút "Poster" trên header (chỉ hiện khi có ảnh), portal ra `document.body` (đặt trong header bị `backdrop-filter` giam fixed → đã sửa bằng `createPortal`), Esc/click đóng, khóa scroll.
- **Fix tương phản tìm qua ảnh chụp**: chip chọn đội bán trong suốt (`bg-blue-500/20`) trên kính sáng quá nhạt → trong glass mode đậm hoá 0.78 và đổi chữ `text-blue-400`→`blue-100` (đỏ tương tự); chữ phụ `.text-slate-400` trong phòng sáng lên slate-300.
- **QA**: `tmp/qa-glass-20261202/` — 10 poster sáng lobby, 11 lightbox, 12 không poster (UI đặc y nguyên), 13 poster tối, 14 Spin, 15/15b Captain; report JSON: thuộc tính `data-poster-on/tone` đúng, panel bg/backdrop-filter đúng, lightbox mở/đóng, 0 lỗi console.
- Lint 0 error (16 warning cũ); server không đổi — test suite giữ 291/291.

---

## 10. Bản cập nhật rev 3 (2026-12-02): preset = toàn bộ cấu hình phòng, bỏ preset mặc định

### 10.1 Thay đổi

- **Bỏ hoàn toàn 3 preset mặc định** (`default:*`) trong code: DB trống ⇒ `GET /api/room-presets` trả `[]`; Lobby ẩn khối "Preset nhanh", Admin hiện gợi ý "Chưa có preset nào".
- **Preset lưu TOÀN BỘ `RoomConfig`**, gồm cả cấu hình admin: `eventProbabilities` 7 sự kiện, `playerSelectionWindowSize/FullWindowPolicy/Weights/ZeroGuarantee`. `RoomPresetConfig = RoomConfig` (shared).
- **DTO** `RoomPresetConfigSchema` mở rộng đủ key, validate: xác suất 0..1 từng sự kiện; `playerSelectionWeights` dài đúng bằng `playerSelectionWindowSize` (nếu cùng có); vẫn `.strict()` chặn field lạ và chặn `numCaptains > maxPlayers` khi lưu.
- **Áp preset ghi đè cả snapshot admin của phòng** (chủ đích mới): preset do admin tạo nên được phép đổi % sự kiện/trọng số; clone sâu để phòng không dùng chung mảng với bản ghi preset.
- **Chụp cấu hình từ phòng**: `GET /api/admin/room-presets/config-from-room/:code` trả snapshot `{ code, status, config }` của phòng đang sống (deep clone + sanitize). Admin UI có ô mã phòng + nút "Nạp cấu hình" để đổ toàn bộ cấu hình host vừa chỉnh trong Lobby vào form, rồi sửa thêm và lưu.
- **Admin editor full**: form đủ mọi field — Top N, số đội + tên/màu từng đội, cách chia đội, chọn/hạng đội trưởng, snake pattern, đếm ngược, pick trước, spin mode/theme, 7 ô % sự kiện, minigame, tộc/hệ, cân bằng lượt chơi (chế độ, N, policy, dãy trọng số, guarantee). Bỏ nút "Khôi phục mặc định" (không còn gì để khôi phục).
- **Sửa label có sẵn**: Top N không chia hết cho số đội (vd 8 người/3 đội) giờ hiện "8 người" thay vì "2.666… vs".

### 10.2 Kiểm chứng

- `roomPresets.test.cjs` viết lại (10 ca): list rỗng khi DB trống; id `default:*` trả null; sanitize giữ cấu hình admin, bỏ field lạ; DTO nhận full config, chặn xác suất >1 và dãy trọng số lệch N; snapshot deep clone (sửa snapshot không đổi phòng); áp preset full ghi đè cả event %/policy/weights và clone mảng.
- Toàn bộ suite: **292/292 pass**; lint 0 error.
- Browser (Playwright, `tmp/qa-preset-full-20261202/`): tạo phòng 3 đội + spin V2 → Admin nạp cấu hình (form hiện đúng V2, tên "Phòng …") → sửa 12s/N=7 → lưu → host reload thấy chip mới → bấm chip: toast "Đã áp preset", khối cân bằng hiện N=7, preset xoá sạch sau test (`cleanupLeft = 0`).
- PROD cần `restart` (shared + server dist đổi).

---

## 11. Bản cập nhật rev 3.1 (2026-12-02): poster nét hơn + ẩn giao diện Lobby

- **Nét hơn**: độ phân giải lưu tăng 1280×720 → **1920×1080** (chất lượng JPEG 0.82→0.5, trần URL 900k ký tự; server nâng trần 950k vẫn dưới body 1MB). Bỏ `transform: scale(1.02)` ở backdrop — phóng toàn màn 1440–1920px trước đây phải upscale ảnh 1280 nên bị mềm dù không blur.
- **Ẩn/hiện giao diện (per-user)**: nút nổi "Ẩn giao diện" ở góc trái-dưới Lobby; ẩn cả 2 panel, giữ header (mã phòng, Poster, rời phòng). Trạng thái lưu `localStorage banpick.lobby.hideUi` theo trình duyệt — mỗi người tự chọn, không ảnh hưởng người khác. Khi ẩn, bỏ luôn scrim radial tối ở `main` (`main:has([data-lobby-focus])`) để poster sáng rõ tối đa; nút "Hiện giao diện" để quay lại.
- QA `tmp/qa-sharp-hideui-20261202/`: ảnh upload ra 1920×1080 (380KB URL), backdrop không filter/transform; ẩn UI → panel biến mất, reload + rejoin vẫn ẩn; hiện lại bình thường. Test 292/292, lint 0 error.
