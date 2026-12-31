# Kế hoạch: Mùa giải theo năm · Recap năm · GIF avatar · Đồng bộ lịch sử đội hình · Hiệu ứng mèo

Ngày: 2026-12-31 · Base: `master` = `8aad838` · Nhánh kế hoạch: `docs/feature-batch-2026-12-plan`

> Trạng thái: **mới là kế hoạch**, chưa động vào code. Mục 8 đã chốt xong ngày 2026-12-31 (trừ 8.6–8.7: hiệu ứng mèo tạm gác, sẽ làm đợt riêng); mục 4 (đồng bộ đội hình) chờ bạn gửi mẫu request/response.

## 0. Tổng quan và thứ tự đề xuất

| # | Hạng mục | Cỡ | Phụ thuộc | Rủi ro chính |
|---|----------|----|-----------|--------------|
| 3 | Avatar upload file (GIF + ảnh tĩnh mới) | Vừa | Không | Dung lượng ảnh, nội dung không kiểm duyệt |
| 6 | Cửa sổ tính tier do admin chỉnh (mặc định 5, có "toàn bộ trận") | Nhỏ | Không | Cache tier quên khóa theo cửa sổ |
| 1 | Mùa giải theo năm | Vừa | Không | Lệch múi giờ ở mốc năm, dữ liệu cũ thiếu `lockedAt` |
| 2 | Recap năm | Vừa | Mục 1 (mốc năm) | Gom dữ liệu cả năm cần tối ưu thời gian tải |
| 4 | Đồng bộ lịch sử đội hình | Chờ spec | Bạn cung cấp request/response | Không khớp được trận nội bộ ↔ trận nguồn |
| 5 | Hiệu ứng mèo di chuyển | **Tạm gác** | Làm đợt riêng sau | Che nội dung, tốn CPU trên máy yếu |

Thứ tự làm trong đợt này: **3 → 6 → 1 → 2** (3 và 6 độc lập, ra bản cập nhật sớm; 1 rồi 2 vì dùng chung mốc năm). 4 chờ mẫu API; 5 để đợt sau.

---

## 1. Reset theo mùa (năm dương lịch + admin mở mùa mới thủ công)

### 1.1 Quyết định đã chốt
- Mùa mặc định **tự động theo năm dương lịch** (giờ Việt Nam, UTC+7): năm đổi là sang mùa mới.
- Có đủ **tính năng như phương án "admin mở mùa mới"**: mỗi mùa là một bản ghi có tên + ngày bắt đầu + ngày kết thúc; admin có thể bấm **"Mở mùa mới"** để kết thúc sớm mùa hiện tại và mở mùa kế tiếp ngay, phòng khi nhóm muốn reset giữa năm.
- **Reset** (tính lại từ 0): bảng xếp hạng, điểm TB, W-L-D-S, số trận, chuỗi thắng, phân bố hạng, tỉ lệ thắng/top 3, thành tích tính theo trận.
- **Giữ nguyên**: lịch sử trận (`Room`), tài khoản, huy hiệu all-time (`BadgeAward`), ngoại trang/token, các bản recap trận cũ.
- Mùa cũ vẫn **xem lại được** (chỉ đọc), không mất số liệu.

### 1.2 Mô hình dữ liệu
Không đụng schema `Room` — mỗi series đã có mốc thời gian để suy ra mùa:

- `SeriesRecord.lockedAt` (apps/server/src/services/leaderboard/seriesRecords.ts:171-175), lấy từ `ranking.finalizedAt` → `match.lockedAt` → `matchSummary.finishedAt` → `room.finishedAt`.
- Thêm collection mới `Season` (`apps/server/src/models/Season.model.ts`):
  ```
  { key: string (vd "2026", unique), name: string, startedAt: number (ms), endedAt?: number,
    auto: boolean, createdBy?: string }
  ```
- `packages/shared/src/seasons.ts` (mới): `seasonKeyOf(ts)` (theo giờ VN), `yearRangeOf(year)` → `[Jan 1 00:00 +07, Jan 1 năm sau 00:00 +07)`, `pickSeasonFor(records, season)`.
- Mùa tự động không cần job chạy nền: khi đọc, nếu chưa có bản ghi mùa nào của năm hiện tại thì tạo lười (`ensureCurrentSeason()`); mùa trước tự đóng bằng `endedAt = mốc năm mới`, tức mọi series `< startedAt` của mùa mới thuộc mùa cũ. Vì vậy mở mùa thủ công chỉ cần chập thêm một ranh giới:
  - mở mùa mới lúc `T` ⇒ mùa đang hoạt động nhận `endedAt = T`, mùa mới `startedAt = T`, `key = "<năm>-<số thứ tự>"` nếu cắt giữa năm.

### 1.3 Đường đọc số liệu
- `sourceCache` + `seriesRecords.ts` đã nạp toàn bộ phòng FINISHED trong bộ nhớ, nên lọc theo mùa chỉ là lọc mảng theo `lockedAt` (rẻ, không đổi cách tính điểm).
- Các endpoint nhận tham số `?season=<key>|current|all` (mặc định `current`):
  - `GET /api/leaderboard` (apps/server/src/routes/leaderboardRoutes.ts)
  - `GET /api/leaderboard/cheatsheet` — kết hợp `from`/`to` người dùng nhập; nếu có cả hai thì giao miền
  - `GET /api/accounts/me/stats`, `GET /api/accounts/:id/stats`
  - `GET /api/accounts/me` / stats hồ sơ (rooms `placementCounts`, `form`, `draws`, `skipped`)
- Khóa cache client phải thêm season: `queryKeys.leaderboard(5, 100, sort, order, season)` và tương tự ở `leaderboardUi`/`lib/api` (apps/web/src/lib/leaderboardUi.ts). Cache server: khóa thêm `seasonKey`, vẫn TTL 6h, xóa khi `emitDataChanged` như hiện tại.
- `manualRanking` (nhập tay trong admin): **đã chốt (8.1)** — chỉ cộng vào mùa có `manualRanking.updatedAt >= season.startedAt`. Ghi chú của bạn: phần nhập tay dự kiến sẽ xoá/bỏ hẳn nên trường hợp này hiếm khi gặp; nếu bỏ hẳn thì nhánh này thành no-op.
- Huy hiệu: không đổi — quy tắc `ALL_TIME` vẫn tính trên toàn bộ lịch sử; `LAST_N` vẫn là N trận gần nhất (không phụ thuộc mùa).

### 1.4 API + UI
- `GET /api/seasons` (công khai): danh sách mùa `{ key, name, startedAt, endedAt?, active }`.
- `POST /api/admin/seasons/open` (`requireAdmin`): `{ name? }` → đóng mùa hiện tại tại `now` và tạo mùa mới; trả `{ closedKey, opened: SeasonInfo }`.
- `GET /api/seasons/current` (hoặc lồng trong danh sách).
- `LeaderboardView`: thêm cụm chọn mùa cạnh cụm tab pill hiện có (`apps/web/src/views/LeaderboardView.tsx:252-277`) — mặc định **mùa hiện tại**; danh sách gồm từng mùa (kể cả mùa cũ) và mục **Toàn thời gian** (8.2).
- `AccountView` + `AccountStatsModal`: nhãn nói rõ số liệu đang ở mùa nào; hồ sơ có bộ lọc mùa tương tự.
- `CheatSheetPanel`: selector mùa điền sẵn khoảng `from/to` của mùa nhưng vẫn cho sửa tay.
- `AdminView`: khối **"Mùa giải"** — tên mùa hiện tại, ngày bắt đầu, số series trong mùa, nút **Mở mùa mới** kèm câu xác nhận nêu rõ lịch sử và huy hiệu không bị xóa.

### 1.5 Kiểm thử
`apps/server/test/seasons.test.cjs` (mới):
- Ranh giới năm theo giờ VN: `2026-12-31T16:59:59Z` vẫn là mùa 2026; `2026-12-31T17:00:00Z` (00:00 01/01/2027 +07) là mùa 2027.
- Mở mùa thủ công giữa năm: series trước `T` không vào bảng xếp hạng mùa mới; mùa cũ vẫn trả đúng số liệu.
- `?season=all` bằng đúng hành vi hiện tại (hồi quy).
- Huy hiệu all-time không đổi khi sang mùa.
- `manualRanking` theo đúng quyết định 8.1.
- Room cũ thiếu `lockedAt` (0): không rơi vào mùa nào (chỉ hiện ở `all`).

### 1.6 Rủi ro
- Dữ liệu cũ thiếu mốc thời gian sẽ "biến mất" khỏi mùa hiện tại → phải thử trên QA DB trước khi phát hành; thông báo trong changelog.
- Thể thức Ngẫu nhiên / trận chưa chốt không tính (đã vậy), không ảnh hưởng mới.

---

## 2. Recap năm (cá nhân + nhóm)

### 2.1 Phạm vi
Một trang/tab **Recap năm** gồm:
- **Thẻ của hội** (toàn hệ thống): tổng số series đã chốt trong năm, tổng người chơi tham gia, tổng trận bet đã chốt, người giữ hạng 1 nhiều lần nhất, người bet thắng nhiều nhất ("vua kèo"), chuỗi thắng dài nhất của năm, người chơi nhiều trận nhất, tháng đông nhất, top 5 xếp hạng cuối năm, 3 trận "đáng nhớ" (cách biệt điểm lớn nhất / sát nút nhất).
- **Thẻ cá nhân** (mỗi người): số trận, W-L-D-S, tỉ lệ thắng, hạng TB, hạng tốt nhất, chuỗi thắng dài nhất, hạng cuối năm, huy hiệu mới nhận trong năm, biểu đồ 12 tháng (số trận và hạng TB theo tháng), lời nhận xét ngắn theo số liệu.

Cả hai đều **xuất ảnh PNG** được, dựng theo cùng cách `RecapModal` hiện có (`html-to-image`, 1080px).

### 2.2 Nguồn dữ liệu
- Gom theo **năm dương lịch** (UTC+7) trực tiếp từ `collectSeriesRecords` + `userRepository.findAccounts()` + `BadgeAward.awardedAt` — không phụ thuộc admin có cắt mùa thủ công hay không (recap năm là tổng của mọi mùa rơi trong năm đó).
- Endpoint (mới):
  - `GET /api/recap/:year` → `{ year, group: {...}, availableYears: [2026, 2025...] }`
  - `GET /api/recap/:year/:userId` → `{ year, user: {...}, group: {...} }` (dùng chung `userId` đã có ở leaderboard)
  - `GET /api/accounts/me/recap/:year` cho thẻ cá nhân của chính mình.
- Hiệu năng: tái sử dụng `sourceCache`; tính recap năm bằng một lượt gom theo `lockedAt` trong khoảng năm; kết quả cache theo `(year, userId)` 6h giống leaderboard (xóa chung khi `emitDataChanged`).
- Năm không có series nào → 404 kèm thông báo rõ, không dựng thẻ rỗng.

### 2.3 UI
- `apps/web/src/views/RecapView.tsx` (mới) điều khiển bằng route `/recap/:year?` (hoặc `?year=`), có danh sách năm từ `availableYears`; `App.tsx` thêm route.
- Thẻ nhóm và thẻ cá nhân tách component `components/recap/YearRecapGroupCard.tsx`, `YearRecapPersonalCard.tsx`; model thuần `lib/yearRecapModel.ts` giống `recapModel.ts`.
- Lối vào: nút **"Recap 2026"** ở đầu bảng xếp hạng / trang Tài khoản (chỉ hiện khi có năm với ≥1 series).
- Ngôn ngữ hiển thị theo dữ liệu: chỉ hiện chỉ số khi có mẫu (`>= 1`), tránh chia 0.

### 2.4 Kiểm thử
- Fixture 3–4 phòng rải trong 2 năm: tổng nhóm, xếp hạng cá nhân, biểu đồ tháng, chuỗi thắng dài nhất, huy hiệu nhận trong năm; ranh giới 31/12 23:59 vs 01/01 00:00 +07; năm rỗng.

---

## 3. Avatar upload file (GIF + ảnh tĩnh mới)

### 3.1 Quyết định đã chốt (8.5)
- **Mọi ảnh mới** đều đi **upload file lên server** — cả ảnh tĩnh lẫn GIF, không chỉ GIF. Trả URL `/media/avatars/<tên>` và lưu URL đó vào `User.avatarUrl`; giảm mạnh payload socket vì `avatarUrl` được nhúng trong `roomState` gửi mọi client mỗi lần đồng bộ phòng.
- **Các `avatarUrl` base64 hiện có vẫn giữ nguyên, không migrate**: server và giao diện tiếp tục hiển thị/chấp nhận `data:image/...` như cũ; chỉ khi người dùng đổi ảnh mới thì mới có URL file.
- **Có trình chỉnh ảnh trước khi upload** (bạn bổ sung 2026-12-31): ảnh tĩnh mở modal cắt vuông / xoay / zoom in–out rồi mới lưu; GIF không đi qua canvas (xem 3.4).

### 3.2 Server
- `config.ts`: thêm `avatarUploadDir` (env `AVATAR_UPLOAD_DIR`, mặc định `uploads/avatars`) và `avatarMaxFileBytes` (mặc định ~3 MB).
- `apps/server/src/services/avatarStorage.ts` (mới, theo đúng khuôn `badges/iconStorage.ts`):
  - Cho phép PNG/JPEG/WebP/GIF, kiểm magic bytes: `GIF87a`/`GIF89a`, `\x89PNG`, `\xff\xd8\xff`, `RIFF....WEBP`.
  - Tên file `Date.now()-uuid.ext`; trả `/media/avatars/<tên>`; có `deleteAvatarFile(url)` dọn file cũ.
- Serve tĩnh `/media/avatars` trong `apps/server/src/index.ts` theo đúng cụm xử lý của `/media/badges` (CSP, `Cache-Control`, chặn path traversal, 404 cuối).
- Route mới trong `apps/server/src/routes/authRoutes.ts`:
  - `POST /api/auth/avatar` — `requireAuth`, `express.raw({ limit: avatarMaxFileBytes })`, rate-limit theo `allowRequest` sẵn có của file; lưu file → cập nhật `User.avatarUrl` → trả `{ avatarUrl }`; xóa file cũ nếu nó nằm trong `/media/avatars/`.
  - `DELETE /api/auth/avatar` (tùy chọn): trả về chữ cái đầu, xóa file.
- Mở rộng chỗ kiểm chuỗi avatar để nhận **cả hai dạng**: `^data:image/(jpeg|png|webp);base64,...` (bản ghi cũ) **hoặc** `/media/avatars/...` (mới):
  - `authService.ts:19-20` (qua `PATCH /api/auth/profile` — vẫn nhận base64 tương thích ngược),
  - `room/players.ts:6-15` (`UPDATE_PLAYER_PROFILE` qua socket — người chơi chỉnh ảnh đại diện trong phòng cũng phải nhận URL mới; hiện chỉ nhận base64).
- `Player`/`Captain`/`Room.bets[].avatarUrl` copy nguyên chuỗi URL → không đổi gì.
- Không có bước xử lý ảnh phía server (không thêm `sharp` runtime): giới hạn kích thước + magic bytes là đủ cho ảnh đại diện; ảnh tĩnh được client thu nhỏ trước khi gửi.

### 3.3 Web — luồng chọn ảnh và trình chỉnh ảnh
- `AvatarPicker` (`PlayerAvatar.tsx:152-216`, dùng ở `AccountView.tsx:303` và `RoomProfileManager.tsx:164` — sửa ở đầu mối chung để cả trong phòng lẫn trang tài khoản cùng có editor):
  1. Người dùng chọn file → đọc bằng `URL.createObjectURL` (chưa upload gì).
  2. **Ảnh tĩnh JPEG/PNG/WebP** → mở **`AvatarCropEditor`** (modal `components/avatar/AvatarCropEditor.tsx`, portal `z-[90]`, `role="dialog"`, `aria-modal`):
     - Khung vuông ~300px (trên điện thoại co theo `min(300px, 100vw - 48px)`), kéo ảnh để dịch bằng pointer events (`touch-none`, chạy cả trên cảm ứng), lăn chuột để zoom.
     - Điều khiển như `QrCropEditor`: thanh trượt + nút **Zoom −/+** (×1..×8, hiển thị `×1.00`), thanh trượt xoay −180°..180° + nút **−90° / +90°**, nút **Đặt lại**, **Hủy** (Esc cũng đóng) và **Áp dụng**.
     - Ô nét đứt mờ đánh dấu vùng lấy; kết quả: canvas vuông **256×256** (giữ nét hơn 160px cũ), nền `#0f172a` cho khớp UI khi ảnh nguồn có trong suốt và bị xoay, xuất **JPEG q0.9** (hoặc WebP giữ trong suốt nếu muốn — chốt JPEG cho đơn giản, giống pipeline hiện tại vẫn xuất JPEG).
     - Bấm **Áp dụng** → `canvas.toBlob` → `uploadAvatar(blob)` → `POST /api/auth/avatar`; **Hủy** thì đóng modal, giữ ảnh cũ, không upload.
  3. **GIF** → **không mở editor canvas** (canvas chỉ vẽ một khung, sẽ làm mất animation); hiện màn xem trước animation + nút **"Dùng ảnh này"** / **"Chọn ảnh khác"** kèm ghi chú "GIF giữ nguyên khung hình gốc, không cắt/xoay". Muốn cắt GIF vẫn giữ animation thì phải thêm thư viện đọc/ghi GIF — để ngoài phạm vi đợt này (ghi chú vào mục 8.9).
- Dùng lại phần toán của `QrCropEditor`/`qrImage.ts` (`apps/web/src/lib/qrImage.ts`: `clampQrScale`, `patchQrTransform`, `normalizeQrRotation`, `drawQrSquare`):
  - Tách phần thuần dùng chung (`scale` ×1..×8, offset ±0.5, chuẩn hoá góc xoay, vẽ ảnh vuông theo transform) ra `apps/web/src/lib/squareCrop.ts` (bỏ phần quiet-zone/giới hạn QR); `qrImage.ts` dùng lại nó để hành vi QR không đổi.
  - Đưa các hàm thuần (`clampScale`, `patchTransform`, `normalizeRotation`) vào `packages/shared` nếu muốn có test bằng node — kiểm tay phần canvas trên trình duyệt.
- `PlayerAvatar` hiển thị `<img object-cover>`: chạy GIF bình thường; ảnh nhỏ nên CPU chấp nhận được, thêm `loading="lazy"` cho ảnh trong danh sách dài (xếp hạng/lịch sử).
- Kiểm tra client: `accept="image/gif,image/png,image/jpeg,image/webp"`, file gốc ≤ 8 MB khi chọn (ảnh tĩnh sau cắt chỉ còn vài chục KB), GIF ≤ 3 MB, báo lỗi bằng toast (không modal) và giữ ảnh cũ khi lỗi; xem trước ảnh mới ngay sau khi upload trả URL.
- Người dùng cũ có base64: hiển thị y nguyên, không đổi gì cho tới khi họ chọn ảnh mới.

### 3.4 Kiểm thử
`apps/server/test/avatarUpload.test.cjs`: từ chối file không phải ảnh, từ chối GIF sai magic, từ chối vượt giới hạn, nhận GIF87a/89a và PNG/JPEG/WebP, đổi avatar xóa file cũ, URL `/media/avatars/...` qua được validate ở `PATCH /api/auth/profile` và `UPDATE_PLAYER_PROFILE`, còn base64 cũ vẫn qua được (tương thích ngược).
Phần web kiểm tay trên trình duyệt thật: mở editor với ảnh dọc/ngang, kéo, zoom bằng chuột và thanh trượt, xoay ±90 và góc tự do, Đặt lại, Hủy không upload, Áp dụng ra đúng khung vuông, ảnh GIF đi đường xem trước rồi lưu chạy animation, đổi avatar trong phòng qua `RoomProfileManager`.

---

## 4. Đồng bộ lịch sử đội hình trận (chờ bạn cung cấp request/response)

### 4.1 Trạng thái
Chưa thiết kế chi tiết được cho tới khi có **một mẫu request + response thật** của API nguồn. Khung chờ như sau:

### 4.2 Hướng dự kiến
- Điểm cắm: `apps/server/src/services/rankSyncService.ts` đã có khuôn kéo dữ liệu ngoài (`POST /combat/camp` → `GET /combat/campInfo`, trả `ranking[]` người/đội), và tài liệu `docs/game-history-nodejs-adapter.md` mô tả các endpoint `chessList/chess/relation/chessPlayer`. Adapter mới nên cùng khuôn: normalize → validate → ghi.
- Route mới dự kiến `POST /api/admin/history-sync/lineups` (`requireAdmin`) — kích hoạt thủ công từ Admin, sau này có thể thêm cron.
- Dữ liệu đích: cần chốt xem đội hình đích là `Room.teams` (khung xếp đội của hệ thống) hay một chuỗi riêng (vd `lineupHistory[]` theo từng ván/phòng) — trả lời kèm mẫu API.
- Sau khi nhận mẫu, việc đầu tiên: viết **fixture JSON thật** vào `apps/server/test/fixtures/` + test adapter thuần trước, rồi mới nối route và UI.

### 4.3 Câu hỏi cho mẫu sắp tới
1. Nguồn là *kéo* (server gọi API ra ngoài) hay *đẩy* (script ngoài POST vào)?
2. Khóa khớp trận: `gameId`, `pvpId`, `playedAt`, hay mã trận nội bộ (`roomCode`)?
3. Chỉ bổ sung trận thiếu hay ghi đè được trận đã có?
4. Đội hình dùng để **hiển thị** (lịch sử/recap) hay còn **tính lại** thống kê/huy hiệu/leaderboard?
5. Tần suất: nút admin thủ công, hay tự động theo lịch?
6. Người trong đội hình khớp tài khoản bằng gì (userId, gameId, tên)? Thiếu người thì sao?

---

## 5. Hiệu ứng mèo di chuyển trên màn hình — TẠM GÁC

> **Đã chốt 2026-12-31 (8.6, 8.7):** phần này **tạm gác**, bạn sẽ làm riêng sau. Giữ thiết kế bên dưới làm tham khảo, không nằm trong đợt triển khai hiện tại.

### 5.1 Quyết định đã chốt
Lớp trang trí **mọi trang**, có công tắc bật/tắt trong Cài đặt, tôn trọng `prefers-reduced-motion`, bấm vào mèo có phản ứng.

### 5.2 Thiết kế
- Component `apps/web/src/components/cat/CatOverlay.tsx` gắn một lần trong `App` (ngoài route), `fixed inset-0 pointer-events-none z-30` — nằm dưới mọi modal (`z-70..100`) và dưới thanh cuộn dính, chỉ thân mèo có `pointer-events-auto`.
- Hành vi (state machine nhỏ, chạy bằng `requestAnimationFrame` giống `hooks/useParkWander.ts`):
  - 1 con mèo mặc định (có thể cấu hình 1–2): đi bộ theo trục ngang ở dải sát mép dưới, lật hướng bằng `scaleX(-1)`, vị trí cập nhật bằng `transform: translate3d`.
  - Trạng thái luân phiên: `walk` → dừng `idle` → đôi lúc `groom` (rửa mặt) / `sleep` (ngủ, hiện chữ Z) → đi tiếp; bấm vào → `hop` + tiếng "meo" (qua `playSfx` nếu có sẵn mẫu, không thì bỏ âm thanh).
  - Tự ẩn sau vài phút hoạt động rồi quay lại sau khoảng nghỉ ngẫu nhiên — đỡ gây rối mắt trên màn hình làm việc lâu.
  - Dừng vẽ khi tab ẩn (`visibilitychange`) và khi mở modal lớn? (không cần — z thấp nên modal che sẵn; vẫn dừng khi tab ẩn).
- Hình ảnh: sprite PNG/WebP có khung hình (đi trái/phải là cùng một dải, lật hướng) đặt ở `apps/web/public/cats/`; kích thước hiển thị ~56–64px chiều cao. Nguồn hình để ngỏ cho đợt sau.
- Công tắc: thêm tab **"Hiệu ứng"** vào `SettingsModal` (đang có AUDIO/BGM/DANMAKU — `apps/web/src/components/SettingsModal.tsx:26-35`) với bật/tắt mèo, lưu `localStorage` (`cat_overlay_enabled`, mặc định **bật**) và phát window event giống `danmaku_settings_changed` để các lớp đồng bộ trong cùng tab.
- `prefers-reduced-motion: reduce` ⇒ không gắn component (giống các khối khác trong `index.css:279`).
- Chừa khoảng 40px dưới cùng trên màn hình di động nơi có thanh hành động dính đáy của phòng: đặt "sàn" tuỳ theo `innerHeight` và clamp khi cuộn? (canvas cố định theo viewport nên không cuộn).

### 5.3 Kiểm thử
Frontend không có test runner: kiểm tra thủ công trên trình duyệt thật (bật/tắt công tắc, giả lập reduced-motion, tab ẩn, màn hình nhỏ 360px, modal mở đè lên). Phần logic lộ trình/state có thể đưa vào `packages/shared` nếu muốn test bằng node — không bắt buộc.

---

## 6. Cửa sổ tính tier do admin chỉnh (mặc định 5 trận, hoặc toàn bộ trận)

### 6.1 Hiện trạng
- Ở bảng xếp hạng, cột Tier không tính riêng mà chia nhóm theo `avgPoints`: `computeTiers` (apps/web/src/lib/leaderboardUi.ts:28-32) → `splitPlayersByScoreTier`. `avgPoints` tính trong `aggregatePlayerWindow` (apps/server/src/services/leaderboard/stats.ts:65-97) trên **cửa sổ 5 trận gần nhất** (`clampLeaderboardWindow`, stats.ts:9-10, kẹp 1..20); web đang gửi cứng `window: "5"` (apps/web/src/views/LeaderboardView.tsx:146).
- Tier trong phòng (`room.tierByPlayerId`, hiện ở Lobby/Spin/Draft/Summary) lấy từ `globalTiers.ts:15-18` cũng cứng `windowSize: 5`.
- Cheat Sheet cũng suy tier từ `avgPoints` cửa sổ 5 (apps/web/src/components/CheatSheetPanel.tsx:166-176).

### 6.2 Thiết kế
- Cấu hình admin mới `tierWindowSize: number | 'ALL'` trong `SpinConfig`, mặc định **5** (thêm vào `SpinConfig.model.ts`, default/clone/validate ở `spinConfigService.ts`, API admin cập nhật sẵn có). Validate: số nguyên ≥ 1 (không kẹp 20) hoặc `'ALL'`.
- Đổi kiểu tham số `windowSize: number` → `number | null` (`null` = toàn bộ trận) ở `clampLeaderboardWindow`, `aggregatePlayerWindow`, `buildLeaderboardView`, `buildCheatSheet`; route `leaderboardRoutes.ts` nhận thêm `?window=all`. Khi `null`: bỏ `slice(0, window)`, `provisional = false`, `windowMatches` = tổng số trận (kể cả trận nhập tay).
- `globalTiers.ts` đọc `spinConfigService.get().tierWindowSize` mỗi lần build; **cache phải khóa theo cả cửa sổ** (hiện `cache = { sourceVersion, map }` — globalTiers.ts:6,12), thêm `window` vào khóa, nếu không admin đổi cửa sổ mà tier phòng vẫn là map cũ.
- Hai route `/api/leaderboard` và `/api/leaderboard/cheatsheet`: khi client không truyền `window` thì dùng `tierWindowSize` từ config; JSON trả về giữ `window` và thêm `windowAll: boolean` để web in đúng chữ.
- Web:
  - `LeaderboardView.tsx:146` bỏ `window: "5"` cứng — để server quyết theo config; chữ mô tả đổi theo `windowAll` ("Trung bình toàn bộ trận"), cột "Số trận" hiển thị `{windowMatches}/tất cả`, bỏ nhãn "tạm thời" khi ALL (provisional luôn false).
  - `CheatSheetPanel.tsx` bỏ mặc định 5 cứng tương tự.
  - Tier vẫn tính bằng `computeTiers` trên `avgPoints` đúng cửa sổ đó, nên cột Tier và Điểm TB luôn khớp nhau — **đã chốt 8.8: một cửa sổ chung cho cả Điểm TB và tier**.
- Admin UI: ô **"Số trận tính tier (điểm TB)"** đặt cạnh cấu hình cửa sổ chọn người trong `AdminSpinTab` (khuôn `selectionHistoryWindow`, AdminSpinTab.tsx:90-260): input số (mặc định 5) + checkbox **"Toàn bộ trận"**; ghi chú rằng đổi là tính lại tier toàn hệ thống và tier trong phòng.
- Không đụng `playerSelectionWindowSize` (cửa sổ chọn người xoay) — vẫn là cấu hình riêng.

### 6.3 Kiểm thử
- Mở rộng `apps/server/test/leaderboard.test.cjs` + `globalTiers` test:
  - Mặc định 5 giữ nguyên kết quả hiện tại (hồi quy).
  - `window = null` (`all`): trung bình mọi trận kể cả nhập tay, `windowMatches` = tổng, `provisional = false`.
  - Đổi config 5 → 20 → ALL: `globalTiers` ra map khác đúng kỳ vọng và **không trả map cache cũ**.
  - Route `?window=all`; thiếu `window` thì lấy theo config.
  - `SpinConfig.update` từ chối 0/âm/số lẻ, nhận `'ALL'`, clone không rò rỉ tham chiếu.

### 6.4 Rủi ro
- Tier toàn cục đổi ⇒ `autoTeams`/`splitPlayersByScoreTier` và nhãn tier trong phòng mới đổi theo (mong muốn), cần nói rõ trong changelog để mọi người không ngạc nhiên.
- `refreshRoomTiers` cho phòng đang chạy sẽ cập nhật theo map mới sau khi admin đổi cửa sổ — kiểm tra lại lúc code xem có nên khóa theo phòng đang `SPINNING`/`CAPTAIN_PICK` hay không.

## 7. Changelog & phát hành
- Mỗi đợt xong đều thêm mốc vào `apps/web/public/changelog/` và bump version 4 `package.json` + `package-lock.json` theo đúng quy ước hiện hành (`changelog.test.cjs` bắt version cao nhất khớp `apps/web/package.json`).
- Đề xuất theo thứ tự triển khai: mục 3 (avatar upload) một mốc, mục 6 (cửa sổ tier) một mốc, mục 1+2 (mùa + recap năm) chung một mốc lớn (vd `v1.7.0`); mục 4 chờ xong mới tính; mục 5 (mèo) tạm gác — không nằm trong batch này.
- Deploy: không thêm biến môi trường bắt buộc (thư mục `uploads/avatars` tự tạo khi ghi file); nhớ kiểm tra `.deploy-manifest.json` sau khi thêm tệp mới.

## 8. Các điểm cần bạn chốt trước khi code — ĐÃ CHỐT (2026-12-31)

| # | Câu hỏi | Quyết định |
|---|---------|------------|
| 8.1 | Khi sang mùa mới, số liệu nhập tay (`manualRanking`) xử lý sao? | **Chốt:** chỉ tính vào mùa có `updatedAt >= startedAt`. Ghi chú: phần nhập tay dự kiến sẽ xoá/bỏ hẳn nên trường hợp này hiếm. |
| 8.2 | Mặc định mở bảng xếp hạng là mùa hiện tại hay mọi thời gian? | **Chốt:** mặc định mùa hiện tại; có chọn theo từng mùa và "Toàn thời gian". |
| 8.3 | Admin "Mở mùa mới" đặt tên thế nào? | **Chốt theo đề xuất:** mặc định `Mùa <năm>` (hoặc `Mùa <năm> · đợt 2` nếu cắt giữa năm), admin sửa được. |
| 8.4 | Thẻ recap năm đặt ở đâu? | **Chốt:** trang riêng `/recap/:year`, có link từ Bảng xếp hạng và Tài khoản. |
| 8.5 | GIF: giữ ảnh tĩnh base64 như cũ, chỉ GIF đi upload file? | **Chốt:** chuyển **toàn bộ ảnh mới** (cả ảnh tĩnh và GIF) sang upload file; các base64 hiện có giữ nguyên, không migrate. |
| 8.6 | Hình mèo lấy từ đâu? | **Tạm gác** — làm đợt riêng sau. |
| 8.7 | Mèo mặc định bật hay tắt? | **Tạm gác** — làm đợt riêng sau. |
| 8.8 | Cửa sổ tính tier áp cho cả Điểm TB (một cửa sổ duy nhất) hay tách riêng tier khỏi Điểm TB? | **Chốt:** một cửa sổ chung cho Điểm TB và tier. |
| 8.9 | GIF có được cắt/xoay trong trình chỉnh ảnh không? | **Chốt (2026-12-31):** không — canvas sẽ làm mất animation nên GIF chỉ xem trước rồi lưu **nguyên khung gốc**, kèm ghi chú "GIF giữ nguyên khung hình gốc, không cắt/xoay". Ảnh tĩnh JPEG/PNG/WebP mới đi qua `AvatarCropEditor`. |

Còn một việc chờ bạn: mẫu **request/response** của API đồng bộ lịch sử đội hình (mục 4).
